// The three campaign missions and the seeded skirmish generator.
// Map glyphs: . skygrass  f lanternwood  h high crag  ~ cloudsea  v ash vent
//             # ruin wall  s ember shrine  = rope bridge
// Spawns name a class and a tile; the battle builder in state.js places them.

export const MISSIONS = [
  {
    id: 'shoals', name: 'Mission 1 — Ember Shoals', short: 'Ember Shoals',
    objective: 'Defeat the Ashen raiders',
    intro: 'Ash imps have landed on the shoals below the lighthouse. Drive them off the island — use the lanternwood for cover and the crag for high ground.',
    par: 6,
    rows: [
      '....ff....~.',
      '..f....hh.~.',
      '....##....~.',
      '.s..##..f...',
      '.....==.....',
      '..f....vv.f.',
      '....hh......',
      '.f......f.s.',
      '....ff......',
    ],
    allies: [['captain', 1, 7], ['archer', 0, 6], ['mage', 2, 8], ['mender', 1, 8], ['bulwark', 3, 7]],
    foes: [['imp', 9, 1], ['imp', 10, 3], ['slinger', 11, 0], ['bat', 8, 2], ['brute', 10, 5]],
  },
  {
    id: 'causeway', name: 'Mission 2 — The Sunken Causeway', short: 'Sunken Causeway',
    objective: 'Cross the causeway and rout the host',
    intro: 'The old causeway is the only road to the bell tower, and the Ashen host holds the far shore. Bridges are chokepoints: guard them, flank over the cloudsea with your Scout, and mind the vents.',
    par: 8,
    rows: [
      '...f~~....f.',
      '..h.~~.ff...',
      '....~~..##..',
      '.f..==..##.s',
      '....~~..vv..',
      '..s.==....f.',
      '....~~.hh...',
      '.ff.~~......',
      '....~~..f...',
    ],
    allies: [['captain', 1, 4], ['archer', 0, 3], ['mage', 1, 6], ['mender', 0, 5], ['bulwark', 2, 4], ['scout', 2, 2]],
    foes: [['imp', 8, 3], ['brute', 7, 4], ['slinger', 10, 2], ['bat', 9, 6], ['imp', 9, 5], ['revenant', 8, 7], ['slinger', 11, 4]],
  },
  {
    id: 'bell', name: 'Mission 3 — Bell of the Drowned Sky', short: 'The Drowned Bell',
    objective: 'Silence the Drowned Bell',
    intro: 'The great bell that once warned ships off the reefs now tolls for the Ashen. Its toll stuns everyone nearby — spread out, burn its guard down, and silence it.',
    par: 10, bossObjective: true,
    rows: [
      '..f..##..f..',
      '....h##h....',
      '.s........s.',
      '...ff..ff...',
      '..v..ss..v..',
      '...ff..ff...',
      '.f...hh...f.',
      '....#..#....',
      '..f......f..',
    ],
    allies: [['captain', 4, 8], ['archer', 2, 7], ['mage', 7, 8], ['mender', 5, 8], ['bulwark', 6, 7], ['scout', 9, 8]],
    foes: [['bell', 5, 1], ['revenant', 4, 2], ['revenant', 7, 2], ['slinger', 2, 1], ['slinger', 9, 1], ['bat', 3, 3], ['bat', 8, 3], ['brute', 5, 3]],
  },
];

const SKIRMISH_ALLIES = ['captain', 'archer', 'mage', 'mender', 'bulwark', 'scout'];
const SKIRMISH_FOES = ['imp', 'imp', 'brute', 'slinger', 'bat', 'revenant', 'slinger'];

/** A fresh island from a seed: mirrored-ish terrain, wardens west, Ashen east. */
export function generateSkirmish(random) {
  const glyphs = ['.', '.', '.', '.', 'f', 'f', 'h', 'v', '#'];
  const grid = [];
  for (let y = 0; y < 9; y += 1) {
    const row = [];
    for (let x = 0; x < 12; x += 1) {
      if (x < 3 || x > 8) row.push(random() < 0.16 ? 'f' : '.');
      else if (x === 5 || x === 6) row.push(random() < 0.55 ? '~' : glyphs[Math.floor(random() * glyphs.length)]);
      else row.push(glyphs[Math.floor(random() * glyphs.length)]);
    }
    grid.push(row);
  }
  // Two bridges always cross the cloudsea channel.
  const bridgeRows = [1 + Math.floor(random() * 3), 5 + Math.floor(random() * 3)];
  for (const y of bridgeRows) { grid[y][5] = '='; grid[y][6] = '='; }
  grid[4][1] = 's'; grid[4][10] = 's';
  const rows = grid.map((row) => row.join(''));
  const allyTiles = [[1, 4], [0, 3], [1, 6], [0, 5], [2, 4], [2, 2]];
  const foeTiles = [[10, 4], [11, 3], [10, 6], [11, 5], [9, 4], [9, 2], [11, 7]];
  return {
    id: 'skirmish', name: 'Skirmish — A New Island', short: 'Skirmish',
    objective: 'Defeat the Ashen host',
    intro: 'A nameless island, a seeded shore. Same seed, same island — share it and compare victories.',
    par: 9, rows,
    allies: SKIRMISH_ALLIES.map((cls, i) => [cls, allyTiles[i][0], allyTiles[i][1]]),
    foes: SKIRMISH_FOES.map((cls, i) => [cls, foeTiles[i][0], foeTiles[i][1]]),
  };
}
