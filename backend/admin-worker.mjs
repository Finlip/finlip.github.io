// Separate owner-only Worker. Requires direct Cloudflare Access authentication; never deploy as public admin.
import {readJson} from './submission-worker.mjs';
async function ownerAllowed(env,ctx){
  if(!ctx?.access||!env.OWNER_ACCESS_AUD||!env.OWNER_EMAIL||ctx.access.aud!==env.OWNER_ACCESS_AUD)return false;
  try{const identity=await ctx.access.getIdentity();return typeof identity?.email==="string"&&identity.email.toLowerCase()===env.OWNER_EMAIL.toLowerCase();}catch{return false;}
}

function moderationInput(data,allowed){
  if(!data||typeof data!=="object"||Array.isArray(data)||Object.keys(data).some(k=>!allowed.includes(k)))throw Error("invalid");
  return (key,max,required=true,trim=true)=>{let v=data[key];if(v==null&&!required)return null;if(typeof v!=="string"||v.includes("\0")||v.length>max||(!v.trim()&&required))throw Error("invalid");return trim?v.trim()||null:v;};
}

async function admin(req,env,ctx,deps){
  const headers={"Content-Type":"application/json; charset=utf-8","Cache-Control":"private, no-store","Referrer-Policy":"no-referrer","X-Content-Type-Options":"nosniff","X-Frame-Options":"DENY","Content-Security-Policy":"default-src 'none'; frame-ancestors 'none'"};
  const reply=(status,body)=>deps.response(status,body,headers);
  if(env.ADMIN_ENABLED!=="true"||!env.DB||!env.ADMIN_ORIGIN||!/^https:\/\/[a-z0-9.-]+$/.test(env.ADMIN_ORIGIN))return reply(503,{error:"Admin is disabled."});
  if(!await ownerAllowed(env,ctx))return reply(403,{error:"Access denied."});
  if(!req.url.startsWith(env.ADMIN_ORIGIN+"/"))return reply(403,{error:"Access denied."});
  const route=req.url.slice(env.ADMIN_ORIGIN.length);
  const db=env.DB, id="[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}";
  let match;
  try{
    if(req.method==="GET"&&(match=route.match(/^\/api\/admin\/inbox(?:\?offset=(0|[1-9][0-9]{0,5}))?$/))){
      const rows=await db.prepare("SELECT c.id,c.kind,c.source_path,c.state,c.created_at,(SELECT substr(m.body,1,200) FROM messages m WHERE m.conversation_id=c.id AND m.sender='reader' ORDER BY m.created_at DESC,m.id DESC LIMIT 1) AS preview FROM conversations c ORDER BY c.created_at DESC,c.id DESC LIMIT 50 OFFSET ?").bind(Number(match[1]||0)).all();
      return reply(200,{conversations:rows.results});
    }
    if(req.method==="GET"&&(match=route.match(new RegExp("^/api/admin/conversations/("+id+")(?:\\?offset=(0|[1-9][0-9]{0,5}))?$","i")))){
      const conversation=await db.prepare("SELECT c.id,c.kind,c.source_path,c.state,c.created_at,r.contact_email,r.email_verified_at,r.identity_confirmed_at FROM conversations c JOIN readers r ON r.id=c.reader_id WHERE c.id=?").bind(match[1]).first();
      if(!conversation)return reply(404,{error:"Not found."});
      const rows=await db.prepare("SELECT m.id,m.sender,m.body,m.title,m.permission,m.chosen_name,m.withdrawn_at,m.created_at,p.slug AS published_slug FROM messages m LEFT JOIN publications p ON p.message_id=m.id WHERE m.conversation_id=? ORDER BY m.created_at,m.id LIMIT 50 OFFSET ?").bind(match[1],Number(match[2]||0)).all();
      return reply(200,{conversation,messages:rows.results});
    }
    if(req.method!=="POST")return reply(404,{error:"Not found."});
    // Browser mutations require same-origin JSON; no CORS or header-based identity.
    if(req.headers.get("origin")!==env.ADMIN_ORIGIN||!/^application\/json(?:\s*;|$)/i.test(req.headers.get("content-type")||""))return reply(403,{error:"Invalid request origin or type."});
    let data;try{data=await deps.read(req);}catch{return reply(400,{error:"Invalid input."});}
    let stmt;
    try{
      if((match=route.match(new RegExp("^/api/admin/conversations/("+id+")/(reply|state|delete)$","i")))){
        const [,cid,action]=match;
        if(action==="reply"){
          const field=moderationInput(data,["body"]),body=field("body",50000);
          stmt=db.prepare("INSERT INTO messages(id,conversation_id,sender,body,permission) SELECT ?,id,'owner',?,'private' FROM conversations WHERE id=?").bind(deps.uuid(),body,cid);
        }else if(action==="state"){
          const field=moderationInput(data,["state"]),state=field("state",20);
          if(!["new","open","archived"].includes(state))throw Error("invalid");
          stmt=db.prepare("UPDATE conversations SET state=? WHERE id=?").bind(state,cid);
        }else{
          moderationInput(data,["confirm"]);
          if(data.confirm!==true)throw Error("invalid");
          stmt=db.prepare("DELETE FROM conversations WHERE id=?").bind(cid);
        }
      }else if((match=route.match(new RegExp("^/api/admin/messages/("+id+")/(publish|unpublish)$","i")))){
        const [,mid,action]=match;
        if(action==="unpublish"){
          moderationInput(data,[]);stmt=db.prepare("DELETE FROM publications WHERE message_id=?").bind(mid);
        }else{
          const field=moderationInput(data,["mode","slug","title","body","ownerResponse","expectedBody","expectedName","expectedTitle","reviewed"]);
          const mode=field("mode",20),slug=field("slug",100),title=field("title",300),body=field("body",50000),response=field("ownerResponse",50000,false),original=field("expectedBody",100000,true,false),name=field("expectedName",120,false,false),originalTitle=field("expectedTitle",300,false,false);
          if(!["anonymous","attributed"].includes(mode)||!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)||data.reviewed!==true||data.expectedName===undefined||data.expectedTitle===undefined)throw Error("invalid");
          // Atomic snapshot check; no publication if the reader revised or withdrew the message.
          stmt=db.prepare("INSERT INTO publications(slug,message_id,mode,public_title,public_body,owner_response) SELECT ?,m.id,?,?,?,? FROM messages m WHERE m.id=? AND m.sender='reader' AND m.withdrawn_at IS NULL AND m.permission=? AND m.body=? AND m.chosen_name IS ? AND m.title IS ?").bind(slug,mode,title,body,response,mid,mode,original,name,originalTitle);
        }
      }else return reply(404,{error:"Not found."});
    }catch{return reply(400,{error:"Invalid moderation input."});}
    let result;
    try{result=await stmt.run();}catch{return reply(409,{error:"Change not applied; refresh and check the current record."});}
    if(result.success!==true)return reply(503,{error:"Change not confirmed."});
    if(result.meta?.changes!==1)return reply(409,{error:"No change applied; refresh and check the current record."});
    return reply(200,{ok:true});
  }catch{return reply(503,{error:"Admin request could not be completed."});}
}
export {admin,ownerAllowed};
export default {fetch(req,env,ctx){return admin(req,env,ctx,{read:readJson,uuid:()=>crypto.randomUUID(),response:(status,body,headers)=>new Response(JSON.stringify(body),{status,headers})});}};
