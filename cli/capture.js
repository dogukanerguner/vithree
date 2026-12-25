// vithree capture <adres>: kullanıcının kendi sayfasının ekran görüntülerini çeker (kurulu Chrome ile) ve reklama yapıştırılacak JSON'u yazar.
// Yalnızca verilen adres açılır; bağlantılar izlenmez. Sayfanın kendi yüklediği dosyalar dışındaki istekler aynı kökteki simge, og:image
// ve (alt sayfa çekiliyorsa) marka adını başlıktan ayırmak için ana sayfanın başlığıdır. Çerez bandında yalnız kullanıcının yazdığı düğmeye basılır.
// `vithree new <ad> --template website-launch --from <adres>` de bunu kullanır (bkz. fillTemplate).
import { mkdirSync, writeFileSync, existsSync } from 'node:fs';
import { basename, dirname, relative, resolve } from 'node:path';
import puppeteer from 'puppeteer-core';
import { findChrome } from './chrome.js';

// Aygıt → [en, boy, piksel oranı] (CSS pikseli); src/kit/devices.js → DEVICE_VIEWPORTS ile aynı ekran oranları.
// Telefonda sayfanın üstüne durum çubuğu için 48 piksel ayrılır ("bar": true), sayfa kalan boyla çekilir.
export const VIEWPORTS = { desktop: [1440, 900, 2], laptop: [1440, 900, 2], tablet: [834, 1112, 2], phone: [390, 775, 3] };
const MAX_PX = 8192; // bir dokunun her makinede (yazılımsal GL dahil) sığan en uzun kenarı
const USAGE = `Usage: vithree capture <url> [--out films/assets/<name>] [--device desktop|laptop|tablet|phone] [--dark]
         [--scroll] [--full] [--selector "#pricing"] [--click "text=Sign up"] [--type "#email=ada@example.com"] [--wait 500|".ready"] [--hide "#cookies"] [--palette] [--quality 86]
  --scroll      a tall picture of the page for the video to scroll through (up to ${MAX_PX} pixels high)
  --full        the whole page, however long
  --selector    an element on its own; may be repeated, and prints where it is on the page (for "zoom")
  --click, --type, --wait   steps, in the order you write them; every click and every type is saved as step-1, step-2, …
  --hide        a CSS selector to leave out of every picture, such as a cookie banner or a chat bubble; may be repeated
  --palette     colours, name, icon and texts of the page → films/brands/<name>.json (--force overwrites an existing kit)`;

/** Bayrakları sırasıyla okur: --click, --type ve --wait yazıldıkları sırada çalışır, --selector yinelenebilir. */
export function parseCapture(argv) {
  const o = { url: null, steps: [], selectors: [], hide: [] }, flags = ['dark', 'scroll', 'full', 'palette', 'force'], values = ['out', 'device', 'selector', 'hide', 'click', 'type', 'wait', 'quality'];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) { if (o.url) throw new Error(`One address at a time: got "${o.url}" and "${a}"`); o.url = a; continue; }
    const eq = a.indexOf('='), k = a.slice(2, eq < 0 ? undefined : eq);
    if (flags.includes(k)) { o[k] = true; continue; }
    if (!values.includes(k)) throw new Error(`Unknown option --${k}\n${USAGE}`);
    const v = eq < 0 ? argv[++i] : a.slice(eq + 1);
    if (v == null || v === '' || (eq < 0 && v.startsWith('--'))) throw new Error(`--${k} needs a value`);
    if (k === 'selector') o.selectors.push(v); else if (k === 'hide') o.hide.push(v); else if (['click', 'type', 'wait'].includes(k)) o.steps.push({ [k]: v }); else o[k] = v;
  }
  return o;
}

const slug = (s) => String(s).toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/ı/g, 'i').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
function checkUrl(v) {
  let u; try { u = new URL(/^[a-z][a-z0-9+.-]*:/i.test(v) && !/^[\w.-]+:\d/.test(v) ? v : `http://${v}`); } catch { throw new Error(`"${v}" is not an address. Write it like http://localhost:3000`); }
  if (!/^https?:$/.test(u.protocol)) throw new Error(`Only http:// and https:// pages can be captured, got "${v}". Serve a local file first, e.g. npx serve`);
  return u;
}

