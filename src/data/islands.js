import { vnoiseJS, mulberry32 } from '../math/noise.js';
import { outwardYaw } from './constants.js';

// islands: position in metres, beach radius R, peak height H. Shoreline wobbles with angle (see islRf).
export const ISLANDS = [
  { id: 'gull', n: 'Gull Cay', x: 322, z: -270, R: 62, H: 9, seed: 3, palms: 11, bush: 14, coco: 6, wood: 6, search: 3, d: 'A low sandbar with a ring of palms. Seabirds wheel overhead.' },
  { id: 'palmera', n: 'Palmera Island', x: 1690, z: 615, R: 170, H: 48, seed: 7, palms: 34, bush: 60, coco: 20, wood: 20, search: 6, spring: true, d: 'A green, hilly island. A thread of fresh water runs down from the hills.' },
  { id: 'hermit', n: 'Hermit Rock', x: -1315, z: 479, R: 55, H: 24, seed: 11, palms: 4, bush: 10, coco: 0, wood: 3, search: 4, shack: true, d: 'A rocky islet. A weathered fishing shack leans against the rocks.' },
  { id: 'longkey', n: 'Long Key', x: 1094, z: -3007, R: 150, H: 16, seed: 19, palms: 26, bush: 40, coco: 10, wood: 12, search: 5, lighthouse: true, d: 'A low key close to the shipping lane. The stump of an old lighthouse stands at its northern tip.' }
];

// places on the islands: angle (radians, x/z plane) and fraction of the shoreline radius
export const POIS = {
  gull: [{ id: 'gullcamp', a: 2.05, q: 0.55, m: 'campring', p: 'Search the cold campfire' }],
  hermit: [{ id: 'dinghy', a: -0.3, q: 0.93, m: 'dinghy', p: 'Search the dinghy' }, { id: 'shack', p: 'Search the fishing shack', at: 'shack' }],
  palmera: [{ id: 'skiff', a: 1.95, q: 0.94, m: 'skiff', p: 'Search the grey skiff' }, { id: 'cave', a: -1.45, q: 0.38, m: 'cave', p: 'Enter the cave' }, { id: 'spring', a: -1.12, q: 0.52, m: 'spring', p: 'Drink from the spring', always: true }],
  longkey: [{ id: 'lifejacket', a: 1.5, q: 0.93, m: 'lifejacket', p: 'Look at the life jacket' }, { id: 'lighthouse', p: 'Enter the lighthouse', at: 'light', always: true }]
};

export function islRf(I, th) {
  return I.R * (1 + 0.05 * Math.sin(th * 3 + I.seed) + 0.03 * Math.sin(th * 5 + I.seed * 2.1) + 0.02 * Math.sin(th * 9 + I.seed));
}

export function islandHeight(I, x, z) {
  const r = Math.hypot(x, z), Rf = islRf(I, Math.atan2(z, x)), q = r / Rf;
  if (q < 0.82) {
    const t = 1 - q / 0.82;
    return 1.4 + I.H * Math.pow(t, 1.6) * (0.7 + 0.6 * vnoiseJS(x * 0.02 + I.seed, z * 0.02)) + vnoiseJS(x * 0.09, z * 0.09) * 1.4 * t;
  }
  if (q < 1) return 1.4 * (1 - (q - 0.82) / 0.18);
  return Math.max(-(q - 1) * Rf * 0.25, -12);
}

export const terrainAt = (I, x, z) => islandHeight(I, x - I.x, z - I.z);

export const fireSpot = I => {
  const th = -Math.PI / 2 + 0.25, r = islRf(I, th) * 0.86;
  return [Math.cos(th) * r, Math.sin(th) * r];
};

// Populates POIs, driftwood piles, beach glints, and POI solids after island geometry sets shackXZ/lightXZ
export function initIslandPOIs() {
  for (const I of ISLANDS) {
    const rr = mulberry32(I.seed * 31 + 7);
    const at = (a, q) => { const r = islRf(I, a) * q; return [Math.cos(a) * r, Math.sin(a) * r]; };
    const beach = a => {
      for (const q of [0.9, 0.87, 0.93, 0.84, 0.95]) {
        const p = at(a, q), h = islandHeight(I, p[0], p[1]);
        if (h > 0.3 && h < 1.6) return p;
      }
      return null;
    };
    I.pois = (POIS[I.id] || []).map(d => {
      let p, yaw = 0;
      if (d.at === 'shack') p = I.shackXZ;
      else if (d.at === 'light') p = I.lightXZ;
      else { p = at(d.a, d.q); yaw = outwardYaw(d.a); }
      return { ...d, lx: p[0], lz: p[1], wx: I.x + p[0], wz: I.z + p[1], wy: islandHeight(I, p[0], p[1]), yaw };
    });
    const n = Math.max(3, Math.round(I.R / 20));
    I.piles = []; I.glints = [];
    for (let k = 0; k < n; k++) { const p = beach(k / n * 2 * Math.PI + rr() * 0.8); if (p) I.piles.push([p[0], p[1], rr() * 6.28]); }
    for (let k = 0; k < n; k++) { const p = beach((k + 0.5) / n * 2 * Math.PI + rr() * 0.6); if (p) I.glints.push(p); }
    I.solids ||= [];
    for (const q of I.pois) if (q.m === 'dinghy' || q.m === 'skiff') I.solids.push([q.lx, q.lz, q.m === 'skiff' ? 1.6 : 1.1]);
    for (const q of I.pois) if (q.m === 'cave') I.solids.push([q.lx - Math.sin(q.yaw) * 1.6, q.lz - Math.cos(q.yaw) * 1.6, 1.6]);
  }
}
