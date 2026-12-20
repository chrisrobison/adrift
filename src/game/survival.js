import { TIME_SCALE, dayOf, hourOf } from '../data/constants.js';
import { ITEMS } from '../data/items.js';
import { RAFT_SLOTS } from '../data/recipes.js';
import { ISLANDS, fireSpot } from '../data/islands.js';
import { clamp, rad, sstep } from '../math/mat4.js';
import { celestial } from '../math/celestial.js';
import { S, COARSE, has, addInv, toast, sfx } from './state.js';
import { saveGame } from './save.js';
import { gameOver } from './world.js';
import { startRescue } from './ships.js';

export function hurt(a, cause) {
  S.G.stats.hp -= a;
  if (S.G.stats.hp <= 0 && !S.R.over) gameOver(cause);
}

export function passTime(hours, shade) {
  if (hours <= 0) return;
  const G = S.G, R = S.R, st = G.stats, t0 = G.t;
  let actualHours = hours, fireRescue = false;
  if (R.ship && !R.ship.teaser && !R.rescue) {
    const x0 = R.ship.x, vx = Math.sin(R.ship.yaw) * R.ship.sp, x1 = x0 + vx * hours * 60 / TIME_SCALE;
    let bestU = 2;
    for (const I of ISLANDS) {
      const s = G.isl[I.id];
      if (s.lit <= t0 || Math.hypot(G.boat.x - I.x, G.boat.z - I.z) >= I.R + 400) continue;
      const fs = fireSpot(I), fx = I.x + fs[0], fz = I.z + fs[1];
      const u = clamp((fx - x0) / ((x1 - x0) || 1), 0, 1);
      const tAt = t0 + u * hours * 60;
      if (s.lit <= tAt) continue;
      const nightAt = sstep(0.08, -0.12, celestial(rad((hourOf(tAt) - 12) * 15), 0)[1]);
      if (Math.hypot(x0 + (x1 - x0) * u - fx, R.ship.z - fz) < (nightAt > 0.5 ? 3000 : 2000) && u < bestU) bestU = u;
    }
    if (bestU <= 1) { actualHours = hours * bestU; R.ship.x = x0 + (x1 - x0) * bestU; fireRescue = true; }
    else R.ship.x = x1;
  } else if (R.ship && !R.rescue) {
    R.ship.x += Math.sin(R.ship.yaw) * R.ship.sp * hours * 60 / TIME_SCALE;
  }
  st.water -= 4.2 * actualHours * (shade ? 0.8 : 1); st.food -= 2.2 * actualHours;
  if (st.water < 0) { hurt(-st.water * 1.6, 'thirst'); st.water = 0; }
  if (st.food < 0) { hurt(-st.food * 1.4, 'hunger'); st.food = 0; }
  if (st.water > 45 && st.food > 45) st.hp = Math.min(100, st.hp + 1.6 * actualHours);
  if (G.boat.still && actualHours > 0) {
    const steps = Math.max(1, Math.ceil(actualHours * 4)), dh = actualHours / steps;
    let sunHrs = 0;
    for (let i = 0; i < steps; i++) {
      const h = hourOf(t0 + (i + 0.5) * dh * 60);
      if (celestial(rad((h - 12) * 15), 0)[1] > 0.08) sunHrs += dh;
    }
    G.boat.sw = Math.min(3, G.boat.sw + sunHrs / 3);
  }
  G.t = t0 + actualHours * 60;
  R.skyAll = true;
  if (fireRescue && !R.over) startRescue('Someone on the bridge has seen your signal fire.');
}

export function survival(dt) {
  const G = S.G, R = S.R, st = G.stats, gh = dt * TIME_SCALE / 60, sunUp = R.sun[1] > 0.08;
  const shade = G.boat.canopy || R.ashore;
  const wr = 4.2 * (sunUp && !shade ? 1.35 : 1) * (R.rowing === 2 ? 1.5 : R.rowing ? 1.2 : 1) * (R.ashore ? 0.8 : 1);
  st.water = Math.max(0, st.water - wr * gh);
  st.food = Math.max(0, st.food - 2.2 * gh * (R.rowing ? 1.15 : 1));
  if (st.water <= 0) hurt(7 * gh, 'thirst');
  if (st.food <= 0) hurt(3 * gh, 'hunger');
  if (st.water > 45 && st.food > 45) st.hp = Math.min(100, st.hp + 1.6 * gh);
  if (G.boat.collector && R.wx.rain > 0.1) G.boat.cw = Math.min(4, G.boat.cw + R.wx.rain * dt * 0.05);
  if (G.boat.still && sunUp) G.boat.sw = Math.min(3, G.boat.sw + gh / 3);
  const warn = (k, cond, msg) => { if (cond && !R.warned[k]) { R.warned[k] = 1; toast(msg, 'warn'); } if (!cond) R.warned[k] = 0; };
  warn('water', st.water < 22, 'Your lips are cracking. You need water soon.');
  warn('food', st.food < 18, 'Hunger gnaws at you. Eat something.');
  warn('hp', st.hp < 30, 'You are getting weak. Drink, eat, and patch yourself up.');
}

