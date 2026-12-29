// Consent-filtered public correspondence projection. No private tables exposed.
const slug='[a-z0-9]+(?:-[a-z0-9]+)*';
const itemRoute=new RegExp('^/api/public/correspondence/('+slug+')$');
const listRoute='/api/public/correspondence';
async function publicRead(req,env,deps){
  const origin=req.headers.get('origin');
  const h={'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Vary':'Origin'};
  const reply=(status,body,extra={})=>deps.response(status,body,{...h,...extra});
  if(env.PUBLIC_CORRESPONDENCE_ENABLED!=='true'||!env.DB||typeof env.ALLOWED_ORIGIN!=='string'||!/^https:\/\/[a-z0-9.-]+$/.test(env.ALLOWED_ORIGIN))return reply(503,{error:'Public correspondence is not enabled.'});
  if(origin&&origin!==env.ALLOWED_ORIGIN)return reply(403,{error:'Origin not allowed.'});
  if(origin===env.ALLOWED_ORIGIN)h['Access-Control-Allow-Origin']=origin;
  let u;try{u=new URL(req.url);}catch{return reply(404,{error:'Not found.'});}
  const m=u.pathname.match(itemRoute),list=u.pathname===listRoute;
  if(u.protocol!=='https:'||(!m&&!list)||(m&&(m[1].length>100||u.search))||(list&&u.search&&!/^\?offset=(0|[1-9][0-9]{0,5})$/.test(u.search)))return reply(404,{error:'Not found.'});
  if(req.method==='OPTIONS'&&origin===env.ALLOWED_ORIGIN)return reply(204,null,{'Access-Control-Allow-Methods':'GET, OPTIONS','Access-Control-Max-Age':'300'});
  if(req.method!=='GET')return reply(405,{error:'Method not allowed.'},{Allow:'GET, OPTIONS'});
  try{
    // Explicit allowlist; never SELECT * or join private records.
    if(m){
      const row=await env.DB.prepare('SELECT slug,public_title,public_body,owner_response,published_at,attribution,kind,source_path FROM public_correspondence WHERE slug=?').bind(m[1]).first();
      if(!row)return reply(404,{error:'Publication not found.'});
      return reply(200,{publication:row});
    }
    const offset=Number(u.searchParams.get('offset')||0);
    const rows=await env.DB.prepare('SELECT slug,public_title,substr(public_body,1,280) AS excerpt,published_at,attribution,kind,source_path FROM public_correspondence ORDER BY published_at DESC,slug LIMIT 51 OFFSET ?').bind(offset).all();
    if(rows.success!==true||!Array.isArray(rows.results))return reply(503,{error:'Publications could not be retrieved.'});
    return reply(200,{publications:rows.results.slice(0,50),nextOffset:rows.results.length>50?offset+50:null});
  }catch{return reply(503,{error:'Publications could not be retrieved.'});}
}
export {publicRead};
export default {fetch(req,env){return publicRead(req,env,{response:(status,body,headers)=>new Response(body===null?null:JSON.stringify(body),{status,headers})});}};
