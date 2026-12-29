from pathlib import Path
import re,json
root=Path(__file__).resolve().parents[1]
out=Path(__file__).resolve().parent
def read(p):return (root/p).read_text()
def wrap(name,path,imports,returns):
    s=read(path)
    s=re.sub(r'^import .*?;\s*$','',s,flags=re.M)
    s=re.sub(r'^export \{[^\n]*\};\s*$','',s,flags=re.M)
    s=s.replace('export default','const worker =',1)
    assert 'export default' not in s
    return 'const '+name+' = (()=>{\n'+imports+'\n'+s+'\nreturn '+returns+';\n})();\n'
admin=read('backend/admin/index.html').replace('<body>','<body><div style="padding:10px;background:#ffe8b3;color:#472d00">PRIVATE STAGING · Synthetic messages only · <a href="/">Test home</a></div>',1)
reader=read('reader-correspondence.html').replace('href="index.html"','href="/"').replace('Private correspondence</h1>','Private correspondence · STAGING</h1>').replace('data-finlip-guest-endpoint=""','data-finlip-guest-endpoint="__STAGE_ORIGIN__"').replace("connect-src https://*.workers.dev","connect-src 'self' https://*.workers.dev")
home='''<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="referrer" content="no-referrer"><title>FINLIP · Private correspondence staging</title><style>body{font:16px/1.6 system-ui,sans-serif;max-width:760px;margin:auto;padding:22px;color:#1e3038;background:#f7f9f8}main{background:#fff;border:1px solid #ccd7d6;border-radius:12px;padding:20px}a{color:#176c62}nav{display:flex;flex-wrap:wrap;gap:16px}input,textarea,button{font:inherit;padding:9px;border:1px solid #b7c6c5;border-radius:7px}label{display:block}button{background:#176c62;color:white;cursor:pointer}button:disabled{opacity:.6;cursor:not-allowed}.warn{background:#fff2d6;padding:12px;border-radius:8px}textarea{max-width:100%;width:100%}fieldset{border:1px solid #b7c6c5;border-radius:8px;min-width:0}</style><main><h1>FINLIP correspondence · Private staging</h1><p class="warn"><strong>For testing only.</strong> Use invented messages and names. The entire staging Worker is owner-only. This is not the live FINLIP site. Anti-spam verification is simulated here; it is not a production Turnstile test.</p><nav><a href="/admin">Owner inbox</a><a href="/reader-correspondence.html">Reader conversation</a><a href="/public">Public correspondence preview</a></nav><hr><div data-finlip-correspondence-path="/" data-endpoint="__STAGE_ORIGIN__/api/submissions" data-sitekey="synthetic-stage"></div></main><script src="/assets/stage-mock.js"></script><script type="module" src="/assets/finlip-correspondence.mjs"></script></html>'''
public='''<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>FINLIP · Public correspondence preview</title><style>body{max-width:780px;margin:auto;padding:24px;font:16px/1.6 system-ui,sans-serif;color:#24363c;background:#f7f9f8}article{background:#fff;border:1px solid #d0dcdc;border-radius:12px;padding:18px;margin:16px 0}a{color:#176c62}p{white-space:pre-wrap;overflow-wrap:anywhere}</style><h1>Public correspondence preview</h1><p>Only curated and explicitly permitted publications are visible here. Synthetic staging content only.</p><a href="/">← Test home</a><div id="publications" aria-live="polite">Loading…</div><script src="/assets/stage-public.js"></script></html>'''
mock="""// Test-only verification UI, never deploy in production.
let stagedCallback;window.turnstile={render(root,options){root.textContent='Synthetic verification: passed (private staging only).';stagedCallback=options.callback;queueMicrotask(()=>stagedCallback('synthetic-stage-token'));return 1;},reset(){queueMicrotask(()=>stagedCallback?.('synthetic-stage-token'));}};"""
publicjs="""(async()=>{const root=document.getElementById('publications');const add=(which,text)=>{const x=document.createElement(which);x.textContent=text;return x;};
try{const slug=new URLSearchParams(location.search).get('entry');const url='/api/public/correspondence'+(slug?'/'+encodeURIComponent(slug):'');const resp=await fetch(url,{cache:'no-store',credentials:'same-origin'});if(!resp.ok)throw Error('Publication unavailable.');const d=await resp.json();const list=slug?[d.publication]:d.publications;root.replaceChildren();if(!list.length)root.append(add('p','No approved public messages yet.'));
for(const p of list){const a=add('article','');a.append(add('h2',p.public_title),add('p',p.attribution),add('p',slug?p.public_body:p.excerpt));if(slug&&p.owner_response)a.append(add('h3','FINLIP response'),add('p',p.owner_response));if(!slug){const link=add('a','Open publication');link.href='/public?entry='+encodeURIComponent(p.slug);a.append(link);}root.append(a);}}
catch(e){root.textContent=e.message;}})();"""
code='// FINLIP PRIVATE SYNTHETIC STAGING ONLY. No actual reader data.\n'
code+=wrap('SUB','backend/submission-worker.mjs','','{worker,handle,readJson,credentials}')
code+=wrap('GUEST','backend/guest-worker.mjs','const readJson=SUB.readJson;','{worker}')
code+=wrap('ADMIN','backend/admin-worker.mjs','const readJson=SUB.readJson;','{worker,ownerAllowed}')
code+=wrap('ADMINENTRY','backend/admin-entry.mjs','const api=ADMIN.worker,ownerAllowed=ADMIN.ownerAllowed,page='+json.dumps(admin)+';','{worker}')
code+=wrap('PUBLIC','backend/public-worker.mjs','','{worker}')
for k,v in [('HOME',home),('READER',reader),('PUBPAGE',public),('MOCK',mock),('PUBJS',publicjs),('SUBJS',read('assets/finlip-correspondence.mjs').replace('credentials:"omit"','credentials:"same-origin"')),('GUESTJS',read('assets/finlip-guest.mjs').replace("credentials:'omit'","credentials:'same-origin'"))]:
    code+='const '+k+'='+json.dumps(v)+';\n'
