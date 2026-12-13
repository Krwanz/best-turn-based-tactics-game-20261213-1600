// Enemy AI: for one activation it scores every reachable tile against every
// attack or ability it could make from there — expected damage, kill bonus,
// target value, cover and high ground, hazard avoidance — then takes the best.
// With nothing in reach it advances toward the nearest warden, preferring
// cover, so the host presses the player instead of wandering.
import { TERRAIN } from './config.js';
import { livingUnits, terrainAt } from './state.js';
import { canAttack, manhattan, previewAttack, reachableTiles } from './rules.js';

const TARGET_VALUE = { mender: 14, mage: 12, archer: 10, scout: 8, captain: 8, bulwark: 2 };

function tileBonus(battle, unit, x, y) {
  const terrain = TERRAIN[terrainAt(battle, x, y)];
  let bonus = terrain.cover * 0.22 + terrain.height * 5;
  if (terrain.heal && unit.hp < unit.maxHp - 4) bonus += 8;
  if (terrain.hazard && !unit.def.flies) bonus -= 16;
  return bonus;
}

function attackScore(battle, unit, target, ability) {
  const preview = previewAttack(battle, unit, target, ability);
  let score = (preview.hit / 100) * preview.damage * 2.2;
  if (preview.kill) score += 34;
  score += TARGET_VALUE[target.classKey] || 5;
  score += (1 - target.hp / target.maxHp) * 10; // finish the wounded
  if (ability) score += ability.kind === 'stun' ? 13 : ability.kind === 'poison' ? 9 : 7;
  return score;
}

function areaScore(battle, unit, cx, cy, ability) {
  const victims = livingUnits(battle).filter((u) =>
    u !== unit && Math.abs(u.x - cx) <= ability.radius && Math.abs(u.y - cy) <= ability.radius);
  let score = 0;
  for (const victim of victims) {
    const damage = Math.max(1, ability.damage - victim.def.armor);
    score += victim.side !== unit.side ? damage * 2 + (damage >= victim.hp ? 30 : 0) : -damage * 2.4;
  }
  return victims.some((v) => v.side !== unit.side) ? score : -Infinity;
}

/** Plan one enemy activation: { path, action } where action may be a wait. */
export function planEnemyActivation(battle, unit) {
  const foes = livingUnits(battle, 'ally');
  const ability = unit.cooldown === 0 ? unit.def.ability : null;
  const home = { x: unit.x, y: unit.y };
  let best = { score: -Infinity, path: [{ ...home }], action: { kind: 'wait' } };

  for (const tile of reachableTiles(battle, unit).values()) {
    unit.x = tile.x; unit.y = tile.y; // score from the hypothetical tile
    const ground = tileBonus(battle, unit, tile.x, tile.y) - tile.cost * 0.15;
    // Basic attacks and single-target abilities.
    for (const target of foes) {
      if (!canAttack(battle, unit, target)) {
        const score = ground + attackScore(battle, unit, target, null);
        if (score > best.score) best = { score, path: tile.path, action: { kind: 'attack', target } };
      }
      if (ability && ['stun', 'burn', 'poison', 'drain', 'leap'].includes(ability.kind) &&
          !canAttack(battle, unit, target, ability.range)) {
        const score = ground + attackScore(battle, unit, target, ability) + 4;
        if (score > best.score) best = { score, path: tile.path, action: { kind: 'ability', target } };
      }
    }
    // Area abilities: slam/quake around itself, toll at range.
    if (ability && ['slam', 'quake'].includes(ability.kind)) {
      const score = ground + areaScore(battle, unit, tile.x, tile.y, ability);
      if (score > best.score) best = { score, path: tile.path, action: { kind: 'ability', tile: { x: tile.x, y: tile.y } } };
    }
    if (ability && ability.kind === 'toll') {
      for (const target of foes) {
        if (manhattan(tile.x, tile.y, target.x, target.y) <= ability.range[1]) {
          const score = ground + areaScore(battle, unit, target.x, target.y, ability) + 10;
          if (score > best.score) best = { score, path: tile.path, action: { kind: 'ability', tile: { x: target.x, y: target.y } } };
        }
      }
    }
    // No shot from here: value closing the distance, hugging cover.
    const nearest = Math.min(...foes.map((f) => manhattan(tile.x, tile.y, f.x, f.y)));
    const advance = ground - nearest * 2.6 + (nearest <= unit.def.range[1] + 1 ? 4 : 0);
    if (advance > best.score && best.action.kind === 'wait') {
      best = { score: advance, path: tile.path, action: { kind: 'wait' } };
    }
  }
  unit.x = home.x; unit.y = home.y;
  return best;
}
