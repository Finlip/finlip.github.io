// Public synthetic-only regression: node tests/rest-history.cjs
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const html=fs.readFileSync(path.join(__dirname,'..','rest-days.html'),'utf8');
const js=html.match(/<script>([\s\S]*?)<\/script>/)[1];
const f=new Function(js.slice(0,js.indexOf('const $=id'))+';return {normalizeSnapshot,classify,totals,parseCSV,readLoadHistory,aggregateHistory}')();
const start=(d,h=12)=>Date.parse(d+'T'+String(h).padStart(2,'0')+':00:00Z')/1000;
const run=(date,km,load,kind='COROS',extra={})=>({date,start:start(date),distanceKm:km,elapsedMin:30,recordedHR:140,trainingLoad:load,loadSource:kind,estimateRange:kind==='surrogate'?[Math.max(0,load-15),load+15]:null,...extra});
const raw={format:'FINLIP-private-load-history',version:1,timezone:'UTC',fromDate:'2025-01-01',throughDate:'2025-01-07',coverageIntervals:[{from:'2025-01-04',through:'2025-01-07',kind:'verified'}],runs:[
 run('2025-01-01',4,25,'surrogate'),
 run('2025-01-03',2,14),
 run('2025-01-03',3,14,'surrogate',{start:start('2025-01-03',14)}),
 run('2025-01-04',22,110,'COROS',{start:start('2025-01-04',23),elapsedMin:180}),
 run('2025-01-06',4,20)
]};
const hist=f.readLoadHistory(raw,'2025-01-07'),a=f.aggregateHistory(hist),b=f.aggregateHistory(hist,true);
assert.equal(a.days.length,7);assert.equal(a.days[0].coverageState,'observed');assert.equal(a.days[1].coverageState,'unknown');assert.equal(f.classify(a.days[1],'load',30),'unknown');assert.equal(f.classify(b.days[1],'load',30),'rest');assert.equal(b.days[1].coverageState,'assumed');
assert.equal(a.days[2].load,28);assert.equal(a.days[2].loadSource,'mixed');assert.deepEqual(a.days[2].estimateRange,[14,43]);assert.equal(f.classify(a.days[2],'load',30,false),'unknown');
assert.equal(a.days[4].crossedIn,true);assert.equal(f.classify(a.days[4],'load',30),'unknown');assert.equal(f.classify(a.days[5],'load',30),'relative');assert.equal(f.classify(a.days[6],'load',30),'rest');
assert.deepEqual(f.totals(a.days,'load',30),{rest:1,relative:3,running:1,unknown:2,days:7,combined:4});
const re=f.normalizeSnapshot(JSON.parse(JSON.stringify(a)),'2025-01-07');assert.equal(re.days[2].loadSource,'mixed');assert.deepEqual(re.days[2].estimateRange,[14,43]);assert.equal(re.historyMode,true);
assert.equal(f.readLoadHistory(raw,'2025-01-06').through,'2025-01-06');
const bounded=f.aggregateHistory(f.readLoadHistory({...raw,coverageIntervals:[...raw.coverageIntervals,{from:'2025-01-02',through:'2025-01-04',kind:'assumed'}]},'2025-01-07'));
assert.equal(bounded.days[0].coverageState,'observed');assert.equal(bounded.days[1].coverageState,'assumed');assert.equal(f.classify(bounded.days[1],'load',30),'rest');assert.equal(bounded.days[3].coverageState,'verified');
assert.throws(()=>f.readLoadHistory({...raw,runs:[raw.runs[0],raw.runs[0]]},'2025-01-07'),/Duplicate/);
assert.throws(()=>f.readLoadHistory({...raw,runs:[{...raw.runs[0],estimateRange:[50,10]}]},'2025-01-07'),/range/);
assert.throws(()=>f.readLoadHistory({...raw,coverageIntervals:[{from:'2024-01-01',through:'2025-01-07',kind:'verified'}]},'2025-01-07'),/coverage/);
const c=f.parseCSV('date,distance_km,training_load,sport\n2025-01-01,4,30,run\n2025-01-02,5,,run','2025-01-01','2025-01-03','2025-01-03');assert.deepEqual(f.totals(c.days,'load',30),{rest:1,relative:1,running:0,unknown:1,days:3,combined:2});
console.log('Historical provenance, uncertainty, overnight gaps, coverage assumption and legacy CSV tests passed.');
