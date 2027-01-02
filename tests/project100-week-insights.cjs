const assert=require('node:assert/strict');
const W=require('../project100-week-insights-v1.js'),B=require('../project6400-calendar.js'),BS=require('../project6400-bs.js'),P=require('../project6400-public-v1.js');
const a=B.date('2026-06-29');
function dataset(v,extra=0){return {start:a,end:a+v.length-extra,values:v,archiveEnd:a};}
let d=dataset(Array(28).fill(15000));
let c=W.compare(d,a,a+28,[100,106]);assert.equal(c.rows[0].cells[0].best,4);assert.deepEqual(c.rows[0].cells.slice(1).map(x=>x.best),[3,3,3,3,3,3]);assert.equal(c.rows[1].cells[0].best,0);
assert.equal(c.rows[0].cells[0].start,a);assert.equal(c.rows[0].cells[0].end,a+28);
c=W.compare(dataset(Array(28).fill(15000),0.25),a,a+28,[100]);assert.equal(c.rows[0].cells[0].best,3);assert.equal(c.to,a+27);
c=W.compare(d,a+1,a+27,[100]);assert.equal(c.rows[0].cells[0].best,2);assert.equal(c.rows[0].cells[1].best,3);
// Exactly threshold; actual shortfall, no repair from a later week.
d=dataset([...Array(6).fill(14000),16000,...Array(7).fill(10000),...Array(7).fill(20000),...Array(7).fill(20000)]);
c=W.compare(d,a,a+28,[100]);assert.equal(c.rows[0].cells[0].best,2);assert.equal(c.rows[0].cells[0].qualifying,3);assert.equal(c.rows[0].cells[0].start,a+14);
assert.throws(()=>W.compare({...d,values:[-1]},a,a+28,[100]));
assert.throws(()=>W.compare(d,a,a,[100]));
// Coverage clipped; known positive dates before coverage cannot extend a streak.
const pub=P.merge(require('../running-distance-history.json'),null);
const years=W.calendarChoices(pub,'BS');assert.equal(years[0].year,2083);assert.equal(years.at(-1).year,2075);assert.equal(years[0].start,B.date('2026-04-14'));assert.equal(years[0].end,B.date('2027-04-14'));
assert.equal(W.label('BS',B.date('2026-04-14')),'1 Baisakh 2083 BS');
let first=W.compare(pub,B.date('2010-01-01'),B.date('2019-01-01'));assert.equal(first.from,B.date('2018-05-01'));
let result=W.compare(pub,pub.start,Math.floor(pub.end));assert.ok(result.rows[3].cells.some(x=>x.best>=9));
console.log('Week-start streak tests passed; all public-history ranges and BS boundaries verified.');
