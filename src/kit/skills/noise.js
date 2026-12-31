// Beceri 23 · Perlin gürültüsü: aynı tamsayı karma işlemciden de gölgelendiriciden de aynı değeri verir (yükseltilen arazi ile boyanan arazi örtüşür).
const F = Math.fround, imul = Math.imul;
/** Klasik Perlin gradyan gürültüsü (JS), yaklaşık −1…1. PERLIN GLSL'deki perlin(vec3) ile aynı desendir. */
export function perlin3(x, y, z) {
  const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z), fx = x - X, fy = y - Y, fz = z - Z, q = (t) => t * t * t * (t * (t * 6 - 15) + 10), u = q(fx), v = q(fy), w = q(fz);
  const g = (i, j, k) => {
    let a = (X + i + 32768) >>> 0, b = (Y + j + 32768) >>> 0, c = (Z + k + 32768) >>> 0;
    a = (imul(a, 1664525) + 1013904223) >>> 0; b = (imul(b, 1664525) + 1013904223) >>> 0; c = (imul(c, 1664525) + 1013904223) >>> 0;
    a = (a + imul(b, c)) >>> 0; b = (b + imul(c, a)) >>> 0; c = (c + imul(a, b)) >>> 0; a = (a ^ (a >>> 16)) >>> 0; b = (b ^ (b >>> 16)) >>> 0; c = (c ^ (c >>> 16)) >>> 0;
    a = (a + imul(b, c)) >>> 0; b = (b + imul(c, a)) >>> 0; c = (c + imul(a, b)) >>> 0;
    const s = 2 / 4294967295; return (a * s - 1) * (fx - i) + (b * s - 1) * (fy - j) + (c * s - 1) * (fz - k);
  };
  const m = (p, r, t) => p + (r - p) * t;
  return F(1.25 * m(m(m(g(0, 0, 0), g(1, 0, 0), u), m(g(0, 1, 0), g(1, 1, 0), u), v), m(m(g(0, 0, 1), g(1, 0, 1), u), m(g(0, 1, 1), g(1, 1, 1), u), v), w));
}
/** Katlanmış Perlin (fraktal toplam), yaklaşık −1…1. */
export function perlinFbm(x, y, z, octaves = 4) { let a = 0.5, s = 0; for (let i = 0; i < octaves; i++) { s += a * perlin3(x, y, z); x = x * 2.03 + 17.1; y = y * 2.03 + 3.7; z = z * 2.03 + 9.2; a *= 0.5; } return s; }

/** perlin(vec3), perlinFbm(vec3, int), hash13(vec3): gölgelendirici parçası. */
export const PERLIN = /* glsl */ `
#ifndef VITHREE_PERLIN
#define VITHREE_PERLIN
uvec3 skPcg(uvec3 v) { v = v * 1664525u + 1013904223u; v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y; v ^= v >> 16u; v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y; return v; }
vec3 hash33(vec3 p) { return vec3(skPcg(uvec3(ivec3(floor(p)) + 32768))) / 4294967295.0; }
float hash13(vec3 p) { return hash33(p).x; }
float skGrad(vec3 i, vec3 f, vec3 o) { return dot(hash33(i + o) * 2.0 - 1.0, f - o); }
float perlin(vec3 p) {
  vec3 i = floor(p), f = fract(p), u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return 1.25 * mix(mix(mix(skGrad(i, f, vec3(0, 0, 0)), skGrad(i, f, vec3(1, 0, 0)), u.x), mix(skGrad(i, f, vec3(0, 1, 0)), skGrad(i, f, vec3(1, 1, 0)), u.x), u.y),
                    mix(mix(skGrad(i, f, vec3(0, 0, 1)), skGrad(i, f, vec3(1, 0, 1)), u.x), mix(skGrad(i, f, vec3(0, 1, 1)), skGrad(i, f, vec3(1, 1, 1)), u.x), u.y), u.z);
}
float perlinFbm(vec3 p, int n) { float a = 0.5, s = 0.0; for (int i = 0; i < n; i++) { s += a * perlin(p); p = p * 2.03 + vec3(17.1, 3.7, 9.2); a *= 0.5; } return s; }
#endif
`;
