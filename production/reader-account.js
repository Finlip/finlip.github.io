const button=document.querySelector('#reader-signout');
if(button)button.addEventListener('click',async()=>{
 button.disabled=true;
 const status=document.querySelector('#reader-signout-status');
 try{
  const r=await fetch('/reader-logout',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}',credentials:'same-origin',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer'});
  if(!r.ok)throw Error();
  location.replace('/');
 }catch{status.textContent='Sign-out could not be confirmed. Please try again.';button.disabled=false;}
});
