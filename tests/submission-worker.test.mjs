import {handle} from '../backend/submission-worker.mjs';
async function tests(){
 const passed=[];const check=(n,v)=>{if(!v)throw Error(n);passed.push(n);};
 function setup(o={}){
 const writes=[],calls=[];
 const db={prepare:sql=>({bind:(...args)=>({sql,args})}),batch:async rows=>{if(o.dbFail)throw Error("offline");writes.push(...rows);return rows.map(()=>({success:true}));}};
 const env={SUBMISSIONS_ENABLED:"true",ALLOWED_ORIGIN:"https://finlip.github.io",TURNSTILE_HOSTNAME:"finlip.github.io",PUBLIC_PATHS:"/,/example.html",TURNSTILE_SECRET:"test-only",DB:db,...o.env};
 const h={origin:"https://finlip.github.io","content-type":"application/json",...o.headers};
 const req={url:o.url||"https://worker.invalid/api/submissions",method:o.method||"POST",headers:{get:k=>h[k]??null}};
 const input={body:"Synthetic message",sourcePath:"/example.html",turnstileToken:"test-token",...o.input};
 const deps={response:(status,body,headers)=>({status,body,headers}),read:async()=>{if(o.readFail)throw Error("size");return input;},fetch:async(url,args)=>{calls.push({url,args});if(o.verifyFail)throw Error("network");return {ok:true,json:async()=>({success:true,hostname:"finlip.github.io",action:"finlip-submit",...o.verification})};},credentials:async()=>({readerId:"r",conversationId:"c",messageId:"m",digest:"d".repeat(64),token:"t".repeat(64),expires:"2099-01-01"})};
 return {writes,calls,run:()=>handle(req,env,deps)};
 }
 async function status(n,o,code){const x=setup(o),res=await x.run();check(n,res.status===code&&(code<400||x.writes.length===0));return {x,res};}
 const {x,res}=await status("valid submission",{},201);
 check("private default",x.writes[2].args[4]==="private");
 check("four prepared statements",x.writes.length===4);
 check("raw token not stored",!JSON.stringify(x.writes).includes("t".repeat(64))&&x.writes[3].args[0]==="d".repeat(64));
 check("receipt no-store",res.headers["Cache-Control"]==="no-store"&&res.body.received);
 check("verification endpoint",x.calls[0].url==="https://challenges.cloudflare.com/turnstile/v0/siteverify");
 for(const [n,o,c] of [
 ["disabled",{env:{SUBMISSIONS_ENABLED:undefined}},503],["wrong origin",{headers:{origin:"https://evil.invalid"}},403],["missing origin",{headers:{origin:null}},403],["wrong method",{method:"GET"},405],["preflight",{method:"OPTIONS"},204],["wrong path",{url:"https://worker.invalid/admin"},404],["non-json",{headers:{"content-type":"text/plain"}},415],["invalid body",{readFail:true},400],["empty body",{input:{body:" "}},400],["too long",{input:{body:"a".repeat(50001)}},400],["private URL",{input:{sourcePath:"/example.html?token=secret"}},400],["unlisted page",{input:{sourcePath:"/other.html"}},400],["forged role",{input:{sender:"owner"}},400],["missing attribution",{input:{permission:"attributed"}},400],["anonymous",{input:{permission:"anonymous"}},201],["attributed",{input:{permission:"attributed",name:"Test name"}},201],["article without title",{input:{kind:"article"}},400],["article",{input:{kind:"article",title:"Test article"}},201],["spam rejected",{verification:{success:false}},403],["wrong hostname",{verification:{hostname:"evil.invalid"}},403],["wrong action",{verification:{action:"login"}},403],["verification unavailable",{verifyFail:true},503],["database unavailable",{dbFail:true},503]
 ])await status(n,o,c);
 return passed;
}
const passed=await tests(); for(const p of passed) console.log('PASS '+p); console.log(passed.length+' checks passed');
