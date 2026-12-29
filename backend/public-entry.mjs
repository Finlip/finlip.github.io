// Public Worker entry: only the three explicitly scoped services; no admin import.
import submissions from './submission-worker.mjs';
import guests from './guest-worker.mjs';
import publicCorrespondence from './public-worker.mjs';
export default {fetch(req,env,ctx){
  const p=new URL(req.url).pathname;
  if(p==='/api/submissions')return submissions.fetch(req,env,ctx);
  if(p.startsWith('/api/guest/conversations/'))return guests.fetch(req,env,ctx);
  if(p==='/api/public/correspondence'||p.startsWith('/api/public/correspondence/'))return publicCorrespondence.fetch(req,env,ctx);
  return new Response(JSON.stringify({error:'Not found.'}),{status:404,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
}};
