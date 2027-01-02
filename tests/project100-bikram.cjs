const assert=require('node:assert/strict'),B=require('../project6400-calendar.js'),BS=require('../project6400-bs.js'),M=require('../project100-bikram-v1.js');
const day=86400,totalPerDay=10000;
function fake(start,count,openDays=null){let a=B.date(start),weeks=[];for(let i=0;i<count;i++)weeks.push({startDate:B.iso(a+7*i),durationSec:7*day,observedSec:7*day,complete:true,totalM:7*totalPerDay,points:[[0,0],[7*day,7*totalPerDay]]});if(openDays!==null)weeks.push({startDate:B.iso(a+7*count),durationSec:7*day,observedSec:openDays*day,complete:false,totalM:openDays*totalPerDay,points:[[0,0],[openDays*day,openDays*totalPerDay]]});return {weeks,active:openDays!==null};}
let r=M.forStreak(fake('2026-06-29',26,5.25));assert.equal(r.months.length,6);assert.equal(r.months[0].name,'Shr 2083');assert.equal(r.months[0].startDate,'2026-07-17');assert.equal(r.months[0].totalM,310000);assert.equal(r.months.at(-1).complete,false);assert.equal(r.months.at(-1).name,'Pou 2083');assert.equal(r.years.length,0);
for(const m of r.months){assert.equal(m.totalM,m.observedSec/day*totalPerDay);assert.equal(m.points[0][0],0);assert.equal(m.points.at(-1)[0],m.observedSec);assert.equal(m.points.at(-1)[1],m.totalM);}
let long=M.forStreak(fake('2024-04-08',140,1));assert.equal(long.years[0].name,'2081 BS');assert.equal(long.years[0].startDate,'2024-04-13');assert.equal(long.years[0].totalM,3660000);assert.equal(long.years[1].totalM,3650000);assert.equal(long.years[2].complete,false);
const c=BS.calendar(2083);assert.equal(M.labelDate('2026-04-14'),'1 Bai 2083 BS');assert.equal(M.labelDate('2027-04-14'),'2027-04-14 AD');
let short=M.forStreak(fake('2026-06-29',2,1));assert.equal(short.months.length,0);assert.equal(short.years.length,0);
let gap=fake('2026-06-29',26,5.25);gap.weeks.splice(5,1);assert.throws(()=>M.forStreak(gap),/Missing week coverage/);
let nonlinear=[{startDate:'2026-07-13',durationSec:7*day,observedSec:7*day,complete:true,totalM:100000,points:[[0,0],[4*day,20000],[5*day,90000],[7*day,100000]]}];
let p=M.aggregate(nonlinear,B.date('2026-07-17')*day,B.date('2026-07-19')*day,B.date('2026-07-19')*day,'id','name');assert.equal(p.totalM,75000);assert.deepEqual(p.points,[[0,0],[day,70000],[2*day,75000]]);
console.log('True BS month/year bounds, partial observations, history coverage, exact within-week interpolation passed.');
