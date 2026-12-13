// The tactics rules: movement over terrain costs, line of sight, hit-chance
// maths with a readable breakdown, damage, status effects and abilities.
// Every resolution returns a list of events so main.js can animate, float text,
// play sounds and write the log without the rules knowing about any of that.
import { BOARD, STATUS, TERRAIN } from './config.js';
import { addStatus, checkBattleEnd, hasStatus, livingUnits, pushLog, terrainAt, unitAt } from './state.js';

export const key = (x, y) => x + ',' + y;
export const manhattan = (ax, ay, bx, by) => Math.abs(ax - bx) + Math.abs(ay - by);
const inBoard = (x, y) => x >= 0 && y >= 0 && x < BOARD.cols && y < BOARD.rows;

export function moveCostFor(unit, terrainKey) {
  const terrain = TERRAIN[terrainKey];
  if (terrainKey === 'wall') return Infinity;
  if (unit.def.flies) return 1;
  return terrain.moveCost;
}

/** Dijkstra over terrain costs. Allies may be passed through, foes block. */
export function reachableTiles(battle, unit, budget = unit.def.move) {
  const best = new Map();
  const start = { x: unit.x, y: unit.y, cost: 0, path: [{ x: unit.x, y: unit.y }] };
  best.set(key(unit.x, unit.y), start);
  const queue = [start];
  while (queue.length) {
    queue.sort((a, b) => a.cost - b.cost);
    const node = queue.shift();
    if (node.cost > (best.get(key(node.x, node.y))?.cost ?? Infinity)) continue;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const x = node.x + dx, y = node.y + dy;
      if (!inBoard(x, y)) continue;
      const step = moveCostFor(unit, terrainAt(battle, x, y));
      if (!Number.isFinite(step)) continue;
      const occupant = unitAt(battle, x, y);
      if (occupant && occupant.side !== unit.side) continue;
      const cost = node.cost + step;
      if (cost > budget) continue;
      const known = best.get(key(x, y));
      if (!known || cost < known.cost) {
        const entry = { x, y, cost, path: [...node.path, { x, y }] };
        best.set(key(x, y), entry);
        queue.push(entry);
      }
    }
  }
  // A unit may end its move only on an empty tile (or where it stands).
  for (const [k, entry] of best) {
    const occupant = unitAt(battle, entry.x, entry.y);
    if (occupant && occupant !== unit) best.delete(k);
  }
  return best;
}

/** Tiles a unit could strike from where it stands (range ring, sight checked). */
export function attackTilesFrom(battle, unit, fromX = unit.x, fromY = unit.y, range = unit.def.range) {
  const tiles = [];
  for (let y = 0; y < BOARD.rows; y += 1) for (let x = 0; x < BOARD.cols; x += 1) {
    const dist = manhattan(fromX, fromY, x, y);
    if (dist < range[0] || dist > range[1]) continue;
    if (dist > 1 && !hasLineOfSight(battle, fromX, fromY, x, y)) continue;
    tiles.push({ x, y });
  }
  return tiles;
}

/** Bresenham sight line; ruin walls block, lanternwood only gives cover. */
export function hasLineOfSight(battle, ax, ay, bx, by) {
  let x = ax, y = ay;
  const dx = Math.abs(bx - ax), dy = Math.abs(by - ay);
  const sx = ax < bx ? 1 : -1, sy = ay < by ? 1 : -1;
  let err = dx - dy, guard = 0;
  while ((x !== bx || y !== by) && guard++ < 40) {
    const e2 = 2 * err;
    if (e2 > -dy) { err -= dy; x += sx; }
    if (e2 < dx) { err += dx; y += sy; }
    if ((x !== bx || y !== by) && TERRAIN[terrainAt(battle, x, y)].blocksSight) return false;
  }
  return true;
}

/** A guarding Bulwark taunts adjacent melee attackers onto itself. */
export function tauntBlocker(battle, attacker, target) {
  if (manhattan(attacker.x, attacker.y, target.x, target.y) > 1) return null;
  return livingUnits(battle, target.side).find((u) =>
    u !== target && hasStatus(u, 'guard') &&
    manhattan(attacker.x, attacker.y, u.x, u.y) <= 1) || null;
}

export function canAttack(battle, attacker, target, range = attacker.def.range) {
  if (!target?.alive || target.side === attacker.side) return 'Not an enemy';
  const dist = manhattan(attacker.x, attacker.y, target.x, target.y);
  if (dist < range[0]) return 'Too close — minimum range ' + range[0];
  if (dist > range[1]) return 'Out of range (' + dist + ' > ' + range[1] + ')';
  if (dist > 1 && !hasLineOfSight(battle, attacker.x, attacker.y, target.x, target.y)) return 'No line of sight — ruin wall';
  const taunter = tauntBlocker(battle, attacker, target);
  if (taunter) return taunter.name + ' is guarding — attack them first';
  return null;
}

/**
 * The damage forecast shown before committing: hit chance with every modifier
 * named, expected damage after armour, crit chance, and whether it kills.
 */