export function useItem(k) {
  const it = ITEMS[k];
  if (!it?.use || !has(k) || S.R.over) return;
  const st = S.G.stats;
  S.G.inv[k]--;
  if (it.use.water) st.water = Math.min(100, st.water + it.use.water);
  if (it.use.food) st.food = Math.min(100, st.food + it.use.food);
  if (it.use.hp) st.hp = Math.min(100, st.hp + it.use.hp);
  if (it.ret) addInv({ [it.ret]: 1 });
  sfx('grab');
}

export function drinkStore(k) {
  const B = S.G.boat, key = k === 'collector' ? 'cw' : 'sw';
  if (B[key] < 1) return;
  B[key] -= 1;
  S.G.stats.water = Math.min(100, S.G.stats.water + 30);
  sfx('grab');
}

export function canCraft(r) {
  const G = S.G;
  for (const k in r.need) if ((G.inv[k] || 0) < r.need[k]) return false;
  for (const k of r.tools || []) if (!has(k)) return false;
  if (r.one && has(r.one)) return false;
  if (r.build === 'raft' && G.boat.sec >= RAFT_SLOTS.length) return false;
  if (r.build && r.build !== 'raft' && r.build !== 'patch' && G.boat[r.build]) return false;
  if (r.build === 'patch' && G.stats.hull >= 100) return false;
  return true;
}

export function craft(r) {
  if (!r || !canCraft(r)) return;
  const G = S.G;
  for (const k in r.need) G.inv[k] -= r.need[k];
  if (r.out) addInv(r.out);
  if (r.build === 'raft') G.boat.sec++;
  else if (r.build === 'patch') G.stats.hull = Math.min(100, G.stats.hull + 40);
  else if (r.build) G.boat[r.build] = true;
  G.sum.crafted++;
  sfx('craft');
  toast((r.build && r.build !== 'patch' ? 'Built: ' : 'Made: ') + r.n + (r.build === 'raft' ? ' (' + G.boat.sec + ' of ' + RAFT_SLOTS.length + ')' : ''));
  if (r.id === 'compass') toast('The needle swings and settles. A heading strip now shows which way you face.');
  if (r.id === 'motor') toast('The outboard is clamped to the stern. Press R to start it.');
}

export function events(dt) {
  const G = S.G, R = S.R, day = dayOf(G.t), h = hourOf(G.t);
  if (day !== R.lastDay) {
    R.lastDay = day;
    toast('Day ' + day + '.');
  }
  if (!G.tips.start && G.wreckT > 4) { G.tips.start = 1; toast(COARSE ? 'Hold Row to row, Left and Right to steer. Tap Grab to pull debris aboard.' : 'Row with W, steer with A and D. Pull debris aboard with E.'); }
  if (!G.tips.chart && G.wreckT > 40) { G.tips.chart = 1; toast('Your chart (M) shows where you are, not which way you face. The sun rose in the east.'); }
  if (!G.tips.cont && G.cont.some(c => Math.hypot(c.x - G.boat.x, c.z - G.boat.z) < 40)) { G.tips.cont = 1; toast('Shipping containers stay afloat only for so long. Force one open before it sinks.'); }
  if (!G.tips.night && R.sun[1] < -0.06) { G.tips.night = 1; toast('Night. Find the Big Dipper. The two stars at the end of its bowl point to Polaris, due north.'); }
  if (!G.tips.noon && h > 11.8 && h < 12.5 && day === 1) { G.tips.noon = 1; toast('Midday. The sun now stands due south of you.'); }
  if (!G.tips.island && G.wreckT > 200 && !G.sum.islands) { G.tips.island = 1; toast('Gull Cay lies a little under half a kilometre north-east of the wreck. Check your chart.'); }
  R.strikeCD = Math.max(0, R.strikeCD - dt);
  R.shake = Math.max(0, R.shake - dt * 1.5);
  R.mirrorT = Math.max(0, R.mirrorT - dt);
  for (const f of R.fspots) f[3] -= dt * 0.25;
  R.fspots = R.fspots.filter(f => f[3] > 0);
  if (R.wx.rain > 0.08) {
    const n = Math.round(R.wx.rain * 5);
    for (let i = 0; i < n; i++) { const a = Math.random() * 6.28, r = 3 + Math.random() * 55; S.env.ripple.addImpulse(G.boat.x + Math.cos(a) * r, G.boat.z + Math.sin(a) * r, -0.1, 0.6); }
  }
  if (R.wx.rain > 0.85 && R.wx.cloud > 0.9 && Math.random() < dt * 0.05) { R.flash = 1; R.thunder.push(1 + Math.random() * 2.5); }
  R.flash = Math.max(0, R.flash - dt * 3);
  R.thunder = R.thunder.map(t => t - dt).filter(t => { if (t <= 0) { sfx('thunder'); return false; } return true; });
  R.trackT -= dt;
  if (R.trackT < 0) { R.trackT = 15; G.track.push([Math.round(G.boat.x), Math.round(G.boat.z)]); if (G.track.length > 400) G.track.shift(); }
  R.saveT -= dt;
  if (R.saveT < 0) { R.saveT = 25; saveGame(); }
}
