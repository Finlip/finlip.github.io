"""Private password-gated staging with real Cloudflare Turnstile.
Keep the synthetic build and staging database isolation intact.
"""
from pathlib import Path
import json,re,runpy
out=Path(__file__).resolve().parent
runpy.run_path(str(out/'build_password_stage.py'))
s=(out/'password-staging-worker.mjs').read_text()

def replace(old,new):
    global s
    assert s.count(old)==1,old
    s=s.replace(old,new,1)
def update_literal(name,update):
    match=re.search(r'^const '+name+r'=(.*);$',s,re.M)
    assert match,name
    replace(match[0],'const '+name+'='+json.dumps(update(json.loads(match[1])))+';')
def home(html):
    assert 'data-sitekey="synthetic-stage"' in html and '/assets/stage-mock.js' in html
    return (html.replace('Anti-spam verification is simulated here; it is not a production Turnstile test.',
        'Spam verification uses the real Cloudflare Turnstile service. The messages and database remain synthetic staging only.')
        .replace('data-sitekey="synthetic-stage"','data-sitekey="__STAGE_SITEKEY__"')
        .replace('<script src="/assets/stage-mock.js"></script>',
            '<script src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit" defer></script>'))
def submission(js):
    # Defer setup until the actual Turnstile script has loaded; retain the
    # normal fail-closed form when the external service is unavailable.
    old="if(typeof document!=='undefined'){const start=()=>document.querySelectorAll('[data-finlip-correspondence-path]').forEach(root=>mount(root,window));if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start,{once:true});else start();}"
    new="if(typeof document!=='undefined'){const mountAll=()=>document.querySelectorAll('[data-finlip-correspondence-path]').forEach(root=>mount(root,window));const start=()=>{if(typeof window.turnstile?.ready==='function')window.turnstile.ready(mountAll);else mountAll();};if(document.readyState==='complete')start();else window.addEventListener('load',start,{once:true});}"
    assert js.count(old)==1
    return js.replace(old,new).replace('sitekey,action:"finlip-submit"','sitekey,size:"flexible",action:"finlip-submit"')
update_literal('HOME',home)
update_literal('SUBJS',submission)
# Remove mock code and route entirely from this artifact.
m=re.search(r'^const MOCK=.*;\n',s,re.M)
assert m
replace(m[0],'')
replace("'/assets/stage-mock.js':MOCK,",'')
replace('// FINLIP PRIVATE SYNTHETIC PASSWORD STAGING ONLY. No actual reader data. Never deploy as production.',
    '// FINLIP PRIVATE PASSWORD STAGING ONLY · REAL TURNSTILE. Synthetic messages only. Never deploy as production.')
replace(" const common={DB:db,", """ // Real widget keys come only from Worker variables. Do not expose the secret.
 const validWidgetKey=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{16,128}$/.test(v)&&!/^[123]x/.test(v);
 const turnstileConfigured=validWidgetKey(env.STAGE_TURNSTILE_SITEKEY)&&validWidgetKey(env.STAGE_TURNSTILE_SECRET);
 const common={DB:db,""")
replace("TURNSTILE_SECRET:'synthetic-stage-only'","TURNSTILE_SECRET:turnstileConfigured?env.STAGE_TURNSTILE_SECRET:''")
replace("  if(p==='/'&&!u.search)return respond(HOME.replaceAll('__STAGE_ORIGIN__',origin)", """  if(p==='/'&&!u.search&&!turnstileConfigured)return respond('Stage Turnstile keys are missing or invalid.',503);
  if(p==='/'&&!u.search)return respond(HOME.replaceAll('__STAGE_ORIGIN__',origin).replaceAll('__STAGE_SITEKEY__',env.STAGE_TURNSTILE_SITEKEY)""")
# Restrict the external script and frame permissions to the homepage.
old="default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; connect-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'"
new="default-src 'none'; script-src 'self' https://challenges.cloudflare.com; frame-src https://challenges.cloudflare.com; style-src 'unsafe-inline'; connect-src 'self' https://challenges.cloudflare.com; form-action 'self'; frame-ancestors 'none'; base-uri 'none'"
replace(old,new)
start=s.index(" if(p==='/api/submissions'){\n")
end=s.index("\n if(p==='/api/public/correspondence'",start)
replace(s[start:end],""" if(p==='/api/submissions'){
  // Use the actual server-side verifier; reject bad/expired tokens before writing.
  return SUB.worker.fetch(req,common);
 }""")
assert 'synthetic-stage-token' not in s and '/assets/stage-mock.js' not in s
assert 'passwordStageGate' in s and 'finlip_staging_only' in s
(out/'turnstile-staging-worker.mjs').write_text(s)
(out/'FINLIP_Correspondence_Staging_Worker_v4.txt').write_text(s)
