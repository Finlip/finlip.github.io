// Owner-only Worker: no public form, Turnstile script, or guest API.
async function prodOwnerDb(db){
 try{return (await db.prepare("SELECT value FROM finlip_production_only WHERE key='purpose'").bind().first())?.value==='production-correspondence-v1';}catch{return false;}
}
const ownerReply=(body,status=200,type='text/plain; charset=utf-8')=>new Response(body,{status,headers:{...owHeaders,'Content-Type':type}});
const logoutJS="document.querySelector('#signout')?.addEventListener('click',async()=>{const r=await fetch('/owner-logout',{method:'POST',mode:'cors',credentials:'same-origin',cache:'no-store',referrerPolicy:'same-origin'});if(r.ok)location.replace('/');});";
export default {async fetch(req,env){
 const u=new URL(req.url),origin=env.OWNER_ORIGIN,db=env.CORRESPONDENCE_DB;
 if(origin!=='https://finlip-correspondence-owner.anupok.workers.dev'||u.origin!==origin||!db)return ownerReply('Owner correspondence is not configured.',503);
 const cfg=ownerOAuthConfig(env,origin);
 if(!cfg||!await prodOwnerDb(db))return ownerReply('Owner correspondence is not configured.',503);
 const p=u.pathname;
 if(p==='/owner-oauth-callback')return ownerOAuthCallback(req,cfg);
 if(p==='/owner-login')return ownerOAuthStart(req,cfg);
 if(p==='/owner-logout'){
  if(req.method!=='POST'||u.search||req.headers.get('Origin')!==origin)return ownerReply('Forbidden.',403);
  return ownerClearCookies(ownerReply(null,204));
 }
 if(p==='/owner-signout.js'&&req.method==='GET'&&!u.search)return ownerReply(logoutJS,200,'text/javascript; charset=utf-8');
 if(!await ownerSessionValid(req,cfg)){
  if((p==='/'||p==='/admin')&&req.method==='GET'&&!u.search)return ownerLoginPage(cfg);
  return ownerReply('Owner authentication required.',403);
 }
 if(p==='/'&&req.method==='GET'&&!u.search){
  const h=new Headers({...owHeaders,'Content-Type':'text/html; charset=utf-8','Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; script-src 'self'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'"});
  return new Response('<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>FINLIP owner</title><h1>FINLIP owner</h1><p><a href="/admin">Open owner inbox</a></p><button id="signout">Sign out</button><script src="/owner-signout.js"></script></html>',{headers:h});
 }
 // Unforgeable module-local marker. Only this wrapper can create it after
 // verifying the signed owner cookie; no header or externally supplied ctx is trusted.
 const verified=Object.freeze({[OWNER_VERIFIED]:true}),common={DB:db,ADMIN_ORIGIN:origin,ADMIN_ENABLED:'true'};
 if(p==='/admin'&&req.method==='GET'&&!u.search)return ADMINENTRY.worker.fetch(new Request(origin+'/',req),common,verified);
 if(p.startsWith('/api/admin/'))return ADMIN.worker.fetch(req,common,verified);
 return ownerReply('Not found.',404);
}};
