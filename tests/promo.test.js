// Promo (reklam) derleyicisi sınaması.
import { promo, TEMPLATES, FORMATS, PRODUCT_PARTS, PRODUCT_SPRAY } from 'vithree/kit';

export function run() {
  const base = { id: 'p', template: 'product-launch', brand: { name: 'X' }, product: { kind: 'can' }, headline: 'HELLO', features: [{ title: 'A' }, { title: 'B' }], cta: { title: 'Go', button: 'Buy' }, music: { bpm: 120 } };
  const wide = promo(base), reel = promo({ ...base, format: 'reel' });
  const b = wide.promo.blocks;
  let err = null;
  try { promo({ ...base, template: 'nope' }); } catch (e) { err = e.message.slice(0, 30); }
  // Kapalı sözlükler: bilinmeyen değer, bilinenlerin listesiyle birlikte hata verir.
  const fail = (o) => { try { promo({ ...base, ...o }); return ''; } catch (e) { return e.message; } };
  const vocab = [fail({ music: 'jazz' }), fail({ music: { style: 'jazz', bpm: 100 } }), fail({ music: { file: 'no-such-track.mp3' } }), fail({ shapeStyle: { family: 'cubes' } }), fail({ shapeStyle: { finish: 'chrome' } }), fail({ format: 'tall' })];
  const fine = [fail({ music: 'gentle' }), fail({ music: false }), fail({ music: { style: 'tense', bpm: 100 } }), fail({ shapeStyle: { family: 'soft', finish: 'matte' } }), fail({ design: 'neon' }), fail({ brand: { name: 'X', typeface: 'not-a-face' } })];
  // Yeni şablonlar: kutu açılışı, karşılaştırma, fiyat düşüşü. Her biri her formatta derlenir; zamanlamaları vuruşa oturur.
  const ad = { id: 'n', brand: { name: 'X' }, music: { bpm: 120 }, cta: { title: 'Go', button: 'Buy' } }, rows = [{ label: 'A' }, { label: 'B', us: '5 min', them: '5 days' }, { label: 'C', them: true }];
  const mk = (o) => promo({ ...ad, ...o }), errOf = (o, n = 60) => { try { mk(o); return ''; } catch (e) { return e.message.slice(0, n); } }, onBeat = (v) => Math.abs(v / 0.5 - Math.round(v / 0.5)) < 1e-9;
  const ub = mk({ template: 'unboxing', product: { kind: 'watch' }, headline: 'ONE', features: [{ title: 'A', callout: 'Here', at: [0.5, 0.3] }, { title: 'B' }] });
  const vs = mk({ template: 'comparison', headline: 'Us vs them', them: 'Others Inc', rows, claim: 'We win' }), pd = mk({ template: 'price-drop', product: { kind: 'speaker' }, was: '$1,299.00', now: '$999', timer: '11:59:59' });
  const U = ub.promo.blocks[0], V = vs.promo.blocks[0], P = pd.promo.blocks[0];
  // Süsler: yalnız adıyla da yazılır, tohum birini seçer, bilinmeyen ad bilinenleri sayar.
  const styles = [fail({ shapeStyle: 'glass' }), fail({ shapeStyle: 'mixed' }), fail({ shapeStyle: 'glas' }).includes('gradient')];
  const unknownPattern = fail({ brand: { name: 'X', pattern: 'nope' } });
  const news = {
    types: [ub, vs, pd].map((c) => c.promo.blocks.map((x) => x.type).join()),
    formats: Object.keys(FORMATS).every((format) => [mk({ template: 'unboxing', product: {}, format }), mk({ template: 'comparison', rows, format }), mk({ template: 'price-drop', was: 9, now: 5, format })].every((c) => c.durationInFrames > 0)),
    unbox: [onBeat(U.open), U.t1 - U.t0 >= U.open + 2.4, ub.promo.blocks[1].at, ub.promo.blocks[1].kicker],
    versus: [V.rows.map((r) => [r.us, r.them]), V.usName, V.themName, onBeat(V.lead) && onBeat(V.per), V.win === V.lead + 3 * V.per, V.t1 - V.t0 > V.win],
    price: [P.badge, onBeat(P.strike) && onBeat(P.roll) && onBeat(P.land), P.strike < P.roll && P.roll < P.land && P.land < P.t1 - P.t0, mk({ template: 'price-drop', was: '79,90 €', now: '59,90 €' }).promo.blocks[0].badge, mk({ template: 'price-drop', was: 5, now: 9 }).promo.blocks[0].badge, mk({ template: 'price-drop', was: 9, now: 5, badge: 'SAVE 4' }).promo.blocks[0].badge],
    errors: [errOf({ template: 'unboxing', headline: 'X' }), errOf({ template: 'unboxing', product: {}, box: 'red' }, 40), errOf({ template: 'comparison', rows: [{ label: 'A' }] }, 40), errOf({ template: 'comparison', rows: [{ label: 'A' }, { us: true }] }, 46), errOf({ template: 'comparison', rows: [{ label: 'A' }, { label: 'B', them: 3 }] }, 46),
      errOf({ template: 'price-drop', was: '$9' }, 44), errOf({ template: 'price-drop', was: '$9', now: '$5', timer: 'soon' }, 40), errOf({ scenes: [{ type: 'feature', title: 'A', callout: 'x' }] }, 50), errOf({ scenes: [{ type: 'feature', title: 'A', callout: 'x', at: [2, 0] }], product: {} }, 40), errOf({ scenes: [{ type: 'unbox' }, { type: 'boom' }], product: {} }, 38)],
    // Geç kalan hatalar artık derlemede: bilinmeyen desen, eksik logo ve karşılaştırma görseli.
    late: [unknownPattern.slice(0, 52), unknownPattern.includes('known:') && unknownPattern.includes('memphis'), fail({ brand: { name: 'X', pattern: 'hero:nope' } }).slice(0, 44), fail({ brand: { name: 'X', pattern: 'weave:x' } }).slice(0, 38), fail({ brand: { name: 'X', pattern: 'icon:star,not-an-icon' } }).slice(0, 36), fail({ brand: { name: 'X', pattern: true } }).slice(0, 38),
      fail({ brand: { name: 'X', logo: 'no-logo.svg' } }), fail({ brand: 7 }).slice(0, 30), errOf({ template: 'before-after', before: { title: 'a', image: 'nope-a.png' }, after: { title: 'b', image: 'nope-b.png' } }, 50)],
    // Model adresi, olmayan ekran numarası ve geçersiz renkler de derlemede yakalanır (sahne numarasıyla).
    late2: [errOf({ template: 'unboxing', product: { kind: 'model' } }, 52), fail({ template: 'app-promo', product: { kind: 'phone', screens: [{ title: 'A' }, { title: 'B' }] }, features: [{ title: 'A', screen: 5 }] }), fail({ scenes: [{ type: 'hero', title: 'A', screen: 1.5 }], product: { kind: 'phone' } }).slice(0, 62),
      fail({ brand: { name: 'X', colors: { accent: 'yelow' } } }), fail({ brand: { name: 'X', colors: { bg: ['#fff', 'nope'] } } }).slice(0, 40), fail({ brand: { name: 'X', colors: { bg: ['#fff'] } } }).slice(0, 40), fail({ product: { kind: 'can', color: '#12345' } }).slice(0, 44), errOf({ template: 'unboxing', product: {}, box: { lid: 'gold' } }, 44),
      fail({ product: { kind: 'phone', screens: [{ title: 'A', bg: 'nocolour' }] } }).slice(0, 44)],
    // Şablonun kendi verdiği ekran numarası hata değildir (ekran sayısına sığdırılır); CSS renk adları üründe geçerlidir.
    late2Fine: [fail({ template: 'app-promo', product: { kind: 'phone', screens: [{ title: 'A' }, { title: 'B' }] }, features: [{ title: 'A' }, { title: 'B' }, { title: 'C' }] }), promo({ ...base, template: 'app-promo', product: { kind: 'phone', screens: [{ title: 'A' }, { title: 'B' }] }, features: [{ title: 'A' }, { title: 'B' }, { title: 'C' }] }).promo.blocks.map((x) => x.screen).join(),
      fail({ template: 'feature-tour', product: undefined, steps: [{ title: 'A' }, { title: 'B' }] }), fail({ product: { kind: 'can', color: 'tomato', accent: 'rgb(255, 210, 63)' } }), fail({ product: { kind: 'model', url: '/models/shoe.glb' } }), fail({ brand: { name: 'X', colors: { bg: '#123', accent: '#FFD23F', shapes: ['#fff'] } } })],
    patternsFine: [fail({ brand: { name: 'X', pattern: 'memphis' } }), fail({ brand: { name: 'X', pattern: 'hero:topography' } }), fail({ brand: { name: 'X', pattern: 4821 } }), fail({ brand: { name: 'X', pattern: { use: 'icon:star,heart', amount: 0.2 } } }), fail({ brand: { name: 'X', pattern: false } }), fail({ brand: 'sprout' })],
  };
  // Işık sahnesi: premium şablonu, "stage" alanı, makro/sıçrama/açılış sahneleri ve gerçek malzemeli ürünler.
  const prem = { template: 'premium', product: { kind: 'perfume', liquid: '#f4b352', cap: 'gold' }, headline: 'V', details: [{ part: 'cap', title: 'A' }, { part: 'label', from: 'glass', title: 'B' }], features: [{ title: 'F', callout: 'x', at: 'cap' }], splash: { title: 'S' } };
  const pm = mk(prem), S = pm.promo.blocks.find((x) => x.type === 'splash');
  const stage = {
    types: pm.promo.blocks.map((x) => x.type).join(),
    timing: [pm.promo.blocks.every((x) => onBeat(x.t1 - x.t0)), onBeat(S.hit), S.t1 - S.t0 >= S.hit + 1.7, pm.promo.blocks[2].part, pm.promo.blocks[3].from],
    formats: Object.keys(FORMATS).every((format) => mk({ ...prem, format }).durationInFrames === pm.durationInFrames),
    fine: [errOf({ ...prem, stage: 'strips' }), errOf({ ...prem, stage: { rig: 'bright', floor: 'seamless', backdrop: '#ffffff', glow: false, dof: 0.5, grade: { contrast: 1.1 }, dust: true, quality: 'draft' } }), errOf({ scenes: [{ type: 'hero', title: 'A' }, { type: 'stat', value: '2×' }, { type: 'cta', title: 'B' }], stage: true, product: { kind: 'watch' } }),
      errOf({ scenes: [{ type: 'detail', part: 'ice' }], product: { kind: 'tumbler', ice: 2, bubbles: true, condensation: true, fill: 0.5 } }), errOf({ template: 'product-launch', product: { kind: 'jar', cap: '#aabbcc' }, headline: 'A' })],
    errors: [errOf({ ...prem, stage: 'softbx' }, 40), errOf({ ...prem, stage: { floor: 'ice' } }, 40), errOf({ ...prem, stage: { lights: 3 } }, 44), errOf({ ...prem, features: undefined, product: undefined }, 44), errOf({ ...prem, details: [{ part: 'lid' }] }, 96), errOf({ ...prem, details: [{ title: 'A' }] }, 30),
      errOf({ scenes: [{ type: 'hero', title: 'A' }, { type: 'versus', rows }], stage: true, product: {} }, 58), errOf({ scenes: [{ type: 'hero', title: 'A' }, { type: 'splash' }], stage: false, product: {} }, 50), errOf({ scenes: [{ type: 'feature', title: 'A', callout: 'x', at: 'cap' }], product: { kind: 'perfume' } }, 40),
      errOf({ ...prem, spray: true }, 71), errOf({ scenes: [{ type: 'spray' }], product: { kind: 'jar' } }, 66), errOf({ ...prem, product: { kind: 'lipstick', twist: 2 } }, 33), errOf({ ...prem, product: { kind: 'lipstick', shade: 'rouge!' } }, 33), errOf({ ...prem, product: { kind: 'earbuds', open: -1 } }, 32), errOf({ ...prem, product: { kind: 'coffee', steam: 'yes' } }, 33),
      errOf({ ...prem, product: { kind: 'perfume', cap: 'wood!' } }, 30), errOf({ ...prem, product: { kind: 'tumbler', ice: 9 } }, 30), errOf({ ...prem, product: { kind: 'perfume', fill: 2 } }, 30)],
  };
  // Püskürtme sahnesi ve yeni ürün türleri: her türün kendi yerleri makroda ve her formatta kabul edilir.
  const sp = mk({ template: 'premium', product: { kind: 'flacon' }, headline: 'V', spray: { title: 'S' } }), Z = sp.promo.blocks.find((x) => x.type === 'spray');
  const kinds = {
    spray: [sp.promo.blocks.map((x) => x.type).join(), onBeat(Z.hit), Z.t1 - Z.t0 >= Z.hit + 1.6, PRODUCT_SPRAY.join()],
    parts: ['flacon', 'lipstick', 'serum', 'wine', 'coffee', 'earbuds'].flatMap((kind) => ['wide', 'square', 'portrait', 'reel'].map((format) => errOf({ format, scenes: PRODUCT_PARTS[kind].map((part) => ({ type: 'detail', part })), product: { kind } }))).filter(Boolean),
    options: [{ kind: 'lipstick', shade: '#b3122d', twist: 0.8, cap: 'gold' }, { kind: 'serum', fill: 0.5, condensation: true }, { kind: 'wine', glass: false }, { kind: 'coffee', steam: false }, { kind: 'earbuds', open: 1, accent: '#7dffb0' }].map((product) => errOf({ stage: true, scenes: [{ type: 'hero', title: 'A' }], product })).filter(Boolean),
  };
  // Aygıtlı reklamlar: site, uygulama ve sürüm tanıtımı. Ekran görüntüleri depodaki uydurma markalardan.
  const shot = (image) => ({ image }), app = { kind: 'laptop', screens: [0, 1, 2, 3].map((i) => shot(i ? `quillmoor/app-step-${i}.webp` : 'quillmoor/app-view.webp')) }, page = { kind: 'browser', screens: [shot('quillmoor/page.webp')] };
  const demo = (o, product = app, n = 120) => errOf({ product, scenes: [{ type: 'demo', title: 'A', ...o }] }, n);
  const launch = { 'website-launch': { product: page, headline: 'H', tour: { title: 'T' }, features: [{ title: 'A', zoom: [0.5, 0.2, 0.3, 0.2] }] }, 'saas-demo': { product: app, headline: 'H', steps: [{ title: 'A', screens: [0, 1], cursor: [0.9, 0.1] }, { title: 'B', screen: 1 }] }, 'app-launch': { product: { kind: 'phone', screens: [shot('mosswick/phone-view.webp')], beside: { kind: 'tablet', screens: [shot('mosswick/tablet-view.webp')] } }, headline: 'H', features: [{ title: 'A' }] }, changelog: { product: { ...app, kind: 'desktop' }, version: 'v2', items: [{ tag: 'New', title: 'A' }, { title: 'B' }] } };
  const two = mk({ product: app, scenes: [{ type: 'demo', title: 'A', screens: [0, 1, 2], cursor: [[0.9, 0.1], { at: [0.4, 0.7], click: true }], for: 6 }] }).promo.blocks[0];
  const devices = {
    types: Object.entries(launch).map(([template, o]) => mk({ template, ...o }).promo.blocks.map((x) => x.type).join()),
    formats: Object.entries(launch).flatMap(([template, o]) => Object.keys(FORMATS).map((format) => errOf({ template, ...o, format }))).filter(Boolean),
    clicks: [two.moves.filter((m) => m.click).length, two.moves.filter((m) => m.click).every((m) => onBeat(m.t * 2)), two.shows.length, two.shows.every((x, i, L) => !i || x.t > L[i - 1].t)],
    errors: [demo({ zoom: [0.5, 0.5, 0.8, 0.2] }, app, 41), demo({ highlight: true }, app, 47), demo({ transition: 'spin' }, app, 43), demo({ cursor: [2, 0] }, app, 41), demo({ scroll: 3 }, app, 40), demo({ screen: 9 }, app, 34), demo({}, { kind: 'can' }, 66),
      errOf({ scenes: [{ type: 'release', title: 'A' }] }, 41), errOf({ scenes: [{ type: 'cta', title: 'A', badges: ['store'] }] }, 41), errOf({ product: app, stage: true, scenes: [{ type: 'splash' }] }, 60)],
  };
  // Yalın fiyat, dökme, giriş biçimleri, canlanan logo; eksik alanlı sahnede uygun tür önerisi.
  const has = (m, t) => (m.includes(t) ? t : m), P0 = mk({ scenes: [{ type: 'price', price: '$4.50', label: 'x' }] }).promo.blocks[0], L = (animate) => ({ brand: { name: 'X', logo: { file: 'fizz-logo.svg', animate } }, scenes: [{ type: 'logo', title: 'X' }] });
  const ads3 = [[P0.type, P0.now, P0.was], mk({ template: 'premium', headline: 'A', product: { kind: 'tumbler', garnish: ['orange', { kind: 'lime', cut: 'slice' }], print: 'gold' }, pour: true }).promo.blocks.map((x) => x.type).join(), errOf(L('draw')), errOf({ enter: 'type', scenes: [{ type: 'text', big: true, lines: ['A'], enter: 'glitch' }] }),
    has(errOf({ enter: 'zoom', scenes: [{ type: 'hero', title: 'A' }] }, 400), 'unknown enter "zoom"'), has(errOf({ scenes: [{ type: 'price', value: '4', label: 'x' }] }, 400), 'fit "type": "stat"'), has(errOf(L('fly'), 400), 'unknown "logo.animate" "fly"'), has(errOf({ scenes: [{ type: 'pour' }], product: { kind: 'jar' } }, 400), 'it needs "product": { "kind": "tumbler" }')];
  return {
    news, stage, kinds, devices, ads3,
    types: b.map((x) => x.type),
    onBeat: b.every((x) => Math.abs((x.t1 - x.t0) / 0.5 - Math.round((x.t1 - x.t0) / 0.5)) < 1e-9),
    contiguous: b.every((x, i) => i === 0 || x.t0 === b[i - 1].t1),
    sizes: [[wide.width, wide.height], [reel.width, reel.height]],
    sameTiming: reel.durationInFrames === wide.durationInFrames,
    templates: Object.keys(TEMPLATES), formats: Object.keys(FORMATS), err, vocab, fine, styles,
  };
}
