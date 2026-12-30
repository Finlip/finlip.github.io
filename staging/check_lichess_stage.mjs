import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import worker from './lichess-staging-worker.mjs';
const sql=new DatabaseSync(':memory:');sql.exec('PRAGMA foreign_keys=ON;');
sql.exec(readFileSync(new URL('FINLIP_Correspondence_Staging_Database.sql',import.meta.url),'utf8'));
const db={prepare(q){const s=sql.prepare(q);return {bind(...args){return {run:async()=>({success:true,meta:{changes:Number(s.run(...args).changes)}}),first:async()=>s.get(...args)??null,all:async()=>({success:true,results:s.all(...args)}),stmt:s,args};}}},async batch(x){sql.exec('BEGIN');try{const r=x.map(v=>({success:true,meta:{changes:Number(v.stmt.run(...v.args).changes)}}));sql.exec('COMMIT');return r;}catch(e){sql.exec('ROLLBACK');throw e;}}};
const origin='https://correspondence.example.workers.dev';
const secret='ba'.repeat(32); // test fixture only, never deploy
const siteKey='0xTestFixtureSiteKeyNotReal',widgetSecret='0xTestFixtureSecretNotReal';
const validTokens=new Set(['valid-real-token']),originalFetch=globalThis.fetch;
const verifyCalls=[];
let lichessAccount='finlip',issuedCode='',expectedVerifierChallenge='',revocations=0,tokenExchanges=0;
const ownerSecret='cd'.repeat(32);

