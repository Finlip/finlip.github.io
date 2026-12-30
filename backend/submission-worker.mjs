// Initial guest submission API, disabled unless explicitly configured. No read/admin endpoints.
function validate(data,paths){
  const fail=()=>{throw Error("invalid");};
  if(!data||typeof data!=="object"||Array.isArray(data)||Object.keys(data).some(k=>!["body","title","name","email","permission","kind","sourcePath","turnstileToken"].includes(k)))fail();
  const field=(k,max,required=false)=>{let v=data[k];if(v==null){if(required)fail();return null;}if(typeof v!=="string")fail();v=v.trim();if(v.length>max||v.includes("\0")||(required&&!v))fail();return v||null;};
  const kind=data.kind===undefined?"correspondence":data.kind,permission=data.permission===undefined?"private":data.permission;
  if(!["correspondence","article"].includes(kind)||!["private","anonymous","attributed"].includes(permission))fail();
  const body=field("body",50000,true),title=field("title",300,kind==="article"),name=field("name",120,permission==="attributed"),email=field("email",254),sourcePath=field("sourcePath",200,true),turnstileToken=field("turnstileToken",2048,true);
  if(email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))fail();
  if(!/^\/(?:[a-z0-9_-]+\/)*(?:[a-z0-9_-]+\.html)?$/i.test(sourcePath)||!paths.includes(sourcePath))fail();
  return {kind,permission,body,title,name,email,sourcePath,turnstileToken};
}

async function readJson(req){
  const limit=262144,len=req.headers.get("content-length");
  if(len!==null&&(!/^\d+$/.test(len)||Number(len)>limit))throw Error("size");
  if(!req.body)throw Error("missing");
  const reader=req.body.getReader(),decoder=new TextDecoder("utf-8",{fatal:true});let total=0,text="";
  try{while(true){const {done,value}=await reader.read();if(done)break;total+=value.byteLength;if(total>limit){try{await reader.cancel();}catch{}throw Error("size");}text+=decoder.decode(value,{stream:true});}return JSON.parse(text+decoder.decode());}finally{reader.releaseLock();}
}

async function credentials(){
  const hex=a=>Array.from(a,b=>b.toString(16).padStart(2,"0")).join("");
  const token=hex(crypto.getRandomValues(new Uint8Array(32)));
  const digest=hex(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(token))));
  return {readerId:crypto.randomUUID(),conversationId:crypto.randomUUID(),messageId:crypto.randomUUID(),token,digest,expires:new Date(Date.now()+90*86400000).toISOString()};
}

async function handle(req,env,deps){
  const origin=req.headers.get("origin");
  const configured=typeof env.ALLOWED_ORIGIN==="string"&&/^https:\/\/[a-z0-9.-]+$/i.test(env.ALLOWED_ORIGIN)&&env.TURNSTILE_HOSTNAME===env.ALLOWED_ORIGIN.slice(8);
  const cors=configured&&origin===env.ALLOWED_ORIGIN;
  const headers={"Cache-Control":"no-store","Content-Type":"application/json; charset=utf-8","X-Content-Type-Options":"nosniff","Referrer-Policy":"no-referrer","Vary":"Origin"};
  if(cors)headers["Access-Control-Allow-Origin"]=origin;
  const reply=(status,body,extra={})=>deps.response(status,body,{...headers,...extra});
  if(!/^https?:\/\/[^/?#]+\/api\/submissions$/.test(req.url))return reply(404,{error:"Not found."});
  if(env.SUBMISSIONS_ENABLED!=="true"||!configured||!env.DB||!env.TURNSTILE_SECRET||typeof env.PUBLIC_PATHS!=="string"||!env.PUBLIC_PATHS.trim())return reply(503,{error:"Submissions are not available."});
  if(!cors)return reply(403,{error:"Origin not allowed."});
  if(req.method==="OPTIONS")return reply(204,null,{"Access-Control-Allow-Methods":"POST, OPTIONS","Access-Control-Allow-Headers":"Content-Type","Access-Control-Max-Age":"300"});
  if(req.method!=="POST")return reply(405,{error:"Method not allowed."},{"Allow":"POST, OPTIONS"});
  if(!/^application\/json(?:\s*;|$)/i.test(req.headers.get("content-type")||""))return reply(415,{error:"JSON required."});
  let s;
  try{s=validate(await deps.read(req),env.PUBLIC_PATHS.split(",").map(p=>p.trim()));}catch{return reply(400,{error:"Check submission fields and size."});}
  try{
    const verification=await deps.fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({secret:env.TURNSTILE_SECRET,response:s.turnstileToken})});
    if(!verification.ok)throw Error("verification unavailable");
    const v=await verification.json();
    if(v.success!==true||v.hostname!==env.TURNSTILE_HOSTNAME||v.action!=="finlip-submit")return reply(403,{error:"Please complete spam verification again."});
    const c=await deps.credentials(),db=env.DB;
    const identity=deps.readerSubject;
    const setup=identity?[
      db.prepare("INSERT INTO readers(id,contact_email,identity_confirmed_at) SELECT ?,?,CURRENT_TIMESTAMP WHERE NOT EXISTS (SELECT 1 FROM reader_identities WHERE provider='lichess' AND subject=?)").bind(c.readerId,s.email,identity),
      db.prepare("INSERT OR IGNORE INTO reader_identities(provider,subject,reader_id) VALUES ('lichess',?,?)").bind(identity,c.readerId),
      db.prepare("UPDATE readers SET contact_email=COALESCE(?,contact_email) WHERE id=(SELECT reader_id FROM reader_identities WHERE provider='lichess' AND subject=?)").bind(s.email,identity),
      db.prepare("INSERT INTO conversations(id,reader_id,kind,source_path) SELECT ?,reader_id,?,? FROM reader_identities WHERE provider='lichess' AND subject=?").bind(c.conversationId,s.kind,s.sourcePath,identity)
    ]:[
      db.prepare("INSERT INTO readers(id,contact_email) VALUES (?,?)").bind(c.readerId,s.email),
      db.prepare("INSERT INTO conversations(id,reader_id,kind,source_path) VALUES (?,?,?,?)").bind(c.conversationId,c.readerId,s.kind,s.sourcePath)];
    const results=await db.batch([...setup,
      db.prepare("INSERT INTO messages(id,conversation_id,sender,body,title,permission,chosen_name) VALUES (?,?,'reader',?,?,?,?)").bind(c.messageId,c.conversationId,s.body,s.title,s.permission,s.name),
      db.prepare("INSERT INTO guest_access(token_digest,conversation_id,expires_at) VALUES (?,?,?)").bind(c.digest,c.conversationId,c.expires)
    ]);
    if(!Array.isArray(results)||results.length!==setup.length+2||results.some(r=>r.success!==true))throw Error("write failed");
    return reply(201,{received:true,conversationId:c.conversationId,guestAccessToken:c.token,expiresAt:c.expires});
  }catch{return reply(503,{error:"Submission could not be confirmed. Please retain your text and try again later."});}
}
export {handle,validate,readJson};
export default {fetch(req,env,readerSubject=null){return handle(req,env,{readerSubject,read:readJson,fetch:globalThis.fetch.bind(globalThis),credentials,response:(status,body,headers)=>new Response(body===null?null:JSON.stringify(body),{status,headers})});}};
