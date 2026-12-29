// Tanıtım filminin anlatımını sıkılaştırır: kayıttaki sessizlikleri bulur, duraklamaları kısaltır,
// hızı biraz artırır ve her söz parçasının yeni zamanını timing.json'a yazar (kurgu bu zamanlara göre kesilir).
// Kullanım: node scripts/promo-voice.mjs [klasör]   (varsayılan films/voices/promo-tr)
// Her parçanın `line` alanı, kayıttaki uzun duraklamalarla (metindeki <break>) ayrılan kaçıncı cümle öbeğinde olduğunu söyler.
import { execFileSync, spawnSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';

const DIR = process.argv[2] ?? 'films/voices/promo-tr', SRC = `${DIR}/narration.mp3`;
const SPEED = 1.07, PAD = 0.05, LEAD = 0.35;          // hız, parça kenar payı (sn), baştaki boşluk (sn)
const gapFor = (g) => (g > 0.8 ? 0.4 : Math.min(g, 0.26));   // uzun duraklama (konu değişimi) ve kısa nefes

const dur = parseFloat(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', SRC]).toString());
const log = spawnSync('ffmpeg', ['-hide_banner', '-i', SRC, '-af', 'silencedetect=noise=-38dB:d=0.28', '-f', 'null', '-'], { encoding: 'utf8' }).stderr;
const st = [...log.matchAll(/silence_start: ([\d.]+)/g)].map((m) => +m[1]);
const en = [...log.matchAll(/silence_end: ([\d.]+)/g)].map((m) => +m[1]);
const segs = [];
let a = 0;
for (let i = 0; i < st.length; i++) {
  if (st[i] - a > 0.15) segs.push({ a: Math.max(0, a - PAD), b: st[i] + PAD, gap: (en[i] ?? dur) - st[i] });
  a = en[i] ?? dur;
}
if (dur - a > 0.15) segs.push({ a: a - PAD, b: dur, gap: 0 });

let t = LEAD, line = 0;
const parts = [], timing = [];
parts.push(`anullsrc=r=44100:cl=mono,atrim=0:${LEAD}[lead]`);
const labels = ['[lead]'];
segs.forEach((s, i) => {
  const d = (s.b - s.a) / SPEED, g = i < segs.length - 1 ? gapFor(s.gap) : 0.2;
  parts.push(`[0:a]atrim=${s.a.toFixed(3)}:${s.b.toFixed(3)},asetpts=PTS-STARTPTS,aformat=sample_rates=44100:channel_layouts=mono,atempo=${SPEED},afade=t=in:d=0.02,areverse,afade=t=in:d=0.03,areverse,apad=pad_dur=${g}[s${i}]`);
  labels.push(`[s${i}]`);
  timing.push({ i, line, t0: +(t + PAD / SPEED).toFixed(3), t1: +(t + d - PAD / SPEED).toFixed(3) });
  if (s.gap > 0.95) line++;
  t += d + g;
});
parts.push(`${labels.join('')}concat=n=${labels.length}:v=0:a=1,loudnorm=I=-15:TP=-1.5:LRA=7[out]`);
execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', SRC, '-filter_complex', parts.join(';'), '-map', '[out]', '-ar', '44100', '-b:a', '192k', `${DIR}/narration-tight.mp3`]);
writeFileSync(`${DIR}/timing.json`, JSON.stringify({ duration: +t.toFixed(3), segments: timing }, null, 1));
console.log(`${segs.length} parça, ${t.toFixed(2)} sn`);
for (const s of timing) console.log(s.i, s.line, s.t0, s.t1);
