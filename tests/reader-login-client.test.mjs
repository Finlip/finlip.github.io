import test from 'node:test';
import assert from 'node:assert/strict';
import {submitMessage} from '../assets/finlip-correspondence.mjs';
import {guestRequest} from '../assets/finlip-guest.mjs';
const origin='https://finlip-correspondence.anupok.workers.dev',id='10000000-0000-4000-8000-000000000001',token='a'.repeat(64);
const receipt={received:true,conversationId:id,guestAccessToken:token,expiresAt:'2099-01-01T00:00:00Z'};
test('explicit account submission uses cookie and matching identity header',async()=>{
 await submitMessage(async(url,o)=>{
  assert.equal(url,origin+'/api/submissions');assert.equal(o.credentials,'same-origin');
  assert.equal(o.headers['X-Finlip-Reader'],'account:alice');return Response.json(receipt,{status:201});
 },origin+'/api/submissions',{body:'test'},'alice');
});
test('guest submission never includes account cookie or header',async()=>{
 await submitMessage(async(url,o)=>{
  assert.equal(o.credentials,'omit');assert.equal(o.headers['X-Finlip-Reader'],undefined);
  return Response.json(receipt,{status:201});
 },origin+'/api/submissions',{body:'test'});
});
test('expired session does not silently fall back to guest',async()=>{
 await assert.rejects(()=>submitMessage(async()=>new Response('expired',{status:401}),origin+'/api/submissions',{body:'test'},'alice'),/sign-in changed or expired/);
});
test('account view and reply use same-origin cookie, no receipt header',async()=>{
 const fake=async(url,o)=>{
  assert.ok(url.startsWith(origin+'/api/reader/conversations/'+id));assert.equal(o.credentials,'same-origin');assert.equal(o.headers.Authorization,undefined);
  return Response.json(o.method==='POST'?{ok:true}:{conversation:{id,state:'open'},messages:[],nextOffset:null});
 };
 await guestRequest(fake,origin,{conversationId:id,account:true});
 await guestRequest(fake,origin,{conversationId:id,account:true},'/reply',{body:'reply'});
});
test('guest receipt view still uses its bearer and omits cookies',async()=>{
 await guestRequest(async(url,o)=>{
  assert.ok(url.startsWith(origin+'/api/guest/conversations/'+id));assert.equal(o.headers.Authorization,'Bearer '+token);assert.equal(o.credentials,'omit');
  return Response.json({conversation:{id,state:'open'},messages:[],nextOffset:null});
 },origin,receipt);
});
