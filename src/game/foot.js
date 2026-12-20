import { pan } from '../bus/pan.js';
import { FOOT, outwardYaw, dayOf, hourOf } from '../data/constants.js';
import { SHACK_LOOT, T_BEACH, roll, fmtLoot } from '../data/items.js';
import { islRf, terrainAt, fireSpot } from '../data/islands.js';
import { adiff } from '../math/mat4.js';
import { S, COARSE, has, hasClue, addInv, delayTip, toast, sfx } from './state.js';
import { passTime } from './survival.js';
import { endGame } from './world.js';

export function foundClue(id, after) {
  if (hasClue(id)) { if (after) after(); return; }
  S.G.clues.push(id);
  sfx('clue');
  pan.pub('ui.clue.show', { id, after });
}

export function goAshore(I) {
  const G = S.G, R = S.R, B = G.boat, s = G.isl[I.id], cam = S.env.renderer.cam;
  const a = Math.atan2(B.z - I.z, B.x - I.x), rf = islRf(I, a);
  B.x = I.x + Math.cos(a) * (rf + 1.2); B.z = I.z + Math.sin(a) * (rf + 1.2);
  const dx = -Math.cos(a), dz = -Math.sin(a);
  let x = B.x, z = B.z;
  for (let i = 0; i < 120 && terrainAt(I, x, z) < 0.35; i++) { x += dx * 0.5; z += dz * 0.5; }
  R.ashore = I; R.engine = false; B.v = 0;
  R.foot = { x, z, y: terrainAt(I, x, z), yaw: Math.atan2(dx, dz), ph: 0, moving: 0 };
  cam.dist = 7; cam.pitch = 0.3; cam.yaw = R.foot.yaw + Math.PI; cam.user = 0;
  if (!s.visited) { s.visited = true; G.sum.islands++; toast('You haul the boat onto the sand and step ashore on ' + I.n + '.'); }
  if (!G.tips.foot) {
    G.tips.foot = 1;
    delayTip(() => toast((COARSE ? 'Use the pad to walk.' : 'Walk with W A S D and run with Shift.') + ' Shake palms, gather driftwood, dig where the sand glints. Every island has a ring of stones on its north shore where you can make camp.'), 2500);
  }
  sfx('splash');
}

export function boardBoat() {
  const R = S.R, I = R.ashore; if (!I) return;
  const B = S.G.boat, cam = S.env.renderer.cam, a = Math.atan2(B.z - I.z, B.x - I.x);
  B.yaw = outwardYaw(a);
  B.x = I.x + Math.cos(a) * (islRf(I, a) + 6); B.z = I.z + Math.sin(a) * (islRf(I, a) + 6);
  R.ashore = null; R.foot = null; R.place = null;
  pan.pub('ui.place.close');
  cam.dist = 15; cam.pitch = 0.24; cam.yaw = B.yaw + Math.PI; cam.user = 0;
  sfx('splash');
}

export function solidsPush(I, x, z) {
  for (const [sx, sz, r] of I.solids) {
    const dx = x - (I.x + sx), dz = z - (I.z + sz), d = Math.hypot(dx, dz);
    if (d < r && d > 1e-4) { x = I.x + sx + dx / d * r; z = I.z + sz + dz / d * r; }
  }
  return [x, z];
}

