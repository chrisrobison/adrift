import { LANE_Z, FAR_LANE_Z } from '../data/constants.js';
import { ISLANDS, fireSpot } from '../data/islands.js';
import { clamp, adiff } from '../math/mat4.js';
import { S, has, toast, sfx } from './state.js';
import { endGame } from './world.js';

export function startRescue(msg) {
  S.R.rescue = { t: 0 };
  toast(msg + ' The ship is turning toward you!', 'warn');
  sfx('horn');
}

export function spawnShip() {
  const teaser = S.G.ships.n === 0, dir = Math.random() < 0.5 ? 1 : -1;
  S.R.ship = { x: -9500 * dir, z: teaser ? FAR_LANE_Z : LANE_Z + (Math.random() - 0.5) * 600, yaw: dir * Math.PI / 2, sp: 18, teaser, seen: false };
}

export function shipUpdate(dt) {
  const G = S.G, R = S.R;
  if (!R.ship && G.t >= G.ships.next) spawnShip();
  const sh = R.ship;
  if (!sh) return;
  const B = G.boat;
  if (R.rescue) {
    const want = Math.atan2(B.x - sh.x, B.z - sh.z);
    sh.yaw += clamp(adiff(want, sh.yaw), -0.06 * dt, 0.06 * dt);
    sh.x += Math.sin(sh.yaw) * sh.sp * 0.5 * dt; sh.z += Math.cos(sh.yaw) * sh.sp * 0.5 * dt;
    R.rescue.t += dt;
    if (R.rescue.t > 10) endGame('rescued');
    return;
  }
  sh.x += Math.sin(sh.yaw) * sh.sp * dt; sh.z += Math.cos(sh.yaw) * sh.sp * dt;
  const d = Math.hypot(sh.x - B.x, sh.z - B.z);
  if (!sh.seen && d < 9000) {
    sh.seen = true;
    toast(sh.teaser ? 'Far off, a ship\'s lights crawl along the horizon. Too far to reach tonight, but now you know where the ships run.' : 'A ship on the horizon! Get within reach and signal it (G).', 'warn');
    sfx('horn');
  }
  if (Math.abs(sh.x) > 9800) {
    if (sh.seen && !sh.teaser) toast('The ship slips over the horizon.');
    R.ship = null; G.ships.n++;
    G.ships.next = G.ships.n === 1 ? Math.max(G.t + 600, 2 * 1440 + 9 * 60 + Math.random() * 300) : G.t + (22 + Math.random() * 12) * 60;
    return;
  }
  if (!sh.teaser) for (const I of ISLANDS) {
    const s = G.isl[I.id];
    if (s.lit <= G.t) continue;
    const fs = fireSpot(I), fx = I.x + fs[0], fz = I.z + fs[1];
    if (Math.hypot(sh.x - fx, sh.z - fz) < (R.night > 0.5 ? 3000 : 2000) && Math.hypot(B.x - I.x, B.z - I.z) < I.R + 400) {
      startRescue('Someone on the bridge has seen your signal fire.');
      return;
    }
  }
}

export function signal() {
  const G = S.G, R = S.R;
  if (R.over || R.rescue) return;
  const day = R.sun[1] > 0.1, cloudy = R.wx.cloud > 0.8;
  let range = 0, what = '';
  if (has('mirror') && day && !cloudy) {
    range = 4000; what = 'mirror'; R.mirrorT = 1.5;
    toast('You sweep the mirror\'s flash across the horizon.');
  } else if (has('flare')) {
    G.inv.flare--;
    const gun = has('flaregun');
    range = gun ? (R.night > 0.5 ? 4000 : 2500) : (R.night > 0.5 ? 2000 : 1000);
    what = 'flare';
    const at = R.foot || G.boat;
    R.flares.push({ x: at.x, z: at.z, y: (R.foot ? R.foot.y : 0) + 2, vy: gun ? 60 : 30, t: 0 });
    sfx('flare');
    if (has('mirror') && day && cloudy) toast('Too overcast for the mirror. You fire a flare instead.');
  } else {
    toast(has('mirror') ? (day ? 'Too overcast for the mirror, and you have no flares.' : 'The mirror needs sunlight, and you have no flares.') : 'You have nothing to signal with.');
    return;
  }
  R.pendingSignal = { t: what === 'flare' ? 3 : 1.5, range, what };
}

export function signalUpdate(dt) {
  const R = S.R, P = R.pendingSignal;
  if (!P) return;
  P.t -= dt;
  if (P.t > 0) return;
  R.pendingSignal = null;
  const sh = R.ship, at = R.foot || S.G.boat;
  if (sh && !sh.teaser && Math.hypot(sh.x - at.x, sh.z - at.z) < P.range) {
    startRescue(P.what === 'flare' ? 'The ship\'s horn answers your flare.' : 'An answering light blinks from the bridge.');
  } else if (sh && sh.seen) toast('The ship sails on. It was too far away to see you.' + (sh.teaser ? '' : ' Get closer.'));
  else if (P.what === 'flare') toast('The flare hangs over an empty sea and fades.');
}

export function flareUpdate(dt) {
  const R = S.R;
  for (const f of R.flares) { f.t += dt; if (f.vy > 0) { f.y += f.vy * dt; f.vy -= 14 * dt; } else f.y = Math.max(0, f.y - 3 * dt); }
  R.flares = R.flares.filter(f => f.t < 28);
}
