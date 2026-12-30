// Private guest correspondence API. Never enable until staging and abuse controls are verified.
import { readJson } from './submission-worker.mjs';
const id = '[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}';
const route = new RegExp('^/api/(?:guest|reader)/conversations/('+id+')(?:/(reply|messages/('+id+')/(consent|withdraw)))?$');
const receiptScope = "EXISTS (SELECT 1 FROM guest_access g WHERE g.conversation_id=c.id AND g.token_digest=? AND g.revoked_at IS NULL AND julianday(g.expires_at)>julianday('now'))";
async function digestToken(token){
  const b=new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token)));
  return Array.from(b,v=>v.toString(16).padStart(2,'0')).join('');
}
function fields(data,allowed){
  if(!data||typeof data!=='object'||Array.isArray(data)||Object.keys(data).some(k=>!allowed.includes(k)))throw Error('invalid');
  return (k,max,required=false)=>{
    const v=data[k];
    if(v==null&&!required)return null;
    if(typeof v!=='string'||v.length>max||v.includes('\0')||(required&&!v.trim()))throw Error('invalid');
    return v.trim()||null;
  };
}
function consent(data,field){
  const p=field('permission',20)||'private',name=field('name',120);
  if(!['private','anonymous','attributed'].includes(p)||(p==='attributed'&&!name))throw Error('invalid');
  return {permission:p,name};
}
async function guest(req,env,deps){
  const headers={'Content-Type':'application/json; charset=utf-8','Cache-Control':'private, no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','Vary':'Origin'};
  const reply=(status,body,extra={})=>deps.response(status,body,{...headers,...extra});
  if(env.GUEST_ENABLED!=='true'||!env.DB||typeof env.ALLOWED_ORIGIN!=='string'||!/^https:\/\/[a-z0-9.-]+$/.test(env.ALLOWED_ORIGIN))return reply(503,{error:'Guest conversations are not enabled.'});
  if(req.headers.get('origin')!==env.ALLOWED_ORIGIN)return reply(403,{error:'Origin not allowed.'});
  headers['Access-Control-Allow-Origin']=env.ALLOWED_ORIGIN;
  let u;try{u=new URL(req.url);}catch{return reply(404,{error:'Not found.'});}
  const m=u.pathname.match(route);
  if(!m||u.protocol!=='https:')return reply(404,{error:'Not found.'});
  const [,cid,action,mid,mutation]=m;
  const query=u.search;
  if((action&&query)||(!action&&query&&!/^\?offset=(0|[1-9][0-9]{0,5})$/.test(query)))return reply(404,{error:'Not found.'});
  const method=action?'POST':'GET';
  if(req.method==='OPTIONS')return reply(204,null,{'Access-Control-Allow-Methods':method+', OPTIONS','Access-Control-Allow-Headers':'Authorization, Content-Type','Access-Control-Max-Age':'300'});
  if(req.method!==method)return reply(405,{error:'Method not allowed.'},{'Allow':method+', OPTIONS'});
  const accountRoute=u.pathname.startsWith('/api/reader/');
  const subject=accountRoute?deps.readerSubject:null;
  const auth=req.headers.get('authorization')||'';
  if(accountRoute&&!subject)return reply(401,{error:'Sign in with Lichess to continue.'});
  const scope=accountRoute?"EXISTS (SELECT 1 FROM reader_identities i WHERE i.reader_id=c.reader_id AND i.provider='lichess' AND i.subject=?)":receiptScope;
  if(!accountRoute&&!/^Bearer [0-9a-f]{64}$/.test(auth))return reply(401,{error:'A valid private receipt is required.'});
  if(action&&!/^application\/json(?:\s*;|$)/i.test(req.headers.get('content-type')||''))return reply(415,{error:'JSON required.'});
  const db=env.DB;
  try{
    const digest=accountRoute?subject:await deps.digest(auth.slice(7)),now=deps.now();
    const conversation=await db.prepare("SELECT c.id,c.kind,c.source_path,c.state,c.created_at FROM conversations c WHERE c.id=? AND "+scope).bind(cid,digest).first();
    if(!conversation)return reply(404,{error:'Conversation not available. Check your private receipt.'});
    if(!action){
      const offset=Number(u.searchParams.get('offset')||0);
      const rows=await db.prepare("SELECT m.id,m.sender,m.body,m.title,m.permission,m.chosen_name,m.withdrawn_at,m.created_at,p.slug AS published_slug FROM messages m JOIN conversations c ON c.id=m.conversation_id LEFT JOIN publications p ON p.message_id=m.id WHERE c.id=? AND "+scope+" ORDER BY m.created_at,m.rowid LIMIT 51 OFFSET ?").bind(cid,digest,offset).all();
      if(rows.success!==true||!Array.isArray(rows.results))return reply(503,{error:'Conversation could not be retrieved.'});
      if(!await db.prepare("SELECT c.id FROM conversations c WHERE c.id=? AND "+scope).bind(cid,digest).first())return reply(404,{error:'Conversation not available. Check your private receipt.'});
      return reply(200,{conversation,messages:rows.results.slice(0,50),nextOffset:rows.results.length>50?offset+50:null});
    }
    let data;try{data=await deps.read(req);}catch{return reply(400,{error:'Invalid input.'});}
    let stmt;
    try{
      if(action==='reply'){
        const f=fields(data,['body','permission','name']),body=f('body',50000,true),{permission,name}=consent(data,f);
        // Recheck scope atomically with the mutation, including expiry and revocation.
        stmt=db.prepare("INSERT INTO messages(id,conversation_id,sender,body,permission,chosen_name) SELECT ?,c.id,'reader',?,?,? FROM conversations c WHERE c.id=? AND c.state<>'archived' AND "+scope).bind(deps.uuid(),body,permission,name,cid,digest);
      }else if(mutation==='consent'){
        const f=fields(data,['permission','name']),{permission,name}=consent(data,f);
        if(data.permission===undefined)throw Error('invalid');
        stmt=db.prepare("UPDATE messages SET permission=?,chosen_name=? WHERE id=? AND sender='reader' AND withdrawn_at IS NULL AND conversation_id=? AND EXISTS (SELECT 1 FROM conversations c WHERE c.id=messages.conversation_id AND "+scope+")").bind(permission,name,mid,cid,digest);
      }else if(mutation==='withdraw'){
        fields(data,['confirm']);if(data.confirm!==true)throw Error('invalid');
        // Withdrawal stops any new publication and the existing SQL trigger removes published copy.
        // It is not a deletion request; private records remain for correspondence.
        stmt=db.prepare("UPDATE messages SET permission='private',withdrawn_at=? WHERE id=? AND sender='reader' AND withdrawn_at IS NULL AND conversation_id=? AND EXISTS (SELECT 1 FROM conversations c WHERE c.id=messages.conversation_id AND "+scope+")").bind(now,mid,cid,digest);
      }else return reply(404,{error:'Not found.'});
    }catch{return reply(400,{error:'Check the submitted fields.'});}
    let result;try{result=await stmt.run();}catch{return reply(409,{error:'Change not applied; refresh and check the conversation.'});}
    if(result.success!==true)return reply(503,{error:'Change not confirmed.'});
    if(result.meta?.changes!==1)return reply(409,{error:'No change applied; refresh and check the conversation.'});
    return reply(200,{ok:true});
  }catch{return reply(503,{error:'The conversation request could not be completed.'});}
}
export { guest, digestToken };
export default {fetch(req,env,readerSubject=null){return guest(req,env,{readerSubject,read:readJson,digest:digestToken,now:()=>new Date().toISOString(),uuid:()=>crypto.randomUUID(),response:(status,body,headers)=>new Response(body===null?null:JSON.stringify(body),{status,headers})});}};
