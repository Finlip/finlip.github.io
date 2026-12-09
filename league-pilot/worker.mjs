// FINLIP Pilot 0. Independent of the public site. No passwords or embedded tokens.
const USERS=["finlip","miladlouak0"], H=3600000, DAY=24*H, MIN=60000;
const COOKIE="__Host-finlip_pilot", FLOW="__Host-finlip_flow";
const CLIENT="finlip-league-pilot", LICHESS="https://lichess.org";
const rand=()=>Array.from(crypto.getRandomValues(new Uint8Array(32)),x=>x.toString(16).padStart(2,"0")).join("");
const esc=x=>String(x??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const assert=(x,m)=>{if(!x)throw new Error(m)};
const cookie=(r,k)=>r.headers.get("Cookie")?.split(";").map(x=>x.trim()).find(x=>x.startsWith(k+"="))?.slice(k.length+1)||"";
const setCookie=(k,v,n)=>k+"="+v+"; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age="+n;
const headers={"Cache-Control":"no-store","Referrer-Policy":"no-referrer","X-Content-Type-Options":"nosniff","X-Frame-Options":"DENY","Content-Security-Policy":"default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'"};
const html=(s,status=200)=>new Response(s,{status,headers:{...headers,"Content-Type":"text/html; charset=utf-8"}});
const redirect=(to,cookies=[])=>{const h=new Headers({...headers,Location:to});for(const c of cookies)h.append("Set-Cookie",c);return new Response(null,{status:303,headers:h})};
const fresh=()=>({joined:{},start:null,closed:null,fixtures:[],backoff:0});
const newFixture=(id,w,b)=>({id,white:w,black:b,proposal:null,scheduled:null,options:[],votes:{},ready:{},game:null,pending:false,result:null,history:[],note:""});
const fixtureConflict=(s,f,t)=>s.fixtures.some(g=>g.id!==f.id&&!g.result&&[g.scheduled,g.proposal?.time,...g.options].some(x=>Number.isFinite(x)&&Math.abs(t-x)<3*H));
function makeOptions(s,f){
  // Pilot only: three UTC dates and three clock times, with three-hour buffers.
  const midnight=Math.floor(s.start/DAY)*DAY, slots=[], dates=new Set(), hours=new Set();
  for(let d=4;d<=6;d++){
    const candidates=[6,12,18,9,15,21,3,0].map(h=>({h,t:midnight+d*DAY+h*H}));
    const pick=candidates.find(({h,t})=>t>=s.start+84*H&&t<s.start+7*DAY-3*H&&!hours.has(h)&&!dates.has(Math.floor(t/DAY))&&!fixtureConflict(s,f,t));
    if(pick){slots.push(pick.t);dates.add(Math.floor(pick.t/DAY));hours.add(pick.h)}
  }
  // Late UTC starts can make day 4 unusable at early hours; try all remaining hours.
  if(slots.length!==3)return [];
  return slots;
}
function match(f){return f.options.find(t=>USERS.every(u=>(f.votes[u]||[]).includes(t)))}
function finish(f,w,b,why,now){f.result={white:w,black:b,why,at:now};f.pending=false;f.proposal=null}
function tick(s,now){
  if(!s.start||s.closed)return;
  for(const f of s.fixtures){
    if(f.result||f.game||f.pending)continue;
    if(!f.scheduled&&now>=s.start+2*DAY&&f.options.length===0){
      f.options=makeOptions(s,f);if(!f.options.length)f.note="No valid set of three slots; manual mutual scheduling remains available.";
    }
    if(f.scheduled&&now>f.scheduled+15*MIN){
      const w=!!f.ready[f.white],b=!!f.ready[f.black];
      if(!w||!b){finish(f,w?1:0,b?1:0,"Attendance adjudication",now);continue}
      f.note="Both checked in but no verified game started. Reschedule by mutual agreement; no automatic blame.";
    }
    if(now>=s.start+7*DAY){
      if(f.scheduled){if(f.ready[f.white]&&f.ready[f.black]){f.note="Technical/attendance exception: no verified game; unresolved for pilot review.";continue}}
      else if(f.options.length===3){
        const w=!!f.votes[f.white]?.length,b=!!f.votes[f.black]?.length;
        if(w&&b)finish(f,.5,.5,"No common automatic option",now);
        else finish(f,w?1:0,b?1:0,"Automatic selection adjudication",now);
      }else f.note="Scheduling exception: no automatic options; unresolved for pilot review.";
    }
  }
  if(s.fixtures.length===2&&s.fixtures.every(f=>f.result))s.closed=now;
}
function validateGame(f,g){
  if(g.id!==f.game?.id||g.variant!=="antichess"||g.rated!==true||g.clock?.initial!==900||g.clock?.increment!==15||
     g.players?.white?.user?.id?.toLowerCase()!==f.white||g.players?.black?.user?.id?.toLowerCase()!==f.black)return "mismatch";
  if(["created","started"].includes(g.status))return "ongoing";
  if(["aborted","noStart"].includes(g.status))return "aborted";
  if(!["mate","resign","stalemate","timeout","draw","outoftime","variantEnd","cheat","unknownFinish"].includes(g.status))return "unknown";
  if(g.winner==="white")return [1,0];
  if(g.winner==="black")return [0,1];
  return ["draw","stalemate"].includes(g.status)?[.5,.5]:"unknown";
}
async function api(path,token,body){
  const h={Accept:"application/json","User-Agent":"FINLIP-Antichess-League/0.1 (https://finlip.github.io/antichess-league-2027.html)"};
  if(token)h.Authorization="Bearer "+token;
  return fetch(LICHESS+path,{method:body===undefined?"GET":"POST",headers:h,body:body===undefined?undefined:new URLSearchParams(body),signal:AbortSignal.timeout(12000),redirect:"manual"});
}
function page(s,u,notice="",csrf=""){
  const date=t=>t?'<time datetime="'+new Date(t).toISOString()+'">'+esc(new Date(t).toISOString().replace("T"," ").slice(0,16))+" UTC</time>":"Not set";
  const btn=(action,id,label,extra="")=>'<form method="post" action="/action"><input type="hidden" name="action" value="'+action+'"><input type="hidden" name="id" value="'+esc(id)+'">'+extra+'<button>'+esc(label)+'</button></form>';
  let body='<p class="small">Private functional test · Two games · Rated 15+15 antichess · Not part of the official league.</p>';
  if(notice)body+='<p class="notice">'+esc(notice)+'</p>';
  if(!u)body+='<p>Only the two invited Lichess accounts can access the pilot.</p><a class="button" href="/login">Sign in with Lichess</a>';
  else{
    body+='<div class="row"><strong>'+esc(u)+'</strong>'+btn("logout","","Sign out")+'</div><section><h2>Registration</h2>'+USERS.map(p=>'<div class="row"><span>'+esc(p)+'</span><strong>'+(s.joined[p]?"Joined":"Not joined")+'</strong></div>').join("");
    if(!s.joined[u])body+=btn("join","","Join Pilot 0");
    if(!s.start)body+='<p>The seven-day pilot starts when both players join.</p>';
    else body+='<p>Started: '+date(s.start)+'<br>Automatic options: '+date(s.start+2*DAY)+'<br>Selection closes: '+date(s.start+3*DAY)+'<br>Playing deadline: '+date(s.start+7*DAY)+'</p>';
    body+='</section>';
    if(s.start){
      body+='<section><h2>'+(s.closed?"Final standings":"Standings")+'</h2><table><tr><th>Player</th><th>Completed</th><th>Points</th></tr>'+USERS.map(p=>'<tr><td>'+esc(p)+'</td><td>'+s.fixtures.filter(f=>f.result).length+'/2</td><td>'+s.fixtures.reduce((a,f)=>a+(f.result?(p===f.white?f.result.white:f.result.black):0),0)+'</td></tr>').join("")+'</table></section>';
      for(const f of s.fixtures){
        const now=Date.now(), opp=u===f.white?f.black:f.white;
        body+='<section><h2>Fixture '+f.id+' · You play '+(u===f.white?"White ♔":"Black ♚")+'</h2><p>Opponent: '+esc(opp)+'</p>';
        if(f.result){body+='<p><strong>'+f.result.white+' – '+f.result.black+' (White – Black)</strong><br>'+esc(f.result.why)+'</p>';if(f.game)body+='<a href="https://lichess.org/'+esc(f.game.id)+'">View game on Lichess</a>';body+='</section>';continue}
        if(f.note)body+='<p class="notice">'+esc(f.note)+'</p>';
        body+='<p>Agreed time: '+date(f.scheduled)+'</p>';
        if(f.pending)body+='<p>Challenge creation outcome uncertain. No duplicate challenge will be issued. This needs pilot review.</p>';
        if(f.game){
          body+='<p>Tracked Lichess challenge/game: <a href="https://lichess.org/'+esc(f.game.id)+'" target="_blank" rel="noopener noreferrer">'+esc(f.game.id)+'</a></p><p>Open it on Lichess to play (or accept if needed). Result checking runs automatically.</p>';
          if(f.game.by===u&&!f.game.seen&&!f.game.accepted)body+=btn("cancel",f.id,"Cancel unaccepted challenge");
        }
        if(!f.game&&!f.pending&&now<s.start+7*DAY){
          if(f.proposal){body+='<p>Proposed by '+esc(f.proposal.by)+': '+date(f.proposal.time)+'</p>';if(f.proposal.by!==u)body+=btn("accept",f.id,"Accept proposed time");}
          body+='<form method="post" action="/action" onsubmit="const t=this.querySelector(\'input[type=datetime-local]\');this.elements.when.value=new Date(t.value).toISOString()"><input type="hidden" name="action" value="propose"><input type="hidden" name="id" value="'+f.id+'"><input type="hidden" name="when"><label>Propose / counter-propose / reschedule (your local time)<input type="datetime-local" required></label><button>Propose time</button></form>';
          if(!f.scheduled&&f.options.length&&now<s.start+3*DAY){body+='<form method="post" action="/action"><input type="hidden" name="action" value="vote"><input type="hidden" name="id" value="'+f.id+'"><p>Choose at least one automatic option:</p>'+f.options.map(t=>'<label class="option"><input type="checkbox" name="slot" value="'+t+'" '+((f.votes[u]||[]).includes(t)?"checked":"")+'> '+date(t)+'</label>').join("")+'<button>Save choices</button></form>'}
          if(f.scheduled&&now>=f.scheduled-10*MIN&&now<=f.scheduled+15*MIN){body+='<p>Check-in: '+USERS.map(p=>esc(p)+": "+(f.ready[p]?"ready":"not ready")).join(" · ")+'</p>';if(!f.ready[u])body+=btn("ready",f.id,"I am ready — allow this game to start");if(USERS.every(p=>f.ready[p]))body+=btn("challenge",f.id,"Create rated 15+15 challenge")}
        }
        body+='</section>';
      }
      body+='<p><a class="button" href="/">Refresh status</a></p>';
    }
  }
  if(u&&csrf)body=body.replaceAll('<input type="hidden" name="action"','<input type="hidden" name="csrf" value="'+esc(csrf)+'"><input type="hidden" name="action"');
  return '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>FINLIP · Antichess Pilot 0</title><style>:root{color-scheme:light dark}body{font:16px/1.55 system-ui,sans-serif;margin:0;padding:20px;background:Canvas;color:CanvasText}main{max-width:700px;margin:auto}section{border:1px solid GrayText;border-radius:12px;padding:16px;margin:16px 0}h1{font-size:28px;line-height:1.15}h2{font-size:20px;margin:0 0 10px}.small{opacity:.75;font-size:14px}.row{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap}form{margin:10px 0}button,.button{font:inherit;display:inline-block;border:1px solid GrayText;border-radius:7px;background:ButtonFace;color:ButtonText;padding:10px 14px;text-decoration:none;cursor:pointer}input[type=datetime-local]{display:block;font:inherit;max-width:100%;padding:10px;margin:6px 0}.option{display:block;padding:10px 0}.notice{border-left:4px solid #bb8b34;padding:8px 12px}table{width:100%;border-collapse:collapse}td,th{text-align:left;border-bottom:1px solid GrayText;padding:7px}time{white-space:normal}</style></head><body><main><p><a href="https://finlip.github.io/">FINLIP</a></p><h1>Antichess League · Pilot 0</h1>'+body+'</main><script>document.querySelectorAll("time").forEach(t=>{const d=new Date(t.dateTime);t.textContent=d.toLocaleString([],{dateStyle:"medium",timeStyle:"short"})+" (local)";t.title=d.toISOString()});</script></body></html>';
}
export class Pilot{
  constructor(state,env){this.store=state.storage;this.env=env;this.queue=Promise.resolve()}
  serial(fn){const p=this.queue.then(fn,fn);this.queue=p.catch(()=>{});return p}
  async fetch(r){return this.serial(()=>this.handle(r))}
  async alarm(){return this.serial(async()=>{const s=await this.store.get("pilot")||fresh();await this.cleanup();if(!s.closed&&s.start&&Date.now()<s.start+8*DAY)await this.sync(s);tick(s,Date.now());await this.save(s)})}
  async cleanup(){const now=Date.now();for(const prefix of ["flow:","session:"]){const entries=await this.store.list({prefix});for(const [key,v] of entries)if(v.expires<=now)await this.store.delete(key)}}
  async wakeBy(t){const next=await this.store.getAlarm();if(next===null||next<=Date.now()||next>t)await this.store.setAlarm(t)}
  async save(s){await this.store.put("pilot",s);const now=Date.now(),end=s.start+7*DAY;if(s.start&&!s.closed&&(now<end||s.fixtures.some(f=>f.game&&!f.result&&now<end+DAY))){await this.wakeBy(now+2*MIN);return}let expiry=Infinity;for(const prefix of ["flow:","session:"]){for(const v of (await this.store.list({prefix})).values())expiry=Math.min(expiry,v.expires)}if(Number.isFinite(expiry))await this.wakeBy(Math.max(now+1000,expiry));else await this.store.deleteAlarm()}
  async sync(s){
    if(Date.now()<s.backoff)return;
    for(const f of s.fixtures){
      if(!f.game||f.result)continue;
      try{
        const r=await api("/game/export/"+f.game.id+"?moves=false&clocks=false");
        if(r.status===429){s.backoff=Date.now()+2*MIN;f.note="Lichess API rate limit (HTTP 429). Retrying automatically after a pause.";return}
        if(r.status===404){if(!f.game.accepted&&Date.now()>f.game.created+2*MIN)f.note="Challenge may have expired. The pilot will not create a duplicate without confirmed cancellation.";continue}
        if(!r.ok){f.note="Lichess result lookup temporarily unavailable (HTTP "+r.status+"). Retrying automatically.";continue}
        let g;try{g=await r.json()}catch{f.note="Lichess returned a non-JSON game response (HTTP "+r.status+"). Retrying automatically.";continue}const v=validateGame(f,g);
        if(v==="mismatch"||v==="unknown"){f.note="Unexpected game data: no result accepted. Pilot review required.";f.game.seen=true;continue}
        f.game.seen=true;
        if(v==="ongoing"){f.note="Verified game in progress.";continue}
        if(v==="aborted"){f.history.push({id:f.game.id,status:"aborted"});f.game=null;f.note="Aborted game not counted; arrange a replacement.";continue}
        if(Array.isArray(v)){finish(f,v[0],v[1],"Verified Lichess result",Date.now());f.note=""}
      }catch(e){f.note="Lichess result lookup temporarily unavailable ("+(e?.name==="TimeoutError"||e?.name==="AbortError"?"request timeout":"network/runtime error") +"). Retrying automatically.";console.warn("Pilot game export failed",f.game.id,e?.name,String(e?.message||"").slice(0,200))}
    }
  }
  async handle(r){
    const url=new URL(r.url),now=Date.now();
    if(url.pathname==="/health")return new Response("FINLIP Pilot 0",{headers});
    const s=await this.store.get("pilot")||fresh(), sid=cookie(r,COOKIE);
    let session=/^[a-f0-9]{64}$/.test(sid)?await this.store.get("session:"+sid):null;
    if(session&&session.expires<now){await this.store.delete("session:"+sid);session=null}
    if(session&&!session.csrf){session.csrf=rand();await this.store.put("session:"+sid,session)}
    const u=session?.user;
    if(r.method==="GET"&&url.pathname==="/login"){
      const verifier=rand(),state=rand(),flow=rand(),digest=new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(verifier)));
      const challenge=btoa(String.fromCharCode(...digest)).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
      await this.cleanup();await this.store.put("flow:"+flow,{verifier,state,expires:now+10*MIN});await this.wakeBy(now+10*MIN);
      const q=new URLSearchParams({response_type:"code",client_id:CLIENT,redirect_uri:url.origin+"/callback",scope:"challenge:write",state,code_challenge:challenge,code_challenge_method:"S256"});
      return redirect(LICHESS+"/oauth?"+q,[setCookie(FLOW,flow,600)]);
    }
    if(r.method==="GET"&&url.pathname==="/callback"){
      try{
        const key=cookie(r,FLOW);assert(/^[a-f0-9]{64}$/.test(key),"Sign-in session missing. Try again.");
        const flow=await this.store.get("flow:"+key);await this.store.delete("flow:"+key);
        assert(flow&&flow.expires>=now&&flow.state===url.searchParams.get("state"),"Invalid or expired sign-in. Try again.");
        const code=url.searchParams.get("code");assert(code,"Lichess sign-in was not completed.");
        const tokenResponse=await api("/api/token",null,{grant_type:"authorization_code",code,client_id:CLIENT,redirect_uri:url.origin+"/callback",code_verifier:flow.verifier});
        assert(tokenResponse.ok,"Lichess token exchange failed. Try again.");
        const token=(await tokenResponse.json()).access_token;assert(typeof token==="string","Lichess token missing.");
        const accountResponse=await api("/api/account",token);assert(accountResponse.ok,"Could not verify Lichess identity.");
        const account=await accountResponse.json(),user=String(account.id||"").toLowerCase();assert(USERS.includes(user),"This account is not invited to Pilot 0.");
        const id=rand();await this.store.put("session:"+id,{user,token,csrf:rand(),expires:now+8*DAY});if(session)await this.store.delete("session:"+sid);await this.wakeBy(now+8*DAY);
        return redirect("/",[setCookie(FLOW,"",0),setCookie(COOKIE,id,8*86400)]);
      }catch(e){return html(page(s,null,e.message),400)}
    }
    if(r.method==="GET"&&url.pathname==="/"){if(u){tick(s,now);await this.save(s)}return html(page(s,u,"",session?.csrf))}
    if(r.method!=="POST"||url.pathname!=="/action")return html("Not found",404);
    if(!u)return html(page(s,null,"Your sign-in session is missing or expired. Sign in again."),403);
    const origin=r.headers.get("Origin");
    if(origin&&origin!=="null"&&origin!==url.origin)return html(page(s,u,"Cross-site submission rejected. Reopen the pilot homepage.",session.csrf),403);
    try{
      const data=await r.formData(),action=data.get("action");
      assert(typeof data.get("csrf")==="string"&&data.get("csrf")===session.csrf,"Form security token missing or expired. Reopen the pilot homepage and try again.");
      if(action==="logout"){await this.store.delete("session:"+sid);return redirect("/",[setCookie(COOKIE,"",0)])}
      tick(s,now);
      if(action==="join"){
        if(!s.joined[u])s.joined[u]=now;
        if(!s.start&&USERS.every(p=>s.joined[p])){s.start=now;s.fixtures=[newFixture("1",USERS[0],USERS[1]),newFixture("2",USERS[1],USERS[0])]}
      }else{
        assert(s.start&&!s.closed&&s.joined[u],"Pilot is not active.");
        const f=s.fixtures.find(g=>g.id===data.get("id"));
        assert(f&&!f.result,"Fixture is not open.");
        const opp=u===f.white?f.black:f.white;
        if(action==="cancel"){
          assert(f.game&&f.game.by===u&&!f.game.seen&&!f.game.accepted&&!f.pending,"Only the creator may cancel an unaccepted challenge.");
          assert(now>=s.backoff,"Lichess rate limit: try again later.");
          const c=await api("/api/challenge/"+f.game.id+"/cancel",session.token,{});
          if(c.status===429)s.backoff=now+2*MIN;
          assert(c.ok,"Cancellation not confirmed. No replacement created.");
          // Only a positively confirmed cancellation can release the game identifier.
          f.history.push({id:f.game.id,status:"cancelled"});f.game=null;f.note="";
        }else{
          assert(now<s.start+7*DAY&&!f.game&&!f.pending,"Game deadline passed or challenge already exists.");
          if(action==="propose"){
            const t=Date.parse(String(data.get("when")));
            assert(Number.isFinite(t)&&t>=now+MIN&&t<s.start+7*DAY-30*MIN,"Choose a future time at least one minute ahead and before the deadline.");
            assert(!fixtureConflict(s,f,t),"Conflicts with the other fixture or its reserved options.");
            f.proposal={by:u,time:t};
          }else if(action==="accept"){
            assert(f.proposal?.by===opp&&f.proposal.time>=now+MIN&&!fixtureConflict(s,f,f.proposal.time),"No valid opponent proposal to accept.");
            f.scheduled=f.proposal.time;f.proposal=null;f.ready={};f.options=[];f.votes={};f.note="";
          }else if(action==="vote"){
            assert(!f.scheduled&&f.options.length===3&&now<s.start+3*DAY,"Automatic selection is not open.");
            const picks=[...new Set(data.getAll("slot").map(Number))];
            assert(picks.length>=1&&picks.every(t=>f.options.includes(t)),"Select at least one valid option.");
            f.votes[u]=picks;
            const common=match(f);
            if(common){assert(!fixtureConflict(s,f,common),"Slot conflict; choose a mutual alternative.");f.scheduled=common;f.ready={};f.options=[];f.proposal=null;f.note=""}
          }else if(action==="ready"){
            assert(f.scheduled&&now>=f.scheduled-10*MIN&&now<=f.scheduled+15*MIN,"Check-in opens ten minutes before the agreed time.");
            f.ready[u]=now; f.readySession={...(f.readySession||{}),[u]:sid};
          }else if(action==="challenge"){
            assert(f.scheduled&&now>=f.scheduled-10*MIN&&now<=f.scheduled+15*MIN&&USERS.every(p=>f.ready[p]),"Both players must check in within the playing window.");
            assert(now>=s.backoff,"Lichess rate limit: try again later.");
            assert(!s.fixtures.some(g=>g.id!==f.id&&!g.result&&(g.game||g.pending)),"Finish the other active game first.");
            // Reserve the fixture before the non-idempotent external request.
            f.pending=true;await this.save(s);
            const response=await api("/api/challenge/"+opp,session.token,{"clock.limit":"900","clock.increment":"15",variant:"antichess",rated:"true",color:u===f.white?"white":"black"});
            if(response.status===429)s.backoff=now+2*MIN;
            if(response.status>=400&&response.status<500){f.pending=false;throw new Error("Lichess rejected the challenge ("+response.status+"). Check challenge permissions and try again.")}
            assert(response.ok,"Challenge outcome uncertain; no duplicate will be issued.");
            const result=await response.json(),id=result.challenge?.id||result.id;
            assert(typeof id==="string"&&/^[A-Za-z0-9]{8}$/.test(id),"Challenge ID not confirmed; no duplicate will be issued.");
            f.game={id,by:u,created:now,seen:false,accepted:false};f.pending=false;f.note="";await this.save(s);
            // Both explicit check-ins consent to creating and accepting this fixture only.
            const opponentSession=await this.store.get("session:"+f.readySession?.[opp]);
            if(opponentSession?.user===opp&&opponentSession.expires>Date.now()){
              try{const accepted=await api("/api/challenge/"+id+"/accept",opponentSession.token,{});if(accepted.status===429)s.backoff=Date.now()+2*MIN;if(accepted.ok){f.game.accepted=true;f.note="Challenge accepted. Open the game on Lichess."}else f.note="Automatic acceptance failed; open the Lichess link promptly or cancel the challenge if possible."}catch{f.note="Acceptance outcome uncertain. Open the tracked Lichess link; no duplicate will be created."}
            }else f.note="Opponent session expired. Open the tracked challenge on Lichess promptly.";
          }else throw new Error("Unknown action.");
        }
      }
      tick(s,Date.now());await this.save(s);return redirect("/");
    }catch(e){await this.save(s);return html(page(s,u,e.message,session.csrf),400)}
  }
}
export default {fetch(r,env){return env.PILOT.get(env.PILOT.idFromName("pilot-0")).fetch(r)}};
