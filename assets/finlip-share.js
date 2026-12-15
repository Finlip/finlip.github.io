/* FINLIP reusable public-page sharing. Opt in with data-finlip-share-path. No automatic pageview tracking. */
(function(){
'use strict';
function createSharing(env, publicPath) {
  const origin = "https://finlip.github.io";
  if (typeof publicPath !== "string" || !/^\/(?:[a-z0-9_-]+\/)*(?:[a-z0-9_-]+\.html)?$/i.test(publicPath)) throw new Error("Explicit public page path required");
  const url = origin + publicPath;
  const title = env.document.title || "FINLIP";
  const label = publicPath === "/" ? "home" : publicPath.slice(1);
  function event(action) {
    if (env.location.origin !== origin || typeof env.goatcounter?.count !== "function") return;
    try { env.goatcounter.count({path:"share-"+action+"-"+label,title:"Share "+action+" — "+label,event:true,no_session:true,referrer:""}); } catch (_) { /* analytics must never break sharing */ }
  }
  function link(channel) {
    const u = encodeURIComponent(url), t = encodeURIComponent(title);
    switch (channel) {
      case "whatsapp": return "https://wa.me/?text="+t+"%20"+u;
      case "facebook": return "https://www.facebook.com/sharer/sharer.php?u="+u;
      case "linkedin": return "https://www.linkedin.com/sharing/share-offsite/?url="+u;
      case "x": return "https://twitter.com/intent/tweet?url="+u+"&text="+t;
      default: throw new Error("Unknown share channel");
    }
  }
  async function copy() {
    event("copy-attempt");
    try {
      await env.navigator.clipboard.writeText(url);
      event("copy-success");
      return "Link copied.";
    } catch (_) {
      return "Copy this link: "+url;
    }
  }
  async function native() {
    if (typeof env.navigator.share !== "function") return copy();
    event("native-attempt");
    try {
      await env.navigator.share({title,url});
      event("native-resolved");
      return "Share menu completed.";
    } catch (error) {
      if (error?.name === "AbortError") { event("native-cancelled"); return "Share cancelled."; }
      event("native-error");
      return copy();
    }
  }
  return {url,link,copy,native,event};
}
function mount(env) {
  const doc=env.document;
  for (const root of doc.querySelectorAll("[data-finlip-share-path]")) {
    if (root.dataset.finlipShareReady) continue;
    let share;
    try { share=createSharing(env,root.dataset.finlipSharePath); } catch (_) { continue; }
    root.dataset.finlipShareReady="true";
    const toolbar=doc.createElement("div");
    toolbar.setAttribute("role","group");
    toolbar.setAttribute("aria-label","Share this page");
    toolbar.style.cssText="display:flex;flex-wrap:wrap;align-items:center;gap:.65rem;margin:.75rem 0";
    const status=doc.createElement("p");
    status.setAttribute("role","status");
    status.style.cssText="overflow-wrap:anywhere;font-size:.9em;margin:.25rem 0";
    function button(label,handler) {
      const b=doc.createElement("button");b.type="button";b.textContent=label;
      b.addEventListener("click",async()=>{if(b.disabled)return;b.disabled=true;try{status.textContent=await handler();}finally{b.disabled=false;}});
      toolbar.append(b);
    }
    if (typeof env.navigator.share==="function") button("Share",share.native);
    button("Copy link",share.copy);
    for(const [channel,label] of [["whatsapp","WhatsApp"],["facebook","Facebook"],["linkedin","LinkedIn"],["x","X"]]){
      const a=doc.createElement("a");a.textContent=label;a.href=share.link(channel);a.target="_blank";a.rel="noopener noreferrer";
      a.addEventListener("click",()=>share.event(channel+"-click"));
      toolbar.append(a);
    }
    root.append(toolbar,status);
  }
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',()=>mount(window),{once:true});else mount(window);
})();
