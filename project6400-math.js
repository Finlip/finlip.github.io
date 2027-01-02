(function(root){
'use strict';
const DAY=86400, WEEK=7*DAY, START=Date.UTC(2027,0,1)/1000, FIRST=START+3*DAY, END=Date.UTC(2028,0,1)/1000, UNIT=100000;
const TOUR=Object.freeze([0,17,32,49,59,53,63,46,31,14,4,10,16,1,11,5,15,21,6,23,38,55,61,51,57,40,25,8,2,12,22,7,13,30,47,62,45,39,54,60,50,56,41,24,9,3,18,33,48,58,52,42,36,19,29,35,20,26,43,28,34,44,27,37]);
function square(i){return 'abcdefgh'[i%8]+(1+(i>>3))}
function plus(i){let x=i%8,y=i>>3;return ((x===3||x===4)&&y>=2&&y<=5)||((y===3||y===4)&&x>=2&&x<=5)}
function iso(t){return new Date(t*1000).toISOString().slice(0,10)}
function date(s){const t=Date.parse(s+'T00:00:00Z')/1000;if(!Number.isFinite(t)||iso(t)!==s)throw Error('Invalid source date');return t}
function intCurve(p,x){let z=p.points;if(x<=0)return 0;if(x>=p.observedSec)return p.totalM;
 let lo=0,hi=z.length-1;while(lo+1<hi){const m=(lo+hi)>>1;if(z[m][0]<=x)lo=m;else hi=m}const a=z[lo],b=z[hi];return a[1]+(b[1]-a[1])*(x-a[0])/(b[0]-a[0])}
function getPeriod(map,start,duration,asOf){
 const obs=Math.max(0,Math.min(duration,asOf-start));if(obs===0)return null;const p=map.get(iso(start));if(!p||p.durationSec!==duration||Math.abs(p.observedSec-obs)>1||!Number.isFinite(p.totalM)||p.totalM<0||!Array.isArray(p.points)||!p.points.length)throw Error('Missing or invalid chart coverage for '+iso(start));
 let oldT=-1,oldM=-1;for(const z of p.points){if(!Array.isArray(z)||z.length!==2||!z.every(Number.isFinite)||z[0]<=oldT||z[1]<oldM-.002||z[1]<-.002)throw Error('Invalid chart curve');oldT=z[0];oldM=z[1]}
 if(Math.abs(p.points[0][0])>1e-7||Math.abs(p.points[0][1])>.002||Math.abs(oldT-p.observedSec)>1e-7||Math.abs(oldM-p.totalM)>.002)throw Error('Invalid chart endpoints');
 return p;
}
function summarize(d){
 if(d.version!==1||d.timezone!=='Asia/Kolkata'||!Array.isArray(d.weeks)||!Array.isArray(d.months))throw Error('Invalid public chart data');
 const sync=Date.parse(d.lastSyncedAt);if(!Number.isFinite(sync))throw Error('Invalid sync date');
 // Source timestamps are UTC; period offsets use IST civil seconds.
 const asOf=Math.floor(sync/1000)+19800,cut=Math.min(END,asOf),wm=new Map(),mm=new Map();for(const w of d.weeks){if(wm.has(w.startDate))throw Error('Duplicate week');wm.set(w.startDate,w)}for(const m of d.months){if(mm.has(m.startDate))throw Error('Duplicate month');mm.set(m.startDate,m)}
 let base=0,surplus=0,early=0,late=0;
 if(cut>START){const old=FIRST-WEEK,p=getPeriod(wm,old,WEEK,asOf);if(!p)throw Error('Year-start coverage unavailable');early=Math.max(0,intCurve(p,Math.min(FIRST,cut)-old)-intCurve(p,START-old));surplus=early}
 const weeks=[];
 for(let i=0;i<51;i++){const a=FIRST+i*WEEK,b=Math.min(END,a+WEEK);let total=null,credit=0,extra=0,done=false;
  if(cut>a){const p=getPeriod(wm,a,WEEK,asOf);total=intCurve(p,Math.min(cut,b)-a);credit=Math.min(UNIT,total);extra=Math.max(0,total-UNIT);base+=credit;surplus+=extra;done=cut>=b}
  weeks.push({type:'weekly',number:i+1,square:TOUR[i],start:iso(a),end:iso(b-DAY),total,credit,extra,done,short:b-a<WEEK});
 }
 const last=FIRST+51*WEEK;if(cut>last){const p=getPeriod(wm,last,WEEK,asOf);late=intCurve(p,cut-last);surplus+=late}
 const bonus=Array.from({length:13},(_,i)=>({type:'surplus',number:i+1,step:64-i,square:TOUR[63-i],credit:Math.max(0,Math.min(UNIT,surplus-i*UNIT))}));
 const months=[];let monthTotal=0;
 for(let i=0;i<12;i++){const a=Date.UTC(2027,i,1)/1000,b=Date.UTC(2027,i+1,1)/1000;let total=null;if(cut>a){const p=getPeriod(mm,a,b-a,asOf);total=intCurve(p,Math.min(cut,b)-a);monthTotal+=total}
 months.push({month:i+1,total,done:cut>=b})}
 const total=base+surplus;if(Math.abs(monthTotal-total)>.05)throw Error('Weekly and monthly chart totals do not reconcile');
 let remaining=Math.max(0,surplus-13*UNIT),repairUsed=0;
 // Extra surplus first fills the 13 designated slots, then completed weekly shortfalls from highest weekly number to lowest.
 for(const w of weeks.slice().reverse()){w.actualCredit=w.credit;w.repair=0;if(w.done&&w.credit<UNIT&&remaining>0){w.repair=Math.min(UNIT-w.credit,remaining);w.credit+=w.repair;remaining-=w.repair;repairUsed+=w.repair}}
 const cells=[...weeks,...bonus.slice().reverse()],filled=cells.filter(x=>x.credit>=UNIT-1e-5).length;
 let prefix=0;while(prefix<weeks.length&&weeks[prefix].credit>=UNIT-1e-5)prefix++;
 return {sync:d.lastSyncedAt,cut,started:cut>START,total,base,surplus,early,late,repairUsed,overflow:remaining,actualWeeklyFilled:weeks.filter(x=>x.actualCredit>=UNIT-1e-5).length,monthTotal,months,weeks,bonus,cells,filled,weeklyFilled:weeks.filter(x=>x.credit>=UNIT-1e-5).length,bonusFilled:bonus.filter(x=>x.credit>=UNIT-1e-5).length,prefix};
}
const api={TOUR,square,plus,summarize,UNIT,START,FIRST,END,DAY,WEEK,iso};
if(typeof module==='object'&&module.exports)module.exports=api;else root.P6400=api;
})(typeof globalThis==='object'?globalThis:this);
