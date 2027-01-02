const assert=require('node:assert/strict'),P=require('../project6400-public-v1.js'),B=require('../project6400-calendar.js'),BS=require('../project6400-bs.js'),R=require('../project6400-replay-v1.js');
const o={format:'FINLIP-public-run-daily-v1',timezone:'Asia/Kolkata',unit:'metres',coverageKind:'owner-assumed',coverageFrom:'2025-01-01',through:'2026-06-28',distanceMetres:Array(B.date('2026-06-29')-B.date('2025-01-01')).fill(10000),recordedBeforeCoverage:[['2024-12-30',12300]]};
const a=B.date('2026-06-29'),last=B.date('2027-01-02'),cut=last+.5,obs=(d,e)=>Math.max(0,Math.min(e,cut)-d)*86400;
const dist=(d,e)=>Math.max(0,Math.min(e,cut)-Math.max(d,a))*20000;
function curve(d,e){const seconds=obs(d,e),stop=Math.min(e,cut),points=[[0,0]];for(let t=d+1;t<stop;t++)points.push([(t-d)*86400,dist(d,t)]);if(seconds>0)points.push([seconds,dist(d,stop)]);return {startDate:B.iso(d),durationSec:(e-d)*86400,observedSec:seconds,points,totalM:dist(d,stop)};}
const months=[],weeks=[];
for(let i=5;i<=12;i++){const d=Date.UTC(2026,i,1)/B.DAY,e=Date.UTC(2026,i+1,1)/B.DAY;if(d<cut)months.push(curve(d,e));}
for(let d=a;d<cut;d+=7)weeks.push(curve(d,d+7));
const live={version:1,timezone:'Asia/Kolkata',lastSyncedAt:new Date(cut*B.DAY-19800000).toISOString(),months,weeks};
let m=P.merge(o,live);assert.equal(m.liveError,null);assert.equal(m.values.length,Math.ceil(cut)-B.date('2025-01-01'));
assert.equal(m.values[a-m.start-1],10000);assert.equal(m.values[a-m.start],20000);assert.equal(m.values.at(-1),10000);
const ad=P.rows(m,'AD');assert.deepEqual(ad.map(x=>x.year),[2025,2026,2027]);assert.equal(ad.find(x=>x.year===2027).asOf,cut);assert.equal(ad.find(x=>x.year===2027).values.reduce((x,y)=>x+y,0),30000);
const bs=P.rows(m,'BS');assert.deepEqual(bs.map(x=>x.year),[2082,2083]);assert.equal(bs[1].asOf,cut);
for(const mode of ['AD','BS']){
 const rr=P.rows(m,mode).map(r=>({calendar:mode==='AD'?B.calendar(r.year,1):BS.calendar(r.year,1),values:r.values,asOf:r.asOf}));
 const t=R.asOf(rr,rr[0].calendar.year,rr[0].calendar.end);assert.equal(t.view.total,rr[0].values.reduce((x,y)=>x+y,0));assert.equal(t.view.carryIn.length,0);
}
const fallback=P.merge(o,{...live,weeks:[]});assert.equal(fallback.end,a);assert(fallback.liveError);assert.equal(P.rows(fallback,'AD').at(-1).year,2026);
assert.throws(()=>P.validate({...o,distanceMetres:[0]}));assert.throws(()=>P.validate({...o,recordedBeforeCoverage:[['2025-01-01',20]]}));assert.throws(()=>P.validate({...o,distanceMetres:o.distanceMetres.map((x,i)=>i?x:-1)}));
console.log('Public archive merge, exact boundary, partial day, AD/BS rows, coverage and replay verified.');
const revised={...o,through:'2026-06-30',distanceMetres:o.distanceMetres.concat([20000,20000])};
const shifted=P.merge(revised,{...live,months:live.months.filter(x=>x.startDate!=='2026-06-01')});
assert.equal(shifted.liveError,null);
assert.equal(shifted.end,m.end);
assert.deepEqual(shifted.values,m.values);
console.log('Monthly feed beginning July 1, intersecting June 29 week, exact join verified.');
