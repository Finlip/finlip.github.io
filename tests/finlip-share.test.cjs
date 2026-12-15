// Run from repository root: node tests/finlip-share.test.cjs
const fs = require('node:fs');
const path = require('node:path');
async function runTests(source) {
  const passed=[];
  function check(name,ok){if(!ok)throw Error(name);passed.push(name);}
  function node(tag="div"){
    return {tag,dataset:{},style:{},attrs:{},children:[],handlers:{},textContent:"",disabled:false,setAttribute(k,v){this.attrs[k]=v},append(...items){this.children.push(...items)},addEventListener(k,v){this.handlers[k]=v}};
  }
  function setup(opts={}){
    const root=node();root.dataset.finlipSharePath=opts.path??"/example.html";
    const events=[],copies=[],shares=[];
    const doc={title:"Test & title",readyState:"complete",querySelectorAll:()=>[root],createElement:node};
    const env={document:doc,location:{origin:opts.origin??"https://finlip.github.io"},navigator:{clipboard:{writeText:async v=>{if(opts.clipFail)throw Error("denied");copies.push(v)}}},goatcounter:{count:e=>{if(opts.analyticsFail)throw Error("blocked");events.push(e)}}};
    if(opts.native!==false)env.navigator.share=async v=>{if(opts.abort)throw {name:"AbortError"};if(opts.nativeFail)throw Error("failed");shares.push(v)};
    if(opts.noAnalytics)delete env.goatcounter;
    const run=()=>new Function("window","document",source)(env,doc);
    run();
    const find=label=>root.children[0]?.children.find(n=>n.textContent===label);
    const click=async label=>await find(label).handlers.click();
    return {root,events,copies,shares,find,click,run};
  }
  let x=setup();
  check("toolbar and accessible live status",x.root.children.length===2&&x.root.children[0].attrs["aria-label"]==="Share this page"&&x.root.children[1].attrs.role==="status");
  x.run();check("idempotent mounting",x.root.children.length===2);
  check("encoded links",x.find("WhatsApp").href.includes("Test%20%26%20title")&&x.find("Facebook").href.includes(encodeURIComponent("https://finlip.github.io/example.html")));
  check("safe new-window links",["WhatsApp","Facebook","LinkedIn","X"].every(c=>x.find(c).rel==="noopener noreferrer"));
  await x.click("Copy link");check("copy success",x.copies[0]==="https://finlip.github.io/example.html"&&x.events.at(-1).path==="share-copy-success-example.html"&&x.root.children[1].textContent==="Link copied.");
  await x.click("Share");check("native success",x.shares.length===1&&x.events.at(-1).path==="share-native-resolved-example.html");
  await x.click("WhatsApp");check("channel click event",x.events.at(-1).path==="share-whatsapp-click-example.html");
  check("privacy-limited event fields",x.events.every(e=>e.event===true&&e.no_session===true&&e.referrer===""&&e.path.startsWith("share-")&&!e.path.includes("?")));
  x=setup({abort:true});await x.click("Share");check("cancel without copy",x.copies.length===0&&x.events.at(-1).path==="share-native-cancelled-example.html");
  x=setup({nativeFail:true});await x.click("Share");check("native failure fallback",x.copies.length===1&&x.events.some(e=>e.path.includes("native-error")));
  x=setup({clipFail:true});await x.click("Copy link");check("manual copy fallback",x.root.children[1].textContent.includes("https://finlip.github.io/example.html")&&!x.events.some(e=>e.path.includes("copy-success")));
  x=setup({native:false});check("no unsupported native control",!x.find("Share")&&!!x.find("Copy link"));
  x=setup({origin:"http://localhost:8000"});await x.click("Copy link");check("no staging analytics",x.events.length===0&&x.copies.length===1);
  x=setup({analyticsFail:true});await x.click("Copy link");check("analytics failure nonblocking",x.copies.length===1);
  x=setup({noAnalytics:true});await x.click("Copy link");check("missing tracker nonblocking",x.copies.length===1);
  for(const path of ["/example.html?token=private","//evil.example","/../secret.html","/example.html#private","https://evil.example"]){check("reject "+path,setup({path}).root.children.length===0);}
  return passed;
}
runTests(fs.readFileSync(path.join(__dirname,'../assets/finlip-share.js'),'utf8')).then(passed=>{for(const name of passed)console.log('PASS '+name);console.log(passed.length+' checks passed');}).catch(error=>{console.error(error);process.exitCode=1;});
