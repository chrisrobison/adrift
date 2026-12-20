/* Items, flotsam definitions, loot tables, and containers */

export const ITEMS = {
  chart: { n: 'Sea chart', d: 'Laminated chart from the lifeboat kit. Press M.', c: '#e6dfc4' },
  wood: { n: 'Wood', d: 'Planks and driftwood. The backbone of every build.', c: '#a0703d' },
  rope: { n: 'Rope', d: 'Lashings for anything you build.', c: '#c9a86a' },
  tarp: { n: 'Tarp', d: 'A waterproof plastic sheet.', c: '#3f6fd1' },
  scrap: { n: 'Scrap metal', d: 'Bent sheet and fittings.', c: '#8b9399' },
  nails: { n: 'Nails', d: 'A fistful of galvanised nails.', c: '#b8c0c4' },
  barrel: { n: 'Empty drum', d: 'A sealed plastic drum. It floats a lot of weight.', c: '#2a4f9e' },
  cloth: { n: 'Cloth', d: 'Clothing and rags.', c: '#c98fa0' },
  bottle: { n: 'Empty bottle', d: 'Something to hold water in.', c: '#7fc2b5' },
  can: { n: 'Tin can', d: 'An empty can.', c: '#c7c7c7' },
  foam: { n: 'Foam float', d: 'A chunk of buoyant foam or cork.', c: '#eeeeee' },
  needle: { n: 'Sewing needle', d: 'From a travel sewing kit. Steel.', c: '#d9dde0' },
  magnet: { n: 'Magnet', d: 'Pulled out of a loudspeaker.', c: '#5c5c66' },
  line: { n: 'Fishing line', d: 'A spool of monofilament.', c: '#9fd4e6' },
  hook: { n: 'Fish hooks', d: 'A card of small steel hooks.', c: '#a6a6a6' },
  tape: { n: 'Duct tape', d: 'Fixes almost anything for a while.', c: '#9aa1a6' },
  knife: { n: 'Knife', d: 'A sturdy folding knife.', c: '#5a6670' },
  crowbar: { n: 'Crowbar', d: 'Pops container doors in seconds.', c: '#c0392b' },
  lighter: { n: 'Lighter', d: 'Half full. Starts fires on land.', c: '#e67e22' },
  flaregun: { n: 'Flare gun', d: 'Fires flares high and far. Ships see them from much farther away.', c: '#ff7043' },
  flare: { n: 'Signal flare', d: 'Burns bright red. Fire one when a ship is close enough to see it.', c: '#ff3d2e' },
  medkit: { n: 'First-aid kit', d: 'Restores a lot of health.', c: '#e74c3c', use: { hp: 45 } },
  bandage: { n: 'Bandage', d: 'Restores some health.', c: '#f1d4c4', use: { hp: 15 } },
  water: { n: 'Bottled water', d: 'Fresh water. Drink it before you need it.', c: '#5cc8f2', use: { water: 35 }, ret: 'bottle' },
  canned: { n: 'Canned food', d: 'Beans, mostly.', c: '#d4a24c', use: { food: 35, water: 5 }, ret: 'can' },
  ration: { n: 'Ration bar', d: 'Dense, dry, 2,400 calories a block.', c: '#e8c35a', use: { food: 25 } },
  coconut: { n: 'Coconut', d: 'Water and food in one shell.', c: '#7a5230', use: { food: 12, water: 18 } },
  fish: { n: 'Raw fish', d: 'Better grilled, but it will do.', c: '#9ab8c4', use: { food: 22, water: 4 } },
  cooked: { n: 'Grilled fish', d: 'Hot and filling.', c: '#d98f4e', use: { food: 40 } },
  sharkmeat: { n: 'Shark steak', d: 'Tough and raw. Grill it on land if you can.', c: '#c4a0a0', use: { food: 30 } },
  crab: { n: 'Crab', d: 'A small meal from the rocks.', c: '#e0603a', use: { food: 14, water: 2 } },
  binoculars: { n: 'Binoculars', d: 'Hold Z to look through them.', c: '#3b3b3b' },
  watch: { n: 'Wristwatch', d: 'Shows the exact time of day.', c: '#d4af37' },
  mirror: { n: 'Signal mirror', d: 'Flashes sunlight at ships up to 4 km away. Daytime only, never runs out.', c: '#cfe8f2' },
  magnetneedle: { n: 'Magnetized needle', d: 'Floated on water, it points north.', c: '#9ab0c0' },
  compass: { n: 'Compass', d: 'A needle floating on foam in a can of water. It shows your heading.', c: '#4fb3a9' },
  rod: { n: 'Fishing rod', d: 'Press F when the boat is still.', c: '#8a6a3a' },
  spear: { n: 'Spear', d: 'A knife lashed to a pole. Strike sharks with Space.', c: '#6d7a84' },
  grapple: { n: 'Grappling hook', d: 'Grab debris from much farther away.', c: '#7f8c8d' },
  outboard: { n: 'Outboard motor', d: 'A small outboard from the Calders\' dinghy. Mount it on your boat from the Pack.', c: '#2b2f33' },
  fuel: { n: 'Fuel can', d: 'Ten litres of petrol: about two kilometres of motoring.', c: '#d3412f' }
};