globalThis.fetch=async(url,options)=>{
 if(url==='https://lichess.org/api/token'&&options.method==='POST'){
   tokenExchanges++;const data=options.body;
   assert.equal(data.get('grant_type'),'authorization_code');
   assert.equal(data.get('redirect_uri'),origin+'/owner-oauth-callback');
   assert.equal(data.get('client_id'),new URL(origin).hostname);
   const actual=Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(data.get('code_verifier')))).toString('base64url');
   assert.equal(actual,expectedVerifierChallenge);
   if(data.get('code')!==issuedCode||!issuedCode)return Response.json({error:'invalid_grant'},{status:400});
   issuedCode='';return Response.json({access_token:'test-only-upstream-token',token_type:'Bearer'});
 }
 if(url==='https://lichess.org/api/account'){
   assert.equal(options.headers.Authorization,'Bearer test-only-upstream-token');
   return Response.json({id:lichessAccount,username:lichessAccount,perfs:{}});
 }
 if(url==='https://lichess.org/api/token'&&options.method==='DELETE'){
   assert.equal(options.headers.Authorization,'Bearer test-only-upstream-token');revocations++;
   return new Response(null,{status:204});
 }
 assert.equal(url,'https://challenges.cloudflare.com/turnstile/v0/siteverify');
 const data=JSON.parse(options.body);assert.equal(data.secret,widgetSecret);
 verifyCalls.push(data.response);
 if(data.response==='network-error')throw Error('simulated outage');
 const hostname=data.response==='wrong-host'?'evil.invalid':new URL(origin).hostname;
 const action=data.response==='wrong-action'?'unexpected':'finlip-submit';
 const success=validTokens.delete(data.response)||['wrong-host','wrong-action'].includes(data.response);
 return Response.json({success,hostname,action});
};
const env={OWNER_LICHESS_ID:'finlip',OWNER_SESSION_SECRET:ownerSecret,STAGE_TURNSTILE_SITEKEY:siteKey,STAGE_TURNSTILE_SECRET:widgetSecret,STAGING_ENABLED:'true',STAGING_ORIGIN:origin,STAGING_SECRET:secret,CORRESPONDENCE_STAGE_DB:db};
let session='';
const make=async(path,{method='GET',body,headers={},envOverride={},context={},authenticated=true,base=origin}={})=>await worker.fetch(new Request(base+path,{method,headers:{...(authenticated&&session?{Cookie:session}:{}),...(method==='POST'?{origin,'content-type':'application/json'}:{}),...headers},...(body!==undefined?{body:typeof body==='string'?body:JSON.stringify(body)}:{})}),{...env,...envOverride},context);
const call=make;
const signIn=(password,opts={})=>call('/stage-login',{method:'POST',headers:{'content-type':'application/x-www-form-urlencoded',...opts.headers},body:new URLSearchParams({password}).toString(),authenticated:false,...opts});
assert.equal((await call('/api/admin/inbox')).status,403);
assert.equal((await call('/api/public/correspondence')).status,403);
assert.equal((await call('/assets/finlip-guest.mjs')).status,403);
assert.equal((await call('/api/submissions',{method:'POST',body:{body:'No'}})).status,403);
assert.equal((await call('/api/admin/inbox',{context:{access:{aud:'synthetic-password-stage-v1',getIdentity:async()=>({email:'owner@staging.invalid'})}}})).status,403);
assert.equal((await call('/',{envOverride:{STAGING_ENABLED:'false'}})).status,503);
assert.equal((await call('/',{envOverride:{STAGING_SECRET:'weak'}})).status,503);
assert.equal((await call('/',{base:'https://preview-correspondence.example.workers.dev'})).status,503);
let loginPage=await call('/');
assert.match(await loginPage.text(),/src="\/stage-auth.js"/);
assert.match(loginPage.headers.get('Content-Security-Policy'),/script-src 'self'/);
let authScript=await call('/stage-auth.js',{authenticated:false});
assert.equal(authScript.status,200);
const client=await authScript.text();
assert.match(client,/mode:'cors'/);
assert.match(client,/credentials:'same-origin'/);
assert.equal((await signIn(secret,{headers:{origin:'null','content-type':'application/x-www-form-urlencoded'}})).status,403);
assert.equal((await signIn('11'.repeat(32))).status,403);
assert.equal((await signIn(secret,{headers:{origin:'https://evil.invalid','content-type':'application/x-www-form-urlencoded'}})).status,403);
let login=await signIn(secret);
assert.equal(login.status,303);
assert.equal(login.headers.get('Location'),'/');
const set=login.headers.get('Set-Cookie');
assert.match(set,/__Host-finlip-stage=[0-9.abcdef]+; Path=\/; Max-Age=14400; Secure; HttpOnly; SameSite=Strict/);
assert.match(login.headers.get('Cache-Control'),/no-store/);
session=set.split(';')[0];
assert.equal((await call('/api/admin/inbox',{headers:{Cookie:session.slice(0,-1)+(session.endsWith('0')?'1':'0')}})).status,403);
assert.equal((await call('/api/admin/inbox',{envOverride:{STAGING_SECRET:'cc'.repeat(32)}})).status,403);
assert.equal((await call('/api/admin/inbox',{headers:{Cookie:session+'; '+session}})).status,403);
assert.equal((await call('/api/admin/inbox',{authenticated:false})).status,403);
const originalNow=Date.now;
try{Date.now=()=>originalNow()+5*60*60*1000;assert.equal((await call('/api/admin/inbox')).status,403);}finally{Date.now=originalNow;}
assert.equal((await call('/api/submissions',{method:'POST',body:{body:'No'},headers:{origin:'https://evil.invalid'}})).status,403);
assert.equal((await call('/stage-logout')).status,403);
let logout=await call('/stage-logout',{method:'POST'});
assert.equal(logout.status,303);assert.match(logout.headers.get('Set-Cookie'),/Max-Age=0/);
const home=await call('/'),html=await home.text();
assert.match(html,/src="\/stage-auth.js"/);
assert.ok(html.includes(siteKey)&&!html.includes(widgetSecret)&&!html.includes('stage-mock.js'));
assert.match(html,/https:\/\/challenges.cloudflare.com\/turnstile\/v0\/api.js\?render=explicit/);
assert.match(home.headers.get('Content-Security-Policy'),/frame-src https:\/\/challenges.cloudflare.com/);
assert.equal((await call('/assets/stage-mock.js')).status,404);
assert.equal((await call('/',{envOverride:{STAGE_TURNSTILE_SECRET:''}})).status,503);
assert.equal((await call('/',{envOverride:{STAGE_TURNSTILE_SITEKEY:'1x00000000000000000000AA'}})).status,503);
const sendToken=(token,envOverride={})=>call('/api/submissions',{method:'POST',body:{body:'Rejected test',permission:'private',sourcePath:'/',turnstileToken:token},envOverride});
for(const t of ['synthetic-stage-token','wrong-host','wrong-action','invalid'])assert.equal((await sendToken(t)).status,403);
assert.equal((await sendToken('network-error')).status,503);
const countBefore=verifyCalls.length;
assert.equal((await sendToken('valid-real-token',{STAGE_TURNSTILE_SECRET:''})).status,503);
assert.equal(verifyCalls.length,countBefore);
assert.equal(sql.prepare('SELECT COUNT(*) AS n FROM messages').get().n,0);
assert.match(await (await call('/admin')).text(),/Sign in with Lichess/);
assert.equal((await call('/api/admin/inbox')).status,403);
assert.equal((await call('/owner-login',{authenticated:false})).status,403);
assert.equal((await call('/owner-oauth-callback?code=x&state=y',{authenticated:false})).status,403);
assert.equal((await call('/owner-login',{envOverride:{OWNER_SESSION_SECRET:secret}})).status,503);
const stageSession=session;
async function initiate(){
 const start=await call('/owner-login');assert.equal(start.status,303);
 const authURL=new URL(start.headers.get('Location'));
 assert.equal(authURL.origin,'https://lichess.org');assert.equal(authURL.pathname,'/oauth');
 const q=authURL.searchParams;
 assert.equal(q.get('response_type'),'code');assert.equal(q.get('code_challenge_method'),'S256');
 assert.equal(q.get('username'),'finlip');assert.equal(q.get('redirect_uri'),origin+'/owner-oauth-callback');
 assert.equal(q.has('scope'),false);assert.equal(q.has('code_verifier'),false);
 assert.match(start.headers.get('Set-Cookie'),/HttpOnly; SameSite=Lax/);
 const flow=start.headers.getSetCookie().find(c=>c.startsWith('__Host-finlip-owner-flow=')).split(';')[0];
 expectedVerifierChallenge=q.get('code_challenge');issuedCode='test-code-'+Math.random();
 return {flow,state:q.get('state'),code:issuedCode};
}
async function callback(f,state=f.state,flow=f.flow){
 return call('/owner-oauth-callback?'+new URLSearchParams({code:f.code,state}),{authenticated:false,headers:{Cookie:flow}});
}
let f=await initiate();let attempts=tokenExchanges;
assert.equal((await callback(f,'wrong')).status,403);
assert.equal((await callback(f,f.state,f.flow.slice(0,-1)+(f.flow.endsWith('0')?'1':'0'))).status,403);
assert.equal(tokenExchanges,attempts);
try{Date.now=()=>originalNow()+11*60*1000;assert.equal((await callback(f)).status,403);}finally{Date.now=originalNow;}
assert.equal(tokenExchanges,attempts);
let wrong=await initiate();lichessAccount='finbot';
assert.equal((await callback(wrong)).status,403);assert.equal(revocations,1);
lichessAccount='finlip';f=await initiate();
const verified=await callback(f);assert.equal(verified.status,200);
const verifiedHtml=await verified.text();assert.match(verifiedHtml,/Open owner inbox/);
assert.ok(!verifiedHtml.includes('test-only-upstream-token'));assert.equal(revocations,2);
const ownerCookie=verified.headers.getSetCookie().find(c=>c.startsWith('__Host-finlip-owner=')).split(';')[0];
assert.match(verified.headers.getSetCookie().find(c=>c.startsWith('__Host-finlip-owner=')),/Secure; HttpOnly; SameSite=Strict/);
assert.equal((await callback(f)).status,403);
assert.equal((await call('/api/admin/inbox',{authenticated:false,headers:{Cookie:ownerCookie}})).status,403);
session=stageSession+'; '+ownerCookie;
assert.match(await (await call('/admin')).text(),/PRIVATE STAGING/);
try{
 Date.now=()=>originalNow()+5*60*60*1000;
 const fresh=await signIn(secret);
 const freshStage=fresh.headers.getSetCookie()[0].split(';')[0];
 assert.equal((await call('/api/admin/inbox',{headers:{Cookie:freshStage+'; '+ownerCookie}})).status,403);
}finally{Date.now=originalNow;}

