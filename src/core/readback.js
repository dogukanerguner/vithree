// Kareyi GPU'dan bekletmeden okur: çizilen kare önce GPU'da kodlayıcının biçimine (yuv420p) çevrilir, sonra bir piksel tamponuna (PBO)
// kopyalanır; tampon hazır olana kadar sekme bir sonraki kareyi çizer. Doğrudan readPixels ise GPU bitene kadar Chrome'un tek GPU
// sürecini, yani öteki sekmeleri de bekletir. yuv420p piksel başına 1,5 bayttır (RGB 3): GPU'dan okuma, sekmeden CLI'ye yol ve ffmpeg'in
// girişi yarıya iner, ffmpeg'e ne çevirme ne ters döndürme kalır. Dönüşüm ffmpeg'inkiyle aynıdır (BT.709, sınırlı aralık, en yakına
// yuvarlama); yalnız renk düzlemini ffmpeg dikeyde çift kübik, burası 2×2 ortalamayla küçültür.
//   const reader = createReader(renderer, width, height);
//   const shot = reader.start();             // renderFrame'den hemen sonra
//   const bytes = await reader.finish(shot); // reader.format: 'yuv420p' (üstten alta, düzlem düzlem) | 'rgba' (alttan üste; genişlik 4'ün katı değilse).
//                                            // Dizi bir sonraki finish'e kadar geçerlidir.

