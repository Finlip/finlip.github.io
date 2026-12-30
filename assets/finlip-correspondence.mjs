// FINLIP reader correspondence; disabled until backend and Turnstile are configured.
function prepareSubmission(fields,path,kind,token){
  if(typeof path!=="string"||!/^\/(?:[a-z0-9_-]+\/)*(?:[a-z0-9_-]+\.html)?$/i.test(path))throw Error("Invalid page.");
  const clean=k=>String(fields[k]??"").trim();
  const body=clean("body"),title=clean("title"),name=clean("name"),email=clean("email"),permission=clean("permission");
  if(!body||body.length>50000||body.includes("\0"))throw Error("Enter a message of up to 50,000 characters.");
  if(!["correspondence","article"].includes(kind)||!["private","anonymous","attributed"].includes(permission))throw Error("Choose a publication preference.");
  if((kind==="article"&&!title)||title.length>300)throw Error("Enter an article title of up to 300 characters.");
  if((permission==="attributed"&&!name)||name.length>120)throw Error("Enter your chosen name for attributed publication.");
  if(email&&(email.length>254||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)))throw Error("Enter a valid email address or leave it blank.");
  if([title,name,email].some(v=>v.includes("\0")))throw Error("Remove invalid characters.");
  if(typeof token!=="string"||!token||token.length>2048)throw Error("Complete spam verification.");
  return {body,title:title||null,name:name||null,email:email||null,permission,kind,sourcePath:path,turnstileToken:token};
}

