// Reader UI. No credentials saved in storage, URLs or analytics.
const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
export function parseReceipt(text,now=Date.now()){
  if(typeof text!=='string'||text.length>2048)throw Error('Paste the complete private receipt.');
  let r;try{r=JSON.parse(text);}catch{throw Error('Paste the complete private receipt, including its braces.');}
  if(!r||typeof r!=='object'||typeof r.conversationId!=='string'||!uuid.test(r.conversationId)||typeof r.guestAccessToken!=='string'||! /^[a-f0-9]{64}$/.test(r.guestAccessToken)||typeof r.expiresAt!=='string'||!Number.isFinite(Date.parse(r.expiresAt)))throw Error('This receipt is invalid.');
  if(Date.parse(r.expiresAt)<=now)throw Error('This receipt has expired.');
  return {conversationId:r.conversationId,guestAccessToken:r.guestAccessToken,expiresAt:r.expiresAt};
}
export function validGuestEndpoint(v){return typeof v==='string'&&/^https:\/\/[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.workers\.dev$/.test(v);}
export async function guestRequest(fetcher,endpoint,receipt,action='',body,offset=0,signal){
  const account=receipt.account===true;
  if(!validGuestEndpoint(endpoint)||!uuid.test(receipt.conversationId)||(!account&&! /^[a-f0-9]{64}$/.test(receipt.guestAccessToken)))throw Error('Conversation service is not configured.');
  if(action&&!/^\/(?:reply|messages\/[a-f0-9-]{36}\/(?:consent|withdraw))$/.test(action))throw Error('Invalid action.');
  if(!Number.isInteger(offset)||offset<0||offset>999999)throw Error('Invalid page.');
  const url=endpoint+(account?'/api/reader/conversations/':'/api/guest/conversations/')+receipt.conversationId+(action||'?offset='+offset);
  const r=await fetcher(url,{method:action?'POST':'GET',headers:{...(account?{}:{'Authorization':'Bearer '+receipt.guestAccessToken}),...(action?{'Content-Type':'application/json'}:{})},...(action?{body:JSON.stringify(body)}:{}),credentials:account?'same-origin':'omit',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer',signal});
  if(!r.ok){if(r.status===401||r.status===404)throw Error(account?'Conversation unavailable. Sign in again or return to My correspondence.':'Conversation unavailable. Check your private receipt.');if(r.status===409)throw Error('Change not confirmed. Refresh the conversation before trying again.');throw Error('The request could not be confirmed. Your message has not been cleared.');}
  const data=await r.json();
  if(action){if(data?.ok!==true)throw Error('Change not confirmed.');return data;}
  if(data?.conversation?.id!==receipt.conversationId||!Array.isArray(data.messages)||data.messages.length>50||!['new','open','archived'].includes(data.conversation.state)||!(data.nextOffset===null||Number.isInteger(data.nextOffset)&&data.nextOffset===offset+50)||data.messages.some(m=>!m||!uuid.test(m.id)||!['reader','owner'].includes(m.sender)||typeof m.body!=='string'))throw Error('Invalid conversation response.');
  return data;
}
export async function readReceiptFile(file){
  if(!file||typeof file.text!=='function'||!Number.isFinite(file.size)||file.size<=0||file.size>2048)throw Error('Choose a private receipt file of up to 2 KB.');
  return parseReceipt(await file.text());
}
export function mount(root,env=window){
  if(root.dataset.mounted)return;root.dataset.mounted='true';
  const accountId=root.dataset.accountConversation||'';
  const d=env.document,endpoint=root.dataset.finlipGuestEndpoint||'',enabled=validGuestEndpoint(endpoint);
  const el=(tag,text,attrs={})=>{const n=d.createElement(tag);if(text!==undefined)n.textContent=text;for(const [k,v] of Object.entries(attrs))n.setAttribute(k,v);return n;};
  const label=(text,input)=>{const l=el('label',text);l.append(input);return l;};
  const button=(text,fn)=>{const b=el('button',text,{type:'button'});if(fn)b.addEventListener('click',fn);return b;};
  const status=el('p','',{class:'status',role:'status','aria-live':'polite'});
  const access=el('section'),form=el('form'),paste=el('textarea','',{rows:'5',maxlength:'2048',autocomplete:'off',spellcheck:'false',autocapitalize:'none',required:''});
  const open=el('button','Open conversation',{type:'submit'});
  const file=el('input',undefined,{type:'file',accept:'.json,application/json,text/plain'});
  form.append(label('Private receipt',paste),label('Or choose a saved receipt file (read locally, not uploaded)',file),open);access.append(el('h2','Open a conversation'),form);
  const view=el('section');view.hidden=true;
  const heading=el('h2','Conversation'),summary=el('p','',{class:'notice'}),messages=el('div');
  const controls=el('div',undefined,{class:'actions'}),more=button('Load more',()=>load(nextOffset,true)),refresh=button('Refresh',()=>load(0)),lock=button('Lock and clear',clear);
  controls.append(refresh,lock,more);if(accountId){lock.textContent='Return to my correspondence';lock.addEventListener('click',()=>env.location.assign('/account'));}more.hidden=true;
  const replyForm=el('form'),body=el('textarea','',{rows:'5',maxlength:'50000',required:''});
  const replyConsent=permissionControls('private',null,false),send=el('button','Send reply',{type:'submit'});
  replyForm.append(el('h3','Reply'),label('Your message',body),replyConsent.box,send);view.append(heading,summary,controls,messages,replyForm);
  root.append(access,view,status);
  let receipt=null,busy=false,generation=0,controller=null,nextOffset=null,fileVersion=0;
  function permissionControls(value,name,existing=true){
    const box=el('fieldset');box.append(el('legend','Publication permission'));
    const select=el('select');
    for(const [v,t] of [['private','Keep private'],['anonymous','May publish anonymously'],['attributed','May publish with my chosen name']])select.append(el('option',t,{value:v}));
    select.value=['private','anonymous','attributed'].includes(value)?value:'private';
    const chosen=el('input',undefined,{type:'text',maxlength:'120',autocomplete:'off'});
    chosen.value=name??'';
    const nameLabel=label('Chosen name',chosen),sync=()=>{nameLabel.hidden=select.value!=='attributed';chosen.required=select.value==='attributed';};
    select.addEventListener('change',sync);sync();
    box.append(label('Permission',select),nameLabel,el('p',existing?'Changing permission removes any published copy until it is reviewed again.':'Your reply arrives privately, even if you permit later publication.',{class:'notice'}));
    return {box,select,chosen,payload:()=>({permission:select.value,name:select.value==='attributed'?chosen.value.trim():null})};
  }
  function setBusy(v){busy=v;file.disabled=v||!enabled;for(const b of root.querySelectorAll('button'))if(b!==lock)b.disabled=v||!enabled;more.disabled=v||nextOffset===null||!enabled;}
  function clear(){generation++;fileVersion++;file.value='';controller?.abort();controller=null;receipt=null;busy=false;nextOffset=null;paste.value='';body.value='';replyConsent.select.value='private';replyConsent.chosen.value='';replyConsent.select.dispatchEvent(new env.Event('change'));messages.replaceChildren();summary.textContent='';view.hidden=true;access.hidden=!!accountId;more.hidden=true;status.textContent='Conversation locked. Your receipt and displayed messages have been cleared.';setBusy(false);}
  function render(data,append){
    if(!append)messages.replaceChildren();
    summary.textContent='Conversation reference: '+data.conversation.id.slice(0,8)+' · Status: '+data.conversation.state+(data.conversation.state==='archived'?' · This conversation is closed for new replies.':'');
    replyForm.hidden=data.conversation.state==='archived';
    for(const m of data.messages){
      const article=el('article',undefined,{class:m.sender==='owner'?'owner':'reader'});
      article.append(el('h3',m.sender==='owner'?'FINLIP':'You'),el('p',String(m.created_at??'')+' · Message '+m.id.slice(0,8),{class:'muted'}));
      if(m.title)article.append(el('strong',String(m.title)));
      article.append(el('p',m.body,{class:'message-body'}));
      if(m.sender==='reader'){
        article.append(el('p',m.withdrawn_at?'Publication permission withdrawn.':('Permission: '+String(m.permission??'private')+(m.published_slug?' · Published':'') ),{class:'notice'}));
        if(!m.withdrawn_at){
          const f=el('form'),p=permissionControls(m.permission,m.chosen_name),save=el('button','Update permission',{type:'submit'});
          const withdraw=button('Withdraw publication permission',()=>{
            if(!env.confirm('Withdraw publication permission for this message? Any public version will be removed. The private message will remain.'))return;
            mutate('/messages/'+m.id+'/withdraw',{confirm:true},'Publication permission withdrawn.');
          });
          f.append(p.box,save,withdraw);f.addEventListener('submit',e=>{e.preventDefault();mutate('/messages/'+m.id+'/consent',p.payload(),'Permission updated.');});article.append(f);
        }
      }
      messages.append(article);
    }
    nextOffset=data.nextOffset;more.hidden=nextOffset===null;more.disabled=nextOffset===null;
  }
  async function load(offset=0,append=false){
    if(!receipt||busy)return;const g=generation;controller=new env.AbortController();setBusy(true);status.textContent='Opening conversation…';
    try{const data=await guestRequest(env.fetch.bind(env),endpoint,receipt,'',undefined,offset,controller.signal);if(g!==generation)return;render(data,append);paste.value='';access.hidden=true;view.hidden=false;status.textContent='Conversation loaded.';}
    catch(e){if(g===generation){status.textContent=e.message;if(view.hidden)receipt=null;}}
    finally{if(g===generation)setBusy(false);}
  }
  async function mutate(action,payload,success){
    if(!receipt||busy)return;const g=generation;controller=new env.AbortController();setBusy(true);status.textContent='Saving…';
    try{await guestRequest(env.fetch.bind(env),endpoint,receipt,action,payload,0,controller.signal);if(g!==generation)return;if(action==='/reply'){body.value='';replyConsent.select.value='private';replyConsent.chosen.value='';replyConsent.select.dispatchEvent(new env.Event('change'));}setBusy(false);await load(0);if(g===generation&&status.textContent==='Conversation loaded.')status.textContent=success;}
    catch(e){if(g===generation)status.textContent=e.message;}
    finally{if(g===generation)setBusy(false);}
  }
  file.addEventListener('change',async()=>{if(!enabled||busy)return;const selected=file.files?.[0],v=++fileVersion,g=generation;if(!selected)return;
    try{const parsed=await readReceiptFile(selected);if(v!==fileVersion||g!==generation||busy)return;paste.value=JSON.stringify(parsed,null,2);status.textContent='Receipt loaded locally. Conversation reference: '+parsed.conversationId.slice(0,8)+'. Select Open conversation.';}
    catch(e){if(v===fileVersion&&g===generation)status.textContent=e.message;}
    finally{if(v===fileVersion)file.value='';}
  });
  form.addEventListener('submit',e=>{e.preventDefault();if(!enabled||busy)return;try{receipt=parseReceipt(paste.value);}catch(e){status.textContent=e.message;return;}load(0);});
  replyForm.addEventListener('submit',e=>{e.preventDefault();if(!body.value.trim())return;mutate('/reply',{body:body.value.trim(),...replyConsent.payload()},'Reply received.');});
  env.addEventListener('pagehide',clear);
  setBusy(false);
  if(accountId&&enabled&&uuid.test(accountId)){access.hidden=true;receipt={conversationId:accountId,account:true};load(0);}
  if(!enabled){paste.disabled=true;status.textContent='Development preview. The private conversation service is not enabled. Do not paste a real receipt.';}
}
if(typeof document!=='undefined'){const start=()=>document.querySelectorAll('[data-finlip-guest-endpoint]').forEach(n=>mount(n));if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start,{once:true});else start();}
