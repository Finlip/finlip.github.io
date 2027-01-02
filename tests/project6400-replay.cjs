const assert=require('node:assert/strict'),B=require('../project6400-calendar.js'),BS=require('../project6400-bs.js'),R=require('../project6400-replay-v1.js');
function row(c,k,days=c.end-c.start,cut=c.start+days){return {calendar:c,values:Array(days).fill(k),asOf:cut}}
for(const c of [B.calendar(2026),BS.calendar(2082)])for(let w=0;w<7;w++){
 const a=c.system==='BS'?BS.calendar(c.year,w):B.calendar(c.year,w),b=c.system==='BS'?BS.calendar(c.year+1,w):B.calendar(c.year+1,w);
 const rows=[row(a,15000),row(b,20000)];const opening=R.asOf(rows,a.year,a.start).view;assert.equal(opening.total,0);assert.equal(opening.filled,0);
 const atEnd=R.asOf(rows,a.year,a.end).view;assert.equal(atEnd.total,(a.end-a.start)*15000);assert.equal(atEnd.carryIn.length,0);
 const after30=R.asOf(rows,a.year,b.start+30).view;assert.equal(after30.carryIn.length,0);
 const final=R.asOf(rows,a.year,b.end);assert.equal(final.view.total,atEnd.total);assert(final.view.carryIn.length>0);assert(final.view.boardCredit>atEnd.boardCredit);assert.equal(final.boards[1].filled,64);
 const replayAgain=R.asOf(rows,a.year,a.end).view;assert.equal(replayAgain.carryIn.length,0);assert.equal(replayAgain.boardCredit,atEnd.boardCredit);assert.equal(rows[1].values.length,b.end-b.start);
 for(const tour of [false,true])assert.equal(new Set(R.positions(final.view,tour).map(x=>x.id)).size,64);
}
const c=B.calendar(2027),partial={calendar:c,values:[2000,1000],asOf:c.start+1.5};assert.equal(R.asOf([partial],2027,c.start+1).view.total,2000);assert.equal(R.asOf([partial],2027,c.start+1.5).view.total,3000);assert.throws(()=>R.asOf([partial],2027,c.start+.5));assert.equal(R.asOf([partial],2027,c.start).view.total,0);
assert.equal(R.displayCutoff(c.start,c.start),'Before first day · 2027-01-01');assert.match(R.displayCutoff(c.start+1.5,c.start),/2027-01-02 AD \(partial day\)/);
const calls=[];const ctx=new Proxy({},{get(o,k){if(k in o)return o[k];return (...args)=>calls.push([k,...args])},set(o,k,v){o[k]=v;return true}});const canvas={getContext:()=>ctx};R.draw(canvas,R.asOf([partial],2027,c.start+1.5).view,{cutoff:c.start+1.5,source:'private',tour:true,showTour:true});
assert.equal(canvas.width,1080);assert.equal(canvas.height,1500);const t=calls.filter(x=>x[0]==='fillText').map(x=>x[1]);assert(t.includes('2027 AD'));assert(t.includes('0/51'));assert(t.includes('Jan'));assert(t.some(x=>x.includes('partial day')));assert.equal(calls.filter(x=>x[0]==='strokeRect').length,64);
console.log('PASS: AD/BS dates and all week starts, no future credits, partial-day cutoff, 64 slots, export coordinates and labels.');
