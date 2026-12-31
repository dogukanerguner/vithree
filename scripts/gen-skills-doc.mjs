// docs/skills.md içindeki tabloyu beceri kataloğundan yazar: node scripts/gen-skills-doc.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { SKILLS } from '../src/kit/skills/catalog.js';
const T = { n: 'number', s: 'text', c: 'colour', b: 'true/false', p: '[x, z]', l: 'list', o: 'name(s)', m: '{ name: value }' }, G = { model: 'Shapes', surface: 'Surfaces', light: 'Light', air: 'Air and water', camera: 'Camera and drawing', motion: 'Motion' };
const out = Object.entries(G).map(([g, title]) => `### ${title}\n\n| Skill | What it does | Used by itself | Options (the first is the plain value) |\n| --- | --- | --- | --- |\n${SKILLS.filter((s) => s.group === g).map((s) => { const O = Object.entries(s.options).sort(([a], [b]) => (b === s.main) - (a === s.main)); return `| \`${s.id}\` | ${s.about} | ${s.auto} | ${O.map(([k, t]) => `\`${k}\` ${Array.isArray(t) ? t.join(' · ') : T[t]}`).join('; ')} |`; }).join('\n')}`).join('\n\n');
const f = new URL('../docs/skills.md', import.meta.url), s = readFileSync(f, 'utf8'); writeFileSync(f, s.replace(/<!-- table -->[\s\S]*<!-- \/table -->/, `<!-- table -->\n${out}\n<!-- /table -->`));
