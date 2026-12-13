// Emberlight Wardens — every tuning number, colour, class and terrain in one place.
// The playfield is a fixed 1280x720 logical area; the renderer scales it to the
// window, so no rule depends on the screen size. A 12x9 tile board sits on the
// left, the command panel on the right, the turn-order ribbon across the top.

export const VIEW = { width: 1280, height: 720 };
export const BOARD = { cols: 12, rows: 9, tile: 64, x: 16, y: 112 };
export const PANEL = { x: 800, width: 464 };
export const SAVE_KEY = 'emberlight-wardens-progress-v1';

export const PALETTE = {
  skyTop: '#131a3a', skyMid: '#1d2a5e', skyLow: '#3a2b5e',
  ink: '#10142b', panel: '#1b2145', panelEdge: '#3d4a8f', panelSoft: '#242d5c',
  parchment: '#f3e5c3', parchmentDim: '#c9b98f', gold: '#f2b64f', goldBright: '#ffd97a',
  ember: '#ff7a3c', emberDeep: '#d84e2b', teal: '#3fd6c5', tealDeep: '#1f8f86',
  ally: '#57c7ff', allyDeep: '#2470c9', foe: '#ff5d5d', foeDeep: '#b02a3a',
  moveFill: 'rgba(64,170,255,0.46)', moveEdge: 'rgba(170,230,255,0.95)',
  dangerFill: 'rgba(255,70,70,0.20)', dangerEdge: 'rgba(255,110,110,0.55)',
  aoeFill: 'rgba(255,122,60,0.42)', aoeEdge: '#ffb37a',
  healFill: 'rgba(110,255,170,0.30)', cursor: '#ffe9a8',
  good: '#7be495', bad: '#ff7a7a', warn: '#ffd97a',
};

// Terrain kinds. moveCost Infinity = impassable (flyers ignore water and vents).
// cover lowers the chance to be hit; height raises the attacker's hit and damage.
export const TERRAIN = {
  plain:  { name: 'Skygrass',    moveCost: 1, cover: 0,  height: 0, blurb: 'Open ground. No bonus.' },
  forest: { name: 'Lanternwood', moveCost: 2, cover: 20, height: 0, blurb: 'Cover: attackers -20% to hit you.' },
  hill:   { name: 'High Crag',   moveCost: 2, cover: 0,  height: 1, blurb: 'High ground: +10% hit, +2 damage.' },
  water:  { name: 'Cloudsea',    moveCost: Infinity, cover: 0, height: 0, blurb: 'Only flyers may cross.' },
  vent:   { name: 'Ash Vent',    moveCost: 2, cover: 0,  height: 0, hazard: 4, blurb: 'Burns for 4 at end of activation.' },
  wall:   { name: 'Ruin Wall',   moveCost: Infinity, cover: 0, height: 0, blocksSight: true, blurb: 'Blocks movement and sight.' },
  shrine: { name: 'Ember Shrine', moveCost: 1, cover: 10, height: 0, heal: 6, blurb: 'Heals 6 when your turn starts here.' },
  bridge: { name: 'Rope Bridge', moveCost: 1, cover: 0,  height: 0, blurb: 'A swaying crossing over the cloudsea.' },
};
export const TERRAIN_GLYPH = { '.': 'plain', f: 'forest', h: 'hill', '~': 'water', v: 'vent', '#': 'wall', s: 'shrine', '=': 'bridge' };

