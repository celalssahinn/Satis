// Dosya kaydetme: Android uygulamasında telefonun kaydetme ekranı, tarayıcıda normal indirme.
window.claude={use:async n=>n==='downloads'?{save:async({filename,data})=>{if(window.Android){window.Android.kaydet(filename,data);return}const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([data],{type:'text/csv'}));a.download=filename;document.body.appendChild(a);a.click();a.remove()}}:null};
if(!window.Android&&'serviceWorker' in navigator){
  // Yeni sürüm devreye girince sayfayı bir kez yenile.
  const vardi=!!navigator.serviceWorker.controller;let yenilendi=false;
  navigator.serviceWorker.addEventListener('controllerchange',()=>{if(vardi&&!yenilendi){yenilendi=true;location.reload()}});
  navigator.serviceWorker.register('sw.js',{updateViaCache:'none'}).then(r=>r.update()).catch(()=>{});
}
