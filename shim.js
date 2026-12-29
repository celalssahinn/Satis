// Dosya kaydetme: Android uygulamasında telefonun kaydetme ekranı, tarayıcıda normal indirme.
window.claude={use:async n=>n==='downloads'?{save:async({filename,data})=>{if(window.Android){window.Android.kaydet(filename,data);return}const type=/\.png$/i.test(filename)?'image/png':'text/csv';
// iPhone: ana ekrandaki uygulamada indirme yerine paylaşım ekranı açılır.
if(/iPad|iPhone|iPod/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1)){const f=new File([data],filename,{type});if(navigator.canShare&&navigator.canShare({files:[f]})){try{await navigator.share({files:[f]});return}catch(e){if(e.name==='AbortError')return}}}const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([data],{type}));a.download=filename;document.body.appendChild(a);a.click();a.remove()}}:null};
if(!window.Android&&'serviceWorker' in navigator)navigator.serviceWorker.register('sw.js');
