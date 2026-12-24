// Desen kataloğu: kitteki desen ailelerini tek karede gösterir. Belgelerdeki görseller buradan çıkar.
//   npm run still swatches -- --frame 0     → üreteçler (make:*)
//   kare 1: Hero Patterns · kare 2: GeoPattern + ikonlar · kare 3+: rastgele tohumlar
import * as THREE from 'three';
import { defineComposition, loadFont } from 'vithree';
import { createPattern, patternsReady, MAKER_NAMES, HERO_NAMES, GEO_NAMES } from 'vithree/kit';
import inter700 from '@fontsource/inter/files/inter-latin-700-normal.woff?url';

const W = 1920, H = 1080, COLS = 10, ROWS = 5, PAGES = 8;
const ICONS = ['star', 'heart', 'leaf', 'lightning', 'paw-print', 'moon-stars', 'flower-lotus', 'cactus', 'fish', 'cat', 'rocket', 'cherries', 'butterfly', 'anchor', 'mountains', 'umbrella', 'cookie', 'ghost', 'planet', 'bird,feather', 'sun,cloud', 'guitar,music-notes', 'pizza,hamburger', 'skull,bone'];
const page = (k) => {
  if (k === 0) return MAKER_NAMES.map((n, i) => ({ use: `make:${n}`, seed: i + 1, palette: i * 37 + 5 }));
  if (k === 1) return HERO_NAMES.slice(0, 50).map((n, i) => ({ use: `hero:${n}`, palette: i * 53 + 11 }));
  if (k === 2) return HERO_NAMES.slice(50).map((n, i) => ({ use: `hero:${n}`, palette: i * 29 + 3 }));
  if (k === 3) return [...GEO_NAMES.map((n, i) => ({ use: `geo:${n}`, seed: i * 7 + 1, palette: i * 41 + 9 })), ...ICONS.map((n, i) => ({ use: `icon:${n}`, seed: i + 3, palette: i * 61 + 17 }))];
  if (k === 4) return MAKER_NAMES.map((n, i) => ({ use: `make:${n}`, seed: i + 101, palette: i * 71 + 23 }));
  return Array.from({ length: COLS * ROWS }, (_, i) => (k - 5) * 1000 + i + 1);
};

export const swatches = defineComposition({
  id: 'swatches', width: W, height: H, fps: 1, durationInFrames: PAGES,
  async setup({ renderer }) {
    await loadFont('Inter', inter700, { weight: '700' });
    const canvas = document.createElement('canvas');
    canvas.width = W; canvas.height = H;
    const g = canvas.getContext('2d'), tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    const scene = new THREE.Scene(), camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    scene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false })));
    const pages = [];
    for (let k = 0; k < PAGES; k++) pages.push(page(k).slice(0, COLS * ROWS).map((s) => createPattern(s, { size: 512 })));
    await patternsReady();
    return {
      render({ frame }) {
        const list = pages[Math.min(PAGES - 1, frame)], pad = 14, cw = (W - pad) / COLS, ch = (H - pad) / ROWS;
        g.fillStyle = '#15141a'; g.fillRect(0, 0, W, H);
        list.forEach((p, i) => {
          const x = pad + (i % COLS) * cw, y = pad + Math.floor(i / COLS) * ch, w = cw - pad, h = ch - pad;
          g.save(); g.beginPath(); g.roundRect(x, y, w, h, 14); g.clip();
          // Karo, en-boy oranı korunarak hücreye döşenir.
          const tw = w / 1.0, th = tw / p.aspect;
          for (let yy = y; yy < y + h; yy += th) for (let xx = x; xx < x + w; xx += tw) g.drawImage(p.canvas, xx, yy, tw + 0.5, th + 0.5);
          g.fillStyle = 'rgba(12, 11, 16, 0.78)'; g.fillRect(x, y + h - 30, w, 30);
          g.fillStyle = '#f4f2ee'; g.font = '700 15px Inter'; g.textBaseline = 'middle'; g.fillText(p.id.length > 21 ? p.id.slice(0, 20) + '…' : p.id, x + 10, y + h - 14);
          g.restore();
        });
        tex.needsUpdate = true;
        renderer.setRenderTarget(null);
        renderer.render(scene, camera);
      },
    };
  },
});
