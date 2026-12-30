// Synthetic private staging only. Never use this identity adapter in production.
const COOKIE='__Host-finlip-stage';
const STAGE_AUD='synthetic-password-stage-v1';
const STAGE_EMAIL='owner@staging.invalid';
const SESSION_SECONDS=4*60*60;
// Static script contains no data or credentials. Use CORS-mode same-origin fetch,
// because browser form navigation may send Origin: null even with a valid page.
const STAGE_AUTH_JS=`for(const form of document.querySelectorAll('form[action="/stage-login"],form[action="/stage-logout"]')){
 form.addEventListener('submit',async(event)=>{
  event.preventDefault();
  const action=form.getAttribute('action'),button=form.querySelector('button');
  const status=document.createElement('p');status.setAttribute('role','status');
  form.querySelector('[role="status"]')?.remove();form.append(status);
  if(button)button.disabled=true;
  try{
   const fields=new URLSearchParams(new FormData(form));
   const response=await fetch(action,{method:'POST',mode:'cors',credentials:'same-origin',cache:'no-store',referrerPolicy:'same-origin',body:fields,redirect:'follow'});
   const destination=action==='/stage-login'?'/':'/stage-login';
   if(!response.ok||!response.redirected||new URL(response.url).origin!==location.origin||new URL(response.url).pathname!==destination)throw Error('Request denied or password incorrect.');
   location.replace(destination);
  }catch(error){status.textContent='Request denied or password incorrect. Please try again.';if(button)button.disabled=false;}
 });
}`;

const encoder=new TextEncoder();
const hex=bytes=>Array.from(new Uint8Array(bytes),x=>x.toString(16).padStart(2,'0')).join('');
const unhex=s=>Uint8Array.from(s.match(/../g),x=>parseInt(x,16));
const validSecret=s=>typeof s==='string'&&/^[0-9a-f]{64}$/.test(s);
async function stageKey(secret){return crypto.subtle.importKey('raw',unhex(secret),{name:'HMAC',hash:'SHA-256'},false,['sign','verify']);}
async function stagePasswordMatches(secret,candidate){
 if(!validSecret(candidate))return false;
 const msg=encoder.encode('finlip/stage/password-check/v1');
 const sig=await crypto.subtle.sign('HMAC',await stageKey(candidate),msg);
 return crypto.subtle.verify('HMAC',await stageKey(secret),sig,msg);
}
async function newStageSession(secret,origin){
 const exp=Math.floor(Date.now()/1000)+SESSION_SECONDS;
 const nonce=hex(crypto.getRandomValues(new Uint8Array(16)));
 const payload=exp+'.'+nonce;
 const sig=hex(await crypto.subtle.sign('HMAC',await stageKey(secret),encoder.encode('finlip/stage/session/v1:'+origin+':'+payload)));
 return payload+'.'+sig;
}
async function stageSessionValid(req,secret,origin){
 const all=(req.headers.get('Cookie')||'').split(';').map(x=>x.trim()).filter(x=>x.startsWith(COOKIE+'='));
 if(all.length!==1)return false;
 const token=all[0].slice(COOKIE.length+1);
 const match=/^(\d{10})\.([0-9a-f]{32})\.([0-9a-f]{64})$/.exec(token);
 if(!match)return false;
 const exp=Number(match[1]),now=Math.floor(Date.now()/1000);
 if(exp<=now||exp>now+SESSION_SECONDS)return false;
 return crypto.subtle.verify('HMAC',await stageKey(secret),unhex(match[3]),encoder.encode('finlip/stage/session/v1:'+origin+':'+match[1]+'.'+match[2]));
}
const stageCookie=(value,age)=>COOKIE+'='+value+'; Path=/; Max-Age='+age+'; Secure; HttpOnly; SameSite=Strict';
function stageLoginPage(error=false,status=200){
 const html='<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>FINLIP private staging login</title><style>body{font:16px/1.6 system-ui,sans-serif;max-width:560px;margin:48px auto;padding:20px;color:#1e3038;background:#f7f9f8}main{padding:22px;border:1px solid #ccd7d6;border-radius:12px;background:white}label,input,button{display:block;font:inherit}input{width:100%;box-sizing:border-box;margin:8px 0 16px;padding:10px}button{padding:8px 16px;background:#176c62;color:white;border:0;border-radius:6px}</style><main><h1>FINLIP · Private staging</h1><p>Owner-only test environment. Invented messages only. Do not enter any real reader data.</p>'+(error?'<p role="alert">Sign-in failed.</p>':'')+'<form method="post" action="/stage-login"><label for="stage-password">Staging password</label><input id="stage-password" name="password" type="password" required autocomplete="current-password" maxlength="64"><button type="submit">Sign in</button></form><script src="/stage-auth.js"></script></main></html>';
 return respond(html,status,'text/html; charset=utf-8',{'Content-Security-Policy':"default-src 'none'; script-src 'self'; connect-src 'self'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'"});
}
async function smallStageBody(req){
 if(!/^application\/x-www-form-urlencoded(?:\s*;|$)/i.test(req.headers.get('content-type')||'')||!req.body)throw Error('invalid');
 const reader=req.body.getReader();let size=0;const decoder=new TextDecoder();let text='';
 try{while(true){const {value,done}=await reader.read();if(done)break;size+=value.byteLength;if(size>256){await reader.cancel();throw Error('invalid');}text+=decoder.decode(value,{stream:true});}return new URLSearchParams(text+decoder.decode());}finally{reader.releaseLock();}
}
// null means pass; a Response means stop before any application code or database read.
async function passwordStageGate(req,secret,origin){
 const u=new URL(req.url),p=u.pathname;
 if(p==='/stage-auth.js'&&req.method==='GET'&&!u.search)return respond(STAGE_AUTH_JS,200,'text/javascript; charset=utf-8');
 if(p==='/stage-login'){
  if(req.method==='GET'&&!u.search)return stageLoginPage();
  if(req.method!=='POST'||u.search||req.headers.get('Origin')!==origin)return respond('Forbidden.',403);
  let fields;try{fields=await smallStageBody(req);}catch{return stageLoginPage(true,403);}
  if(fields.size!==1||fields.getAll('password').length!==1||!await stagePasswordMatches(secret,fields.get('password')))return stageLoginPage(true,403);
  return respond(null,303,'text/plain; charset=utf-8',{Location:'/', 'Set-Cookie':stageCookie(await newStageSession(secret,origin),SESSION_SECONDS)});
 }
 if(p==='/stage-logout'){
  if(req.method!=='POST'||u.search||req.headers.get('Origin')!==origin)return respond('Forbidden.',403);
  return respond(null,303,'text/plain; charset=utf-8',{Location:'/stage-login','Set-Cookie':stageCookie('',0)});
 }
 if(!await stageSessionValid(req,secret,origin)){
  return req.method==='GET'&&p==='/'&&!u.search?stageLoginPage():respond('Staging sign-in required.',403);
 }
 if(req.method!=='GET'&&req.method!=='HEAD'&&req.headers.get('Origin')!==origin)return respond('Forbidden.',403);
 return null;
}
