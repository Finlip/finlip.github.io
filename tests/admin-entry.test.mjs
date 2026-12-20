// Node 24. Emulate Wrangler's HTML text import, using the actual inbox file.
import {registerHooks} from 'node:module';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
const hooks = registerHooks({
  load(url, context, next){
    if (!url.endsWith('/admin/index.html')) return next(url,context);
    const html = readFileSync(new URL(url),'utf8');
    return {format:'module',shortCircuit:true,source:'export default '+JSON.stringify(html)};
  }
});
const {default:worker} = await import('../backend/admin-entry.mjs');
hooks.deregister();
const origin='https://admin.example.invalid';
const env={ADMIN_ENABLED:'true',ADMIN_ORIGIN:origin,OWNER_ACCESS_AUD:'demo',OWNER_EMAIL:'owner@example.invalid',DB:{}};
const owner={access:{aud:'demo',getIdentity:async()=>({email:env.OWNER_EMAIL})}};
for(const [name,path,ctx,config,status] of [
  ['disabled','/',owner,{ADMIN_ENABLED:'false'},503],
  ['missing login','/',{},{},403],
  ['wrong application','/',{access:{...owner.access,aud:'other'}},{},403],
  ['wrong identity','/',{access:{...owner.access,getIdentity:async()=>({email:'guest@example.invalid'})}},{},403],
  ['wrong host','/',owner,{ADMIN_ORIGIN:'https://other.invalid'},403],
  ['no direct file access','/admin/index.html',owner,{},404],
  ['API also requires login','/api/admin/inbox',{},{},403]
])test(name,async()=>{
  const r=await worker.fetch(new Request(origin+path),{...env,...config},ctx);
  assert.equal(r.status,status);
  assert.match(r.headers.get('cache-control'),/no-store/);
  assert.doesNotMatch(await r.text(),/Reader inbox/);
});
test('owner receives inbox with a fresh script nonce on every load',async()=>{
  const values=new Set();
  for(let i=0;i<2;i++){
    const r=await worker.fetch(new Request(origin),env,owner);
    assert.equal(r.status,200);
    const html=await r.text();
    assert.match(html,/Reader inbox/);
    const nonce=html.match(/<script nonce="([a-f0-9]+)">/)[1];
    assert.ok(r.headers.get('content-security-policy').includes("'nonce-"+nonce+"'"));
    values.add(nonce);
  }
  assert.equal(values.size,2);
});