// Unit classes. range is [min, max] in Manhattan tiles. Every class carries one
// signature ability on a cooldown; ability.kind drives rules.js resolution:
// stun, burn, aoe, heal, guard, dash for wardens; leap, slam, poison, drain,
// quake, toll for the Ashen host.
export const CLASSES = {
  captain: { name: 'Warden Captain', short: 'CAP', side: 'ally', hp: 34, move: 4, range: [1, 1], damage: 11, armor: 2, speed: 12, crit: 10,
    color: '#57c7ff', trim: '#ffd97a', silhouette: 'plume-sword-shield',
    ability: { name: 'Shield Bash', kind: 'stun', cooldown: 3, range: [1, 1], damage: 6, blurb: '6 dmg and STUN: target skips its next turn.' } },
  archer: { name: 'Lantern Archer', short: 'ARC', side: 'ally', hp: 24, move: 4, range: [2, 4], damage: 9, armor: 0, speed: 14, crit: 15,
    color: '#7be495', trim: '#f3e5c3', silhouette: 'hood-bow',
    ability: { name: 'Flare Shot', kind: 'burn', cooldown: 3, range: [2, 5], damage: 7, blurb: '7 dmg, BURN 3/turn, lights cover away.' } },
  mage: { name: 'Ember Mage', short: 'MAG', side: 'ally', hp: 22, move: 3, range: [1, 3], damage: 10, armor: 0, speed: 9, crit: 10,
    color: '#ff9a4f', trim: '#ffe9a8', silhouette: 'tall-hat-staff',
    ability: { name: 'Cinder Nova', kind: 'aoe', cooldown: 3, range: [1, 3], radius: 1, damage: 9, blurb: '9 dmg to a 3x3 area. Friendly fire!' } },
  mender: { name: 'Tide Mender', short: 'MEN', side: 'ally', hp: 26, move: 4, range: [1, 2], damage: 6, armor: 1, speed: 11, crit: 5,
    color: '#3fd6c5', trim: '#ffffff', silhouette: 'halo-lantern',
    ability: { name: 'Mending Light', kind: 'heal', cooldown: 2, range: [0, 3], heal: 14, blurb: 'Restore 14 HP and grant an 8 HP shield.' } },
  bulwark: { name: 'Bulwark', short: 'BUL', side: 'ally', hp: 46, move: 3, range: [1, 1], damage: 9, armor: 4, speed: 7, crit: 5,
    color: '#b8c7ff', trim: '#57c7ff', silhouette: 'tower-shield-horns',
    ability: { name: 'Aegis Guard', kind: 'guard', cooldown: 3, range: [0, 0], blurb: 'Shield 12; foes beside you must attack you.' } },
  scout: { name: 'Sky Scout', short: 'SCO', side: 'ally', hp: 26, move: 6, range: [1, 1], damage: 8, armor: 1, speed: 17, crit: 30, flies: true,
    color: '#e6a8ff', trim: '#ffffff', silhouette: 'wings-daggers',
    ability: { name: 'Gale Step', kind: 'dash', cooldown: 2, range: [0, 0], blurb: 'Dash up to 4 more tiles, then strike at +4.' } },
  imp: { name: 'Ash Imp', short: 'IMP', side: 'foe', hp: 18, move: 5, range: [1, 1], damage: 8, armor: 0, speed: 15, crit: 15,
    color: '#ff8a5d', trim: '#5e1f16', silhouette: 'horns-claws',
    ability: { name: 'Cinder Leap', kind: 'leap', cooldown: 3, range: [1, 1], damage: 10, blurb: 'Leaps in for 10 damage.' } },
  brute: { name: 'Cinder Brute', short: 'BRU', side: 'foe', hp: 42, move: 3, range: [1, 1], damage: 13, armor: 3, speed: 6, crit: 5,
    color: '#c94f4f', trim: '#2b1214', silhouette: 'bulk-fists',
    ability: { name: 'Slam', kind: 'slam', cooldown: 3, range: [1, 1], radius: 1, damage: 8, blurb: '8 dmg to everyone around it.' } },
  slinger: { name: 'Hex Slinger', short: 'HEX', side: 'foe', hp: 20, move: 4, range: [2, 4], damage: 8, armor: 0, speed: 12, crit: 10,
    color: '#a86fe0', trim: '#241233', silhouette: 'hood-orb',
    ability: { name: 'Venom Hex', kind: 'poison', cooldown: 3, range: [1, 4], damage: 5, blurb: '5 dmg and POISON 3/turn, -3 damage.' } },
  bat: { name: 'Gloom Bat', short: 'BAT', side: 'foe', hp: 20, move: 6, range: [1, 1], damage: 8, armor: 0, speed: 16, crit: 10, flies: true,
    color: '#6f7fd6', trim: '#141a38', silhouette: 'bat-wings',
    ability: { name: 'Drain', kind: 'drain', cooldown: 3, range: [1, 1], damage: 9, blurb: '9 dmg; heals itself for half.' } },
  revenant: { name: 'Stone Revenant', short: 'REV', side: 'foe', hp: 38, move: 2, range: [1, 2], damage: 11, armor: 5, speed: 5, crit: 5,
    color: '#9aa3b8', trim: '#ff7a3c', silhouette: 'cracked-statue',
    ability: { name: 'Quake', kind: 'quake', cooldown: 4, range: [1, 2], radius: 1, damage: 7, blurb: '7 dmg in an area and STUN.' } },
  bell: { name: 'The Drowned Bell', short: 'BELL', side: 'foe', hp: 78, move: 2, range: [1, 3], damage: 12, armor: 3, speed: 8, crit: 10, boss: true,
    color: '#d8b25e', trim: '#3a2b12', silhouette: 'great-bell',
    ability: { name: 'Drowning Toll', kind: 'toll', cooldown: 3, range: [0, 3], radius: 1, damage: 10, blurb: '10 dmg in an area and STUN.' } },
};

export const STATUS = {
  burn:   { label: 'BURN',   color: '#ff7a3c', turns: 2, tick: 3 },
  poison: { label: 'POISON', color: '#a8e063', turns: 3, tick: 3 },
  stun:   { label: 'STUN',   color: '#ffd97a', turns: 1, tick: 0 },
  shield: { label: 'SHIELD', color: '#57c7ff', turns: 99, tick: 0 },
  guard:  { label: 'GUARD',  color: '#b8c7ff', turns: 2, tick: 0 },
};

export const FONT = {
  title: '700 34px Georgia, "Times New Roman", serif',
  heading: '700 20px Georgia, "Times New Roman", serif',
  body: '600 15px "Segoe UI", system-ui, sans-serif',
  small: '600 13px "Segoe UI", system-ui, sans-serif',
  tiny: '700 11px "Segoe UI", system-ui, sans-serif',
  big: '800 54px Georgia, "Times New Roman", serif',
};
