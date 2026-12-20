import { sub3, add3, cross3, xform, m4, M, T, I4, axisMat } from '../math/mat4.js';
import { hash2, vnoiseJS, mulberry32 } from '../math/noise.js';
import { ISLANDS, islRf, islandHeight, initIslandPOIs } from '../data/islands.js';

export function buildModels(gl) {
  const GB = { p: [], n: [], c: [], i: [] };
  const MODELS = {};

  function model(name, fn) {
    const first = GB.i.length;
    fn();
    MODELS[name] = { first, count: GB.i.length - first };
  }

  function vtx(Mx, x, y, z, nx, ny, nz, col, e) {
    const p = xform(Mx, [x, y, z, 1]), q = xform(Mx, [nx, ny, nz, 0]), l = Math.hypot(q[0], q[1], q[2]) || 1;
    GB.p.push(p[0], p[1], p[2]); GB.n.push(q[0] / l, q[1] / l, q[2] / l); GB.c.push(col[0], col[1], col[2], e || 0);
    return GB.p.length / 3 - 1;
  }

  function tri(Mx, a, b, c, col, e) {
    const n = cross3(sub3(b, a), sub3(c, a));
    const i0 = vtx(Mx, ...a, ...n, col, e), i1 = vtx(Mx, ...b, ...n, col, e), i2 = vtx(Mx, ...c, ...n, col, e);
    GB.i.push(i0, i1, i2);
  }

  function quad(Mx, a, b, c, d, col, e) { tri(Mx, a, b, c, col, e); tri(Mx, a, c, d, col, e); }

  function box(Mx, w, h, d, col, e = 0) {
    const hx = w / 2, hy = h / 2, hz = d / 2;
    for (const [nx, ny, nz] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) {
      const c = [nx * hx, ny * hy, nz * hz];
      const t1 = nx ? [0, hy, 0] : [hx, 0, 0], t2 = nz ? [0, hy, 0] : [0, 0, hz];
      const base = GB.p.length / 3;
      for (const [s1, s2] of [[-1, -1], [1, -1], [1, 1], [-1, 1]])
        vtx(Mx, c[0] + t1[0] * s1 + t2[0] * s2, c[1] + t1[1] * s1 + t2[1] * s2, c[2] + t1[2] * s1 + t2[2] * s2, nx, ny, nz, col, e);
      GB.i.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
  }

  function lathe(Mx, prof, seg, col, e = 0, centre) {
    for (let s = 0; s < prof.length - 1; s++) {
      const [ra, ya] = prof[s], [rb, yb] = prof[s + 1];
      let nx = yb - ya, ny = -(rb - ra); const l = Math.hypot(nx, ny) || 1; nx /= l; ny /= l;
      const base = GB.p.length / 3;
      for (let j = 0; j <= seg; j++) {
        const a = j / seg * 2 * Math.PI, ca = Math.cos(a), sa = Math.sin(a);
        for (const [r, y] of [[ra, ya], [rb, yb]]) {
          let n0 = nx, n1 = ny;
          if (centre !== undefined) { const ln = Math.hypot(r, y - centre) || 1; n0 = r / ln; n1 = (y - centre) / ln; }
          vtx(Mx, r * ca, y, r * sa, n0 * ca, n1, n0 * sa, typeof col === 'function' ? col(y, a) : col, e);
        }
      }
      for (let j = 0; j < seg; j++) { const a = base + j * 2, b = a + 2; GB.i.push(a, a + 1, b, b, a + 1, b + 1); }
    }
  }

  function sphere(Mx, r, col, seg = 10, e = 0) {
    const prof = []; for (let i = 0; i <= seg; i++) { const t = -Math.PI / 2 + i / seg * Math.PI; prof.push([Math.cos(t) * r, Math.sin(t) * r]); }
    lathe(Mx, prof, seg + 2, col, e, 0);
  }

  function torus(Mx, R, r, su, sv, colFn) {
    const base = GB.p.length / 3;
    for (let i = 0; i <= su; i++) {
      const a = i / su * 2 * Math.PI, ca = Math.cos(a), sa = Math.sin(a);
      for (let j = 0; j <= sv; j++) { const b = j / sv * 2 * Math.PI, cb = Math.cos(b), sb = Math.sin(b); vtx(Mx, (R + r * cb) * ca, r * sb, (R + r * cb) * sa, cb * ca, sb, cb * sa, colFn(i / su), 0); }
    }
    for (let i = 0; i < su; i++) for (let j = 0; j < sv; j++) { const a = base + i * (sv + 1) + j, b = a + sv + 1; GB.i.push(a, b, b + 1, a, b + 1, a + 1); }
  }

  function surf(Mx, nu, nv, fn, colFn) {
    const base = GB.p.length / 3, e = 1e-3;
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      const u = i / nu, v = j / nv, p = fn(u, v);
      const pu = sub3(fn(Math.min(u + e, 1), v), fn(Math.max(u - e, 0), v)), pv = sub3(fn(u, Math.min(v + e, 1)), fn(u, Math.max(v - e, 0)));
      let n = cross3(pu, pv); if (Math.hypot(n[0], n[1], n[2]) < 1e-14) n = [0, 1, 0];
      vtx(Mx, p[0], p[1], p[2], n[0], n[1], n[2], colFn(u, v, p), 0);
    }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = base + j * (nu + 1) + i, b = a + 1, c = a + nu + 1, d = c + 1; GB.i.push(a, b, d, a, d, c); }
  }

  const mr = mulberry32(42);
  const jit = (c, a, r = mr) => c.map(v => v * (1 + (r() - 0.5) * a));
  const mixc = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
  const C = {
    orange: [0.8, 0.15, 0.02], white: [0.72, 0.72, 0.68], hullIn: [0.6, 0.58, 0.53], wood: [0.4, 0.24, 0.1], wood2: [0.5, 0.33, 0.16], dwood: [0.22, 0.14, 0.07],
    drift: [0.34, 0.3, 0.24], rope: [0.48, 0.38, 0.2], tarp: [0.05, 0.15, 0.42], drum: [0.03, 0.08, 0.3], grey: [0.22, 0.23, 0.24], dark: [0.03, 0.03, 0.035],
    skin: [0.5, 0.3, 0.18], vest: [0.85, 0.45, 0.02], shirt: [0.1, 0.12, 0.16], jeans: [0.05, 0.07, 0.13], hair: [0.05, 0.035, 0.025], steel: [0.4, 0.42, 0.44],
    leaf: [0.04, 0.12, 0.02], trunk: [0.28, 0.2, 0.12], foam: [0.8, 0.8, 0.78]
  };

  /* ---------------- the lifeboat and everything on it */
  const hb = u => 0.95 * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(u), 2.2)), 0.55);
  const gun = u => 0.6 + 0.2 * u * u;
  const bot = u => -0.42 + 0.22 * u ** 4;
  model('hull', () => {
    surf(I4, 40, 14, (u, v) => { const U = u * 2 - 1, a = v * Math.PI; return [hb(U) * Math.cos(a), gun(U) + (bot(U) - gun(U)) * Math.pow(Math.sin(a), 0.6), U * 2.5]; },
      (u, v) => (v < 0.06 || v > 0.94) ? C.white : C.orange);
    surf(I4, 40, 10, (u, v) => { const U = u * 2 - 1, a = v * Math.PI; return [hb(U) * 0.92 * Math.cos(a), gun(U) - 0.03 + (bot(U) + 0.15 - gun(U)) * Math.pow(Math.sin(a), 0.6), U * 2.5]; }, () => C.hullIn);
    for (const sg of [1, -1]) for (let i = 0; i < 40; i++) {
      const a = -1 + 2 * i / 40, b = -1 + 2 * (i + 1) / 40;
      quad(I4, [sg * hb(a), gun(a), a * 2.5], [sg * hb(b), gun(b), b * 2.5], [sg * hb(b) * 0.92, gun(b) - 0.03, b * 2.5], [sg * hb(a) * 0.92, gun(a) - 0.03, a * 2.5], C.white);
    }
    for (const zz of [-1.45, 0.1, 1.5]) box(T(0, 0.36, zz), hb(zz / 2.5) * 1.8, 0.06, 0.3, C.wood2);
    box(T(0, -0.2, 0), 0.9, 0.05, 3.4, C.wood);
  });
  model('oar', () => {
    lathe(m4.RZ(-Math.PI / 2), [[0, -0.75], [0.03, -0.75], [0.03, -0.45], [0.036, -0.4], [0.036, 1.6], [0, 1.6]], 8, C.wood2);
    box(T(1.88, 0, 0), 0.62, 0.025, 0.17, C.wood);
  });
  model('person', () => {
    box(T(0, 0.46, 0.12), 0.36, 0.16, 0.3, C.jeans);
    box(T(0, 0.48, -0.12), 0.34, 0.14, 0.42, C.jeans);
    for (const x of [-0.09, 0.09]) { box(T(x, 0.18, -0.35), 0.13, 0.5, 0.13, C.jeans); box(T(x, -0.1, -0.42), 0.12, 0.07, 0.24, C.dark); }
    box(T(0, 0.8, 0.12), 0.42, 0.52, 0.27, C.vest);
    box(T(0, 0.8, 0.12), 0.36, 0.5, 0.3, C.shirt);
    box(T(0, 1.08, 0.12), 0.12, 0.08, 0.12, C.skin);
    sphere(T(0, 1.2, 0.11), 0.125, C.skin, 10);
    sphere(M(T(0, 1.25, 0.15), m4.S(1, 0.8, 1)), 0.13, C.hair, 10);
  });
  model('arm', () => { box(T(0.47, 0, 0), 0.94, 0.09, 0.09, C.shirt); box(T(0.97, 0, 0), 0.07, 0.1, 0.1, C.skin); });
  model('raft', () => {
    for (let i = 0; i < 5; i++) box(T(-0.8 + i * 0.4, 0.2, 0), 0.36, 0.06, 1.96, jit(C.wood, 0.35));
    for (const z of [-0.7, 0.7]) box(T(0, 0.12, z), 1.96, 0.1, 0.12, C.dwood);
    for (const z of [-0.5, 0.5]) lathe(M(T(-0.8, -0.12, z), m4.RZ(-Math.PI / 2)), [[0, 0], [0.28, 0], [0.3, 0.1], [0.3, 1.5], [0.28, 1.6], [0, 1.6]], 12, C.drum);
  });
  model('mast', () => lathe(I4, [[0.07, -0.2], [0.05, 4.2], [0, 4.25]], 8, C.wood));
  model('sail', () => {
    lathe(M(T(0, 1.0, 0), m4.RX(-Math.PI / 2)), [[0.04, 0], [0.04, 2.3]], 6, C.wood);
    surf(I4, 6, 6, (u, v) => [0.32 * Math.sin(Math.PI * v) * (1 - u), 1.05 + 2.95 * u, -2.15 * v * (1 - u)], () => [0.12, 0.26, 0.55]);
  });
  model('canopy', () => {
    for (const [x, z] of [[-0.85, -1.05], [0.85, -1.05], [-0.85, 1.05], [0.85, 1.05]]) lathe(T(x, 0.3, z), [[0.035, 0], [0.035, 1.85]], 6, C.wood);
    quad(I4, [-1.0, 2.05, -1.25], [0, 2.32, -1.25], [0, 2.32, 1.25], [-1.0, 2.05, 1.25], C.tarp);
    quad(I4, [1.0, 2.05, -1.25], [0, 2.32, -1.25], [0, 2.32, 1.25], [1.0, 2.05, 1.25], C.tarp);
  });
  model('collector', () => { lathe(I4, [[0, 0], [0.3, 0], [0.3, 0.85], [0.26, 0.9], [0, 0.9]], 12, C.drum); lathe(I4, [[0.1, 0.9], [0.6, 1.25], [0.62, 1.27]], 12, C.tarp); });
  model('still', () => {
    lathe(I4, [[0, 0], [0.4, 0], [0.4, 0.12], [0, 0.12]], 12, C.grey);
    lathe(I4, [[0.38, 0.12], [0.3, 0.3], [0.15, 0.42], [0, 0.45]], 12, [0.5, 0.62, 0.7]);
    lathe(T(0.5, 0, 0), [[0, 0], [0.05, 0], [0.05, 0.22], [0.02, 0.28], [0, 0.3]], 8, [0.1, 0.3, 0.25]);
  });
  model('lamp', () => { lathe(I4, [[0.025, 0], [0.025, 1.3]], 6, C.steel); sphere(T(0, 1.36, 0), 0.07, [1, 0.85, 0.55], 8, 1); });

  /* ---------------- flotsam */
  model('plank', () => box(I4, 2.0, 0.06, 0.24, C.wood2));
  model('log', () => { lathe(m4.RZ(-Math.PI / 2), [[0, -1.1], [0.15, -1.1], [0.17, 0], [0.13, 1.1], [0, 1.1]], 9, C.drift); lathe(axisMat([0.3, 0, 0], [0.7, 0.05, 0.55]), [[0.06, 0], [0.03, 1]], 5, C.drift); });
  model('pallet', () => {
    for (let i = 0; i < 5; i++) box(T(-0.5 + i * 0.25, 0.08, 0), 0.14, 0.03, 1.0, [0.55, 0.42, 0.25]);
    for (const z of [-0.43, 0, 0.43]) box(T(0, 0, z), 1.2, 0.1, 0.1, [0.45, 0.34, 0.2]);
  });
  model('barrel', () => lathe(M(m4.RZ(-Math.PI / 2), T(0, -0.45, 0)), [[0, 0], [0.28, 0], [0.3, 0.06], [0.3, 0.84], [0.28, 0.9], [0, 0.9]], 12, C.drum));
  model('crate', () => {
    box(I4, 0.8, 0.66, 0.8, C.wood2);
    for (const [x, z] of [[-0.39, -0.39], [0.39, -0.39], [-0.39, 0.39], [0.39, 0.39]]) box(T(x, 0, z), 0.07, 0.68, 0.07, C.dwood);
    for (const y of [-0.32, 0.32]) { box(T(0, y, -0.39), 0.84, 0.06, 0.07, C.dwood); box(T(0, y, 0.39), 0.84, 0.06, 0.07, C.dwood); }
  });
  model('bottle', () => lathe(m4.RZ(-Math.PI / 2), [[0, 0], [0.05, 0], [0.05, 0.2], [0.022, 0.26], [0.018, 0.32], [0, 0.32]], 10, [0.08, 0.28, 0.2]));
  model('suitcase', () => { box(I4, 0.7, 0.24, 0.48, [0.32, 0.03, 0.05]); box(T(0, 0.14, 0), 0.22, 0.04, 0.04, C.dark); });
  model('cooler', () => { box(I4, 0.62, 0.36, 0.4, [0.75, 0.75, 0.72]); box(T(0, 0.2, 0), 0.64, 0.06, 0.42, [0.05, 0.2, 0.55]); });
  model('tarpb', () => { box(I4, 0.75, 0.18, 0.5, C.tarp); for (const x of [-0.17, 0.17]) box(T(x, 0, 0), 0.04, 0.2, 0.52, C.rope); });
  model('ropec', () => { torus(I4, 0.24, 0.05, 16, 6, () => C.rope); torus(T(0, 0.07, 0), 0.2, 0.05, 16, 6, () => C.rope); });
  model('lifering', () => torus(I4, 0.33, 0.08, 24, 8, u => (Math.floor(u * 8) % 2) ? C.white : [0.85, 0.2, 0.02]));
  model('foamb', () => box(I4, 0.6, 0.26, 0.42, C.foam));
  model('speaker', () => { box(I4, 0.45, 0.4, 0.6, C.dark); lathe(T(0, 0.205, 0.05), [[0, 0], [0.16, 0], [0, 0.02]], 14, C.grey); });
  model('jerry', () => { box(I4, 0.35, 0.45, 0.18, [0.6, 0.06, 0.03]); box(T(0, 0.26, 0), 0.12, 0.06, 0.05, C.dark); });

  /* ---------------- shipping container (tinted per instance) */
  model('container', () => {
    const base = [0.75, 0.75, 0.75], rib = [0.62, 0.62, 0.62], post = [0.38, 0.38, 0.38];
    box(I4, 2.44, 2.59, 6.06, base);
    for (let i = 0; i < 22; i++) { const z = -2.8 + i * 0.267; for (const x of [-1.24, 1.24]) box(T(x, 0, z), 0.05, 2.3, 0.1, rib); }
    for (const x of [-1.18, 1.18]) for (const z of [-3, 3]) box(T(x, 0, z), 0.14, 2.62, 0.14, post);
    for (const y of [-1.28, 1.28]) { for (const z of [-3, 3]) box(T(0, y, z), 2.5, 0.12, 0.14, post); for (const x of [-1.18, 1.18]) box(T(x, y, 0), 0.14, 0.12, 6.1, post); }
    for (const x of [-0.8, -0.35, 0.35, 0.8]) box(T(x, 0, 3.06), 0.05, 2.3, 0.05, post);
    box(T(0, 0, 3.045), 0.03, 2.4, 0.02, [0.1, 0.1, 0.1]);
  });
  model('contdoor', () => box(T(0, -0.05, 3.08), 2.2, 2.35, 0.04, [0.01, 0.01, 0.01]));

  /* ---------------- shark */
  function fin(a, b, c, th, col) {
    const o = v => [v[0] + th, v[1], v[2]], u = v => [v[0] - th, v[1], v[2]];
    tri(I4, o(a), o(b), o(c), col); tri(I4, u(a), u(c), u(b), col);
    for (const [p, q] of [[a, b], [b, c], [c, a]]) quad(I4, o(p), u(p), u(q), o(q), col);
  }
  model('shark', () => {
    const g = [0.2, 0.22, 0.24], w = [0.62, 0.62, 0.6];
    lathe(M(m4.RX(Math.PI / 2), m4.S(0.85, 1, 1)), [[0, -1.7], [0.08, -1.5], [0.2, -1.0], [0.33, -0.3], [0.36, 0.4], [0.28, 1.0], [0.14, 1.35], [0, 1.5]], 12, (y, a) => Math.sin(a) > 0.3 ? w : g);
    fin([0, 0.28, 0.35], [0, 0.98, -0.12], [0, 0.3, -0.48], 0.05, g);
    fin([0, 0.0, -1.55], [0, 0.78, -2.18], [0, 0.05, -1.78], 0.035, g);
    fin([0, 0.0, -1.55], [0, -0.45, -2.02], [0, -0.03, -1.78], 0.035, g);
    for (const s of [1, -1]) tri(I4, [0.25 * s, -0.15, 0.55], [0.88 * s, -0.42, 0.02], [0.25 * s, -0.18, 0.15], g);
  });
  model('bobber', () => sphere(I4, 0.07, y => y > 0 ? [0.8, 0.05, 0.02] : C.white, 8));
  model('flare', () => sphere(I4, 0.5, [1, 0.12, 0.05], 8, 1));
  model('fire', () => {
    for (let k = 0; k < 6; k++) { const a = k / 6 * 2 * Math.PI; lathe(axisMat([Math.cos(a) * 0.75, 0, Math.sin(a) * 0.75], [0, 1.7, 0]), [[0.07, 0], [0.06, 1]], 6, C.drift); }
    for (let k = 0; k < 9; k++) { const a = k / 9 * 2 * Math.PI; sphere(T(Math.cos(a) * 1.0, 0.05, Math.sin(a) * 1.0), 0.16, [0.3, 0.29, 0.27], 5); }
  });
  model('flames', () => { lathe(I4, [[0, 0.1], [0.5, 0.3], [0.28, 1.2], [0, 2.0]], 10, [1, 0.42, 0.06], 1); lathe(I4, [[0, 0.1], [0.28, 0.4], [0.13, 1.0], [0, 1.45]], 8, [1, 0.78, 0.3], 1); });

  /* ---------------- cargo ship (used for the wreck and for passing ships) */
  model('ship', () => {
    const hbS = z => z > 40 ? 12 * Math.sqrt(Math.max(0, 1 - ((z - 40) / 35) ** 2)) : z < -70 ? 12 * (0.85 + 0.15 * (z + 75) / 5) : 12;
    const top = 6, botS = z => -8 + Math.max(0, z - 50) * 0.12;
    surf(I4, 60, 12, (u, v) => { const z = -75 + 150 * u, a = v * Math.PI, c = Math.cos(a), s = Math.sin(a); return [hbS(z) * Math.sign(c) * Math.pow(Math.abs(c), 0.3), top + (botS(z) - top) * Math.pow(s, 0.3), z]; },
      (u, v, p) => p[1] < 0.2 ? [0.3, 0.03, 0.02] : p[1] < 0.9 ? [0.6, 0.6, 0.58] : [0.02, 0.04, 0.09]);
    const ring = []; for (let i = 0; i <= 40; i++) { const z = -75 + 150 * i / 40; ring.push([hbS(z), z]); }
    for (let i = 0; i < 40; i++) quad(I4, [-ring[i][0], top, ring[i][1]], [ring[i][0], top, ring[i][1]], [ring[i + 1][0], top, ring[i + 1][1]], [-ring[i + 1][0], top, ring[i + 1][1]], [0.1, 0.15, 0.1]);
    quad(I4, [-hbS(-75), top, -75], [hbS(-75), top, -75], [hbS(-75) * 0.8, -8, -75], [-hbS(-75) * 0.8, -8, -75], [0.02, 0.04, 0.09]);
    box(T(0, 15, -62), 20, 18, 12, C.white);
    for (let f = 0; f < 5; f++) box(T(0, 9 + f * 3.4, -55.95), 18, 1.0, 0.1, [0.9, 0.7, 0.35], 1);
    box(T(0, 24.6, -57), 26, 1.2, 4, C.white);
    box(T(0, 28, -66), 5, 7, 4.5, [0.55, 0.08, 0.04]);
    box(T(0, 31.8, -66), 5.1, 1, 4.6, C.dark);
    const cr = mulberry32(5), pal = [[0.42, 0.05, 0.03], [0.04, 0.12, 0.34], [0.05, 0.24, 0.1], [0.68, 0.24, 0.02], [0.5, 0.5, 0.5], [0.03, 0.24, 0.27], [0.55, 0.45, 0.05]];
    for (let b = 0; b < 13; b++) {
      const z = -47 + b * 6.6, hw = Math.min(hbS(z + 3), hbS(z - 3)) - 1.5;
      for (let r = 0; r < 8; r++) {
        const x = -9.1 + r * 2.6; if (Math.abs(x) > hw) continue;
        const tiers = 1 + Math.floor(cr() * 3.4);
        for (let t = 0; t < tiers; t++) box(T(x, top + 1.3 + t * 2.6, z), 2.5, 2.5, 6.1, jit(pal[Math.floor(cr() * pal.length)], 0.25, cr));
      }
    }
    lathe(T(0, top, 60), [[0.3, 0], [0.2, 10]], 6, C.white);
    box(T(0, 16.2, 60), 0.6, 0.6, 0.6, [1, 1, 0.9], 1);
    box(T(0, 27, -60), 0.6, 0.6, 0.6, [1, 1, 0.9], 1);
    box(T(-13, 25.4, -57), 0.6, 0.6, 0.6, [1, 0.08, 0.04], 1);
    box(T(13, 25.4, -57), 0.6, 0.6, 0.6, [0.08, 1, 0.2], 1);
    box(T(0, 8, -75.4), 0.6, 0.6, 0.6, [1, 1, 0.9], 1);
  });

  /* ---------------- derelict yacht */
  model('yacht', () => {
    const hw = U => 2.3 * Math.pow(Math.max(0, 1 - Math.max(0, U) ** 2), 0.6) * (U < 0 ? 1 - 0.25 * U * U : 1);
    const keel = U => -1.1 + 0.6 * Math.max(0, U) ** 2;
    const sec = (U, a) => [hw(U) * Math.cos(a), 1.3 + (keel(U) - 1.3) * Math.pow(Math.sin(a), 0.5), U * 7];
    surf(I4, 30, 10, (u, v) => sec(u * 2 - 1, v * Math.PI), (u, v, p) => p[1] < 0.1 ? [0.06, 0.12, 0.25] : C.white);
    for (let i = 0; i < 20; i++) { const a = -1 + i / 10, b = -1 + (i + 1) / 10; quad(I4, [-hw(a), 1.3, a * 7], [hw(a), 1.3, a * 7], [hw(b), 1.3, b * 7], [-hw(b), 1.3, b * 7], [0.45, 0.3, 0.15]); }
    for (let j = 0; j < 10; j++) tri(I4, [0, 0.5, -7], sec(-1, j / 10 * Math.PI), sec(-1, (j + 1) / 10 * Math.PI), C.white);
    box(T(0, 1.9, -0.8), 2.6, 1.2, 4.8, C.white);
    box(T(0, 2.0, -0.8), 2.62, 0.35, 4.0, C.dark);
    lathe(M(T(0, 2.5, 1.0), m4.RZ(0.35)), [[0.1, 0], [0.08, 4.2], [0, 4.25]], 6, C.white);
  });

  /* ---------------- islands */
  function islandCol(I, x, z, h, sl) {
    const n = vnoiseJS(x * 0.05 + 10, z * 0.05);
    if (h < 0.25) return [0.3, 0.25, 0.16];
    if (h < 1.9) return mixc([0.38, 0.32, 0.21], [0.45, 0.38, 0.25], n);
    if (sl > 0.85 || h > I.H * 0.82 || (I.shack && n > 0.45)) return mixc([0.17, 0.16, 0.14], [0.27, 0.25, 0.22], n);
    return mixc([0.025, 0.07, 0.015], [0.06, 0.12, 0.025], n);
  }
  function palmTree(I, px, pz, rr) {
    (I.palmXZ ||= []).push([px, pz, I.coco > 0 && hash2(Math.round(px * 10), Math.round(pz * 10)) < 0.6]);
    (I.solids ||= []).push([px, pz, 0.45]);
    const by = islandHeight(I, px, pz) - 0.3, H = 6 + rr() * 5, lean = (rr() - 0.5) * 0.5 + 0.18, dir = rr() * 2 * Math.PI;
    const pts = []; for (let i = 0; i <= 6; i++) { const t = i / 6, off = lean * H * t * t; pts.push([px + Math.cos(dir) * off, by + H * t, pz + Math.sin(dir) * off]); }
    for (let i = 0; i < 6; i++) lathe(axisMat(pts[i], pts[i + 1]), [[0.22 - i * 0.012, 0], [0.21 - (i + 1) * 0.012, 1]], 6, C.trunk);
    const top = pts[6];
    for (let k = 0; k < 9; k++) {
      const ang = k / 9 * 2 * Math.PI + rr() * 0.4, dx = Math.cos(ang), dz = Math.sin(ang), L = 2.8 + rr() * 1.2, lc = jit(C.leaf, 0.4, rr);
      let prev = null;
      for (let j = 0; j <= 5; j++) {
        const t = j / 5, c = [top[0] + dx * L * t, top[1] + L * (0.35 * t - 0.8 * t * t), top[2] + dz * L * t];
        const w = 0.45 * Math.sin(Math.PI * Math.min(1, t * 1.1 + 0.06)), sd = [-dz * w, 0.12 * w, dx * w];
        const a = add3(c, sd), b = [c[0] - sd[0], c[1] + sd[1], c[2] - sd[2]];
        if (prev) quad(I4, prev[0], prev[1], b, a, lc);
        prev = [a, b];
      }
    }
    for (let k = 0; k < 3; k++) sphere(T(top[0] + Math.cos(k * 2.1) * 0.22, top[1] - 0.25, top[2] + Math.sin(k * 2.1) * 0.22), 0.14, [0.3, 0.2, 0.08], 5);
  }
  function buildIsland(I) {
    I.palmXZ = []; I.solids = [];
    const rr = mulberry32(I.seed * 977), Rm = I.R * 1.45, nr = 46, ns = 128, base = GB.p.length / 3;
    const H = (x, z) => islandHeight(I, x, z);
    const addV = (x, z) => {
      const h = H(x, z), hx = (H(x + 0.6, z) - H(x - 0.6, z)) / 1.2, hz = (H(x, z + 0.6) - H(x, z - 0.6)) / 1.2;
      vtx(I4, x, h, z, -hx, 1, -hz, islandCol(I, x, z, h, Math.hypot(hx, hz)), 0);
    };
    addV(0, 0);
    for (let i = 1; i <= nr; i++) { const r = Rm * i / nr; for (let j = 0; j < ns; j++) { const a = j / ns * 2 * Math.PI; addV(Math.cos(a) * r, Math.sin(a) * r); } }
    for (let j = 0; j < ns; j++) GB.i.push(base, base + 1 + (j + 1) % ns, base + 1 + j);
    for (let i = 0; i < nr - 1; i++) for (let j = 0; j < ns; j++) {
      const a = base + 1 + i * ns + j, b = base + 1 + i * ns + (j + 1) % ns, c = a + ns, d = b + ns;
      GB.i.push(a, b, c, b, d, c);
    }
    const land = (qmin, qmax) => { for (let k = 0; k < 40; k++) { const a = rr() * 2 * Math.PI, q = qmin + rr() * (qmax - qmin), r = islRf(I, a) * q, x = Math.cos(a) * r, z = Math.sin(a) * r; if (H(x, z) > 1.5) return [x, z]; } return [0, 0]; };
    for (let k = 0; k < I.palms; k++) { const [x, z] = land(0.25, 0.8); palmTree(I, x, z, rr); }
    for (let k = 0; k < I.bush; k++) {
      const [x, z] = land(0.1, 0.78), s = 0.8 + rr() * 1.8;
      sphere(M(T(x, H(x, z) + s * 0.25, z), m4.S(1, 0.6, 1)), s, jit([0.03, 0.09, 0.02], 0.5, rr), 6);
    }
    if (I.shack) {
      const a = -2.4, r = islRf(I, a) * 0.62, x = Math.cos(a) * r, z = Math.sin(a) * r, y = H(x, z);
      I.shackXZ = [x, z + 2.3]; I.solids.push([x, z, 1.9]);
      box(T(x, y + 1.1, z), 3.2, 2.4, 2.8, [0.34, 0.29, 0.23]);
      quad(I4, [x - 1.9, y + 2.2, z - 1.7], [x + 1.9, y + 2.2, z - 1.7], [x + 1.9, y + 3.1, z], [x - 1.9, y + 3.1, z], [0.32, 0.14, 0.07]);
      quad(I4, [x - 1.9, y + 2.2, z + 1.7], [x + 1.9, y + 2.2, z + 1.7], [x + 1.9, y + 3.1, z], [x - 1.9, y + 3.1, z], [0.32, 0.14, 0.07]);
      box(T(x, y + 0.9, z + 1.41), 0.9, 1.8, 0.04, C.dark);
    }
    if (I.lighthouse) {
      const a = -Math.PI / 2 - 0.1, r = islRf(I, a) * 0.8, x = Math.cos(a) * r, z = Math.sin(a) * r, y = H(x, z);
      I.lightC = [x, y + 13.6, z]; I.lightXZ = [x * (1 - 3.1 / r), z * (1 - 3.1 / r)]; I.solids.push([x, z, 2.5]);
      box(T(x * (1 - 2.2 / r), y + 1.0, z * (1 - 2.2 / r)), 1.1, 2.0, 1.1, C.dark);
      lathe(T(x, y - 0.5, z), [[2.4, 0], [2.0, 8], [1.95, 9.5], [1.8, 13], [1.6, 13.4], [0, 13.4]], 14, yy => yy > 8 && yy < 9.6 ? [0.5, 0.08, 0.05] : [0.68, 0.66, 0.6]);
    }
  }
  for (const I of ISLANDS) model('isl_' + I.id, () => buildIsland(I));
  initIslandPOIs();

  /* ---------------- on foot, and the places you find on the islands */
  model('w_torso', () => {
    box(T(0, 0.92, 0), 0.36, 0.2, 0.22, C.jeans);
    box(T(0, 1.2, 0), 0.38, 0.52, 0.22, C.shirt);
    box(T(0, 1.27, 0), 0.41, 0.36, 0.25, C.vest);
    box(T(0, 1.5, 0), 0.1, 0.08, 0.1, C.skin);
    sphere(T(0, 1.63, 0.01), 0.125, C.skin, 10);
    sphere(M(T(0, 1.68, -0.03), m4.S(1, 0.8, 1)), 0.13, C.hair, 10);
  });
  model('w_leg', () => { box(T(0, -0.44, 0), 0.13, 0.88, 0.14, C.jeans); box(T(0, -0.92, 0.05), 0.12, 0.07, 0.25, C.dark); });
  model('w_arm', () => { box(T(0, -0.3, 0), 0.09, 0.6, 0.09, C.shirt); box(T(0, -0.65, 0), 0.08, 0.1, 0.09, C.skin); });
  const OUTB = [0.04, 0.045, 0.05];
  model('outboard', () => {
    box(T(0, 0.12, -0.24), 0.34, 0.4, 0.44, OUTB);
    sphere(M(T(0, 0.34, -0.24), m4.S(1, 0.55, 1.3)), 0.2, [0.08, 0.08, 0.09], 8);
    box(T(0, 0.21, -0.47), 0.3, 0.06, 0.01, [0.6, 0.1, 0.05]);
    lathe(T(0, -0.92, -0.22), [[0.05, 0], [0.05, 1.0]], 8, [0.1, 0.1, 0.11]);
    sphere(M(T(0, -0.92, -0.22), m4.S(0.8, 0.8, 1.7)), 0.1, [0.1, 0.1, 0.11], 8);
    box(T(0, -0.92, -0.41), 0.03, 0.34, 0.06, [0.25, 0.25, 0.25]);
    box(T(0, 0.1, 0.22), 0.05, 0.05, 0.55, [0.15, 0.15, 0.16]);
  });
  model('dinghy', () => {
    const g = [0.16, 0.17, 0.18];
    for (const sg of [1, -1]) lathe(M(T(sg * 0.62, 0.22, -1.15), m4.RX(Math.PI / 2)), [[0, 0], [0.22, 0.06], [0.22, 2.0], [0.14, 2.35], [0, 2.45]], 10, g);
    box(T(0, 0.04, -0.15), 1.05, 0.06, 2.0, [0.1, 0.1, 0.11]);
    box(T(0, 0.28, -1.17), 1.2, 0.48, 0.06, [0.24, 0.24, 0.25]);
    box(T(0.62, 0.3, 0.9), 0.02, 0.08, 0.7, [0.85, 0.85, 0.82]);
  });
  model('skiff', () => {
    const hw = U => 1.05 * Math.pow(Math.max(0, 1 - Math.max(0, U) ** 2), 0.55);
    const sec = (U, a) => [hw(U) * Math.cos(a), 0.7 + (-0.45 + 0.3 * Math.max(0, U) ** 2 - 0.7) * Math.pow(Math.sin(a), 0.5), U * 2.8];
    surf(I4, 20, 8, (u, v) => sec(u * 2 - 1, v * Math.PI), (u, v) => (u > 0.55 && u < 0.7 && v < 0.4) ? C.dark : [0.32, 0.34, 0.35]);
    for (let j = 0; j < 8; j++) tri(I4, [0, 0.2, -2.8], sec(-1, j / 8 * Math.PI), sec(-1, (j + 1) / 8 * Math.PI), [0.32, 0.34, 0.35]);
    box(T(0, 0.45, -1.0), 0.7, 0.5, 0.6, [0.4, 0.42, 0.43]);
    for (let k = 0; k < 4; k++) {
      const z = -1.9 + k * 1.15, s = k % 2 ? 1 : -1, a = s * 0.35;
      const P = (x, zz) => [x * Math.cos(a) + zz * Math.sin(a), 0.82 + 0.12 * (1 - x * x), z - x * Math.sin(a) + zz * Math.cos(a)];
      for (let j = 0; j < 7; j++) { const x0 = -1.15 + j * 0.33, x1 = x0 + 0.33; quad(I4, P(x0, -0.05), P(x1, -0.05), P(x1 + 0.05, 0.55 - Math.abs(x1) * 0.2), P(x0 + 0.05, 0.55 - Math.abs(x0) * 0.2), jit([0.2, 0.17, 0.07], 0.3)); }
      lathe(axisMat(P(-1.3, 0), P(1.3, 0)), [[0.03, 0], [0.02, 1]], 4, [0.25, 0.2, 0.1]);
    }
  });
  model('cave', () => {
    const rc = [0.3, 0.27, 0.22];
    for (const [x, y, z, sx, sy, sz] of [[-2.2, 1.2, 0, 1.4, 1.8, 1.4], [2.2, 1.3, 0, 1.5, 1.9, 1.4], [0, 3.0, -0.2, 2.8, 1.2, 1.6], [-1.3, 0.4, 0.6, 1.0, 0.6, 0.8], [1.5, 0.5, 0.7, 0.9, 0.6, 0.8], [0, 1.6, -1.6, 2.8, 2.4, 1.4]])
      sphere(M(T(x, y, z), m4.S(sx, sy, sz)), 1, jit(rc, 0.3), 7);
    lathe(M(T(0, 1.25, 0.95), m4.RX(Math.PI / 2), m4.S(1.15, 1, 1.4)), [[0, 0], [1, 0]], 16, [0.005, 0.005, 0.005]);
  });
  model('campring', () => {
    for (let k = 0; k < 9; k++) { const a = k / 9 * 2 * Math.PI; sphere(T(Math.cos(a) * 0.7, 0.05, Math.sin(a) * 0.7), 0.15, [0.25, 0.24, 0.22], 5); }
    for (let k = 0; k < 3; k++) lathe(axisMat([Math.cos(k * 2.1) * 0.5, 0.06, Math.sin(k * 2.1) * 0.5], [-Math.cos(k * 2.1) * 0.3, 0.12, -Math.sin(k * 2.1) * 0.3]), [[0.06, 0], [0.05, 1]], 5, [0.04, 0.03, 0.03]);
    box(T(1.3, 0.14, 0.4), 0.24, 0.28, 0.2, [0.55, 0.42, 0.06]);
    box(T(1.3, 0.16, 0.51), 0.16, 0.16, 0.02, [0.7, 0.7, 0.65]);
    box(T(1.0, 0.02, -0.6), 0.2, 0.01, 0.14, [0.85, 0.84, 0.8]);
  });
  model('firepit', () => {
    for (let k = 0; k < 8; k++) { const a = k / 8 * 2 * Math.PI; sphere(M(T(Math.cos(a) * 0.65, 0.06, Math.sin(a) * 0.65), m4.S(1, 0.7, 1)), 0.16, jit([0.3, 0.28, 0.25], 0.3), 5); }
    lathe(axisMat([-1.0, 0.18, 1.3], [1.0, 0.18, 1.5]), [[0.2, 0], [0.18, 1]], 7, C.drift);
  });
  model('lifejacket', () => { box(T(0, 0.05, 0), 0.52, 0.1, 0.62, [0.85, 0.28, 0.02]); for (const z of [-0.15, 0.15]) box(T(0, 0.105, z), 0.52, 0.01, 0.05, C.white); box(T(0.12, 0.106, 0.25), 0.12, 0.01, 0.06, [0.9, 0.9, 0.86]); });
  model('spring', () => {
    lathe(T(0, 0.06, 0), [[0, 0], [2.0, 0]], 18, [0.03, 0.14, 0.16]);
    for (let k = 0; k < 11; k++) { const a = k / 11 * 2 * Math.PI; sphere(M(T(Math.cos(a) * 2.15, 0.12, Math.sin(a) * 2.15), m4.S(1, 0.6, 1)), 0.3 + 0.15 * (k % 3), [0.24, 0.23, 0.2], 6); }
  });
  model('woodpile', () => { for (let k = 0; k < 3; k++) lathe(axisMat([-0.9 + k * 0.2, 0.1 + k * 0.08, -0.5 + k * 0.5], [0.9 - k * 0.3, 0.12, 0.4 - k * 0.6]), [[0.11, 0], [0.09, 1]], 6, C.drift); });
  model('glint', () => sphere(I4, 0.05, [1, 0.9, 0.6], 6, 1));
  model('satchel', () => { box(I4, 0.46, 0.12, 0.34, [0.26, 0.13, 0.06]); box(T(0, 0.08, 0.05), 0.14, 0.04, 0.03, [0.6, 0.5, 0.2]); });
  model('liftbag', () => lathe(M(m4.RZ(-Math.PI / 2), T(0, -1.2, 0)), [[0, 0], [0.42, 0.1], [0.55, 0.4], [0.55, 2.0], [0.42, 2.3], [0, 2.4]], 12, [0.85, 0.62, 0.02]));
  model('chains', () => { for (const y of [-0.45, 0.35]) box(T(0, y, 3.16), 2.3, 0.07, 0.06, [0.12, 0.11, 0.1]); box(T(0, -0.05, 3.2), 0.22, 0.28, 0.1, [0.3, 0.26, 0.12]); });
  model('lamp_glow', () => sphere(I4, 0.9, [1, 0.93, 0.75], 10, 1));

  /* ---------------- upload */
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  [[GB.p, 3], [GB.n, 3], [GB.c, 4]].forEach(([d, n], i) => {
    const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(d), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, 0, 0);
  });
  const ib = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(GB.i), gl.STATIC_DRAW);
  gl.bindVertexArray(null);
  GB.p = GB.n = GB.c = GB.i = null;

  return { objVAO: vao, MODELS };
}
