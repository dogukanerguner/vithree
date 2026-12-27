// Kalıcı kurulum belleği: kurulumun pahalı ve saf sonuçları (yüzey ağları, pişmiş ışık) diskte saklanır; aynı film yeniden açıldığında
// hesaplanmaz, okunur. Yalnızca CLI'nin sunucusunda vardır (/__vithree/cache); stüdyoda ve derlenmiş sitede kapalıdır, her şey hesaplanır.
// Anahtar girdinin tamamını taşımalıdır; kaynak kodu değişince sunucu bütün belleği geçersiz sayar (sürüm = kaynak dosyalarının özeti).
// Değerler tipli dizi listeleridir: bit bit aynı geri gelir, yani bellekli ve belleksiz kurulum aynı kareyi çizer.
const TYPES = [Float32Array, Uint32Array, Float64Array, Uint16Array, Uint8Array, Int32Array];
let store = null, used = null, dirty = false, where = null, counts = {}, seeded = false;

/** Filmin belleğini açar (kurulumdan önce, bir kez). Sunucu yoksa ya da hata verirse bellek kapalı kalır. */
export async function openBuildCache(id) {
  store = null; used = null; dirty = false; where = null; counts = {};
  try {
    const r = await fetch(`/__vithree/cache?id=${encodeURIComponent(id)}`);
    if ((r.status !== 200 && r.status !== 204) || r.headers.get('x-vithree-cache') === 'off') return;
    const S = new Map(); if (r.status === 200) unpack(new Uint8Array(await r.arrayBuffer()), S);
    store = S; used = new Map(); where = id; seeded = r.headers.get('x-vithree-cache') === 'seed'; if (seeded) dirty = true; // tohum: başka filmin belleği; kullanılanlar bu filmin dosyasına yazılır
  } catch { store = null; }
}

/** make(): tipli diziler listesi. Bellekte varsa o döner (aynı nesneler: değiştirecek olan kopyalasın). */
export function cachedArrays(key, make) {
  if (!store) return make();
  let v = store.get(key);
  const kind = key.slice(0, key.indexOf(':')), n = (counts[kind] ??= [0, 0]); // [okunan, kurulan]
  if (!v) { v = make(); store.set(key, v); dirty = true; n[1]++; } else if (!used.has(key)) n[0]++;
  used.set(key, v);
  return v;
}

/** Eşzamansız hesaplar için (ses): kayıt varsa döner ve kullanılmış sayılır, yoksa null. */
export function cachedGet(key) { const v = store?.get(key) ?? null; if (v) { const kind = key.slice(0, key.indexOf(':')), n = (counts[kind] ??= [0, 0]); if (!used.has(key)) n[0]++; used.set(key, v); } return v; }
/** Hesaplanan kaydı belleğe koyar (bellek kapalıysa hiçbir şey yapmaz). */
export function cachedPut(key, arrays) { if (!store) return; const kind = key.slice(0, key.indexOf(':')), n = (counts[kind] ??= [0, 0]); if (used.has(key) && n[0]) n[0]--; n[1]++; /* okunup geçersiz bulunan kayıt (değişen ses dosyası) okunmuş sayılmaz */ store.set(key, arrays); used.set(key, arrays); dirty = true; }

/** Kurulum bitince: yeni bir şey hesaplandıysa (ya da artık kullanılmayan kayıt varsa) bellek diske yazılır. */
export async function closeBuildCache() {
  if (!store) return;
  const S = store, U = used, id = where; store = null; used = null; where = null;
  // Saklanacaklar: bu kurulumun kullandıkları. Bu kurulumun hiç dokunmadığı türler (tek karede ses, sesi paylaşan sekmede yine ses) olduğu
  // gibi kalır: bir `still` filmin sesini bellekten düşürmez. Dokunulan türün kullanılmayan kayıtları eskidir (film değişti), atılır.
  const kindOf = (k) => k.slice(0, k.indexOf(':')), touched = new Set([...U.keys()].map(kindOf)), keep = new Map(U);
  if (!seeded) for (const [k, v] of S) if (!touched.has(kindOf(k))) keep.set(k, v); // tohumdan yalnız kullanılanlar alınır
  if (!dirty && keep.size === S.size) return;
  try { await fetch(`/__vithree/cache?id=${encodeURIComponent(id)}`, { method: 'POST', body: pack(keep) }); } catch { /* bellek yazılamadı: bir dahaki sefer yine hesaplanır */ }
}

