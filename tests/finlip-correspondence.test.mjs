import {prepareSubmission,validEndpoint,submitMessage,receiptFileName} from '../assets/finlip-correspondence.mjs';
async function tests(){
 const passed=[];function check(n,v){if(!v)throw Error(n);passed.push(n);}
 const base={body:" A message ",permission:"private"};
 const p=prepareSubmission(base,"/example.html","correspondence","test");
 check("private payload",p.permission==="private"&&p.body==="A message"&&p.name===null&&p.email===null);
 check("anonymous",prepareSubmission({...base,permission:"anonymous"},"/","correspondence","t").permission==="anonymous");
 check("attributed",prepareSubmission({...base,permission:"attributed",name:"Name"},"/","correspondence","t").name==="Name");
 for(const [n,f,path,kind,token] of [["blank body",{...base,body:" "},"/","correspondence","t"],["attributed name missing",{...base,permission:"attributed"},"/","correspondence","t"],["article title missing",base,"/","article","t"],["bad email",{...base,email:"bad"},"/","correspondence","t"],["private URL",base,"/a.html?token=x","correspondence","t"],["missing token",base,"/","correspondence",""]]){let bad=false;try{prepareSubmission(f,path,kind,token)}catch{bad=true}check(n,bad);}
 check("article payload",prepareSubmission({...base,title:"Article"},"/","article","t").title==="Article");
 const endpoint="https://finlip.example.workers.dev/api/submissions";
 check("trusted endpoint",validEndpoint(endpoint));
 for(const v of ["http://finlip.example.workers.dev/api/submissions","https://evil.invalid/api/submissions","https://finlip.example.workers.dev.evil.invalid/api/submissions",endpoint+"?x=1"]){check("reject "+v,!validEndpoint(v));}
 let call;
 const receipt={received:true,conversationId:"12345678-1234-1234-1234-123456789abc",guestAccessToken:"a".repeat(64),expiresAt:"2099-01-01"};
 const result=await submitMessage(async(u,o)=>{call=o;return {status:201,json:async()=>receipt}},endpoint,p);
 check("valid receipt",result.guestAccessToken===receipt.guestAccessToken);
 check("download filename contains only short reference",receiptFileName(result)==="finlip-receipt-12345678.json"&&!receiptFileName(result).includes(result.guestAccessToken));
 let invalidFilename=false;try{receiptFileName({conversationId:"../../x"})}catch{invalidFilename=true}
 check("reject invalid filename reference",invalidFilename);
 check("privacy-conscious request",call.credentials==="omit"&&call.redirect==="error"&&call.referrerPolicy==="no-referrer"&&call.cache==="no-store");
 for(const [n,f] of [["server failure",async()=>({status:503})],["network failure",async()=>{throw Error("offline")}],["invalid receipt",async()=>({status:201,json:async()=>({received:true})})]]){let bad=false;try{await submitMessage(f,endpoint,p)}catch{bad=true}check(n,bad);}
 return passed;
}
const passed=await tests(); for(const p of passed) console.log('PASS '+p); console.log(passed.length+' checks passed');
