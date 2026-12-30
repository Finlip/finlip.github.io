// Integration tests against actual SQLite, mocked Lichess and Turnstile only.
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import publicWorker from './public-worker.mjs';
import ownerWorker from './owner-worker.mjs';
const sql=new DatabaseSync(':memory:');sql.exec('PRAGMA foreign_keys=ON;');
sql.exec(readFileSync(new URL('FINLIP_Correspondence_Production_Database.sql',import.meta.url),'utf8'));
const db={prepare(q){const s=sql.prepare(q);return {bind(...args){return {run:async()=>({success:true,meta:{changes:Number(s.run(...args).changes)}}),first:async()=>s.get(...args)??null,all:async()=>({success:true,results:s.all(...args)}),stmt:s,args};}}},async batch(x){sql.exec('BEGIN');try{const r=x.map(v=>({success:true,meta:{changes:Number(v.stmt.run(...v.args).changes)}}));sql.exec('COMMIT');return r;}catch(e){sql.exec('ROLLBACK');throw e;}}};
const origin='https://finlip-correspondence.anupok.workers.dev',ownerOrigin='https://finlip-correspondence-owner.anupok.workers.dev';
const env={PUBLIC_ORIGIN:origin,PUBLIC_ENABLED:'true',READER_LOGIN_ENABLED:'true',READER_SESSION_SECRET:'ab'.repeat(32),PUBLIC_PATHS:'/,/project100.html',TURNSTILE_SITEKEY:'0xSitekeyTestFixture',TURNSTILE_SECRET:'0xSecretTestFixture',CORRESPONDENCE_DB:db};
let checks=0;
function eq(a,b){assert.equal(a,b);checks++;}
function ok(v){assert.ok(v);checks++;}
const req=(path,{method='GET',body,headers={},overrides={}}={})=>publicWorker.fetch(new Request(origin+path,{method,headers:{...(method==='POST'?{Origin:origin,'Content-Type':'application/json'}:{}),...headers},...(body===undefined?{}:{body:JSON.stringify(body)})}),{...env,...overrides});
let user='alice',challenge,validCode,revoked=0;
const used=new Set();
globalThis.fetch=async(url,o)=>{
 if(url==='https://challenges.cloudflare.com/turnstile/v0/siteverify'){
  const d=JSON.parse(o.body);eq(d.secret,env.TURNSTILE_SECRET);const success=d.response.startsWith('valid-')&&!used.has(d.response);used.add(d.response);
  return Response.json({success,hostname:new URL(origin).hostname,action:'finlip-submit'});
 }
 if(url==='https://lichess.org/api/token'&&o.method==='POST'){
  const p=o.body;eq(p.get('redirect_uri'),origin+'/reader-oauth-callback');
  eq(p.get('client_id'),new URL(origin).hostname);
  eq(Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(p.get('code_verifier')))).toString('base64url'),challenge);
  if(!validCode||p.get('code')!==validCode)return Response.json({error:'invalid_grant'},{status:400});
  validCode=null;return Response.json({access_token:'mock-secret-lichess-token',token_type:'Bearer'});
 }
 if(url==='https://lichess.org/api/account'){eq(o.headers.Authorization,'Bearer mock-secret-lichess-token');return Response.json({id:user});}
 if(url==='https://lichess.org/api/token'&&o.method==='DELETE'){revoked++;return new Response(null,{status:204});}
 throw Error('Unexpected outbound '+url);
};
const getCookie=(r,name)=>r.headers.getSetCookie().find(x=>x.startsWith(name+'=')).split(';')[0];
async function login(id,next='/account'){
 user=id;
 const start=await req('/reader-login?return='+encodeURIComponent(next));eq(start.status,303);
 const q=new URL(start.headers.get('Location')).searchParams;eq(q.has('scope'),false);eq(q.has('username'),false);eq(q.get('code_challenge_method'),'S256');challenge=q.get('code_challenge');validCode='mock-code-'+Math.random();
 const flow=getCookie(start,'__Host-finlip-reader-flow');
 ok(start.headers.getSetCookie().some(s=>s.includes('SameSite=Lax')&&s.includes('HttpOnly')&&s.includes('Secure')));
 const bad=await req('/reader-oauth-callback?'+new URLSearchParams({state:'wrong',code:validCode}),{headers:{Cookie:flow}});eq(bad.status,403);
 const callback=await req('/reader-oauth-callback?'+new URLSearchParams({state:q.get('state'),code:validCode}),{headers:{Cookie:flow}});
 eq(callback.status,200);const text=await callback.text();ok(text.includes(id));ok(!text.includes('mock-secret-lichess-token'));ok(callback.headers.getSetCookie().some(s=>s.startsWith('__Host-finlip-reader=')&&s.includes('SameSite=Strict')&&s.includes('HttpOnly')&&s.includes('Secure')));
 const replay=await req('/reader-oauth-callback?'+new URLSearchParams({state:q.get('state'),code:'old'}),{headers:{Cookie:flow}});eq(replay.status,403);
 return getCookie(callback,'__Host-finlip-reader');
}
const submit=async(name,key,headers={},extra={})=>req('/api/submissions',{method:'POST',headers,body:{body:name,permission:'anonymous',sourcePath:'/project100.html',turnstileToken:key,...extra}});
const accountHeaders=(cookie,id)=>({Cookie:cookie,'X-Finlip-Reader':'account:'+id});
const receiptHeader=r=>({Authorization:'Bearer '+r.guestAccessToken});
eq((await req('/reader-login',{overrides:{READER_LOGIN_ENABLED:'false'}})).status,503);
eq((await req('/reader-login?return=https://evil.example/')).status,400);
eq((await req('/reader-login?return=%2Fadmin')).status,400);
ok((await (await req('/?source=%2Fproject100.html')).text()).includes('Sign in with Lichess'));
ok(!(await (await req('/',{overrides:{READER_LOGIN_ENABLED:'false'}})).text()).includes('Sign in with Lichess'));
eq((await req('/?account=1')).status,401);
eq((await submit('bad','valid-0',{'X-Finlip-Reader':'account:alice'})).status,401);
const alice=await login('alice','/?account=1&source=%2Fproject100.html');eq(revoked,1);
const bob=await login('bob');eq(revoked,2);
eq(sql.prepare('SELECT count(*) n FROM reader_identities').get().n,0); // sign-in by itself stores nothing
ok((await (await req('/?account=1&source=%2Fproject100.html',{headers:{Cookie:alice}})).text()).includes('data-account-identity="alice"'));
eq((await submit('wrong account','valid-0',accountHeaders(bob,'alice'))).status,401);
eq((await submit('wrong origin','valid-0',{...accountHeaders(alice,'alice'),Origin:'https://evil.example'})).status,403);
const a=await submit('Alice private content','valid-1',accountHeaders(alice,'alice'));eq(a.status,201);const ar=await a.json();
const a2=await submit('Alice second','valid-2',accountHeaders(alice,'alice'));eq(a2.status,201);const ar2=await a2.json();
const b=await submit('Bob private content','valid-3',accountHeaders(bob,'bob'));eq(b.status,201);const br=await b.json();
const g=await submit('Guest private content','valid-4',{Cookie:alice});eq(g.status,201);const gr=await g.json();
eq(sql.prepare('SELECT count(*) n FROM reader_identities').get().n,2);
eq(sql.prepare('SELECT count(*) n FROM readers').get().n,3);
const ap='/api/reader/conversations/'+ar.conversationId;
const ahtml=await (await req('/account',{headers:{Cookie:alice}})).text();ok(ahtml.includes(ar.conversationId));ok(ahtml.includes(ar2.conversationId));ok(!ahtml.includes(br.conversationId));ok(!ahtml.includes(gr.conversationId));ok(!ahtml.includes('Alice private content'));
eq((await req('/account?conversation='+ar.conversationId,{headers:{Cookie:bob}})).status,404);
eq((await req('/account?conversation='+ar.conversationId,{headers:{Cookie:alice}})).status,200);
eq((await req(ap)).status,401);
eq((await req(ap,{headers:{Cookie:bob}})).status,404);
eq((await req(ap,{headers:{Cookie:alice.slice(0,-1)+'z'}})).status,401);
eq((await req('/api/reader/conversations/'+gr.conversationId,{headers:{Cookie:alice}})).status,404);
eq((await req('/api/guest/conversations/'+ar.conversationId,{headers:{Cookie:alice}})).status,401);
eq((await req('/api/guest/conversations/'+ar.conversationId,{headers:receiptHeader(ar)})).status,200);
eq((await req('/api/guest/conversations/'+gr.conversationId,{headers:receiptHeader(gr)})).status,200);
let detail=await (await req(ap,{headers:{Cookie:alice}})).json();eq(detail.messages[0].body,'Alice private content');
const mid=detail.messages[0].id;
eq((await req(ap+'/reply',{method:'POST',headers:{Cookie:bob},body:{body:'attempt'}})).status,404);
eq((await req(ap+'/reply',{method:'POST',headers:{Cookie:alice,Origin:'https://evil.example'},body:{body:'attempt'}})).status,403);
eq((await req(ap+'/reply',{method:'POST',headers:{Cookie:alice},body:{body:'legitimate reply'}})).status,200);
eq((await req(ap+'/messages/'+mid+'/withdraw',{method:'POST',headers:{Cookie:alice},body:{confirm:true}})).status,200);
detail=await (await req(ap,{headers:{Cookie:alice}})).json();ok(detail.messages[0].withdrawn_at);eq(detail.messages.length,2);
eq((await req(ap,{headers:{Cookie:alice},overrides:{PUBLIC_ENABLED:'false'}})).status,200);
eq((await req(ap,{headers:{Cookie:alice},overrides:{READER_LOGIN_ENABLED:'false'}})).status,401);
eq((await req('/api/admin/inbox',{headers:{Cookie:alice}})).status,404);
eq((await ownerWorker.fetch(new Request(ownerOrigin+'/api/admin/inbox',{headers:{Cookie:alice}}),{OWNER_ORIGIN:ownerOrigin,OWNER_LICHESS_ID:'finlip',OWNER_SESSION_SECRET:env.READER_SESSION_SECRET,CORRESPONDENCE_DB:db})).status,403);
eq((await req('/reader-logout',{method:'POST',headers:{Cookie:alice,Origin:'https://evil.example'}})).status,403);
const logout=await req('/reader-logout',{method:'POST',headers:{Cookie:alice}});eq(logout.status,200);ok(logout.headers.getSetCookie().some(s=>s.startsWith('__Host-finlip-reader=;')&&s.includes('Max-Age=0')));
const fresh=await login('alice');eq((await req(ap,{headers:{Cookie:fresh}})).status,200);
sql.prepare('DELETE FROM conversations WHERE id=?').run(ar.conversationId);
eq((await req(ap,{headers:{Cookie:fresh}})).status,404);
eq((await req('/api/reader/conversations/'+ar2.conversationId,{headers:{Cookie:fresh}})).status,200);
sql.prepare('DELETE FROM conversations WHERE id=?').run(ar2.conversationId);
eq(sql.prepare("SELECT count(*) n FROM reader_identities WHERE subject='alice'").get().n,0);
eq((await req('/api/guest/conversations/'+ar2.conversationId,{headers:receiptHeader(ar2)})).status,404);
eq((await req('/api/reader/conversations/'+br.conversationId,{headers:{Cookie:bob}})).status,200);
console.log('PASS: '+checks+' checks (PKCE, separate subjects, private list, guest receipt, consent, cross-origin denial, owner isolation, logout, deletion and re-login).');
