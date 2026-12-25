// Hazır tanıtım filmlerinin ekran görüntülerini yeniden çeker (films/assets/quillmoor, films/assets/mosswick): node tests/fixtures/capture-assets.mjs
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { brandOf, capture } from '../../cli/capture.js';
import { serveSite } from './site-server.mjs';

const project = resolve(dirname(fileURLToPath(import.meta.url)), '../..'), site = await serveSite(), quality = 84;
const quill = { project, quality, out: 'films/assets/quillmoor' }, moss = { project, quality, out: 'films/assets/mosswick' };
const home = await capture(site.url, { ...quill, scroll: true });
await brandOf(home); // simge ve paylaşım görseli
await capture(`${site.url}/app.html`, { ...quill, device: 'laptop', prefix: 'app-', steps: [{ click: 'text=New invoice' }, { click: 'text=Send it' }, { click: 'text=Forecast' }] });
for (const device of ['phone', 'tablet']) await capture(`${site.url}/walk.html`, { ...moss, device, prefix: `${device}-`, steps: [{ click: 'text=Walks' }, { click: 'text=Log' }] });
await site.close();
