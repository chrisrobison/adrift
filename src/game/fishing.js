import { S, has, addInv, toBoatWorld, toast, sfx } from './state.js';

export function fishAction() {
  const G = S.G, R = S.R, F = R.fish;
  if (!has('rod') || R.ashore || R.over) {
    if (!has('rod')) toast('You need a fishing rod. Make one from wood, line and hooks.');
    return;
  }
  if (F.st === 'idle') {
    if (Math.abs(G.boat.v) > 0.6) { toast('Hold the boat still to fish.'); return; }
    F.st = 'cast'; F.t = 4 + Math.random() * 10; F.off = [3.2 + Math.random(), -1 - Math.random() * 2];
    const p = toBoatWorld(...F.off); S.env.ripple.addImpulse(p[0], p[1], -0.3, 0.6); sfx('splash');
  } else if (F.st === 'bite') {
    const r = Math.random();
    if (r < 0.72) { addInv({ fish: 1 }); toast('You land a fish!'); sfx('grab'); G.sharkNext = Math.min(G.sharkNext, G.t + 45); }
    else if (r < 0.84) toast('Just a tangle of weed.');
    else toast('It slipped the hook.');
    F.st = 'idle';
  } else { F.st = 'idle'; toast('You reel in the line.'); }
}

export function fishUpdate(dt) {
  const G = S.G, R = S.R, F = R.fish;
  if (F.st === 'idle') return;
  if (Math.abs(G.boat.v) > 1.0 || R.ashore) { F.st = 'idle'; return; }
  const p = toBoatWorld(...F.off);
  if (F.st === 'cast') { F.t -= dt; if (F.t <= 0) { F.st = 'bite'; F.t = 2.4; toast('Something is biting! Press F.'); sfx('blip'); } }
  else { F.t -= dt; if (Math.random() < 0.3) S.env.ripple.addImpulse(p[0], p[1], -0.08, 0.6); if (F.t <= 0) { F.st = 'idle'; toast('It got away.'); } }
}
