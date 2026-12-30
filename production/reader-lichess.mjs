// Reader identity only: no token retained, no owner privileges, no email scope.
const RD_FLOW='__Host-finlip-reader-flow',RD_COOKIE='__Host-finlip-reader';
const RD_FLOW_TTL=600,RD_TTL=14400,RD_HOST='https://lichess.org';
const rdEnc=new TextEncoder();
const rdHex=b=>Array.from(new Uint8Array(b),x=>x.toString(16).padStart(2,'0')).join('');
const rdUnhex=s=>Uint8Array.from(s.match(/../g),x=>parseInt(x,16));
const rdRandom=n=>rdHex(crypto.getRandomValues(new Uint8Array(n)));
const rdNow=()=>Math.floor(Date.now()/1000);
const rdId=s=>typeof s==='string'&&/^[a-z0-9][a-z0-9_-]{0,39}$/.test(s);
const rdTime=(exp,ttl)=>Number(exp)>rdNow()&&Number(exp)<=rdNow()+ttl;
function rdConfig(env,origin){
 const secret=env.READER_SESSION_SECRET;
 return env.READER_LOGIN_ENABLED==='true'&&typeof secret==='string'&&/^[0-9a-f]{64}$/.test(secret)
   ?{secret,origin,client:new URL(origin).hostname,callback:origin+'/reader-oauth-callback'}:null;
}
function rdReadCookie(req,name){
 const a=(req.headers.get('Cookie')||'').split(';').map(s=>s.trim()).filter(s=>s.startsWith(name+'='));
 return a.length===1?a[0].slice(name.length+1):'';
}
const rdCookie=(name,value,ttl,lax=false)=>name+'='+value+'; Path=/; Max-Age='+ttl+'; Secure; HttpOnly; SameSite='+(lax?'Lax':'Strict');
async function rdKey(cfg){return crypto.subtle.importKey('raw',rdUnhex(cfg.secret),{name:'HMAC',hash:'SHA-256'},false,['sign','verify']);}
const rdData=(cfg,purpose,payload)=>rdEnc.encode('finlip-reader/v1:'+cfg.origin+':'+purpose+':'+payload);
async function rdSign(cfg,purpose,payload){return rdHex(await crypto.subtle.sign('HMAC',await rdKey(cfg),rdData(cfg,purpose,payload)));}
async function rdVerify(cfg,purpose,payload,sig){return crypto.subtle.verify('HMAC',await rdKey(cfg),rdUnhex(sig),rdData(cfg,purpose,payload));}
async function rdIdentity(req,cfg){
 if(!cfg)return null;
 const m=/^(\d{10})\.([a-z0-9][a-z0-9_-]{0,39})\.([0-9a-f]{32})\.([0-9a-f]{64})$/.exec(rdReadCookie(req,RD_COOKIE));
 if(!m||!rdTime(m[1],RD_TTL)||!await rdVerify(cfg,'session',m.slice(1,4).join('.'),m[4]))return null;
 return m[2];
}
async function rdSession(cfg,id){
 const payload=(rdNow()+RD_TTL)+'.'+id+'.'+rdRandom(16);
 return rdCookie(RD_COOKIE,payload+'.'+await rdSign(cfg,'session',payload),RD_TTL);
}
function rdResult(message,link,label,status=200,cookies=[]){
 const r=html(page('Reader sign-in','<h1>Reader sign-in</h1><p>'+esc(message)+'</p><p><a href="'+esc(link)+'">'+esc(label)+'</a></p>'),status);
 const h=new Headers(r.headers);for(const c of cookies)h.append('Set-Cookie',c);
 return new Response(r.body,{status,headers:h});
}
function rdReturn(raw,paths){
 if(raw==='/account')return raw;
 if(typeof raw!=='string'||raw.length>700||!raw.startsWith('/')||raw.startsWith('//'))return null;
 let u;try{u=new URL(raw,'https://example.invalid');}catch{return null;}
 if(u.origin!=='https://example.invalid'||u.hash||!['/','/write'].includes(u.pathname)||u.searchParams.getAll('account').length!==1||u.searchParams.get('account')!=='1'||u.searchParams.getAll('source').length>1||[...u.searchParams.keys()].some(k=>!['account','source'].includes(k)))return null;
 const source=u.searchParams.get('source')||'/';
 if(!paths.includes(source)||!pathValid(source))return null;
 return u.pathname+'?'+new URLSearchParams({account:'1',source}).toString();
}
async function rdStart(req,cfg,paths){
 if(!cfg)return response('Reader login is not configured.',503);
 const q=new URL(req.url).searchParams;
 if(req.method!=='GET'||[...q.keys()].some(k=>k!=='return')||q.getAll('return').length>1)return response('Invalid sign-in request.',400);
 const next=rdReturn(q.get('return')||'/account',paths);
 if(!next)return response('Invalid return page.',400);
 const state=rdRandom(32),verifier=rdRandom(32);
 const payload=[rdNow()+RD_FLOW_TTL,state,verifier,rdHex(rdEnc.encode(next))].join('.');
 const challenge=btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.digest('SHA-256',rdEnc.encode(verifier))))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
 const url=new URL('/oauth',RD_HOST);
 url.search=new URLSearchParams({response_type:'code',client_id:cfg.client,redirect_uri:cfg.callback,code_challenge_method:'S256',code_challenge:challenge,state}).toString();
 const h=new Headers({...BASE,Location:url.toString()});
 h.append('Set-Cookie',rdCookie(RD_FLOW,payload+'.'+await rdSign(cfg,'flow',payload),RD_FLOW_TTL,true));
 h.append('Set-Cookie',rdCookie(RD_COOKIE,'',0));
 return new Response(null,{status:303,headers:h});
}
async function rdCallback(req,cfg,paths,fetcher=globalThis.fetch.bind(globalThis)){
 const clear=rdCookie(RD_FLOW,'',0,true);
 const fail=(message='Lichess authorization could not be confirmed.',status=403)=>rdResult(message,'/account','Try again',status,[clear,rdCookie(RD_COOKIE,'',0)]);
 if(!cfg||req.method!=='GET')return fail('Reader login is disabled.',503);
 const q=new URL(req.url).searchParams;
 const f=/^(\d{10})\.([0-9a-f]{64})\.([0-9a-f]{64})\.([0-9a-f]{2,1400})\.([0-9a-f]{64})$/.exec(rdReadCookie(req,RD_FLOW));
 if(!f||f[4].length%2||!rdTime(f[1],RD_FLOW_TTL)||q.getAll('state').length!==1||q.get('state')!==f[2]||!await rdVerify(cfg,'flow',f.slice(1,5).join('.'),f[5]))return fail();
 const next=rdReturn(new TextDecoder().decode(rdUnhex(f[4])),paths);if(!next)return fail();
 if(q.has('error'))return fail('Lichess authorization was not completed.');
 const code=q.get('code');if(q.getAll('code').length!==1||!code||code.length>512||/[\x00-\x20]/.test(code))return fail();
 let token=null;
 try{
  const exchange=await fetcher(RD_HOST+'/api/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded','Accept':'application/json'},body:new URLSearchParams({grant_type:'authorization_code',code,code_verifier:f[3],redirect_uri:cfg.callback,client_id:cfg.client}),redirect:'error'});
  if(!exchange.ok)return fail();
  const data=await exchange.json();
  if(typeof data.access_token!=='string'||!data.access_token||data.access_token.length>1024||/[\x00-\x20]/.test(data.access_token)||String(data.token_type).toLowerCase()!=='bearer')return fail();
  token=data.access_token;
  const account=await fetcher(RD_HOST+'/api/account',{method:'GET',headers:{Authorization:'Bearer '+token,Accept:'application/json'},redirect:'error'});
  if(!account.ok)return fail();
  const me=await account.json();if(!rdId(me.id)||me.disabled===true)return fail('This Lichess identity could not be verified.');
  return rdResult('Signed in as '+me.id+'. Your FINLIP correspondence remains private unless you permit publication.',next,next==='/account'?'Open my correspondence':'Continue writing',200,[clear,await rdSession(cfg,me.id)]);
 }catch{return fail('Lichess verification is temporarily unavailable.',503);}
 finally{if(token)try{await fetcher(RD_HOST+'/api/token',{method:'DELETE',headers:{Authorization:'Bearer '+token},redirect:'error'});}catch{}}
}
function rdLogout(req,origin){
 if(req.method!=='POST'||req.headers.get('Origin')!==origin||new URL(req.url).search)return response('Invalid sign-out request.',403);
 return rdResult('Signed out of FINLIP. Your Lichess session is unchanged.','/','Return to FINLIP',200,[rdCookie(RD_COOKIE,'',0),rdCookie(RD_FLOW,'',0,true)]);
}
