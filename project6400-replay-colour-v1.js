// Pure replay calculations and a local-only canvas export.
(function(root){
'use strict';
const B=typeof module==='object'&&module.exports?require('./project6400-calendar.js'):root.P6400Calendar;
const BS=typeof module==='object'&&module.exports?require('./project6400-bs.js'):root.P6400BS;
function asOf(rows,year,cutoff){
 if(!Array.isArray(rows)||!Number.isFinite(cutoff))throw Error('Invalid replay cutoff');
 const selected=rows.find(r=>r.calendar.year===year);
 if(!selected||cutoff<selected.calendar.start)throw Error('Replay date precedes selected year');
 const boards=[];
 for(const r of rows){const c=r.calendar;if(c.start>cutoff)continue;
 const end=Math.max(c.start,Math.min(cutoff,r.asOf)),n=Math.ceil(end-c.start);
 // A partial day may only be selected at its observed endpoint; UI steps through civil midnights.
 if(end!==r.asOf&&!Number.isInteger(end))throw Error('Replay cutoff must be a date boundary or observed endpoint');
 boards.push(B.allocate(c,r.values.slice(0,n),end));
 }
 const ordered=B.carryback(boards),v=ordered.find(x=>x.calendar.year===year);
 return {view:v,boards:ordered,cutoff};
}
function positions(v,tour=false){
 const slots=tour?[...v.weeks,...v.bonus]:v.cells,order=tour?B.TOUR:Array.from({length:64},(_,i)=>(7-(i>>3))*8+i%8);
 const map=new Map(order.map((sq,i)=>[sq,slots[i]]));
 return Array.from({length:64},(_,i)=>map.get((7-(i>>3))*8+i%8));
}
function displayCutoff(t,first){
 if(t===first)return 'Before first day · '+B.iso(first);
 const day=Math.ceil(t)-1;
 return 'Through '+B.iso(day)+' AD'+(Number.isInteger(t)?'':' (partial day)');
}
function cellStatus(cell){
 const full=cell.credit>=B.UNIT-1e-5;
 if(cell.kind!=='week')return {className:'surplus',fill:'#d98513',mark:full?'✓':'',label:full?'Surplus filled':'Surplus'};
 if(cell.actual>=B.UNIT-1e-5)return {className:'actual-week',fill:'#279b72',mark:full?'✓':'',label:'Actual 100 km week'};
 if(cell.repair>1e-5||cell.carry>1e-5)return {className:'repaired-week',fill:'#75b4df',mark:full?'↺':'',label:full?'Completed by surplus or carryback':'Partially credited from surplus or carryback'};
 return {className:'original-week',fill:'#279b72',mark:'',label:'Original weekly mileage'};
}
const km=m=>(m/1000).toLocaleString('en-IN',{minimumFractionDigits:1,maximumFractionDigits:1})+' km';
function draw(canvas,v,options={}){
 const ctx=canvas.getContext('2d');if(!ctx)throw Error('Canvas is unavailable');
 canvas.width=1080;canvas.height=1500;
 const c=v.calendar,bs=c.system==='BS',short=bs?BS.SHORT:B.MONTH,months=bs?BS.MONTH:B.MONTH;
 const colors=['#b86836','#7f8452','#528269','#497e95','#6571a9','#925d8e','#a46d65','#ae914d','#778f58','#4e8c7f','#577ab0','#9470a4'];
 function rect(x,y,w,h,color){ctx.fillStyle=color;ctx.fillRect(x,y,w,h)}
 function text(s,x,y,size=24,color='#26343b',weight=500,align='left'){ctx.fillStyle=color;ctx.font=weight+' '+size+'px system-ui, sans-serif';ctx.textAlign=align;ctx.textBaseline='middle';ctx.fillText(String(s),x,y)}
 rect(0,0,1080,1500,'#f6f4eb');text('FINLIP  /  PROJECT 6400',52,35,21,'#b7472f',800);text(c.year+(bs?' BS':' AD'),52,87,58,'#26343b',850);
 const cutoff=options.cutoff??v.asOf;let dateText=displayCutoff(cutoff,c.start);if(bs&&cutoff>c.start){let y=BS.yearAt(Math.ceil(cutoff)-1);if(y)dateText+=' · '+BS.label(BS.calendar(y),Math.ceil(cutoff)-1)}
 text(dateText,52,140,22,'#5d6a70',650);
 const stat=[['Actual mileage',km(v.total)],['Weeks ≥100 km',v.actualWeeklyFilled+'/'+c.weeks.length],['Months ≥500 km',v.actualMonthlyFilled+'/12'],['Filled squares',v.filled+'/64']];
 stat.forEach(([label,value],i)=>{let x=52+i*247;rect(x,164,230,77,'#fffdf7');text(value,x+13,191,29,'#26343b',800);text(label,x+13,223,18,'#5d6a70',600)});
 const x0=108,y0=260,s=108;positions(v,!!options.tour).forEach((cell,i)=>{const row=i>>3,col=i%8,x=x0+col*s,y=y0+row*s,dark=(row+col)%2===1,bonus=cell.kind!=='week';
 const fill=bonus?(dark?'#d4a34e':'#f9e1a3'):cell.joint?(dark?'#a99bbd':'#d1c8df'):(dark?'#a88b67':'#f0dfbd');
 rect(x,y,s,s,fill);const fraction=Math.min(1,cell.credit/B.UNIT);const status=cellStatus(cell);rect(x,y+s*(1-fraction),s,s*fraction,status.fill);
 ctx.strokeStyle=cell.kind==='shared'?'#826289':cell.joint?'#56488a':colors[cell.month];ctx.lineWidth=3;ctx.strokeRect(x+1.5,y+1.5,s-3,s-3);
 if(!bonus&&cell.end<=v.asOf&&cell.credit<B.UNIT-1e-5){ctx.strokeStyle='#a9382b';ctx.lineWidth=4;ctx.strokeRect(x+3,y+3,s-6,s-6)}
 const region=cell.kind==='shared'?'Shared':cell.joint?short[cell.month]+'/'+short[cell.toMonth]:short[cell.month];
 text(bonus?'+':'W'+cell.number,x+6,y+15,19,'#18342c',750);text(region,x+s-5,y+s-13,17,'#18342c',750,'right');
 if(cell.credit>=B.UNIT-1e-5)text(status.mark,x+s/2,y+s/2,36,'#18342c',850,'center');else if(cell.credit>0)text(Math.floor(cell.credit/1000),x+s/2,y+s/2,24,'#18342c',750,'center');
 });
 if(options.tour&&options.showTour){ctx.strokeStyle='#17392e';ctx.lineWidth=2;ctx.setLineDash([7,7]);ctx.beginPath();B.TOUR.forEach((sq,i)=>{const x=x0+(sq%8+.5)*s,y=y0+(7-(sq>>3)+.5)*s;i?ctx.lineTo(x,y):ctx.moveTo(x,y)});ctx.stroke();ctx.setLineDash([])}
 const legend=[['#279b72','✓ Actual week'],['#75b4df','↺ Repaired week'],['#d98513','Surplus'],['#a9382b','Ended, unfilled']];
 legend.forEach(([color,label],i)=>{const x=108+i*230;if(i===3){ctx.strokeStyle=color;ctx.lineWidth=3;ctx.strokeRect(x,1137,18,18)}else rect(x,1137,18,18,color);text(label,x+26,1147,18,'#5d6a70',650)});
 text('Actual monthly totals',52,1181,25,'#26343b',800);text('Board credit '+km(v.boardCredit),1028,1181,23,'#26343b',700,'right');
 v.months.forEach((m,i)=>{let col=i>=6?1:0,row=i%6,x=52+col*500,y=1218+row*36;
 text(months[i],x,y,20,'#26343b',650);rect(x+112,y-7,205,14,'#e3e5da');rect(x+112,y-7,205*Math.min(1,m.total/500000),14,'#20795d');text(m.start>=v.asOf?'—':(m.total/1000).toFixed(1),x+410,y,20,'#26343b',700,'right');
 });
 text((options.source==='private'?'Local history':'Published data')+' · IST · '+(options.weekStart||'Selected week start')+' · '+(options.tour?'Knight tour':'Monthly regions'),52,1455,19,'#5d6a70',600);
 const received=v.carryIn.reduce((a,b)=>a+b.metres,0),sent=v.carryOut.reduce((a,b)=>a+b.metres,0);
 text('Later-year credit received '+km(received)+'  ·  Sent back '+km(sent)+'  ·  Actual mileage unchanged',52,1480,17,'#5d6a70',600);
 return canvas;
}
const api={asOf,positions,displayCutoff,cellStatus,draw};if(typeof module==='object'&&module.exports)module.exports=api;else root.P6400Replay=api;
})(globalThis);