export function previewAttack(battle, attacker, target, ability = null) {
  const lines = [];
  let hit = 85;
  lines.push(['Base accuracy', '85%']);
  const attackerTerrain = TERRAIN[terrainAt(battle, attacker.x, attacker.y)];
  const targetTerrain = TERRAIN[terrainAt(battle, target.x, target.y)];
  if (attackerTerrain.height > targetTerrain.height) { hit += 10; lines.push(['High ground', '+10%']); }
  if (targetTerrain.height > attackerTerrain.height) { hit -= 10; lines.push(['Target above you', '-10%']); }
  const ignoresCover = ability?.kind === 'burn';
  if (targetTerrain.cover && !ignoresCover) { hit -= targetTerrain.cover; lines.push([targetTerrain.name + ' cover', '-' + targetTerrain.cover + '%']); }
  if (ignoresCover && targetTerrain.cover) lines.push(['Flare lights the cover', 'ignored']);
  const dist = manhattan(attacker.x, attacker.y, target.x, target.y);
  if (dist > 3) { hit -= (dist - 3) * 5; lines.push(['Long shot', '-' + (dist - 3) * 5 + '%']); }
  hit = Math.max(20, Math.min(100, hit));
  let raw = (ability ? ability.damage : attacker.def.damage) + (attacker.dashBonus || 0);
  if (attackerTerrain.height > targetTerrain.height) raw += 2;
  if (hasStatus(attacker, 'poison')) raw -= 3;
  const damage = Math.max(1, raw - target.def.armor);
  if (target.def.armor > 0) lines.push(['Armour ' + target.def.armor, raw + ' → ' + damage + ' dmg']);
  if (attacker.dashBonus) lines.push(['Gale Step momentum', '+' + attacker.dashBonus + ' dmg']);
  return {
    hit, damage, crit: attacker.def.crit, lines,
    kill: damage >= target.hp + target.shield,
    missReason: targetTerrain.cover && !ignoresCover ? targetTerrain.name + ' cover'
      : dist > 3 ? 'the long shot' : 'a quick dodge',
  };
}

export function applyDamage(battle, source, target, amount, events, label = '') {
  let remaining = amount;
  if (target.shield > 0) {
    const absorbed = Math.min(target.shield, remaining);
    target.shield -= absorbed; remaining -= absorbed;
    if (absorbed) events.push({ type: 'shield', unit: target, amount: absorbed, text: 'SHIELD -' + absorbed });
  }
  target.hp -= remaining;
  target.flash = 1;
  events.push({ type: 'damage', unit: target, amount, text: '-' + amount + (label ? ' ' + label : '') });
  if (source?.side === 'ally' && target.side === 'foe') battle.damageDealt += amount;
  if (target.hp <= 0 && target.alive) {
    target.hp = 0; target.alive = false;
    if (target.side === 'foe') battle.kills += 1; else battle.losses += 1;
    events.push({ type: 'death', unit: target, text: target.name + ' falls!' });
    pushLog(battle, target.name + ' falls!', target.side === 'foe' ? 'good' : 'bad');
  }
  return events;
}

export function applyHeal(battle, target, amount, events) {
  const healed = Math.min(amount, target.maxHp - target.hp);
  target.hp += healed;
  events.push({ type: 'heal', unit: target, amount: healed, text: '+' + healed + ' HP' });
  return healed;
}

/** Resolve one basic attack (or single-target ability) with its hit roll. */
export function resolveAttack(battle, attacker, target, ability = null) {
  const events = [];
  const preview = previewAttack(battle, attacker, target, ability);
  const roll = Math.floor(battle.random() * 100) + 1;
  attacker.facing = target.x >= attacker.x ? 1 : -1;
  if (roll > preview.hit) {
    events.push({ type: 'miss', unit: target, text: 'MISS — ' + preview.missReason + '!', preview });
    pushLog(battle, attacker.name + ' misses ' + target.name + ' (' + preview.missReason + ', rolled ' + roll + ' vs ' + preview.hit + '%).', 'warn');
    return events;
  }
  const crit = battle.random() * 100 < preview.crit;
  const damage = crit ? Math.round(preview.damage * 1.5) : preview.damage;
  applyDamage(battle, attacker, target, damage, events, crit ? 'CRIT!' : '');
  pushLog(battle, attacker.name + ' hits ' + target.name + ' for ' + damage + (crit ? ' (critical!)' : '') + '.', attacker.side === 'ally' ? 'good' : 'bad');
  if (target.alive && ability) applyAbilityStatus(battle, attacker, target, ability, events);
  if (ability?.kind === 'drain' && attacker.alive) applyHeal(battle, attacker, Math.floor(damage / 2), events);
  checkBattleEnd(battle);
  return events;
}

