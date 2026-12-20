import { pan } from '../bus/pan.js';
import { CURRENT, bearingVec } from '../data/constants.js';
import { FLOT, CONTAINERS, pickW, fmtLoot } from '../data/items.js';
import { ISLANDS } from '../data/islands.js';
import { S, has, addInv, boatR, contType, lootLeft, keepOffIslands, delayTip, toast, sfx } from './state.js';
import { goAshore, footInteract, foundClue } from './foot.js';

export function flotUpdate(dt) {
  const G = S.G, R = S.R, wv = bearingVec(G.weather.windB), W = R.wx.wind, B = G.boat;
  const dx = (CURRENT[0] + wv[0] * W * 0.01) * dt, dz = (CURRENT[1] + wv[1] * W * 0.01) * dt;
  for (const f of G.flot) { f.x += dx; f.z += dz; keepOffIslands(f, 1.5); }
  for (const c of G.cont) { if (c.sunk) continue; c.x += dx * 0.6; c.z += dz * 0.6; keepOffIslands(c, 4.5); }
  G.yacht.x += dx * 0.8; G.yacht.z += dz * 0.8; keepOffIslands(G.yacht, 7.5);
  for (const c of G.cont) {
    if (c.sunk || G.t < c.sinkAt) continue;
    if (!c.warned && Math.hypot(c.x - B.x, c.z - B.z) < 700) { c.warned = true; toast('A container is settling lower in the water. It will sink soon.', 'warn'); }
    if (G.t > c.sinkAt + 40) c.sunk = true;
  }
  G.flot = G.flot.filter(f => f.t === 'satchel' || (Math.abs(f.x - B.x) < 1800 && Math.abs(f.z - B.z) < 1800));
  R.spawnT -= dt;
  if (R.spawnT < 0) {
    R.spawnT = 14 + Math.random() * 22;
    const near = G.flot.filter(f => Math.hypot(f.x - B.x, f.z - B.z) < 350).length;
    if (near < 26) {
      const a = B.yaw + (Math.random() - 0.5) * 2.6, d = 120 + Math.random() * 150;
      const x = B.x + Math.sin(a) * d, z = B.z + Math.cos(a) * d;
      if (!ISLANDS.some(I => Math.hypot(x - I.x, z - I.z) < I.R * 1.2)) {
        G.flot.push({ id: G.nid++, t: pickW(Object.entries(FLOT).map(([k, f]) => [k, f.w])), x, z, yaw: Math.random() * 6.28 });
      }
    }
  }
}

export function findTarget() {
  const G = S.G, R = S.R, B = G.boat, br = boatR(), reach = has('grapple') ? 13 : 2.6;
  let best = null, bd = 1e9;
  for (const f of G.flot) { const d = Math.hypot(f.x - B.x, f.z - B.z) - br; if (d < reach && d < bd) { bd = d; best = { k: 'flot', o: f, d }; } }
  for (const c of G.cont) {
    if (c.sunk || (c.open && !lootLeft(c.loot))) continue;
    const d = Math.hypot(c.x - B.x, c.z - B.z) - br - 3;
    if (d < 3.5 && d - 2 < bd) { bd = d - 2; best = { k: 'cont', o: c, d }; }
  }
  if (!G.yacht.looted || lootLeft(G.yacht.loot)) { const d = Math.hypot(G.yacht.x - B.x, G.yacht.z - B.z) - br - 6; if (d < 5 && d - 2 < bd) best = { k: 'yacht', o: G.yacht, d }; }
  if (R.beached && !R.ashore) best = { k: 'isle', o: R.beached, d: 0 };
  return best;
}

export function targetText(t) {
  if (!t) return '';
  if (t.txt) return 'E: ' + t.txt;
  if (t.k === 'cont' && t.o.special && !t.o.open) return has('crowbar') ? 'E: Pry the chains off with the crowbar' : 'Chained shut. You need a crowbar.';
  if (t.k === 'flot') return (t.d > 2.6 ? 'E: Throw the hook at the ' : 'E: Grab the ') + FLOT[t.o.t].n.toLowerCase();
  if (t.k === 'cont') return t.o.open ? 'E: Search the ' + contType(t.o).toLowerCase() + ' container' : has('crowbar') ? 'E: Pry the doors open with the crowbar' : 'Hold E: Force the container doors';
  if (t.k === 'yacht') return 'E: Board the derelict yacht';
  if (t.k === 'isle') return 'E: Go ashore on ' + t.o.n;
  return '';
}

export function grab(f) {
  const G = S.G, loot = f.L || FLOT[f.t].loot();
  addInv(loot);
  G.flot = G.flot.filter(o => o !== f);
  G.sum.salv++;
  S.env.ripple.addImpulse(f.x, f.z, -0.3, 0.7);
  sfx('grab');
  if (f.t === 'satchel') { foundClue('satchel'); return; }
  toast('Salvaged: ' + (fmtLoot(loot) || 'nothing useful'));
  if (loot.fuel && !G.tips.fuel) { G.tips.fuel = 1; delayTip(() => toast(G.boat.motor ? 'Fuel for the outboard.' : 'Fuel! Useless without a motor. Keep it.'), 2200); }
  if (!G.tips.grab) { G.tips.grab = 1; delayTip(() => toast('Press I to open your pack. Everything you can make or build is listed there.'), 2500); }
}

export function interact() {
  const R = S.R, t = R.target;
  if (!t || R.over) return;
  if (R.ashore) { footInteract(t); return; }
  if (t.k === 'flot') grab(t.o);
  else if (t.k === 'cont') {
    if (t.o.open) pan.pub('ui.loot.open', { kind: 'cont', o: t.o });
    else if (t.o.special && !has('crowbar')) toast('Heavy chains hold these doors shut. A crowbar would do it.');
    else if (!R.forcing) R.forcing = { c: t.o, p: 0, need: has('crowbar') ? 1.0 : 4.5 };
  }
  else if (t.k === 'yacht') pan.pub('ui.loot.open', { kind: 'yacht', o: t.o });
  else if (t.k === 'isle') goAshore(t.o);
}

export function forcingUpdate(dt) {
  const R = S.R, F = R.forcing;
  if (!F) return;
  if (!R.target || R.target.o !== F.c || !(R.keys.has('e') || has('crowbar'))) { R.forcing = null; return; }
  F.p += dt;
  if (F.p >= F.need) {
    R.forcing = null;
    const c = F.c;
    c.open = true;
    sfx('creak');
    if (c.special) {
      c.loot = { fuel: 1, rope: 2, foam: 2 };
      foundClue('container', () => pan.pub('ui.loot.open', { kind: 'cont', o: c }));
      return;
    }
    const def = CONTAINERS[c.ti];
    c.loot = { ...def.fixed };
    for (const [k, n] of def.extra) if (Math.random() < 0.55) c.loot[k] = (c.loot[k] || 0) + n;
    pan.pub('ui.loot.open', { kind: 'cont', o: c });
  }
}