// ── Renkler ──
const hex = (c) => `#${c.map((v) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, '0')).join('')}`;
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const mix = (a, b, t) => hex(rgb(a).map((v, i) => v + (rgb(b)[i] - v) * t));
const lum = (h) => { const [r, g, b] = rgb(h).map((v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
/**
 * Sayfanın renklerinden reklam renkleri. Vurgu sayfada yazdığı gibi kalır, koyulaştırılmaz. Fon, sayfanın vurgudan ayrı bir marka rengi varsa odur
 * (brand); yoksa sayfanın kendi zemini: krem krem kalır, yalnız bir ucu kendi tonunda bir basamak koyulaşır (pencere fondan ayrışsın).
 */
export function brandColors({ background, accent, text, brand = null }) {
  const dark = lum(brand ?? background) < (brand ? 0.3 : 0.18), deeper = (h, t) => hex(rgb(h).map((v) => v * (1 - t))); // renk özünü korur: kanallar aynı oranda iner
  const bg = brand ? (dark ? [mix(brand, '#000000', 0.08), mix(brand, '#000000', 0.5)] : [mix(brand, '#ffffff', 0.5), mix(brand, '#ffffff', 0.12)]) : dark ? [mix(background, '#ffffff', 0.09), deeper(background, 0.3)] : [background, deeper(background, 0.07)];
  const ink = contrast(text, bg[1]) >= 4.5 ? text : dark ? '#ffffff' : '#16141a';
  return { bg, accent, text: ink, glow: brand && dark ? mix(brand, '#ffffff', 0.3) : dark ? mix(accent, '#ffffff', 0.15) : '#ffffff', shapes: [accent, mix(accent, dark ? '#ffffff' : '#000000', 0.3), background], buttonText: contrast('#ffffff', accent) >= 3 ? '#ffffff' : '#16141a' };
}

// ── Sayfanın içinde çalışan parçalar ──
/** Animasyonları son hâline getirir: aynı sayfa her çekimde aynı görünür. */
const settle = async () => { await document.fonts?.ready; for (const a of document.getAnimations()) { try { if (a.effect?.getComputedTiming().endTime === Infinity) { a.currentTime = 0; a.pause(); } else a.finish(); } catch { /* bitirilemeyen animasyon olduğu gibi kalır */ } } await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))); };
/** Tembel yüklenen görseller ve görününce beliren bölümler için sayfa bir kez baştan sona kaydırılır. */
const walk = async (limit) => { const h = Math.min(limit, document.documentElement.scrollHeight), back = [scrollX, scrollY]; for (let y = 0; y < h; y += innerHeight * 0.7) { scrollTo({ top: y, behavior: 'instant' }); await new Promise((r) => setTimeout(r, 70)); } scrollTo({ left: back[0], top: back[1], behavior: 'instant' }); await new Promise((r) => setTimeout(r, 120)); };
const find = (sel) => {
  if (!sel.startsWith('text=')) return document.querySelector(sel);
  const want = sel.slice(5).trim().toLowerCase(), seen = (e) => { const r = e.getBoundingClientRect(); return r.width > 1 && r.height > 1 && getComputedStyle(e).visibility !== 'hidden'; }, text = (e) => (e.innerText || e.value || e.getAttribute('aria-label') || '').trim().toLowerCase();
  const press = [...document.querySelectorAll('a,button,[role=button],[role=tab],[role=menuitem],input[type=submit],input[type=button],summary,label')].filter(seen), all = () => [...document.querySelectorAll('body *')].filter((e) => seen(e) && ![...e.children].some((c) => text(c).includes(want)));
  return press.find((e) => text(e) === want) ?? press.find((e) => text(e).includes(want)) ?? all().find((e) => text(e).includes(want)) ?? null;
};
/** Sayfanın üstünü örten sabit katmanlar: çerez bandı, açılır pencere, sohbet balonu. Üst başlık ve yan menü sayılmaz. Döner: [{ sel, consent, cover, name }]. */
const overlays = () => {
  const W = innerWidth, H = innerHeight, out = [];
  for (const e of document.querySelectorAll('body *')) {
    const s = getComputedStyle(e); if ((s.position !== 'fixed' && s.position !== 'sticky') || s.visibility === 'hidden' || s.display === 'none' || +s.opacity < 0.1 || s.pointerEvents === 'none') continue;
    if (out.some((o) => o.e.contains(e))) continue;
    const r = e.getBoundingClientRect(), w = Math.min(r.right, W) - Math.max(r.left, 0), h = Math.min(r.bottom, H) - Math.max(r.top, 0);
    if (w < 40 || h < 24) continue;
    const text = `${e.id} ${e.className?.baseVal ?? e.className} ${e.getAttribute('aria-label') ?? ''} ${(e.innerText ?? '').slice(0, 600)}`, consent = /cookie|consent|gdpr|çerez|\bkvkk\b/i.test(text) && !!e.querySelector('button,a,[role=button],input'), cover = (w * h) / (W * H);
    if (!consent && (s.position === 'sticky' || (r.top <= 2 && h < H * 0.3) || (h > H * 0.8 && w < W * 0.35) || e.matches('header,nav,aside') || cover < 0.04)) continue;
    out.push({ e, sel: e.id ? `#${CSS.escape(e.id)}` : e.classList.length ? `.${CSS.escape(e.classList[0])}` : e.getAttribute('role') ? `[role=${e.getAttribute('role')}]` : e.tagName.toLowerCase(), consent, cover });
  }
  return out.map(({ sel, consent, cover }) => ({ sel, consent, cover }));
};
/** Alta ya da kenara sabitlenmiş parçalar uzun sayfa görüntüsünün ortasında kalır: o çekimde gizlenir (üst başlık bir kez, en üstte görünür). */
const unpin = (on) => { if (!on) { for (const e of document.querySelectorAll('[data-vithree-pinned]')) { e.style.visibility = e.dataset.vithreePinned; delete e.dataset.vithreePinned; } return 0; } let n = 0; for (const e of document.querySelectorAll('body *')) { const s = getComputedStyle(e), r = e.getBoundingClientRect(); if (s.position !== 'fixed' || s.visibility === 'hidden' || r.width < 2 || r.height < 2 || r.top <= innerHeight * 0.1 || e.closest('[data-vithree-pinned]')) continue; e.dataset.vithreePinned = e.style.visibility; e.style.visibility = 'hidden'; n++; } return n; };
/** Tıklanan öge bir çerez ya da izin sorusunun düğmesi mi? O tıklama bir sahne değildir. */
const consentButton = (e) => { const text = (x) => `${x.id} ${x.className?.baseVal ?? x.className} ${(x.innerText ?? '').slice(0, 600)}`, label = (e.innerText || e.value || e.getAttribute('aria-label') || '').trim(); for (let p = e.parentElement; p && p !== document.body; p = p.parentElement) { const s = getComputedStyle(p); if ((s.position === 'fixed' || s.position === 'sticky' || p.matches('dialog,[role=dialog],[role=alertdialog]')) && /cookie|consent|gdpr|çerez|\bkvkk\b/i.test(text(p))) return true; } return /^(accept|allow|reject|decline|deny|refuse|agree)( (to )?(all|cookies|all cookies|and close|optional cookies))?$|^(only|strictly) necessary|cookies?$/i.test(label); };
/** Başlık, açıklama, renkler ve bölümler: kaydırılmamış sayfadan okunur. */
const describe = async (limit) => {
  const meta = (n) => document.querySelector(`meta[property="${n}"],meta[name="${n}"]`)?.content?.trim() || null, clean = (s) => s?.replace(/\s+/g, ' ').trim() || null;
  const hexOf = (c) => { const g = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d'); g.fillStyle = c; g.fillRect(0, 0, 1, 1); const d = g.getImageData(0, 0, 1, 1).data; return d[3] < 200 ? null : `#${[0, 1, 2].map((i) => d[i].toString(16).padStart(2, '0')).join('')}`; };
  const box = (e) => { const r = e.getBoundingClientRect(); return [r.left + scrollX, r.top + scrollY, r.width, r.height]; }, shown = (e) => { const r = e.getBoundingClientRect(), s = getComputedStyle(e); return r.width > 8 && r.height > 8 && s.visibility !== 'hidden' && s.opacity !== '0'; };
  const sat = (h) => { const v = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)), a = Math.max(...v), b = Math.min(...v); return a ? (a - b) / a : 0; };
  // Vurgu rengi: düğmelerin dolgusu (ilk ekrandakiler ağır basar), logonun ve simgenin rengi, bağlantılar. Gri hiçbir zaman vurgu olmaz, sayfada renk varsa.
  const consent = (e) => { for (let p = e; p && p !== document.body; p = p.parentElement) if (/fixed|sticky/.test(getComputedStyle(p).position) && /cookie|consent|gdpr|çerez/i.test(`${p.id} ${p.className} ${(p.innerText ?? '').slice(0, 600)}`)) return true; return false; };
  const score = {}, buttons = [...document.querySelectorAll('a,button,[role=button],input[type=submit]')].filter((e) => shown(e) && !consent(e)), base = hexOf(getComputedStyle(document.body).backgroundColor) ?? hexOf(getComputedStyle(document.documentElement).backgroundColor) ?? '#ffffff';
  const chroma = (h) => { const v = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)); return Math.max(...v) - Math.min(...v); }, vote = (c, w) => { if (c && c !== base && sat(c) > 0.3 && chroma(c) > 50) score[c] = (score[c] ?? 0) + w; };
  for (const e of buttons) { const [, y, w, h] = box(e); vote(hexOf(getComputedStyle(e).backgroundColor), Math.min(w * h, 20000) * (y < innerHeight ? 2 : 1)); }
  for (const e of [...document.querySelectorAll('[class*=logo],[class*=logo] *,[class*=brand],[class*=brand] *,header svg *,nav svg *,aside svg *')].slice(0, 80)) { if (!e.getBoundingClientRect().width || consent(e)) continue; const s = getComputedStyle(e); vote(hexOf(s.backgroundColor), 1500); if (e.closest('svg') && s.fill !== 'none') vote(hexOf(s.fill), 1500); }
  for (const e of buttons.filter((e) => e.tagName === 'A').slice(0, 60)) vote(hexOf(getComputedStyle(e).color), 120);
  const theme = meta('theme-color'), link = document.querySelector('main a, a');
  // Marka rengi: simgenin, büyük bölümlerin ve :root değişkenlerinin, vurgudan ayrı renkteki en ağır tonu. Tek renkli sayfada yoktur.
  const hue = (h) => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)), M = Math.max(r, g, b), d = M - Math.min(r, g, b); return !d ? 0 : 60 * (M === r ? ((g - b) / d + 6) % 6 : M === g ? (b - r) / d + 2 : (r - g) / d + 4); }, gap = (a, b) => { const d = Math.abs(hue(a) - hue(b)); return Math.min(d, 360 - d); };
  const icons = [...document.querySelectorAll('link[rel~=icon],link[rel=apple-touch-icon]')].map((l) => l.href), iconColors = [], tones = [], tone = (c, w) => { if (c && sat(c) > 0.3 && Math.max(...[1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16))) > 30) tones.push([c, w]); };
  for (const src of icons.filter((s) => { try { return new URL(s).origin === location.origin; } catch { return false; } }).slice(0, 1)) try {
    const img = Object.assign(new Image(), { src }); await img.decode(); const g = Object.assign(document.createElement('canvas'), { width: 48, height: 48 }).getContext('2d'); g.drawImage(img, 0, 0, 48, 48);
    const d = g.getImageData(0, 0, 48, 48).data, n = {}; let all = 0; for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 200) { const c = `#${[0, 1, 2].map((q) => d[i + q].toString(16).padStart(2, '0')).join('')}`; n[c] = (n[c] ?? 0) + 1; all++; }
    for (const [c, k] of Object.entries(n)) if (k / all > 0.03) { iconColors.push([c, k / all]); tone(c, (k / all) * 1.5); }
  } catch { /* okunamayan simge: renk sayfadan gelir */ }
  for (const e of document.querySelectorAll('header,footer,section,main > div,body > div,aside')) { if (!shown(e) || consent(e)) continue; const [, , w, h] = box(e); tone(hexOf(getComputedStyle(e).backgroundColor), Math.min(1, (w * h) / (innerWidth * innerHeight))); }
  const vars = getComputedStyle(document.documentElement); for (const s of document.styleSheets) try { for (const r of s.cssRules) if (r.selectorText === ':root') for (const k of r.style) if (k.startsWith('--')) { const v = vars.getPropertyValue(k).trim(); if (/^(#|rgb|hsl|oklch)/.test(v)) tone(hexOf(v), /brand|primary/.test(k) ? 1 : 0.3); } } catch { /* başka kökten stil dosyası okunamaz */ }
  if (theme) tone(hexOf(theme), 0.6);
  if (theme) vote(hexOf(theme), 1500); for (const [c, k] of iconColors) vote(c, 2500 * k);
  const accent = Object.entries(score).sort((a, b) => b[1] - a[1])[0]?.[0] ?? tones.toSorted((a, b) => b[1] - a[1])[0]?.[0] ?? (theme && hexOf(theme)) ?? (link && hexOf(getComputedStyle(link).color)) ?? '#4a63ff';
  const own = tones.filter(([c]) => gap(c, accent) > 35), weight = (c) => own.reduce((n, [d, w]) => n + (gap(c, d) < 22 ? w : 0), 0), lead = own.map(([c]) => c).sort((a, b) => weight(b) - weight(a))[0], light = (c) => Math.max(...[1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)));
  const brand = lead && weight(lead) >= 0.8 ? own.map(([c]) => c).filter((c) => gap(c, lead) < 22 && light(c) < 235).sort((a, b) => light(b) * sat(b) - light(a) * sat(a))[0] ?? null : null;
  // Markanın yazılı adı: logonun alt metni ya da ana sayfaya giden başlık bağlantısının yazısı.
  const mark = [...document.querySelectorAll('header img[alt],nav img[alt],aside img[alt],img[class*=logo][alt],[class*=logo],[class*=brand],header a[href="/"],nav a[href="/"],header b,aside b')].map((e) => clean(e.alt || e.getAttribute('aria-label') || e.innerText)?.replace(/\s*(logo|home)$/i, '')).find((t) => t && t.length < 28 && !/^(home|menu|logo)$/i.test(t)) ?? null;
  // Bölümler: her h2/h3, en çok bir ekran boyundaki kapsayıcısıyla. Yaklaşılacak yer, içindeki görsel ya da karttır; yoksa bölümün kendisi.
  const W = document.documentElement.clientWidth, sections = [], used = new Set();
  for (const h of document.querySelectorAll('h2,h3')) {
    if (!shown(h) || h.closest('footer,nav,aside,[role=dialog]')) continue;
    let e = h; while (e.parentElement && e.parentElement !== document.body && e.parentElement.getBoundingClientRect().height <= innerHeight * 0.95 && !e.parentElement.matches('main')) { e = e.parentElement; if (e.matches('section,article,li')) break; }
    const R = box(e); if (used.has(e) || R[1] + R[3] > limit + 4 || R[3] < 60) continue; used.add(e);
    const area = R[2] * R[3], inner = [...e.querySelectorAll('img,picture,video,canvas,svg,figure,[class*=card],[class*=mock],[class*=screen],[class*=preview]')].filter((x) => shown(x) && !x.contains(h)).map((x) => [x, box(x)]).filter(([, b]) => b[2] * b[3] > area * 0.12 && b[2] > W * 0.2).sort((a, b) => b[1][2] * b[1][3] - a[1][2] * a[1][3])[0];
    const p = [...e.querySelectorAll('p')].find((x) => shown(x) && h.compareDocumentPosition(x) & 4);
    // Görseli olmayan bölümde boş kenarlar değil, içerik gösterilir.
    const own = [...e.querySelectorAll('h2,h3,p,a,button,img,li,table,[class*=card]')].filter(shown).map(box), pad = 24, x0 = Math.min(...own.map((b) => b[0])) - pad, y0 = Math.min(...own.map((b) => b[1])) - pad, x1 = Math.max(...own.map((b) => b[0] + b[2])) + pad, y1 = Math.max(...own.map((b) => b[1] + b[3])) + pad;
    const trim = [Math.max(R[0], x0), Math.max(R[1], y0), 0, 0]; trim[2] = Math.min(R[0] + R[2], x1) - trim[0]; trim[3] = Math.min(R[1] + R[3], y1) - trim[1];
    sections.push({ title: clean(h.innerText), body: clean(p?.innerText), box: inner?.[1] ?? trim, visual: !!inner });
  }
  const act = (e) => (/^(start|get|try|sign up|join|create|book|buy|order|shop|download|subscribe|request|reserve|install|see|watch|başla|dene|satın|kaydol|indir)\b/i.test(clean(e.innerText)) ? 1e6 : 0) - (e.closest('header') ? 5e5 : 0) + box(e)[2] * box(e)[3];
  const cta = buttons.filter((e) => { const c = hexOf(getComputedStyle(e).backgroundColor); return c && c !== base && clean(e.innerText) && !e.closest('nav,aside,footer,li,[role=navigation],[role=tablist],[role=menu],[role=tab]'); }).sort((a, b) => act(b) - act(a))[0]; // gezinme ögesi çağrı değildir
  return { title: clean(document.title), site: meta('og:site_name') ?? meta('application-name'), mark, description: meta('description') ?? meta('og:description'), headline: clean(document.querySelector('h1')?.innerText), lead: clean([...document.querySelectorAll('p')].find((p) => { const h = document.querySelector('h1'); return h && shown(p) && !consent(p) && h.compareDocumentPosition(p) & 4; })?.innerText), button: clean(cta?.innerText), colors: { background: base, accent, text: hexOf(getComputedStyle(document.body).color) ?? '#111111', brand }, icons, iconColors, image: meta('og:image'), sections };
};

const PARTS = /\s+[–—|·:-]\s+/;
/** Marka adı: og:site_name, logonun yazısı, sayfaların başlıklarında ortak olan parça, adres; hiçbiri yoksa ana sayfada başlığın ilk, alt sayfada son parçası. */
export function brandName({ site, mark, titles = [], host = '', root = true }) {
  if (site) return site;
  const lists = [...new Set(titles.filter(Boolean))].map((t) => t.split(PARTS).map((x) => x.trim()).filter(Boolean)), parts = lists[0] ?? [], low = (t) => t.toLowerCase();
  const said = mark && parts.find((p) => low(p) === low(mark));
  if (said) return said;
  const shared = lists.length > 1 && parts.find((p) => lists.every((l) => l.some((q) => low(q) === low(p))));
  if (shared) return shared;
  const named = parts.find((p) => slug(p) && slug(host.replace(/^www\./, '').split('.')[0]) === slug(p));
  return named ?? mark ?? (root ? parts[0] : parts.at(-1)) ?? null;
}
/** Sayfayı çeker. pageAfter: uzun sayfa, ögeler ve bölümler adımlardan sonraki hâlden alınır (capture komutu); değilse önceki hâlden (new --from). Döner: { url, device, name, dir, files, view, page, elements, steps, info } (görüntü adları films/assets/ içindeki yollardır). */
export async function capture(url, { project, out = null, device = 'desktop', dark = false, scroll = false, full = false, selectors = [], steps = [], hide = [], pageAfter = true, quality = 86, prefix = '', log = () => {} } = {}) {
  const U = checkUrl(url), V = VIEWPORTS[device];
  if (!V) throw new Error(`Unknown device "${device}" (known: ${Object.keys(VIEWPORTS).join(', ')})`);
  quality = Number(quality); if (!(quality >= 1 && quality <= 100)) throw new Error('--quality must be a number from 1 to 100');
  const [w, h, dpr] = V, assets = resolve(project, 'films/assets'), browser = await puppeteer.launch({ executablePath: findChrome(), headless: true, args: ['--hide-scrollbars', '--mute-audio'] });
  try {
    const page = await browser.newPage(), touch = device === 'phone' || device === 'tablet';
    await page.setViewport({ width: w, height: h, deviceScaleFactor: dpr, isMobile: touch, hasTouch: touch });
    await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: dark ? 'dark' : 'light' }]);
    const res = await page.goto(U.href, { waitUntil: 'load', timeout: 45000 }).catch((e) => { throw new Error(/ERR_CONNECTION_REFUSED/.test(e.message) ? `Nothing answers at ${U.href}. Is your dev server running?` : `Could not open ${U.href}: ${e.message.split('\n')[0]}`); });
    if (res && !res.ok() && res.status() !== 304) throw new Error(`${U.href} answered with ${res.status()} ${res.statusText()}`);
    await page.waitForNetworkIdle({ idleTime: 400, timeout: 6000 }).catch(() => {}); // canlı bağlantı açık tutan sayfa beklenmez
    const queue = [...steps];
    const wait = async (v) => { if (/^\d+$/.test(v)) await new Promise((r) => setTimeout(r, +v)); else await page.waitForSelector(v, { visible: true, timeout: 15000 }).catch(() => { throw new Error(`--wait: "${v}" did not appear within 15 seconds`); }); };
    while (queue[0]?.wait) await wait(queue.shift().wait);
    const conceal = async () => { // --hide: her çekimden önce; gidilen yeni sayfada da geçerlidir
      for (const s of hide) { const n = await page.evaluate((sel) => { try { return document.querySelectorAll(sel).length; } catch { return -1; } }, s); if (n < 0) throw new Error(`--hide "${s}" is not a CSS selector. Write it like "#cookies" or ".chat"`); if (n) matched.add(s); }
      if (hide.length) await page.evaluate((css) => { if (!document.getElementById('vithree-hide')) document.head.append(Object.assign(document.createElement('style'), { id: 'vithree-hide', textContent: css })); }, hide.map((s) => `${s} { display: none !important; }`).join('\n'));
    }, matched = new Set();
    await conceal();
    const info0 = await page.evaluate(describe, h), titles = [info0.title], isRoot = U.pathname.replace(/index\.html?$/, '') === '/';
    if (!isRoot && !info0.site) { const t = await page.evaluate(async () => { try { const r = await fetch('/'); return r.ok ? new DOMParser().parseFromString(await r.text(), 'text/html').title : null; } catch { return null; } }); if (t) titles.push(t); }
    const nameOf = () => brandName({ site: info0.site, mark: info0.mark, titles, host: /^[\d.]+$|^localhost$/.test(U.hostname) ? '' : U.hostname, root: isRoot });
    // Ad: --out, yoksa sitenin adı, yoksa sunucunun adı.
    const dir = out ? resolve(project, out) : resolve(assets, slug(nameOf() ?? '') || slug(U.host) || 'site'), name = relative(assets, dir).split('\\').join('/');
    if (!name || name.startsWith('..')) throw new Error(`--out must be a folder inside films/assets/ (the video reads its pictures there), got "${out}"`);
    mkdirSync(dir, { recursive: true });
    const files = [], save = (file, data) => { const f = resolve(dir, `${prefix}${file}`); writeFileSync(f, data); if (!files.some((x) => x.path === f)) files.push({ path: f }); files.find((x) => x.path === f).bytes = data.length; return `${name}/${basename(f)}`; };
    const shot = async (file, clip) => { await conceal(); await page.evaluate(settle); return save(`${file}.webp`, await page.screenshot({ type: 'webp', quality, ...(clip ? { clip, captureBeyondViewport: true } : {}) })); };
    const locate = async (sel, flag) => { const el = (await page.evaluateHandle(find, sel)).asElement(); if (!el) throw new Error(`${flag} "${sel}": nothing on the page matches`); return el; };
    const elements = [], warned = new Set();
    /** Sayfayı örten katman varsa söylenir; hiçbirine kendiliğinden basılmaz. */
    const warn = async () => { for (const o of await page.evaluate(overlays)) { if (warned.has(o.sel)) continue; warned.add(o.sel); log(`▲ ${o.consent ? 'a cookie or consent banner' : `"${o.sel}"`} covers ${Math.round(o.cover * 100)}% of the picture. ${o.consent ? 'Press the button you choose with --click "text=…", or leave the banner out with' : 'Leave it out with'} --hide "${o.sel}"`); } };
    let view = null, tall = null, info = null, of = null;
    const frac = ([x, y, bw, bh]) => { const c = (v) => Math.round(Math.min(1, Math.max(0, v)) * 1000) / 1000, x0 = c(x / of.width), y0 = c(y / of.height); return [x0, y0, Math.min(c(bw / of.width), +(1 - x0).toFixed(3)), Math.min(c(bh / of.height), +(1 - y0).toFixed(3))]; };
    /** Uzun sayfa, bölümler ve tek tek istenen ögeler. */
    const still = async () => {
      const total = await page.evaluate(() => document.documentElement.scrollHeight), cap = Math.floor(MAX_PX / dpr), limit = full ? total : Math.min(total, cap);
      if (scroll || full || selectors.length) await page.evaluate(walk, limit);
      if (scroll || full) await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));
      await page.evaluate(settle);
      info = await page.evaluate(describe, limit);
      if ((scroll || full) && limit > h * 1.02) {
        const n = await page.evaluate(unpin, true); if (n) log(`  ${n} element${n === 1 ? '' : 's'} pinned to the screen ${n === 1 ? 'is' : 'are'} left out of the tall picture`);
        tall = { image: await shot('page', { x: 0, y: 0, width: w, height: limit }), width: w, height: limit, cut: limit < total }; await page.evaluate(unpin, false);
        log(`  the page is ${total} px high${limit < total ? `; the first ${limit} px were taken (--full takes all of it)` : ''}`);
      }
      of = tall ?? view;
      for (const [i, sel] of selectors.entries()) {
        const el = await locate(sel, '--selector'), b = await el.evaluate((e) => { const r = e.getBoundingClientRect(); return [r.left + scrollX, r.top + scrollY, r.width, r.height]; });
        if (b[2] < 2 || b[3] < 2) throw new Error(`--selector "${sel}" has no size on the page`);
        elements.push({ selector: sel, image: await shot(`element-${i + 1}`, { x: b[0], y: b[1], width: b[2], height: b[3] }), region: b[1] + b[3] <= of.height + 1 ? frac(b) : null });
      }
    };
    // Baştaki çerez düğmeleri ilk görüntüden önce basılır: bant hiçbir resme girmez.
    const press = async (el) => { await el.click(); await new Promise((r) => setTimeout(r, 350)); await page.waitForNetworkIdle({ idleTime: 250, timeout: 4000 }).catch(() => {}); };
    while (queue[0]?.click || queue[0]?.wait) { if (queue[0].wait) { if (!queue.some((q, i) => i && q.click)) break; await wait(queue.shift().wait); continue; } const el = await locate(queue[0].click, '--click'); if (!await el.evaluate(consentButton)) break; await press(el); queue.shift(); }
    await warn();
    view = { image: await shot('view'), width: w, height: h };
    const later = pageAfter && queue.length > 0;
    if (!later) await still();
    // Adımlar: her tıklama ve yazma bir görüntüdür; tıklanan yer, imlecin videoda gideceği yer olarak kaydedilir.
    const done = [];
    let last = view.image;
    for (const st of queue) {
      if (st.wait) { await wait(st.wait); if (done.length) await shot(`step-${done.length}`); continue; }
      const eq = st.type?.indexOf('='), sel = st.click ?? (st.type.startsWith('text=') ? st.type : st.type.slice(0, eq < 0 ? undefined : eq));
      if (st.type && (eq < 1 || st.type.startsWith('text='))) throw new Error(`--type needs a selector and a text, like "#email=ada@example.com", got "${st.type}"`);
      const heads = () => page.evaluate(() => [...document.querySelectorAll('h1,h2,h3,[role=heading]')].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 1 && r.bottom > 0 && r.top < innerHeight; }).map((e) => e.innerText.replace(/\s+/g, ' ').trim()));
      const el = await locate(sel, st.click ? '--click' : '--type');
      if (st.click && await el.evaluate(consentButton)) { await press(el); if (done.length) last = await shot(`step-${done.length}`); else last = view.image = await shot('view'); continue; } // izin düğmesi bir sahne değildir
      const was = await heads(), y0 = await page.evaluate(() => scrollY);
      await el.evaluate((e) => { const r = e.getBoundingClientRect(); if (r.top < 0 || r.bottom > innerHeight) e.scrollIntoView({ block: 'center', behavior: 'instant' }); e.closest('a')?.removeAttribute('target'); });
      if (await page.evaluate(() => scrollY) !== y0) { last = await shot(done.length ? `step-${done.length}-scrolled` : 'view-scrolled'); } // imlecin göründüğü ekran: öge kadraja girdikten sonraki hâl
      const b = await el.evaluate((e) => { const r = e.getBoundingClientRect(); return [r.left, r.top, r.width, r.height, (e.innerText || e.getAttribute('aria-label') || '').replace(/\s+/g, ' ').trim()]; });
      if (st.click) await el.click(); else { await el.click({ clickCount: 3 }); await el.type(st.type.slice(eq + 1)); }
      await new Promise((r) => setTimeout(r, 350)); await page.waitForNetworkIdle({ idleTime: 250, timeout: 4000 }).catch(() => {});
      const r3 = (v) => Math.round(v * 1000) / 1000, image = await shot(`step-${done.length + 1}`);
      done.push({ before: last, image, at: [r3((b[0] + b[2] / 2) / w), r3((b[1] + b[3] / 2) / h)], label: b[4] || null, title: (await heads()).find((t) => t && !was.includes(t)) ?? null, click: !!st.click });
      last = image; titles.push(await page.title());
    }
    if (later) await still();
    for (const s of hide) if (!matched.has(s)) log(`▲ --hide "${s}": nothing on the page matches`);
    for (const s of info.sections) { s.region = frac(s.box); delete s.box; }
    info.sections = info.sections.filter((s) => s.region[3] > 0.01 && s.region[1] < 0.995);
    return { url: U.href, origin: U.origin, host: U.host, brandName: nameOf(), first: info0, local: /^(localhost|127\.|\[::1\]|0\.0\.0\.0|192\.168\.|10\.)/.test(U.hostname), device, name, dir, files, save, view, page: tall, elements, steps: done, info };
  } finally { await browser.close(); }
}

