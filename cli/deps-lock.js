// Vite'ın bağımlılık ön paketlemesi (node_modules/.vite/deps) süreçler arasında kilitsizdir: taze bir kurulumda aynı anda başlayan iki render
// aynı geçici klasörü `deps` adına taşımaya çalışır ve biri "ENOTEMPTY … rename deps_temp_… -> deps" ile düşer (`render --data`, CI matrisi,
// yan yana çalışan ajanlar). Burada sunucunun kurulması ve ilk paketleme süreçler arası bir kilidin içinde yapılır: ilk süreç paketler, ötekiler
// bekler ve hazır paketi kullanır. Keşif kapalı olduğundan (vite.config.js → noDiscovery) paketleme yalnız başlangıçta olur; kilit sonra bırakılır.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const STALE = 120000; // bu kadar eski bir kilidin sahibi ölmüş sayılır (ilk paketleme birkaç saniye sürer)
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };

/** Kilidi alır; bırakan işlevi döndürür. Kilit, kökün özetiyle adlanan bir klasördür (mkdir atomiktir); sahibi ölmüş ya da bayat kilit devralınır. */
export async function lockDeps(root, { wait = 180000 } = {}) {
  const dir = join(tmpdir(), `vithree-deps-${createHash('sha1').update(root).digest('hex').slice(0, 12)}.lock`), t0 = Date.now();
  let denied = 0;
  for (;;) {
    try { mkdirSync(dir); writeFileSync(join(dir, 'pid'), String(process.pid)); break; } catch (e) {
      /* Windows'ta silinmekte olan bir klasörün adına mkdir bir an EPERM/EBUSY verir: o kilit bırakılıyor demektir, yeniden denenir. Sürerse (salt okunur geçici klasör) kilitsiz sürer. */
      if (e.code !== 'EEXIST') { if ((e.code === 'EPERM' || e.code === 'EBUSY') && ++denied < 60) { await sleep(25); continue; } return () => {}; }
      let dead = false;
      try { const pid = Number(readFileSync(join(dir, 'pid'), 'utf8')); dead = !alive(pid) || Date.now() - statSync(dir).mtimeMs > STALE; } catch { try { dead = Date.now() - statSync(dir).mtimeMs > 2000; } catch { /* kilit az önce bırakıldı */ } } // pid daha yazılmadı: kısa süre beklenir
      if (dead) { rmSync(dir, { recursive: true, force: true }); continue; }
      if (Date.now() - t0 > wait) return () => {}; // çok uzun bekledi: kilitsiz dener
      await sleep(40 + Math.floor(40 * ((process.pid % 7) / 7)));
    }
  }
  let held = true;
  const release = () => { if (held) { held = false; rmSync(dir, { recursive: true, force: true }); process.off('exit', release); } };
  process.on('exit', release);
  return release;
}

/** start(): Vite sunucusunu kurup dinlemeye alan işlev. Kilidin içinde çağrılır; ilk paketleme diske yazılınca kilit bırakılır. */
export async function withDepsLock(root, start) {
  const release = process.env.VITHREE_DEPS_LOCK === 'off' ? () => {} : await lockDeps(`${root}|${process.env.VITHREE_DEPS_DIR ?? ''}`); // off: kilitsiz (yalnız sınama: yarışı göstermek için)
  try {
    const t0 = Date.now(), server = await start(), cache = server.config?.cacheDir;
    if (cache && server.config.optimizeDeps?.include?.length) { // paketlenecek bağımlılık varsa: deps/_metadata.json yazılana ve bu sürecin geçici klasörü kalmayana dek
      /* Yalnız bu başlangıçtan sonra açılan geçici klasör beklenir: eski bir çöküşten kalan deps_temp_… klasörü (kilitten önceki yarışın artığı) beklenmez,
         yoksa her başlangıç kilidi tutarak bir dakika oyalanır ve yan yana çalışan süreçler sıraya girer. */
      const mine = (n) => { try { return n.startsWith('deps_temp') && statSync(join(cache, n)).birthtimeMs >= t0 - 1000; } catch { return false; } };
      const done = () => existsSync(join(cache, 'deps', '_metadata.json')) && !readdirSync(cache).some(mine);
      for (const w0 = Date.now(); Date.now() - w0 < 60000; await sleep(25)) { try { if (done()) break; } catch { /* klasör daha yok */ } }
    }
    return server;
  } finally { release(); }
}
