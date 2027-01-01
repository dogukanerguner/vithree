// Render'ın sekme sayısı (cli/vithree.js). Ayrı dosyadadır: sınamalar komutu çalıştırmadan denetler.

/**
 * Kaç sekme? Bütün sekmeler tek GPU sürecini paylaşır ve tek sekme iki kareyi üst üste bindirir (biri GPU'da çizilirken JavaScript ötekini hazırlar):
 * GPU'nun boğduğu filmde ikinci sekme hız katmaz, GPU'yu sahneler arasında böldüğü için yavaşlatır (ölçülen, kare hızı: the-guest 1080p'de tek sekme 45, iki 43,
 * üç 39; 4K'da tek 11, iki 7,8; yazılım GL'de tek 2,4, iki 0,7), ısınması ve belleği de boşa gider. Sekme ancak JavaScript'in payı hem GPU'nun hem kodlayıcının
 * karesinden uzunsa eklenir. Isınması, kalan işten uzun sürecek sekme hiç açılmaz.
 * cost: { cpu, gpu } bir karenin süreleri (ms) · frames: çizilecek kare · warmup: ilk sekmenin ısınması (ms) · pixels: karenin pikseli.
 * COPY: kareyi GPU tamponundan alıp yollamak (1080p'de ms; JavaScript'in işi) · ENCODE: 1080p'de kodlayıcının bir karesi (ms).
 */
export function tabsFor({ cpu, gpu }, frames, warmup, pixels = 1920 * 1080, COPY = 2, ENCODE = 8) {
  const k = pixels / (1920 * 1080), js = cpu + COPY * k, slowest = Math.max(gpu, ENCODE * k), tabs = Math.min(4, Math.ceil(js / slowest - 0.1));
  return frames * Math.max(js, slowest) < warmup ? 1 : Math.max(1, tabs);
}
