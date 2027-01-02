(function(root){
'use strict';
const B=typeof module==='object'&&module.exports?require('./project6400-calendar.js'):root.P6400Calendar;
const BS=typeof module==='object'&&module.exports?require('./project6400-bs.js'):root.P6400BS;
const P=typeof module==='object'&&module.exports?require('./project6400-public-v1.js'):root.P6400Public;
const fmt=v=>(v/1000).toLocaleString('en-IN',{minimumFractionDigits:2,maximumFractionDigits:2});
function calendars(data,mode){
 const y0=new Date(data.start*B.DAY).getUTCFullYear(),y1=new Date((Math.ceil(data.end)-1)*B.DAY).getUTCFullYear();
 return (mode==='BS'?BS.years().map(y=>BS.calendar(y)):Array.from({length:y1-y0+1},(_,i)=>B.calendar(y0+i))).filter(c=>c.start<data.end&&c.end>data.start);
}
function dateLabel(mode,d){
 const x=Math.floor(d);if(mode==='BS'){const y=BS.yearAt(x);if(y!==null)return BS.label(BS.calendar(y),x);}
 return B.iso(x)+' AD';
}
function report(data,mode,group,from,through){
 if(!['AD','BS'].includes(mode)||!['day','month','year'].includes(group)||!Number.isInteger(from)||!Number.isInteger(through)||through<=from)throw Error('Invalid calendar, grouping or date range.');
 if(!Number.isInteger(data.start)||!Number.isFinite(data.end)||data.end<=data.start||data.values.length!==Math.ceil(data.end-data.start)||data.values.some(v=>!Number.isFinite(v)||v<0))throw Error('Invalid daily distance coverage.');
 const start=Math.max(from,data.start),end=Math.min(through,data.end),rows=[],supported=calendars(data,mode);
 if(end<=start)return {rows,total:0,start,end,covered:0,omitted:0};
 const sum=(a,b)=>data.values.slice(a-data.start,Math.ceil(b)-data.start).reduce((s,v)=>s+v,0);
 let covered=0,total=0;
 function put(a,b,name){
  const lo=Math.max(a,start),hi=Math.min(b,end);
  if(hi<=lo)return;
  const m=sum(lo,hi);total+=m;covered+=hi-lo;
  rows.push({name,start:lo,end:hi,metres:m,partial:lo!==a||hi!==b,assumed:lo<data.archiveEnd});
 }
 for(const c of supported){
  if(c.end<=start||c.start>=end)continue;
  if(group==='year')put(c.start,c.end,c.year+' '+mode);
  else if(group==='month')for(const m of c.months)put(m.start,m.end,(mode==='BS'?BS.MONTH[m.index]:new Date(m.start*B.DAY).toLocaleString('en-GB',{month:'long',timeZone:'UTC'}))+' '+c.year);
  else for(let x=Math.max(c.start,start);x<Math.min(c.end,end);x++)put(x,x+1,dateLabel(mode,x));
 }
 return {rows:rows.reverse(),total,start,end,covered,omitted:Math.max(0,end-start-covered)};
}
const ERAS=[['project','Since Project 100','2026-06-29'],['india','June 2025 onward','2025-06-01'],['lebanon','Since post-Lebanon resumption','2025-03-04'],['restart','Since 2022 restart','2022-05-11'],['coros','Since COROS','2022-03-21']];
function render(section,data,initialMode){
 const $=id=>section.querySelector('#'+id),calendar=$('htCalendar'),group=$('htGroup'),range=$('htRange'),from=$('htFrom'),through=$('htThrough'),table=$('htBody'),prev=$('htPrev'),next=$('htNext'),pageLabel=$('htPage'),status=$('htStatus'),total=$('htTotal');
 let page=0,rows=[],result=null;const dayLast=Math.ceil(data.end)-1,dayEnd=dayLast+1;
 calendar.value=initialMode==='BS'?'BS':'AD';
 function choices(preferred){
  range.replaceChildren();
  const add=(v,t)=>{const o=document.createElement('option');o.value=v;o.textContent=t;range.append(o);};
  add('recent30','Latest 30 days');add('recent90','Latest 90 days');add('recent365','Latest 365 days');add('all','All covered history');for(const [key,name] of ERAS)add(key,name);
  add('custom','Custom AD range');
  for(const c of calendars(data,calendar.value).reverse())add('year:'+c.year,c.year+' '+calendar.value+(c.start<data.start||c.end>data.end?' (partial)':''));
  range.value=[...range.options].some(o=>o.value===preferred)?preferred:'recent30';
 }
 from.min=B.iso(data.start);from.max=B.iso(dayLast);through.min=from.min;through.max=from.max;from.value=B.iso(Math.max(data.start,dayEnd-30));through.value=B.iso(dayLast);
 choices('recent30');
 function draw(){
  table.replaceChildren();const size=group.value==='day'?15:12,n=Math.max(1,Math.ceil(rows.length/size));page=Math.min(Math.max(0,page),n-1);
  rows.slice(page*size,(page+1)*size).forEach(r=>{
   const tr=document.createElement('tr'),name=document.createElement('th'),value=document.createElement('td'),note=document.createElement('td');
   name.scope='row';name.textContent=r.name;value.textContent=fmt(r.metres);note.textContent=[r.partial?'Partial':'',r.assumed?'Archive':'Live'].filter(Boolean).join(' · ');
   const info=document.createElement('div');info.className='small';info.textContent=B.iso(r.start)+' – '+B.iso(Math.ceil(r.end)-1);if(group.value!=='day'||calendar.value==='BS')name.append(info);
   tr.append(name,value,note);table.append(tr);
  });
  if(!rows.length){const tr=document.createElement('tr'),td=document.createElement('td');td.colSpan=3;td.textContent='No covered dates in this selection.';tr.append(td);table.append(tr);}
  prev.disabled=page===0;next.disabled=page>=n-1;pageLabel.textContent=rows.length?(page*size+1)+'–'+Math.min(rows.length,(page+1)*size)+' of '+rows.length:'0 periods';
 }
 function refresh(){
  page=0;
  try{
   const v=range.value,mode=calendar.value;let a=data.start,b=dayEnd;
   $('htDates').hidden=v!=='custom';
   if(v.startsWith('recent'))a=dayEnd-Number(v.slice(6));
   else if(v==='custom'){a=B.date(from.value);b=B.date(through.value)+1;}
   else if(v.startsWith('year:')){const y=Number(v.slice(5)),c=mode==='BS'?BS.calendar(y):B.calendar(y);a=c.start;b=c.end;}
   else if(v!=='all'){const era=ERAS.find(r=>r[0]===v);if(!era)throw Error('Unknown date range');a=B.date(era[2]);}
   result=report(data,mode,group.value,a,b);rows=result.rows;
   total.textContent=fmt(result.total)+' km';
   const part=result.rows.some(r=>r.partial)?' Partial periods are marked.':'';
   const omitted=result.omitted>1e-6?' Some dates have no supported BS calendar and are excluded.':'';
   const bounds=result.end>result.start?dateLabel(mode,result.start)+' to '+dateLabel(mode,Math.ceil(result.end)-1):'No covered dates';
   status.textContent=bounds+'. '+(result.rows.some(r=>r.assumed)?'Before July 2026, missing dates are assumed rest. ':'')+(data.liveError||('Live synced '+new Date(data.sync).toLocaleString('en-GB',{timeZone:'Asia/Kolkata'})+' IST.'))+part+omitted;
   draw();
  }catch(e){rows=[];total.textContent='—';status.textContent=e.message;draw();}
 }
 calendar.onchange=()=>{const old=range.value;choices(old.startsWith('year:')?'recent30':old);refresh();};
 group.onchange=()=>{if(group.value==='year'&&range.value==='recent30')range.value='all';else if(group.value==='month'&&range.value==='recent30'){const c=calendars(data,calendar.value).at(-1);if(c)range.value='year:'+c.year;}refresh();};
 range.onchange=refresh;from.onchange=refresh;through.onchange=refresh;prev.onclick=()=>{page--;draw();};next.onclick=()=>{page++;draw();};
 $('htCSV').onclick=()=>{const values=[['calendar','period','from_ad','through_ad','km','partial','archive_assumed'],...rows.map(r=>[calendar.value,r.name,B.iso(r.start),B.iso(Math.ceil(r.end)-1),(r.metres/1000).toFixed(6),r.partial,r.assumed])];const url=URL.createObjectURL(new Blob([values.map(r=>r.join(',')).join('\n')],{type:'text/csv'})),a=document.createElement('a');a.href=url;a.download='finlip-running-history-'+calendar.value+'-'+group.value+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
 refresh();
}
async function mount(section,live,mode){try{
 const r=await fetch('running-distance-history.json?v=20270102b',{credentials:'omit',cache:'no-store'});if(!r.ok)throw Error('Historical archive unavailable');
 const data=P.merge(await r.json(),live);render(section,data,mode);section.querySelector('#htControls').hidden=false;
 }catch(e){section.querySelector('#htStatus').textContent=e.message;}
}
const api={report,calendars,dateLabel,mount};
if(typeof module==='object'&&module.exports)module.exports=api;else root.P100HistoryTotals=api;
})(globalThis);
