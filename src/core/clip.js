// Video klibi doku olarak: kare numarasından aranır, böylece bir film başka bir filmin içinde deterministik oynar.
// Kullanım: setup içinde `const clip = await loadClip('/promo/catch.mp4')`, sonra dönen nesnede
// `async prepare(ctx) { await clip.seek(ctx.time) }` — render çizimden önce bunu bekler.
// Kare kare aramanın hızlı ve kesin olması için klip yalnızca anahtar karelerden oluşmalı (ffmpeg -g 1).
import * as THREE from 'three';

export async function loadClip(url, { fps = 30, loop = true } = {}) {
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
  texture.minFilter = texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = false;
  const duration = video.duration, frames = Math.max(1, Math.floor(duration * fps));
  let at = -1, queue = Promise.resolve();
  const show = (n) => new Promise((res) => { video.onseeked = res; video.currentTime = (n + 0.5) / fps; });
  await show(0);
  at = 0; texture.needsUpdate = true;
  return {
    video, texture, duration, frames, width: video.videoWidth, height: video.videoHeight, aspect: video.videoWidth / video.videoHeight,
    /** Klibin `time` saniyesindeki karesini dokuya getirir. */
    seek(time) {
      let n = Math.floor(Math.max(0, time) * fps + 1e-4);
      n = loop ? n % frames : Math.min(frames - 1, n);
      // Aramalar sıraya girer: aynı karede iki ayrı an istenirse (bir klip iki yerde) ikincisi birincinin `seeked` olayını ezmez, kare takılmaz.
      // Tek video tek kare gösterir: böyle bir karede klibin her yerinde son istenen an görünür.
      return (queue = queue.then(async () => { if (n === at) return; await show(n); at = n; texture.needsUpdate = true; }));
    },
  };
}
