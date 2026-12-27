// vithree'yi Node'dan kullanmak: bir sunucu, kuyruk ya da betik videoyu komut satırı yazmadan üretir.
//
//   import { render, still, info, lint } from 'vithree/node';
//   const { file } = await render('welcome', { vars: { name: 'Ada' }, out: 'out/ada.mp4', onProgress: (p) => console.log(p.frame, p.frames) });
//
// Her çağrı komut satırını kendi sürecinde çalıştırır: Chrome ve ffmpeg orada yaşar, biten ya da çöken bir render çağıranı etkilemez,
// aynı anda birkaç render güvenle koşar. Seçenekler komut satırındakilerle aynıdır ({ scale: 0.5, captions: 'srt', encoder: 'hardware' }).
import { spawn } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const CLI = resolve(dirname(fileURLToPath(import.meta.url)), 'vithree.js');
const OWN = ['vars', 'project', 'onProgress', 'onLog', 'signal', 'env'];

/** { scale: 0.5, captions: true, 'no-cache': true } → ['--scale', '0.5', '--captions', '--no-cache']. false ve undefined atlanır. */
export function toArgs(options = {}) {
  const out = [];
  for (const [k, v] of Object.entries(options)) {
    if (OWN.includes(k) || v === undefined || v === null || v === false) continue;
    const flag = `--${k.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}`;
    if (v === true) out.push(flag); else out.push(flag, Array.isArray(v) ? v.join(',') : String(v));
  }
  return out;
}

/** Komut satırını çalıştırır. Döner: { code, text, lines }. Hata iletisi: çıktıdaki ✖ satırı (ve onu izleyen ayrıntı). */
function run(args, { vars, project, onProgress, onLog, signal, env } = {}) {
  return new Promise((done, fail) => {
    const child = spawn(process.execPath, [CLI, ...args], {
      cwd: project ?? process.cwd(), signal, stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env, ...env, ...(project && { VITHREE_PROJECT: resolve(project) }), ...(vars && { VITHREE_VARS: JSON.stringify({ values: vars, strict: true }) }), ...(onProgress && { VITHREE_PROGRESS: '1' }) },
    });
    let text = '', rest = '';
    const take = (chunk) => {
      rest += chunk;
      const lines = rest.split(/\r?\n/); rest = lines.pop();
      for (const line of lines) {
        const p = /^@progress (\d+) (\d+)$/.exec(line);
        if (p) { onProgress?.({ frame: +p[1], frames: +p[2], ratio: +p[2] ? +p[1] / +p[2] : 1 }); continue; }
        text += `${line}\n`; onLog?.(line);
      }
    };
    child.stdout.setEncoding('utf8').on('data', take); child.stderr.setEncoding('utf8').on('data', take);
    child.on('error', fail);
    child.on('close', (code) => {
      if (rest) { text += rest; onLog?.(rest); }
      if (code === 0) { done({ code, text }); return; }
      const lines = text.split('\n'), at = lines.findIndex((l) => l.startsWith('✖'));
      const e = new Error(at < 0 ? text.trim().split('\n').slice(-6).join('\n') || `vithree ${args[0]} exited with ${code}` : [lines[at].slice(1).trim(), ...lines.slice(at + 1).filter((l) => l.trim())].join('\n'));
      e.code = code; e.output = text; fail(e);
    });
  });
}

const written = (text, ext) => [...text.matchAll(/^✔ (.+?)(?:  \(.*\))?$/gm)].map((m) => m[1].replace(/ is up to date$/, '')).filter((f) => ext.test(f));

/**
 * Bir filmi videoya çevirir. film: films/ içindeki dosyanın adı (uzantısız) ya da bir kompozisyonun kimliği.
 * options: komut satırı seçenekleri (out, scale, as, captions, encoder, frames, changed, format…) ve
 *   vars: { ad: değer }  filmdeki {{ad}} yerleri · project: filmlerin durduğu klasör (varsayılan: çalışma klasörü)
 *   onProgress({ frame, frames, ratio }) · onLog(satır) · signal: AbortSignal (render'ı durdurur)
 * Döner: { file, captions: [dosya], seconds, log }.
 */
export async function render(film, options = {}) {
  const t0 = Date.now(), { text } = await run(['render', film, ...toArgs(options)], options);
  return { file: written(text, /\.(mp4|webm|mov|gif)$/i).at(-1) ?? null, captions: written(text, /\.(srt|vtt)$/i), seconds: (Date.now() - t0) / 1000, log: text };
}

/** Tek kareler. options.frame: sayı ya da liste; birden çok kare için out içinde %d bulunmalıdır. Döner: { files }. */
export async function still(film, options = {}) {
  const { text } = await run(['still', film, ...toArgs(options)], options);
  return { files: text.split('\n').map((l) => l.replace(/^✔ /, '').trim()).filter((l) => /\.png$/i.test(l)), log: text };
}

/** Filmin süresi, boyutu ve zaman çizelgesi (render etmeden); `vithree info --json` ile aynı veri. */
export async function info(film, options = {}) {
  return JSON.parse((await run(['info', film, '--json', ...toArgs(options)], options)).text);
}

/** Resimdeki, hareketteki, yazıdaki ve zamanlamadaki sorunlar; `vithree lint --json` ile aynı veri. Hata bulunsa da döner (fırlatmaz). */
export async function lint(film, options = {}) {
  try { return JSON.parse((await run(['lint', film, '--json', ...toArgs(options)], options)).text); } catch (e) {
    const from = e.output?.search(/^\{/m) ?? -1;
    if (from >= 0) try { return JSON.parse(e.output.slice(from)); } catch { /* JSON değil: asıl hata */ }
    throw e;
  }
}
