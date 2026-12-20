/* Crafting & boat-building recipes */

export const RECIPES = [
  { id: 'magnetneedle', n: 'Magnetized needle', need: { needle: 1 }, tools: ['magnet'], out: { magnetneedle: 1 }, d: 'Stroke the needle along the magnet, always the same way.' },
  { id: 'compass', n: 'Compass', need: { magnetneedle: 1, foam: 1, can: 1 }, out: { compass: 1 }, one: 'compass', d: 'Float the needle on foam in a can of water. Adds a heading strip.' },
  { id: 'spear', n: 'Spear', need: { wood: 2, knife: 1, rope: 1 }, out: { spear: 1 }, one: 'spear', d: 'Your best answer to a shark.' },
  { id: 'rod', n: 'Fishing rod', need: { wood: 1, line: 1, hook: 1 }, out: { rod: 1 }, one: 'rod', d: 'Press F to cast while the boat is still.' },
  { id: 'grapple', n: 'Grappling hook', need: { scrap: 2, rope: 2 }, out: { grapple: 1 }, one: 'grapple', d: 'Reach debris five times farther away.' },
  { id: 'bandage', n: 'Bandage', need: { cloth: 2 }, out: { bandage: 1 }, d: 'Restores 15 health.' },
  { id: 'raft', n: 'Raft section', need: { wood: 4, rope: 2, barrel: 1 }, build: 'raft', d: 'Lash a deck to the lifeboat. Steadier, and room for more gear.' },
  { id: 'sail', n: 'Mast and sail', need: { wood: 2, tarp: 1, rope: 2 }, build: 'sail', d: 'Free speed whenever the wind is behind or beside you.' },
  { id: 'canopy', n: 'Sun canopy', need: { wood: 2, tarp: 1, rope: 1 }, build: 'canopy', d: 'Shade cuts how fast you dry out in the sun by a quarter.' },
  { id: 'collector', n: 'Rain catcher', need: { tarp: 1, barrel: 1, rope: 1 }, build: 'collector', d: 'Collects drinking water whenever it rains.' },
  { id: 'still', n: 'Solar still', need: { tarp: 1, can: 1, bottle: 1 }, build: 'still', d: 'Slowly distils fresh water from seawater in sunshine.' },
  { id: 'motor', n: 'Mount the outboard', need: { outboard: 1, rope: 1 }, build: 'motor', d: 'Clamp the motor to the stern. Press R to start it. It burns fuel as it runs.' },
  { id: 'patch', n: 'Patch the hull', need: { scrap: 1, nails: 2 }, build: 'patch', d: 'Restores 40 hull.' },
  { id: 'patchtape', n: 'Tape the hull', need: { tape: 1 }, build: 'patch', d: 'Restores 40 hull.' }
];

export const RAFT_SLOTS = [[-2, -1], [2, -1], [0, -3.6], [-2, 1], [2, 1], [-2, -3.6], [2, -3.6], [-2, 3.6], [2, 3.6]];
