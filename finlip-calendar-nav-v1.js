(function(root){
'use strict';
const paths=new Set(['/project100.html','/project6400.html','/rest-days.html','/running-journal.html']);
function mode(url){return new URL(url).searchParams.get('calendar')?.toUpperCase()==='BS'?'BS':'AD';}
function rewrite(href,base,calendar){
 if(typeof href!=='string'||!href||href[0]==='#')return href;
 try{
  const u=new URL(href,base),b=new URL(base);
  if(u.origin!==b.origin||!paths.has(u.pathname)||u.searchParams.get('mode')==='personal'||u.username||u.password)return href;
  calendar==='BS'?u.searchParams.set('calendar','BS'):u.searchParams.delete('calendar');
  return u.pathname+u.search+u.hash;
 }catch{return href;}
}
function apply(calendar,updateCurrent=false){
 if(!root.document||!root.location||root.P100Embedded||root.location.protocol==='file:')return;
 const base=root.location.href;if(new URL(base).searchParams.get('mode')==='personal')return;
 for(const a of root.document.querySelectorAll('a[href]')){
  const before=a.getAttribute('href'),after=rewrite(before,base,calendar);if(after!==before)a.setAttribute('href',after);
 }
 if(updateCurrent){const next=rewrite(base,base,calendar);if(next!==base)try{root.history.replaceState(root.history.state,'',next)}catch{}}
}
const api={mode,rewrite,apply};
if(typeof module==='object'&&module.exports)module.exports=api;else root.FinlipCalendarNav=api;
})(globalThis);
