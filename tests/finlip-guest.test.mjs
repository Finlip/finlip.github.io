import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseReceipt,readReceiptFile,validGuestEndpoint,guestRequest } from '../assets/finlip-guest.mjs';
const receipt={conversationId:'10000000-0000-4000-8000-000000000001',guestAccessToken:'a'.repeat(64),expiresAt:'2099-01-01T00:00:00Z'};
const endpoint='https://guest.example.workers.dev';
test('receipt validation and expiry',()=>{
 assert.deepEqual(parseReceipt(JSON.stringify(receipt),0),receipt);
 for(const r of ['bad','{}',JSON.stringify({...receipt,guestAccessToken:'bad'}),JSON.stringify({...receipt,conversationId:'bad'}),JSON.stringify({...receipt,expiresAt:'bad'}),JSON.stringify({...receipt,expiresAt:'2000-01-01'})])assert.throws(()=>parseReceipt(r));
});
test('valid endpoint only allows exact HTTPS worker origin',()=>{
 for(const bad of ['http://guest.example.workers.dev',endpoint+'/api',endpoint+'?query=1',endpoint+'@evil.test','https://guest.example.workers.dev.evil.test','https://localhost'])assert.equal(validGuestEndpoint(bad),false);
 assert.equal(validGuestEndpoint(endpoint),true);
});
test('receipt stays in authorization header; no token in URL, cookies, or body',async()=>{
 const fake=async (u,o)=>{assert.equal(u,endpoint+'/api/guest/conversations/'+receipt.conversationId+'?offset=0');assert.equal(o.headers.Authorization,'Bearer '+receipt.guestAccessToken);assert.equal(o.credentials,'omit');assert.equal(o.redirect,'error');assert.equal(o.cache,'no-store');assert.equal(o.referrerPolicy,'no-referrer');assert.doesNotMatch(u,/aaaaaa/);assert.equal(o.body,undefined);return {ok:true,json:async()=>({conversation:{id:receipt.conversationId,state:'new'},messages:[],nextOffset:null})};};
 assert.equal((await guestRequest(fake,endpoint,receipt)).conversation.id,receipt.conversationId);
});
test('mutation requires explicit ok; API errors never claim success',async()=>{
 const fake=async(u,o)=>{assert.equal(o.method,'POST');assert.equal(JSON.parse(o.body).permission,'private');assert.doesNotMatch(o.body,/aaaaaa/);return {ok:true,json:async()=>({ok:true})};};
 await guestRequest(fake,endpoint,receipt,'/reply',{body:'Test',permission:'private'});
 await assert.rejects(guestRequest(async()=>({ok:true,json:async()=>({ok:false})}),endpoint,receipt,'/reply',{body:'Test'}));
 await assert.rejects(guestRequest(async()=>({ok:false,status:409}),endpoint,receipt,'/reply',{body:'Test'}));
});
test('reject inconsistent conversation response and unsupported route',async()=>{
 const fake=async()=>({ok:true,json:async()=>({conversation:{id:'wrong',state:'new'},messages:[],nextOffset:null})});
 await assert.rejects(guestRequest(fake,endpoint,receipt));
 await assert.rejects(guestRequest(fake,endpoint,receipt,'/admin/delete',{}));
});

test('saved receipt file is validated locally; reject malformed, expired and oversize files',async()=>{
 assert.deepEqual(await readReceiptFile(new File([JSON.stringify(receipt)],'receipt.json')),receipt);
 for(const file of [null,new File([],'empty.json'),new File(['a'.repeat(2049)],'large.json'),new File(['{}'],'invalid.json'),new File([JSON.stringify({...receipt,expiresAt:'2000-01-01'})],'expired.json')])await assert.rejects(readReceiptFile(file));
});
