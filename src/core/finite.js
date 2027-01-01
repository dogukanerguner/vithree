// Gölgelendiricilerin sayısal sağlığı: sayı olmayan (NaN) ya da sonsuz piksel tek başına küçük bir lekedir, ama parlama, alan derinliği ve ortam
// ışığı onu bütün kareye yayar. Ekran kartı ile yazılımsal GL (CI) bu sayılarda ayrışır: normalize(0) Metal'de 0, SwiftShader'da NaN'dır; kusur çoğu
// zaman yalnız birinde görünür. Burada iki araç var: kusuru arayan ölçü (lint, sınamalar) ve ortam küpünün durduğu yerin kuralı.

/**
 * Ortam küpü için durulacak yer: istenen noktanın bir iki milimetre yanı. Setler başlangıç noktasına göre bakışımlıdır, küp kamerası da ekseni tam tutar:
 * kamera x = 0'da durunca zeminin orta sırasındaki köşeler kameranın tam düzlemine düşer (w = 0) ve yazılımsal GL o üçgenlerin bütün
 * aradeğerlerini NaN çizer. Yer değiştirme hiçbir ızgaraya denk gelmeyecek kadar eğri, görülmeyecek kadar küçüktür.
 */
export function offGrid(v) { v.x += 0.00137; v.y += 0.00093; v.z += 0.00171; return v; }

const seen = new WeakMap();
/** Yarım duyarlıklı bir dokudaki (2B ya da küp) sayı olmayan ve sonsuz piksellerin sayısı; okunamıyorsa null. */
export function countBroken(renderer, texture) {
  const handle = texture && renderer.properties.get(texture).__webglTexture, size = Array.isArray(texture?.image) ? texture.image[0] : texture?.image;
  if (!handle || !size?.width || texture.isData3DTexture || texture.isDataArrayTexture) return null;
  const gl = renderer.getContext(), fb = gl.createFramebuffer(), was = gl.getParameter(gl.READ_FRAMEBUFFER_BINDING), { width: w, height: h } = size, px = new Float32Array(w * h * 4); let n = 0;
  gl.bindFramebuffer(gl.READ_FRAMEBUFFER, fb);
  for (let face = 0; face < (texture.isCubeTexture ? 6 : 1); face++) {
    gl.framebufferTexture2D(gl.READ_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, texture.isCubeTexture ? gl.TEXTURE_CUBE_MAP_POSITIVE_X + face : gl.TEXTURE_2D, handle, 0);
    if (gl.checkFramebufferStatus(gl.READ_FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) { n = null; break; }
    gl.readPixels(0, 0, w, h, gl.RGBA, gl.FLOAT, px);
    for (let i = 0; i < px.length; i += 4) if (!Number.isFinite(px[i] + px[i + 1] + px[i + 2])) n++;
  }
  gl.bindFramebuffer(gl.READ_FRAMEBUFFER, was); gl.deleteFramebuffer(fb);
  return n;
}

/** Son çizilen karenin sağlığı → { picture, light }: ton eşlemeden önceki görüntüdeki ve ortam küplerindeki bozuk pikseller. Değişmeyen küp bir kez okunur. */
export function brokenPixels(renderer) {
  const stage = renderer.vithreeStage, out = { picture: 0, light: 0 }; if (!stage?._active) return out;
  const shots = [[stage._active.a, stage.rtA], ...(stage._active.b ? [[stage._active.b, stage.rtB]] : [])], lights = new Set();
  for (const [entry, rt] of shots) {
    out.picture += countBroken(renderer, rt.texture) ?? 0; const scene = entry.scene.scene; if (!scene?.isScene) continue;
    lights.add(scene.environment); scene.traverse((o) => { for (const m of [].concat(o.material ?? [])) lights.add(m.envMap); });
  }
  for (const t of lights) { if (!t?.isRenderTargetTexture) continue; if (!seen.has(t)) seen.set(t, countBroken(renderer, t) ?? 0); out.light += seen.get(t); }
  return out;
}
