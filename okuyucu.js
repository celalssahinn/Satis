// Kamerayla barkod okuma. Kare, ekran pikseline küçültülmeden kameranın kendi çözünürlüğünde okunur;
// küçültülürse barkodun ince çizgileri birbirine karışır ve okunamaz.
(()=>{
const AYAR={formats:['EAN13','EAN8','UPCA','UPCE','Code128','Code39','ITF'],maxNumberOfSymbols:1,tryHarder:true,tryInvert:false};
const SERIT={...AYAR,binarizer:'FixedThreshold',tryDownscale:false,tryRotate:false};
const TAM={...AYAR,tryRotate:true};
// Bu türlerde sağlama basamağı yok; kabul için iki kat oy istenir.
const ZAYIF=/^(Code39|ITF)/;
const ESIK=4, KAT=6, BLOK=32, EN_AZ_FARK=40;
// Barkodun "çekildi" sayılması için hem bu kadar süre hem bu kadar kare boyunca görünmemesi gerekir.
const CEKME_SURE=700, CEKME_KARE=6;
const FOTO_BOYLARI=[2400,1600,1000];
let hazir=null;
const hazirla=()=>hazir||(hazir=ZXingWASM.prepareZXingModule({overrides:{locateFile:f=>'lib/'+f},fireImmediately:true}).catch(e=>{hazir=null;throw Object.assign(new Error('okuyucu'),{name:'OkuyucuYok'})}));
// KAT satırın ortalamasını alıp gürültüyü siler, sonra her noktayı yakın çevresinin
// ortasına göre siyah/beyaz yapar. Genel eşik, ambalaj zemini orta tonluysa çizgileri
// kalın gösterip yanlış rakam okutuyordu. dik=true yan duran barkodlar içindir.
function serit(im,dik){
  const W=im.width,H=im.height,w=dik?H:W,n=Math.floor((dik?W:H)/KAT);
  if(!n)return null;
  const kaynak=new Uint32Array(im.data.buffer),sonuc=new ImageData(w,n),hedef=new Uint32Array(sonuc.data.buffer);
  const t=new Uint32Array(w),nb=Math.ceil(w/BLOK),mn=new Uint32Array(nb),mx=new Uint32Array(nb);
  for(let r=0;r<n;r++){
    t.fill(0);mn.fill(1e6);mx.fill(0);
    for(let j=r*KAT;j<(r+1)*KAT;j++)for(let x=0;x<w;x++)t[x]+=(kaynak[dik?x*W+j:j*W+x]>>8)&255;
    for(let x=0;x<w;x++){const k=x/BLOK|0;if(t[x]<mn[k])mn[k]=t[x];if(t[x]>mx[k])mx[k]=t[x]}
    for(let k=0;k<nb;k++){
      const a=Math.max(0,k-1),c=Math.min(nb-1,k+1),lo=Math.min(mn[a],mn[k],mn[c]),hi=Math.max(mx[a],mx[k],mx[c]),duz=hi-lo<EN_AZ_FARK*KAT;
      for(let x=k*BLOK,son=Math.min(w,x+BLOK);x<son;x++)hedef[r*w+x]=duz||t[x]*2>lo+hi?0xffffffff:0xff000000;
    }
  }
  return sonuc;
}
// Kütüphane UPC-E'yi 13 haneye açar; ürün kayıtlarında ambalajda yazan 8 hane bulunur.
function upceKisa(t){
  if(!/^00\d{11}$/.test(t))return t;
  const u=t.slice(1),m=u.slice(1,6),p=u.slice(6,11);
  const g=/^..[012]00$/.test(m)&&p.startsWith('00')?m.slice(0,2)+p.slice(2)+m[2]
    :/00$/.test(m)&&p.startsWith('000')?m.slice(0,3)+p.slice(3)+'3'
    :/0$/.test(m)&&p.startsWith('0000')?m.slice(0,4)+p[4]+'4':m+p[4];
  return u[0]+g+u[11];
}
const tara=async(im,ayar,puan)=>{
  const r=im&&(await ZXingWASM.readBarcodes(im,ayar)).find(r=>r.isValid&&r.text);
  return r?{kod:r.format==='UPCE'?upceKisa(r.text):r.text,puan:ZAYIF.test(r.format)?puan/2:puan}:null;
};
// Şerit geçişleri güvenilir (2 puan); tam kare taraması çok eğik barkodlar için yedek (1 puan).
const coz=async im=>await tara(serit(im,false),SERIT,2)||await tara(serit(im,true),SERIT,2)||await tara(im,TAM,1);
// Yanlış okunan bir kod sepete yanlış ürün ekler; bu yüzden kod ancak açık çoğunlukla kabul edilir.
// Telefonun kendi barkod motoru (varsa) bulanık ve eğik barkodu daha hızlı bulur.
let yerliSoz=null;
const yerliMotor=()=>yerliSoz||(yerliSoz=(async()=>{
  if(!window.BarcodeDetector)return null;
  const istenen=['ean_13','ean_8','upc_a','upc_e','code_128','code_39','itf'];
  const var_=await BarcodeDetector.getSupportedFormats(),formats=istenen.filter(f=>var_.includes(f));
  return formats.includes('ean_13')?new BarcodeDetector({formats}):null;
})().catch(()=>null));
async function yerliTara(tuval){
  const motor=await yerliMotor();if(!motor)return null;
  try{
    const r=(await motor.detect(tuval)).find(r=>r.rawValue);
    return r?{kod:r.rawValue,puan:/code_39|itf/.test(r.format)?1:2}:null;
  }catch(e){return null}
}
// Canlı görüntüde her karede hızlı yatay tarama yapılır; yavaş taramalar sırayla denenir ki akış takılmasın.
async function canli(tuval,w,h,n){
  const y=await yerliTara(tuval.canvas);if(y)return y;
  const im=tuval.getImageData(0,0,w,h),yatay=await tara(serit(im,false),SERIT,2);
  if(yatay)return yatay;
  return n%3===1?tara(serit(im,true),SERIT,2):n%3===2?tara(im,TAM,1):null;
}
class Oy{
  constructor(){this.puan=new Map();this.son=0}
  ver(s){
    const an=Date.now();if(an-this.son>1000)this.puan.clear();
    this.son=an;this.puan.set(s.kod,Math.min(12,(this.puan.get(s.kod)||0)+s.puan));
    for(const [k,v] of this.puan)if(k!==s.kod){if(v>1)this.puan.set(k,v-1);else this.puan.delete(k)}
  }
  sec(esik){
    const [bir,iki]=[...this.puan].sort((a,b)=>b[1]-a[1]);
    return bir&&bir[1]>=esik&&bir[1]>=3*(iki?.[1]||0)?bir[0]:null;
  }
}
async function akisAc(){
  if(!navigator.mediaDevices?.getUserMedia)throw Object.assign(new Error('kamera'),{name:'KameraYok'});
  const dene=[{facingMode:{ideal:'environment'},width:{ideal:1920},height:{ideal:1080}},{facingMode:'environment'},true];
  let son;
  for(const video of dene){
    try{return await navigator.mediaDevices.getUserMedia({video,audio:false})}
    catch(e){son=e;if(e.name==='NotAllowedError'||e.name==='SecurityError')break}
  }
  throw son;
}
class Okuyucu{
  constructor(video){this.video=video;this.tuval=document.createElement('canvas').getContext('2d',{willReadFrequently:true});this.akis=null;this.sira=0}
  get acik(){return !!this.akis}
  // Açılırken kapatılırsa false döner.
  async ac(bulundu,kapandi){
    this.kapat();
    const sira=this.sira;
    const [akis]=await Promise.allSettled([akisAc(),hazirla()]).then(s=>{
      const hata=s.find(x=>x.status==='rejected');
      if(hata){if(s[0].value)s[0].value.getTracks().forEach(t=>t.stop());throw hata.reason}
      return s.map(x=>x.value);
    });
    if(sira!==this.sira){akis.getTracks().forEach(t=>t.stop());return false}
    this.akis=akis;
    const iz=akis.getVideoTracks()[0];
    iz.onended=()=>{if(this.akis===akis){this.kapat();kapandi()}};
    this.video.srcObject=akis;
    try{await this.video.play()}catch(e){if(sira!==this.sira)return false;this.kapat();throw e}
    if(sira!==this.sira)return false;
    this.ozellik=iz.getCapabilities?.()||{};
    if(this.ozellik.focusMode?.includes('continuous'))iz.applyConstraints({advanced:[{focusMode:'continuous'}]}).catch(()=>{});
    this.dongu(sira,bulundu);
    return true;
  }
  kapat(){
    this.sira++;
    if(this.akis){this.akis.getTracks().forEach(t=>t.stop());this.akis=null}
    this.video.srcObject=null;
  }
  get isikVar(){return !!this.ozellik?.torch}
  isik(acik){return this.akis.getVideoTracks()[0].applyConstraints({advanced:[{torch:acik}]})}
  // Ekranda görünen şeridin kameradaki karşılığı (video object-fit:cover ile ortalanır).
  alan(){
    const v=this.video,W=v.videoWidth,H=v.videoHeight,o=Math.max(v.clientWidth/W,v.clientHeight/H);
    const w=Math.min(W,Math.round(v.clientWidth/o)),h=Math.min(H,Math.round(v.clientHeight/o));
    return [(W-w)>>1,(H-h)>>1,w,h];
  }
  async dongu(sira,bulundu){
    const oy=new Oy();let n=0;
    // Eklenen barkod kameradan tamamen çekilene kadar ikinci kez eklenmez.
    let kilit=null,gorulme=0,bos=0;
    while(sira===this.sira){
      try{
        const v=this.video;
        if(v.readyState>=2&&v.videoWidth&&v.clientWidth){
          const [x,y,w,h]=this.alan(),c=this.tuval.canvas;
          if(c.width!==w||c.height!==h){c.width=w;c.height=h}
          this.tuval.drawImage(v,x,y,w,h,0,0,w,h);
          const s=await canli(this.tuval,w,h,n++);
          if(sira!==this.sira)return;
          if(kilit){
            if(s&&s.kod===kilit){gorulme=Date.now();bos=0}
            else if(++bos>=CEKME_KARE&&Date.now()-gorulme>=CEKME_SURE){kilit=null;oy.puan.clear()}
          }
          if(s){oy.ver(s);if(s.kod!==kilit&&oy.sec(ESIK)===s.kod){kilit=s.kod;gorulme=Date.now();bos=0;bulundu(s.kod)}}
        }
      }catch(e){console.error('Kare okunamadı',e)}
      await new Promise(r=>setTimeout(r,10));
    }
  }
  static async foto(dosya){
    await hazirla();
    const b=await createImageBitmap(dosya);
    try{
      const oy=new Oy(),buyuk=Math.max(b.width,b.height);let once=0;
      for(const boy of FOTO_BOYLARI){
        const o=Math.min(1,boy/buyuk),w=Math.round(b.width*o),h=Math.round(b.height*o);
        if(w===once)continue; once=w;
        const t=Object.assign(document.createElement('canvas'),{width:w,height:h}).getContext('2d',{willReadFrequently:true});
        t.imageSmoothingQuality='high';t.drawImage(b,0,0,w,h);
        const s=await coz(t.getImageData(0,0,w,h));
        if(s)oy.ver(s);
        if(oy.sec(ESIK))break;
      }
      return oy.sec(2);
    }finally{b.close()}
  }
}
window.Okuyucu=Okuyucu;
})();
