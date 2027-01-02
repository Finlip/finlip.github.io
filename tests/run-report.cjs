// Synthetic report regression test: node tests/run-report.cjs
const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const engine=require('../run-math-v1.js'),{createReport}=require('../run-report-v1.js');
const title='Run </script><img src="https://example.invalid" onerror="alert(1)"> & ☀';
const records=Array.from({length:401},(_,i)=>[5+i,100+3*i,0,i===200?.02:i*.000027,140+i/100,85,200,50,3]);
const project={title,fileFormat:'FIT',distanceSource:'device',records,breaks:[],selection:[150,450],selectionTime:[50,150],note:'SECRET_NOTE',raceResult:{event:'SECRET_EVENT'},privateGps:'SECRET_GPS'};
const m=engine.runMath(records),expected=m.stats(150,450,{ta:50,tb:150});
assert.equal(m.suspects.length,2);
const html=createReport(project,false,engine);
const data=h=>JSON.parse(h.match(/<script id="run-data" type="application\/json">([\s\S]+?)<\/script>/)[1]);
const script=h=>h.match(/<script>([\s\S]+?)<\/script>/)[1];
const p=data(html);assert.equal(p.title,title);assert.equal(p.coordinates,false);assert(p.records.every(x=>x[2]===null&&x[3]===null));assert.deepEqual(p.qualityJumps,[200,201]);
assert(!html.includes('SECRET_NOTE')&&!html.includes('SECRET_EVENT')&&!html.includes('SECRET_GPS'));assert(!html.includes('<img src=')&&!html.includes('</script><img'));
assert(html.includes("connect-src 'none'")&&!/<script[^>]+src=|<link\b|<iframe\b|<img\b/i.test(html));
assert.deepEqual(engine.runMath(p.records,p.breaks,p.qualityJumps).stats(0,m.D),m.stats(0,m.D));
const geo=createReport(project,true,engine);assert.equal(data(geo).coordinates,true);assert.deepEqual(data(geo).records,records);
// Minimal DOM harness runs the actual embedded offline code, without a browser or network.
function mount(h){
 class E{
  constructor(tag='div'){this.tagName=tag;this.children=[];this.attrs={};this.textContent='';this.value='';this.hidden=false;this.disabled=false;}
  setAttribute(k,v){this.attrs[k]=v}append(...nodes){this.children.push(...nodes)}replaceChildren(...nodes){this.children=nodes}
 }
 const nodes={};for(const match of h.matchAll(/id="([\w-]+)"/g))nodes[match[1]]=new E();
 nodes['run-data'].textContent=JSON.stringify(data(h));nodes.sections.value='10';nodes.metric.value='pace';nodes['effort-mode'].value='distance';
 const document={getElementById:id=>{assert(nodes[id],id);return nodes[id]},createElement:t=>new E(t),createElementNS:(_,t)=>new E(t)};
 vm.runInNewContext(script(h),{document,console});return nodes;
}
const r=mount(html);assert.equal(r.title.textContent,title);assert.equal(r.range.textContent,'0.150–0.450 km');assert.equal(r.elapsed.textContent,'0:01:40.0');assert.equal(r.hr.textContent,expected.hr.toFixed(0)+' bpm (100.0% sampled)');assert(r.quality.textContent.includes('2 suspect jumps'));assert(r['route-panel'].hidden);assert.equal(r.rows.children.length,10);assert(r.chart.children.length>10);
r['whole-button'].onclick();assert(r.status.textContent.includes('Flagged raw estimate'));
r.target.value='500';r.calculate.onclick();assert(r['best-value'].textContent.includes('No qualifying interval')===!m.effort(500,true));
r['effort-mode'].value='time';r['effort-mode'].onchange();r.target.value='1';r.calculate.onclick();assert(r['best-value'].textContent.includes('0.180 km'));r.best.onclick();assert.equal(r.elapsed.textContent,'0:01:00.0');
r.target.value='100000';r.calculate.onclick();assert(r.best.disabled&&r['best-value'].textContent==='—');
const g=mount(geo);assert(!g['route-panel'].hidden);assert(g.route.children.length>=3);
if(process.env.FIXTURES){fs.writeFileSync(process.env.FIXTURES+'/synthetic-report.html',html);fs.writeFileSync(process.env.FIXTURES+'/synthetic-report-gps.html',geo);fs.writeFileSync(process.env.FIXTURES+'/synthetic-run.json',JSON.stringify({...project,format:'FINLIP-run-project',version:1}))}
console.log('Standalone HTML passes: exact shared engine, sample/quality/selection parity, GPS opt-in, injection-safe title, no notes/network, section/effort controls, route overlay.');
