// Battle state: builds a mission into units on a terrain grid, tracks whose
// activation it is (initiative order by speed), the combat log and the result.
// Rules that change state live in rules.js; this file only holds and queries it.
import { BOARD, CLASSES, TERRAIN_GLYPH } from './config.js';

let nextUnitId = 1;

export function makeUnit(classKey, x, y) {
  const def = CLASSES[classKey];
  return {
    id: nextUnitId++, classKey, def, name: def.name, side: def.side,
    x, y, drawX: x, drawY: y, facing: def.side === 'ally' ? 1 : -1,
    hp: def.hp, maxHp: def.hp, shield: 0,
    statuses: {}, cooldown: 0, alive: true,
    hasMoved: false, hasActed: false, dashBonus: 0, flash: 0, bobSeed: (x * 7 + y * 13) % 10,
  };
}

export function createBattle(mission, random) {
  const terrain = mission.rows.map((row) => [...row].map((glyph) => TERRAIN_GLYPH[glyph] || 'plain'));
  const units = [
    ...mission.allies.map(([cls, x, y]) => makeUnit(cls, x, y)),
    ...mission.foes.map(([cls, x, y]) => makeUnit(cls, x, y)),
  ];
  const battle = {
    mission, terrain, units, random,
    round: 1, order: [], turnIndex: 0, active: null,
    phase: 'battle', // battle | victory | defeat
    log: [], kills: 0, losses: 0, damageDealt: 0,
    startedAt: Date.now(),
  };
  beginRound(battle);
  pushLog(battle, mission.objective + '.', 'gold');
  return battle;
}

/** Initiative: fastest first; ties go to wardens, then to spawn order. */
export function initiativeOrder(battle) {
  return battle.units.filter((u) => u.alive).slice().sort((a, b) =>
    b.def.speed - a.def.speed ||
    (a.side === b.side ? a.id - b.id : a.side === 'ally' ? -1 : 1));
}

export function beginRound(battle) {
  battle.order = initiativeOrder(battle);
  battle.turnIndex = 0;
  for (const unit of battle.units) { unit.hasMoved = false; unit.hasActed = false; }
}

export function pushLog(battle, text, tone = 'plain') {
  battle.log.push({ text, tone });
  if (battle.log.length > 40) battle.log.shift();
}

export function unitAt(battle, x, y) {
  return battle.units.find((u) => u.alive && u.x === x && u.y === y) || null;
}

export function terrainAt(battle, x, y) {
  if (x < 0 || y < 0 || x >= BOARD.cols || y >= BOARD.rows) return 'wall';
  return battle.terrain[y][x];
}

export function livingUnits(battle, side) {
  return battle.units.filter((u) => u.alive && (!side || u.side === side));
}

export function hasStatus(unit, key) {
  return Boolean(unit.statuses[key] && unit.statuses[key] > 0);
}

export function addStatus(unit, key, turns) {
  unit.statuses[key] = Math.max(unit.statuses[key] || 0, turns);
}

/** Win/lose check after any death. Boss missions end when the boss falls. */
export function checkBattleEnd(battle) {
  if (battle.phase !== 'battle') return battle.phase;
  const allies = livingUnits(battle, 'ally').length;
  const foes = livingUnits(battle, 'foe');
  if (allies === 0) battle.phase = 'defeat';
  else if (battle.mission.bossObjective && !foes.some((u) => u.def.boss)) battle.phase = 'victory';
  else if (foes.length === 0) battle.phase = 'victory';
  if (battle.phase === 'victory') pushLog(battle, 'The island is safe. The lanterns burn on.', 'gold');
  if (battle.phase === 'defeat') pushLog(battle, 'The last lantern gutters out...', 'bad');
  return battle.phase;
}

/** Stars for a victory: finish under par and keep every warden standing. */
export function victoryStars(battle) {
  let stars = 1;
  if (battle.round <= battle.mission.par) stars += 1;
  if (battle.losses === 0) stars += 1;
  return stars;
}
