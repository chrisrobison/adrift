import { CURRENT, TANK, bearingVec } from '../data/constants.js';
import { ISLANDS, islRf } from '../data/islands.js';
import { clamp } from '../math/mat4.js';
import { S, has, toBoatWorld, foamSpot, toast, sfx } from './state.js';

export function pourFuel(auto) {
  const B = S.G.boat;
  if (!has('fuel') || B.tank > TANK - 10) return false;
  S.G.inv.fuel--; B.tank += 10;
  toast(auto ? 'The motor sputters. You pour in another can of fuel.' : 'You pour a can of fuel into the tank.');
  sfx('splash');
  return true;
}

export function toggleEngine() {
  const B = S.G.boat, R = S.R;
  if (R.over || R.ashore) return;
  if (!B.motor) { toast(has('outboard') ? 'Mount the outboard first, from your Pack.' : 'You have no motor. Somewhere out there, someone may have left one.'); return; }
  if (R.engine) { R.engine = false; toast('You cut the motor.'); return; }
  if (B.tank <= 0.05) pourFuel(true);
  if (B.tank <= 0.05) { toast('The tank is dry. You need a can of fuel.'); return; }
  R.engine = true; sfx('start');
  toast('The outboard catches on the third pull.');
}

export function engineThrust(dt, fwd, back, mass) {
  const B = S.G.boat, R = S.R;
  const thr = fwd ? 1 : back ? -0.45 : 0;
  R.throttle = thr;
  B.tank = Math.max(0, B.tank - (0.003 + 0.022 * Math.abs(thr)) * dt);
  if (B.tank <= 0 && !pourFuel(true)) { R.engine = false; toast('The motor coughs and dies. Out of fuel.', 'warn'); return 0; }
  if (Math.abs(thr) > 0.1 && Math.random() < dt * 1.2) { const p = toBoatWorld(0, -3.6); foamSpot(p[0], p[1], 1.5 + 0.3 * Math.abs(B.v), 0.3); }
  return thr * (thr > 0 ? 3.4 : 2.6) / mass;
}

export function boatUpdate(dt) {
  const G = S.G, R = S.R, B = G.boat, k = R.keys, st = G.stats, ripple = S.env.ripple;
  R.rowing = 0;
  if (R.ashore) { B.v = 0; ripple.follow(R.foot.x, R.foot.z); return; }
  const sec = B.sec, mass = 1 + 0.14 * sec;
  const fwd = k.has('w') || k.has('arrowup'), back = k.has('s') || k.has('arrowdown'), hard = k.has('shift');
  let thrust = 0;
  if (R.tired && st.sta > 25) R.tired = false;
  if (R.engine) { thrust = engineThrust(dt, fwd, back, mass); st.sta = Math.min(100, st.sta + 9 * dt); }
  else if ((fwd || back) && !R.tired) {
    R.rowing = hard ? 2 : 1;
    thrust = (fwd ? 1 : -0.55) * (hard ? 1.9 : 1.15) / mass;
    st.sta -= (hard ? 11 : 4) * dt;
    if (st.sta <= 0) { st.sta = 0; R.tired = true; toast('Your arms give out. Rest a moment.'); }
  } else st.sta = Math.min(100, st.sta + (st.food > 15 ? 9 : 4) * dt);
  if (B.sail) {
    const wv = bearingVec(G.weather.windB), h = [Math.sin(B.yaw), Math.cos(B.yaw)];
    thrust += clamp(0.5 + 0.6 * (wv[0] * h[0] + wv[1] * h[1]), 0, 1.1) * R.wx.wind * 0.05 / (1 + 0.06 * sec);
  }
  const turn = ((k.has('a') || k.has('arrowleft')) ? 1 : 0) - ((k.has('d') || k.has('arrowright')) ? 1 : 0);
  B.yaw += turn * (0.5 + 0.22 * Math.min(Math.abs(B.v), R.engine ? 4 : 2.5)) / (1 + 0.07 * sec) * dt;
  B.v += (thrust - 0.12 * B.v * Math.abs(B.v) - 0.06 * B.v) * dt;
  const wv = bearingVec(G.weather.windB), W = R.wx.wind;
  const dx = Math.sin(B.yaw) * B.v + CURRENT[0] + wv[0] * W * 0.012, dz = Math.cos(B.yaw) * B.v + CURRENT[1] + wv[1] * W * 0.012;
  B.x += dx * dt; B.z += dz * dt;
  G.sum.dist += Math.hypot(dx, dz) * dt;
  R.beached = null;
  for (const I of ISLANDS) {
    const rx = B.x - I.x, rz = B.z - I.z, d = Math.hypot(rx, rz), lim = islRf(I, Math.atan2(rz, rx)) + 3.2;
    if (d < lim + 7) R.beached = I;
    if (d < lim) { B.x = I.x + rx / d * lim; B.z = I.z + rz / d * lim; B.v *= 0.2; }
  }
  if (R.rowing) R.rowPhase += dt * (R.rowing === 2 ? 5.5 : 4) * (fwd ? 1 : -1);
  const c = Math.cos(R.rowPhase);
  if (R.rowing && R.prevC > 0 && c <= 0) for (const s of [1, -1]) { const p = toBoatWorld(s * 2.7, 0.2); ripple.addImpulse(p[0], p[1], -0.35, 0.8); }
  R.prevC = c;
  if (Math.abs(B.v) > 0.3) { const p = toBoatWorld(0, 2.4 * Math.sign(B.v)); ripple.addImpulse(p[0], p[1], -0.9 * Math.abs(B.v) * dt * (1 + 0.2 * sec), 1.0 + 0.1 * sec); }
  if (R.engine && Math.abs(R.throttle) > 0.1) { const p = toBoatWorld(0, -2.9); ripple.addImpulse(p[0], p[1], -0.5 * dt, 0.8); }
  ripple.follow(B.x, B.z);
}
