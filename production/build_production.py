"""Generate two independently deployable Workers with no synthetic staging routes."""
from pathlib import Path
import re,json
out=Path(__file__).resolve().parent
root=out.parent
def read(p):return (root/p).read_text()
def replace(s,old,new):
    assert s.count(old)==1,old
    return s.replace(old,new,1)
def wrap(name,s,imports,returns):
    s=re.sub(r'^import .*?;\s*$','',s,flags=re.M)
    s=re.sub(r'^export \{[^\n]*\};\s*$','',s,flags=re.M)
    s=s.replace('export default','const worker =',1)
    assert 'export default' not in s
    return 'const '+name+' = (()=>{\n'+imports+'\n'+s+'\nreturn '+returns+';\n})();\n'
def lit(k,v):return 'const '+k+'='+json.dumps(v)+';\n'

sub=read('backend/submission-worker.mjs')
sub=replace(sub,'}catch{return reply(503,{error:"Submission could not be confirmed. Please retain your text and try again later."});}', '}catch(e){if(String(e?.message).includes("daily correspondence limit reached"))return reply(429,{error:"Daily correspondence limit reached. Please try another day."});return reply(503,{error:"Submission could not be confirmed. Please retain your text and try again later."});}')
guest=read('backend/guest-worker.mjs')
# Consent edits limited for authenticated readers only; withdrawal is always available.
guest=replace(guest,"      }else if(mutation==='consent'){","""      }else if(mutation==='consent'){
        const quota=await db.prepare("INSERT INTO correspondence_daily_quota(day,bucket,n) VALUES(date('now'),?,1) ON CONFLICT(day,bucket) DO UPDATE SET n=n+1 WHERE n<60").bind('consent:'+cid).run();
        if(quota.success!==true||quota.meta?.changes!==1)return reply(429,{error:'Daily permission-update limit reached. You may still withdraw publication permission.'});""")
guest=replace(guest,"let result;try{result=await stmt.run();}catch{return reply(409,{error:'Change not applied; refresh and check the conversation.'});}","let result;try{result=await stmt.run();}catch(e){if(String(e?.message).includes('daily correspondence limit reached'))return reply(429,{error:'Daily reply limit reached. Please try another day.'});return reply(409,{error:'Change not applied; refresh and check the conversation.'});}")
public=read('backend/public-worker.mjs')
# Optional exact post filter with pagination, never joins private tables.
public=replace(public,"(list&&u.search&&!/^\\?offset=(0|[1-9][0-9]{0,5})$/.test(u.search))","(list&&([...u.searchParams.keys()].some(k=>!['offset','source'].includes(k))||u.searchParams.getAll('offset').length>1||u.searchParams.getAll('source').length>1||(u.searchParams.has('offset')&&!/^(0|[1-9][0-9]{0,5})$/.test(u.searchParams.get('offset')))||(u.searchParams.has('source')&&!String(env.PUBLIC_PATHS||'').split(',').includes(u.searchParams.get('source')))))")
public=replace(public,"const rows=await env.DB.prepare('SELECT slug,public_title,substr(public_body,1,280) AS excerpt,published_at,attribution,kind,source_path FROM public_correspondence ORDER BY published_at DESC,slug LIMIT 51 OFFSET ?').bind(offset).all();","""const source=u.searchParams.get('source');
    const q='SELECT slug,public_title,substr(public_body,1,280) AS excerpt,published_at,attribution,kind,source_path FROM public_correspondence'+(source?' WHERE source_path=?':'')+' ORDER BY published_at DESC,slug LIMIT 51 OFFSET ?';
    const rows=await env.DB.prepare(q).bind(...(source?[source,offset]:[offset])).all();""")
