"""Generate a separate password-protected *synthetic-only* variant. Original Access build remains intact."""
from pathlib import Path
import runpy
out=Path(__file__).resolve().parent
runpy.run_path(str(out/'build_stage.py'))
s=(out/'staging-worker.mjs').read_text()
def replace(old,new):
 global s
 assert s.count(old)==1,old
 s=s.replace(old,new,1)
replace('// FINLIP PRIVATE SYNTHETIC STAGING ONLY. No actual reader data.','// FINLIP PRIVATE SYNTHETIC PASSWORD STAGING ONLY. No actual reader data. Never deploy as production.')
replace('export default {async fetch(req,env,ctx){',(out/'password-gate.mjs').read_text()+'\nexport default {async fetch(req,env,ctx){')
replace(' if(!await ADMIN.ownerAllowed(env,ctx))return respond(\'Owner authentication required.\',403);',""" if(!validSecret(env.STAGING_SECRET))return respond('Private staging is disabled or not configured.',503);
 const gated=await passwordStageGate(req,env.STAGING_SECRET,origin);if(gated)return gated;
 // Local identity adapter ONLY for this synthetic wrapper after successful password authentication.
 // Do not use the real request's headers or ctx for owner identity.
 const stageCtx={access:{aud:STAGE_AUD,getIdentity:async()=>({email:STAGE_EMAIL})}};""")
replace('OWNER_EMAIL:env.OWNER_EMAIL,OWNER_ACCESS_AUD:env.OWNER_ACCESS_AUD,ADMIN_ENABLED:', 'OWNER_EMAIL:STAGE_EMAIL,OWNER_ACCESS_AUD:STAGE_AUD,ADMIN_ENABLED:')
replace("if(p==='/admin'&&!u.search)return ADMINENTRY.worker.fetch(new Request(origin+'/',req),common,ctx);","if(p==='/admin'&&!u.search)return ADMINENTRY.worker.fetch(new Request(origin+'/',req),common,stageCtx);")
replace("if(p.startsWith('/api/admin/'))return ADMIN.worker.fetch(req,common,ctx);","if(p.startsWith('/api/admin/'))return ADMIN.worker.fetch(req,common,stageCtx);")
replace('all requests have already passed owner Access','all requests have already passed the synthetic password gate')
# Only home needs a same-origin sign-out form. All other HTML retains existing CSP.
replace('if(p===\'/\'&&!u.search)return stagePage(HOME,origin);',"""if(p==='/'&&!u.search)return respond(HOME.replaceAll('__STAGE_ORIGIN__',origin).replace('<hr>','<form action="/stage-logout" method="post"><button type="submit">Sign out</button></form><script src="/stage-auth.js"></script><hr>'),200,'text/html; charset=utf-8',{'Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; connect-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'"});""")
replace(" if(env.STAGING_ENABLED!=='true'||typeof origin!=='string'||!/^https:\\/\\/[a-z0-9-]+\\.[a-z0-9-]+\\.workers\\.dev$/.test(origin)||u.origin!==origin||!env.CORRESPONDENCE_STAGE_DB)return respond('Private staging is disabled or not configured.',503);",r"""
 if(env.STAGING_ENABLED!=='true')return respond('Stage check 1: enabled flag',503);
 if(typeof origin!=='string'||!/^https:\/\/[a-z0-9-]+\.[a-z0-9-]+\.workers\.dev$/.test(origin))return respond('Stage check 2: origin format',503);
 if(u.origin!==origin)return respond('Stage check 3: origin mismatch',503);
 if(!env.CORRESPONDENCE_STAGE_DB)return respond('Stage check 4: database binding',503);""")
replace("if(!validSecret(env.STAGING_SECRET))return respond('Private staging is disabled or not configured.',503);","if(!validSecret(env.STAGING_SECRET))return respond('Stage check 5: secret format',503);")

(out/'password-staging-worker.mjs').write_text(s)
(out/'FINLIP_Correspondence_Password_Staging_Worker.txt').write_text(s)
