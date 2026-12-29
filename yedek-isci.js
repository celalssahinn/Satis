// Yedek dosyasını arka planda okur. .rar ise içindeki .bak'ı açar.
// Dosya parça parça işlenir ve yalnızca SQL Server veri sayfaları bellekte tutulur;
// böylece büyük yedekler telefonun belleğini doldurmaz.
importScripts('lib/unrar.js');

const SAYFA = 8192, BLOK = 4 << 20;
const oku = new FileReaderSync();
const hata = (kod, ek) => Object.assign(new Error(kod), { kod, ek });

// Aşağıdaki koşullar index.html içindeki scan() ile aynı olmalı.
function sayfaMi(b, p) {
  if (b[p] !== 1 || b[p + 1] !== 1) return false;
  const u = i => b[p + i] | (b[p + i + 1] << 8);
  const slots = u(22), free = u(30);
  if (!slots || slots > 800 || free < 96 || free > SAYFA) return false;
  const first = u(8190);
  return !(first && (first < 96 || first >= SAYFA - slots * 2));
}

class Toplayici {
  constructor(toplam) {
    this.toplam = toplam; this.gelen = 0; this.basi = true; this.yuzde = -1;
    this.is = new Uint8Array(BLOK); this.dolu = 0;
    this.parcalar = []; this.parca = null; this.yer = 0;
  }
  yaz(v) {
    this.gelen += v.length;
    for (let i = 0; i < v.length;) {
      const n = Math.min(v.length - i, BLOK - this.dolu);
      this.is.set(v.subarray(i, i + n), this.dolu);
      this.dolu += n; i += n;
      if (this.dolu === BLOK) this.isle();
    }
    const y = this.toplam ? Math.min(100, Math.floor(this.gelen / this.toplam * 100)) : 0;
    if (y !== this.yuzde) { this.yuzde = y; postMessage({ tur: 'ilerleme', yuzde: y }); }
  }
  isle() {
    const b = this.is;
    if (this.basi) {
      this.basi = false;
      const h = String.fromCharCode(...b.subarray(0, Math.min(8, this.dolu)));
      if (h.startsWith('MSSQLBAK')) throw hata('sikistirilmis');
      if (!h.startsWith('TAPE')) throw hata(h.startsWith('PK') ? 'zip' : 'tur');
    }
    let p = 0;
    while (p + SAYFA <= this.dolu) {
      if (!sayfaMi(b, p)) { p += 2; continue; }
      if (!this.parca || this.yer === this.parca.length) {
        this.parca = new Uint8Array(SAYFA * 1024); this.parcalar.push(this.parca); this.yer = 0;
      }
      this.parca.set(b.subarray(p, p + SAYFA), this.yer);
      this.yer += SAYFA; p += SAYFA;
    }
    b.copyWithin(0, p, this.dolu);
    this.dolu -= p;
  }
  bitir() {
    this.isle();
    this.is = null;
    const son = this.parcalar.length - 1;
    const boy = son < 0 ? 0 : son * SAYFA * 1024 + this.yer;
    const out = new Uint8Array(boy);
    for (let i = 0; i <= son; i++) {
      out.set(i === son ? this.parcalar[i].subarray(0, this.yer) : this.parcalar[i], i * SAYFA * 1024);
      this.parcalar[i] = null;
    }
    return out.buffer;
  }
}

