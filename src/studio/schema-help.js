// Şemadan yardım: imlecin durduğu yerde hangi anahtarlar ve hangi değerler yazılabilir, alan ne işe yarar.
// docs/screenplay.schema.json ve docs/promo.schema.json üzerinde gezinir; tam bir JSON Schema doğrulayıcısı değildir
// ($ref, properties, additionalProperties, items, prefixItems, oneOf/anyOf/allOf ve eylem argümanları için if/then yeter).
// Hiçbir fonksiyon hata fırlatmaz: tanımadığı yerde boş liste döner.

const PROP_KINDS = ['ball', 'gift', 'balloon', 'umbrella', 'sign', 'apple', 'carrot', 'bone', 'fish', 'cake', 'cup'];

export function createHelp(schema) {
  const defs = schema.$defs ?? {};
  const deref = (node, depth = 0) => {
    while (node && typeof node === 'object' && typeof node.$ref === 'string' && depth++ < 8) {
      const target = node.$ref.replace(/^#\//, '').split('/').reduce((o, k) => o?.[k], schema);
      if (!target) return node;
      // $ref'in yanındaki açıklama daha özeldir: korunur.
      node = node.description ? { ...target, description: node.description, base: target.base ?? target } : target;
    }
    return node;
  };
  const same = (node, def) => !!def && !!node && (node === def || node.base === def);

  /** Bir şema düğümünün bütün seçenekleri: kendisi ve oneOf / anyOf / allOf dalları. */
  function variants(node, out = [], depth = 0) {
    node = deref(node);
    if (!node || typeof node !== 'object' || depth > 6 || out.includes(node)) return out;
    out.push(node);
    for (const k of ['oneOf', 'anyOf', 'allOf']) for (const sub of node[k] ?? []) variants(sub, out, depth + 1);
    return out;
  }

  const matches = (cond, first) => {
    const c = cond?.prefixItems?.[0];
    return !!c && first !== undefined && (c.const === first || (Array.isArray(c.enum) && c.enum.includes(first)));
  };

  /** Yolu izleyerek imleçteki değerin şema düğümlerini bulur. */
  function resolve(path, firsts = []) {
    let nodes = variants(schema);
    path.forEach((seg, i) => {
      const next = [];
      for (const v of nodes) {
        if (typeof seg === 'string') {
          if (v.properties && Object.hasOwn(v.properties, seg)) variants(v.properties[seg], next);
          else if (v.additionalProperties && typeof v.additionalProperties === 'object') variants(v.additionalProperties, next);
        } else {
          const fixed = v.prefixItems?.[seg];
          if (fixed && typeof fixed === 'object') variants(fixed, next);
          else if (v.items && typeof v.items === 'object' && !v.prefixItems) variants(v.items, next);
          for (const c of v.allOf ?? []) {
            const then = c.then?.prefixItems?.[seg];
            if (c.if && then && typeof then === 'object' && matches(c.if, firsts[i])) variants(then, next);
          }
        }
      }
      nodes = next;
    });
    return nodes;
  }

  const describeNodes = (nodes) => nodes.find((n) => n.description)?.description ?? '';
  const castOf = (doc) => (doc && typeof doc.cast === 'object' && doc.cast ? Object.keys(doc.cast) : []);
  const actorsOf = (doc) => castOf(doc).filter((n) => !PROP_KINDS.includes(doc.cast[n]?.kind));
  const isStep = (nodes) => nodes.some((n) => same(n, defs.step));
  const typeOf = (n) => (Array.isArray(n.type) ? n.type.join(' | ') : n.type) ?? (n.enum ? 'one of' : '');

  /** Bir nesnenin içinde yazılabilecek anahtarlar. */
  function keyItems(path, firsts, doc, present) {
    const nodes = resolve(path, firsts), out = [], seen = new Set(present);
    const add = (label, detail, kind) => { if (!seen.has(label)) { seen.add(label); out.push({ label, detail, kind }); } };
    if (isStep(nodes)) for (const name of castOf(doc)) add(name, `Cast member (${doc.cast[name]?.kind ?? 'robot'}). Give it an action: "wave" or ["say", "Hello"].`, 'cast');
    for (const v of nodes) for (const [k, sub] of Object.entries(v.properties ?? {})) add(k, describeNodes(variants(sub)), 'key');
    return out;
  }

  /** Bir değerin yerine yazılabilecek sözcükler. text: dizginin o ana kadar yazılmış içeriği. */
  function valueItems(path, firsts, doc, text = '') {
    const nodes = resolve(path, firsts), out = [], seen = new Set();
    const add = (label, detail, kind) => { if (!seen.has(label)) { seen.add(label); out.push({ label, detail, kind }); } };
    const base = describeNodes(nodes);
    // Çekim: "tür" ya da "tür:oyuncu,oyuncu" — iki noktadan sonra oyuncu adları önerilir.
    if (nodes.some((n) => same(n, defs.shot))) {
      const cut = Math.max(text.lastIndexOf(':'), text.lastIndexOf(','));
      if (cut >= 0) return { items: castOf(doc).map((name) => ({ label: name, detail: `Cast member (${doc.cast[name]?.kind ?? 'robot'})`, kind: 'cast' })), skip: cut + 1 };
      const types = variants(defs.shot).flatMap((n) => n.properties?.type?.enum ?? []);
      for (const t of types) add(t, base, 'shot');
      return { items: out, skip: 0 };
    }
    for (const n of nodes) {
      if (n.const !== undefined) add(n.const, n.description ?? base, 'value');
      for (const e of n.enum ?? []) add(e, n.description ?? base, 'value');
      if (n.type === 'boolean' || (Array.isArray(n.type) && n.type.includes('boolean'))) { add(true, n.description ?? base, 'value'); add(false, n.description ?? base, 'value'); }
    }
    // Bir oyuncuyu gösteren alanlar (bakış hedefi, kime söylendiği, kimin tuttuğu…).
    if (nodes.some((n) => same(n, defs.target) || (n.type === 'string' && /cast member/i.test(n.description ?? '')))) {
      for (const name of castOf(doc)) add(name, `Cast member (${doc.cast[name]?.kind ?? 'robot'})`, 'cast');
      if (nodes.some((n) => same(n, defs.target) || /camera/i.test(n.description ?? ''))) add('camera', 'The lens: look or speak straight to the audience.', 'value');
    }
    return { items: out, skip: 0 };
  }

  /** Bir yolun kısa açıklaması: { title, text, values } ya da null. */
  function describe(path, firsts, doc) {
    if (!path.length) return null;
    const nodes = resolve(path, firsts), last = path.at(-1);
    let text = describeNodes(nodes);
    const parent = resolve(path.slice(0, -1), firsts);
    if (typeof last === 'string' && isStep(parent) && castOf(doc).includes(last) && !defs.step.properties?.[last]) text = `Cast member (${doc.cast[last]?.kind ?? 'robot'}). ${text}`;
    // Açıklaması olmayan dizi öğesi dizinin, açıklaması olmayan dizi de öğelerinin açıklamasını gösterir ("script" → adım).
    if (!text && typeof last === 'number') text = describeNodes(parent);
    if (!text) text = describeNodes(nodes.flatMap((n) => (n.items && typeof n.items === 'object' ? variants(n.items) : [])));
    const values = [...new Set(nodes.flatMap((n) => n.enum ?? (n.const !== undefined ? [n.const] : [])))];
    const type = [...new Set(nodes.map(typeOf).filter((t) => t && t !== 'one of'))].join(' | ');
    if (!text && !values.length) return null;
    const title = path.filter((s) => typeof s === 'string').slice(-2).join('.') || String(last);
    return { title, text, values, type };
  }

  return { keyItems, valueItems, describe, actorsOf, castOf };
}

/** Belgenin türü: reklam mı (promo) senaryo mu? Kompozisyon kaydıyla aynı kural. */
export const isPromo = (doc) => !!(doc && typeof doc === 'object' && (doc.template || doc.scenes?.[0]?.type));
