// Integration tests: actual SQLite schema and queries, simulated D1 and owner identity.
// Requires Node 22.13+ (node:sqlite). No external services or actual reader data.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {admin} from '../backend/admin-worker.mjs';

const origin='https://admin.example.invalid', owner='owner@example.invalid';
const cid='10000000-0000-4000-8000-000000000001';
const mid='20000000-0000-4000-8000-000000000001';
const newMid='30000000-0000-4000-8000-000000000001';
const inbox='/api/admin/inbox';
const conversation='/api/admin/conversations/'+cid;
const message='/api/admin/messages/'+mid;
const fresh={mode:'anonymous',slug:'example-letter',title:'A synthetic letter',body:'Curated text',ownerResponse:'Thank you',expectedBody:'Example private text',expectedName:'Test contributor',expectedTitle:'Original title',reviewed:true};

function setup(t, permission='anonymous'){
  const sql=new DatabaseSync(':memory:');
  t.after(()=>sql.close());
  sql.exec('PRAGMA foreign_keys=ON;');
  sql.exec(readFileSync(new URL('../backend/migrations/0001_correspondence.sql',import.meta.url),'utf8'));
  sql.prepare('INSERT INTO readers(id,contact_email) VALUES (?,?)').run('test-reader','reader@example.invalid');
  sql.prepare('INSERT INTO conversations(id,reader_id,kind,source_path) VALUES (?,?,?,?)').run(cid,'test-reader','correspondence','/example.html');
  sql.prepare("INSERT INTO messages(id,conversation_id,sender,body,title,permission,chosen_name) VALUES (?,?,'reader',?,?,?,?)").run(mid,cid,'Example private text','Original title',permission,'Test contributor');
  sql.prepare('INSERT INTO guest_access(token_digest,conversation_id,expires_at) VALUES (?,?,?)').run('a'.repeat(64),cid,'2099-01-01');
  let prepares=0;
  const db={prepare(query){
    prepares++;
    const stmt=sql.prepare(query);
    return {bind(...args){return {
      async all(){return {success:true,results:stmt.all(...args)};},
      async first(){return stmt.get(...args)??null;},
      async run(){const result=stmt.run(...args);return {success:true,meta:{changes:Number(result.changes)}};}
    };}};
  }};
  const env={ADMIN_ENABLED:'true',DB:db,ADMIN_ORIGIN:origin,OWNER_EMAIL:owner,OWNER_ACCESS_AUD:'synthetic-audience'};
  const ctx={access:{aud:'synthetic-audience',getIdentity:async()=>({email:owner})}};
  const deps={read:async req=>req.json(),uuid:()=>newMid,response:(status,body,headers)=>({status,body,headers})};
  const call=(path,{method='GET',body,headers={},env:overrides={},context=ctx,base=origin}={})=>{
    const req=new Request(base+path,{method,headers:{origin,'content-type':'application/json',...headers},...(method==='POST'?{body:JSON.stringify(body??{})}:{})});
    return admin(req,{...env,...overrides},context,deps);
  };
  const post=(path,body,options={})=>call(path,{method:'POST',body,...options});
  return {sql,call,post,ctx,count:()=>prepares,publicRows:()=>sql.prepare('SELECT * FROM public_correspondence').all()};
}
const deny=[
  ['disabled admin',{env:{ADMIN_ENABLED:'false'}},503],
  ['missing database',{env:{DB:null}},503],
  ['insecure configured origin',{env:{ADMIN_ORIGIN:'http://admin.example.invalid'}},503],
  ['missing authenticated identity',{context:{}},403],
  ['wrong audience',{context:{access:{aud:'wrong',getIdentity:async()=>({email:owner})}}},403],
  ['wrong owner',{context:{access:{aud:'synthetic-audience',getIdentity:async()=>({email:'other@example.invalid'})}}},403],
  ['identity service error',{context:{access:{aud:'synthetic-audience',getIdentity:async()=>{throw Error('offline');}}}},403],
  ['missing owner configuration',{env:{OWNER_EMAIL:''}},403],
  ['wrong host',{base:'https://lookalike.example.invalid'},403],
  ['forged identity header',{context:{},headers:{'cf-access-authenticated-user-email':owner}},403]
];
for(const [name,options,status] of deny)test(name,async t=>{
  const x=setup(t); assert.equal((await x.call(inbox,options)).status,status);assert.equal(x.count(),0);
});
test('authorized inbox: private no-store, preview, no contact or guest credentials',async t=>{
  const x=setup(t),r=await x.call(inbox);
  assert.equal(r.status,200);assert.equal(r.headers['Cache-Control'],'private, no-store');assert.equal(r.headers['Access-Control-Allow-Origin'],undefined);
  assert.equal(r.body.conversations[0].id,cid);assert.equal(r.body.conversations[0].preview,'Example private text');
  assert.doesNotMatch(JSON.stringify(r.body),/reader@example|token_digest|aaaaaaaaaa/);
});
test('inbox rejects malformed pagination and supports an empty second page',async t=>{
  const x=setup(t);assert.equal((await x.call(inbox+'?offset=-1')).status,404);
  assert.deepEqual((await x.call(inbox+'?offset=50')).body.conversations,[]);
});
test('authorized conversation shows details, never guest credential digests',async t=>{
  const x=setup(t),r=await x.call(conversation);
  assert.equal(r.status,200);assert.equal(r.body.conversation.contact_email,'reader@example.invalid');
  assert.equal(r.body.messages[0].permission,'anonymous');assert.doesNotMatch(JSON.stringify(r.body),/aaaaaaaaaa|token_digest/);
});
test('absent conversation returns 404',async t=>{
  const x=setup(t);assert.equal((await x.call('/api/admin/conversations/'+newMid)).status,404);
});
test('cross-origin and non-JSON mutations do not reach database',async t=>{
  const x=setup(t);
  assert.equal((await x.post(conversation+'/reply',{body:'test'},{headers:{origin:'https://evil.invalid'}})).status,403);
  assert.equal((await x.post(conversation+'/reply',{body:'test'},{headers:{'content-type':'text/plain'}})).status,403);
  assert.equal(x.count(),0);
});
test('owner reply is private and persisted',async t=>{
  const x=setup(t);assert.equal((await x.post(conversation+'/reply',{body:'Synthetic reply'})).status,200);
  const row=x.sql.prepare('SELECT sender,permission,body FROM messages WHERE id=?').get(newMid);
  assert.equal(row.sender,'owner');assert.equal(row.permission,'private');assert.equal(row.body,'Synthetic reply');assert.deepEqual(x.publicRows(),[]);
});
test('reply rejects forged permission and blank text',async t=>{
  const x=setup(t);assert.equal((await x.post(conversation+'/reply',{body:'test',permission:'anonymous'})).status,400);
  assert.equal((await x.post(conversation+'/reply',{body:'  '})).status,400);
  assert.equal(x.sql.prepare('SELECT count(*) n FROM messages').get().n,1);
});
test('archive and reopen; unknown state rejected',async t=>{
  const x=setup(t);
  for(const state of ['archived','open']){
    assert.equal((await x.post(conversation+'/state',{state})).status,200);
    assert.equal(x.sql.prepare('SELECT state FROM conversations WHERE id=?').get(cid).state,state);
  }
  assert.equal((await x.post(conversation+'/state',{state:'published'})).status,400);
});
test('anonymous publication selects curated text and no identifying fields',async t=>{
  const x=setup(t);assert.equal((await x.post(message+'/publish',fresh)).status,200);
  const [row]=x.publicRows();assert.equal(row.attribution,'Anonymous reader');assert.equal(row.public_body,'Curated text');
  assert.doesNotMatch(JSON.stringify(row),/Original title|Example private text|example.invalid|Test contributor/);
});
test('attribution requires matching consent',async t=>{
  const x=setup(t,'attributed');assert.equal((await x.post(message+'/publish',{...fresh,mode:'attributed'})).status,200);
  assert.equal(x.publicRows()[0].attribution,'Test contributor');
});
for(const [name,permission,body,status] of [
  ['private consent','private',fresh,409],
  ['mismatched publication mode','anonymous',{...fresh,mode:'attributed'},409],
  ['stale text snapshot','anonymous',{...fresh,expectedBody:'Old text'},409],
  ['stale attribution snapshot','anonymous',{...fresh,expectedName:'Old name'},409],
  ['stale title snapshot','anonymous',{...fresh,expectedTitle:'Old title'},409],
  ['missing review confirmation','anonymous',{...fresh,reviewed:false},400],
  ['unsafe slug','anonymous',{...fresh,slug:'../bad'},400]
])test(name,async t=>{
  const x=setup(t,permission);assert.equal((await x.post(message+'/publish',body)).status,status);assert.deepEqual(x.publicRows(),[]);
});
test('withdrawn message cannot be published',async t=>{
  const x=setup(t);x.sql.prepare("UPDATE messages SET withdrawn_at=CURRENT_TIMESTAMP WHERE id=?").run(mid);
  assert.equal((await x.post(message+'/publish',fresh)).status,409);assert.deepEqual(x.publicRows(),[]);
});
test('changing consent removes an existing publication',async t=>{
  const x=setup(t);assert.equal((await x.post(message+'/publish',fresh)).status,200);
  x.sql.prepare("UPDATE messages SET permission='private' WHERE id=?").run(mid);assert.deepEqual(x.publicRows(),[]);
});
test('unpublish removes only the public copy',async t=>{
  const x=setup(t);assert.equal((await x.post(message+'/publish',fresh)).status,200);
  assert.equal((await x.post(message+'/unpublish',{})).status,200);
  assert.deepEqual(x.publicRows(),[]);assert.equal(x.sql.prepare('SELECT count(*) n FROM messages').get().n,1);
});
test('delete requires explicit confirmation; cascades messages, publications and guest access',async t=>{
  const x=setup(t);assert.equal((await x.post(message+'/publish',fresh)).status,200);
  assert.equal((await x.post(conversation+'/delete',{confirm:false})).status,400);
  assert.equal(x.publicRows().length,1);
  assert.equal((await x.post(conversation+'/delete',{confirm:true})).status,200);
  for(const table of ['conversations','messages','publications','guest_access'])assert.equal(x.sql.prepare('SELECT count(*) n FROM '+table).get().n,0);
});
import vm from 'node:vm';
test('inbox UI integration',async t=>{
 const x=setup(t);
 class Element{
 constructor(){this.children=[];this.value=''}
 append(...a){this.children.push(...a)}
 replaceChildren(...a){this.children=a}
 setAttribute(){}
 reset(){}
 showModal(){this.open=true}
 close(){this.open=false}
 }
 const nodes={},get=id=>nodes[id]??=new Element();
 const context=vm.createContext({document:{getElementById:get,querySelector:get,createElement:()=>new Element()},confirm:()=>true,fetch:async(url,o)=>{
 const r=await x.call(url,{method:o.method,body:o.body&&JSON.parse(o.body)});
 return {status:r.status,ok:r.status===200,json:async()=>r.body};
 }});
 const code=readFileSync('backend/admin/index.html','utf8').split('<script>')[1].split('</script>')[0];
 const run=src=>vm.runInContext(src,context);
 await run(code);
 assert.equal(get('items').children.length,1);
 await get('items').children[0].onclick();
 assert.equal(run('selected'),cid);
 const form=get('details').children[2];form.children[0].value='Synthetic response';
 const tick=()=>new Promise(resolve=>setImmediate(resolve));
 form.children[1].children[0].onclick();await tick();
 assert.equal((await x.call(conversation)).body.messages.length,2);
 get('details').children[1].children[0].children.at(-1).onclick();
 get('slug').value='example';get('reviewed').checked=true;get('publicTitle').value='Demo';get('publicBody').value='Reviewed copy';
 get('publishForm').onsubmit({preventDefault(){}});await tick();
 assert.equal(x.publicRows()[0].public_body,'Reviewed copy');
 get('details').children[1].children[0].children.at(-1).onclick();await tick();
 assert.deepEqual(x.publicRows(),[]);
});