// unrar kütüphanesinin istediği dosya işlemleri: kaynak telefondaki dosya, hedef toplayıcı.
class Kaynak {
  constructor(dosya) { this.dosya = dosya; this.pos = 0; this.bas = 0; this.onbellek = new Uint8Array(0); this.hedef = null; this.yazilan = 0; }
  open() { this.pos = 0; return 1; }
  create() { return 2; }
  close() {}
  read(fd, adres, boy) {
    let n = 0;
    while (n < boy && this.pos < this.dosya.size) {
      let i = this.pos - this.bas;
      if (i < 0 || i >= this.onbellek.length) {
        this.bas = this.pos; i = 0;
        this.onbellek = new Uint8Array(oku.readAsArrayBuffer(this.dosya.slice(this.pos, this.pos + BLOK)));
        if (!this.onbellek.length) break;
      }
      const v = this.onbellek.subarray(i, i + boy - n);
      this.unrar.HEAPU8.set(v, adres + n);
      n += v.length; this.pos += v.length;
    }
    return n;
  }
  write(fd, adres, boy) {
    this.hedef.yaz(this.unrar.HEAPU8.subarray(adres, adres + boy));
    this.yazilan += boy;
    return true;
  }
  tell(fd) { return fd === 1 ? this.pos : this.yazilan; }
  seek(fd, yer, bicim) {
    if (fd !== 1) return true;
    const y = bicim === 'SET' ? yer : bicim === 'CUR' ? this.pos + yer : this.dosya.size - yer;
    if (y < 0 || y > this.dosya.size) return false;
    this.pos = y;
    return true;
  }
}

function denetle(durum, sifre) {
  const k = durum.errCode;
  if (!k) return;
  if (k === 22) throw hata('sifre-gerek');
  // RAR4 yanlış şifreyi bozuk veri olarak bildirir.
  if (k === 24 || (sifre && k === 12)) throw hata('sifre-yanlis');
  if (k === 11) throw hata('bellek');
  throw hata('rar-bozuk', k);
}

async function rardanCikar(dosya, sifre, wasmBinary) {
  const unrar = await Module({ wasmBinary });
  const kaynak = new Kaynak(dosya);
  kaynak.unrar = unrar; unrar.extractor = kaynak;
  const gez = (listele, her) => {
    const a = new unrar.RarArchive();
    const h = a.open('yedek.rar', sifre || '', listele);
    denetle(h.state, sifre);
    // Kütüphane eksik parçayı sonsuza kadar bekler, bu yüzden baştan durulur.
    if (h.flags & 1) throw hata('parcali');
    for (;;) {
      const d = a.getFileHeader();
      if (d.state.errCode === 10) break;
      denetle(d.state, sifre);
      const al = her(d);
      denetle(a.readFile(!al), sifre);
      if (al) break;
    }
    a.delete();
  };
  // Birden fazla .bak varsa en yeni tarihli olan seçilir.
  let sec = null;
  gez(true, d => {
    const zaman = d.time >>> 0;
    if (!(d.flags & 0x20) && /\.bak$/i.test(d.name) && (!sec || zaman >= sec.zaman)) sec = { ad: d.name, zaman, boy: d.unpSize >>> 0 };
    return false;
  });
  if (!sec) throw hata('bak-yok');
  postMessage({ tur: 'bulundu', ad: sec.ad });
  kaynak.hedef = new Toplayici(sec.boy);
  gez(false, d => d.name === sec.ad && (d.time >>> 0) === sec.zaman);
  return { ad: sec.ad, veri: kaynak.hedef.bitir() };
}

function dogrudan(dosya) {
  const t = new Toplayici(dosya.size);
  for (let p = 0; p < dosya.size; p += BLOK) t.yaz(new Uint8Array(oku.readAsArrayBuffer(dosya.slice(p, p + BLOK))));
  return { ad: dosya.name, veri: t.bitir() };
}

onmessage = async ({ data: { dosya, sifre, wasm } }) => {
  try {
    const imza = String.fromCharCode(...new Uint8Array(oku.readAsArrayBuffer(dosya.slice(0, 4))));
    const s = imza === 'Rar!' ? await rardanCikar(dosya, sifre, wasm) : dogrudan(dosya);
    postMessage({ tur: 'bitti', ad: s.ad, veri: s.veri }, [s.veri]);
  } catch (e) {
    const kod = e.kod || (e instanceof RangeError || /memory|alloc/i.test(e.message) ? 'bellek' : e.name === 'NotReadableError' ? 'okunamadi' : 'bilinmeyen');
    postMessage({ tur: 'hata', kod, ek: e.ek || (e.kod ? '' : e.message) });
  }
};
