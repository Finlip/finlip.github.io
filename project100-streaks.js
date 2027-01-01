'use strict';
// Project 100 streak selection and calendar aggregation. Distances in metres; elapsed seconds; IST dates represented as local calendar coordinates.
function buildProject100Streaks(live, archive, thresholdKm = 100) {
  if (!Number.isFinite(thresholdKm)||thresholdKm<=0||thresholdKm>1000) throw Error('Unsupported weekly threshold');
  const thresholdM=thresholdKm*1000;
  const DAY=86400,WEEK=7*DAY;
  const sec=s=>Date.parse(s+'T00:00:00Z')/1000;
  const iso=s=>new Date(s*1000).toISOString().slice(0,10);
  const valid=w=>/^\d{4}-\d{2}-\d{2}$/.test(w.startDate)&&Number.isFinite(sec(w.startDate))&&new Date(sec(w.startDate)*1000).getUTCDay()===1&&w.durationSec===WEEK&&Number.isFinite(w.totalM)&&w.totalM>=0&&Number.isFinite(w.observedSec)&&w.observedSec>=0&&w.observedSec<=WEEK&&typeof w.complete==='boolean'&&w.complete===(w.observedSec===WEEK)&&Array.isArray(w.points)&&w.points.length&&w.points.every((p,i)=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite)&&(!i||p[0]>w.points[i-1][0]))&&w.points[0][0]===0&&w.points.at(-1)[0]===w.observedSec;
  const hist=archive?.weeks??[];
  if(!Array.isArray(hist)||!hist.every(w=>valid(w)&&w.complete&&w.totalM>=(archive?.minimumRetainedKm??50)*1000)||!Array.isArray(live)||!live.every(valid))throw Error('Invalid Project 100 week data');
  const combined=new Map(hist.map(w=>[w.startDate,w]));
  live.forEach(w=>combined.set(w.startDate,w));
  const ws=[...combined.values()].sort((a,b)=>a.startDate.localeCompare(b.startDate));
  const sample=(w,t)=>{const ps=w.points;let lo=0,hi=ps.length-1;while(lo<hi){const mid=Math.ceil((lo+hi)/2);if(ps[mid][0]<=t)lo=mid;else hi=mid-1;}if(lo===ps.length-1)return ps[lo][1];const [x,y]=ps[lo],[a,b]=ps[lo+1];return y+(b-y)*(t-x)/(a-x);};
  function aggregate(weeks,a,b,until,id){
    const stop=Math.min(b,until),points=[[0,0]];let total=0;
    const push=(t,v)=>{const q=[t-a,Math.round(v*1000)/1000];if(points.at(-1)[0]===q[0])points[points.length-1]=q;else points.push(q);};
    for(const w of weeks){
      const s=sec(w.startDate),x=Math.max(s,a),y=Math.min(s+w.observedSec,stop);
      if(y<=x)continue;
      const initial=sample(w,x-s),base=total;
      push(x,total);
      for(const [t,m] of w.points)if(s+t>x&&s+t<y)push(s+t,base+m-initial);
      total=base+sample(w,y-s)-initial;push(y,total);
    }
    push(stop,total);
    return {id,startDate:iso(a),durationSec:b-a,observedSec:stop-a,complete:stop===b,totalM:Math.round(total*1000)/1000,points};
  }
  function calendar(weeks,start,until,active,kind){
    const d=new Date(start*1000),year=d.getUTCFullYear(),month=d.getUTCMonth();
    let a=kind==='month'?Date.UTC(year,month,1)/1000:Date.UTC(year,0,1)/1000;
    const next=t=>{const z=new Date(t*1000);return kind==='month'?Date.UTC(z.getUTCFullYear(),z.getUTCMonth()+1,1)/1000:Date.UTC(z.getUTCFullYear()+1,0,1)/1000;};
    if(a<start)a=next(a);
    const out=[];
    while(a<=until){const b=next(a);if(b<=until||(active&&out.length>0)){out.push(aggregate(weeks,a,b,until,iso(a).slice(0,kind==='month'?7:4)));}if(b>until)break;a=b;}
    return out;
  }
  const out=[];let group=[];
  function finish(open=null){
    const active=!!open,n=group.length;
    if(n>=(active?1:2)){
      const start=sec(group[0].startDate),end=active?sec(open.startDate)+open.observedSec:sec(group.at(-1).startDate)+WEEK;
      const weeks=[...group,...(open?[open]:[])].map((w,i)=>({...w,id:'W'+(i+1)}));
      out.push({id:iso(start),startDate:iso(start),endDate:active?null:iso(end-DAY),active,completed:n,weeks,months:calendar(weeks,start,end,active,'month'),years:calendar(weeks,start,end,active,'year')});
    }
    group=[];
  }
  for(let i=0;i<ws.length;i++){
    const w=ws[i],prev=group.at(-1);
    if(prev&&sec(w.startDate)!==sec(prev.startDate)+WEEK)finish();
    if(!w.complete){if(i===ws.length-1&&live.at(-1)?.startDate===w.startDate)finish(w);else finish();continue;}
    if(w.totalM>=thresholdM)group.push(w);else finish();
  }
  finish();
  return out.reverse();
}

