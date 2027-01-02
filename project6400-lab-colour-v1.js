'use strict';
const B=P6400Calendar,BS=P6400BS,R=P6400Replay,P=P6400Public,$=id=>document.getElementById(id),fmt=m=>(m/1000).toLocaleString('en-IN',{maximumFractionDigits:2,minimumFractionDigits:2})+' km';
let data=null,archive=null,published=null,publicRows={AD:[],BS:[]},imports=null,source='public',view=null,selection=null,replayRows=[],replayYear=null,replayCutoff=null,selectedCalendar=null,timer=null;
const calendarMode=()=>$('calendarSelect').value, isBS=()=>calendarMode()==='BS', cal=(y,w)=>isBS()?BS.calendar(y,w):B.calendar(y,w);
const today=Math.floor((Date.now()+19800000)/B.DAY), nowBS=BS.yearAt(today);
const nowYear=Number(new Intl.DateTimeFormat('en',{year:'numeric',timeZone:'Asia/Kolkata'}).format(new Date()));
const cols=['#b86836','#7f8452','#528269','#497e95','#6571a9','#925d8e','#a46d65','#ae914d','#778f58','#4e8c7f','#577ab0','#9470a4'];
function set(id,text){$(id).textContent=text}
function years(ys,selected){$('yearSelect').replaceChildren(...ys.map(y=>{const o=document.createElement('option');o.value=String(y);o.textContent=String(y)+(isBS()?' BS':' AD');return o}));if(ys.length)$('yearSelect').value=String(ys.includes(selected)?selected:ys.at(-1));$('yearSelect').disabled=!ys.length}
function availableYears(preferred){const current=isBS()?nowBS:nowYear;const list=(source==='private'?(imports?.[calendarMode()]||[]):(publicRows[calendarMode()]||[])).map(x=>x.year).sort((a,b)=>a-b);years(list,preferred??current)}
function monthShort(i){return (isBS()?BS.SHORT:B.MONTH)[i]}
function period(c){return (isBS()?'Bikram Sambat':'Gregorian')+' · '+$('weekStart').selectedOptions[0].textContent+' start · IST'+(isBS()?' · '+(c?.evidence==='verified'?'panchang-checked source':'historical table consensus'):'')}
function rangeText(c,a,b){return (isBS()?BS.label(c,a)+' – '+BS.label(c,b)+' ('+B.iso(a)+' – '+B.iso(b)+' AD)':B.iso(a)+' – '+B.iso(b))}
function region(s){return s.kind==='shared'?'Shared':s.joint?monthShort(s.month)+'/'+monthShort(s.toMonth):monthShort(s.month)}
function selectionRender(){const s=view?.cells.find(x=>x.id===selection);document.querySelectorAll('#board button').forEach(b=>{b.classList.toggle('selected',b.dataset.cell===selection);b.setAttribute('aria-pressed',String(b.dataset.cell===selection))});if(!s){set('detailTitle','Select a square');set('detailText','Tap a square to see the recorded mileage and credits.');return}
set('detailTitle',s.kind==='week'?'Week '+s.number+' · '+region(s)+' · '+R.cellStatus(s).label:region(s)+' surplus');
set('detailText',rangeText(view.calendar,s.start,s.end-1)+' · '+(s.kind==='week'?fmt(s.actual)+' actual mileage · ':'')+fmt(s.credit)+' / 100 km credited'+(s.repair?' · '+fmt(s.repair)+' later same-year repair':'')+(s.carry?' · '+fmt(s.carry)+' from later years':'')+(s.end>view.asOf?' · period not ended':''));
}
function render(v){view=v;const c=v.calendar;set('yearHeading',String(c.year)+(isBS()?' BS':' AD'));set('periodLabel',period(c));set('calendarRange',rangeText(c,c.start,c.end-1));set('actualYear',fmt(v.total));set('weekly',v.actualWeeklyFilled+'/'+c.weeks.length);set('monthly',v.actualMonthlyFilled+'/12');set('filled',v.filled+'/64');$('yearbar').style.width=Math.min(100,v.boardCredit/6400000*100)+'%';
const touring=$('layoutSelect').value==='tour',slots=R.positions(v,touring);
const buttons=[];for(let r=7;r>=0;r--)for(let f=0;f<8;f++){const s=slots[(7-r)*8+f],status=R.cellStatus(s),button=document.createElement('button');button.type='button';button.dataset.cell=s.id;button.className='sq '+status.className+((r+f)%2===0?' dark':'')+(s.kind!=='week'?' bonus':'')+(s.joint?' joint':'')+(s.credit>=B.UNIT-1e-5?' done':'')+(s.kind==='week'&&s.end<=v.asOf&&s.credit<B.UNIT-1e-5?' past-short':'');button.style.setProperty('--fill',Math.min(100,s.credit/B.UNIT*100)+'%');button.style.setProperty('--credit-colour',status.fill);button.style.setProperty('--region',s.kind==='shared'?'#826289':cols[s.month]);
const step=document.createElement('span'),mark=document.createElement('span'),amount=document.createElement('span'),reg=document.createElement('span');step.className='step';step.textContent=s.kind==='week'?'W'+s.number:'+';mark.className='mark';mark.textContent=status.mark;amount.className='amount';amount.textContent=s.credit>0&&s.credit<B.UNIT-1e-5?Math.floor(s.credit/1000):'';reg.className='region';reg.textContent=region(s);button.append(step,mark,amount,reg);button.setAttribute('aria-label',(s.kind==='week'?'Week '+s.number:region(s)+' surplus')+', '+region(s)+', '+fmt(s.credit)+' credited, '+status.label);button.onclick=()=>{selection=s.id;selectionRender()};buttons.push(button)}$('board').replaceChildren(...buttons);
$('tourControls').hidden=!touring;$('route').hidden=!touring||!$('showTour').checked; const pts=B.TOUR.map(s=>[(s%8+.5)*100,(7-(s>>3)+.5)*100].join(',')).join(' ');$('path').setAttribute('points',pts);
set('repairCount',String(v.weeks.filter(s=>s.credit>=B.UNIT-1e-5&&s.actual<B.UNIT-1e-5).length));set('regionCounts',c.weeks.filter(w=>!w.joint).length+' monthly weeks · '+c.weeks.filter(w=>w.joint).length+' joint weeks · '+c.bonus.length+' surplus squares');
const rows=[['Weekly original credits',v.weeklyBase],['All surplus mileage',v.surplus],['Same-year repairs',v.repairUsed],['Board credit',v.boardCredit],['Unused reserve',v.reserve],...v.carryIn.map(x=>['Credit received from '+x.year,x.metres]),...v.carryOut.map(x=>['Credit sent back to '+x.year,x.metres])];
$('accounts').replaceChildren(...rows.map(([label,m])=>{const row=document.createElement('div');row.className='row';const a=document.createElement('span'),b=document.createElement('b');a.textContent=label;b.textContent=fmt(m);row.append(a,b);return row}));
$('monthRows').replaceChildren(...v.months.map(m=>{const row=document.createElement('div');row.className='month';const a=document.createElement('span'),bar=document.createElement('div'),fill=document.createElement('i'),b=document.createElement('b');a.textContent=isBS()?BS.MONTH[m.index]:B.MONTH[m.index];bar.className='progress';fill.style.width=Math.min(100,m.total/500000*100)+'%';bar.append(fill);b.textContent=m.start>=v.asOf?'—':(m.total/1000).toFixed(1)+' km';row.append(a,bar,b);return row}));set('yearSummary',v.actualMonthlyFilled+'/12 months ≥500 km');
selectionRender();
}
function stop(){if(timer!==null)clearInterval(timer);timer=null;$('playReplay').textContent='Play'}
function latest(){return Math.max(...replayRows.map(x=>x.asOf))}
function selectedEnd(){return replayRows.find(x=>x.calendar.year===replayYear).asOf}
function horizon(){return $('laterYears').checked?latest():selectedEnd()}
function maxStep(){return Math.max(0,Math.ceil(horizon()-selectedCalendar.start))}
function setStep(step){const n=Math.max(0,Math.min(maxStep(),Math.round(Number(step)||0)));$('replaySlider').max=String(maxStep());$('replaySlider').value=String(n);replayCutoff=Math.min(horizon(),selectedCalendar.start+n);drawFrame()}
function drawFrame(){const result=R.asOf(replayRows,replayYear,replayCutoff),v=result.view;render(v);const atStart=replayCutoff===selectedCalendar.start,day=atStart?selectedCalendar.start:Math.ceil(replayCutoff)-1;
 const yr=isBS()?BS.yearAt(day):null,dual=yr?' · '+BS.label(BS.calendar(yr),day):'';
 set('replayDate',R.displayCutoff(replayCutoff,selectedCalendar.start)+dual);$('replaySlider').setAttribute('aria-valuetext',$('replayDate').textContent);
 $('replayJump').min=B.iso(selectedCalendar.start);$('replayJump').max=B.iso(Math.max(selectedCalendar.start,Math.ceil(horizon())-1));$('replayJump').value=B.iso(day);
 $('prevWeek').disabled=$('prevDay').disabled=atStart;$('nextDay').disabled=$('nextWeek').disabled=replayCutoff>=horizon();$('playReplay').disabled=maxStep()===0;
 set('replayNote',(source==='private'?'Private local history. ':'Published data. ')+(result.boards.filter(b=>b.filled===64).length)+'/'+result.boards.length+' boards complete as of this date. Later credits appear only once earned. '+(replayCutoff>selectedEnd()?'The selected year has ended; later dates may repair it.':''));
}
function update(){stop();let c=null;try{
 if(!$('yearSelect').value)throw Error(isBS()?'No covered BS year available (through 2083 BS; future dates are not estimated).':'No Gregorian year-start coverage');
 const y=Number($('yearSelect').value),w=Number($('weekStart').value);c=cal(y,w);let p;
 if(source==='public'){
   const rows=publicRows[calendarMode()];p=rows.find(x=>x.year===y);if(!p)throw Error('No covered public year');
   replayRows=rows.map(x=>({calendar:cal(x.year,w),values:x.values,asOf:x.asOf}));
   const sync=published?.sync?'Live sync · '+new Date(published.sync).toLocaleString('en-GB',{timeZone:'Asia/Kolkata'})+' IST. ':'';
   set('status','Anup’s public running history · '+(p.assumed?'historical recorded mileage; missing days assumed rest per owner. ':'')+sync+(published?.liveError||''));
 }
 else{const rows=imports[calendarMode()];p=rows.find(x=>x.year===y);replayRows=rows.map(x=>({calendar:cal(x.year,w),values:x.values,asOf:x.asOf}));set('status','Private local history · '+(p.assumed?'archive coverage partly owner-assumed':'imported daily coverage')+' · No upload.')}
 replayYear=y;selectedCalendar=c;const later=latest()>selectedEnd();$('laterLabel').hidden=!later;$('laterYears').checked=later;$('replayPanel').hidden=false;set('exportStatus','');setStep(maxStep());syncVideoRange(true);$('status').classList.remove('error')
 }catch(e){set('status','Unable to show this year: '+e.message);$('status').classList.add('error');$('board').replaceChildren();$('monthRows').replaceChildren();$('accounts').replaceChildren();for(const i of ['actualYear','weekly','monthly','filled','yearSummary','regionCounts','repairCount'])set(i,'—');set('yearHeading',$('yearSelect').value?$('yearSelect').value+(isBS()?' BS':' AD'):'—');set('periodLabel',c?period(c):isBS()?'Bikram Sambat · IST':'Gregorian · IST');set('calendarRange',c?rangeText(c,c.start,c.end-1):'');$('yearbar').style.width='0%';view=null;selection=null;replayRows=[];$('replayPanel').hidden=true;selectionRender()}}