export function footUpdate(dt) {
  const R = S.R, F = R.foot, I = R.ashore, k = R.keys, st = S.G.stats, cam = S.env.renderer.cam;
  const f = [-Math.sin(cam.yaw), -Math.cos(cam.yaw)], r = [-f[1], f[0]];
  let mx = 0, mz = 0;
  if (k.has('w') || k.has('arrowup')) { mx += f[0]; mz += f[1]; }
  if (k.has('s') || k.has('arrowdown')) { mx -= f[0]; mz -= f[1]; }
  if (k.has('d') || k.has('arrowright')) { mx += r[0]; mz += r[1]; }
  if (k.has('a') || k.has('arrowleft')) { mx -= r[0]; mz -= r[1]; }
  const l = Math.hypot(mx, mz);
  F.moving = 0;
  F.fwd = (k.has('w') || k.has('arrowup')) && !['a', 'd', 'arrowleft', 'arrowright', 's', 'arrowdown'].some(q => k.has(q));
  if (l > 0) {
    mx /= l; mz /= l;
    const run = k.has('shift') && st.sta > 5, sp = run ? FOOT.run : FOOT.walk;
    if (run) st.sta = Math.max(0, st.sta - 7 * dt);
    const nx = F.x + mx * sp * dt, nz = F.z + mz * sp * dt, h0 = terrainAt(I, F.x, F.z), h1 = terrainAt(I, nx, nz);
    if (h1 > -0.4 && h1 - h0 < sp * dt * 1.3 + 0.04) {
      [F.x, F.z] = solidsPush(I, nx, nz);
      F.moving = run ? 2 : 1;
      F.ph += dt * (run ? 11 : 7.5);
    } else if (h1 <= -0.4 && !R.warned.wade) { R.warned.wade = 1; toast('The water gets deep here. Your boat is the way off this island.'); }
    F.yaw += adiff(Math.atan2(mx, mz), F.yaw) * Math.min(1, dt * 12);
  }
  if (!F.moving) st.sta = Math.min(100, st.sta + 6 * dt);
  F.y = Math.max(terrainAt(I, F.x, F.z), -0.4);
  if (R.place && Math.hypot(F.x - R.place.x, F.z - R.place.z) > 4) { R.place = null; pan.pub('ui.place.close'); }
  if (F.moving && F.y < 0.05 && Math.random() < dt * 5) S.env.ripple.addImpulse(F.x, F.z, -0.06, 0.6);
}

export function footTargets() {
  const G = S.G, R = S.R, F = R.foot, I = R.ashore, s = G.isl[I.id], day = dayOf(G.t);
  let best = null, bd = 1e9;
  const test = (d, t) => { if (d < bd) { bd = d; best = t; } };
  const dist = (lx, lz) => Math.hypot(I.x + lx - F.x, I.z + lz - F.z);
  const db = Math.hypot(G.boat.x - F.x, G.boat.z - F.z);
  if (db < 4.5) test(db - 1.5, { k: 'board', txt: 'Board your boat' });
  for (const p of I.pois) {
    const d = dist(p.lx, p.lz);
    if (d > 3) continue;
    if (!p.always && hasClue(p.id)) continue;
    test(d - 0.5, { k: 'poi', p, txt: p.p });
  }
  I.palmXZ.forEach((pp, i) => { if (!pp[2] || (s.used['p' + i] || 0) >= day) return; const d = dist(pp[0], pp[1]); if (d < 2.2) test(d + 0.3, { k: 'palm', i, txt: 'Shake the palm for coconuts' }); });
  I.piles.forEach((pp, i) => { if ((s.used['w' + i] || 0) >= day) return; const d = dist(pp[0], pp[1]); if (d < 2.6) test(d, { k: 'pile', i, txt: 'Gather the driftwood' }); });
  I.glints.forEach((pp, i) => { if ((s.used['g' + i] || -9) + 2 > day) return; const d = dist(pp[0], pp[1]); if (d < 2.2) test(d, { k: 'glint', i, txt: 'Dig where something glints in the sand' }); });
  const fs = fireSpot(I), dfs = dist(fs[0], fs[1]);
  if (dfs < 3.2) test(dfs, { k: 'camp', txt: s.fire ? (s.lit > G.t ? 'Tend the signal fire' : 'Use your camp') : 'Make camp here' });
  return best;
}

export function poiAction(p) {
  const G = S.G;
  if (p.id === 'spring') {
    G.stats.water = 100;
    const b = G.inv.bottle || 0;
    if (b) { G.inv.bottle = 0; addInv({ water: b }); }
    toast('You drink until you can\'t' + (b ? ', and refill ' + b + ' bottle' + (b > 1 ? 's' : '') : '') + '.'); sfx('grab');
    return;
  }
  if (p.id === 'lighthouse') { foundClue('lighthouse', () => pan.pub('ui.place.open', { kind: 'light' })); return; }
  const loot = { dinghy: { outboard: 1 }, shack: SHACK_LOOT, skiff: { fuel: 2 }, cave: { water: 2, ration: 1, bandage: 1 } }[p.id];
  if (loot) { addInv(loot); toast('You take: ' + fmtLoot(loot)); }
  foundClue(p.id);
  if (p.id === 'dinghy') delayTip(() => toast('An outboard motor! Mount it from your Pack with a length of rope, then press R to start it. It runs on fuel.'), 1500);
}

