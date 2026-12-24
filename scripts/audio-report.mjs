#!/usr/bin/env node
// Ses ölçüm raporu (motor: cli/audio-report.js; kompozisyonlar için `vithree audio <id> --report` ile aynı).
//
//   node scripts/audio-report.mjs catch storybook reel          # kompozisyonlar: miks, kanallar, replik replik konuşma/yatak oranı
//   node scripts/audio-report.mjs --styles [playful tense]      # her müzik tarzı tek başına (30 sn; --seconds, --bpm)
//   node scripts/audio-report.mjs --sfx [pop thud]              # her ses efekti: üç kez art arda (yinelemeler aynı mı?)
//   node scripts/audio-report.mjs --file a.wav b.wav            # hazır dosyalar (--bpm: ritim ızgarası)
//   --out <klasör> (varsayılan out/audio-report) · --strict: sınırı aşan varsa çıkış kodu 1
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { reportCompositions, reportFiles, reportSfx, reportStyles } from '../cli/audio-report.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const argv = process.argv.slice(2), pos = [], opt = {}, FLAGS = ['file', 'styles', 'sfx', 'strict'];
for (let i = 0; i < argv.length; i++) {
  const a = argv[i];
  if (!a.startsWith('--')) { pos.push(a); continue; }
  const [k, v] = a.slice(2).split('=');
  opt[k] = v ?? (!FLAGS.includes(k) && argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[++i] : true);
}
const at = { root, outDir: resolve(process.cwd(), typeof opt.out === 'string' ? opt.out : 'out/audio-report'), opt };
if (!pos.length && !opt.styles && !opt.sfx) { console.error('Usage: node scripts/audio-report.mjs <composition…> | --styles [name…] | --sfx [name…] | --file <wav…>   [--out dir] [--strict]'); process.exit(1); }
try {
  const ok = await (opt.file ? reportFiles : opt.styles ? reportStyles : opt.sfx ? reportSfx : reportCompositions)(pos, at);
  process.exit(opt.strict && !ok ? 1 : 0);
} catch (e) { console.error('✖', e.message); process.exit(1); }
