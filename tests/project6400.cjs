const assert=require('node:assert/strict');
const B=require('../project6400-math.js'),{TOUR,plus,START,FIRST,END,DAY,WEEK,summarize,iso}=B;
assert.equal(TOUR.length,64);assert.equal(new Set(TOUR).size,64);assert.equal(TOUR[0],0);assert(TOUR.slice(0,52).every(x=>!plus(x)));assert(TOUR.slice(52).every(plus));
for(let i=1;i<64;i++)assert.equal(Math.abs(TOUR[i]%8-TOUR[i-1]%8)*Math.abs((TOUR[i]>>3)-(TOUR[i-1]>>3)),2);
const rr=(a,b,m)=>({a,b,m});
function curve(runs,a,b,sync){const e=Math.max(a,Math.min(b,sync)),events=new Set([a,e]);for(const r of runs){const x=Math.max(a,r.a),y=Math.min(e,r.b);if(y>x){events.add(x);events.add(y)}}
 const dist=t=>runs.reduce((v,r)=>v+Math.max(0,Math.min(t,r.b)-Math.max(a,r.a))*r.m/(r.b-r.a),0);
 const points=[...events].sort((a,b)=>a-b).map(t=>[t-a,Math.round(dist(t)*1000)/1000]);
 return {startDate:iso(a),durationSec:b-a,observedSec:e-a,complete:sync>=b,totalM:points.at(-1)[1],points}}
function dataset(runs,sync){const weeks=[],months=[];for(let a=FIRST-WEEK;a<=sync;a+=WEEK)weeks.push(curve(runs,a,a+WEEK,sync));for(let i=0;i<12;i++){let a=Date.UTC(2027,i,1)/1000,b=Date.UTC(2027,i+1,1)/1000;if(a<=sync)months.push(curve(runs,a,b,sync))}
 return {version:1,timezone:'Asia/Kolkata',lastSyncedAt:new Date((sync-19800)*1000).toISOString(),weeks,months}}
const runs=[rr(START-100,START+100,10000),rr(START+DAY,START+DAY+100,15000),rr(FIRST,FIRST+100,110000),rr(FIRST+WEEK,FIRST+WEEK+100,70000),rr(END-100,END+100,140000)];
let s=summarize(dataset(runs,START+2*DAY));assert.equal(s.early,20000);assert.equal(s.total,20000);assert.equal(s.bonus[0].credit,20000);assert.equal(s.weeks[0].total,null);
s=summarize(dataset(runs,FIRST+2*WEEK));assert.equal(s.total,200000);assert.equal(s.base,170000);assert.equal(s.surplus,30000);assert.equal(s.weeklyFilled,1);assert.equal(s.bonus[0].credit,30000);assert.equal(s.weeks[1].total,70000);assert.equal(s.weeks[1].done,true);
s=summarize(dataset(runs,END+2*DAY));assert.equal(s.weeks.at(-1).end,'2027-12-26');assert.equal(s.late,70000);assert.equal(s.surplus,100000);assert.equal(s.bonus[0].step,64);assert.equal(s.bonus[0].credit,100000);assert.equal(s.cells[63].credit,100000);assert.equal(s.total,270000);assert.equal(s.monthTotal,s.total);
let bad=dataset(runs,FIRST+2*WEEK);bad.weeks.splice(1,1);assert.throws(()=>summarize(bad),/coverage/);
bad=dataset(runs,FIRST+2*WEEK);bad.months[0].totalM+=50;bad.months[0].points.at(-1)[1]+=50;assert.throws(()=>summarize(bad),/reconcile/);
let big=[];for(let i=0;i<51;i++)big.push(rr(FIRST+i*WEEK,FIRST+i*WEEK+60,130000));
s=summarize(dataset(big,END));assert.equal(s.base,5100000);assert.equal(s.surplus,1530000);assert.equal(s.overflow,230000);assert.equal(s.filled,64);assert.equal(s.prefix,51);assert.equal(s.total,6630000);assert.equal(s.bonus.at(-1).step,52);assert.equal(s.bonus.at(-1).credit,100000);
console.log('Valid a1 knight tour (51 weekly outer, square 52 adjacent to the plus, 12 central plus); boundary allocation, missed week, surplus, partial and annual/monthly consistency passed.');

const missed=[];
for(let i=0;i<51;i++){
 let km=i===12?80000:i===39?70000:100000;
 missed.push(rr(FIRST+i*WEEK,FIRST+i*WEEK+60,km));
}
missed.push(rr(START,START+60,1325000)); // 1,300 pool + 25 km
s=summarize(dataset(missed,END));assert.equal(s.bonusFilled,13);assert.equal(s.weeks[39].repair,25000);assert.equal(s.weeks[12].repair,0);assert.equal(s.weeks[39].total,70000);assert.equal(s.weeks[39].credit,95000);assert.equal(s.actualWeeklyFilled,49);assert.equal(s.weeklyFilled,49);assert.equal(s.repairUsed,25000);assert.equal(s.overflow,0);
missed.push(rr(START+100,START+160,25000));s=summarize(dataset(missed,END));assert.equal(s.weeks[39].repair,30000);assert.equal(s.weeks[12].repair,20000);assert.equal(s.total,6400000);assert.equal(s.filled,64);assert.equal(s.actualWeeklyFilled,49);assert.equal(s.repairUsed,50000);assert.equal(s.overflow,0);
const before=FIRST+12*WEEK+DAY;
s=summarize(dataset(missed,before));assert.equal(s.weeks[12].total,80000);assert(!s.weeks[12].done);assert.equal(s.weeks[12].repair,0);assert.equal(s.overflow,50000);
s=summarize(dataset(missed,FIRST+13*WEEK));assert.equal(s.weeks[12].repair,20000);assert.equal(s.overflow,30000);
console.log('Reverse surplus repair passed: latest completed shortfall first, no current/future week repair, actual mileage unchanged, 6,400 exactly fills 64 squares.');
