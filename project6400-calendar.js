(function(root){
'use strict';
const DAY=86400000, UNIT=100000, MONTH=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
const TOUR=Object.freeze([0,17,32,49,59,53,63,46,31,14,4,10,16,1,11,5,15,21,6,23,38,55,61,51,57,40,25,8,2,12,22,7,13,30,47,62,45,39,54,60,50,56,41,24,9,3,18,33,48,58,52,42,36,19,29,35,20,26,43,28,34,44,27,37]);
function iso(d){return new Date(d*DAY).toISOString().slice(0,10)}
function date(s){const t=Date.parse(s+'T00:00:00Z')/DAY;if(!Number.isInteger(t)||iso(t)!==s)throw Error('Invalid date '+s);return t}
function calendar(year,startDay=1,customMonths=null){
 if(!Number.isInteger(year)||year<1900||year>2400||!Number.isInteger(startDay)||startDay<0||startDay>6)throw Error('Invalid year or week start');
 const boundaries=customMonths?customMonths.map(date):Array.from({length:13},(_,i)=>Date.UTC(year,i,1)/DAY);
 if(boundaries.length!==13||boundaries.some((d,i)=>i&&(!(d>boundaries[i-1])||d-boundaries[i-1]<28||d-boundaries[i-1]>32)))throw Error('Invalid month boundaries');
 const start=boundaries[0],end=boundaries[12],months=boundaries.slice(0,12).map((a,i)=>({index:i,start:a,end:boundaries[i+1]}));
 const monthAt=d=>months.findIndex(m=>d>=m.start&&d<m.end);
 const first=start+(startDay-new Date(start*DAY).getUTCDay()+7)%7, weeks=[];
 for(let d=first;d+7<=end;d+=7){const m=monthAt(d),n=monthAt(d+6);weeks.push({id:'w'+(weeks.length+1),kind:'week',number:weeks.length+1,start:d,end:d+7,month:m,joint:m!==n,toMonth:n})}
 if(![51,52].includes(weeks.length))throw Error('Year must contain 51 or 52 complete weeks');
 const bonus=months.map(m=>({id:'m'+(m.index+1),kind:'month',month:m.index,start:m.start,end:m.end}));
 if(weeks.length===51)bonus.push({id:'shared',kind:'shared',start,end});
 const layout=[];for(const m of months){layout.push(...weeks.filter(w=>w.month===m.index&&!w.joint),bonus[m.index],...weeks.filter(w=>w.month===m.index&&w.joint))}if(weeks.length===51)layout.push(bonus[12]);
 return {year,start,end,first,months,weeks,bonus,layout,startDay,monthAt};
}
function allocate(c,dayMetres,asOf=c.start+dayMetres.length){
 if(!Array.isArray(dayMetres)||!Number.isFinite(asOf)||asOf<c.start||asOf>c.end||dayMetres.length!==Math.ceil(asOf-c.start)||dayMetres.some(x=>!Number.isFinite(x)||x<0))throw Error('Daily coverage must start at year boundary and contain every observed day');
 const cells=c.layout.map(x=>({...x,actual:0,credit:0,repair:0,carry:0})),byId=new Map(cells.map(x=>[x.id,x]));
 const weeks=c.weeks.map(x=>byId.get(x.id)),bonus=c.bonus.map(x=>byId.get(x.id)),months=c.months.map(m=>({...m,total:0}));
 let reserve=0,total=0,weeklyBase=0,surplus=0,repairUsed=0;
 const priority=cells.slice().sort((a,b)=>a.end-b.end||Number(a.kind!=='week')-Number(b.kind!=='week')||a.start-b.start);
 function repair(until){for(const s of priority){if(reserve<=1e-7)break;if(s.end>until||s.credit>=UNIT-1e-7)continue;const n=Math.min(UNIT-s.credit,reserve);s.credit+=n;s.repair+=n;repairUsed+=n;reserve-=n;}}
 function place(s,v){if(v<=0)return;surplus+=v;const n=Math.min(v,Math.max(0,UNIT-s.credit));s.actual+=n;s.credit+=n;reserve+=v-n;}
 for(let i=0;i<dayMetres.length;i++){const d=c.start+i,m=c.monthAt(d),v=dayMetres[i];total+=v;months[m].total+=v;
 const wi=Math.floor((d-c.first)/7),w=weeks[wi];if(w&&d>=w.start&&d<w.end){const n=Math.min(v,Math.max(0,UNIT-w.actual));w.actual+=v;w.credit+=n;weeklyBase+=n;const b=w.joint&&bonus.length===13?bonus[12]:bonus[m];place(b,v-n)}else place(bonus[m],v);
 repair(Math.min(d+1,asOf));}
 function status(){return cells.filter(s=>s.credit>=UNIT-1e-5).length}
 return {calendar:c,asOf,total,months,weeks,bonus,cells,priority,weeklyBase,surplus,repairUsed,reserve,filled:status(),actualWeeklyFilled:weeks.filter(w=>w.actual>=UNIT-1e-5).length,actualMonthlyFilled:months.filter(m=>m.total>=500000-1e-5).length,bonusFilled:bonus.filter(b=>b.credit>=UNIT-1e-5).length,boardCredit:cells.reduce((a,b)=>a+b.credit,0),carryOut:[],carryIn:[]};
}
function carryback(boards){const ordered=boards.slice().sort((a,b)=>a.calendar.start-b.calendar.start);
 for(let i=0;i<ordered.length;i++){const b=ordered[i];if(b.filled!==64)continue;for(let j=i-1;j>=0&&b.reserve>1e-5;j--){const p=ordered[j];if(p.asOf!==p.calendar.end||p.filled===64)continue;let moved=0;for(const s of p.priority){const n=Math.min(b.reserve,Math.max(0,UNIT-s.credit));if(n<=0)continue;s.carry+=n;s.credit+=n;b.reserve-=n;moved+=n;if(b.reserve<=1e-5)break}if(moved){p.carryIn.push({year:b.calendar.year,metres:moved});b.carryOut.push({year:p.calendar.year,metres:moved});p.filled=p.cells.filter(s=>s.credit>=UNIT-1e-5).length;p.bonusFilled=p.bonus.filter(s=>s.credit>=UNIT-1e-5).length;p.boardCredit+=moved;}}}
 return ordered;
}
function fromPublic(data,c){if(data.version!==1||data.timezone!=='Asia/Kolkata'||!Array.isArray(data.months)||!Array.isArray(data.weeks))throw Error('Invalid public chart data');const sync=Date.parse(data.lastSyncedAt);if(!Number.isFinite(sync))throw Error('Invalid sync date');const local=(sync+19800000)/DAY,cut=Math.max(c.start,Math.min(c.end,local));
 if(cut===c.start)return {values:[],asOf:cut,sync:data.lastSyncedAt};
 const months=new Map(),weeks=new Map();for(const [arr,map] of [[data.months,months],[data.weeks,weeks]])for(const p of arr){if(map.has(p.startDate))throw Error('Duplicate chart period');map.set(p.startDate,p)}
 function curve(map,a,b){const p=map.get(iso(a)),obs=Math.min(b-a,Math.max(0,local-a))*86400;if(!p||p.durationSec!==(b-a)*86400||Math.abs(p.observedSec-obs)>1||!Array.isArray(p.points)||!p.points.length||!Number.isFinite(p.totalM)||p.totalM<0)throw Error('Public data does not cover '+iso(a));let t=-1,m=-1;for(const z of p.points){if(!Array.isArray(z)||z.length!==2||!z.every(Number.isFinite)||z[0]<=t||z[1]<m-.002||z[1]<-.002)throw Error('Invalid chart curve');[t,m]=z}if(p.points[0][0]!==0||Math.abs(p.points[0][1])>.002||Math.abs(t-p.observedSec)>1e-5||Math.abs(m-p.totalM)>.002)throw Error('Invalid chart endpoints');return x=>{x=(x-a)*86400;if(x<=0)return 0;if(x>=p.observedSec)return p.totalM;let lo=0,hi=p.points.length-1;while(lo+1<hi){let i=(lo+hi)>>1;if(p.points[i][0]<=x)lo=i;else hi=i}let l=p.points[lo],h=p.points[hi];return l[1]+(h[1]-l[1])*(x-l[0])/(h[0]-l[0])}}
 const values=[];let d=c.start;while(d<cut){const dt=new Date(d*DAY),a=Date.UTC(dt.getUTCFullYear(),dt.getUTCMonth(),1)/DAY,b=Date.UTC(dt.getUTCFullYear(),dt.getUTCMonth()+1,1)/DAY,f=curve(months,a,b);for(;d<Math.min(cut,b);d++)values.push(Math.max(0,f(Math.min(d+1,cut))-f(d)));}
 // Check every overlapping original Monday-to-Sunday curve against daily values; refuses missing coverage.
 const monday=c.start-(new Date(c.start*DAY).getUTCDay()+6)%7;
 for(let a=monday;a<cut;a+=7){const f=curve(weeks,a,a+7),lo=Math.max(a,c.start),hi=Math.min(a+7,cut),sum=values.slice(lo-c.start,Math.ceil(hi-c.start)).reduce((x,y)=>x+y,0);if(Math.abs(sum-(f(hi)-f(lo)))>.1)throw Error('Weekly/monthly coverage does not reconcile');}
 return {values,asOf:cut,sync:data.lastSyncedAt};
}
function parseHistory(o,customCalendars=null){
 if(o.timezone!=='Asia/Kolkata'||!Array.isArray(o.runs)||!Array.isArray(o.coverageIntervals)||o.runs.length>100000)throw Error('Expected bounded IST running history');
 const intervals=o.coverageIntervals.map(x=>({a:date(x.from),b:date(x.through)+1,kind:x.kind}));if(!intervals.length||intervals.some(x=>x.b<=x.a||!['assumed','verified'].includes(x.kind)))throw Error('Invalid coverage intervals');
 const min=Math.min(...intervals.map(x=>x.a)),max=Math.max(...intervals.map(x=>x.b)),daily=new Map();
 for(const r of o.runs){if(!Number.isFinite(r.start)||!Number.isFinite(r.distanceKm)||r.distanceKm<0||!Number.isFinite(r.elapsedMin)||r.elapsedMin<0||r.elapsedMin>7*1440)throw Error('Invalid historical activity');const a=(r.start+19800)/86400,b=a+r.elapsedMin/1440;if(b<=min||a>=max)continue;if(b===a){const k=Math.floor(a);daily.set(k,(daily.get(k)||0)+r.distanceKm*1000);continue;}for(let d=Math.floor(a);d<b;d++){const n=Math.max(0,Math.min(b,d+1)-Math.max(a,d))/(b-a)*r.distanceKm*1000;daily.set(d,(daily.get(d)||0)+n)}}
 const specs=customCalendars||Array.from({length:new Date((max-1)*DAY).getUTCFullYear()-new Date(min*DAY).getUTCFullYear()+1},(_,i)=>calendar(new Date(min*DAY).getUTCFullYear()+i));const rows=[];for(const c of specs){if(c.start<min||c.start>=max)continue;const y=c.year;let d=c.start;const values=[];let assumed=false;for(;d<Math.min(max,c.end);d++){const cover=intervals.filter(t=>d>=t.a&&d<t.b);if(!cover.length)break;if(!cover.some(t=>t.kind==='verified'))assumed=true;values.push(daily.get(d)||0)}if(values.length&&d===Math.min(max,c.end))rows.push({year:y,values,asOf:d,assumed});}if(!rows.length)throw Error('No complete year-start coverage');return rows;
}
function parseImport(o,customCalendars=null){if(o?.format==='FINLIP-private-load-history')return parseHistory(o,customCalendars);const input=Array.isArray(o?.years)?o.years:[o],result=[];if(!input.length||input.length>100)throw Error('Expected 1–100 annual daily-distance datasets');const seen=new Set();for(const x of input){const c=calendar(x.year);if(seen.has(x.year)||!Array.isArray(x.dailyKm)||!x.dailyKm.length||x.dailyKm.length>c.end-c.start||x.dailyKm.some(v=>typeof v!=='number'||!Number.isFinite(v)||v<0))throw Error('Invalid or duplicate annual dailyKm array');seen.add(x.year);result.push({year:x.year,values:x.dailyKm.map(v=>v*1000),asOf:c.start+x.dailyKm.length});}return result;}
const api={DAY,UNIT,MONTH,TOUR,iso,date,calendar,allocate,carryback,fromPublic,parseImport};if(typeof module==='object'&&module.exports)module.exports=api;else root.P6400Calendar=api;
})(globalThis);
