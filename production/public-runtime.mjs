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
const page=(title,content,scripts='')=>'<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="referrer" content="no-referrer"><title>'+esc(title)+' · FINLIP</title><style>body{font:16px/1.6 system-ui,sans-serif;max-width:800px;margin:auto;padding:20px;color:#20343a;background:#f6f9f8}main{background:#fff;padding:20px;border:1px solid #cfdbd8;border-radius:12px}a{color:#176c62}nav{display:flex;flex-wrap:wrap;gap:14px;margin:12px 0}input,textarea,button,select{font:inherit;max-width:100%;box-sizing:border-box;padding:9px;border:1px solid #b7c6c5;border-radius:7px}button{background:#176c62;color:white;cursor:pointer}button:disabled{opacity:.55;cursor:not-allowed}fieldset{border:1px solid #b7c6c5;border-radius:8px;min-width:0}p,article{overflow-wrap:anywhere}[hidden]{display:none!important}label{display:block;margin:6px 0}textarea,input[type=text],select{width:100%}.actions{display:flex;flex-wrap:wrap;gap:8px}article{border:1px solid #ccd7d6;border-radius:10px;padding:15px;margin:12px 0;white-space:pre-wrap}.notice{color:#50666b;font-size:.93rem}</style><header><a href="'+FINLIP+'/">FINLIP</a><nav><a href="/">Write to FINLIP</a><a href="/reader-correspondence.html">Open private conversation</a><a href="/public">Published correspondence</a></nav></header><main>'+content+'</main>'+scripts+'</html>';
function home(origin,sitekey,source,kind,cfg,identity,account){
 const article=kind==='article',heading=article?'Write for FINLIP':source==='/'?'Correspondence':'Comment on a FINLIP page';
 const context=source==='/'?'':'<p>About: <a href="'+FINLIP+esc(source)+'">'+esc(source)+'</a> · <a href="/public?source='+encodeURIComponent(source)+'">Read published comments about this page</a></p>';
 const next=(article?'/write':'/')+'?'+new URLSearchParams({account:'1',source});
 const guest=(article?'/write':'/')+(source==='/'?'':'?source='+encodeURIComponent(source));
 const choices=cfg?(account?'<p class="notice">Writing while signed in as '+esc(identity)+'. Your messages will be in <a href="/account">My correspondence</a>. <a href="'+esc(guest)+'">Write as a guest instead</a>.</p>':identity?'<p><a href="'+esc(next)+'">Write using your Lichess account</a> · <a href="/account">My correspondence</a>. You are currently writing as a guest.</p>':'<p><a href="/reader-login?return='+encodeURIComponent(next)+'">Sign in with Lichess</a> (optional) · <a href="/account">My correspondence</a></p>'):'';
 return page(heading,'<h1>'+heading+'</h1>'+context+choices+'<p>FINLIP is a two-way street. No account required. Your message arrives privately; you decide whether I may publish it.</p><p class="notice">'+(account?'You can return by signing in again. A backup receipt is optional.':'Save your private receipt to return to the conversation for up to 90 days.')+' Anyone with that receipt can read the conversation. Please avoid sending sensitive information. <a href="/privacy">Privacy and deletion</a>.</p><div data-finlip-correspondence-path="'+esc(source)+'" data-kind="'+kind+'" data-account-identity="'+(account?esc(identity):'')+'" data-endpoint="'+esc(origin)+'/api/submissions" data-sitekey="'+esc(sitekey)+'"></div><noscript>JavaScript is required to submit and receive a private receipt.</noscript><p><a href="/write">Contribute an article</a></p>','<script src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit"></script><script type="module" src="/assets/finlip-correspondence.mjs"></script>');
}
const privacy=page('Privacy','<h1>Correspondence privacy</h1><p>Messages, optional names and email addresses, and replies are stored in FINLIP\'s Cloudflare database. The owner reads and moderates them. Email addresses are never included in public correspondence. Cloudflare Turnstile processes browser signals to deter automated abuse; it does not receive the contents of your message through our verification request.</p><p>Keep your private receipt somewhere safe. The access token is not stored in plaintext, and the receipt expires after 90 days. Private correspondence may remain until deleted by the owner. To request deletion, write through your private conversation before your receipt expires, or use the general form if you no longer have the receipt. The owner may need to verify the request before deleting a private record.</p><p>Optional Lichess sign-in uses your verified Lichess account ID to retrieve conversations you submit while signed in. FINLIP does not request your email, games, messages, or account permissions from Lichess, and does not store its access token. Your chosen publication name is separate from your login. An optional contact email supplied with a signed-in message updates your contact address for your signed-in correspondence. A private session cookie expires after four hours. Guest submissions are not linked automatically to any account. You can request deletion through My correspondence; deleting your last signed-in conversation removes its stored account link.</p><p>Nothing is published automatically. If you choose anonymous or attributed publication, the owner may curate and approve a public copy. You can withdraw permission using your conversation receipt or signed-in conversation; published copies are removed from FINLIP when consent is withdrawn. Others may have copied material while it was public. You retain copyright in your submissions. Reasonable daily limits protect this free service; they do not require collection of IP addresses in the correspondence database.</p>');
const rdUuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
function rdAccountPage(identity,rows,offset,enabled){
 const out=rows.slice(0,50).map(r=>'<li><a href="/account?conversation='+esc(r.id)+'">'+esc(r.kind==='article'?'Article':'Conversation')+' '+esc(r.id.slice(0,8))+'</a> · '+esc(r.source_path)+' · '+esc(r.state)+' · '+esc(r.created_at)+'</li>').join('');
 const content='<h1>My correspondence</h1><p>Signed in as '+esc(identity)+'. Your Lichess ID is not automatically a public attribution. There are no reply notifications; check here occasionally for replies.</p><button type="button" id="reader-signout">Sign out of FINLIP</button><p id="reader-signout-status" role="status"></p><p>'+ (enabled?'<a href="/?account=1">New message</a> · <a href="/write?account=1">Contribute an article</a> · ':'')+'<a href="/reader-correspondence.html">Open a guest receipt</a></p>'+ (out?'<ul>'+out+'</ul>':'<p>No signed-in conversations on this page. Guest submissions will not appear here.</p>')+'<nav>'+(offset?'<a href="/account?offset='+Math.max(0,offset-50)+'">Previous</a>':'')+(rows.length>50?'<a href="/account?offset='+(offset+50)+'">Next</a>':'')+'</nav>';
 const r=html(page('My correspondence',content,'<script src="/assets/reader-account.js"></script>'));
 const h=new Headers(r.headers);h.set('X-Robots-Tag','noindex,nofollow');
 return new Response(r.body,{status:200,headers:h});
}
async function rdAccount(req,db,cfg,identity,enabled){
 if(!cfg)return response('Reader login is not configured.',503);
 if(!identity)return rdResult('Sign in with Lichess to access your private correspondence. Guest access remains available without an account.','/reader-login','Sign in with Lichess');
 const q=new URL(req.url).searchParams;
 if([...q.keys()].some(k=>!['conversation','offset'].includes(k))||q.getAll('conversation').length>1||q.getAll('offset').length>1||(q.has('conversation')&&q.has('offset'))|| (q.has('offset')&&!/^(0|[1-9][0-9]{0,5})$/.test(q.get('offset'))))return response('Invalid page.',400);
 try{
  if(q.has('conversation')){
   const cid=q.get('conversation');
   if(!rdUuid.test(cid)||!await db.prepare("SELECT c.id FROM conversations c JOIN reader_identities i ON i.reader_id=c.reader_id WHERE i.provider='lichess' AND i.subject=? AND c.id=?").bind(identity,cid).first())return response('Conversation not available.',404);
   return html(page('Private conversation','<h1>Private conversation</h1><p><a href="/account">Back to my correspondence</a></p><div data-finlip-guest-endpoint="'+esc(cfg.origin)+'" data-account-conversation="'+cid+'"></div>','<script type="module" src="/assets/finlip-guest.mjs"></script>'));
  }
  const offset=Number(q.get('offset')||0);
  const rows=await db.prepare("SELECT c.id,c.kind,c.source_path,c.state,c.created_at FROM conversations c JOIN reader_identities i ON i.reader_id=c.reader_id WHERE i.provider='lichess' AND i.subject=? ORDER BY c.created_at DESC,c.id LIMIT 51 OFFSET ?").bind(identity,offset).all();
  if(rows.success!==true||!Array.isArray(rows.results))return response('Could not load correspondence.',503);
  return rdAccountPage(identity,rows.results,offset,enabled);
 }catch{return response('Could not load correspondence.',503);}
}
const PUBLIC_LIST=page('Published correspondence','<h1>Published correspondence</h1><p>Only messages explicitly permitted and reviewed for publication are shown.</p><div id="publications" aria-live="polite">Loading…</div>','<script src="/assets/public-correspondence.js"></script>');
export default {async fetch(req,env){
 const u=new URL(req.url),origin=env.PUBLIC_ORIGIN,db=env.CORRESPONDENCE_DB;
 if(origin!=='https://finlip-correspondence.anupok.workers.dev'||u.origin!==origin||!db)return response('Correspondence is not configured.',503);
 // Private receipts stay available if new submissions are later paused.
 const enabled=env.PUBLIC_ENABLED==='true';
 const paths=String(env.PUBLIC_PATHS||'').split(',').map(p=>p.trim());
 if(!paths.includes('/')||paths.some(p=>!pathValid(p)))return response('Correspondence paths not configured.',503);
 if(!await prodDb(db))return response('Correspondence database is not configured.',503);
 const cfg=rdConfig(env,origin),identity=await rdIdentity(req,cfg);
 const p=u.pathname,common={DB:db,ALLOWED_ORIGIN:origin,TURNSTILE_HOSTNAME:u.hostname,TURNSTILE_SECRET:env.TURNSTILE_SECRET,PUBLIC_PATHS:paths.join(','),SUBMISSIONS_ENABLED:enabled&&keyValid(env.TURNSTILE_SITEKEY)&&keyValid(env.TURNSTILE_SECRET)?'true':'false',GUEST_ENABLED:'true',PUBLIC_CORRESPONDENCE_ENABLED:enabled?'true':'false'};
 if(p==='/reader-login')return rdStart(req,cfg,paths);
 if(p==='/reader-oauth-callback')return rdCallback(req,cfg,paths);
 if(p==='/reader-logout')return rdLogout(req,origin);
 if(p==='/account'&&req.method==='GET')return rdAccount(req,db,cfg,identity,enabled);
 if(req.method==='GET'){
  if(p==='/privacy'&&!u.search)return html(privacy);
  if(p==='/reader-correspondence.html'&&!u.search)return html(READER.replaceAll('__PUBLIC_ORIGIN__',origin).replace('<div id="reader"',cfg?'<p><a href="/account">My correspondence / Sign in with Lichess</a></p><div id="reader"':'<div id="reader"'));
  if(p==='/assets/reader-account.js'&&!u.search)return response(ACCOUNTJS,200,'text/javascript; charset=utf-8');
  if(p==='/assets/finlip-guest.mjs'&&!u.search)return response(GUESTJS,200,'text/javascript; charset=utf-8');
 }
 if(p.startsWith('/api/guest/conversations/')||p.startsWith('/api/reader/conversations/')){
  // Browser same-origin GET fetch may omit Origin; require same host and bearer receipt.
  if(req.method==='GET'&&!req.headers.has('Origin')){const h=new Headers(req.headers);h.set('Origin',origin);req=new Request(req,{headers:h});}
  return GUEST.worker.fetch(req,common,p.startsWith('/api/reader/')?identity:null);
 }
 // Owner API endpoints are never implemented on this origin.
 if(!enabled)return response('FINLIP correspondence is not open for submissions yet.',503);
 if(req.method==='GET'){
  if(p==='/'||p==='/write'){
   if([...u.searchParams.keys()].some(k=>!['source','account'].includes(k))||u.searchParams.getAll('source').length>1||u.searchParams.getAll('account').length>1||(u.searchParams.has('account')&&u.searchParams.get('account')!=='1'))return response('Invalid page.',400);
   const source=u.searchParams.get('source')||'/';
   if(!paths.includes(source)||!pathValid(source))return response('This page is not open for correspondence.',404);
   if(common.SUBMISSIONS_ENABLED!=='true')return response('Spam verification is not configured.',503);
   const account=u.searchParams.get('account')==='1';
   if(account&&!identity)return rdResult('Sign in before writing with your Lichess account.','/reader-login?return='+encodeURIComponent(p+'?'+new URLSearchParams({account:'1',source})),'Sign in with Lichess',401);
   return html(home(origin,env.TURNSTILE_SITEKEY,source,p==='/write'?'article':'correspondence',cfg,identity,account),200,true);
  }
  if(p==='/public')return html(PUBLIC_LIST);
  if(p==='/assets/finlip-correspondence.mjs'&&!u.search)return response(SUBJS,200,'text/javascript; charset=utf-8');
  if(p==='/assets/public-correspondence.js'&&!u.search)return response(PUBLICJS,200,'text/javascript; charset=utf-8');
 }
 if(p==='/api/submissions'){
  const mode=req.headers.get('X-Finlip-Reader');
  if(mode!==null&&(!identity||mode!=='account:'+identity))return response('Sign in again before submitting to your account.',401);
  return SUB.worker.fetch(req,common,mode!==null?identity:null);
 }
 if(p==='/api/public/correspondence'||p.startsWith('/api/public/correspondence/'))return PUBLIC.worker.fetch(req,common);
 return response('Not found.',404);
}};
