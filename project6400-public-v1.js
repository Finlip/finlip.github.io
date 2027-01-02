// Distance-only public archive, joined to the existing published live chart endpoint.
// Never merge private imports into this dataset.
(function(root){
'use strict';
const B=typeof module==='object'&&module.exports?require('./project6400-calendar.js'):root.P6400Calendar;
const BS=typeof module==='object'&&module.exports?require('./project6400-bs.js'):root.P6400BS;
function validate(o){
 if(o?.format!=='FINLIP-public-run-daily-v1'||o.unit!=='metres'||o.timezone!=='Asia/Kolkata'||o.coverageKind!=='owner-assumed'||!Array.isArray(o.distanceMetres)||!Array.isArray(o.recordedBeforeCoverage))throw Error('Invalid distance-only archive');
 const start=B.date(o.coverageFrom),end=B.date(o.through)+1;
 if(end<=start||end-start>36525||o.distanceMetres.length!==end-start||o.distanceMetres.some(x=>!Number.isFinite(x)||x<0))throw Error('Invalid archived daily coverage');
 let prev=-Infinity;
 for(const row of o.recordedBeforeCoverage){if(!Array.isArray(row)||row.length!==2)throw Error('Invalid earlier distance record');const d=B.date(row[0]);if(d<=prev||d>=start||!Number.isFinite(row[1])||row[1]<=0)throw Error('Unordered or invalid earlier recorded distance');prev=d;}
 return {start,end,values:o.distanceMetres.slice(),earlier:o.recordedBeforeCoverage.slice()};
}
function merge(o,data){
 const h=validate(o);
 if(!data)return {...h,archiveEnd:h.end,sync:null,liveError:'Live published snapshot is unavailable. Showing historical archive only.'};
 const sync=Date.parse(data.lastSyncedAt),local=(sync+19800000)/B.DAY;
 if(!Number.isFinite(local)||local<h.end)return {...h,archiveEnd:h.end,sync:null,liveError:'Latest public data is older than the archive cutoff.'};
 try {
  const p=B.fromPublic(data,{start:h.end,end:Math.ceil(local)});
  return {start:h.start,end:p.asOf,archiveEnd:h.end,values:h.values.concat(p.values),earlier:h.earlier,sync:p.sync,liveError:null};
 }catch(e){return {...h,archiveEnd:h.end,sync:null,liveError:'Live chart coverage does not reconcile: '+e.message};}
}
function rows(merged,mode){
 const min=merged.start,max=merged.end;
 const cals=mode==='BS'?BS.years().map(y=>BS.calendar(y)):Array.from({length:new Date((Math.ceil(max)-1)*B.DAY).getUTCFullYear()-new Date(min*B.DAY).getUTCFullYear()+1},(_,i)=>B.calendar(new Date(min*B.DAY).getUTCFullYear()+i));
 return cals.filter(c=>c.start>=min&&c.start<max).map(c=>{
  const asOf=Math.min(c.end,max),first=c.start-min,last=Math.ceil(asOf)-min,values=merged.values.slice(first,last);
  if(values.length!==Math.ceil(asOf-c.start))throw Error('Incomplete public day coverage');
  return {year:c.year,asOf,values,assumed:c.start<merged.archiveEnd};
 });
}
const api={validate,merge,rows};
if(typeof module==='object'&&module.exports)module.exports=api;else root.P6400Public=api;
})(globalThis);
