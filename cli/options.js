// Komut satırı seçeneklerinin denetimi: yanlış yazılmış bir seçenek (--sclae) ya da anlamsız bir değer (--scale abc, --crf 999) Chrome açılmadan,
// ne yazılması gerektiğini söyleyen tek satırla durdurulur. Eskiden yanlış yazılan seçenek sessizce yok sayılıyor, bozuk değer ffmpeg'in ham
// hatası olarak ya da siyah bir kare olarak geri geliyordu. Yalnız kare çizen komutlar denetlenir (render, still, sheet, lint, info).

import { nearest } from '../src/kit/validate.js';

const KNOWN = ['as', 'audio', 'bpm', 'cache', 'captions', 'changed', 'cols', 'concurrency', 'crf', 'data', 'debug', 'encoder', 'every', 'fix', 'format', 'fps', 'frame', 'frames',
  'h', 'help', 'jobs', 'json', 'loudness', 'motion', 'motion-blur', 'no-cache', 'no-labels', 'only', 'out', 'preset', 'resume', 'samples', 'scale', 'seconds', 'set', 'shutter',
  'splice', 'stall', 'strict', 'subtitles', 'vars', 'width'];
export const CHECKED = ['render', 'still', 'sheet', 'lint', 'info'];
const PRESETS = ['ultrafast', 'superfast', 'veryfast', 'faster', 'fast', 'medium', 'slow', 'slower', 'veryslow', 'placebo'];

// Başka araçlardan alışılmış seçenekler: burada hangisi aynı işi yapar?
const MEANS = { quality: '--crf 16 for a better picture, --scale 2 for 4K', size: '--format reel, or "formats" in the film', resolution: '--scale 0.5 or --scale 2', height: '--scale', fast: '--scale 0.5', draft: '--scale 0.5', force: 'nothing: a render replaces the old file', open: 'nothing: open the file yourself', verbose: '--debug', duration: '"for" on a step or scene of the film', time: '--frame, in frames: seconds × fps' };
const num = (v) => (v === true || String(v).trim() === '' ? NaN : Number(v));
const RULES = {
  scale: (v) => (num(v) > 0 && num(v) <= 4 ? null : 'must be a number above 0, up to 4 (1 is full size, 0.5 a quick half-size draft)'),
  crf: (v) => (num(v) >= 0 && num(v) <= 63 ? null : 'must be a number from 0 to 51 for mp4, up to 63 for webm (lower is better; 19 when left out)'),
  preset: (v) => (PRESETS.includes(v) ? null : `must be an x264 preset: ${PRESETS.slice(0, -1).join(', ')}`),
  concurrency: (v) => (Number.isInteger(num(v)) && num(v) >= 1 && num(v) <= 16 ? null : 'must be a number of tabs from 1 to 16 (chosen for you when left out)'),
  stall: (v) => (num(v) >= 0 ? null : 'must be a number of seconds (180 when left out; 0 waits for ever)'),
  loudness: (v) => (v === 'off' || (num(v) <= -5 && num(v) >= -40) ? null : 'must be a level in LUFS from -40 to -5, or off (-14 when left out)'),
  every: (v) => (num(v) > 0 ? null : 'must be a number of seconds above 0 (--every 0.5 is two frames per second)'),
  cols: (v) => (Number.isInteger(num(v)) && num(v) >= 1 ? null : 'must be a number of frames per row, from 1'),
  subtitles: (v) => (v === 'off' ? null : 'takes off: --subtitles off draws the film without its subtitles (the lines are still spoken)'),
  width: (v) => (num(v) >= 64 ? null : 'must be a number of pixels, 64 or more'),
  // Değer almayan seçenek filmin adından önce yazılırsa adı yutar (render --resume film): açıkça söylenir.
  resume: (v) => (v === true ? null : 'takes no value; write it after the film: vithree render <film> --data people.csv --resume'),
  changed: (v) => (v === true ? null : 'takes no value; write it after the film: vithree render <film> --changed'),
  frame: (v) => (v !== true && String(v).split(',').every((f) => /^\s*\d+\s*$/.test(f)) ? null : 'must be a frame number, or several with commas: --frame 30,90,180 (vithree info shows the frame range of every step)'),
};

/** Sorun varsa Error fırlatır (ileti: kullanıcıya yazılacak satır). cmd denetlenen komutlardan değilse hiçbir şey yapmaz. */
export function checkOptions(cmd, opt) {
  if (!CHECKED.includes(cmd)) return;
  for (const [k, v] of Object.entries(opt)) {
    if (!KNOWN.includes(k)) { const near = nearest(k, KNOWN)[0]; throw new Error(`${cmd}: there is no option --${k}${MEANS[k] ? ` (use ${MEANS[k]})` : near ? ` (did you mean --${near}?)` : ''}; vithree ${cmd} --help lists them`); }
    if (k === 'fps' && cmd === 'render' && opt.as !== 'gif' && !/\.gif$/i.test(String(opt.out ?? ''))) throw new Error('render: --fps sets the frame rate of a gif (--as gif); the frame rate of a film is written in the film ("fps")');
    const why = RULES[k]?.(v);
    if (why) throw new Error(`${cmd}: --${k}${v === true ? '' : ` ${v}`} ${why}`);
  }
}

/** still'in kare numaraları filmin içinde mi? (film açılınca bilinir) */
export function checkFrames(list, frames) {
  const out = list.filter((f) => !(f >= 0 && f < frames));
  if (out.length) throw new Error(`still: --frame ${out.join(',')} is outside the film: it has ${frames} frames, 0 to ${frames - 1}`);
}