function validEndpoint(v){return typeof v==="string"&&/^https:\/\/[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.workers\.dev\/api\/submissions$/.test(v);}

async function submitMessage(fetcher,endpoint,payload,account=false){
  if(!validEndpoint(endpoint))throw Error("Submissions are not configured.");
  const response=await fetcher(endpoint,{method:"POST",headers:{"Content-Type":"application/json",...(account?{"X-Finlip-Reader":"account:"+account}:{})},body:JSON.stringify(payload),credentials:account?"same-origin":"omit",cache:"no-store",redirect:"error",referrerPolicy:"no-referrer"});
  if(response.status===401&&account)throw Error("Your sign-in changed or expired. Copy your draft before signing in again.");
  if(response.status!==201)throw Error("Receipt not confirmed.");
  const r=await response.json();
  if(r.received!==true||typeof r.conversationId!=="string"||!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(r.conversationId)||typeof r.guestAccessToken!=="string"||!/^[0-9a-f]{64}$/.test(r.guestAccessToken)||!Number.isFinite(Date.parse(r.expiresAt)))throw Error("Receipt not confirmed.");
  return {conversationId:r.conversationId,guestAccessToken:r.guestAccessToken,expiresAt:r.expiresAt};
}

function receiptFileName(receipt){
  if(typeof receipt?.conversationId!=='string'||!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(receipt.conversationId))throw Error('Invalid receipt.');
  return 'finlip-receipt-'+receipt.conversationId.slice(0,8).toLowerCase()+'.json';
}

function mount(root,env){
  if(root.dataset.finlipCorrespondenceReady)return;
  root.dataset.finlipCorrespondenceReady="true";
  const account=root.dataset.accountIdentity||false;
  const doc=env.document,kind=root.dataset.kind||"correspondence",path=root.dataset.finlipCorrespondencePath,endpoint=root.dataset.endpoint||"",sitekey=root.dataset.sitekey||"";
  const el=(tag,text)=>{const n=doc.createElement(tag);if(text!==undefined)n.textContent=text;return n;};
  const form=el("form");form.autocomplete="off";form.method="post";
  form.addEventListener("submit",e=>e.preventDefault());
  form.style.cssText="display:grid;gap:.8rem;max-width:48rem";
  root.append(el("h2",kind==="article"?"Write for FINLIP":"Have something to say?"),el("p","All submissions initially arrive privately. I may take up to a week to check messages and cannot promise to read, acknowledge, reply to or publish every submission."));
  const inputs={};
  function field(key,label,tag,max,required=false,type){
    const l=el("label",label),n=el(tag);n.maxLength=max;n.required=required;
    n.style.cssText="display:block;width:100%;box-sizing:border-box;margin-top:.25rem;font:inherit";
    if(type)n.type=type;if(tag==="textarea")n.rows=6;
    l.append(n);form.append(l);inputs[key]=n;return n;
  }
  if(kind==="article")field("title","Article title","input",300,true,"text");
  field("body",kind==="article"?"Your article":"Your message","textarea",50000,true);
  field("name","Name or pseudonym (optional unless publishing with attribution)","input",120,false,"text");
  field("email",account?"Email (optional; updates your contact address for signed-in correspondence; never published)":"Email (optional, for correspondence; never published)","input",254,false,"email");
  const group=el("fieldset");group.append(el("legend","What may I do with your message?"));
  const radios=[];
  for(const [value,label] of [["private","Keep it private."],["anonymous","You may publish it anonymously."],["attributed","You may publish it with my chosen name."]]){
    const l=el("label"),r=el("input");r.type="radio";r.name="finlip-permission";r.value=value;r.checked=value==="private";
    l.style.cssText="display:block;margin:.4rem 0";l.append(r,doc.createTextNode(" "+label));group.append(l);radios.push(r);
    r.addEventListener("change",()=>{inputs.name.required=radios.some(x=>x.checked&&x.value==="attributed");});
  }
  form.append(group,el("p","Permission to publish is not a guarantee of publication. If you permit publication, avoid including identifying or sensitive details you would not want shared."));
  if(kind==="article")form.append(el("p","You retain copyright. Publication is subject to mutual agreement."));
  const challenge=el("div"),status=el("p"),button=el("button",kind==="article"?"Submit article":"Send message");
  button.type="submit";button.disabled=true;status.setAttribute("role","status");status.setAttribute("aria-live","polite");status.style.overflowWrap="anywhere";
  form.append(challenge,button,status);root.append(form);
  let token="",widget=null,busy=false,sent=false;
  if(!validEndpoint(endpoint)||!sitekey||!env.turnstile){status.textContent="Development preview — submissions are not enabled. Nothing is sent.";return;}
  function refresh(){button.disabled=busy||sent||!token;}
  function reset(){token="";refresh();try{if(widget!==null)env.turnstile.reset(widget);}catch{}}
  form.addEventListener("submit",async event=>{
    event.preventDefault();if(busy||sent||!token)return;
    let payload;try{payload=prepareSubmission({...Object.fromEntries(Object.entries(inputs).map(([k,n])=>[k,n.value])),permission:radios.find(r=>r.checked)?.value},path,kind,token);}catch(e){status.textContent=e.message;return;}
    busy=true;refresh();const controls=[...Object.values(inputs),...radios];controls.forEach(n=>n.disabled=true);
    status.textContent="Sending…";
    try{
      const receipt=await submitMessage(env.fetch.bind(env),endpoint,payload,account);
      sent=true;status.textContent="Thank you for writing to FINLIP. Your message has been received.";
      const box=el("div"),instruction=el("p",account?"Your conversation is saved to your Lichess reader account. You can also save this optional backup receipt; anyone with it can access the conversation until it expires.":"Save this private receipt before leaving this page. It is the key to your conversation. Do not share it. A downloaded receipt is an unencrypted file: keep it somewhere private.");
      const ref=el("strong","Conversation reference: "+receipt.conversationId.slice(0,8));
      const code=el("textarea");code.readOnly=true;code.rows=5;code.value=JSON.stringify(receipt,null,2);code.setAttribute("aria-label","Private conversation receipt");code.style.cssText="width:100%;box-sizing:border-box";
      const actions=el("div");actions.style.cssText="display:flex;flex-wrap:wrap;gap:.75rem;align-items:center;margin:.5rem 0";
      const copy=el("button","Copy private receipt");copy.type="button";
      const download=el("button","Download private receipt");download.type="button";
      const saveStatus=el("p","");saveStatus.setAttribute("role","status");saveStatus.setAttribute("aria-live","polite");
      copy.addEventListener("click",async()=>{try{await env.navigator.clipboard.writeText(code.value);saveStatus.textContent="Receipt copied. Save it somewhere private.";}catch{code.focus();code.select();saveStatus.textContent="Receipt selected. Copy it using your browser controls.";}});
      download.addEventListener("click",()=>{let url;try{url=env.URL.createObjectURL(new env.Blob([code.value],{type:"application/json"}));const a=el("a");a.href=url;a.download=receiptFileName(receipt);box.append(a);a.click();a.remove();saveStatus.textContent="Receipt download requested. Keep the file private.";}catch{saveStatus.textContent="Download unavailable. Copy the receipt instead.";}finally{if(url)env.setTimeout(()=>env.URL.revokeObjectURL(url),1000);}});
      const link=el('a',account?'Open my correspondence':'Open private correspondence');link.href=account?'/account?conversation='+receipt.conversationId:'/reader-correspondence.html';link.rel='noreferrer';link.target='_blank';
      actions.append(copy,download,link);box.append(ref,instruction,code,actions,saveStatus);root.append(box);
      form.reset();for(const n of Object.values(inputs))n.value="";inputs.name.required=false;
    }catch{status.textContent="Receipt not confirmed. Your message is still in the form. A retry after a connection failure may create a duplicate.";}
    finally{busy=false;reset();controls.forEach(n=>n.disabled=sent);}
  });
  try{widget=env.turnstile.render(challenge,{sitekey,action:"finlip-submit",callback:t=>{token=t;refresh();},"expired-callback":()=>{token="";refresh();},"error-callback":()=>{token="";refresh();status.textContent="Spam verification unavailable. Your text has not been sent.";}});}catch{status.textContent="Spam verification unavailable. Your text has not been sent.";}
}
export {prepareSubmission,validEndpoint,submitMessage,receiptFileName,mount};
if(typeof document!=='undefined'){const start=()=>document.querySelectorAll('[data-finlip-correspondence-path]').forEach(root=>mount(root,window));if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start,{once:true});else start();}
