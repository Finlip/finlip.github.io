// Optional integration test using Chromium + Playwright. Synthetic responses only.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const {createServer}=require('node:http');
const fs=require('node:fs');
const path=require('node:path');
(async()=>{
 const endpoint='https://guest.example.workers.dev';
 const pageHtml=fs.readFileSync(path.join(__dirname,'..','reader-correspondence.html'),'utf8');
 const module=fs.readFileSync(path.join(__dirname,'..','assets','finlip-guest.mjs'),'utf8');
 const server=createServer((req,res)=>{
  if(req.url==='/assets/finlip-guest.mjs'){res.writeHead(200,{'Content-Type':'text/javascript'});res.end(module);}
  else if(req.url==='/enabled'||req.url==='/disabled'){res.writeHead(200,{'Content-Type':'text/html'});res.end(req.url==='/enabled'?pageHtml.replace('data-finlip-guest-endpoint=""','data-finlip-guest-endpoint="'+endpoint+'"'):pageHtml);}
  else{res.writeHead(404);res.end();}
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 let browser;
 try {
  const origin='http://127.0.0.1:'+server.address().port;
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',headless:true,args:['--no-sandbox']});
  for(const [width,height] of [[390,844],[1100,800]]){
   const page=await browser.newPage({viewport:{width,height}});
   const cid='10000000-0000-4000-8000-000000000001',mid='20000000-0000-4000-8000-000000000001';
   const receipt={conversationId:cid,guestAccessToken:'a'.repeat(64),expiresAt:'2099-01-01T00:00:00Z'};
   let msgs=[{id:mid,sender:'reader',body:'<img src=x onerror=alert(1)>',permission:'anonymous',chosen_name:null,created_at:'2026-12-29',published_slug:'test'}, {id:'20000000-0000-4000-8000-000000000002',sender:'owner',body:'Thank you!',permission:'private'}];
   let mutations=[];
   await page.route(endpoint+'/**',async route=>{
    const req=route.request(),h={'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Headers':'Authorization, Content-Type','Access-Control-Allow-Methods':'GET, POST, OPTIONS','Content-Type':'application/json'};
    assert.doesNotMatch(req.url(),/aaaaaa/);
    if(req.method()==='OPTIONS')return route.fulfill({status:204,headers:h});
    assert.equal(req.headers().authorization,'Bearer '+receipt.guestAccessToken);
    let data;
    if(req.method()==='POST'){
     const payload=req.postDataJSON();mutations.push({url:req.url(),payload});
     if(req.url().endsWith('/reply'))msgs.push({id:'20000000-0000-4000-8000-000000000003',sender:'reader',body:payload.body,permission:payload.permission});
     if(req.url().endsWith('/consent')){msgs[0].permission=payload.permission;msgs[0].published_slug=null;}
     if(req.url().endsWith('/withdraw')){msgs[0].withdrawn_at='2026-12-29';msgs[0].published_slug=null;msgs[0].permission='private';}
     data={ok:true};
    }else data={conversation:{id:cid,state:'open'},messages:msgs,nextOffset:null};
    await route.fulfill({status:200,headers:h,json:data});
   });
   await page.goto(origin+'/disabled');
   await page.getByText('Development preview. The private conversation service is not enabled.').waitFor();
   assert.equal(await page.getByRole('button',{name:'Open conversation'}).isDisabled(),true);
   await page.goto(origin+'/enabled');
   await page.getByLabel('Private receipt').fill(JSON.stringify(receipt));
   await page.getByRole('button',{name:'Open conversation'}).click();
   await page.getByText('Thank you!',{exact:true}).waitFor();
   assert.equal(await page.getByLabel('Private receipt').inputValue(),'');
   assert.equal(await page.locator('.message-body img').count(),0);
   assert.equal(await page.locator('body').evaluate(el=>el.scrollWidth<=innerWidth),true);
   await page.getByLabel('Your message').fill('New reply');
   await page.getByRole('button',{name:'Send reply'}).click();
   await page.getByText('New reply',{exact:true}).waitFor();
   assert.equal(mutations[0].payload.permission,'private');
   const first=page.locator('article.reader').first();
   await first.getByLabel('Permission',{exact:true}).selectOption('private');
   await first.getByRole('button',{name:'Update permission'}).click();
   await page.getByText('Permission updated.',{exact:true}).waitFor();
   page.once('dialog',d=>d.accept());
   await first.getByRole('button',{name:'Withdraw publication permission'}).click();
   await page.getByText('Publication permission withdrawn.',{exact:true}).first().waitFor();
   await page.getByRole('button',{name:'Lock and clear'}).click();
   assert.equal(await page.locator('article').count(),0);
   assert.equal(await page.getByLabel('Private receipt').inputValue(),'');
   assert.equal(await page.evaluate(()=>localStorage.length+sessionStorage.length),0);
   await page.close();
   console.log('PASS synthetic reader flow at '+width+'px');
  }
 }finally{if(browser)await browser.close();await new Promise(r=>server.close(r));}
})().catch(e=>{console.error(e);process.exitCode=1;});
