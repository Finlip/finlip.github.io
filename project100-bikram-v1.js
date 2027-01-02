(function(root){
'use strict';
const B=typeof module==='object'&&module.exports?require('./project6400-calendar.js'):root.P6400Calendar;
const BS=typeof module==='object'&&module.exports?require('./project6400-bs.js'):root.P6400BS;
const DAY=86400,WEEK=7*DAY;
function sec(date){return B.date(date)*DAY;}
function sample(points,t){let lo=0,hi=points.length-1;while(lo<hi){const m=Math.ceil((lo+hi)/2);if(points[m][0]<=t)lo=m;else hi=m-1;}if(lo===points.length-1)return points[lo][1];const [x,y]=points[lo],[a,b]=points[lo+1];return y+(b-y)*(t-x)/(a-x);}
function aggregate(weeks,a,b,until,id,name){
 const stop=Math.min(b,until);if(stop<a)throw Error('Invalid BS observation interval');
 let total=0,cursor=a;const points=[[0,0]];
 const push=(t,v)=>{const row=[t-a,Math.round(v*1000)/1000];if(points.at(-1)[0]===row[0])points[points.length-1]=row;else points.push(row);};
 for(const w of weeks){
  const s=sec(w.startDate),x=Math.max(s,a),y=Math.min(s+w.observedSec,stop);
  if(y<=x)continue;
  if(x!==cursor)throw Error('Missing week coverage for BS period');
  const initial=sample(w.points,x-s),base=total;
  push(x,total);
  for(const [t,m] of w.points)if(s+t>x&&s+t<y)push(s+t,base+m-initial);
  total=base+sample(w.points,y-s)-initial;push(y,total);cursor=y;
 }
 if(cursor!==stop)throw Error('Missing end coverage for BS period');
 push(stop,total);
 return {id,name,startDate:B.iso(a/DAY),durationSec:b-a,observedSec:stop-a,complete:stop===b,totalM:Math.round(total*1000)/1000,points};
}
function forStreak(streak){
 const w=streak.weeks;if(!Array.isArray(w)||!w.length)return {months:[],years:[]};
 const start=sec(w[0].startDate),until=sec(w.at(-1).startDate)+w.at(-1).observedSec;
 const months=[],years=[];
 for(const year of BS.years()){
  const c=BS.calendar(year);if(c.end*DAY<=start||c.start*DAY>until)continue;
  const eligible=(a,b,out)=>a>=start&&a<=until&&(b<=until||(streak.active&&out.length>0));
  for(const m of c.months){const a=m.start*DAY,b=m.end*DAY;if(eligible(a,b,months))months.push(aggregate(w,a,b,until,'BS-'+year+'-'+String(m.index+1).padStart(2,'0'),BS.SHORT[m.index]+' '+year));}
  if(eligible(c.start*DAY,c.end*DAY,years))years.push(aggregate(w,c.start*DAY,c.end*DAY,until,'BS-'+year,String(year)+' BS'));
 }
 return {months,years};
}
function labelDate(s){const d=B.date(s),year=BS.yearAt(d);if(year===null)return s+' AD';const c=BS.calendar(year),m=c.monthAt(d);return String(d-c.months[m].start+1)+' '+BS.SHORT[m]+' '+year+' BS';}
const api={forStreak,labelDate,aggregate};
if(typeof module==='object'&&module.exports)module.exports=api;else root.P100Bikram=api;
})(globalThis);
