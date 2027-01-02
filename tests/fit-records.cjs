// Synthetic FIT fixtures; run from repository root: node tests/fit-records.cjs
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const root=path.join(__dirname,'..'),Fit=require('../fit-record-decoder-v1.js');
const J=fs.readFileSync(path.join(root,'running-journal.html'),'utf8');
const D=fs.readFileSync(path.join(root,'gpx-duel.html'),'utf8');
function extract(s,a,b){let i=s.indexOf('function '+a+'('),j=s.indexOf(b,i);assert(i>=0&&j>i);return s.slice(i,j)}
const journal=new Function('FinlipFitRecords',extract(J,'jDecodeFit','function jSource')+";function fail(x){throw Error(x)};return jDecodeFit")(Fit);
const duel=new Function('FinlipFitRecords',extract(D,'hav','\nfunction ')+extract(D,'fitDecode',"\n$('importBtn')")+";const clamp=(n,a,b)=>Math.min(b,Math.max(a,n)),uid=()=>1,colors=['#000000'],tracks=[];return fitDecode")(Fit);
const base=1167600030,delta=[0,2,3,9],coord=[220000000,870000000],fields=[[253,4,0x86],[0,4,0x85],[1,4,0x85],[5,4,0x86]];
const num=(n,size=4,endian='LE')=>{let b=Buffer.alloc(size);b['writeUInt'+endian](n,0,size);return b};
const def=(type,global,fs,big=false,dev=false)=>Buffer.concat([Buffer.from([0x40|type|(dev?32:0),0,big?1:0]),num(global,2,big?'BE':'LE'),Buffer.from([fs.length,...fs.flat(),...(dev?[1,1,2,0]:[])])]);
function fixture({compact=false,timestampInCompact=false,gpsOnly=false,missing=false,session=false,big=false,dev=false,invalidTime=false,noAnchor=false}={}){
 const fs=gpsOnly?fields.slice(0,3):fields,cf=timestampInCompact?fs:fs.slice(1), endian=big?'BE':'LE',parts=[def(0,20,fs,big,dev),def(1,20,cf,big,dev)];
 for(let k=0;k<delta.length;k++){
  let t=base+delta[k],l=missing&&k===1?2147483647:coord[0],lon=missing&&k===1?2147483647:coord[1]+1000*k,c=compact&&(k>0||noAnchor);
  let vals=[...(c?[]:[num(invalidTime&&k===1?4294967295:t,4,endian)]),num(l,4,endian),num(lon,4,endian),...(gpsOnly?[]:[num(k*400,4,endian)])];
  parts.push(Buffer.concat([Buffer.from([c?0xa0|(t&31):0]),...vals, ...(dev?[Buffer.from([12,34])]:[])]));
 }
 if(session){parts.push(def(2,18,[[2,4,0x86],[253,4,0x86],[9,4,0x86]],big),Buffer.concat([Buffer.from([2]),num(base-5,4,endian),num(base+14,4,endian),num(1800,4,endian)]))}
 const data=Buffer.concat(parts),header=Buffer.alloc(14);header[0]=14;header[1]=0x20;header.writeUInt32LE(data.length,4);header.write('.FIT',8);
 return Buffer.concat([header,data,Buffer.alloc(2)]);
}
for(const opt of [{},{compact:true},{compact:true,timestampInCompact:true},{compact:true,big:true,dev:true}]){
 const b=fixture(opt),raw=Fit.decode(b);
 assert.deepEqual(raw.records.map(r=>r[253]-base),delta);
 assert.deepEqual(journal(b).map(r=>r[0]),delta);
 assert.deepEqual(duel(b,'test.fit').points.map(r=>r[0]),delta);
 assert.equal(duel(b,'test.fit').distance,0.012);
 assert.equal(journal(b).at(-1)[1],12);
}
const gps=fixture({compact:true,gpsOnly:true}),g=duel(gps,'gps.fit');
assert(g.distance>0&&g.points.length===4&&g.points.every(p=>Number.isFinite(p[3])));
assert.throws(()=>journal(gps),/no distance samples/);
const masked=fixture({compact:true,gpsOnly:true,missing:true}),m=duel(masked,'masked.fit');
assert.equal(m.points.length,3);assert.equal(m.points[1][4],1);assert.equal(m.points[1][3],0);assert(m.distance<g.distance);
const deviceMasked=journal(fixture({compact:true,missing:true}));assert.deepEqual(deviceMasked[1].slice(2,4),[null,null]);
const s=duel(fixture({compact:true,session:true}),'session.fit');
assert.equal(s.start,base-5+631065600);assert.equal(s.duration,19);assert.equal(s.distance,.018);
assert.deepEqual(s.points.map(p=>p[0]),[5,7,8,14]); // no invented coordinates at session boundaries
assert.deepEqual(journal(fixture({compact:true,session:true})).map(r=>r[0]),[5,7,8,14]);
const invalid=Fit.decode(fixture({invalidTime:true}));assert.deepEqual(invalid.records.map(r=>r[253]-base),[0,3,9]);
assert.throws(()=>Fit.decode(fixture({compact:true,noAnchor:true})),/without reference/);
const truncated=fixture({compact:true}).subarray(0,-8);assert.throws(()=>Fit.decode(truncated),/Truncated/);
assert.throws(()=>Fit.decode(Buffer.from('not FIT')),/Invalid FIT/);
const oldDuel=process.env.OLD_DUEL;
if(oldDuel){
 const old=fs.readFileSync(oldDuel,'utf8'),oldFn=new Function(extract(old,'fitDecode',"\n$('importBtn')")+";const uid=()=>1,colors=['#000'],tracks=[];return fitDecode")();
 assert.throws(()=>oldFn(Uint8Array.from(fixture({compact:true})).buffer, 'old.fit'),/No usable activity time/);
}
if(process.env.FIXTURE_DIR){const out=process.env.FIXTURE_DIR;fs.writeFileSync(path.join(out,'compact.fit'),fixture({compact:true,session:true}));fs.writeFileSync(path.join(out,'gps-only.fit'),gps)}
console.log('FIT fixtures passed: compressed rollover, standard, explicit timestamp compact definition, big endian/developer bytes, sessions, GPS fallback, gaps, invalid/missing timestamps, truncation.');