reader=read('reader-correspondence.html').replace('href="index.html"','href="/"').replace('data-finlip-guest-endpoint=""','data-finlip-guest-endpoint="__PUBLIC_ORIGIN__"').replace("connect-src https://*.workers.dev","connect-src 'self'")
subjs=read('assets/finlip-correspondence.mjs')
old="if(typeof document!=='undefined'){const start=()=>document.querySelectorAll('[data-finlip-correspondence-path]').forEach(root=>mount(root,window));if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start,{once:true});else start();}"
new="if(typeof document!=='undefined'){const mountAll=()=>document.querySelectorAll('[data-finlip-correspondence-path]').forEach(root=>mount(root,window));const start=()=>{if(typeof window.turnstile?.ready==='function')window.turnstile.ready(mountAll);else mountAll();};if(document.readyState==='complete')start();else window.addEventListener('load',start,{once:true});}"
subjs=replace(subjs,old,new).replace('sitekey,action:"finlip-submit"','sitekey,size:"flexible",action:"finlip-submit"')
# Give readers a helpful rate-limit response without accepting unexpected errors.
subjs=replace(subjs,'if(response.status!==201)throw Error("Receipt not confirmed.");','if(response.status===429)throw Error("Daily correspondence limit reached. Please try another day.");if(response.status!==201)throw Error("Receipt not confirmed.");')
subjs=replace(subjs,'}catch{status.textContent="Receipt not confirmed. Your message is still in the form. A retry after a connection failure may create a duplicate.";}','}catch(e){status.textContent=(e.message==="Daily correspondence limit reached. Please try another day."||e.message==="Your sign-in changed or expired. Copy your draft before signing in again.")?e.message:"Receipt not confirmed. Your message is still in the form. A retry after a connection failure may create a duplicate.";}')
code='// FINLIP PUBLIC CORRESPONDENCE · PRODUCTION. No owner endpoints.\n'
code+=wrap('SUB',sub,'','{worker,handle,readJson,credentials}')
code+=wrap('GUEST',guest,'const readJson=SUB.readJson;','{worker}')
code+=wrap('PUBLIC',public,'','{worker}')
for k,v in [('READER',reader),('SUBJS',subjs),('GUESTJS',read('assets/finlip-guest.mjs')),('PUBLICJS',read('production/public-list.js')),('ACCOUNTJS',read('production/reader-account.js'))]:code+=lit(k,v)
code+=read('production/reader-lichess.mjs')+'\n'+read('production/public-runtime.mjs')
assert 'STAGE_' not in code and 'passwordStageGate' not in code and 'OWNER_SESSION_SECRET' not in code and 'ownerOAuthStart' not in code
(out/'public-worker.mjs').write_text(code);(out/'FINLIP_Correspondence_Public_Worker.txt').write_text(code)

# Only the owner bundle includes credential verification; no public scripts.
admin=read('backend/admin-worker.mjs')
admin=re.sub(r'async function ownerAllowed\(env,ctx\)\{.*?\n\}',"async function ownerAllowed(env,ctx){return ctx?.[OWNER_VERIFIED]===true;}",admin,count=1,flags=re.S)
assert 'ctx?.access' not in admin and 'OWNER_VERIFIED' in admin
# Include only the request parser from submission code, not the submission API.
parser=re.search(r'async function readJson\(req\)\{.*?\n\}',sub,re.S).group()
adminpage=read('backend/admin/index.html').replace('<body>','<body><div style="padding:8px"><a href="/">Owner home / sign out</a></div>',1)
code='// FINLIP OWNER CORRESPONDENCE · PRODUCTION. Owner-only Lichess PKCE.\nconst OWNER_VERIFIED=Symbol("verified owner");\n'+parser+'\n'
code+=wrap('ADMIN',admin,'','{worker,ownerAllowed}')
code+=wrap('ADMINENTRY',read('backend/admin-entry.mjs'),'const api=ADMIN.worker,ownerAllowed=ADMIN.ownerAllowed,page='+json.dumps(adminpage)+';','{worker}')
auth=read('staging/owner-lichess.mjs').replace('Test home','Owner home')
code+=auth+'\n'+read('production/owner-runtime.mjs')
assert 'turnstile/v0/api.js' not in code and 'passwordStageGate' not in code and 'STAGE_TURNSTILE' not in code
(out/'owner-worker.mjs').write_text(code);(out/'FINLIP_Correspondence_Owner_Worker.txt').write_text(code)
