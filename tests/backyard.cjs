// Synthetic-only tests; node tests/backyard.cjs (from repository root).
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {runMath}=require('../run-math-v1.js');
const file=path.join(__dirname,'..','running-journal.html'),src=fs.existsSync(file)?fs.readFileSync(file,'utf8'):fs.readFileSync(path.join(__dirname,'..','backyard.js'),'utf8');
const i=src.indexOf('function jBackyardWindows('),j=src.indexOf('function jMountBackyard(',i);
assert(i>=0&&j>i);const windows=new Function(src.slice(i,j)+';return jBackyardWindows')();
const target=6705.6,cycle=3600;
const rec=[],finishes=[3000,3300,3600,3000],lengths=[target,target,6500,target];
for(let t=0;t<=11800;t+=5){const k=Math.min(3,Math.floor(t/cycle));let d=lengths.slice(0,k).reduce((v,d)=>v+d,0)+lengths[k]*Math.min(1,(t-k*cycle)/finishes[k]);rec.push([t,d,null,null,140+2*k,84,200,10,2])}
const m=runMath(rec),rows=windows(m);
assert.deepEqual(rows.map(x=>x.status),['reached','reached','not-reached','partial']);
assert.deepEqual(rows.map(x=>x.finish),[3000,3300,null,null]);assert.deepEqual(rows.map(x=>x.budget),[600,300,null,null]);assert.equal(rows[0].finishStats.hr,140);assert.equal(rows[1].finishStats.hr,142);
assert(Math.abs(rows[0].finishStats.pace-3000*1000/target)<1e-10);assert.equal(rows[2].d,6500);assert(rows[3].endMissing);
const missing=rec.filter(x=>x[0]<2900||x[0]>3050),gap=windows(runMath(missing));assert.equal(gap[0].status,'unknown');assert.equal(gap[0].finish,null);assert.equal(gap[0].budget,null);assert(gap[0].flagged);assert.equal(gap[1].status,'reached');
const after=windows(runMath(rec.filter(x=>x[0]<3100||x[0]>3200)));assert.equal(after[0].status,'reached');assert(after[0].flagged);assert.equal(after[0].finish,3000);
const start=windows(m,target,cycle,-1800);assert.equal(start[0].status,'partial');assert(start[0].startMissing);assert.equal(start[0].number,1);assert.equal(start[1].number,2);
const skipped=windows(m,target,cycle,-3600);assert.equal(skipped[0].number,2);assert.equal(skipped[0].begin,0);
const aligned=windows(m,target,cycle,100);assert.equal(aligned[0].ta,100);assert(aligned[0].d<target);assert.equal(aligned[0].status,'not-reached');
const tail=windows(runMath(rec.filter(x=>x[0]<=3200)));assert.equal(tail[0].status,'reached');assert(tail[0].endMissing);assert.equal(tail[0].budget,600);
const boundary=windows(runMath([[0,0],[1800,target/2],[3600,target]]),target,cycle);assert.equal(boundary.length,1);assert.equal(boundary[0].finish,3600);assert.equal(boundary[0].budget,0);
const jump=rec.map((x,i)=>i===400?[...x.slice(0,2),0,0.1,...x.slice(4)]:[...x.slice(0,2),0,0.00001*i,...x.slice(4)]);const jumpM=runMath(jump);assert(jumpM.suspects.length>=2);assert.equal(windows(jumpM)[0].status,'unknown');
const redacted=rec.map(x=>[...x]);assert.equal(windows(runMath(redacted,[],jumpM.suspects.map(x=>x.index)))[0].status,'unknown');
assert.throws(()=>windows(m,0,cycle,0));assert.throws(()=>windows(m,target,0,0));assert.throws(()=>windows(m,target,cycle,m.T));
assert.deepEqual(windows(m,target,cycle,0),rows);
if(process.env.FIXTURES){const make=(name,records,breaks=[])=>fs.writeFileSync(path.join(process.env.FIXTURES,name),JSON.stringify({format:'FINLIP-run-project',version:1,title:'Synthetic backyard clock',fileFormat:'FIT',distanceSource:'device',records,breaks}));make('yards.json',rec);make('yards-gap.json',missing)}
console.log('Backyard windows passed: target crossings, actual observed coverage, complete short windows, partial tail/start, skipped windows, exact cutoff, jump/gap refusal and flag retention.');
