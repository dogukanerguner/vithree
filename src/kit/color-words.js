/**
 * Canlıların ve eşyanın renk adları. CSS'in "brown"u kiremit kırmızısıdır (#a52a2a): "kahverengi ayı" yazan kırmızı bir ayı görüyordu; "ginger", "blonde",
 * "cream" ise CSS'te hiç yoktur. HAIR_COLORS saç içindir: saçın kahverengisi kürkünkinden koyu, sarısı daha donuktur.
 */
export const NATURE_COLORS = { brown: '#7a4f30', 'light brown': '#a97c50', lightbrown: '#a97c50', 'dark brown': '#4a2f1d', darkbrown: '#4a2f1d', ginger: '#c4702f', golden: '#d3a24f', blonde: '#d9b56c', blond: '#d9b56c', cream: '#f1e4c8', rust: '#a4502a', charcoal: '#3a3d42', mustard: '#d4a32a', burgundy: '#6e1f30' };
export const HAIR_COLORS = { red: '#a5482a', ginger: '#b5562c', blonde: '#d9b56c', blond: '#d9b56c', brown: '#5b3a24', 'light brown': '#8a6242', 'dark brown': '#3a2417', black: '#1f1a18', grey: '#9a9a9a', gray: '#9a9a9a', white: '#ece8e0' };
/** Bir oyuncunun renk alanlarındaki adları çevirir (iç içe giysiler dahil); çevrilecek bir şey yoksa gelen nesnenin kendisi döner. */
export function natureColors(o, hair = false) {
  let out = o;
  for (const [k, v] of Object.entries(o)) {
    const inHair = hair || k === 'hair' || k === 'hairColor'; let now = v;
    if (typeof v === 'string' && /^(color|eyes|skin)$|Color$/.test(k)) { const w = v.trim().toLowerCase(), dict = inHair ? HAIR_COLORS : NATURE_COLORS; if (Object.hasOwn(dict, w)) now = dict[w]; }
    else if (v && typeof v === 'object' && !Array.isArray(v) && Object.getPrototypeOf(v) === Object.prototype) now = natureColors(v, inHair);
    if (now !== v) { if (out === o) out = { ...o }; out[k] = now; }
  }
  return out;
}
