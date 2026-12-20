import { clamp, adiff } from '../math/mat4.js';
import { S, has, addInv, boatR, foamSpot, delayTip, toast, sfx } from './state.js';
import { hurt } from './survival.js';
import { gameOver } from './world.js';

export function spawnShark() {
  const G = S.G, R = S.R, B = G.boat, a = B.yaw + Math.PI + (Math.random() - 0.5) * 2;
  R.shark = { x: B.x + Math.sin(a) * 110, z: B.z + Math.cos(a) * 110, yaw: a + Math.PI, st: 'approach', t: 0, hp: 2, timer: 0, next: 0, dir: 1 };
  toast('A dorsal fin slices through the water toward you.', 'warn');
  sfx('alarm');
  if (!G.tips.shark) {
    G.tips.shark = 1;
    delayTip(() => toast(has('spear') ? 'Press Space to strike when it comes close.' : 'Sharks circle before they strike. Press Space to fight back. A spear works far better than an oar.'), 3000);
  }
}

export function bite() {
  const G = S.G, R = S.R, sh = R.shark, st = G.stats;
  sh.st = Math.random() < 0.4 ? 'leave' : 'retreat'; sh.timer = 3.5;
  R.shake = 1;
  S.env.ripple.addImpulse(sh.x, sh.z, -1.0, 1.2); foamSpot(sh.x, sh.z, 4, 1);
  if (Math.random() < 0.4) { sfx('hit'); toast('The shark slams into the boat and veers off.', 'warn'); return; }
  sfx('bite');
  if (G.boat.sec > 0) { G.boat.sec--; toast('The shark tore a raft section loose!', 'warn'); }
  else {
    st.hull = Math.max(0, st.hull - 15); hurt(4, 'shark');
    toast('Teeth grind into the hull! Hull at ' + Math.round(st.hull) + '%.', 'warn');
    if (st.hull <= 0) gameOver('hull');
  }
}

export function sharkUpdate(dt) {
  const G = S.G, R = S.R, B = G.boat, br = boatR();
  if (!R.shark) { if (!R.ashore && G.t > G.sharkNext) spawnShark(); return; }
  const sh = R.shark; sh.t += dt;
  const dx = B.x - sh.x, dz = B.z - sh.z, d = Math.hypot(dx, dz);
  if (R.ashore && sh.st !== 'leave' && sh.st !== 'flee') sh.st = 'leave';
  let tx = B.x, tz = B.z, sp = 4;
  if (sh.st === 'approach') { sp = 4.2; if (d < br + 12) { sh.st = 'circle'; sh.timer = 45 + Math.random() * 35; sh.next = 8 + Math.random() * 8; sh.dir = Math.random() < 0.5 ? 1 : -1; } }
  else if (sh.st === 'circle') {
    sh.timer -= dt; sh.next -= dt;
    const ang = Math.atan2(sh.z - B.z, sh.x - B.x) + sh.dir * 0.4, rr = br + 9 + Math.sin(sh.t * 0.4) * 2;
    tx = B.x + Math.cos(ang) * rr; tz = B.z + Math.sin(ang) * rr; sp = 3.3;
    if (sh.next <= 0) { sh.st = 'charge'; toast('The shark turns and charges!', 'warn'); sfx('alarm'); }
    else if (sh.timer <= 0) sh.st = 'leave';
  } else if (sh.st === 'charge') { sp = 7.5; if (d < br + 0.8) bite(); }
  else if (sh.st === 'retreat') { tx = sh.x - dx; tz = sh.z - dz; sp = 5; sh.timer -= dt; if (sh.timer <= 0) { sh.st = 'circle'; sh.next = 9 + Math.random() * 9; } }
  else { tx = sh.x - dx * 5; tz = sh.z - dz * 5; sp = sh.st === 'flee' ? 9 : 4; if (d > 150) { R.shark = null; G.sharkNext = G.t + (R.night > 0.5 ? 150 : 240) + Math.random() * 240; return; } }
  const want = Math.atan2(tx - sh.x, tz - sh.z);
  sh.yaw += clamp(adiff(want, sh.yaw), -2.4 * dt, 2.4 * dt);
  sh.x += Math.sin(sh.yaw) * sp * dt; sh.z += Math.cos(sh.yaw) * sp * dt;
  if (Math.random() < 0.6) S.env.ripple.addImpulse(sh.x + Math.sin(sh.yaw) * 0.4, sh.z + Math.cos(sh.yaw) * 0.4, -0.22 * sp * dt, 0.7);
}

export function strike() {
  const G = S.G, R = S.R;
  if (R.strikeCD > 0 || R.over) return;
  const sh = R.shark;
  if (!sh || sh.st === 'leave' || sh.st === 'flee') return;
  const d = Math.hypot(sh.x - G.boat.x, sh.z - G.boat.z) - boatR();
  if (d > 9) { toast('It is out of reach.'); return; }
  R.strikeCD = 1.0;
  const spear = has('spear'), chance = spear ? (sh.st === 'charge' ? 0.9 : 0.6) : (sh.st === 'charge' ? 0.5 : 0.25);
  S.env.ripple.addImpulse(sh.x, sh.z, -0.5, 0.9); foamSpot(sh.x, sh.z, 3, 0.8);
  if (Math.random() > chance) { toast('You miss!'); sfx('splash'); return; }
  sfx('hit');
  if (spear) {
    sh.hp--;
    if (sh.hp <= 0) {
      R.shark = null; G.sum.sharks++; addInv({ sharkmeat: 2 });
      G.sharkNext = G.t + 360 + Math.random() * 360;
      toast('The shark goes still. You haul two shark steaks aboard.');
      return;
    }
    sh.st = 'retreat'; sh.timer = 6; toast('Your spear bites deep. The shark thrashes away.');
  } else { sh.st = Math.random() < 0.3 ? 'flee' : 'retreat'; sh.timer = 6; toast('You crack it across the snout with an oar. It veers off.'); }
}
