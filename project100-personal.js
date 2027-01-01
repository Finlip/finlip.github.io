'use strict';
// Private import adapter for the shared Project 100 dashboard.
const P100Personal=(()=>{
 const DAY=86400,WEEK=7*DAY,KEY='finlip-project100-personal-v1';
 const iso=t=>new Date(t*1000).toISOString().slice(0,10);
 const mon=t=>{const d=Math.floor(t/DAY)*DAY;return d-((new Date(d*1000).getUTCDay()+6)%7)*DAY;};
 const clean=s=>String(s??'').trim().replace(/^\uFEFF/,'');
 function rows(text){
  const out=[];let row=[],field='',quoted=false;
  for(let i=0;i<text.length;i++){const c=text[i];if(quoted){if(c==='"'){if(text[i+1]==='"'){field+='"';i++;}else quoted=false;}else field+=c;}
   else if(c==='"'&&!field)quoted=true;else if(c===','){row.push(field);field='';}else if(c==='\n'||c==='\r'){if(c==='\r'&&text[i+1]==='\n')i++;row.push(field);if(row.some(x=>x.trim()))out.push(row);row=[];field='';}else field+=c;}
  if(quoted)throw Error('Unclosed CSV quote. Check the exported file.');
  row.push(field);if(row.some(x=>x.trim()))out.push(row);return out;
 }
 function parse(text,offset,unit){
  const a=rows(text);if(a.length<2)throw Error('CSV has no activities.');
  const head=a.shift().map(x=>clean(x).toLowerCase()),find=(...names)=>head.findIndex(x=>names.includes(x));
  const strava=head.includes('activity date')&&head.includes('activity type');
  const dateIndex=find('activity date','date','start_date','start date','start time','start_time');
  const distanceIndex=find('distance','distance_km','distance (km)','kilometres','km','distance_m','distance (m)','distance_miles','miles');
  const typeIndex=find('activity type','sport','type','sport_type'),durationIndex=find('elapsed time','elapsed_seconds','duration_seconds','duration (s)','duration');
  const idIndex=find('activity id','id');
  if(dateIndex<0||distanceIndex<0)throw Error('Choose Strava activities.csv, or a CSV with date and distance columns.');
  const activities=[],seen=new Set();let skipped=0,bad=0,duplicates=0,estimated=0;
  for(const r of a){
   const sport=clean(r[typeIndex]).toLowerCase().replace(/[ _-]/g,'');
   if(typeIndex>=0&&!['run','running','trailrun','trailrunning','virtualrun','treadmillrun'].includes(sport)){skipped++;continue;}
   const key=idIndex>=0?clean(r[idIndex]):'';
   if(key&&seen.has(key)){duplicates++;continue;}
   const raw=clean(r[dateIndex]);
   let start;
   if(/^\d{4}-\d{2}-\d{2}$/.test(raw))start=Date.parse(raw+'T00:00:00Z')/1000;
   else if(strava) start=Date.parse(raw+(/[zZ]|(?:[+-]\d\d:?\d\d)$|\b(?:GMT|UTC)\b/.test(raw)?'':' UTC'))/1000+offset*60;
   else {const explicitZone=/(?:Z|[+-]\d\d:?\d\d)$/i.test(raw);start=Date.parse(explicitZone?raw:/^\d{4}-\d{2}-\d{2}T/.test(raw)?raw+'Z':raw+' UTC')/1000+(explicitZone?offset*60:0);}
   let d=Number(clean(r[distanceIndex]).replace(/,/g,'')),dur=Number(clean(r[durationIndex]));
   const h=head[distanceIndex],factor=h==='distance_m'||h==='distance (m)'?1:h==='distance_miles'||h==='miles'?1609.344:h==='distance_km'||h==='distance (km)'||h==='kilometres'||h==='km'||strava?1000:unit==='mi'?1609.344:unit==='m'?1:1000;
   if(!Number.isFinite(start)||!clean(r[distanceIndex])||!Number.isFinite(d)||d<=0||d*factor>1e7){bad++;continue;}
   if(!Number.isFinite(dur)||dur<=0||dur>WEEK*4){dur=DAY;start=Math.floor(start/DAY)*DAY;estimated++;}
   if(key)seen.add(key);activities.push([start,start+dur,d*factor]);
  }
  if(!activities.length)throw Error('No valid running activities found. Check the column names and values.');
  activities.sort((a,b)=>a[0]-b[0]);return {activities,skipped,bad,duplicates,estimated,strava};
 }
 function makeData(saved){
  const {activities,offset,threshold,from,asof,estimated,skipped,bad,duplicates}=saved;
  if(!Array.isArray(activities)||!activities.length||activities.length>100000||!Number.isFinite(offset)||offset<-840||offset>840||!Number.isFinite(threshold)||threshold<=0||threshold>1000||!Number.isFinite(asof)||activities.some(r=>!Array.isArray(r)||r.length!==3||!r.every(Number.isFinite)||r[1]<=r[0]||r[2]<=0))throw Error('Invalid saved running data.');
  const first=mon(from?Date.parse(from+'T00:00:00Z')/1000:activities[0][0]),last=mon(asof);
  if(!Number.isFinite(first)||last<first||last-first>WEEK*3000)throw Error('Choose a start date within the imported history and no more than 3000 weeks before the snapshot.');
  const changes=new Map();for(const [s,e,m] of activities){const a=Math.max(s,first),b=Math.min(e,asof);if(b<=a)continue;const v=m/(e-s);changes.set(a,(changes.get(a)||0)+v);changes.set(b,(changes.get(b)||0)-v);}
  const events=[...changes].sort((a,b)=>a[0]-b[0]);let rate=0,j=0,pos=first;
  const weeks=[];
  for(let a=first;a<=last;a+=WEEK){
   const stop=Math.min(a+WEEK,asof),pts=[[0,0]];let total=0;
   const add=t=>{total+=(t-pos)*rate;pos=t;const point=[t-a,Math.max(0,Math.round(total*1000)/1000)];if(pts.at(-1)[0]===point[0])pts[pts.length-1]=point;else pts.push(point);};
   while(j<events.length&&events[j][0]<=stop){const [t,v]=events[j++];add(t);rate+=v;if(Math.abs(rate)<1e-10)rate=0;}
   add(stop);weeks.push({id:'W'+(weeks.length+1),startDate:iso(a),durationSec:WEEK,observedSec:stop-a,complete:stop===a+WEEK,totalM:pts.at(-1)[1],points:pts});
  }
  const label='UTC'+(offset>=0?'+':'−')+String(Math.floor(Math.abs(offset)/60)).padStart(2,'0')+':'+String(Math.abs(offset)%60).padStart(2,'0');
  return {version:1,personal:true,timezone:label,offset,threshold,lastSyncedAt:new Date((asof-offset*60)*1000).toISOString(),weeks,months:[],distanceMethod:(saved.sample?'Synthetic sample data; ':'Local CSV import; ')+activities.length+' running records, '+(skipped||0)+' non-running rows excluded, '+(bad||0)+' invalid rows skipped, '+(duplicates||0)+' duplicates skipped. '+(estimated||0)+' activities without duration distributed over their recorded day. Dates use '+label+'. Missing dates count as zero recorded distance.',saved};
 }
 function allSummary(weeks,threshold){
  const DAY=86400,sec=s=>Date.parse(s+'T00:00:00Z')/1000,start=sec(weeks[0].startDate),last=weeks.at(-1),end=sec(last.startDate)+last.observedSec;
  const sample=(w,t)=>{let lo=0,hi=w.points.length-1;while(lo<hi){const mid=Math.ceil((lo+hi)/2);if(w.points[mid][0]<=t)lo=mid;else hi=mid-1;}if(lo===w.points.length-1)return w.points[lo][1];const [x,y]=w.points[lo],[a,b]=w.points[lo+1];return y+(b-y)*(t-x)/(a-x);};
  function aggregate(a,b,id){const stop=Math.min(b,end),pts=[[0,0]];let total=0;const push=(x,y)=>{let pt=[x-a,Math.round(y*1000)/1000];if(pts.at(-1)[0]===pt[0])pts[pts.length-1]=pt;else pts.push(pt);};for(const w of weeks){const s=sec(w.startDate),x=Math.max(s,a),y=Math.min(s+w.observedSec,stop);if(y<=x)continue;let base=total,initial=sample(w,x-s);push(x,base);for(const [t,m] of w.points)if(s+t>x&&s+t<y)push(s+t,base+m-initial);total=base+sample(w,y-s)-initial;push(y,total);}push(stop,total);return{id,startDate:iso(a),durationSec:b-a,observedSec:stop-a,complete:stop===b,totalM:Math.round(total*1000)/1000,points:pts};}
  const calendar=k=>{const d=new Date(start*1000),out=[];let a=Date.UTC(d.getUTCFullYear(),k==='month'?d.getUTCMonth():0,1)/1000;while(a<end){let z=new Date(a*1000),b=k==='month'?Date.UTC(z.getUTCFullYear(),z.getUTCMonth()+1,1)/1000:Date.UTC(z.getUTCFullYear()+1,0,1)/1000;out.push(aggregate(a,b,iso(a).slice(0,k==='month'?7:4)));a=b;}return out;};
  let run=0,best=0; for(const w of weeks){if(w.complete){run=w.totalM>=threshold*1000?run+1:0;best=Math.max(best,run);}}
  return {id:'all',summary:true,startDate:weeks[0].startDate,endDate:iso(end),active:!last.complete,completed:run,best,weeks,months:calendar('month'),years:calendar('year')};
 }
 function allStreaks(weeks,threshold){return [allSummary(weeks,threshold),...buildProject100Streaks(weeks,null,threshold)];}
 function storageGet(){try{return JSON.parse(localStorage.getItem(KEY)||'null')}catch{return null;}}
 function save(v){try{if(v)localStorage.setItem(KEY,JSON.stringify(v));else localStorage.removeItem(KEY);return true;}catch{return false;}}
 function download(text,name,type){const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([text],{type}));a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);}
 function setup(){
  const el=document.getElementById('loadState');el.className='personal-setup';el.innerHTML='<h1>Make it your own</h1><p>Project 100 is free to use. Pick a CSV on your device; nothing is uploaded or sent to FINLIP.</p><p><a href="project100-manual.html">Read the manual</a> · <a href="project100.html">See Anup’s Project 100</a></p><form id="personalForm"><p><label>Running CSV<br><input id="personalFile" type="file" accept=".csv,text/csv" required></label></p><div class="row"><label>Weekly goal (km)<br><input id="personalGoal" type="number" min="1" max="1000" value="100" required></label><label>UTC offset (minutes)<br><input id="personalOffset" type="number" min="-840" max="840" step="15" value="'+Math.round(-new Date().getTimezoneOffset())+'"></label><label>Distance unit (simple CSV)<br><select id="personalUnit"><option value="km">Kilometres</option><option value="mi">Miles</option><option value="m">Metres</option></select></label><label>Start date (optional)<br><input id="personalFrom" type="date"></label></div><p class="small">Strava exports use UTC dates and kilometres; a date-only CSV is interpreted in the selected local calendar. Start date includes the Monday of that week. Dates without recorded runs count as zero.</p><p><label><input id="personalRemember" type="checkbox"> Remember this project in this browser</label></p><button id="personalOpen" type="submit">Open my dashboard</button> <button id="personalDemo" type="button">Try sample data</button></form><p id="personalError" class="small" role="status"></p><p id="resumeRow" hidden><button id="personalResume">Continue saved project</button> <button id="personalForget">Forget saved project</button></p>';
  document.title='Your Project 100 — FINLIP';
  const $=id=>document.getElementById(id),old=storageGet();if(old){$('resumeRow').hidden=false;$('personalGoal').value=old.threshold;$('personalOffset').value=old.offset;$('personalFrom').value=old.from||'';}
  return new Promise(resolve=>{
   function finish(s,remember){try{const d=makeData(s);if(remember&&!save(s))$('personalError').textContent='Browser storage unavailable; please keep your original CSV.';resolve(d);}catch(e){$('personalError').textContent=e.message;}}
   $('personalForm').onsubmit=async e=>{e.preventDefault();$('personalError').textContent='Reading locally…';try{const file=$('personalFile').files[0];if(!file||file.size>25*1024*1024)throw Error('Select a CSV under 25 MB.');const offset=Number($('personalOffset').value),threshold=Number($('personalGoal').value),result=parse(await file.text(),offset,$('personalUnit').value);const asof=result.activities.reduce((max,x)=>Math.max(max,x[1]),Date.now()/1000+offset*60);finish({...result,offset,threshold,from:$('personalFrom').value,asof},$('personalRemember').checked);}catch(error){$('personalError').textContent=error.message;}};
   $('personalDemo').onclick=()=>{const offset=Number($('personalOffset').value),threshold=Number($('personalGoal').value),asof=Date.now()/1000+offset*60,week=mon(asof),activities=[];for(let w=3;w>=1;w--)for(let j=0;j<5;j++){let start=week-w*WEEK+j*DAY+6*3600;activities.push([start,start+2*3600,(w===2?20:24)*1000]);}finish({activities,offset,threshold,from:'',asof,estimated:0,skipped:0,bad:0,duplicates:0,sample:true},false);};
   $('personalResume').onclick=()=>finish(old,true);$('personalForget').onclick=()=>{save(null);$('resumeRow').hidden=true;};
  });
 }
 function dailyCSV(saved){
  const sums=new Map();for(const [s,e,m] of saved.activities){let a=Math.max(s,saved.from?mon(Date.parse(saved.from+'T00:00:00Z')/1000):s);while(a<e){let b=Math.min(e,(Math.floor(a/DAY)+1)*DAY),day=iso(a);sums.set(day,(sums.get(day)||0)+m*(b-a)/(e-s));a=b;}}return 'date,distance_km\n'+[...sums].sort((a,b)=>a[0].localeCompare(b[0])).map(([d,m])=>d+','+(m/1000).toFixed(6)).join('\n');
 }
 return {parse,makeData,allStreaks,setup,download,dailyCSV};
})();