export const T_CRATE = [['canned', 3], ['water', 3], ['ration', 2], ['rope', 2], ['nails', 2], ['tape', 1], ['lighter', 1], ['hook', 1], ['line', 1], ['cloth', 2], ['can', 1]];
export const T_SUIT = [['cloth', 4], ['needle', 2], ['lighter', 1], ['watch', 1], ['mirror', 1], ['medkit', 1], ['ration', 1], ['bandage', 1]];
export const T_COOL = [['canned', 3], ['water', 4], ['ration', 2], ['can', 1]];
export const T_BEACH = [['bottle', 2], ['rope', 2], ['cloth', 1], ['tarp', 1], ['foam', 2], ['can', 2], ['crab', 4], ['scrap', 1], ['hook', 1], ['line', 1], ['coconut', 1], ['wood', 3]];

export function pickW(t) {
  let s = 0;
  for (const [, w] of t) s += w;
  let r = Math.random() * s;
  for (const [k, w] of t) { r -= w; if (r <= 0) return k; }
  return t[0][0];
}

export function pickWR(t, r) {
  let s = 0;
  for (const [, w] of t) s += w;
  r *= s;
  for (const [k, w] of t) { r -= w; if (r <= 0) return k; }
  return t[0][0];
}

export function roll(t, n) {
  const o = {};
  for (let i = 0; i < n; i++) { const k = pickW(t); o[k] = (o[k] || 0) + 1; }
  return o;
}

export const fmtLoot = o => Object.entries(o).filter(([, n]) => n > 0).map(([k, n]) => ITEMS[k].n + (n > 1 ? ' ×' + n : '')).join(', ');

// floating debris: model, display name, weight in random spawns, what you get
export const FLOT = {
  plank: { m: 'plank', n: 'Wooden plank', w: 22, loot: () => ({ wood: 1 }) },
  log: { m: 'log', n: 'Driftwood', w: 12, loot: () => ({ wood: 2 }) },
  pallet: { m: 'pallet', n: 'Pallet', w: 8, loot: () => ({ wood: 3, nails: Math.random() < 0.5 ? 2 : 0 }) },
  barrel: { m: 'barrel', n: 'Plastic drum', w: 9, loot: () => ({ barrel: 1 }) },
  crate: { m: 'crate', n: 'Wooden crate', w: 8, loot: () => roll(T_CRATE, 2) },
  bottle: { m: 'bottle', n: 'Bottle', w: 8, loot: () => Math.random() < 0.65 ? { water: 1 } : { bottle: 1 } },
  suitcase: { m: 'suitcase', n: 'Suitcase', w: 5, loot: () => roll(T_SUIT, 2) },
  cooler: { m: 'cooler', n: 'Cooler box', w: 5, loot: () => roll(T_COOL, 2) },
  tarp: { m: 'tarpb', n: 'Tarp bundle', w: 6, loot: () => ({ tarp: 1, rope: 1 }) },
  rope: { m: 'ropec', n: 'Coil of rope', w: 8, loot: () => ({ rope: 2 }) },
  ring: { m: 'lifering', n: 'Life ring', w: 4, loot: () => ({ rope: 1, foam: 1 }) },
  foam: { m: 'foamb', n: 'Foam block', w: 6, loot: () => ({ foam: 1 }) },
  speaker: { m: 'speaker', n: 'Loudspeaker', w: 3, loot: () => ({ magnet: 1, scrap: 1 }) },
  jerry: { m: 'jerry', n: 'Jerrycan', w: 5, loot: () => Math.random() < 0.55 ? { fuel: 1 } : { scrap: 1, can: 1 } },
  satchel: { m: 'satchel', n: 'Leather satchel', w: 0, loot: () => ({}) }
};

export const CONTAINERS = [
  { type: 'Provisions', fixed: { canned: 4, water: 5, ration: 2 }, extra: [['water', 2], ['canned', 2], ['can', 1]] },
  { type: 'Hardware', fixed: { scrap: 3, nails: 6, rope: 2, tape: 2, crowbar: 1 }, extra: [['knife', 1], ['rope', 2]] },
  { type: 'Marine supplies', fixed: { flaregun: 1, flare: 3, tarp: 2, rope: 3, line: 1, hook: 1, fuel: 1 }, extra: [['binoculars', 1], ['medkit', 1]] },
  { type: 'Electronics', fixed: { magnet: 2, scrap: 2, foam: 3, watch: 1 }, extra: [['lighter', 1], ['scrap', 1]] },
  { type: 'Household goods', fixed: { cloth: 4, needle: 1, bottle: 3, can: 2, mirror: 1 }, extra: [['knife', 1], ['bandage', 2]] },
  { type: 'Lumber', fixed: { wood: 12, barrel: 3, nails: 4, rope: 1 }, extra: [['rope', 2], ['tarp', 1]] }
];
export const CONT_TINTS = [[0.42, 0.05, 0.03], [0.04, 0.12, 0.34], [0.05, 0.24, 0.1], [0.68, 0.24, 0.02], [0.28, 0.28, 0.29], [0.03, 0.24, 0.27]];
export const YACHT_LOOT = { water: 4, canned: 2, rope: 2, tarp: 1, medkit: 1, lighter: 1, binoculars: 1, knife: 1, line: 1, hook: 1, fuel: 1 };
export const SHACK_LOOT = { rod: 1, line: 1, hook: 2, knife: 1, bottle: 2, cloth: 2 };