export const buildCacheOpen = () => !!store;
/** Bu kurulumda bellekten okunan ve yeniden kurulan kayıtlar, türüne göre: { nets: [okunan, kurulan], … }; bellek kapalıysa null (--debug). */
export const buildCacheStats = () => (Object.keys(counts).length ? counts : null);

/** Bir dizinin (tipli ya da düz) içeriğinin kısa özeti: anahtar yapmak için. İki bağımsız 32 bitlik FNV-1a. */
export function digest(a) {
  if (a == null) return '-';
  const b = ArrayBuffer.isView(a) ? new Uint8Array(a.buffer, a.byteOffset, a.byteLength) : new TextEncoder().encode(typeof a === 'string' ? a : JSON.stringify(a));
  let h1 = 0x811c9dc5, h2 = 0x01000193 ^ b.length;
  for (let i = 0; i < b.length; i++) { const c = b[i]; h1 = Math.imul(h1 ^ c, 0x01000193); h2 = Math.imul(h2 + c, 0x9e3779b1) ^ (h2 >>> 15); }
  return `${(h1 >>> 0).toString(36)}${(h2 >>> 0).toString(36)}.${b.length.toString(36)}`;
}
/** Bir tarifin özeti; içinde işlev varsa null (işlev anahtara giremez: bellek kullanılmaz). */
export function digestSpec(o) { let fn = false; const t = JSON.stringify(o, (k, v) => { if (typeof v === 'function') fn = true; return ArrayBuffer.isView(v) ? Array.from(v) : v; }); return fn ? null : digest(t); }

function pack(M) {
  const enc = new TextEncoder(), parts = []; let size = 8;
  for (const [key, list] of M) { const k = enc.encode(key); parts.push([k, list]); size += 8 + k.length + list.reduce((n, a) => n + 5 + a.byteLength, 0); }
  const out = new Uint8Array(size), dv = new DataView(out.buffer); let o = 0;
  dv.setUint32(o, 0x56544831); o += 4; dv.setUint32(o, parts.length); o += 4; // "VTH1"
  for (const [k, list] of parts) {
    dv.setUint32(o, k.length); o += 4; out.set(k, o); o += k.length; dv.setUint32(o, list.length); o += 4;
    for (const a of list) { const t = TYPES.indexOf(a.constructor); if (t < 0) throw new Error('vithree cache: only typed arrays can be stored'); out[o++] = t; dv.setUint32(o, a.byteLength); o += 4; out.set(new Uint8Array(a.buffer, a.byteOffset, a.byteLength), o); o += a.byteLength; }
  }
  return out;
}
function unpack(bytes, M) {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), dec = new TextDecoder(); let o = 0;
  if (bytes.length < 8 || dv.getUint32(0) !== 0x56544831) return; // tanınmayan dosya: boş bellek
  const n = dv.getUint32(4); o = 8;
  for (let i = 0; i < n; i++) {
    const kl = dv.getUint32(o); o += 4; const key = dec.decode(bytes.subarray(o, o + kl)); o += kl; const c = dv.getUint32(o), list = []; o += 4;
    for (let j = 0; j < c; j++) { const T = TYPES[bytes[o++]], len = dv.getUint32(o); o += 4; list.push(new T(bytes.slice(o, o + len).buffer)); o += len; }
    M.set(key, list);
  }
}
