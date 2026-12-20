import { pan } from '../bus/pan.js';
import { CONTAINERS } from '../data/items.js';
import { ISLANDS, islRf } from '../data/islands.js';

export const COARSE = matchMedia('(pointer: coarse)').matches;

export const S = {
  G: null,
  R: {
    playing: false, over: false, time: 0, simT: 0,
    sun: [0, 1, 0], sunE: [0, 0, 0], moon: [0, -1, 0], moonE: [0, 0, 0],
    exposure: 1, night: 0, cel: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], bstar: new Float32Array(96),
    wx: { wind: 7, chop: 0.9, foam: 0.8, cloud: 0.3, rain: 0 }, cloudOff: [0, 0],
    keys: new Set(), rowPhase: 0, rowing: 0, tired: false, prevC: 1,
    target: null, forcing: null, beached: null, ashore: null, foot: null, place: null,
    engine: false, throttle: 0,
    shark: null, fish: { st: 'idle', t: 0, off: [0, 0] },
    flares: [], ship: null, rescue: null, pendingSignal: null,
    strikeCD: 0, shake: 0, flash: 0, thunder: [], fspots: [],
    spawnT: 8, saveT: 0, trackT: 0, lastDay: 1, warned: {}, skyAll: true, mirrorT: 0
  },
  // Synchronous UI mirror kept updated by the modal controller so the 60fps loop stays fast
  ui: { activeModal: null, placeOpen: false },
  // Runtime engine hooks populated by main.js
  env: { ocean: null, ripple: null, sky: null, renderer: null }
};

export const anyModal = () => S.ui.activeModal !== null;

export const has = k => (S.G.inv[k] || 0) > 0;
export const hasClue = id => S.G.clues.includes(id);
export function addInv(o) { for (const k in o) if (o[k] > 0) S.G.inv[k] = (S.G.inv[k] || 0) + o[k]; }

export const boatR = () => 2.6 + (S.G.boat.sec > 0 ? 1.9 : 0);
export const boatSpan = () => 2.2 + 0.4 * S.G.boat.sec;

export function toBoatWorld(lx, lz) {
  const B = S.G.boat, c = Math.cos(B.yaw), s = Math.sin(B.yaw);
  return [B.x + lx * c + lz * s, B.z - lx * s + lz * c];
}

export function foamSpot(x, z, r, k) {
  S.R.fspots.push([x, z, r, k]);
  if (S.R.fspots.length > 8) S.R.fspots.shift();
}

export const contType = c => c.special ? 'HSTU 418-7' : CONTAINERS[c.ti].type;
export const lootLeft = o => !!o && Object.values(o).some(n => n > 0);
export const contSink = c => c.sunk ? 1 : S.G.t < c.sinkAt ? 0 : (S.G.t - c.sinkAt) / 40;

export function keepOffIslands(o, pad) {
  for (const I of ISLANDS) {
    const rx = o.x - I.x, rz = o.z - I.z, d = Math.hypot(rx, rz);
    if (d > I.R * 1.2 + pad) continue;
    const lim = islRf(I, Math.atan2(rz, rx)) + pad;
    if (d < lim) {
      const inv = d > 1e-4 ? lim / d : 0;
      o.x = I.x + (d > 1e-4 ? rx * inv : lim);
      o.z = I.z + (d > 1e-4 ? rz * inv : 0);
    }
  }
}

const tipTimers = [];
export function delayTip(fn, ms) {
  const id = setTimeout(() => {
    const i = tipTimers.indexOf(id);
    if (i >= 0) tipTimers.splice(i, 1);
    if (S.R.playing && !S.R.over) fn();
  }, ms);
  tipTimers.push(id);
}
export function clearTips() {
  while (tipTimers.length) clearTimeout(tipTimers.pop());
}

export function cluePlace(id) {
  if (id === 'container') { const c = S.G.cont.find(q => q.special); return c ? [c.x, c.z, 'Container 418-7?'] : null; }
  if (id === 'yacht') return [S.G.yacht.x, S.G.yacht.z, 'Yacht'];
  for (const I of ISLANDS) for (const p of I.pois) if (p.id === id) return [p.wx, p.wz, null];
  return null;
}

export function toast(msg, kind) {
  pan.pub('ui.toast', { msg, kind });
}

export function sfx(name) {
  pan.pub('sfx.play', { name });
}
