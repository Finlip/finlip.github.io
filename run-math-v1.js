/* FINLIP run math v1: pure sample-relative distance/time and quality-aware analysis.
 * Input columns: elapsed seconds, cumulative metres, lat, lon, HR, cadence cycles/min,
 * power, elevation, speed. Original records are never altered.
 * retainedJumps holds previously flagged edge indices (without GPS coordinates).
 */
(function (root) {
'use strict';
function jTrackDistance(a,b){
 const rad=Math.PI/180,dp=(b[2]-a[2])*rad,dl=(b[3]-a[3])*rad;
 const x=Math.sin(dp/2)**2+Math.cos(a[2]*rad)*Math.cos(b[2]*rad)*Math.sin(dl/2)**2;
 return 6371008.8*2*Math.asin(Math.sqrt(Math.max(0,Math.min(1,x))));
}
function jRunMath(R,breaks=[],retainedJumps=[]){
 if(!Array.isArray(R)||R.length<2)return null;
 const d0=R[0][1], t0=R[0][0], D=R.at(-1)[1]-d0, T=R.at(-1)[0]-t0;
 if(!(D>0&&T>0)||R.some((x,i)=>!Number.isFinite(x[0])||!Number.isFinite(x[1])||(i&&(x[0]<R[i-1][0]||x[1]<R[i-1][1]||(x[0]===R[i-1][0]&&x[1]>R[i-1][1])))))return null;
 const ds=R.map(x=>x[1]-d0),ts=R.map(x=>x[0]-t0), n=R.length;
 const lb=(a,v)=>{let l=0,h=a.length;while(l<h){let m=(l+h)>>1;if(a[m]<v)l=m+1;else h=m}return l};
 const ub=(a,v)=>{let l=0,h=a.length;while(l<h){let m=(l+h)>>1;if(a[m]<=v)l=m+1;else h=m}return l};
 function at(x,y,v,last=false){let i=last?ub(x,v):lb(x,v);if(last&&i&&x[i-1]===v)return y[i-1];if(i===0)return y[0];if(i===n)return y[n-1];if(x[i]===v)return y[i];return y[i-1]+(y[i]-y[i-1])*(v-x[i-1])/(x[i]-x[i-1]);}
 const timeAt=(v,last=false)=>at(ds,ts,v,last), distAt=(v,last=false)=>at(ts,ds,v,last);
 // Metric integrals weight only adjacent, observed samples. Long gaps are counted in elapsed time, not sensor averages.
 const gaps=ts.slice(1).map((v,i)=>v-ts[i]).filter(x=>x>0).sort((a,b)=>a-b), gapLimit=Math.max(10,3*(gaps[Math.floor(gaps.length/2)]||1));
 
 const retainedSet=new Set(retainedJumps),breakSet=new Set(breaks),sampleStarts=[],sampleEnds=[],jumpStarts=[],jumpEnds=[],suspects=[],qualityBreaks=[];
 const speedLimit=15,validGPS=p=>Number.isFinite(p[2])&&Number.isFinite(p[3])&&Math.abs(p[2])<=90&&Math.abs(p[3])<=180;
 for(let i=1;i<n;i++){
  const dt=ts[i]-ts[i-1],dd=ds[i]-ds[i-1],gps=validGPS(R[i-1])&&validGPS(R[i])?jTrackDistance(R[i-1],R[i]):null;
  const missing=breakSet.has(i)||dt>gapLimit;
  if(missing){sampleStarts.push(ts[i-1]);sampleEnds.push(ts[i])}
  // GPS is not assumed to be truth. Either channel can flag an interval for inspection.
  const dj=dt>0&&dd/dt>speedLimit+1e-8,gj=gps!==null&&(dt>0?gps/dt>speedLimit+1e-8:gps>speedLimit);
  const retained=retainedSet.has(i);
  if(dj||gj||retained){jumpStarts.push(ts[i-1]);jumpEnds.push(ts[i]);suspects.push({index:i,ta:ts[i-1],tb:ts[i],a:ds[i-1],b:ds[i],dd,gps,dt,device: dj,position:gj,retained});}
  if(missing||dj||gj||retained){qualityBreaks.push(i);breakSet.add(i)}
 }
 const overlaps=(starts,ends,ta,tb)=>tb>ta&&ub(ends,ta)<lb(starts,tb);
 const hasSampleGap=(ta,tb)=>overlaps(sampleStarts,sampleEnds,ta,tb),hasJump=(ta,tb)=>overlaps(jumpStarts,jumpEnds,ta,tb);
 const unsafe=(ta,tb)=>hasSampleGap(ta,tb)||hasJump(ta,tb);
 const offset=t0>1e-8||d0>1e-8;

 const values=[4,5,6,7,8].map(c=>R.map(x=>Number.isFinite(x[c])?x[c]*(c===5?2:1):null));
 const sums=values.map(v=>{let S=[0],C=[0];for(let i=1;i<n;i++){let dt=ts[i]-ts[i-1],ok=!breakSet.has(i)&&dt<=gapLimit&&v[i-1]!=null;S.push(S[i-1]+(ok?v[i-1]*dt:0));C.push(C[i-1]+(ok?dt:0))}return {S,C,v}});
 function intAt(t,o){let i=Math.max(0,ub(ts,t)-1),dt=i<n-1&&!breakSet.has(i+1)&&ts[i+1]-ts[i]<=gapLimit&&o.v[i]!=null?Math.max(0,t-ts[i]):0;return [o.S[i]+dt*(o.v[i]??0),o.C[i]+dt]}
 function stats(a,b,exact=null){let ta=exact?.ta??(a===0?0:timeAt(a)),tb=exact?.tb??(b===D?T:timeAt(b)),dt=tb-ta;const m=sums.map(o=>{let x=intAt(ta,o),y=intAt(tb,o),c=y[1]-x[1];return {v:c>0?(y[0]-x[0])/c:null,coverage:dt>0?c/dt:0}});return {a,b,ta,tb,dt,pace:dt*1000/(b-a),hr:m[0].v,cad:m[1].v,power:m[2].v,elev:m[3].v,speed:m[4].v,coverage:m.map(x=>x.coverage),gap:unsafe(ta,tb),sampleGap:hasSampleGap(ta,tb),jump:hasJump(ta,tb)}}
 function effort(L,rolling,raw=false){if(!(L>0&&L<=D))return null;if(!rolling){const tb=timeAt(L);return raw||!unsafe(0,tb)?{a:0,b:L,ta:0,tb,dt:tb}:null};let best=null;const C=new Set([0,D-L]);for(let x of ds){if(x>=0&&x<=D-L)C.add(x);if(x-L>=0&&x-L<=D-L)C.add(x-L)}for(let a of C){let b=a+L,ta=timeAt(a,true),tb=timeAt(b),dt=tb-ta;if(dt>0&&(raw||!unsafe(ta,tb))&&(!best||dt<best.dt))best={a,b,ta,tb,dt}}return best}
 function durationEffort(s,rolling,raw=false){if(!(s>0&&s<=T))return null;let best=null;const C=rolling?new Set([0,T-s]):new Set([0]);if(rolling)for(let x of ts){if(x<=T-s)C.add(x);if(x-s>=0&&x-s<=T-s)C.add(x-s)}for(let a of C){let b=a+s;if(!raw&&unsafe(a,b))continue;let d=distAt(b)-distAt(a);if(!best||d>best.d)best={a:distAt(a),b:distAt(b),ta:a,tb:b,d,dt:s}}return best}

 return {d0,t0,D,T,ds,ts,n,lb,ub,timeAt,distAt,gapLimit,stats,effort,durationEffort,qualityBreaks,suspects,speedLimit,offset,unsafe};
}
const api=Object.freeze({version:1,trackDistance:jTrackDistance,runMath:jRunMath});
if(typeof module==='object'&&module.exports)module.exports=api;
else root.FINLIPRunMath=api;
})(typeof globalThis==='object'?globalThis:this);
