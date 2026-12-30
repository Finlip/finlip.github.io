// Minimal identity-only OAuth2 PKCE. No access token is stored or returned.
const OW_FLOW='__Host-finlip-owner-flow', OW_COOKIE='__Host-finlip-owner';
const OW_FLOW_TTL=600, OW_SESSION_TTL=14400, OW_HOST='https://lichess.org';
const owEnc=new TextEncoder();
const owHex=bytes=>Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');
const owUnhex=s=>Uint8Array.from(s.match(/../g),x=>parseInt(x,16));
const owRandom=n=>owHex(crypto.getRandomValues(new Uint8Array(n)));
const owNow=()=>Math.floor(Date.now()/1000);
const owSecret=s=>typeof s==='string'&&/^[0-9a-f]{64}$/.test(s);
function ownerOAuthConfig(env,origin){
 const id=env.OWNER_LICHESS_ID,secret=env.OWNER_SESSION_SECRET;
 if(typeof id!=='string'||!/^[a-z0-9][a-z0-9_-]{1,29}$/.test(id)||!owSecret(secret)||secret===env.STAGING_SECRET)return null;
 return {id,secret,origin,client:new URL(origin).hostname,callback:origin+'/owner-oauth-callback'};
}
async function owKey(cfg){return crypto.subtle.importKey('raw',owUnhex(cfg.secret),{name:'HMAC',hash:'SHA-256'},false,['sign','verify']);}
function owData(cfg,purpose,payload){return owEnc.encode('finlip-owner/v1:'+cfg.origin+':'+cfg.id+':'+purpose+':'+payload);}
async function owSign(cfg,purpose,payload){return owHex(await crypto.subtle.sign('HMAC',await owKey(cfg),owData(cfg,purpose,payload)));}
async function owVerify(cfg,purpose,payload,sig){return crypto.subtle.verify('HMAC',await owKey(cfg),owUnhex(sig),owData(cfg,purpose,payload));}
function owReadCookie(req,name){
 const found=(req.headers.get('Cookie')||'').split(';').map(s=>s.trim()).filter(s=>s.startsWith(name+'='));
 return found.length===1?found[0].slice(name.length+1):'';
}
function owCookie(name,val,age,lax=false){return name+'='+val+'; Path=/; Max-Age='+age+'; Secure; HttpOnly; SameSite='+(lax?'Lax':'Strict');}
function owInTime(exp,ttl){const n=Number(exp),now=owNow();return n>now&&n<=now+ttl;}
async function ownerSessionValid(req,cfg){
 if(!cfg)return false;
 const m=/^(\d{10})\.([0-9a-f]{32})\.([0-9a-f]{64})$/.exec(owReadCookie(req,OW_COOKIE));
 return !!m&&owInTime(m[1],OW_SESSION_TTL)&&await owVerify(cfg,'session',m[1]+'.'+m[2],m[3]);
}
async function owSession(cfg){
 const payload=(owNow()+OW_SESSION_TTL)+'.'+owRandom(16);
 return owCookie(OW_COOKIE,payload+'.'+await owSign(cfg,'session',payload),OW_SESSION_TTL);
}
const owHeaders={'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','X-Robots-Tag':'noindex,nofollow','Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'"};
function owPage(message,link,label,status=200,cookies=[]){
 const headers=new Headers({...owHeaders,'Content-Type':'text/html; charset=utf-8'});
 for(const cookie of cookies)headers.append('Set-Cookie',cookie);
 // All message/link/label values below are internal constants, never provider input.
 return new Response('<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>FINLIP owner authentication</title><style>body{font:16px/1.6 system-ui,sans-serif;max-width:640px;margin:48px auto;padding:20px}a{color:#176c62}</style><h1>FINLIP · Owner login</h1><p>'+message+'</p><p><a href="'+link+'">'+label+'</a></p><p><a href="/">Test home</a></p></html>',{status,headers});
}
function ownerLoginPage(cfg){
 return cfg?owPage('Sign in with your authorized Lichess account. FINLIP requests public identity only.','/owner-login','Sign in with Lichess'):owPage('Owner authentication is disabled or not configured.','/','Test home',503);
}
async function ownerOAuthStart(req,cfg){
 if(!cfg)return ownerLoginPage(null);
 if(req.method!=='GET'||new URL(req.url).search)return owPage('Invalid login request.','/admin','Return',400);
 const verifier=owRandom(32),state=owRandom(32),payload=(owNow()+OW_FLOW_TTL)+'.'+state+'.'+verifier;
 const challenge=btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.digest('SHA-256',owEnc.encode(verifier))))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
 const url=new URL('/oauth',OW_HOST);
 url.search=new URLSearchParams({response_type:'code',client_id:cfg.client,redirect_uri:cfg.callback,code_challenge_method:'S256',code_challenge:challenge,state,username:cfg.id}).toString();
 const headers=new Headers({...owHeaders,Location:url.toString()});
 headers.append('Set-Cookie',owCookie(OW_FLOW,payload+'.'+await owSign(cfg,'flow',payload),OW_FLOW_TTL,true));
 // A new authorization attempt invalidates the current browser's owner cookie.
 headers.append('Set-Cookie',owCookie(OW_COOKIE,'',0));
 return new Response(null,{status:303,headers});
}
async function ownerOAuthCallback(req,cfg,fetcher=globalThis.fetch.bind(globalThis)){
 const clear=owCookie(OW_FLOW,'',0,true);
 const fail=(message='Lichess authorization could not be confirmed.',status=403)=>owPage(message,'/admin','Try again',status,[clear,owCookie(OW_COOKIE,'',0)]);
 if(!cfg||req.method!=='GET')return fail('Owner authentication is disabled or not configured.',503);
 const u=new URL(req.url),q=u.searchParams;
 const flow=/^(\d{10})\.([0-9a-f]{64})\.([0-9a-f]{64})\.([0-9a-f]{64})$/.exec(owReadCookie(req,OW_FLOW));
 if(!flow||!owInTime(flow[1],OW_FLOW_TTL)||q.getAll('state').length!==1||q.get('state')!==flow[2]||!await owVerify(cfg,'flow',flow[1]+'.'+flow[2]+'.'+flow[3],flow[4]))return fail();
 if(q.has('error'))return fail('Lichess authorization was not completed.');
 const code=q.get('code');
 if(q.getAll('code').length!==1||typeof code!=='string'||code.length<1||code.length>512||/[\x00-\x20]/.test(code))return fail();
 let token=null;
 try{
  const exchange=await fetcher(OW_HOST+'/api/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded','Accept':'application/json'},body:new URLSearchParams({grant_type:'authorization_code',code,code_verifier:flow[3],redirect_uri:cfg.callback,client_id:cfg.client}),redirect:'error'});
  if(!exchange.ok)return fail();
  const data=await exchange.json();
  if(typeof data.access_token!=='string'||data.access_token.length<1||data.access_token.length>1024||/[\x00-\x20]/.test(data.access_token)||String(data.token_type).toLowerCase()!=='bearer')return fail();
  token=data.access_token;
  const account=await fetcher(OW_HOST+'/api/account',{method:'GET',headers:{Authorization:'Bearer '+token,Accept:'application/json'},redirect:'error'});
  if(!account.ok)return fail();
  const me=await account.json();
  if(me.id!==cfg.id||me.disabled===true)return fail('This Lichess account is not authorized for the FINLIP owner inbox.');
  return owPage('Identity verified. You may now open your FINLIP owner inbox.','/admin','Open owner inbox',200,[clear,await owSession(cfg)]);
 }catch{return fail('Lichess verification is temporarily unavailable.',503);}
 finally{
  // The access token is only needed for the identity request. Revoke it
  // immediately where possible; never persist it or include it in a response.
  if(token)try{await fetcher(OW_HOST+'/api/token',{method:'DELETE',headers:{Authorization:'Bearer '+token},redirect:'error'});}catch{}
 }
}
function ownerClearCookies(response){
 const headers=new Headers(response.headers);
 headers.append('Set-Cookie',owCookie(OW_COOKIE,'',0));
 headers.append('Set-Cookie',owCookie(OW_FLOW,'',0,true));
 return new Response(response.body,{status:response.status,headers});
}
