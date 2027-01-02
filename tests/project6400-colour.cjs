const assert=require('node:assert/strict'),B=require('../project6400-calendar.js'),R=require('../project6400-replay-colour-v1.js');
function cell(actual,credit,repair=0,carry=0,kind='week'){return {kind,actual,credit,repair,carry}}
const a=R.cellStatus(cell(100000,100000)),r=R.cellStatus(cell(60000,100000,40000)),c=R.cellStatus(cell(40000,100000,0,60000)),p=R.cellStatus(cell(60000,70000,10000)),b=R.cellStatus(cell(100000,100000,0,0,'month'));
assert.equal(a.className,'actual-week');assert.equal(a.mark,'✓');
assert.equal(r.className,'repaired-week');assert.equal(r.mark,'↺');assert.equal(c.fill,r.fill);
assert.notEqual(a.fill,r.fill);assert.notEqual(b.fill,r.fill);assert.equal(p.mark,'');
assert.equal(R.cellStatus(cell(70000,70000)).className,'original-week');
const cal=B.calendar(2026,1),v=B.allocate(cal,Array(365).fill(18000),cal.end);
assert.equal(v.weeks.filter(w=>R.cellStatus(w).className==='actual-week').length,v.actualWeeklyFilled);
assert.equal(v.weeks.filter(w=>R.cellStatus(w).mark==='↺').length,v.weeks.filter(w=>w.credit>=B.UNIT-1e-5&&w.actual<B.UNIT-1e-5).length);
console.log('Actual, partial, repaired/carryback and surplus classifications passed.');
