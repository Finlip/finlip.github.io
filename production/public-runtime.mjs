// Public Worker: never imports the owner or Lichess session module.
const FINLIP='https://finlip.github.io';
const BASE={'Cache-Control':'no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY'};
const CSP="default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";
const WIDGET_CSP=CSP.replace("script-src 'self'","script-src 'self' https://challenges.cloudflare.com; frame-src https://challenges.cloudflare.com").replace("connect-src 'self'","connect-src 'self' https://challenges.cloudflare.com");
const response=(body,status=200,type='text/plain; charset=utf-8',extra={})=>new Response(body,{status,headers:{...BASE,'Content-Type':type,...extra}});
const html=(body,status=200,widget=false)=>response(body,status,'text/html; charset=utf-8',{'Content-Security-Policy':widget?WIDGET_CSP:CSP});
const esc=s=>s.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const pathValid=p=>typeof p==='string'&&p.length<=200&&/^\/(?:[a-z0-9_-]+\/)*(?:[a-z0-9_-]+\.html)?$/i.test(p);
const keyValid=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{16,128}$/.test(v)&&!/^[123]x/.test(v);
async function prodDb(db){
 try{return (await db.prepare("SELECT value FROM finlip_production_only WHERE key='purpose'").bind().first())?.value==='production-correspondence-v1';}catch{return false;}
}
const page=(title,content,scripts='')=>'<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="referrer" content="no-referrer"><title>'+esc(title)+' · FINLIP</title><style>body{font:16px/1.6 system-ui,sans-serif;max-width:800px;margin:auto;padding:20px;color:#20343a;background:#f6f9f8}main{background:#fff;padding:20px;border:1px solid #cfdbd8;border-radius:12px}a{color:#176c62}nav{display:flex;flex-wrap:wrap;gap:14px;margin:12px 0}input,textarea,button,select{font:inherit;max-width:100%;box-sizing:border-box;padding:9px;border:1px solid #b7c6c5;border-radius:7px}button{background:#176c62;color:white;cursor:pointer}button:disabled{opacity:.55;cursor:not-allowed}fieldset{border:1px solid #b7c6c5;border-radius:8px;min-width:0}p,article{overflow-wrap:anywhere}article{border:1px solid #ccd7d6;border-radius:10px;padding:15px;margin:12px 0;white-space:pre-wrap}.notice{color:#50666b;font-size:.93rem}</style><header><a href="'+FINLIP+'/">FINLIP</a><nav><a href="/">Write to FINLIP</a><a href="/reader-correspondence.html">Open private conversation</a><a href="/public">Published correspondence</a></nav></header><main>'+content+'</main>'+scripts+'</html>';
function home(origin,sitekey,source,kind){
 const article=kind==='article',heading=article?'Write for FINLIP':source==='/'?'Correspondence':'Comment on a FINLIP page';
 const context=source==='/'?'':'<p>About: <a href="'+FINLIP+esc(source)+'">'+esc(source)+'</a> · <a href="/public?source='+encodeURIComponent(source)+'">Read published comments about this page</a></p>';
 return page(heading,'<h1>'+heading+'</h1>'+context+'<p>FINLIP is a two-way street. No account required. Your message arrives privately; you decide whether I may publish it.</p><p class="notice">Save your private receipt to return to the conversation for up to 90 days. Anyone with that receipt can read the conversation. Please avoid sending sensitive information. <a href="/privacy">Privacy and deletion</a>.</p><div data-finlip-correspondence-path="'+esc(source)+'" data-kind="'+kind+'" data-endpoint="'+esc(origin)+'/api/submissions" data-sitekey="'+esc(sitekey)+'"></div><noscript>JavaScript is required to submit and receive a private receipt.</noscript><p><a href="/write">Contribute an article</a></p>','<script src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit"></script><script type="module" src="/assets/finlip-correspondence.mjs"></script>');
}
const privacy=page('Privacy','<h1>Correspondence privacy</h1><p>Messages, optional names and email addresses, and replies are stored in FINLIP\'s Cloudflare database. The owner reads and moderates them. Email addresses are never included in public correspondence. Cloudflare Turnstile processes browser signals to deter automated abuse; it does not receive the contents of your message through our verification request.</p><p>Keep your private receipt somewhere safe. The access token is not stored in plaintext, and the receipt expires after 90 days. Private correspondence may remain until deleted by the owner. To request deletion, write through your private conversation before your receipt expires, or use the general form if you no longer have the receipt. The owner may need to verify the request before deleting a private record.</p><p>Nothing is published automatically. If you choose anonymous or attributed publication, the owner may curate and approve a public copy. You can withdraw permission using your conversation receipt; published copies are removed from FINLIP when consent is withdrawn. Others may have copied material while it was public. You retain copyright in your submissions. Reasonable daily limits protect this free service; they do not require collection of IP addresses in the correspondence database.</p>');
const PUBLIC_LIST=page('Published correspondence','<h1>Published correspondence</h1><p>Only messages explicitly permitted and reviewed for publication are shown.</p><div id="publications" aria-live="polite">Loading…</div>','<script src="/assets/public-correspondence.js"></script>');
export default {async fetch(req,env){
 const u=new URL(req.url),origin=env.PUBLIC_ORIGIN,db=env.CORRESPONDENCE_DB;
 if(origin!=='https://finlip-correspondence.anupok.workers.dev'||u.origin!==origin||!db)return response('Correspondence is not configured.',503);
 // Private receipts stay available if new submissions are later paused.
 const enabled=env.PUBLIC_ENABLED==='true';
 const paths=String(env.PUBLIC_PATHS||'').split(',').map(p=>p.trim());
 if(!paths.includes('/')||paths.some(p=>!pathValid(p)))return response('Correspondence paths not configured.',503);
 if(!await prodDb(db))return response('Correspondence database is not configured.',503);
 const p=u.pathname,common={DB:db,ALLOWED_ORIGIN:origin,TURNSTILE_HOSTNAME:u.hostname,TURNSTILE_SECRET:env.TURNSTILE_SECRET,PUBLIC_PATHS:paths.join(','),SUBMISSIONS_ENABLED:enabled&&keyValid(env.TURNSTILE_SITEKEY)&&keyValid(env.TURNSTILE_SECRET)?'true':'false',GUEST_ENABLED:'true',PUBLIC_CORRESPONDENCE_ENABLED:enabled?'true':'false'};
 if(req.method==='GET'){
  if(p==='/privacy'&&!u.search)return html(privacy);
  if(p==='/reader-correspondence.html'&&!u.search)return html(READER.replaceAll('__PUBLIC_ORIGIN__',origin));
  if(p==='/assets/finlip-guest.mjs'&&!u.search)return response(GUESTJS,200,'text/javascript; charset=utf-8');
 }
 if(p.startsWith('/api/guest/conversations/')){
  // Browser same-origin GET fetch may omit Origin; require same host and bearer receipt.
  if(req.method==='GET'&&!req.headers.has('Origin')){const h=new Headers(req.headers);h.set('Origin',origin);req=new Request(req,{headers:h});}
  return GUEST.worker.fetch(req,common);
 }
 // Owner API endpoints are never implemented on this origin.
 if(!enabled)return response('FINLIP correspondence is not open for submissions yet.',503);
 if(req.method==='GET'){
  if(p==='/'||p==='/write'){
   if([...u.searchParams.keys()].some(k=>k!=='source')||u.searchParams.getAll('source').length>1)return response('Invalid page.',400);
   const source=u.searchParams.get('source')||'/';
   if(!paths.includes(source)||!pathValid(source))return response('This page is not open for correspondence.',404);
   if(common.SUBMISSIONS_ENABLED!=='true')return response('Spam verification is not configured.',503);
   return html(home(origin,env.TURNSTILE_SITEKEY,source,p==='/write'?'article':'correspondence'),200,true);
  }
  if(p==='/public')return html(PUBLIC_LIST);
  if(p==='/assets/finlip-correspondence.mjs'&&!u.search)return response(SUBJS,200,'text/javascript; charset=utf-8');
  if(p==='/assets/public-correspondence.js'&&!u.search)return response(PUBLICJS,200,'text/javascript; charset=utf-8');
 }
 if(p==='/api/submissions')return SUB.worker.fetch(req,common);
 if(p==='/api/public/correspondence'||p.startsWith('/api/public/correspondence/'))return PUBLIC.worker.fetch(req,common);
 return response('Not found.',404);
}};
