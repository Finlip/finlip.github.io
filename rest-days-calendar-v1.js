(function(root){
'use strict';
const B=typeof module==='object'&&module.exports?require('./project6400-calendar.js'):root.P6400Calendar;
const BS=typeof module==='object'&&module.exports?require('./project6400-bs.js'):root.P6400BS;
const cache=new Map();
function coords(date){
 const d=B.date(date),year=BS.yearAt(d);
 if(year===null)return null;
 let c=cache.get(year);if(!c){c=BS.calendar(year);cache.set(year,c);}
 const month=c.monthAt(d);return {year,month,day:d-c.months[month].start+1};
}
function key(date,mode,kind){
 const n=kind==='yearly'?4:7;
 if(mode!=='BS')return date.slice(0,n);
 const x=coords(date);if(!x)return 'AD:'+date.slice(0,n);
 return 'BS:'+x.year+(n===7?'-'+String(x.month+1).padStart(2,'0'):'');
}
function label(k){
 if(k.startsWith('BS:')){const [year,month]=k.slice(3).split('-');return (month?BS.MONTH[Number(month)-1]+' ':'')+year+' BS';}
 if(k.startsWith('AD:'))return k.slice(3)+' AD (BS unavailable)';
 return k;
}
function dateLabel(date,mode){
 if(mode!=='BS')return date;
 const x=coords(date);return x?x.day+' '+BS.MONTH[x.month]+' '+x.year+' BS ('+date+' AD)':date+' AD (BS unavailable)';
}
const yearKey=month=>month.slice(0,-3);
const api={key,label,dateLabel,yearKey};
if(typeof module==='object'&&module.exports)module.exports=api;else root.RestCalendar=api;
})(globalThis);
