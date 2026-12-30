"""Keep private staging gated; require a verified Lichess identity for owner APIs."""
from pathlib import Path
import runpy
out=Path(__file__).resolve().parent
runpy.run_path(str(out/'build_turnstile_stage.py'))
s=(out/'turnstile-staging-worker.mjs').read_text()
def replace(old,new):
    global s
    assert s.count(old)==1,old
    s=s.replace(old,new,1)
replace('// FINLIP PRIVATE PASSWORD STAGING ONLY · REAL TURNSTILE. Synthetic messages only. Never deploy as production.',
        '// FINLIP PRIVATE PASSWORD STAGING ONLY · REAL TURNSTILE + LICHESS OWNER LOGIN. Synthetic messages only. Never deploy as production.')
replace('export default {async fetch(req,env,ctx){',(out/'owner-lichess.mjs').read_text()+'\nexport default {async fetch(req,env,ctx){')
replace(' const gated=await passwordStageGate(req,env.STAGING_SECRET,origin);if(gated)return gated;',
""" const ownerCfg=ownerOAuthConfig(env,origin);
 // Callback is cross-site and relies on a short-lived, signed Lax flow cookie
 // created only behind the password gate. It cannot read staging messages.
 if(u.pathname==='/owner-oauth-callback')return ownerOAuthCallback(req,ownerCfg);
 const gated=await passwordStageGate(req,env.STAGING_SECRET,origin);
 if(gated)return u.pathname==='/stage-logout'&&gated.status===303?ownerClearCookies(gated):gated;""")
replace(' // Local identity adapter ONLY for this synthetic wrapper after successful password authentication.',
        ' // Synthetic adapter for legacy admin handlers, accessible only after BOTH password and Lichess authentication.')
replace(" if(req.method==='GET'){\n  if(p==='/'", """ if(p==='/owner-login')return ownerOAuthStart(req,ownerCfg);
 if(p==='/admin'||p.startsWith('/api/admin/')){
  if(!await ownerSessionValid(req,ownerCfg))return p==='/admin'&&req.method==='GET'&&!u.search?ownerLoginPage(ownerCfg):respond('Lichess owner authentication required.',403);
 }
 if(req.method==='GET'){
  if(p==='/'""")
(out/'lichess-staging-worker.mjs').write_text(s)
(out/'FINLIP_Correspondence_Staging_Worker_v5.txt').write_text(s)
