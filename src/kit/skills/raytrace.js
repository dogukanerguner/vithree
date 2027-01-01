// Beceri · Işın izleme: sahnenin üçgenlerinden bir sınır hacmi ağacı (BVH) kurulur, ayna ve cam malzemeler ışınlarını gölgelendiricide bu ağaçta izler.
// Işının çarptığı yerin rengi, sahnenin ortasından alınan küp görüntüsünden o noktaya bakılarak okunur: ışık, doku ve gölge gerçek sahneninkidir.
import * as THREE from 'three';
import { offGrid } from '../../core/finite.js';
const W = 2048;
function buildBVH(tris) { // tris: [{ a, b, c }] merkez ve kutu ile; yaprak ≤ 4 üçgen
  const n = tris.length, idx = Array.from({ length: n }, (_, i) => i), nodes = [];
  const box = (s, e) => { const b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]; for (let i = s; i < e; i++) { const t = tris[idx[i]].b; for (let k = 0; k < 3; k++) { b[k] = Math.min(b[k], t[k]); b[k + 3] = Math.max(b[k + 3], t[k + 3]); } } return b; };
  const make = (s, e) => { const at = nodes.length, b = box(s, e); nodes.push({ b }); if (e - s <= 4) { Object.assign(nodes[at], { s, n: e - s }); nodes[at].skip = nodes.length; return; } const ax = [0, 1, 2].reduce((m, k) => (b[k + 3] - b[k] > b[m + 3] - b[m] ? k : m), 0), part = idx.slice(s, e).sort((p, q) => tris[p].c[ax] - tris[q].c[ax] || p - q); for (let i = 0; i < part.length; i++) idx[s + i] = part[i]; const mid = (s + e) >> 1; make(s, mid); make(mid, e); nodes[at].skip = nodes.length; nodes[at].n = 0; nodes[at].s = 0; };
  make(0, n); return { nodes, order: idx };
}
const tex = (data) => { const h = Math.max(1, Math.ceil(data.length / 4 / W)), d = new Float32Array(W * h * 4); d.set(data); const t = new THREE.DataTexture(d, W, h, THREE.RGBAFormat, THREE.FloatType); t.needsUpdate = true; return t; };

/**
 * → { update(meshes), capture(renderer, scene, position, hide), material({ mode: 'glass' | 'mirror', tint, ior, dispersion, bounces }) }
 * update: izlenecek ağlar (yerleri değişince yeniden çağrılır). capture: küp görüntüsünü yeniler.
 */
