// Video klibi doku olarak: kare numarasından aranır, böylece bir film başka bir filmin içinde deterministik oynar.
// Kullanım: setup içinde `const clip = await loadClip('/promo/catch.mp4')`, sonra dönen nesnede
// `async prepare(ctx) { await clip.seek(ctx.time) }` — render çizimden önce bunu bekler.
// Kare kare aramanın hızlı ve kesin olması için klip yalnızca anahtar karelerden oluşmalı (ffmpeg -g 1).
// Parçalı klip: `parts: [[ilk, son], …]` verilirse dosya, daha uzun bir kaynağın yalnızca bu kare aralıklarını (uçlar dahil) art arda tutar.
// `seek` yine kaynağın zamanını alır; `has(kare)` o karenin dosyada olup olmadığını söyler. Büyük (4K) kliplerde yalnızca kullanılan yerleri
// saklamak için: dosya bütünüyle belleğe alındığından, tamamı yerine birkaç saniyesi yüklenir.
import * as THREE from 'three';

export async function loadClip(url, { fps = 30, loop = true, parts = null } = {}) {
  // Arka plandaki sekmelerde tarayıcı video çözmeyi durdurur; render aracı bu işareti görünce tek sekmeyle çalışır.
  globalThis.__vithreeSerial = true;
  const video = document.createElement('video');
  video.muted = true; video.playsInline = true; video.preload = 'auto'; video.crossOrigin = 'anonymous';
  // Dosya önce belleğe alınır: video ögeleri açık bağlantı tuttuğu için tarayıcının sunucu başına bağlantı sınırı
  // (6) çok klipli sahnelerde yüklemeyi kilitler; bellekten aramak da daha hızlıdır.
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Could not load clip: ${url} (${res.status})`);
  video.src = URL.createObjectURL(await res.blob());
  await new Promise((res, rej) => {
    video.onloadeddata = res;
    video.onerror = () => rej(new Error(`Could not load clip: ${url}`));
  });
  const texture = new THREE.VideoTexture(video);
  texture.update = () => {};   // kareyi oynatma değil, seek() belirler
  texture.colorSpace = THREE.SRGBColorSpace;
  /* Küçültülerek gösterilen klip (ekrandaki 1080p bir video, 4K klibin 1080p karede kullanımı) mipmap'siz kaynar: her doku yüklemesinde zincir yeniden üretilir
     (karede bir kez, GPU'da). Bire bir ya da büyütülerek gösterimde ilk düzey okunur, görüntü değişmez. */
  texture.magFilter = THREE.LinearFilter; texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true; texture.anisotropy = 8;
  const duration = video.duration, frames = Math.max(1, Math.floor(duration * fps));
  // Parçalı klipte kaynak karesi → dosya karesi. Dosya, parçaların toplamından kısaysa eşleme kayar: yüklerken söylenir.
  const starts = [];
  if (parts) {
    let sum = 0;
    for (const [a, b] of parts) { starts.push(sum); sum += b - a + 1; }
    if (Math.abs(Math.round(duration * fps) - sum) > 1) throw new Error(`Clip ${url} holds ${Math.round(duration * fps)} frames, its parts add up to ${sum}`);
  }
  const part = (n) => (parts ? parts.findIndex(([a, b]) => n >= a && n <= b) : -1);
  /** `time` saniyesinde gösterilen kare: klibin kendi karesi, parçalı klipte kaynağın karesi. */
  const frameAt = (time) => { const n = Math.floor(Math.max(0, time) * fps + 1e-4); return parts ? n : loop ? n % frames : Math.min(frames - 1, n); };
  let at = -1, queue = Promise.resolve();
  /* `seeked` olayı karenin çözüldüğünü söyler, çizilebilir olduğunu değil: yük altında (Linux, yazılımla çözme) olaydan hemen sonra okunan doku bir önceki
     kareyi verebiliyordu. Bu yüzden sunulan karenin zamanı da beklenir (requestVideoFrameCallback → mediaTime); tarayıcı bildirmezse yarım saniye sonra sürer. */
  const show = (n) => new Promise((res) => {
    let seeked = false, drawn = !video.requestVideoFrameCallback, done = false;
    const fin = () => { if (!done && seeked && drawn) { done = true; res(); } };
    const watch = () => video.requestVideoFrameCallback((now, meta) => { if (done) return; if (Math.abs(meta.mediaTime - n / fps) < 0.75 / fps) { drawn = true; fin(); } else watch(); });
    if (!drawn) watch();
    video.onseeked = () => { seeked = true; fin(); if (!done) setTimeout(() => { drawn = true; fin(); }, 500); };
    video.currentTime = (n + 0.5) / fps;
  });
  await show(0);
  at = 0; texture.needsUpdate = true;
  return {
    video, texture, duration, frames, width: video.videoWidth, height: video.videoHeight, aspect: video.videoWidth / video.videoHeight,
    /** Klibin `time` saniyesindeki karesini dokuya getirir. */
    frameAt,
    /** Parçalı klipte: kaynağın `n`. karesi dosyada var mı? Parçasız klipte her kare vardır. */
    has: (n) => !parts || part(n) >= 0,
    seek(time) {
      let n = frameAt(time);
      if (parts) { const k = part(n); n = k < 0 ? 0 : Math.min(frames - 1, starts[k] + n - parts[k][0]); }
      // Aramalar sıraya girer: aynı karede iki ayrı an istenirse (bir klip iki yerde) ikincisi birincinin `seeked` olayını ezmez, kare takılmaz.
      // Tek video tek kare gösterir: böyle bir karede klibin her yerinde son istenen an görünür.
      return (queue = queue.then(async () => { if (n === at) return; await show(n); at = n; texture.needsUpdate = true; }));
    },
  };
}
