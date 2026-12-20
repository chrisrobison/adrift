import { pan } from '../bus/pan.js';
import { START_MIN, WRECK, SWELL_BEARING, thOfBearing, dayOf } from '../data/constants.js';
import { FLOT, CONTAINERS, CONT_TINTS, pickW, pickWR } from '../data/items.js';
import { ISLANDS } from '../data/islands.js';
import { CLUES } from '../data/clues.js';
import { WEATHER } from '../data/weather.js';
import { lerp } from '../math/mat4.js';
import { mulberry32 } from '../math/noise.js';
import { S, hasClue, keepOffIslands, clearTips, toast } from './state.js';
import { clearSave } from './save.js';

export function weatherParams(k) {
  const w = WEATHER[k];
  return {
    wind: w.wind,
    windTh: thOfBearing(S.G.weather.windB),
    swellH: w.swellH,
    swellT: w.swellT,
    swellTh: thOfBearing(SWELL_BEARING)
  };
}

export function weatherBlend() {
  const W = S.G.weather, a = WEATHER[W.prev || W.cur], b = WEATHER[W.cur];
  const spec = S.env.ocean.spec;
  const t = spec.blending ? spec.mix : (spec.jobs.length || spec.pending ? 0 : 1);
  for (const k of ['wind', 'chop', 'foam', 'cloud', 'rain']) S.R.wx[k] = lerp(a[k], b[k], t);
}

export function weatherInit() {
  S.G.weather.prev = S.G.weather.cur;
  S.env.ocean.specNow(weatherParams(S.G.weather.cur));
  weatherBlend();
}

export function weatherUpdate() {
  const W = S.G.weather, spec = S.env.ocean.spec;
  if (S.G.t > W.until && !spec.blending && !spec.jobs.length && !spec.pending) {
    let nx = pickW(WEATHER[W.cur].next);
    if (nx === 'storm' && S.G.t < 1440 + 14 * 60) nx = 'squall';
    W.prev = W.cur; W.cur = nx; W.until = S.G.t + 180 + Math.random() * 260;
    W.windB = (W.windB + (Math.random() - 0.5) * 60 + 360) % 360;
    S.env.ocean.specQueue(weatherParams(nx));
    if (nx === 'storm') toast('The sky to windward has gone black. A storm is coming.', 'warn');
    else if (nx === 'squall') toast('Rain is coming. ' + (S.G.boat.collector ? 'Your rain catcher is ready.' : 'A rain catcher would fill in this.'));
    else if (W.prev === 'storm') toast('The worst of the storm has passed.');
  }
  weatherBlend();
}

export function resetRuntime(day) {
  clearTips();
  Object.assign(S.R, {
    foot: null, place: null, engine: false, throttle: 0, rowing: 0, over: false,
    shark: null, flares: [], ship: null, rescue: null, pendingSignal: null, forcing: null,
    ashore: null, beached: null, target: null, warned: {}, lastDay: day, skyAll: true,
    tired: false, strikeCD: 0, shake: 0, flash: 0, thunder: [], fspots: [], mirrorT: 0
  });
  S.R.fish = { st: 'idle', t: 0, off: [0, 0] };
  S.env.sky?.resetCache();
  S.env.ripple?.reset();
}

export function addSpecial(rnd) {
  const a = 0.3 + rnd() * 0.8;
  S.G.cont.push({
    x: WRECK[0] + Math.cos(a) * 235,
    z: WRECK[1] + Math.sin(a) * 235,
    yaw: rnd() * 6.28, tint: 0, ti: -1, special: true, open: false, loot: null, sinkAt: 1e12, sunk: false
  });
}

export function newGame(seed = (Date.now() & 0xffffff)) {
  const rnd = mulberry32(seed);
  S.G = {
    v: 1, seed, t: START_MIN, wreckT: 0,
    stats: { hp: 92, water: 72, food: 78, sta: 100, hull: 100 },
    inv: { chart: 1, water: 2, ration: 2, flare: 1 },
    boat: { x: 0, z: 0, yaw: 0.25, v: 0, sec: 0, sail: false, canopy: false, collector: false, still: false, motor: false, tank: 0, cw: 0, sw: 0 },
    clues: [], lh: { gen: false },
    flot: [], nid: 1, cont: [], yacht: { x: -410, z: 1128, yaw: 1.1, looted: false, loot: null },
    isl: {}, weather: { cur: 'fair', prev: 'fair', until: START_MIN + 260, windB: 70 },
    ships: { next: 19.5 * 60, n: 0 }, sharkNext: START_MIN + 7 * 60,
    track: [], tips: {}, sum: { salv: 0, crafted: 0, dist: 0, sharks: 0, islands: 0 }
  };
  const add = (t, r0, r1, L) => {
    for (let k = 0; k < 30; k++) {
      const a = rnd() * 2 * Math.PI, r = r0 + (r1 - r0) * Math.sqrt(rnd()), x = WRECK[0] + Math.cos(a) * r, z = WRECK[1] + Math.sin(a) * r;
      if (Math.hypot(x, z) < 9) continue;
      S.G.flot.push({ id: S.G.nid++, t, x, z, yaw: rnd() * 6.28, ...(L ? { L } : {}) });
      return;
    }
  };
  add('suitcase', 15, 70, { needle: 1, cloth: 2 });
  add('satchel', 60, 110); add('jerry', 40, 160, { fuel: 1 }); add('jerry', 80, 260);
  add('speaker', 40, 140); add('crate', 15, 60); add('plank', 10, 40); add('plank', 10, 40); add('barrel', 20, 80);
  for (const t of ['suitcase', 'foam', 'foam', 'tarp', 'tarp', 'tarp', 'barrel', 'barrel', 'barrel', 'rope', 'rope', 'rope', 'crate', 'cooler', 'plank', 'plank', 'log', 'log', 'pallet', 'jerry']) add(t, 15, 170);
  const types = Object.entries(FLOT).map(([k, f]) => [k, f.w]);
  for (let i = 0; i < 80; i++) { const r = rnd(); add(pickWR(types, r), 20, 300); }
  const order = [...CONTAINERS.keys()].sort(() => rnd() - 0.5);
  const dists = [55, 110, 165, 215, 260, 320];
  order.forEach((ti, i) => {
    const a = rnd() * 2 * Math.PI, d = dists[i];
    S.G.cont.push({ x: WRECK[0] + Math.cos(a) * d, z: WRECK[1] + Math.sin(a) * d, yaw: rnd() * 6.28, tint: i % CONT_TINTS.length, ti, open: false, loot: null, sinkAt: START_MIN + (16 + 5 * i + rnd() * 6) * 60, sunk: false });
  });
  addSpecial(rnd);
  for (const I of ISLANDS) S.G.isl[I.id] = { fire: false, lit: 0, visited: false, used: {} };
  resetRuntime(1);
  weatherInit();
}

