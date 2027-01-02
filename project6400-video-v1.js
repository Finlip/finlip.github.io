/* Silent, opt-in local video export. No upload, audio, or external encoder. */
(function(root){
'use strict';
function formatList(Recorder,canvas){
 if(!Recorder||!canvas||typeof canvas.captureStream!=='function'||typeof Recorder.isTypeSupported!=='function')return [];
 return [
 {mime:'video/mp4;codecs=avc1.420034',ext:'mp4',label:'MP4 (H.264)'},
 {mime:'video/mp4',ext:'mp4',label:'MP4'},
 {mime:'video/webm;codecs=vp9',ext:'webm',label:'WebM (VP9)'},
 {mime:'video/webm;codecs=vp8',ext:'webm',label:'WebM (VP8)'},
 {mime:'video/webm',ext:'webm',label:'WebM'}
 ].filter(x=>Recorder.isTypeSupported(x.mime)).filter((x,i,a)=>a.findIndex(y=>y.ext===x.ext)===i);
}
function framePlan(start,end,duration){
 if(!Number.isInteger(start)||!Number.isFinite(end)||end<=start||![10,15,30,60].includes(duration))throw Error('Choose a nonempty date range and supported duration.');
 const days=Math.ceil(end-start),max=Math.min(360,Math.floor((duration-1)*12)),steps=Math.min(days,max);
 const cutoffs=[start];
 for(let i=1;i<steps;i++)cutoffs.push(start+Math.floor(i*days/steps));
 cutoffs.push(end);
 return cutoffs;
}
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
function actualExt(mime){if(/^video\/mp4\b/i.test(mime))return 'mp4';if(/^video\/webm\b/i.test(mime))return 'webm';throw Error('Browser produced an unrecognized video format.');}
async function record({canvas,stage,format,cutoffs,duration,draw,signal,onProgress,Recorder=root.MediaRecorder}){
 if(!canvas||!stage||!format||cutoffs.length<2)throw Error('Video is unavailable.');
 if(signal?.aborted)throw new DOMException('Cancelled','AbortError');
 canvas.width=1080;canvas.height=1500;
 const ctx=canvas.getContext('2d',{alpha:false});
 if(!ctx)throw Error('Video canvas unavailable.');
 let stream=null,rec=null,err=null,chunks=[],done=null;
 const check=()=>{if(signal?.aborted)throw new DOMException('Cancelled','AbortError');if(err)throw err;if(root.document?.hidden)throw Error('Keep the tab visible during video export.');};
 const render=i=>{draw(stage,cutoffs[i]);ctx.drawImage(stage,0,0,canvas.width,canvas.height);};
 try{
  check();render(0);
  stream=canvas.captureStream(24);
  if(stream.getVideoTracks().length!==1||stream.getAudioTracks().length)throw Error('Silent video stream unavailable.');
  rec=new Recorder(stream,{mimeType:format.mime,videoBitsPerSecond:3000000});
  done=new Promise(resolve=>{rec.ondataavailable=e=>{if(e.data?.size)chunks.push(e.data);};rec.onerror=e=>{err=e.error||Error('Browser recording failed.');};rec.onstop=resolve;});
  rec.start(1000);
  const started=performance.now(),length=duration*1000,hold=800;let index=-1;
  while(true){
   check();const elapsed=performance.now()-started;
   const step=Math.min(cutoffs.length-1,Math.floor(Math.max(0,elapsed-200)/Math.max(1,length-200-hold)*(cutoffs.length-1)));
   if(step!==index){index=step;render(index);}else ctx.drawImage(stage,0,0,canvas.width,canvas.height);
   onProgress?.(Math.min(1,elapsed/length),cutoffs[index]);
   if(elapsed>=length&&index===cutoffs.length-1)break;
   await wait(70);
  }
  check();if(rec.state!=='inactive')rec.stop();let stopTimeout;try{await Promise.race([done,new Promise((_,reject)=>{stopTimeout=setTimeout(()=>reject(Error('Browser did not finish encoding the video.')),15000);})]);}finally{clearTimeout(stopTimeout);}check();
  const mime=chunks.find(x=>x.type)?.type||rec.mimeType,ext=actualExt(mime);
  const blob=new Blob(chunks,{type:mime});if(!blob.size)throw Error('The browser returned an empty video.');
  return {blob,ext,mime};
 }finally{
  if(rec&&rec.state!=='inactive'){try{rec.stop();}catch{}}
  stream?.getTracks().forEach(t=>t.stop());
 }
}
const api={formatList,framePlan,record,actualExt};
if(typeof module==='object'&&module.exports)module.exports=api;else root.P6400Video=api;
})(globalThis);