assert.equal((await call('/api/admin/inbox',{envOverride:{OWNER_LICHESS_ID:'finbot'}})).status,403);
assert.equal((await call('/api/admin/inbox',{envOverride:{OWNER_SESSION_SECRET:'ef'.repeat(32)}})).status,403);
assert.equal((await call('/api/admin/inbox',{headers:{Cookie:session.slice(0,-1)+(session.endsWith('0')?'1':'0')}})).status,403);
const signedOut=await call('/stage-logout',{method:'POST'});
assert.ok(signedOut.headers.getSetCookie().some(c=>c.startsWith('__Host-finlip-owner=;')));
assert.ok(signedOut.headers.getSetCookie().some(c=>c.startsWith('__Host-finlip-owner-flow=;')));

assert.match(await (await call('/assets/finlip-guest.mjs')).text(),/credentials:'same-origin'/);
let r=await call('/api/submissions',{method:'POST',body:{body:'Synthetic test letter',permission:'anonymous',name:'Test name',sourcePath:'/',turnstileToken:'valid-real-token'}});
assert.equal(r.status,201);assert.equal((await sendToken('valid-real-token')).status,403);assert.equal(sql.prepare('SELECT COUNT(*) AS n FROM messages').get().n,1);let receipt=await r.json();const id=receipt.conversationId,auth={Authorization:'Bearer '+receipt.guestAccessToken};
r=await call('/api/admin/inbox');assert.equal((await r.json()).conversations.length,1);
r=await call('/api/admin/conversations/'+id);const detail=await r.json(),mid=detail.messages[0].id;assert.equal(detail.messages[0].body,'Synthetic test letter');
assert.equal((await call('/api/admin/conversations/'+id+'/reply',{method:'POST',body:{body:'Synthetic response'}})).status,200);
r=await call('/api/guest/conversations/'+id,{headers:auth});assert.equal((await r.json()).messages.length,2);
assert.equal((await call('/api/guest/conversations/'+id,{headers:{Authorization:'Bearer '+'b'.repeat(64)}})).status,404);
assert.equal((await call('/api/admin/messages/'+mid+'/publish',{method:'POST',body:{mode:'anonymous',slug:'synthetic-test',title:'Test title',body:'Curated test',ownerResponse:'Response',expectedBody:'Synthetic test letter',expectedName:'Test name',expectedTitle:null,reviewed:true}})).status,200);
r=await call('/api/public/correspondence/synthetic-test');assert.equal((await r.json()).publication.public_body,'Curated test');
assert.equal((await call('/api/guest/conversations/'+id+'/messages/'+mid+'/withdraw',{method:'POST',headers:auth,body:{confirm:true}})).status,200);
assert.equal((await call('/api/public/correspondence/synthetic-test')).status,404);
sql.exec("DELETE FROM finlip_staging_only");
assert.equal((await call('/api/admin/inbox')).status,503);
console.log('PASS: Lichess PKCE/state, identity allowlist, signed session, logout, expired/replayed/forged authorization, Turnstile and full correspondence lifecycle (upstream simulated).');
globalThis.fetch=originalFetch;sql.close();
