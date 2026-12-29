// Actual SQLite migration and mutation queries, synthetic receipts only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import worker,{digestToken} from '../backend/guest-worker.mjs';
const origin='https://finlip.example.invalid';
const endpoint='https://guest.example.invalid';
const cid='10000000-0000-4000-8000-000000000001',other='10000000-0000-4000-8000-000000000002';
const mid='20000000-0000-4000-8000-000000000001',ownerMid='20000000-0000-4000-8000-000000000002',otherMid='20000000-0000-4000-8000-000000000003';
const token='a'.repeat(64),otherToken='b'.repeat(64),base='/api/guest/conversations/'+cid;
async function setup(t){
 const sql=new DatabaseSync(':memory:');t.after(()=>sql.close());
 sql.exec('PRAGMA foreign_keys=ON;');
 sql.exec(readFileSync(new URL('../backend/migrations/0001_correspondence.sql',import.meta.url),'utf8'));
 const insert=(query,...a)=>sql.prepare(query).run(...a);
 insert('INSERT INTO readers(id,contact_email,identity_confirmed_at) VALUES (?,?,?)','r1','private@example.invalid','2026-01-01');
 insert('INSERT INTO readers(id,contact_email) VALUES (?,?)','r2','other@example.invalid');
 insert('INSERT INTO conversations(id,reader_id,source_path) VALUES (?,?,?)',cid,'r1','/example.html');
 insert('INSERT INTO conversations(id,reader_id,source_path) VALUES (?,?,?)',other,'r2','/other.html');
 for(const [c,k,v] of [[cid,token,'2099-01-01'],[other,otherToken,'2099-01-01']])insert('INSERT INTO guest_access(token_digest,conversation_id,expires_at) VALUES (?,?,?)',await digestToken(k),c,v);
 insert("INSERT INTO messages(id,conversation_id,sender,body,permission,chosen_name) VALUES (?,?, 'reader',?,'anonymous',?)",mid,cid,'Original reader text','Test name');
 insert("INSERT INTO messages(id,conversation_id,sender,body) VALUES (?,?, 'owner',?)",ownerMid,cid,'Owner reply');
 insert("INSERT INTO messages(id,conversation_id,sender,body) VALUES (?,?, 'reader',?)",otherMid,other,'Other private text');
 insert("INSERT INTO publications(slug,message_id,mode,public_title,public_body) VALUES (?,?, 'anonymous',?,?)",'synthetic-letter',mid,'Curated title','Curated body');
 let prepares=0;
 const db={prepare(q){prepares++;let stmt=sql.prepare(q);return {bind(...a){return {
  async all(){return {success:true,results:stmt.all(...a)};},
  async first(){return stmt.get(...a)??null;},
  async run(){return {success:true,meta:{changes:Number(stmt.run(...a).changes)}};}
 };}}}};
 const env={GUEST_ENABLED:'true',ALLOWED_ORIGIN:origin,DB:db};
 const call=async(path=base,{method='GET',body,auth='Bearer '+token,headers={},overrides={}}={})=>{
  const req=new Request(endpoint+path,{method,headers:{origin,authorization:auth,'content-type':'application/json',...headers},...(body!==undefined?{body:JSON.stringify(body)}:{})});
  const res=await worker.fetch(req,{...env,...overrides});return {status:res.status,headers:res.headers,body:res.status===204?null:await res.json()};
 };
 return {sql,call,post:(path,body,options={})=>call(path,{method:'POST',body,...options}),prepares:()=>prepares,get:(id)=>sql.prepare('SELECT * FROM messages WHERE id=?').get(id),public:()=>sql.prepare('SELECT * FROM public_correspondence').all()};
}
test('service disabled by default; no database access',async t=>{const x=await setup(t);assert.equal((await x.call(base,{overrides:{GUEST_ENABLED:undefined}})).status,503);assert.equal(x.prepares(),0);});
test('denies cross-origin, malformed and absent receipts before queries',async t=>{const x=await setup(t);assert.equal((await x.call(base,{headers:{origin:'https://evil.invalid'}})).status,403);for(const auth of ['','Bearer short','Bearer '+ 'z'.repeat(64)])assert.equal((await x.call(base,{auth})).status,401);assert.equal(x.prepares(),0);});
test('preflight permits only expected method, headers, and origin',async t=>{const x=await setup(t);const r=await x.call(base,{method:'OPTIONS',auth:''});assert.equal(r.status,204);assert.equal(r.headers.get('Access-Control-Allow-Origin'),origin);assert.match(r.headers.get('Access-Control-Allow-Headers'),/Authorization/);assert.equal(x.prepares(),0);});
test('receipt retrieves only its conversation, including private owner reply',async t=>{const x=await setup(t);const r=await x.call();assert.equal(r.status,200);assert.equal(r.headers.get('Cache-Control'),'private, no-store');assert.equal(r.body.conversation.id,cid);assert.deepEqual(r.body.messages.map(m=>m.body),['Original reader text','Owner reply']);assert.doesNotMatch(JSON.stringify(r.body),/private@example|Other private text|token_digest|identity_confirmed|aaaaaaaaaaaaaa/);});
test('wrong conversation and wrong receipt are denied without revealing data',async t=>{const x=await setup(t);assert.equal((await x.call('/api/guest/conversations/'+other)).status,404);assert.equal((await x.call(base,{auth:'Bearer '+otherToken})).status,404);});
test('expiry and revocation deny both read and write',async t=>{const x=await setup(t);x.sql.prepare('UPDATE guest_access SET expires_at=? WHERE conversation_id=?').run('2000-01-01',cid);assert.equal((await x.call()).status,404);assert.equal((await x.post(base+'/reply',{body:'Denied'})).status,404);x.sql.prepare('UPDATE guest_access SET expires_at=?,revoked_at=? WHERE conversation_id=?').run('2099-01-01','2026-01-01',cid);assert.equal((await x.call()).status,404);});
test('tokens in URLs, malformed paging, and unsupported method rejected',async t=>{const x=await setup(t);assert.equal((await x.call(base+'?token='+token)).status,404);assert.equal((await x.call(base+'?offset=-1')).status,404);assert.equal((await x.call(base,{method:'POST',body:{}})).status,405);assert.equal((await x.call(base+'?offset=50')).body.messages.length,0);});
test('pagination returns at most 50 messages and offset',async t=>{const x=await setup(t);for(let i=0;i<49;i++)x.sql.prepare("INSERT INTO messages(id,conversation_id,sender,body) VALUES (?,?,'reader',?)").run('synthetic-'+i,cid,'Message '+i);const r=await x.call();assert.equal(r.body.messages.length,50);assert.equal(r.body.nextOffset,50);assert.equal((await x.call(base+'?offset=50')).body.messages.length,1);});
test('guest can reply privately; sender and conversation cannot be forged',async t=>{const x=await setup(t);const r=await x.post(base+'/reply',{body:'New reader reply'});assert.equal(r.status,200);const m=x.sql.prepare('SELECT * FROM messages WHERE body=?').get('New reader reply');assert.equal(m.sender,'reader');assert.equal(m.permission,'private');assert.equal(m.conversation_id,cid);assert.equal((await x.post(base+'/reply',{body:'Bad',sender:'owner'})).status,400);assert.equal((await x.post(base+'/reply',{body:'Bad',conversationId:other})).status,400);assert.equal((await x.post(base+'/reply',{body:'Bad',permission:'attributed'})).status,400);});
test('guest reply with explicit attribution; no automatic publication',async t=>{const x=await setup(t);assert.equal((await x.post(base+'/reply',{body:'Allowed',permission:'attributed',name:'Chosen author'})).status,200);const m=x.sql.prepare('SELECT * FROM messages WHERE body=?').get('Allowed');assert.equal(m.chosen_name,'Chosen author');assert.equal(m.permission,'attributed');assert.equal(x.public().length,1);});
test('archived conversation does not accept replies',async t=>{const x=await setup(t);x.sql.prepare("UPDATE conversations SET state='archived' WHERE id=?").run(cid);assert.equal((await x.post(base+'/reply',{body:'Not accepted'})).status,409);assert.equal((await x.call()).status,200);});
test('consent reversal automatically unpublishes and does not erase original',async t=>{const x=await setup(t);const r=await x.post(base+'/messages/'+mid+'/consent',{permission:'private'});assert.equal(r.status,200);assert.equal(x.public().length,0);assert.equal(x.get(mid).body,'Original reader text');assert.equal(x.get(mid).permission,'private');});
test('cannot change permissions of owner messages or another conversation',async t=>{const x=await setup(t);for(const id of [ownerMid,otherMid])assert.equal((await x.post(base+'/messages/'+id+'/consent',{permission:'anonymous'})).status,409);assert.equal(x.get(ownerMid).permission,'private');assert.equal(x.get(otherMid).permission,'private');});
test('withdrawal requires confirmation, removes publication, prevents re-consent',async t=>{const x=await setup(t);const path=base+'/messages/'+mid+'/withdraw';assert.equal((await x.post(path,{confirm:false})).status,400);assert.equal(x.public().length,1);assert.equal((await x.post(path,{confirm:true})).status,200);assert.equal(x.public().length,0);assert.ok(x.get(mid).withdrawn_at);assert.equal((await x.post(base+'/messages/'+mid+'/consent',{permission:'anonymous'})).status,409);});
test('invalid body and incorrect content type fail safely',async t=>{const x=await setup(t);assert.equal((await x.post(base+'/reply',{body:' '})).status,400);assert.equal((await x.post(base+'/reply',{body:'a'.repeat(50001)})).status,400);assert.equal((await x.post(base+'/reply',{body:'test'},{headers:{'content-type':'text/plain'}})).status,415);});