/** Simge ve og:image: yalnızca sayfanın kendi kökündeyse alınır. */
async function grab(cap, url, file, log) {
  let u; try { u = new URL(url, cap.url); } catch { return null; }
  if (u.origin !== cap.origin) { log(`  ${file}: ${u.href} is on another host and was not fetched`); return null; }
  const res = await fetch(u).catch(() => null), type = res?.headers.get('content-type')?.split(';')[0], ext = { 'image/svg+xml': 'svg', 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' }[type];
  if (!res?.ok || !ext) return null;
  return cap.save(`${file}.${ext}`, Buffer.from(await res.arrayBuffer()));
}
/** Sayfanın bilgisinden marka: ad, simge, adres ve renkler. */
export async function brandOf(cap, log = () => {}) {
  let logo = null; for (const i of cap.info.icons) if ((logo = await grab(cap, i, 'icon', log))) break;
  const first = cap.first ?? cap.info, colors = brandColors(first.colors), seen = first.iconColors ?? [];
  // Zeminin renginde kaybolan bir simge videoda leke gibi durur: levhası kaybolsa da içindeki işaret (en az %8'i) zeminden ayrılmalı.
  if (logo && seen.length && seen.reduce((n, [c, k]) => n + (Math.min(...colors.bg.map((b) => contrast(c, b))) > 1.5 ? k : 0), 0) < 0.08) { log(`  ${logo} has the colour of the background and was left out of the brand (add a light version as "logo")`); logo = null; }
  const image = cap.info.image ? await grab(cap, cap.info.image, 'share', log) : null;
  return { brand: { name: nameFor(cap), ...(logo ? { logo } : {}), handle: addressOf(cap), colors }, image };
}
const nameFor = (cap) => cap.brandName ?? cap.info.site ?? ((cap.info.title ?? '').split(PARTS)[0] || cap.name);
const addressOf = (cap) => (cap.local ? `${slug(nameFor(cap)).replace(/-/g, '') || 'yoursite'}.example` : cap.host.replace(/^www\./, ''));

/** Metni n harfe sığdırır, üç nokta koymaz ve cümleyi bölmez: bütünü ya da ilk cümlesi; ikisi de sığmazsa null. */
const fit = (s, n) => {
  s = (s ?? '').replace(/\s+/g, ' ').trim(); if (s.length <= n) return s;
  const first = s.match(/^.*?[.!?](?=\s)/)?.[0]; if (first && first.length <= n) return first;
  return null;
};
const cut = (s, n) => fit(s, n) ?? `${s.replace(/\s+/g, ' ').trim().slice(0, n).replace(/\s+\S*$/, '')}`; // yalnız yapıştırılacak örnekte: başlığı kullanıcı yazar
const DEVICE_OF = { 'website-launch': ['desktop'], 'saas-demo': ['laptop'], 'app-launch': ['phone', 'tablet'], changelog: ['desktop'] };
const FORMATS = ['wide', 'square', 'portrait', 'reel', 'story'];
export const FROM_TEMPLATES = Object.keys(DEVICE_OF);

/** Çekimden reklam: şablonun alanları sayfanın başlığı, açıklaması, renkleri ve bölümleriyle dolar. Metin bir başlangıçtır, uydurulmaz. */
export function fillTemplate(template, caps, brand) {
  const cap = caps[0], I = cap.info, main = cap.page ?? cap.view, bar = cap.device === 'phone' ? { bar: true } : {}, S = I.sections;
  // Aynı cümle reklamda iki kez geçmez: her alan, daha önce kullanılmamış ilk adayı alır. Biri ötekini içeriyorsa da tekrar sayılır.
  const used = [], key = (t) => String(t).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim(), said = (t) => { const k = key(t); return !k || used.some((u) => u === k || (Math.min(u.length, k.length) > 11 && (u.includes(k) || k.includes(u)))); };
  const take = (list, n) => { for (const t of list) { const c = t && fit(t, n); if (c && !said(c)) { used.push(key(c)); return c; } } return null; };
  const sentences = (t) => (t ?? '').replace(/\s+/g, ' ').trim().split(/(?<=[.!?])\s+/);
  const plain = (t) => !/^(dashboard|home|homepage|overview|welcome|login|log in|sign in|index|app|settings|untitled)$/i.test((t ?? '').trim()); // uygulama sayfasının adı bir başlık değildir
  const headline = take([I.headline, ...(I.title ?? '').split(PARTS).filter((p) => p !== brand.name), brand.name].filter(plain), 48) ?? brand.name, desc = sentences(I.description);
  const tag = take([...desc, ...sentences(I.lead), ...(I.title ?? '').split(PARTS).filter((p) => p !== brand.name && p.includes(' '))], 84), tagline = tag ? { tagline: tag } : {};
  // Görseli olan bölümler önce gelir, sayfadaki sıra korunur.
  const closing = S.length > 1 && !S.at(-1).visual ? S.at(-1) : null; // sayfanın kapanışı çağrıya kalır
  const pick = (n) => { const good = S.filter((s) => s.visual), use = new Set([...good, ...S.filter((s) => !s.visual && s !== closing)].slice(0, n)); return S.filter((s) => use.has(s)); };
  const scenes = (n) => pick(n).flatMap((s) => { const title = take([s.title, ...sentences(s.body)], 42), body = title && s.body ? take(sentences(s.body), 60) : null; return title ? [{ title, ...(body ? { body } : {}), zoom: s.region }] : []; });
  // Çağrı: sayfanın kapanış başlığı, yoksa açıklamanın kalan kısa bir cümlesi, yoksa markanın adı; düğme sayfanın ana düğmesidir. Özelliklerden sonra kurulur.
  const cta = () => { const end = S.at(-1), button = fit(I.button, 22) || 'Try it now'; used.push(key(button)); return { title: (take([end && !end.visual ? end.title : null], 46) ?? take(desc, 32)) ?? `Try ${brand.name} today`, button, handle: brand.handle }; };
  const head = { $schema: '../docs/promo.schema.json', template, formats: ['wide', 'reel', 'square'], brand, shapes: false };
  if (template === 'website-launch') return { ...head, kicker: 'Introducing', headline, ...tagline, product: { kind: 'browser', url: brand.handle, screens: [{ image: main.image }] }, features: scenes(3), cta: cta() };
  if (template === 'changelog') return { ...head, version: 'v2.0', headline: "What's new", product: { kind: 'browser', url: brand.handle, screens: [{ image: main.image }] }, items: scenes(5).map((s, i) => ({ tag: i ? 'Improved' : 'New', ...s })), cta: cta() };
  if (template === 'saas-demo') {
    const images = [main.image], at = (img) => { if (!images.includes(img)) images.push(img); return images.indexOf(img); };
    const steps = cap.steps.length ? cap.steps.slice(0, 5).map((s, i) => ({ title: take([s.title, s.label], 42) ?? `Step ${i + 1}`, screens: [at(s.before), at(s.image)], cursor: { at: s.at, click: s.click } })) : scenes(5);
    return { ...head, kicker: 'Introducing', headline, ...tagline, product: { kind: 'laptop', screens: images.map((image) => ({ image })) }, steps, cta: cta() };
  }
  const second = caps[1], phones = [main.image, ...cap.steps.map((s) => s.image)], points = scenes(3).map((s) => ({ ...s, screen: 0 }));
  return { ...head, formats: ['reel', 'wide', 'square'], kicker: 'Introducing', headline, ...tagline, product: { kind: 'phone', screens: phones.map((image) => ({ image, ...bar })), ...(second ? { beside: { kind: 'tablet', screens: [second.page ?? second.view, ...second.steps].map((p) => ({ image: p.image })) } } : {}) }, features: points.length ? points : phones.map((_, i) => ({ title: (i ? take([cap.steps[i - 1].title, cap.steps[i - 1].label], 42) : null) ?? (i ? `Step ${i}` : `Meet ${brand.name}`), screen: i })), cta: { ...cta(), badges: ['phone', 'tablet'] } };
}

const kb = (n) => (n > 1e6 ? `${(n / 1e6).toFixed(1)} MB` : `${Math.round(n / 1e3)} KB`);
const listFiles = (caps, project) => { for (const c of caps) for (const f of c.files) console.log(`✔ ${relative(project, f.path)}  (${kb(f.bytes)})`); };

/** `vithree new <ad> --template <t> --from <adres>` → films/<ad>.json. */
export async function newFrom(id, template, argv, { project, repo }) {
  // new komutunun kendi seçenekleri ayrılır, kalanı capture'ındır.
  const own = { template: null, from: null, format: null }, rest = [];
  let named = false;
  for (let i = 0; i < argv.length; i++) {
    const [k, v] = argv[i].startsWith('--') ? [argv[i].slice(2).split('=')[0], argv[i].includes('=') ? argv[i].slice(argv[i].indexOf('=') + 1) : null] : [null];
    if (k !== null && k in own) own[k] = v ?? argv[++i]; else if (!k && !named && argv[i] === id) named = true; else rest.push(argv[i]);
  }
  const { from: url, format } = own;
  if (format && !FORMATS.includes(format)) throw new Error(`Unknown format "${format}" (known: ${FORMATS.join(', ')})`);
  if (!DEVICE_OF[template]) throw new Error(`--from works with ${FROM_TEMPLATES.join(', ')}; got "${template ?? 'no --template'}"`);
  const o = parseCapture(rest), caps = [];
  for (const [i, device] of (o.device ? [o.device] : DEVICE_OF[template]).entries()) caps.push(await capture(url, { ...o, project, out: `films/assets/${id}`, device, scroll: true, pageAfter: false, prefix: i ? `${device}-` : '', log: console.log }));
  const { brand } = await brandOf(caps[0], console.log), spec = fillTemplate(template, caps, brand);
  if (format) { delete spec.formats; spec.format = format; }
  if (!repo) spec.$schema = '../node_modules/vithree/docs/promo.schema.json';
  const file = resolve(project, 'films', `${id}.json`);
  mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, `${JSON.stringify(spec, null, 2)}\n`);
  listFiles(caps, project);
  return { spec, file, caps };
}

