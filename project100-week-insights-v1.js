(function(root){
'use strict';
const DAYS=['Mon','Tue','Wed','Thu','Fri','Sat','Sun'];
const THRESHOLDS=[20,50,80,100,120,135,150,160,170,175];
const B=typeof module==='object'&&module.exports?require('./project6400-calendar.js'):root.P6400Calendar;
const BS=typeof module==='object'&&module.exports?require('./project6400-bs.js'):root.P6400BS;
const P=typeof module==='object'&&module.exports?require('./project6400-public-v1.js'):root.P6400Public;
function compare(data,from,to,thresholds=THRESHOLDS){
 if(!Number.isInteger(data.start)||!Number.isFinite(data.end)||data.end<data.start||!Array.isArray(data.values)||data.values.length!==Math.ceil(data.end-data.start)||data.values.some(v=>!Number.isFinite(v)||v<0))throw Error('Invalid daily coverage');
 if(!Number.isInteger(from)||!Number.isInteger(to)||to<=from||!thresholds.every(x=>Number.isFinite(x)&&x>0))throw Error('Invalid comparison dates or threshold');
 const a=Math.max(data.start,from),b=Math.min(Math.floor(data.end),to);
 const columns=DAYS.map((name,i)=>{
  const wd=(i+1)%7, first=a+(wd-new Date(a*B.DAY).getUTCDay()+7)%7,weeks=[];
  for(let d=first;d+7<=b;d+=7)weeks.push({start:d,end:d+7,metres:data.values.slice(d-data.start,d+7-data.start).reduce((s,n)=>s+n,0)});
  return {name,weeks};
 });
 const rows=thresholds.map(k=>({threshold:k,cells:columns.map(({weeks})=>{
  let best=0,run=0,start=null,end=null,qualifying=0,ties=0;
  for(const w of weeks){
   if(w.metres>=k*1000-1e-6){run++;qualifying++;if(run>best){best=run;start=w.end-7*run;end=w.end;ties=1;}else if(run===best){ties++;start=w.end-7*run;end=w.end;}}
   else run=0;
  }
  return {best,start,end,qualifying,completeWeeks:weeks.length,ties};
 })}));
 return {from:a,to:b,columns,rows};
}
function calendarChoices(data,mode){
 const start=data.start,end=Math.floor(data.end);
 const cals=mode==='BS'?BS.years().map(y=>BS.calendar(y)):Array.from({length:new Date(Math.max(start,end-1)*B.DAY).getUTCFullYear()-new Date(start*B.DAY).getUTCFullYear()+1},(_,i)=>B.calendar(new Date(start*B.DAY).getUTCFullYear()+i));
 return cals.filter(c=>Math.min(c.end,end)>Math.max(c.start,start)).reverse();
}
function label(mode,d){if(mode==='BS'){const y=BS.yearAt(d);if(y!==null)return BS.label(BS.calendar(y),d);}return B.iso(d)+' AD';}
function render(section,data){
 const $=id=>section.querySelector('#'+id);
 const mode=$('wiCalendar'),range=$('wiRange'),from=$('wiFrom'),to=$('wiTo'),custom=$('wiCustom'),output=$('wiTable'),detail=$('wiDetail'),status=$('wiStatus');
 const end=Math.floor(data.end),start=data.start;
 function setupRanges(){
  const old=range.value;
  range.replaceChildren();
  const add=(value,text)=>{const op=document.createElement('option');op.value=value;op.textContent=text;range.append(op);};
  add('project','Since Project 100 (29 Jun 2026)');add('all','All covered history');add('recent','Latest 365 complete days');add('coros','Since COROS (21 Mar 2022)');add('custom','Custom date range');
  for(const c of calendarChoices(data,mode.value))add('year:'+c.year,c.year+' '+mode.value+(c.start<start||c.end>end?' (partial coverage)':''));
  range.value=[...range.options].some(o=>o.value===old)?old:'project';
 }
 const setBounds=()=>{from.min=B.iso(start);from.max=B.iso(end-1);to.min=from.min;to.max=from.max;from.value=B.iso(start);to.value=B.iso(end-1);};
 setBounds();setupRanges();
 function refresh(){
  try{
   const type=range.value,cal=mode.value;let a=start,b=end;
   $('wiDates').hidden=type!=='custom';
   if(type==='project')a=B.date('2026-06-29');
   else if(type==='coros')a=B.date('2022-03-21');
   else if(type==='recent')a=end-365;
   else if(type==='custom'){a=B.date(from.value);b=B.date(to.value)+1;}
   else if(type.startsWith('year:')){const year=Number(type.slice(5)),c=cal==='BS'?BS.calendar(year):B.calendar(year);a=c.start;b=c.end;}
   const extra=custom.value.trim();let thresholds=THRESHOLDS.slice();
   if(extra){const k=Number(extra);if(!Number.isFinite(k)||k<=0||k>10000)throw Error('Enter a positive threshold up to 10,000 km.');if(!thresholds.includes(k))thresholds.push(k);thresholds.sort((a,b)=>a-b);}
   const comp=compare(data,a,b,thresholds);if(comp.to<=comp.from)throw Error('No complete days in this selection.');
   const coverage=label(cal,comp.from)+' to '+label(cal,comp.to-1);
   status.textContent=coverage+' · '+(comp.to-comp.from)+' complete days. '+(comp.from<data.archiveEnd?'Pre-July 2026 missing dates are assumed rest. ':'')+(data.liveError?data.liveError:'Live charts reconciled through '+new Date(data.sync).toLocaleString('en-GB',{timeZone:'Asia/Kolkata'})+' IST.')+' Partial weeks excluded.';
   output.replaceChildren();detail.textContent='Select any number to see its date range.';
   const thead=document.createElement('thead'),head=document.createElement('tr');
   for(const name of ['km/week',...DAYS]){const th=document.createElement('th');th.scope='col';th.textContent=name;head.append(th);}thead.append(head);output.append(thead);
   const tbody=document.createElement('tbody');
   for(const row of comp.rows){
    const tr=document.createElement('tr'),th=document.createElement('th');th.scope='row';th.textContent=row.threshold;tr.append(th);
    const max=Math.max(...row.cells.map(x=>x.best));
    row.cells.forEach((cell,i)=>{
     const td=document.createElement('td'),btn=document.createElement('button');btn.type='button';btn.textContent=String(cell.best);btn.dataset.day=DAYS[i];btn.dataset.threshold=String(row.threshold);
     if(max>0&&cell.best===max)btn.classList.add('wi-best');
     if(i===0&&row.threshold===100)btn.classList.add('wi-official');
     btn.setAttribute('aria-label',DAYS[i]+' start, '+row.threshold+' km threshold: '+cell.best+' consecutive complete weeks');
     const message=()=>DAYS[i]+' start · ≥'+row.threshold+' km/week: '+(cell.best?cell.best+' consecutive weeks, '+label(cal,cell.start)+' – '+label(cal,cell.end-1)+(cell.ties>1?' (latest of '+cell.ties+' tied streaks)':'')+'.':'No qualifying complete week.')+' '+cell.qualifying+'/'+cell.completeWeeks+' complete weeks reached the threshold.';
     btn.title=message();btn.onclick=()=>{detail.textContent=message();};td.append(btn);tr.append(td);
    });tbody.append(tr);
   }
   output.append(tbody);
  }catch(e){status.textContent=e.message;output.replaceChildren();detail.textContent='';}
 }
 mode.onchange=()=>{setupRanges();refresh();};range.onchange=refresh;from.onchange=refresh;to.onchange=refresh;custom.onchange=refresh;
 refresh();
}
async function mount(section,live){
 try{
  const r=await fetch('running-distance-history.json?v=20270102b',{cache:'no-store',credentials:'omit'});if(!r.ok)throw Error('Historical daily archive unavailable.');
  const data=P.merge(await r.json(),live);
  if(Math.floor(data.end)<=data.start)throw Error('No complete daily coverage.');
  render(section,data);section.querySelector('#wiControls').hidden=false;
 }catch(e){section.querySelector('#wiStatus').textContent='Historical comparison unavailable: '+e.message;}
}
const api={DAYS,THRESHOLDS,compare,calendarChoices,label,mount};
if(typeof module==='object'&&module.exports)module.exports=api;else root.P100WeekInsights=api;
})(globalThis);
