(async()=>{
 const root=document.getElementById('publications'),q=new URLSearchParams(location.search),entry=q.get('entry'),source=q.get('source'),offset=q.get('offset');
 const add=(tag,txt)=>{const n=document.createElement(tag);n.textContent=txt;return n;};
 try{
  const query=new URLSearchParams();
  if(source)query.set('source',source);
  if(offset)query.set('offset',offset);
  const url='/api/public/correspondence'+(entry?'/'+encodeURIComponent(entry):query.size?'?'+query:'');
  const resp=await fetch(url,{cache:'no-store'});if(!resp.ok)throw Error('Publication unavailable.');
  const d=await resp.json(),list=entry?[d.publication]:d.publications;root.replaceChildren();
  if(!list.length)root.append(add('p','No approved public messages yet.'));
  for(const p of list){
   const a=add('article','');a.append(add('h2',p.public_title),add('p',p.attribution),add('p',entry?p.public_body:p.excerpt));
   if(p.source_path!=='/'){const original=add('a','Original FINLIP page');original.href='https://finlip.github.io'+p.source_path;a.append(original);}
   if(entry&&p.owner_response)a.append(add('h3','FINLIP response'),add('p',p.owner_response));
   if(!entry){const link=add('a','Read full message');link.href='/public?entry='+encodeURIComponent(p.slug);a.append(add('p',''),link);}
   root.append(a);
  }
  if(d.nextOffset!==null&&d.nextOffset!==undefined){const next=add('a','More published correspondence');const params=new URLSearchParams({offset:String(d.nextOffset)});if(source)params.set('source',source);next.href='/public?'+params;root.append(next);}
 }catch(e){root.textContent=e.message;}
})();