export function footInteract(t) {
  const G = S.G, I = S.R.ashore, s = G.isl[I.id], day = dayOf(G.t);
  if (t.k === 'board') boardBoat();
  else if (t.k === 'palm') { const n = Math.random() < 0.4 ? 2 : 1; addInv({ coconut: n }); s.used['p' + t.i] = day; toast('You shake down ' + n + ' coconut' + (n > 1 ? 's' : '') + '.'); sfx('grab'); }
  else if (t.k === 'pile') { const o = { wood: 2, rope: Math.random() < 0.15 ? 1 : 0 }; addInv(o); s.used['w' + t.i] = day; toast('Gathered: ' + fmtLoot(o)); sfx('grab'); }
  else if (t.k === 'glint') { const o = roll(T_BEACH, Math.random() < 0.35 ? 2 : 1); addInv(o); s.used['g' + t.i] = day; toast('You dig up: ' + fmtLoot(o)); sfx('grab'); }
  else if (t.k === 'camp') pan.pub('ui.place.open', { kind: 'camp' });
  else if (t.k === 'poi') poiAction(t.p);
}

export function placeActions(kind) {
  const G = S.G, I = S.R.ashore, s = G.isl[I.id], h = hourOf(G.t), night = h >= 19 || h < 5, canLight = has('lighter') || has('flare');
  const L = [];
  if (kind === 'light') {
    L.push({ n: G.lh.gen ? 'The generator is running' : 'Fuel the generator', d: G.lh.gen ? 'The lamp above turns again for the first time in thirty years.' : 'Takes two cans of fuel.', ok: !G.lh.gen && (G.inv.fuel || 0) >= 2, hrs: 0, f: () => { G.inv.fuel -= 2; G.lh.gen = true; return 'The generator coughs, then roars. High above, the old lamp flickers and begins to turn.'; } });
    L.push({ n: 'Radio for help', d: G.lh.gen ? 'Call the coast guard on the long-range set.' : 'The radio is dead without the generator.', ok: G.lh.gen, hrs: 0, end: true, f: () => { endGame('radio'); return ''; } });
    return L;
  }
  if (!s.fire) L.push({ n: 'Build a signal fire', d: 'Two hours and 6 wood. Ships see a lit fire from 2 km by day, 3 km at night.', ok: (G.inv.wood || 0) >= 6, hrs: 2, f: () => { G.inv.wood -= 6; s.fire = true; return 'A tall pyre of driftwood stands ready on the point.'; } });
  else L.push({ n: s.lit > G.t ? 'The signal fire is burning' : 'Light the signal fire', d: s.lit > G.t ? 'It will burn for another ' + Math.ceil((s.lit - G.t) / 60) + ' hours.' : 'Burns for 4 hours. Takes 2 wood and a lighter, or a flare.', ok: s.lit <= G.t && canLight && (G.inv.wood || 0) >= 2, hrs: 0, f: () => { G.inv.wood -= 2; if (!has('lighter')) G.inv.flare--; s.lit = G.t + 240; return 'The fire roars up. Its smoke and glow will carry for kilometres.'; } });
  if (s.fire) L.push({ n: 'Grill fish', d: 'Cook raw fish and shark steaks over the fire.', ok: (has('fish') || has('sharkmeat')) && (has('lighter') || s.lit > G.t), hrs: 0.5, f: () => { const n = (G.inv.fish || 0) + (G.inv.sharkmeat || 0); G.inv.fish = 0; G.inv.sharkmeat = 0; addInv({ cooked: n }); return 'You grill ' + n + ' portion' + (n > 1 ? 's' : '') + ' of fish.'; } });
  L.push({ n: 'Rest in the shade', d: 'Two hours. Restores your strength.', ok: true, hrs: 2, f: () => { G.stats.sta = 100; G.stats.hp = Math.min(100, G.stats.hp + 5); return 'You doze in the shade.'; } });
  if (night) L.push({ n: 'Sleep until dawn', d: 'Pass the night safely on land.', ok: true, hrs: (24 + 6 - h) % 24, f: () => { G.stats.sta = 100; return 'You wake stiff and salt-crusted as the sky pales.'; } });
  return L;
}

export function placeDo(kind, index) {
  const a = placeActions(kind)[index];
  if (!a || !a.ok) return;
  passTime(a.hrs, true);
  if (S.R.over) return;
  const msg = a.f();
  if (S.R.over) return;
  if (msg) toast(msg);
  sfx('grab');
  pan.pub('ui.place.open', { kind });
}