$('replaySlider').oninput=()=>{stop();setStep($('replaySlider').value)};
for(const [id,delta] of [['prevWeek',-7],['prevDay',-1],['nextDay',1],['nextWeek',7]])$(id).onclick=()=>{stop();setStep(Number($('replaySlider').value)+delta)};
$('replayStart').onclick=()=>{stop();setStep(0)};$('replayLatest').onclick=()=>{stop();$('laterYears').checked=latest()>selectedEnd();setStep(maxStep())};
$('yearEnd').onclick=()=>{stop();setStep(Math.ceil(selectedEnd()-selectedCalendar.start))};
$('laterYears').onchange=()=>{stop();setStep($('replaySlider').value);syncVideoRange(false)};
$('replayJump').onchange=()=>{stop();try{setStep(B.date($('replayJump').value)-selectedCalendar.start+1)}catch{}};
function startPlaying(){if(timer!==null){stop();return}if(Number($('replaySlider').value)>=maxStep())setStep(0);$('playReplay').textContent='Pause';timer=setInterval(()=>{let next=Number($('replaySlider').value)+1;setStep(next);if(next>=maxStep())stop()},1000/Number($('replaySpeed').value))}
$('playReplay').onclick=startPlaying;$('replaySpeed').onchange=()=>{if(timer!==null){stop();startPlaying()}};
$('saveSnapshot').onclick=()=>{if(!view)return;stop();set('exportStatus','Preparing local PNG…');try{const canvas=document.createElement('canvas');R.draw(canvas,view,{cutoff:replayCutoff,source,weekStart:$('weekStart').selectedOptions[0].textContent,tour:$('layoutSelect').value==='tour',showTour:$('showTour').checked});const filename='FINLIP-6400-'+view.calendar.year+(isBS()?'BS':'AD')+'-'+B.iso(Math.max(selectedCalendar.start,Math.ceil(replayCutoff)-1))+(replayCutoff===selectedCalendar.start?'-start':'')+'.png';canvas.toBlob(blob=>{if(!blob){set('exportStatus','PNG could not be created in this browser.');return}const a=document.createElement('a'),url=URL.createObjectURL(blob);a.href=url;a.download=filename;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);set('exportStatus','PNG saved locally. Review it before sharing.');},'image/png')}catch(e){set('exportStatus','Could not export: '+e.message)}};
const V=P6400Video, videoFormats=V.formatList(window.MediaRecorder,document.createElement('canvas'));
let videoAbort=null;
$('videoFormat').replaceChildren(...videoFormats.map(f=>{const o=document.createElement('option');o.value=f.ext;o.textContent=f.label;return o}));
function syncVideoRange(reset){
 const min=B.iso(selectedCalendar.start),max=B.iso(Math.max(selectedCalendar.start,Math.ceil(horizon())-1));
 for(const id of ['videoFrom','videoThrough']){const el=$(id);el.min=min;el.max=max;if(reset||!el.value||el.value<min||el.value>max)el.value=id==='videoFrom'?min:max;}
 $('saveVideo').disabled=!videoFormats.length||horizon()<=selectedCalendar.start;
 $('videoFormat').disabled=!videoFormats.length;
 if(!videoFormats.length)set('videoStatus','This browser cannot record video. PNG snapshots still work.');
 else if(reset)set('videoStatus','');
}
$('cancelVideo').onclick=()=>videoAbort?.abort();
$('saveVideo').onclick=async()=>{
 if(videoAbort||!view)return;
 stop();
 const abort=new AbortController();
 try{
  const first=B.date($('videoFrom').value),last=B.date($('videoThrough').value),end=Math.min(last+1,horizon());
  if(first<selectedCalendar.start||last>=Math.ceil(horizon()))throw Error('Dates must be inside the available replay interval.');
  const duration=Number($('videoDuration').value),format=videoFormats.find(x=>x.ext===$('videoFormat').value);
  if(!format)throw Error('Video format unavailable.');
  const cutoffs=V.framePlan(first,end,duration),rows=replayRows,year=replayYear,cal=selectedCalendar,opt={source,weekStart:$('weekStart').selectedOptions[0].textContent,tour:$('layoutSelect').value==='tour',showTour:$('showTour').checked};
  const controls=[...document.querySelectorAll('button,input,select')].filter(el=>el.id!=='cancelVideo'),previous=controls.map(el=>el.disabled);
  controls.forEach(el=>el.disabled=true);videoAbort=abort;$('cancelVideo').disabled=false;$('videoProgress').hidden=false;$('videoProgress').value=0;
  try{
   const result=await V.record({canvas:document.createElement('canvas'),stage:document.createElement('canvas'),format,cutoffs,duration,signal:abort.signal,draw:(canvas,cutoff)=>R.draw(canvas,R.asOf(rows,year,cutoff).view,{...opt,cutoff}),onProgress:(fraction,cutoff)=>{$('videoProgress').value=fraction;set('videoStatus','Recording locally · '+Math.floor(fraction*100)+'% · '+R.displayCutoff(cutoff,cal.start));}});
   const filename='FINLIP-6400-'+year+(cal.system==='BS'?'BS':'AD')+'-'+B.iso(first)+'-to-'+B.iso(Math.ceil(end)-1)+'.'+result.ext;
   const a=document.createElement('a'),url=URL.createObjectURL(result.blob);a.href=url;a.download=filename;a.click();setTimeout(()=>URL.revokeObjectURL(url),60000);
   set('videoStatus','Saved '+result.ext.toUpperCase()+' locally · '+(result.blob.size/1048576).toFixed(1)+' MB. Review it before sharing.');
  }finally{controls.forEach((el,i)=>el.disabled=previous[i]);videoAbort=null;$('cancelVideo').disabled=true;$('videoProgress').hidden=true;}
 }catch(e){set('videoStatus',abort.signal.aborted?'Video export cancelled. Nothing saved.':'Video export unavailable: '+e.message+' PNG snapshots remain available.');}
};
async function refresh(){
 stop();set('status','Loading Anup’s public running history…');$('refresh').disabled=true;
 try{
  if(!archive){const a=await fetch('running-distance-history.json?v=20270102b',{credentials:'omit'});if(!a.ok)throw Error('Historical archive unavailable');archive=await a.json();P.validate(archive);}
  let live=null;try{const r=await fetch('https://finlip-api.anupok.workers.dev/api/running/charts',{cache:'no-store',credentials:'omit'});if(!r.ok)throw Error();live=await r.json();}catch{}
  const joined=P.merge(archive,live),rows={AD:P.rows(joined,'AD'),BS:P.rows(joined,'BS')};
  // Do not replace an already valid, newer live snapshot with a failed refresh.
  if(published?.sync&&joined.end<published.end&&joined.liveError)throw Error(joined.liveError);
  published=joined;data=live;publicRows=rows;source='public';imports=null;availableYears();selection=null;update();
 }catch(e){set('status','Refresh failed: '+e.message+'; previous view unchanged.');}
 finally{$('refresh').disabled=false;}
}
$('refresh').onclick=refresh;$('calendarSelect').onchange=()=>{selection=null;availableYears();update()};$('yearSelect').onchange=()=>{selection=null;update()};$('weekStart').onchange=()=>{selection=null;update()};$('layoutSelect').onchange=()=>{if(view)render(view)};$('showTour').onchange=()=>{$('route').hidden=!$('showTour').checked||$('layoutSelect').value!=='tour'};
$('importButton').onclick=()=>$('importFile').click();$('importFile').onchange=async()=>{const f=$('importFile').files[0];$('importFile').value='';if(!f)return;try{if(f.size>30*1024*1024)throw Error('File exceeds 30 MB');const raw=JSON.parse(await f.text());let ad=[],bs=[],adError=null,bsError=null;try{ad=B.parseImport(raw)}catch(e){adError=e}try{bs=raw?.format==='FINLIP-private-load-history'?B.parseImport(raw,BS.years().map(y=>BS.calendar(y))):BS.byGregorianRows(ad)}catch(e){bsError=e}if(!ad.length&&!bs.length)throw adError||bsError||Error('No covered calendar year');imports={AD:ad,BS:bs};source='private';availableYears();selection=null;update()}catch(e){set('status','Import refused: '+e.message+'; previous view unchanged.')}};
availableYears();refresh();