export function loadGame(s) {
  S.G = s;
  delete S.G.stats.fuel;
  for (const I of ISLANDS) { const v = S.G.isl[I.id] ||= { fire: false, lit: 0, visited: false }; v.used ||= {}; }
  Object.assign(S.G.boat, { motor: !!S.G.boat.motor, tank: S.G.boat.tank || 0 });
  keepOffIslands(S.G.boat, 3.2);
  S.G.clues ||= []; S.G.lh ||= { gen: false };
  if (!S.G.cont.some(c => c.special)) addSpecial(Math.random);
  resetRuntime(dayOf(S.G.t));
  weatherInit();
}

export function verdict() {
  const ev = ['satchel', 'container', 'skiff'].filter(hasClue).length;
  if (ev === 3) return 'With Captain Okafor\'s note, Hale\'s orders in his own hand and the stolen relics still floating in container 418-7, the investigators have their case. Adrian Hale is picked up off Long Key four nights later, waiting for a buyer who never comes.';
  if (S.G.clues.length >= 3) return 'You tell the investigators what you pieced together out there. It is enough to open an inquiry into the sinking of the Halcyon Star, though not yet enough to close it.';
  return 'What really sank the Halcyon Star, you may never know.';
}

export function epilogue(dtxt) {
  const alive = hasClue('cave');
  return `Your mayday crackles out across the water and a coast guard station two hundred miles north answers. A cutter reaches Long Key the next morning, ${dtxt} after the Halcyon Star went down. ` +
    (alive ? 'Ruth and Danny Calder and old Jonah Pike come down from the hills of Palmera to meet it, thin and sunburned and very much alive. ' : 'On the way out, its crew finds three more castaways sheltering in a cave on Palmera. ') + verdict();
}

export function endGame(kind, why) {
  S.R.over = true;
  S.R.engine = false;
  clearTips();
  clearSave();
  const G = S.G, days = (G.t - START_MIN) / 1440;
  const dtxt = days < 1 ? 'less than a day' : days.toFixed(1) + ' days';
  const title = kind === 'radio' ? 'Mayday answered' : kind === 'rescued' ? 'Rescued' : 'Lost at sea';
  const desc = kind === 'radio' ? epilogue(dtxt)
    : kind === 'rescued' ? `The ship's crew haul you up the pilot ladder, sunburned and salt-cracked, after ${dtxt} adrift. You are the only survivor of the Halcyon Star.` + (G.clues.length ? ' ' + verdict() : '')
    : why + ` You lasted ${dtxt} adrift.`;
  const sum = G.sum;
  const stats = [
    ['Days adrift', days.toFixed(1)],
    ['Salvage hauled aboard', sum.salv],
    ['Things made and built', sum.crafted],
    ['Raft sections', G.boat.sec],
    ['Distance travelled', (sum.dist / 1000).toFixed(1) + ' km'],
    ['Islands reached', sum.islands],
    ['Sharks killed', sum.sharks],
    ['Clues found', G.clues.length + ' of ' + CLUES.length]
  ];
  pan.pub('ui.sheet.closeAll');
  pan.pub('ui.place.close');
  pan.pub('game.state', { playing: false, over: true }, { retain: true });
  pan.pub('game.end', { visible: true, title, desc, stats }, { retain: true });
}

export function gameOver(cause) {
  if (S.R.over) return;
  const why = {
    thirst: 'Thirst took you before land did.',
    hunger: 'Your strength ran out with the last of the food.',
    shark: 'The shark found you weaker than it was.',
    hull: 'The hull split open and the sea came in.'
  }[cause] || 'The sea kept you.';
  endGame('lost', why);
}
