// Synthetic-only regression tests. Run from repository root: node tests/run-math.cjs
// Exercise the same importable math module used by the live journal.
const fs = require('node:fs');
const path = require('node:path');
const html = fs.readFileSync(path.join(__dirname,'..','running-journal.html'),'utf8');
const part = (a,b) => {const start=html.indexOf('function '+a),end=html.indexOf('function '+b,start+1);if(start<0||end<0)throw Error('Update test extraction after engine refactor: '+a);return html.slice(start,end)};
const {runMath:jRunMath}=require('../run-math-v1.js');
const core=part('jAskRun','jStreetPlan').split('// A small, on-demand viewport')[0]+"function jFormat(){return 'FIT'} function jSource(){return 'device distance'}";
console.log(new Function('jRunMath',core+"\nconst ok=(x,msg)=>{if(!x)throw Error(msg)};\nconst mk=(N=300,spell=150,extra=500,rate=3)=>Array.from({length:N+1},(_,i)=>[i,i*rate+(i>=spell?extra:0),null,null,140,null,null,null,null]);\nconst m=jRunMath(mk()),p=m.effort(500,true),raw=m.effort(500,true,true);\nok(m.suspects.length===1&&m.suspects[0].dd===503,'one jump');\nok(Math.abs(raw.dt-500/503)<1e-8,'raw 0.994 sec');\nok(p===null,'clean 500 impossible on either side');\nok(m.effort(100,true).dt>33.32,'valid shorter best');\nok(m.stats(raw.a,raw.b,raw).jump&&m.stats(raw.a,raw.b,raw).gap,'raw flagged');\nok(!m.stats(0,100).gap,'clean section');\nok(m.durationEffort(5,true).d===15,'duration clean');\nok(m.durationEffort(5,true,true).d===515,'duration raw');\nconst long=jRunMath(mk(500,200));ok(Math.abs(long.effort(500,true).dt-500/3)<1e-7,'500m clean on either side');\nconst o=jRunMath([[5,200],[105,1200],[205,2200]]);\nok(o.offset&&o.effort(1000,false).dt===100,'offset preserved');\nok(jAskRun('first 1 km',o).answer.startsWith(\"I don't know\"),'ask origin refusal');\nok(jAskRun('best 500 m',m).answer.startsWith(\"I don't know\"),'ask record refusal');\nconst gps=jRunMath([[0,0,0,0],[1,3,0,.0045],[2,6,0,0],[3,9,0,0.00003]]);\nok(gps.suspects.length===2&&gps.suspects.every(x=>x.position&&!x.device),'GPS jumps');\nok(gps.effort(6,true)===null,'GPS jump clean rejection');\nconst gap=jRunMath([[0,0],[1,3],[2,6],[52,156],[53,159],[54,162]]);\nok(!gap.suspects.length&&gap.stats(0,162).sampleGap&&gap.effort(100,true)===null,'missing samples excluded');\nconst dup=jRunMath([[0,0,0,0],[1,3,0,0.00003],[1,3,0,0.004],[2,6,0,0.00403]]);\nok(dup.suspects.length===1&&dup.suspects[0].dt===0&&dup.stats(0,6).jump,'duplicate timestamp GPS teleport');\nconst flat=jRunMath([[0,0],[1,0],[2,3],[3,6],[4,9],[5,9],[6,12]]);\nok(flat.effort(6,true).dt===2,'pause boundary');\nreturn {raw:raw.dt,cleanExample:long.effort(500,true).dt,offset:[o.t0,o.d0],gpsFlags:gps.suspects.length,missing:gap.qualityBreaks.length};")(jRunMath));
console.log(new Function('jRunMath',core+"\nlet seed=317;\nconst rng=()=>((seed=Math.imul(seed,1664525)+1013904223|0)>>>0)/4294967296;\nfor(let trial=0;trial<100;trial++){let r=[[0,0]],n=30;for(let i=1;i<n;i++)r.push([i,r.at(-1)[1]+(rng()<.1?80:Math.floor(rng()*8))]);let m=jRunMath(r);if(!m)continue;\n for(let L of [5,20,50])if(L<=m.D){let a=m.effort(L,true),brute=Infinity;for(let x=0;x<=m.D-L+1e-9;x+=.2){let t0=m.timeAt(x,true),t1=m.timeAt(x+L);if(t1>t0&&!m.unsafe(t0,t1))brute=Math.min(brute,t1-t0)}if(a&&a.dt>brute+1e-7)throw Error('missed safe effort');if(!a&&Number.isFinite(brute))throw Error('false no effort');}\n}\nreturn '100 random safe-search comparisons passed';\n")(jRunMath));

const assert=require('node:assert/strict');
const source=Array.from({length:201},(_,i)=>[i,3*i,0,i===100?0.01:i*0.000027,140,null,null,null,null]);
const original=jRunMath(source),redacted=source.map(x=>[x[0],x[1],null,null,...x.slice(4)]);
assert.equal(original.suspects.length,2);
assert.equal(jRunMath(redacted).suspects.length,0); // old project failed to preserve GPS-only quality flags
const reopened=jRunMath(redacted,[],original.suspects.map(x=>x.index));
assert.equal(reopened.suspects.length,2);
assert(reopened.suspects.every(x=>x.retained&&!x.position&&x.gps===null));
assert.deepEqual(reopened.qualityBreaks,original.qualityBreaks);
for(const d of [30,200,400,600])for(const rolling of [false,true])assert.deepEqual(reopened.effort(d,rolling),original.effort(d,rolling));
for(const d of [10,40,100,200])for(const rolling of [false,true])assert.deepEqual(reopened.durationEffort(d,rolling),original.durationEffort(d,rolling));
assert.deepEqual(reopened.stats(0,600),original.stats(0,600));
assert.deepEqual(jRunMath(source,[],original.suspects.map(x=>x.index)).qualityBreaks,original.qualityBreaks);
console.log('Coordinate-free project keeps all suspect intervals and identical qualifying record/coverage calculations.');

(async()=>{
 const loadProject=new Function('jRunMath','jFormat',html.slice(html.indexOf('async function jLoadLocal('),html.indexOf("$('personalFit').onchange"))+';return jLoadLocal')(jRunMath,()=> 'FIT');
 const project={format:'FINLIP-run-project',version:1,title:'Synthetic',distanceSource:'device',records:redacted,qualityJumps:[100,101],breaks:[]};
 const open=obj=>loadProject({size:10000,name:'synthetic.json',text:async()=>JSON.stringify(obj)});
 const parsed=await open(project);assert.deepEqual(parsed.math.qualityBreaks,original.qualityBreaks);
 assert.deepEqual(parsed.run.qualityJumps,[100,101]);
 for(const bad of [[0],[201],[100,100],['100'],null,{}])await assert.rejects(open({...project,qualityJumps:bad}),/Invalid project quality flags/);
 const legacy=await open({...project,qualityJumps:undefined});assert.equal(legacy.math.suspects.length,0);
 console.log('Actual saved-project import: round-trip retained flags, rejected invalid flags, accepted old project.');
})().catch(err=>{console.error(err);process.exitCode=1});
