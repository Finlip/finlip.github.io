// Synthetic, deterministic. Run from repository root with node tests/rest-periods.cjs.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const page=fs.readFileSync(path.join(__dirname,'..','rest-days.html'),'utf8');
const js=page.match(/<script>([\s\S]*?)<\/script>/)[1];
const f=new Function(js.slice(0,js.indexOf('const $=id'))+';return {scopedDays,periodGroups,readLoadHistory,aggregateHistory,normalizeSnapshot}')();
const raw={format:'FINLIP-private-load-history',version:1,timezone:'UTC',fromDate:'2024-12-30',throughDate:'2025-04-02',coverageIntervals:[{from:'2024-12-30',through:'2025-04-02',kind:'verified'}],namedPeriods:[{label:'Synthetic milestone',from:'2025-03-15'}],runs:[{date:'2025-01-01',start:Date.parse('2025-01-01T12:00:00Z')/1000,distanceKm:3,elapsedMin:20,trainingLoad:22,loadSource:'COROS'}]};
const data=f.aggregateHistory(f.readLoadHistory(raw,'2025-04-02'));
assert.deepEqual(f.periodGroups(data.days,'yearly').map(([k])=>k),['2025','2024']);
assert.deepEqual(f.periodGroups(f.scopedDays(data,'2025'),'monthly').map(([k])=>k),['2025-04','2025-03','2025-02','2025-01']);
for(const n of [7,30,90])assert.equal(f.scopedDays(data,'recent:'+n).length,n);
assert.equal(f.scopedDays(data,'recent:365').length,data.days.length);assert.equal(f.scopedDays(data,'recent:7')[0].date,'2025-03-27');
assert.equal(f.scopedDays(data,'named:0')[0].date,'2025-03-15');assert.equal(f.scopedDays(data,'named:0').at(-1).date,'2025-04-02');
assert.equal(f.normalizeSnapshot(data,'2025-04-02').namedPeriods[0].label,'Synthetic milestone');
assert.equal(f.scopedDays(data,'named:9').length,0);
assert.throws(()=>f.readLoadHistory({...raw,namedPeriods:[{label:'bad',from:'invalid'}]},'2025-04-02'),/Invalid named period/);
console.log('Yearly/monthly, recent periods and private named scope regressions passed.');