const VERT = `#version 300 es
void main() { gl_Position = vec4(vec2((gl_VertexID << 1) & 2, gl_VertexID & 2) * 2.0 - 1.0, 0.0, 1.0); }`;
// Çıktı dokusu w/4 × 3h/2 RGBA pikseldir; belleği sırayla Y (w×h), U ve V (w/2 × h/2) düzlemleridir. Bir satır w bayttır.
const FRAG = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D;
uniform sampler2D tMap; uniform ivec2 uSize; out vec4 o;
const vec3 Y = vec3(0.2126, 0.7152, 0.0722);
vec3 px(int x, int row) { return texelFetch(tMap, ivec2(x, uSize.y - 1 - row), 0).rgb; }
float chroma(int n) {
  int plane = uSize.x * uSize.y / 4, half_ = uSize.x / 2, k = n % plane, x = (k % half_) * 2, row = (k / half_) * 2;
  vec3 c = (px(x, row) + px(x + 1, row) + px(x, row + 1) + px(x + 1, row + 1)) * 0.25; float l = dot(c, Y);
  return (128.0 + 224.0 * (n < plane ? (c.b - l) / 1.8556 : (c.r - l) / 1.5748)) / 255.0;
}
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy); int x = p.x * 4;
  if (p.y < uSize.y) o = (16.0 + 219.0 * vec4(dot(px(x, p.y), Y), dot(px(x + 1, p.y), Y), dot(px(x + 2, p.y), Y), dot(px(x + 3, p.y), Y))) / 255.0;
  else { int n = (p.y - uSize.y) * uSize.x + x; o = vec4(chroma(n), chroma(n + 1), chroma(n + 2), chroma(n + 3)); }
}`;

// Saydam film (alpha): tuval ön çarpımlı RGBA tutar, dosyalar (ProRes 4444, VP9, png) düz alfa ister. Bölme GPU'da yapılır ve kare üstten alta
// yazılır: ffmpeg'in unpremultiply süzgeci sürümden sürüme farklı davranır (8'den beri karenin "ön çarpımlı" diye işaretli olmasını bekler).
const FRAG_ALPHA = `#version 300 es
precision highp float; precision highp sampler2D;
uniform sampler2D tMap; uniform ivec2 uSize; out vec4 o;
void main() { ivec2 p = ivec2(gl_FragCoord.xy); vec4 c = texelFetch(tMap, ivec2(p.x, uSize.y - 1 - p.y), 0); o = vec4(c.a > 0.0 ? min(c.rgb / c.a, vec3(1.0)) : vec3(0.0), c.a); }`;

/**
 * Bağlı hedefin (tuval ya da WebGLRenderTarget, 8 bit) piksellerini hemen okur: gl.readPixels ile aynı baytlar, alttan üste. Kopya önce bir piksel
 * tamponuna alınır: Chrome'da doğrudan readPixels aynı kareyi yaklaşık iki kat sürede veriyor (960×540'ta 6,6'ya karşı 3,3 ms; lint kare başına altı kez okur).
 */
const packs = new WeakMap(); // bağlam → { pbo, size }
export function readNow(gl, width, height, out) {
  const size = width * height * 4, P = packs.get(gl) ?? { pbo: gl.createBuffer(), size: 0 }; packs.set(gl, P);
  gl.bindBuffer(gl.PIXEL_PACK_BUFFER, P.pbo); if (P.size !== size) { gl.bufferData(gl.PIXEL_PACK_BUFFER, size, gl.STREAM_READ); P.size = size; }
  gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, 0); gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, out, 0, size); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
  return out;
}

export function createReader(renderer, width, height, { alpha = false } = {}) { // alpha: saydamlık yuv420p'ye sığmaz; kare düz alfalı RGBA okunur (üstten alta)
  const gl = renderer.getContext(), yuv = !alpha && width % 4 === 0 && height % 2 === 0, packed = yuv || alpha, w = yuv ? width / 4 : width, h = yuv ? (height / 2) * 3 : height, size = w * h * 4, out = new Uint8Array(size), free = [], sizes = new Set();
  let program = null, copy = null, target = null, fbo = null, vao = null;
  // three.js GL durumunu kendi defterinde tutar: dokunulan her şey bulunduğu hâle döner (resetState temizleme rengini de sıfırlardı).
  const CAPS = [gl.BLEND, gl.DEPTH_TEST, gl.SCISSOR_TEST, gl.STENCIL_TEST, gl.CULL_FACE, gl.DITHER, gl.SAMPLE_ALPHA_TO_COVERAGE];
  const untouched = (fn) => {
    const unit = gl.getParameter(gl.ACTIVE_TEXTURE); gl.activeTexture(gl.TEXTURE0);
    const tex = gl.getParameter(gl.TEXTURE_BINDING_2D), prog = gl.getParameter(gl.CURRENT_PROGRAM), array = gl.getParameter(gl.VERTEX_ARRAY_BINDING), view = gl.getParameter(gl.VIEWPORT), on = CAPS.map((c) => gl.isEnabled(c));
    renderer.state.buffers.color.setMask(true); // three.js'in defterinden: gl.getParameter(COLOR_WRITEMASK) Chrome'da GPU sürecine gidip döner, karede 0,7 ms bekletirdi
    fn();
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.bindTexture(gl.TEXTURE_2D, tex); gl.activeTexture(unit); gl.useProgram(prog); gl.bindVertexArray(array); gl.viewport(...view); CAPS.forEach((c, i) => (on[i] ? gl.enable(c) : gl.disable(c)));
  };
  if (packed) untouched(() => {
    renderer.setRenderTarget(null);
    const shader = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; };
    program = gl.createProgram(); gl.attachShader(program, shader(gl.VERTEX_SHADER, VERT)); gl.attachShader(program, shader(gl.FRAGMENT_SHADER, alpha ? FRAG_ALPHA : FRAG)); gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(`vithree readback: ${gl.getProgramInfoLog(program)}`);
    gl.useProgram(program); gl.uniform2i(gl.getUniformLocation(program, 'uSize'), width, height);
    const tex = (tw, th) => { const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, tw, th); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST); return t; };
    copy = tex(width, height); target = tex(w, h); vao = gl.createVertexArray();
    fbo = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fbo); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, target, 0);
  });
  // Olay döngüsüne döner: Chrome çitin durumunu ancak o zaman günceller.
  const channel = new MessageChannel(), waiting = [];
  channel.port1.onmessage = () => waiting.shift()?.();
  const turn = () => new Promise((r) => { waiting.push(r); channel.port2.postMessage(0); });
  return {
    format: yuv ? 'yuv420p' : 'rgba', size,
    start() {
      renderer.setRenderTarget(null);
      const pbo = free.pop() ?? gl.createBuffer(), fresh = !sizes.has(pbo);
      const grab = () => {
        gl.bindBuffer(gl.PIXEL_PACK_BUFFER, pbo);
        if (fresh) { gl.bufferData(gl.PIXEL_PACK_BUFFER, size, gl.STREAM_COPY); sizes.add(pbo); }
        gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, 0);
        gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
      };
      if (packed) untouched(() => {
        gl.bindTexture(gl.TEXTURE_2D, copy); gl.copyTexSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 0, 0, width, height);
        gl.bindFramebuffer(gl.FRAMEBUFFER, fbo); gl.viewport(0, 0, w, h);
        for (const c of CAPS) gl.disable(c);
        gl.useProgram(program); gl.bindVertexArray(vao); gl.drawArrays(gl.TRIANGLES, 0, 3);
        grab();
      }); else grab();
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      return { pbo, sync };
    },
    async finish({ pbo, sync }) {
      for (let n = 0; ![gl.ALREADY_SIGNALED, gl.CONDITION_SATISFIED].includes(gl.clientWaitSync(sync, 0, 0)); n++) {
        if (gl.isContextLost()) throw new Error('The GPU context was lost while rendering');
        await (n < 4 ? turn() : new Promise((r) => setTimeout(r, 1)));
      }
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, pbo); gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, out); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
      gl.deleteSync(sync);
      free.push(pbo);
      return out;
    },
  };
}