code+=r'''
const baseHeaders={'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','X-Robots-Tag':'noindex,nofollow'};
function respond(body,status=200,type='text/plain; charset=utf-8',extra={}){return new Response(body,{status,headers:{...baseHeaders,'Content-Type':type,...extra}});}
function stagePage(body,origin){return respond(body.replaceAll('__STAGE_ORIGIN__',origin),200,'text/html; charset=utf-8',{'Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; connect-src 'self'; form-action 'none'; frame-ancestors 'none'; base-uri 'none'"});}
export default {async fetch(req,env,ctx){
 const u=new URL(req.url),origin=env.STAGING_ORIGIN;
 // Fail closed: explicit staging flag, exact hostname, separate staging binding, authenticated owner.
 if(env.STAGING_ENABLED!=='true'||typeof origin!=='string'||!/^https:\/\/[a-z0-9-]+\.[a-z0-9-]+\.workers\.dev$/.test(origin)||u.origin!==origin||!env.CORRESPONDENCE_STAGE_DB)return respond('Private staging is disabled or not configured.',503);
 if(!await ADMIN.ownerAllowed(env,ctx))return respond('Owner authentication required.',403);
 const db=env.CORRESPONDENCE_STAGE_DB;
 try{const marker=await db.prepare("SELECT value FROM finlip_staging_only WHERE key='purpose'").bind().first();if(marker?.value!=='synthetic-correspondence-v1')return respond('Wrong database. Staging marker is missing.',503);}catch{return respond('Staging database is not initialized.',503);}
 const common={DB:db,ALLOWED_ORIGIN:origin,ADMIN_ORIGIN:origin,OWNER_EMAIL:env.OWNER_EMAIL,OWNER_ACCESS_AUD:env.OWNER_ACCESS_AUD,ADMIN_ENABLED:'true',GUEST_ENABLED:'true',PUBLIC_CORRESPONDENCE_ENABLED:'true',SUBMISSIONS_ENABLED:'true',TURNSTILE_HOSTNAME:u.hostname,TURNSTILE_SECRET:'synthetic-stage-only',PUBLIC_PATHS:'/'};
 const p=u.pathname;
 if(req.method==='GET'){
  if(p==='/'&&!u.search)return stagePage(HOME,origin);
  if(p==='/reader-correspondence.html'&&!u.search)return stagePage(READER,origin);
  if(p==='/public')return stagePage(PUBPAGE,origin);
  const scripts={'/assets/stage-mock.js':MOCK,'/assets/stage-public.js':PUBJS,'/assets/finlip-correspondence.mjs':SUBJS,'/assets/finlip-guest.mjs':GUESTJS};
  if(Object.hasOwn(scripts,p)&&!u.search)return respond(scripts[p],200,'text/javascript; charset=utf-8');
  if(p==='/admin'&&!u.search)return ADMINENTRY.worker.fetch(new Request(origin+'/',req),common,ctx);
 }
 if(p.startsWith('/api/admin/'))return ADMIN.worker.fetch(req,common,ctx);
 if(p.startsWith('/api/guest/conversations/')){
  // Same-origin staging GET may omit Origin; all requests have already passed owner Access.
  if(req.method==='GET'&&!req.headers.has('Origin')){const headers=new Headers(req.headers);headers.set('Origin',origin);req=new Request(req,{headers});}
  return GUEST.worker.fetch(req,common,ctx);
 }
 if(p==='/api/submissions'){
  // Synthetic verifier intentionally scoped to this private staging Worker. Real Turnstile remains a launch gate.
  const response=(status,body,headers)=>new Response(body===null?null:JSON.stringify(body),{status,headers});
  const verify=async(url,args)=>{const data=JSON.parse(args.body);return {ok:true,json:async()=>({success:url==='https://challenges.cloudflare.com/turnstile/v0/siteverify'&&data.secret==='synthetic-stage-only'&&data.response==='synthetic-stage-token',hostname:u.hostname,action:'finlip-submit'})};};
  return SUB.handle(req,common,{read:SUB.readJson,fetch:verify,credentials:SUB.credentials,response});
 }
 if(p==='/api/public/correspondence'||p.startsWith('/api/public/correspondence/'))return PUBLIC.worker.fetch(req,common,ctx);
 return respond('Not found.',404);
}};
'''
(out/'FINLIP_Correspondence_Staging_Worker.txt').write_text(code)
(out/'staging-worker.mjs').write_text(code)
schema=read('backend/migrations/0001_correspondence.sql')+"""
-- This marker is intentionally required by the synthetic staging Worker.
CREATE TABLE finlip_staging_only (key TEXT PRIMARY KEY, value TEXT NOT NULL);
INSERT INTO finlip_staging_only(key,value) VALUES ('purpose','synthetic-correspondence-v1');
"""
(out/'FINLIP_Correspondence_Staging_Database.sql').write_text(schema)