export function createRayTracer({ cube = 512 } = {}) {
  const S = { tNodes: { value: null }, tTris: { value: null }, uCount: { value: 0 }, tCube: { value: null }, uProbe: { value: new THREE.Vector3() }, uSpheres: { value: Array.from({ length: 8 }, () => new THREE.Vector4()) }, uBalls: { value: 0 }, uAmount: { value: 1 }, uFloorY: { value: 0 } };
  const rt = new THREE.WebGLCubeRenderTarget(cube, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }), cc = new THREE.CubeCamera(0.05, 1500, rt); S.tCube.value = rt.texture;
  return { uniforms: S,
    update(meshes, balls = []) {
      const tris = [], v = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()], m = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()], N = new THREE.Matrix3();
      for (const o of meshes) { o.updateWorldMatrix(true, false); const g = o.geometry, p = g.attributes.position, q = g.attributes.normal, I = g.index, c = I ? I.count : p.count; N.getNormalMatrix(o.matrixWorld);
        for (let i = 0; i < c; i += 3) { for (let k = 0; k < 3; k++) { const a = I ? I.getX(i + k) : i + k; if (o.isSkinnedMesh) o.getVertexPosition(a, v[k]); else v[k].fromBufferAttribute(p, a); v[k].applyMatrix4(o.matrixWorld); m[k].fromBufferAttribute(q, a).applyMatrix3(N).normalize(); }
          tris.push({ p: v.flatMap((x) => x.toArray()), n: m.flatMap((x) => x.toArray()), c: [0, 1, 2].map((k) => (v[0].getComponent(k) + v[1].getComponent(k) + v[2].getComponent(k)) / 3), b: [...[0, 1, 2].map((k) => Math.min(...v.map((x) => x.getComponent(k))) - 1e-4), ...[0, 1, 2].map((k) => Math.max(...v.map((x) => x.getComponent(k))) + 1e-4)] }); } }
      if (tris.length) { const { nodes, order } = buildBVH(tris); S.tNodes.value?.dispose(); S.tTris.value?.dispose(); S.tNodes.value = tex(nodes.flatMap((d) => [d.b[0], d.b[1], d.b[2], d.skip, d.b[3], d.b[4], d.b[5], d.n ? d.s * 8 + d.n : 0])); S.tTris.value = tex(order.flatMap((i) => { const { p, n } = tris[i]; return [p[0], p[1], p[2], 0, p[3], p[4], p[5], 0, p[6], p[7], p[8], 0, n[0], n[1], n[2], 0, n[3], n[4], n[5], 0, n[6], n[7], n[8], 0]; })); S.uCount.value = nodes.length; }
      S.uBalls.value = Math.min(8, balls.length); balls.slice(0, 8).forEach((b, i) => S.uSpheres.value[i].set(...b));
    },
    capture(renderer, scene, position, hide = []) { const was = hide.map((o) => o.visible); for (const o of hide) o.visible = false; offGrid(cc.position.copy(position)); S.uProbe.value.copy(cc.position); const a = renderer.shadowMap.autoUpdate; cc.update(renderer, scene); renderer.shadowMap.autoUpdate = a; hide.forEach((o, i) => { o.visible = was[i]; }); },
    material({ mode = 'glass', tint = '#ffffff', ior = 1.5, dispersion = 0.03, bounces = 7 } = {}) {
      return new THREE.ShaderMaterial({ uniforms: { ...S, uTint: { value: new THREE.Color(tint) }, uIor: { value: ior }, uDisp: { value: dispersion } }, transparent: false,
        vertexShader: 'varying vec3 vW, vN; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vN = normalize(mat3(modelMatrix) * normal); gl_Position = projectionMatrix * viewMatrix * w; }',
        fragmentShader: /* glsl */ `precision highp sampler2D; uniform sampler2D tNodes, tTris; uniform samplerCube tCube; uniform int uCount, uBalls; uniform vec3 uProbe, uTint; uniform vec4 uSpheres[8]; uniform float uIor, uDisp, uAmount, uFloorY; varying vec3 vW, vN;
          vec4 nd(int i) { return texelFetch(tNodes, ivec2(i % ${W}, i / ${W}), 0); } vec4 tr(int i) { return texelFetch(tTris, ivec2(i % ${W}, i / ${W}), 0); }
          struct Hit { float t; vec3 n; int ball; };
          Hit trace(vec3 o, vec3 d) { Hit h; h.t = 1e5; h.n = vec3(0.0); h.ball = -1; vec3 inv = 1.0 / d; int i = 0;
            for (int g = 0; g < 700; g++) { if (i >= uCount) break; vec4 a = nd(i * 2), b = nd(i * 2 + 1); vec3 t0 = (a.xyz - o) * inv, t1 = (b.xyz - o) * inv, mn = min(t0, t1), mx = max(t0, t1); float n = max(max(mn.x, mn.y), max(mn.z, 0.0)), f = min(min(mx.x, mx.y), min(mx.z, h.t)); if (n > f) { i = int(a.w); continue; }
              int c = int(b.w); if (c > 0) { int s = c / 8, m = c % 8; for (int k = 0; k < m; k++) { int q = (s + k) * 6; vec3 p0 = tr(q).xyz, e1 = tr(q + 1).xyz - p0, e2 = tr(q + 2).xyz - p0, pv = cross(d, e2); float det = dot(e1, pv); if (abs(det) < 1e-9) continue; vec3 tv = o - p0; float u = dot(tv, pv) / det; vec3 qv = cross(tv, e1); float v = dot(d, qv) / det, t = dot(e2, qv) / det; if (u >= 0.0 && v >= 0.0 && u + v <= 1.0 && t > 2e-3 && t < h.t) { h.t = t; h.n = normalize(tr(q + 3).xyz * (1.0 - u - v) + tr(q + 4).xyz * u + tr(q + 5).xyz * v); } } } i++; }
            for (int k = 0; k < 8; k++) { if (k >= uBalls) break; vec3 q = o - uSpheres[k].xyz; float b = dot(q, d), c = dot(q, q) - uSpheres[k].w * uSpheres[k].w, s = b * b - c; if (s < 0.0) continue; s = sqrt(s); float t = -b - s; if (t < 1.5e-3) t = -b + s; if (t > 1.5e-3 && t < h.t) { h.t = t; h.n = (q + d * t) / uSpheres[k].w; h.ball = k; } } 
            if (d.y < -1e-4) { float t = (uFloorY - o.y) / d.y; if (t > 1e-3 && t < h.t) { h.t = t; h.n = vec3(0.0, 1.0, 0.0); h.ball = -1; } } return h; }
          vec3 seen(vec3 p) { return min(textureLod(tCube, (p - uProbe) * vec3(-1.0, 1.0, 1.0), 0.0).rgb, vec3(30.0)); }
          vec3 far_(vec3 d) { return min(textureLod(tCube, d * vec3(-1.0, 1.0, 1.0), 0.0).rgb, vec3(30.0)); }
          float fres(float c, float eta) { c = clamp(c, 0.0, 1.0); /* siluette aradegerlenen normal bakisin ardina duser: eksi acida g + c sifira iner, pay binlere cikar ve isik eksiye doner */ float g = eta * eta - 1.0 + c * c; if (g < 0.0) return 1.0; g = sqrt(g); float a = (g - c) / (g + c), b = (c * (g + c) - 1.0) / (c * (g - c) + 1.0); return 0.5 * a * a * (1.0 + b * b); }
          vec3 world(vec3 o, vec3 d) { vec3 k = vec3(1.0), s = vec3(0.0); for (int i = 0; i < 3; i++) { Hit h = trace(o, d); if (h.t > 9e4) return s + k * far_(d); vec3 p = o + d * h.t; if (h.ball < 0) return s + k * seen(p); if (dot(h.n, d) > 0.0) h.n = -h.n; float f = fres(-dot(d, h.n), 1.5); vec3 r = refract(d, h.n, 1.0 / 1.5); s += k * f * far_(reflect(d, h.n)); k *= (1.0 - f) * uTint; d = r; o = p + d * 1.6 * uSpheres[h.ball].w * max(0.05, dot(-h.n, r)); vec3 nn = normalize(o - uSpheres[h.ball].xyz); vec3 ex = refract(d, -nn, 1.5); if (dot(ex, ex) > 0.0) d = ex; o += d * 0.004; } return s + k * far_(d); }
          vec3 glass(vec3 o, vec3 d, vec3 n, float ior) { float f = fres(-dot(d, n), ior); vec3 c = world(o + n * 2e-3, reflect(d, n)) * f, k = vec3(1.0 - f); d = refract(d, n, 1.0 / ior); o -= n * 2e-3; for (int i = 0; i < ${bounces | 0}; i++) { Hit h = trace(o, d); if (h.t > 9e4) { c += k * far_(d); break; } vec3 p = o + d * h.t; k *= exp(-(1.0 - uTint) * h.t * 1.8); if (h.ball < 0) { c += k * seen(p); break; } vec3 m = h.n; float cs = dot(d, m); if (cs < 0.0) { d = refract(d, m, 1.0 / ior); o = p - m * 2e-3; continue; } float g = fres(cs, 1.0 / ior); vec3 r = refract(d, -m, ior); if (g < 0.999) c += k * (1.0 - g) * world(p + m * 2e-3, r); k *= g; if (max(k.r, max(k.g, k.b)) < 0.01) break; d = reflect(d, -m); o = p - m * 2e-3; } return c; }
          void main() { vec3 sum = vec3(0.0), dx = dFdx(vW), dy = dFdy(vW), nx = dFdx(vN), ny = dFdy(vN); for (int s = 0; s < 4; s++) { vec2 j = vec2(s == 0 || s == 3 ? -0.125 : 0.375, s < 2 ? -0.375 : 0.125) + (s == 1 ? vec2(0.0, 0.25) : vec2(0.0)); vec3 p = vW + dx * j.x + dy * j.y, n = normalize(vN + nx * j.x + ny * j.y), d = normalize(p - cameraPosition);
              ${mode === 'mirror' ? 'float f = pow(1.0 - max(-dot(d, n), 0.0), 5.0); sum += min(world(p + n * 2e-3, reflect(d, n)) * mix(uTint, vec3(1.0), f), vec3(16.0));' : 'vec3 c; if (uDisp > 0.0) { c = vec3(glass(p, d, n, uIor - uDisp).r, glass(p, d, n, uIor).g, glass(p, d, n, uIor + uDisp).b); } else c = glass(p, d, n, uIor); sum += min(c, vec3(16.0));'} }
            gl_FragColor = vec4(mix(vec3(0.42) * (0.55 + 0.45 * vN.y), sum * 0.25, uAmount), 1.0); }` });
    } };
}