function applyAbilityStatus(battle, attacker, target, ability, events) {
  const map = { stun: 'stun', burn: 'burn', poison: 'poison' };
  const status = map[ability.kind];
  if (!status) return;
  addStatus(target, status, STATUS[status].turns);
  events.push({ type: 'status', unit: target, text: STATUS[status].label + '!' });
  pushLog(battle, target.name + ' is ' + STATUS[status].label.toLowerCase() + 'ed.', 'warn');
}

/** Area abilities: every unit in the square takes the hit (friendly fire on). */
export function resolveArea(battle, caster, cx, cy, ability) {
  const events = [];
  const radius = ability.radius || 1;
  const victims = livingUnits(battle).filter((u) =>
    Math.abs(u.x - cx) <= radius && Math.abs(u.y - cy) <= radius && u !== caster);
  events.push({ type: 'blast', x: cx, y: cy, radius, text: ability.name + '!' });
  for (const victim of victims) {
    const raw = ability.damage - (hasStatus(caster, 'poison') ? 3 : 0);
    applyDamage(battle, caster, victim, Math.max(1, raw - victim.def.armor), events);
    if (victim.alive && (ability.kind === 'quake' || ability.kind === 'toll')) {
      addStatus(victim, 'stun', 1);
      events.push({ type: 'status', unit: victim, text: 'STUN!' });
    }
    if (victim.alive && ability.kind === 'aoe') {
      addStatus(victim, 'burn', STATUS.burn.turns);
      events.push({ type: 'status', unit: victim, text: 'BURN!' });
    }
  }
  pushLog(battle, caster.name + ' unleashes ' + ability.name + ' — ' + victims.length + ' caught in it.', caster.side === 'ally' ? 'good' : 'bad');
  checkBattleEnd(battle);
  return events;
}

/** Self/ally abilities that need no enemy target. */
export function resolveSupport(battle, caster, target, ability) {
  const events = [];
  if (ability.kind === 'heal') {
    applyHeal(battle, target, ability.heal, events);
    target.shield = Math.max(target.shield, 8);
    events.push({ type: 'shield', unit: target, text: 'SHIELD +8' });
    pushLog(battle, caster.name + ' mends ' + target.name + '.', 'good');
  } else if (ability.kind === 'guard') {
    caster.shield = Math.max(caster.shield, 12);
    addStatus(caster, 'guard', STATUS.guard.turns);
    events.push({ type: 'shield', unit: caster, text: 'GUARD! SHIELD +12' });
    pushLog(battle, caster.name + ' raises the aegis — adjacent foes must face them.', 'good');
  }
  return events;
}

/**
 * Start-of-activation upkeep: shrine healing, burn/poison ticks, cooldowns.
 * Returns { events, stunned } — a stunned unit loses the activation.
 */
export function startActivation(battle, unit) {
  const events = [];
  unit.hasMoved = false; unit.hasActed = false; unit.dashBonus = 0;
  if (unit.cooldown > 0) unit.cooldown -= 1;
  const terrain = TERRAIN[terrainAt(battle, unit.x, unit.y)];
  if (terrain.heal && unit.hp < unit.maxHp) {
    applyHeal(battle, unit, terrain.heal, events);
    pushLog(battle, unit.name + ' rests at the shrine (+' + terrain.heal + ' HP).', 'good');
  }
  for (const status of ['burn', 'poison']) {
    if (hasStatus(unit, status)) {
      applyDamage(battle, null, unit, STATUS[status].tick, events, STATUS[status].label);
      unit.statuses[status] -= 1;
      pushLog(battle, unit.name + ' suffers ' + STATUS[status].label.toLowerCase() + ' (' + STATUS[status].tick + ').', 'warn');
      if (!unit.alive) break;
    }
  }
  if (hasStatus(unit, 'guard')) unit.statuses.guard -= 1;
  checkBattleEnd(battle);
  const stunned = unit.alive && hasStatus(unit, 'stun');
  if (stunned) {
    unit.statuses.stun = 0;
    events.push({ type: 'status', unit, text: 'STUNNED — turn lost!' });
    pushLog(battle, unit.name + ' is stunned and loses the turn.', 'warn');
  }
  return { events, stunned };
}

/** End-of-activation: ash vents burn whoever lingers on them. */
export function endActivation(battle, unit) {
  const events = [];
  const terrain = TERRAIN[terrainAt(battle, unit.x, unit.y)];
  if (unit.alive && terrain.hazard && !unit.def.flies) {
    applyDamage(battle, null, unit, terrain.hazard, events, 'VENT');
    pushLog(battle, unit.name + ' lingers on an ash vent (-' + terrain.hazard + ').', 'warn');
    checkBattleEnd(battle);
  }
  return events;
}

/** Every tile the opposing side could strike next activation (danger zone). */
export function threatTiles(battle, side) {
  const threatened = new Set();
  for (const unit of livingUnits(battle, side)) {
    for (const tile of reachableTiles(battle, unit).values()) {
      for (const hit of attackTilesFrom(battle, unit, tile.x, tile.y)) threatened.add(key(hit.x, hit.y));
    }
  }
  return threatened;
}
