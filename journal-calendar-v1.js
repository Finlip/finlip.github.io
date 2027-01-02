(function(root){
'use strict';
const R=typeof module==='object'&&module.exports?require('./rest-days-calendar-v1.js'):root.RestCalendar;
function valid(d){if(typeof d!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(d))return false;const t=Date.parse(d+'T00:00:00Z');return Number.isFinite(t)&&new Date(t).toISOString().slice(0,10)===d;}
function date(d,mode){if(!valid(d))return 'Date unavailable';return mode==='BS'&&R?R.dateLabel(d,'BS'):d;}
function key(d,mode,g){if(!valid(d))return 'unknown';return mode==='BS'&&R?R.key(d,'BS',g):d.slice(0,g==='yearly'?4:7);}
function label(k,mode){return k==='unknown'?'Date unavailable':mode==='BS'&&R?R.label(k):k;}
function periods(rows,mode,g,year='all'){const dates=rows.map(r=>r.date).filter(valid).sort((a,b)=>b.localeCompare(a));return [...new Set(dates.filter(d=>year==='all'||key(d,mode,'yearly')===year).map(d=>key(d,mode,g)))];}
function filter(rows,mode,year='all',month='all',search='',notesOnly=false){
 const q=String(search).trim().toLowerCase();
 return rows.filter(r=>(!notesOnly||r.note)&&(year==='all'||key(r.date,mode,'yearly')===year)&&(month==='all'||key(r.date,mode,'monthly')===month)&&(!q||[r.date,date(r.date,'BS'),r.title,r.note].join(' ').toLowerCase().includes(q)));
}
function href(id,mode){return 'running-journal.html?run='+encodeURIComponent(id)+(mode==='BS'?'&calendar=BS':'');}
const api={valid,date,key,label,periods,filter,href};
if(typeof module==='object'&&module.exports)module.exports=api;else root.JournalCalendar=api;
})(globalThis);
