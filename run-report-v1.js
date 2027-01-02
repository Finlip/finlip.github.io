/* FINLIP standalone report: one file, no network, explicit GPS opt-in.
   Shares the current versioned math functions by embedding their exact source. */
(function(root){
'use strict';
function startReport(){
 'use strict';
 const $=id=>document.getElementById(id), text=(id,value)=>{$(id).textContent=value};
 const p=JSON.parse($('run-data').textContent),m=jRunMath(p.records,p.breaks,p.qualityJumps);
 if(!m){text('status','This report has no consistent usable distance/time samples.');return}
 const fmt=s=>{if(!Number.isFinite(s))return '—';const q=Math.round(s*10);return Math.floor(q/36000)+':'+String(Math.floor(q/600)%60).padStart(2,'0')+':'+String(Math.floor(q/10)%60).padStart(2,'0')+'.'+q%10};
 const pace=s=>{if(!Number.isFinite(s))return '—';const q=Math.round(s*10);return Math.floor(q/600)+':'+String(Math.floor(q/10)%60).padStart(2,'0')+'.'+q%10+'/km'};
 const km=d=>(d/1000).toFixed(3),n=(x,d=0)=>Number.isFinite(x)?x.toFixed(d):'—';
 const {D,T}=m, ns='http://www.w3.org/2000/svg';
 const svgEl=(tag,attrs={},content)=>{const a=document.createElementNS(ns,tag);for(const [k,v] of Object.entries(attrs))a.setAttribute(k,String(v));if(content!==undefined)a.textContent=content;return a};
 const fmtMetric=(k,s)=>{const info=metrics[k],v=s[k];return k==='pace'?pace(v):Number.isFinite(v)?n(v,info[1])+' '+info[0]:'—'};
 const metrics={pace:['s/km',1,-1],hr:['bpm',0,0],cad:['spm',0,1],power:['W',0,2],elev:['m',1,3],speed:['m/s',2,4]};
 text('title',p.title);document.title=p.title+' · FINLIP offline report';
 text('provenance',p.fileFormat+' · '+(p.distanceSource==='gps'?'GPS-derived distance':'Device distance')+' · '+p.records.length.toLocaleString()+' recorded samples');
 text('privacy',(p.coordinates?'GPS coordinates are embedded in this file.':'GPS coordinates are NOT embedded in this file.')+' Sensor/time/distance samples are embedded. Share only with people you want to have those data. No map tiles, ads or network requests.');
 text('quality',(m.offset?'Recording begins at raw '+n(m.t0,3)+' s / '+n(m.d0,3)+' m. Missing opening not inferred. ':'')+(m.qualityBreaks.length?m.qualityBreaks.length+' flagged adjacent intervals, including '+m.suspects.length+' suspect jumps. Marked section estimates are not records.':'No flagged adjacent intervals detected. This is not proof of complete device recording.'));
 text('whole',km(D)+' km · '+fmt(T)+' elapsed · '+pace(T*1000/D));
 $('from').max=$('to').max=D/1000;
 let selected=null,sections=[],metric='pace';
 const coverage=(s,k)=>{let i=metrics[k][2];return i<0?'':Number.isFinite(s[k])?' ('+n(s.coverage[i]*100,1)+'% sampled)':''};
 function select(a,b,exact=null){
  if(!(Number.isFinite(a)&&Number.isFinite(b)&&a>=0&&b<=D+1e-7&&b>a)){text('status','Choose an increasing range within the recorded distance.');return}
  a=Math.min(D,a);b=Math.min(D,b);selected=m.stats(a,b,exact);$('from').value=String(a/1000);$('to').value=String(b/1000);
  text('status',selected.gap?'Flagged raw estimate crosses a suspect or missing interval.':'Selected observed interval; elapsed time includes pauses.');
  text('range',km(a)+'–'+km(b)+' km');text('elapsed',fmt(selected.dt));text('pace',pace(selected.pace));text('clock',fmt(selected.ta)+' to '+fmt(selected.tb)+' on sample-relative clock');
  for(const k of ['hr','cad','power','elev','speed'])text(k,fmtMetric(k,selected)+coverage(selected,k));
  drawChart();drawRoute();
 }
 function sectionsFor(){
  const count=Number($('sections').value);sections=[];
  for(let i=0;i<count;i++)sections.push(m.stats(D*i/count,D*(i+1)/count));
  const body=$('rows');body.replaceChildren();
  for(const s of sections){const tr=document.createElement('tr'),td=document.createElement('td'),b=document.createElement('button');b.type='button';b.textContent=km(s.a)+'–'+km(s.b);b.onclick=()=>select(s.a,s.b,s);td.append(b);tr.append(td);
   for(const x of [fmt(s.dt),pace(s.pace),fmtMetric('hr',s)+coverage(s,'hr'),fmtMetric('cad',s)+coverage(s,'cad'),fmtMetric('power',s)+coverage(s,'power'),s.gap?'Flagged':'Observed']){const c=document.createElement('td');c.textContent=x;tr.append(c)}body.append(tr)}
  drawChart()
 }
 function drawChart(){
  const chart=$('chart');chart.replaceChildren();if(!sections.length)return;
  const valid=sections.map(s=>s[metric]).filter(Number.isFinite);if(!valid.length){chart.append(svgEl('text',{x:20,y:40,fill:'currentColor'},'No observed samples for this metric.'));return;}
  let max=Math.max(...valid,1e-9),min=Math.min(0,...valid);if(max<=min)max=min+1;
  const X=55,W=620,H=190,Y=20,step=W/sections.length;
  chart.append(svgEl('line',{x1:X,x2:X+W,y1:Y+H,y2:Y+H,stroke:'currentColor',opacity:'.35'}));
  const y=v=>Y+H-(v-min)/(max-min)*H;
  chart.append(svgEl('text',{x:5,y:14,fill:'currentColor','font-size':11},metric==='pace'?pace(max):n(max,1)+' '+metrics[metric][0]));
  for(let i=0;i<sections.length;i++){
   const s=sections[i],v=s[metric],x=X+step*i+2;let chosen=selected&&s.b>selected.a&&s.a<selected.b;
   if(!Number.isFinite(v)){chart.append(svgEl('text',{x:x+step/3,y:Y+H-5,fill:'currentColor'},'–'));continue}
   const r=svgEl('rect',{x,y:Math.min(y(v),y(0)),width:Math.max(1,step-4),height:Math.max(1,Math.abs(y(v)-y(0))),fill:s.gap?'#c06148':chosen?'#499b91':'#708aab',rx:2,tabindex:0,role:'button','aria-label':km(s.a)+' to '+km(s.b)+' km '+fmtMetric(metric,s)+(s.gap?' flagged':'')});r.append(svgEl('title',{},km(s.a)+'–'+km(s.b)+' km · '+fmtMetric(metric,s)+coverage(s,metric)+(s.gap?' · flagged raw estimate':'')));r.onclick=()=>select(s.a,s.b,s);r.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();select(s.a,s.b,s)}};chart.append(r)
  }
  chart.append(svgEl('text',{x:X,y:235,fill:'currentColor','font-size':13},'0 km'),svgEl('text',{x:X+W,y:235,fill:'currentColor','font-size':13,'text-anchor':'end'},km(D)+' km'));
 }
 // A north-up geometric trace; no basemap. Break at missing GPS, known gaps and jumps.
 const routeGroups=[];let previousLon=null,group=null,br=new Set(m.qualityBreaks);
 for(let i=0;i<p.records.length;i++){const r=p.records[i];if(br.has(i))group=null;if(!Number.isFinite(r[2])||!Number.isFinite(r[3])||Math.abs(r[2])>90||Math.abs(r[3])>180){group=null;continue}
  let lon=r[3];if(previousLon!==null)lon+=360*Math.round((previousLon-lon)/360);previousLon=lon;
  if(!group){group=[];routeGroups.push(group)}group.push({lat:r[2],lon,d:m.ds[i]});
 }
 const points=routeGroups.flat();$('route-panel').hidden=!p.coordinates||points.length<2;
 let project=null;if(points.length){let loX=Infinity,hiX=-Infinity,loY=Infinity,hiY=-Infinity;for(const q of points){loX=Math.min(loX,q.lon);hiX=Math.max(hiX,q.lon);loY=Math.min(loY,q.lat);hiY=Math.max(hiY,q.lat)}const c=Math.max(.001,Math.cos((loY+hiY)/2*Math.PI/180)),s=Math.min(640/Math.max((hiX-loX)*c,1e-9),300/Math.max(hiY-loY,1e-9));project=q=>[350+(q.lon-(loX+hiX)/2)*c*s,170-(q.lat-(loY+hiY)/2)*s]}
 function drawRoute(){
  if(!project||$('route-panel').hidden)return;const svg=$('route');svg.replaceChildren();const every=Math.max(1,Math.ceil(points.length/12000));
  for(const g of routeGroups){if(g.length<2)continue;const pts=g.filter((_,i)=>i===0||i===g.length-1||i%every===0);svg.append(svgEl('polyline',{points:pts.map(q=>project(q).map(v=>v.toFixed(2)).join(',')).join(' '),fill:'none',stroke:'#708aab','stroke-width':2,'stroke-linecap':'round','stroke-linejoin':'round'}));
   if(selected){let run=[];const flush=()=>{if(run.length>1)svg.append(svgEl('polyline',{points:run.filter((_,i)=>i===0||i===run.length-1||i%every===0).map(q=>project(q).map(v=>v.toFixed(2)).join(',')).join(' '),fill:'none',stroke:'#499b91','stroke-width':4,'stroke-linecap':'round'}));run=[]};for(let i=1;i<g.length;i++){const a=g[i-1],b=g[i];if(b.d<=selected.a||a.d>=selected.b||b.d===a.d){flush();continue}const at=d=>{const f=(d-a.d)/(b.d-a.d);return {lat:a.lat+f*(b.lat-a.lat),lon:a.lon+f*(b.lon-a.lon)}};if(!run.length)run.push(at(Math.max(a.d,selected.a)));run.push(at(Math.min(b.d,selected.b)))}flush()}
  }
 }
 $('apply').onclick=()=>select(Number($('from').value)*1000,Number($('to').value)*1000);$('whole-button').onclick=()=>select(0,D);$('sections').onchange=sectionsFor;$('metric').onchange=e=>{metric=e.target.value;drawChart()};
 $('effort-mode').onchange=()=>{const time=$('effort-mode').value==='time';$('target-label').textContent=time?'Minutes':'Distance (m)';$('target').value=time?'30':'1000';$('first').disabled=$('best').disabled=true;text('first-value','—');text('best-value','—');text('result','Choose a target, then calculate.')};
 let pair=[];function calc(){const time=$('effort-mode').value==='time',v=Number($('target').value)*(time?60:1);pair=[];if(!(Number.isFinite(v)&&v>0&&v<=(time?T:D))){text('first-value','—');text('best-value','—');text('result','Target exceeds the observed run or is invalid.');$('first').disabled=$('best').disabled=true;return}
  pair=[false,true].map(rolling=>time?m.durationEffort(v,rolling):m.effort(v,rolling));const desc=q=>!q?'No qualifying interval':(time?km(q.d)+' km':fmt(q.dt)+' · '+pace(q.dt*1000/(q.b-q.a)))+' · '+km(q.a)+'–'+km(q.b)+' km';
  text('first-value',desc(pair[0]));text('best-value',desc(pair[1]));$('first').disabled=!pair[0]||pair[0].b<=pair[0].a;$('best').disabled=!pair[1]||pair[1].b<=pair[1].a;text('result',(m.offset?'Opening starts at the first recorded sample, not confirmed activity start. ':'')+(m.qualityBreaks.length||m.offset?'Best qualifying observed interval only; a complete activity record cannot be established.':'Qualifying recorded samples; elapsed pauses included.'));
 }
 $('calculate').onclick=calc;$('target').oninput=()=>{$('first').disabled=$('best').disabled=true;text('first-value','—');text('best-value','—');text('result','Choose Calculate to update results.')};$('first').onclick=()=>pair[0]&&select(pair[0].a,pair[0].b,pair[0]);$('best').onclick=()=>pair[1]&&select(pair[1].a,pair[1].b,pair[1]);
 if(Array.isArray(p.selection)&&p.selection[1]>p.selection[0]){let exact=null;if(Array.isArray(p.selectionTime)){const [ta,tb]=p.selectionTime;if(Number.isFinite(ta)&&Number.isFinite(tb)&&ta>=0&&tb<=T&&tb>=ta&&Math.abs(m.distAt(ta)-p.selection[0])<1e-5&&Math.abs(m.distAt(tb)-p.selection[1])<1e-5)exact={ta,tb}}select(p.selection[0],p.selection[1],exact)}
 if(!selected)select(0,D);sectionsFor();$('target').value=String(Math.min(1000,D));calc();
}
function createReport(project,includeCoordinates,engine){
 if(!engine||engine.version!==1)throw Error('Run math v1 unavailable');
 const breaks=Array.isArray(project.breaks)?project.breaks:[],prior=Array.isArray(project.qualityJumps)?project.qualityJumps:[];
 const m=engine.runMath(project.records,breaks,prior);if(!m)throw Error('No usable recorded samples');
 const records=project.records.map(x=>Array.from({length:9},(_,i)=>!includeCoordinates&&(i===2||i===3)?null:Number.isFinite(x[i])?x[i]:null));
 const coords=!!includeCoordinates&&records.some(x=>Number.isFinite(x[2])&&Number.isFinite(x[3])&&Math.abs(x[2])<=90&&Math.abs(x[3])<=180);
 const p={title:String(project.title||'Run').slice(0,200),fileFormat:['FIT','GPX','TCX','KML','JSON'].includes(project.fileFormat)?project.fileFormat:'FINLIP project',distanceSource:project.distanceSource==='gps'?'gps':'device',coordinates:coords,records,breaks,qualityJumps:m.suspects.map(x=>x.index),selection:project.selection,selectionTime:project.selectionTime};
 const json=JSON.stringify(p).replace(/[<>&\u2028\u2029]/g,c=>'\\u'+c.charCodeAt(0).toString(16).padStart(4,'0'));
 const engineCode=engine.trackDistance.toString()+'\n'+engine.runMath.toString();
 const html='<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'unsafe-inline\'; style-src \'unsafe-inline\'; connect-src \'none\'; img-src \'none\'; base-uri \'none\'; form-action \'none\'; object-src \'none\'"><title>FINLIP offline report</title><style>'+CSS+'</style></head><body>'+BODY+'<script id="run-data" type="application/json">'+json+'</script><script>'+engineCode+'\n('+startReport.toString()+')();</script></body></html>';
 return html;
}
const CSS=':root{color-scheme:light dark;--bg:#f6f4eb;--paper:#fffdf8;--ink:#183447;--sub:#546979;--border:#d2dcd8;--accent:#26796b}@media(prefers-color-scheme:dark){:root{--bg:#0e1b25;--paper:#172a38;--ink:#e8f5fa;--sub:#b0c4cf;--border:#344c58;--accent:#86d1bd}}*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.5 system-ui,sans-serif}main{max-width:1000px;margin:auto;padding:18px}section{background:var(--paper);border:1px solid var(--border);border-radius:16px;padding:16px;margin:16px 0}h1,h2,p{margin:.45em 0}h1{font-size:clamp(1.7rem,5vw,2.7rem);overflow-wrap:anywhere}h2{font-size:1.25rem}.brand{letter-spacing:.14em;color:var(--accent);font-weight:700;font-size:.82rem}.note{color:var(--sub);font-size:.9rem;overflow-wrap:anywhere}.row{display:flex;flex-wrap:wrap;gap:8px;align-items:end}label{display:grid;gap:4px;font-size:.9rem}input,select,button{font:inherit;max-width:100%;border:1px solid var(--border);border-radius:8px;padding:7px 10px;color:var(--ink);background:var(--paper)}input{width:9rem}button{cursor:pointer}button:disabled{opacity:.45;cursor:default}button:focus-visible,rect:focus-visible{outline:3px solid var(--accent)}.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,170px),1fr));gap:10px;margin:12px 0}.card{padding:10px;border:1px solid var(--border);border-radius:9px;min-width:0}.card span{display:block;color:var(--sub);font-size:.85rem}.card strong{overflow-wrap:anywhere}svg{width:100%;height:auto;display:block}rect[role=button]{cursor:pointer}.scroll{overflow:auto}table{border-collapse:collapse;width:100%;font-size:.9rem}td,th{white-space:nowrap;text-align:left;padding:6px;border-bottom:1px solid var(--border)}[hidden]{display:none!important}';
const BODY='<main><div class="brand">FINLIP / OFFLINE RUN ANALYSIS</div><h1 id="title">Run</h1><p id="provenance" class="note"></p><h2 id="whole"></h2><p id="quality" class="note"></p><p id="privacy" class="note"></p><section><h2>Inspect a section</h2><div class="row"><label>From km<input type="number" min="0" step="any" id="from"></label><label>To km<input type="number" min="0" step="any" id="to"></label><button id="apply">Analyse selection</button><button id="whole-button">Whole run</button></div><p id="status" class="note" role="status"></p><div class="grid"><div class="card"><span>Distance range</span><strong id="range"></strong></div><div class="card"><span>Elapsed</span><strong id="elapsed"></strong></div><div class="card"><span>Elapsed pace</span><strong id="pace"></strong></div><div class="card"><span>Heart rate</span><strong id="hr"></strong></div><div class="card"><span>Cadence</span><strong id="cad"></strong></div><div class="card"><span>Power</span><strong id="power"></strong></div><div class="card"><span>Elevation</span><strong id="elev"></strong></div><div class="card"><span>Speed</span><strong id="speed"></strong></div></div><p class="note" id="clock"></p></section><section><h2>From first sample vs fastest qualifying interval</h2><div class="row"><label>Target type<select id="effort-mode"><option value="distance">Distance</option><option value="time">Duration</option></select></label><label><span id="target-label">Distance (m)</span><input id="target" type="number" min="0" step="any"></label><button id="calculate">Calculate</button></div><div class="grid"><div class="card"><span>Opening</span><strong id="first-value"></strong><br><button id="first">Inspect opening</button></div><div class="card"><span>Rolling best</span><strong id="best-value"></strong><br><button id="best">Inspect rolling best</button></div></div><p id="result" class="note" role="status"></p></section><section><h2>Distance sections</h2><div class="row"><label>Equal-distance sections<select id="sections"><option>4</option><option selected>10</option><option>20</option><option>40</option></select></label><label>Chart metric<select id="metric"><option value="pace">Elapsed pace</option><option value="hr">Heart rate</option><option value="cad">Cadence</option><option value="power">Power</option><option value="elev">Elevation</option><option value="speed">Speed</option></select></label></div><p class="note">Select a bar or table range to inspect it. Green = overlap with selection; red = flagged raw estimate. Sensor averages exclude missing and suspect intervals.</p><svg id="chart" viewBox="0 0 700 245" role="img" aria-label="Distance section chart"></svg><div class="scroll"><table><thead><tr><th>km range</th><th>Elapsed</th><th>Pace</th><th>HR</th><th>Cadence</th><th>Power</th><th>Quality</th></tr></thead><tbody id="rows"></tbody></table></div></section><section hidden id="route-panel"><h2>Offline route trace</h2><p class="note">Geometric trace only, north up. Gaps and masked coordinates are not bridged. Green highlights the selected section.</p><svg id="route" viewBox="0 0 700 340" role="img" aria-label="Offline route trace"></svg></section><p class="note">Saved FINLIP report · sample-relative clock · no inferred missing data. Official race annotations, private notes and street maps are not included.</p></main>';
const api={createReport};
if(typeof module==='object'&&module.exports)module.exports=api;else root.FINLIPRunReport=api;
})(typeof globalThis==='object'?globalThis:this);
