// Kareyi GPU'dan bekletmeden okur: çizilen kare önce sıkıştırılır (RGBA → RGB: kodlayıcının işine yaramayan alfa kanalı taşınmaz),
// sonra bir piksel tamponuna (PBO) kopyalanır; tampon hazır olana kadar sekme bir sonraki kareyi çizer. Doğrudan readPixels
// ise GPU bitene kadar Chrome'un tek GPU sürecini, yani öteki sekmeleri de bekletir. Pikseller birebir aynıdır.
//   const reader = createReader(renderer, width, height);
//   const shot = reader.start();             // renderFrame'den hemen sonra
//   const bytes = await reader.finish(shot); // alttan üste satırlar; reader.format: 'rgb24' | 'rgba'. Dizi bir sonraki finish'e kadar geçerlidir.

const VERT = `#version 300 es
void main() { gl_Position = vec4(vec2((gl_VertexID << 1) & 2, gl_VertexID & 2) * 2.0 - 1.0, 0.0, 1.0); }`;
// Dört RGB piksel (12 bayt) üç RGBA piksele yazılır. Değerler 8 bitliktir: k/255 → k dönüşü kayıpsızdır.
const FRAG = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D;
uniform sampler2D tMap; out vec4 o;
float at(int i, int y) { return texelFetch(tMap, ivec2(i / 3, y), 0)[i % 3]; }
void main() { ivec2 p = ivec2(gl_FragCoord.xy); int i = p.x * 4; o = vec4(at(i, p.y), at(i + 1, p.y), at(i + 2, p.y), at(i + 3, p.y)); }`;

export function createReader(renderer, width, height) {
  const gl = renderer.getContext(), packed = width % 4 === 0, w = packed ? (width / 4) * 3 : width, size = w * height * 4, out = new Uint8Array(size), free = [], sizes = new Set();
  let program = null, copy = null, target = null, fbo = null, vao = null;
  // three.js GL durumunu kendi defterinde tutar: dokunulan her şey bulunduğu hâle döner (resetState temizleme rengini de sıfırlardı).
  const CAPS = [gl.BLEND, gl.DEPTH_TEST, gl.SCISSOR_TEST, gl.STENCIL_TEST, gl.CULL_FACE, gl.DITHER, gl.SAMPLE_ALPHA_TO_COVERAGE];
  const untouched = (fn) => {
    const unit = gl.getParameter(gl.ACTIVE_TEXTURE); gl.activeTexture(gl.TEXTURE0);
    const tex = gl.getParameter(gl.TEXTURE_BINDING_2D), prog = gl.getParameter(gl.CURRENT_PROGRAM), array = gl.getParameter(gl.VERTEX_ARRAY_BINDING), view = gl.getParameter(gl.VIEWPORT), mask = gl.getParameter(gl.COLOR_WRITEMASK), on = CAPS.map((c) => gl.isEnabled(c));
    fn();
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.bindTexture(gl.TEXTURE_2D, tex); gl.activeTexture(unit); gl.useProgram(prog); gl.bindVertexArray(array); gl.viewport(...view); gl.colorMask(...mask); CAPS.forEach((c, i) => (on[i] ? gl.enable(c) : gl.disable(c)));
  };
  if (packed) untouched(() => {
    renderer.setRenderTarget(null);
    const shader = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; };
    program = gl.createProgram(); gl.attachShader(program, shader(gl.VERTEX_SHADER, VERT)); gl.attachShader(program, shader(gl.FRAGMENT_SHADER, FRAG)); gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(`vithree readback: ${gl.getProgramInfoLog(program)}`);
    const tex = (tw) => { const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, tw, height); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST); return t; };
    copy = tex(width); target = tex(w); vao = gl.createVertexArray();
    fbo = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fbo); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, target, 0);
  });
  // Olay döngüsüne döner: Chrome çitin durumunu ancak o zaman günceller.
  const channel = new MessageChannel(), waiting = [];
  channel.port1.onmessage = () => waiting.shift()?.();
  const turn = () => new Promise((r) => { waiting.push(r); channel.port2.postMessage(0); });
  return {
    format: packed ? 'rgb24' : 'rgba', size,
    start() {
      renderer.setRenderTarget(null);
      const pbo = free.pop() ?? gl.createBuffer(), fresh = !sizes.has(pbo);
      const grab = () => {
        gl.bindBuffer(gl.PIXEL_PACK_BUFFER, pbo);
        if (fresh) { gl.bufferData(gl.PIXEL_PACK_BUFFER, size, gl.STREAM_COPY); sizes.add(pbo); }
        gl.readPixels(0, 0, w, height, gl.RGBA, gl.UNSIGNED_BYTE, 0);
        gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
      };
      if (packed) untouched(() => {
        gl.bindTexture(gl.TEXTURE_2D, copy); gl.copyTexSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 0, 0, width, height);
        gl.bindFramebuffer(gl.FRAMEBUFFER, fbo); gl.viewport(0, 0, w, height); gl.colorMask(true, true, true, true);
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
