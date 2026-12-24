#!/usr/bin/env node
// CI yardımcıları (üç işletim sisteminde aynı komut; kabuk farkı kalmasın):
//   node scripts/ci-probe.mjs streams <dosya.mp4> video[,audio]   akış türleri beklenenle aynı mı
//   node scripts/ci-probe.mjs pixels <klasör>                     klasördeki PNG ve mp4'lerin çözülmüş karelerinin özetleri
import { execFileSync } from 'node:child_process';
import { readdirSync, writeFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { arch, platform, release } from 'node:os';

const run = (cmd, args) => execFileSync(cmd, args, { encoding: 'utf8', maxBuffer: 1 << 28 });
const [what, target, want] = process.argv.slice(2);

if (what === 'streams') {
  if (!statSync(target).size) throw new Error(`${target} is empty`);
  const got = run('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_type', '-of', 'csv=p=0', target]).split(/\r?\n/).map((s) => s.trim()).filter(Boolean).sort().reverse().join(',');
  const info = run('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_name,width,height,nb_frames:format=duration', '-of', 'default=nw=1', target]).split(/\r?\n/).filter(Boolean).join(' ');
  console.log(`${target}: ${got} · ${info}`);
  if (got !== want) { console.error(`✖ expected streams "${want}", got "${got}"`); process.exit(1); }
} else if (what === 'pixels') {
  // Çözülmüş piksellerin MD5'i: PNG sıkıştırması ya da mp4 kabı değil, yalnızca görüntü karşılaştırılır.
  const out = { platform: platform(), arch: arch(), release: release(), node: process.version, ffmpeg: run('ffmpeg', ['-version']).split(/\r?\n/)[0], files: {} };
  for (const name of readdirSync(target).sort()) {
    if (!/\.(png|mp4)$/.test(name)) continue;
    const md5 = run('ffmpeg', ['-v', 'error', '-i', join(target, name), '-an', ...(name.endsWith('.png') ? ['-pix_fmt', 'rgba'] : []), '-f', 'framemd5', '-']).split(/\r?\n/).filter((l) => l && !l.startsWith('#')).map((l) => l.split(',').pop().trim());
    out.files[name] = md5;
    console.log(`${name}: ${md5.length} frame(s) · ${md5[0]}${md5.length > 1 ? ' …' : ''}`);
  }
  writeFileSync(join(target, 'pixels.json'), JSON.stringify(out, null, 2) + '\n');
} else {
  console.error('Usage: ci-probe.mjs streams <file> <video[,audio]> | pixels <dir>');
  process.exit(1);
}
