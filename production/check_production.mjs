import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import publicWorker from './public-worker.mjs';
import ownerWorker from './owner-worker.mjs';
const sql=new DatabaseSync(':memory:');sql.exec('PRAGMA foreign_keys=ON;');
sql.exec(readFileSync(new URL('FINLIP_Correspondence_Production_Database.sql',import.meta.url),'utf8'));
const db={prepare(q){const s=sql.prepare(q);return {bind(...args){return {run:async()=>({success:true,meta:{changes:Number(s.run(...args).changes)}}),first:async()=>s.get(...args)??null,all:async()=>({success:true,results:s.all(...args)}),stmt:s,args};}}},async batch(x){sql.exec('BEGIN');try{const r=x.map(v=>({success:true,meta:{changes:Number(v.stmt.run(...v.args).changes)}}));sql.exec('COMMIT');return r;}catch(e){sql.exec('ROLLBACK');throw e;}}};
const pubOrigin='https://finlip-correspondence.anupok.workers.dev',ownOrigin='https://finlip-correspondence-owner.anupok.workers.dev',secret='bc'.repeat(32);
const penv={PUBLIC_ORIGIN:pubOrigin,TURNSTILE_SITEKEY:'0xSitekeyTestFixture',TURNSTILE_SECRET:'0xSecretTestFixture',PUBLIC_ENABLED:'false',PUBLIC_PATHS:'/,/project100.html',CORRESPONDENCE_DB:db};
const oenv={OWNER_ORIGIN:ownOrigin,OWNER_LICHESS_ID:'finlip',OWNER_SESSION_SECRET:secret,CORRESPONDENCE_DB:db};
let ownerCookie='',upstreamAccount='finlip',expectedVerifierChallenge='',issuedCode='',revoked=0;
const used=new Set();
const originalFetch=globalThis.fetch;
globalThis.fetch=async(url,options)=>{
 if(url==='https://challenges.cloudflare.com/turnstile/v0/siteverify'){
  const data=JSON.parse(options.body);assert.equal(data.secret,penv.TURNSTILE_SECRET);
  const success=data.response.startsWith('test-valid-')&&!used.has(data.response);used.add(data.response);
  return Response.json({success,hostname:new URL(pubOrigin).hostname,action:'finlip-submit'});
 }
 if(url==='https://lichess.org/api/token'&&options.method==='POST'){
  const d=options.body;
  assert.equal(d.get('redirect_uri'),ownOrigin+'/owner-oauth-callback');
  assert.equal(d.get('client_id'),new URL(ownOrigin).hostname);
  const challenge=Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(d.get('code_verifier')))).toString('base64url');
  assert.equal(challenge,expectedVerifierChallenge);
  if(d.get('code')!==issuedCode||!issuedCode)return Response.json({error:'invalid_grant'},{status:400});
  issuedCode='';return Response.json({access_token:'upstream-test-only',token_type:'Bearer'});
 }
 if(url==='https://lichess.org/api/account'){assert.equal(options.headers.Authorization,'Bearer upstream-test-only');return Response.json({id:upstreamAccount});}
 if(url==='https://lichess.org/api/token'&&options.method==='DELETE'){revoked++;return new Response(null,{status:204});}
 throw Error('Unexpected outbound URL');
};
const make=(worker,origin,env)=>async(path,{method='GET',body,headers={},envOverride={},base=origin}={})=>worker.fetch(new Request(base+path,{method,headers:{...(method==='POST'?{Origin:origin,'Content-Type':'application/json'}:{}),...headers},...(body===undefined?{}:{body:JSON.stringify(body)})}),{...env,...envOverride});
const pub=make(publicWorker,pubOrigin,penv),own=make(ownerWorker,ownOrigin,oenv);
const authOwn=async(path,opts={})=>own(path,{...opts,headers:{Cookie:ownerCookie,...opts.headers}});
assert.equal((await pub('/')).status,503);
assert.equal((await pub('/api/submissions',{method:'POST',body:{}})).status,503);
assert.equal((await pub('/reader-correspondence.html')).status,200);
assert.equal((await own('/api/admin/inbox')).status,403);
assert.match(await (await own('/admin')).text(),/Sign in with Lichess/);
assert.equal((await own('/admin',{base:pubOrigin})).status,503);
async function begin(){
 const r=await own('/owner-login');assert.equal(r.status,303);
 const q=new URL(r.headers.get('Location')).searchParams;assert.equal(q.has('scope'),false);
 expectedVerifierChallenge=q.get('code_challenge');issuedCode='mock-code-'+Math.random();
 const flow=r.headers.getSetCookie().find(c=>c.startsWith('__Host-finlip-owner-flow=')).split(';')[0];
 return {flow,state:q.get('state'),code:issuedCode};
}
async function callback(f){return own('/owner-oauth-callback?'+new URLSearchParams({state:f.state,code:f.code}),{headers:{Cookie:f.flow}});}
let flow=await begin();upstreamAccount='finbot';assert.equal((await callback(flow)).status,403);
upstreamAccount='finlip';flow=await begin();const r=await callback(flow);assert.equal(r.status,200);
ownerCookie=r.headers.getSetCookie().find(x=>x.startsWith('__Host-finlip-owner=')).split(';')[0];
assert.equal(revoked,2);
assert.equal((await authOwn('/api/admin/inbox')).status,200);
assert.equal((await authOwn('/api/submissions',{method:'POST',body:{}})).status,404);
assert.equal((await authOwn('/assets/finlip-correspondence.mjs')).status,404);
assert.equal((await authOwn('/api/admin/inbox',{headers:{Cookie:ownerCookie.slice(0,-1)+'z'}})).status,403);
assert.match(await (await authOwn('/admin')).text(),/Owner home/);
let home=await pub('/',{envOverride:{PUBLIC_ENABLED:'true'}});
assert.equal(home.status,200);const ht=await home.text();assert.ok(ht.includes(penv.TURNSTILE_SITEKEY)&&!ht.includes(penv.TURNSTILE_SECRET));
assert.match(ht,/data-finlip-correspondence-path="\/"/);
assert.match(await (await pub('/?source=%2Fproject100.html',{envOverride:{PUBLIC_ENABLED:'true'}})).text(),/data-finlip-correspondence-path="\/project100.html"/);
assert.equal((await pub('/?source=%2Fevil.html',{envOverride:{PUBLIC_ENABLED:'true'}})).status,404);
assert.equal((await pub('/admin',{envOverride:{PUBLIC_ENABLED:'true'}})).status,404);
assert.equal((await pub('/api/admin/inbox',{envOverride:{PUBLIC_ENABLED:'true'},headers:{Cookie:ownerCookie}})).status,404);
const submit=(body,token,source='/')=>pub('/api/submissions',{method:'POST',envOverride:{PUBLIC_ENABLED:'true'},body:{body,permission:'anonymous',sourcePath:source,turnstileToken:token}});
assert.equal((await submit('No','invalid')).status,403);
let rr=await submit('Synthetic general message','test-valid-1');assert.equal(rr.status,201);let receipt=await rr.json();
assert.equal((await submit('Synthetic repeat','test-valid-1')).status,403);
let rr2=await submit('Synthetic article comment','test-valid-2','/project100.html');assert.equal(rr2.status,201);let receipt2=await rr2.json();
let inbox=await (await authOwn('/api/admin/inbox')).json();assert.equal(inbox.conversations.length,2);
const cid=receipt2.conversationId,detail=await (await authOwn('/api/admin/conversations/'+cid)).json(),mid=detail.messages[0].id;
assert.equal(detail.conversation.source_path,'/project100.html');
assert.equal((await authOwn('/api/admin/messages/'+mid+'/publish',{method:'POST',body:{mode:'anonymous',slug:'test-publication',title:'Test',body:'Curated comment',ownerResponse:null,expectedBody:'Synthetic article comment',expectedName:null,expectedTitle:null,reviewed:true}})).status,200);
let items=await (await pub('/api/public/correspondence?source=%2Fproject100.html',{envOverride:{PUBLIC_ENABLED:'true'}})).json();assert.equal(items.publications.length,1);
items=await (await pub('/api/public/correspondence?source=%2F',{envOverride:{PUBLIC_ENABLED:'true'}})).json();assert.equal(items.publications.length,0);
const guestAuth={Authorization:'Bearer '+receipt2.guestAccessToken};
assert.equal((await pub('/api/guest/conversations/'+cid,{headers:guestAuth})).status,200); // works even while paused
assert.equal((await pub('/api/guest/conversations/'+cid+'/messages/'+mid+'/withdraw',{method:'POST',headers:guestAuth,body:{confirm:true}})).status,200);
assert.equal((await pub('/api/public/correspondence/test-publication',{envOverride:{PUBLIC_ENABLED:'true'}})).status,404);
assert.equal((await authOwn('/api/admin/conversations/'+cid+'/delete',{method:'POST',body:{confirm:true}})).status,200);
assert.equal((await pub('/api/guest/conversations/'+cid,{headers:guestAuth})).status,404);
assert.equal(sql.prepare('SELECT count(*) AS n FROM readers').get().n,1);
// Atomic daily caps. These direct SQL fixture writes model successfully verified submissions.
for(let n=2;n<100;n++){sql.prepare('INSERT INTO readers(id) VALUES(?)').run('r'+n);sql.prepare("INSERT INTO conversations(id,reader_id,source_path) VALUES(?,?,'/')").run('c'+n,'r'+n);}
sql.exec("INSERT INTO readers(id) VALUES('too-many')");
assert.throws(()=>sql.exec("INSERT INTO conversations(id,reader_id,source_path) VALUES('extra','too-many','/')"),/daily correspondence limit reached/);
const c=receipt.conversationId;for(let i=0;i<19;i++)sql.prepare("INSERT INTO messages(id,conversation_id,sender,body) VALUES(?,?,'reader','x')").run('rep'+i,c);
assert.throws(()=>sql.prepare("INSERT INTO messages(id,conversation_id,sender,body) VALUES('excess',?,'reader','x')").run(c),/limit reached/);
sql.exec("DELETE FROM finlip_production_only");
assert.equal((await authOwn('/api/admin/inbox')).status,503);
assert.equal((await pub('/',{envOverride:{PUBLIC_ENABLED:'true'}})).status,503);
globalThis.fetch=originalFetch;sql.close();
console.log('PASS: separate origins, closed launch flag, Lichess allowlist, Turnstile, receipt, source-specific publication, withdrawal while paused, deletion, atomic quotas and production marker.');
