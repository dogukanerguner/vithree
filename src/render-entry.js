// Başsız Chrome'da çalışan render ucu. CLI bu sayfadaki window.__vithree ile konuşur.
import { mount } from './core/runtime.js';
import { encodeWav } from './core/audio.js';
import { compositions } from './compositions/index.js';

const q = new URLSearchParams(location.search);
const comp = compositions[q.get('comp')];
const canvas = document.getElementById('c');
const sink = q.get('sink');
let inst, ws;

// Başlık + ikili gövde gönderir, CLI'nin "ok" yanıtını bekler (geri basınç).
function send(head, body) {
  return new Promise((res, rej) => {
    ws.onmessage = () => res();
    ws.onerror = ws.onclose = () => rej(new Error('CLI bağlantısı koptu'));
    ws.send(head);
    ws.send(body);
  });
}
async function connect() {
  if (ws) return;
  ws = new WebSocket(sink);
  ws.binaryType = 'arraybuffer';
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = () => rej(new Error('CLI alıcısına bağlanılamadı')); });
}

window.__vithree = {
  ready: (async () => {
    if (!comp) throw new Error(`No such composition: ${q.get('comp')} (available: ${Object.keys(compositions).join(', ')})`);
    inst = await mount(comp, { canvas, scale: parseFloat(q.get('scale') ?? '1') });
    const gl = inst.renderer.getContext();
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    await inst.prepareFrame(0);
    inst.renderFrame(0); // shader'ları ısıt
    return {
      id: comp.id, width: inst.width, height: inst.height, fps: comp.fps,
      durationInFrames: comp.durationInFrames, hasAudio: !!inst.audio, serial: !!globalThis.__vithreeSerial,
      gpu: dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : 'bilinmiyor',
    };
  })(),

  async renderFrames({ first, last, step, offset }) {
    const buf = new Uint8Array(inst.width * inst.height * 4);
    await connect();
    const ms = { draw: 0, read: 0, send: 0, frames: 0 };
    for (let f = first + offset; f <= last; f += step) {
      await inst.prepareFrame(f);
      const t0 = performance.now();
      inst.renderFrame(f);
      const t1 = performance.now();
      inst.readPixels(buf); // GPU kuyruğunu da boşaltır: gerçek çizim süresi burada görünür
      const t2 = performance.now();
      await send(`frame ${f}`, buf);
      ms.draw += t1 - t0; ms.read += t2 - t1; ms.send += performance.now() - t2; ms.frames++;
    }
    ws.send(`done ${JSON.stringify(ms)}`);
    return ms;
  },

  async sendAudio() {
    await connect();
    await send('audio', encodeWav(inst.audio.buffer));
  },

  async still(frame) {
    await inst.prepareFrame(frame);
    inst.renderFrame(frame);
    return canvas.toDataURL('image/png');
  },
};