/** `vithree capture <adres> …` */
export async function captureCommand(argv, { project }) {
  if (!argv.length || argv.includes('--help')) { console.log(USAGE); return; }
  const o = parseCapture(argv);
  if (!o.url) throw new Error(`Which page? \n${USAGE}`);
  const cap = await capture(o.url, { ...o, project, log: console.log }), json = (v) => JSON.stringify(v, null, 2).replace(/\[\s+([\d.,\s-]+?)\s+\]/g, (_, a) => `[${a.replace(/\s+/g, ' ')}]`), bar = cap.device === 'phone' ? { bar: true } : {};
  let kit = null;
  if (o.palette) {
    const { brand } = await brandOf(cap, console.log), file = resolve(project, 'films/brands', `${cap.name.replace(/\//g, '-')}.json`);
    if (existsSync(file) && !o.force) console.log(`  ${relative(project, file)} already exists and was left alone (--force overwrites it)`);
    else { mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, `${JSON.stringify(brand, null, 2)}\n`); console.log(`✔ ${relative(project, file)}`); }
    kit = basename(file, '.json');
  }
  listFiles([cap], project);
  const images = [(cap.page ?? cap.view).image, ...new Set(cap.steps.flatMap((s) => [s.before, s.image]).filter((i) => i !== cap.view.image || cap.page))], product = { kind: cap.device === 'desktop' ? 'browser' : cap.device, ...(cap.device === 'desktop' ? { url: addressOf(cap) } : {}), screens: images.map((image) => ({ image, ...bar })) };
  console.log(`\nPaste into your ad (docs/promo.md → Devices and screens):\n\n${kit ? `"brand": "${kit}",\n` : ''}"product": ${json(product)}`);
  const scenes = [...cap.steps.map((s) => ({ type: 'demo', title: s.title || s.label || '…', screens: [images.indexOf(s.before), images.indexOf(s.image)], cursor: { at: s.at, click: s.click } })), ...cap.elements.filter((e) => e.region).map((e) => ({ type: 'demo', title: '…', zoom: e.region })), ...(cap.elements.length || cap.steps.length ? [] : cap.info.sections.slice(0, 4).map((s) => ({ type: 'demo', title: cut(s.title, 42), zoom: s.region })))];
  if (scenes.length) console.log(`\n"scenes": ${json(scenes)}`);
}
