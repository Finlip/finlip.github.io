const assert=require('node:assert/strict'),V=require('../project6400-video-v1.js'),B=require('../project6400-calendar.js'),BS=require('../project6400-bs.js'),R=require('../project6400-replay-v1.js');
for(const duration of [10,15,30,60]){
 for(const days of [0.28,1,7,365,366,456.9,3650]){
  const p=V.framePlan(20000,20000+days,duration);
  assert.equal(p[0],20000);assert.equal(p.at(-1),20000+days);
  assert(p.length<=361);assert(p.slice(0,-1).every(Number.isInteger));
  assert(p.every((x,i)=>i===0||x>p[i-1]));
 }
}
assert.throws(()=>V.framePlan(3,3,10));
assert.throws(()=>V.framePlan(3,4,2));
assert.throws(()=>V.framePlan(3.1,4,10));
assert.equal(V.actualExt('video/mp4;codecs=avc1'),'mp4');
assert.equal(V.actualExt('video/webm;codecs=vp8'),'webm');
assert.throws(()=>V.actualExt('application/octet-stream'));
assert.deepEqual(V.formatList(undefined,{}),[]);
assert.deepEqual(V.formatList({isTypeSupported:m=>m.includes('webm')},{captureStream(){}}).map(x=>x.ext),['webm']);
assert.deepEqual(V.formatList({isTypeSupported:()=>true},{captureStream(){}}).map(x=>x.ext),['mp4','webm']);
for(const cal of [B.calendar(2026,1),BS.calendar(2083,6)]){
 const end=cal.start+15.5,rows=[{calendar:cal,values:Array(16).fill(10000),asOf:end}];
 for(const c of V.framePlan(cal.start,end,10))assert.equal(R.asOf(rows,cal.year,c).view.total,(c===cal.start?0:Math.ceil(c-cal.start)*10000));
}
console.log('Video frame plan, partial day, AD/BS, media support tests passed.');
