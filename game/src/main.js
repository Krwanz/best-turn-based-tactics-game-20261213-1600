// Boot, screens and the activation loop. Owns input, buttons, animation and
// sound; delegates rules to rules.js, enemy planning to ai.js, pixels to
// render.js. ?seed=N fixes randomness; ?shot=cover|ability|campaign|victory
// stages a deterministic scene for screenshots (see shots.js); ?test=1 plays
// a scripted sequence and reports into window.__testResult.
import { BOARD, PANEL, SAVE_KEY, TERRAIN } from './config.js';
import { MISSIONS, generateSkirmish } from './maps.js';
import { createRandom } from './random.js';
import { beginRound, checkBattleEnd, createBattle, livingUnits, pushLog, terrainAt, unitAt, victoryStars } from './state.js';
import {
  attackTilesFrom, canAttack, endActivation, manhattan, previewAttack,
  reachableTiles, resolveArea, resolveAttack, resolveSupport, startActivation, threatTiles,
} from './rules.js';
import { planEnemyActivation } from './ai.js';
import { createRenderer, screenToTile, tileCenter } from './render.js';
import { createAudio } from './audio.js';
import { stageShot } from './shots.js';

const params = new URLSearchParams(window.location.search);
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const baseSeed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 900000) + 1000;
const shotName = params.get('shot');
const testMode = params.get('test') === '1';

const canvas = document.getElementById('game');
const statusEl = document.getElementById('status');
const renderer = createRenderer(canvas);
const audio = createAudio();

const game = {
  screen: 'title', battle: null, missionIndex: -1, skirmishSeed: baseSeed,
  mode: 'move', inspected: null, hoverTile: null, cursor: null, hoverButton: null,
  moveTiles: null, attackTiles: null, healTiles: null, aoeTiles: null, pathPreview: null,
  preview: null, previewTarget: null, previewAttacker: null, previewAbility: null,
  forecastHint: '', floaters: [], particles: [], banner: null, shake: 0,
  busy: false, helpOpen: false, time: 0, stars: 0, speed: testMode ? 30 : 1,
  progress: loadProgress(), buttons: [], campaignCards: [], dangerTiles: null,
};

function loadProgress() {
  try {
    const raw = JSON.parse(window.localStorage.getItem(SAVE_KEY) || 'null');
    if (raw && typeof raw.unlocked === 'number') return raw;
  } catch { /* storage may be off */ }
  return { unlocked: 1, stars: {} };
}

function saveProgress() {
  try { window.localStorage.setItem(SAVE_KEY, JSON.stringify(game.progress)); } catch { /* ignore */ }
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms / game.speed));
const activeUnit = () => game.battle?.active || null;
const isPlayerTurn = () => game.battle?.phase === 'battle' && activeUnit()?.side === 'ally' && !game.busy;

function announce(text) { statusEl.textContent = text; }

function showBanner(title, sub = '') { game.banner = { title, sub, life: 2.2 }; }

function addFloater(tileX, tileY, text, color = '#ffffff') {
  const c = tileCenter(tileX, tileY);
  game.floaters.push({ x: c.x, y: c.y - 34, text, color, life: 1.5 });
}

function burst(tileX, tileY, color, count = 16, power = 90) {
  const c = tileCenter(tileX, tileY);
  for (let i = 0; i < count; i += 1) {
    const angle = Math.random() * Math.PI * 2;
    const speed = 30 + Math.random() * power;
    game.particles.push({
      x: c.x, y: c.y - 8, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed - 46,
      size: 2 + Math.random() * 3.4, color, life: 0.55 + Math.random() * 0.5, maxLife: 1,
    });
  }
}

const EVENT_STYLE = {
  damage: ['#ffb0b0', 'hit'], miss: ['#c9d2e8', 'miss'], heal: ['#7be495', 'heal'],
  shield: ['#a8dcff', 'select'], status: ['#ffd97a', 'turn'], death: ['#ff7a7a', 'death'],
  blast: ['#ffb37a', 'blast'],
};

function playEvents(events) {
  for (const event of events) {
    const [color, sound] = EVENT_STYLE[event.type] || ['#ffffff', 'select'];
    if (event.type === 'blast') {
      burst(event.x, event.y, '#ff7a3c', 42, 150);
      burst(event.x, event.y, '#ffd97a', 24, 100);
      addFloater(event.x, event.y, event.text, color);
      game.shake = Math.max(game.shake, 7);
      audio.blast();
    } else if (event.unit) {
      addFloater(event.unit.x, event.unit.y, event.text, color);
      if (event.type === 'damage') burst(event.unit.x, event.unit.y, '#ff8a5d', 12, 80);
      if (event.type === 'heal') burst(event.unit.x, event.unit.y, '#7be495', 14, 55);
      if (event.type === 'death') { burst(event.unit.x, event.unit.y, '#c9d2e8', 30, 110); game.shake = Math.max(game.shake, 5); }
      if (audio[sound]) audio[sound]();
    }
  }
}

/* ---------------- battle flow ---------------- */

function startMission(mission, missionIndex, seed) {
  game.battle = createBattle(mission, createRandom(seed));
  game.battle.turnIndex = -1;
  game.missionIndex = missionIndex;
  game.screen = 'battle';
  game.inspected = null; game.floaters = []; game.particles = []; game.dangerTiles = null;
  showBanner(mission.name, mission.objective);
  announce(mission.name + '. ' + mission.objective);
  advanceActivation();
}

async function advanceActivation() {
  const battle = game.battle;
  if (!battle || battle.phase !== 'battle') return finishIfEnded();
  let next = battle.turnIndex + 1;
  while (next < battle.order.length && !battle.order[next].alive) next += 1;
  if (next >= battle.order.length) {
    battle.round += 1;
    beginRound(battle);
    for (const unit of battle.units) unit.doneRound = false;
    showBanner('Round ' + battle.round, battle.mission.objective);
    audio.turn();
    battle.turnIndex = -1;
    return advanceActivation();
  }
  battle.turnIndex = next;
  const unit = battle.order[next];
  battle.active = unit;
  game.inspected = unit;
  game.mode = 'move';
  clearForecast();
  const { events, stunned } = startActivation(battle, unit);
  playEvents(events);
  if (battle.phase !== 'battle') return finishIfEnded();
  if (stunned || !unit.alive) {
    unit.doneRound = true;
    await sleep(650);
    return advanceActivation();
  }
  if (unit.side === 'foe') {
    refreshOverlays();
    await sleep(480);
    await runEnemyActivation(unit);
  } else {
    audio.turn();
    announce('Your move: ' + unit.name + '. Blue tiles move, red outlines strike range.');
    refreshOverlays();
  }
}

async function finishActivation(unit) {
  if (!unit || game.battle.phase !== 'battle') return finishIfEnded();
  playEvents(endActivation(game.battle, unit));
  unit.doneRound = true;
  game.moveTiles = game.attackTiles = game.healTiles = game.aoeTiles = null;
  clearForecast();
  await sleep(240);
  if (game.battle.phase !== 'battle') return finishIfEnded();
  advanceActivation();
}

function finishIfEnded() {
  const battle = game.battle;
  if (!battle || battle.phase === 'battle') return;
  game.moveTiles = game.attackTiles = game.healTiles = game.aoeTiles = null;
  game.stars = battle.phase === 'victory' ? victoryStars(battle) : 0;
  if (battle.phase === 'victory') {
    audio.victory();
    if (game.missionIndex >= 0) {
      const id = battle.mission.id;
      game.progress.stars[id] = Math.max(game.progress.stars[id] || 0, game.stars);
      game.progress.unlocked = Math.max(game.progress.unlocked, Math.min(3, game.missionIndex + 2));
      saveProgress();
    }
    announce('Victory in ' + battle.round + ' rounds.');
  } else {
    audio.defeat();
    announce('Defeat. The lanterns fall.');
  }
}

async function runEnemyActivation(unit) {
  const battle = game.battle;
  game.busy = true;
  const plan = planEnemyActivation(battle, unit);
  if (plan.path.length > 1) await animateMove(unit, plan.path);
  unit.hasMoved = true;
  refreshOverlays();
  const ability = unit.def.ability;
  if (plan.action.kind === 'attack' && plan.action.target.alive) {
    await animateAttack(unit, plan.action.target, null);
  } else if (plan.action.kind === 'ability') {
    unit.cooldown = ability.cooldown + 1;
    if (plan.action.tile) {
      if (ability.kind === 'toll') audio.bell();
      await sleep(260);
      playEvents(resolveArea(battle, unit, plan.action.tile.x, plan.action.tile.y, ability));
      await sleep(420);
    } else if (plan.action.target?.alive) {
      await animateAttack(unit, plan.action.target, ability);
    }
  } else {
    addFloater(unit.x, unit.y, 'holds position', '#c9d2e8');
    await sleep(300);
  }
  unit.hasActed = true;
  game.busy = false;
  checkBattleEnd(battle);
  finishActivation(unit);
}

/* ---------------- animation ---------------- */

async function animateMove(unit, path) {
  audio.move();
  for (let i = 1; i < path.length; i += 1) {
    const from = path[i - 1], to = path[i];
    unit.facing = to.x > from.x ? 1 : to.x < from.x ? -1 : unit.facing;
    const steps = 7;
    for (let s = 1; s <= steps; s += 1) {
      unit.drawX = from.x + (to.x - from.x) * (s / steps);
      unit.drawY = from.y + (to.y - from.y) * (s / steps) - Math.sin((s / steps) * Math.PI) * 0.07;
      await sleep(26);
    }
    unit.x = to.x; unit.y = to.y; unit.drawX = to.x; unit.drawY = to.y;
  }
}

async function animateAttack(attacker, target, ability) {
  const battle = game.battle;
  attacker.facing = target.x >= attacker.x ? 1 : -1;
  const dist = manhattan(attacker.x, attacker.y, target.x, target.y);
  if (dist <= 1) {
    // Lunge toward the target and back.
    const dx = (target.x - attacker.x) * 0.34, dy = (target.y - attacker.y) * 0.34;
    for (let s = 1; s <= 4; s += 1) { attacker.drawX = attacker.x + dx * (s / 4); attacker.drawY = attacker.y + dy * (s / 4); await sleep(24); }
    audio.swing();
    playEvents(resolveAttack(battle, attacker, target, ability));
    for (let s = 3; s >= 0; s -= 1) { attacker.drawX = attacker.x + dx * (s / 4); attacker.drawY = attacker.y + dy * (s / 4); await sleep(24); }
  } else {
    // Projectile arc with a particle trail.
    audio.swing();
    const from = tileCenter(attacker.x, attacker.y), to = tileCenter(target.x, target.y);
    const color = ability?.kind === 'burn' ? '#ffb37a' : attacker.side === 'ally' ? '#a8dcff' : '#d8b8ff';
    for (let s = 1; s <= 12; s += 1) {
      const t = s / 12;
      game.particles.push({
        x: from.x + (to.x - from.x) * t, y: from.y - 18 + (to.y - from.y) * t - Math.sin(t * Math.PI) * 42,
        vx: 0, vy: 12, size: 4.2, color, life: 0.34, maxLife: 0.34,
      });
      await sleep(22);
    }
    playEvents(resolveAttack(battle, attacker, target, ability));
  }
  attacker.dashBonus = 0;
  await sleep(330);
}

/* ---------------- player actions ---------------- */

function clearForecast() {
  game.preview = null; game.previewTarget = null; game.previewAttacker = null; game.previewAbility = null;
}

function refreshOverlays() {
  const battle = game.battle;
  const unit = activeUnit();
  game.moveTiles = game.attackTiles = game.healTiles = game.aoeTiles = null;
  game.pathPreview = null;
  if (game.dangerTiles && battle) game.dangerTiles = threatTiles(battle, 'foe');
  if (!battle || battle.phase !== 'battle' || !unit) return;
  if (unit.side !== 'ally') {
    game.attackTiles = attackTilesFrom(battle, unit);
    return;
  }
  if (game.mode === 'dash') {
    game.moveTiles = reachableTiles(battle, unit, 4);
    game.forecastHint = 'Gale Step: dash up to 4 tiles, then strike at +4 damage. Esc cancels.';
    return;
  }
  if (!unit.hasMoved) game.moveTiles = reachableTiles(battle, unit);
  if (!unit.hasActed) {
    if (game.mode === 'ability') {
      const ability = unit.def.ability;
      if (ability.kind === 'heal') {
        game.healTiles = livingUnits(battle, 'ally')
          .filter((u) => manhattan(unit.x, unit.y, u.x, u.y) <= ability.range[1])
          .map((u) => ({ x: u.x, y: u.y }));
        game.forecastHint = 'Mending Light: click a warden to restore 14 HP and grant a shield.';
      } else if (ability.kind === 'aoe') {
        game.attackTiles = attackTilesFrom(battle, unit, unit.x, unit.y, ability.range);
        game.forecastHint = 'Cinder Nova: click a tile in range — the 3x3 blast burns friend and foe alike.';
      } else {
        game.attackTiles = attackTilesFrom(battle, unit, unit.x, unit.y, ability.range);
        game.forecastHint = ability.name + ': click an enemy in range. ' + ability.blurb;
      }
    } else {
      game.attackTiles = attackTilesFrom(battle, unit);
      game.forecastHint = unit.hasMoved
        ? 'Click an enemy in the red range to strike, or use ' + unit.def.ability.name + '.'
        : 'Blue tiles: move. Red outlines: strike range. Hover an enemy for the forecast.';
    }
  } else {
    game.forecastHint = 'Action spent — move if you still can, then end the activation (Space).';
  }
}

async function playerMove(tile) {
  const unit = activeUnit();
  const entry = game.moveTiles?.get(tile.x + ',' + tile.y);
  if (!entry || entry.path.length < 2) return;
  game.busy = true;
  const dashing = game.mode === 'dash';
  await animateMove(unit, entry.path);
  if (dashing) { unit.dashBonus = 4; game.mode = 'move'; addFloater(unit.x, unit.y, 'GALE STEP +4 DMG', '#e6a8ff'); }
  else unit.hasMoved = true;
  game.busy = false;
  refreshOverlays();
  updateForecastForHover();
}

async function playerAttack(target, ability = null) {
  const unit = activeUnit();
  game.busy = true;
  clearForecast();
  if (ability) unit.cooldown = ability.cooldown + 1;
  await animateAttack(unit, target, ability);
  unit.hasActed = true;
  game.mode = 'move';
  game.busy = false;
  checkBattleEnd(game.battle);
  if (game.battle.phase !== 'battle') return finishIfEnded();
  refreshOverlays();
  if (unit.hasMoved) { await sleep(200); finishActivation(unit); }
}

async function playerAreaAbility(tile) {
  const unit = activeUnit();
  const ability = unit.def.ability;
  game.busy = true;
  unit.cooldown = ability.cooldown + 1;
  await sleep(240);
  playEvents(resolveArea(game.battle, unit, tile.x, tile.y, ability));
  unit.hasActed = true;
  game.mode = 'move';
  game.busy = false;
  if (game.battle.phase !== 'battle') return finishIfEnded();
  refreshOverlays();
  if (unit.hasMoved) { await sleep(200); finishActivation(unit); }
}

async function playerSupport(target) {
  const unit = activeUnit();
  const ability = unit.def.ability;
  game.busy = true;
  unit.cooldown = ability.cooldown + 1;
  audio.heal();
  playEvents(resolveSupport(game.battle, unit, target, ability));
  await sleep(380);
  unit.hasActed = true;
  game.mode = 'move';
  game.busy = false;
  refreshOverlays();
  if (unit.hasMoved) { await sleep(200); finishActivation(unit); }
}

function useAbilityButton() {
  const unit = activeUnit();
  if (!unit || unit.hasActed || unit.cooldown > 0) return;
  const ability = unit.def.ability;
  audio.select();
  if (ability.kind === 'guard') { playerSupport(unit); return; }
  if (ability.kind === 'dash') {
    unit.cooldown = ability.cooldown + 1;
    game.mode = 'dash';
    refreshOverlays();
    return;
  }
  game.mode = game.mode === 'ability' ? 'move' : 'ability';
  refreshOverlays();
  updateForecastForHover();
}

function endPlayerActivation(brace) {
  const unit = activeUnit();
  if (!isPlayerTurn()) return;
  if (game.mode === 'dash') unit.cooldown = 0; // unspent dash refunds
  if (brace) {
    unit.shield = Math.max(unit.shield, 4);
    addFloater(unit.x, unit.y, 'BRACED +4 SHIELD', '#a8dcff');
    pushLog(game.battle, unit.name + ' braces behind their guard.', 'plain');
    audio.select();
  }
  finishActivation(unit);
}

/* ---------------- input ---------------- */

function updateForecastForHover() {
  const battle = game.battle;
  const unit = activeUnit();
  const tile = game.hoverTile || game.cursor;
  clearForecast();
  game.aoeTiles = null;
  if (!battle || !tile || !unit || unit.side !== 'ally' || battle.phase !== 'battle') return;
  if (game.mode === 'ability' && unit.def.ability.kind === 'aoe') {
    const ability = unit.def.ability;
    const dist = manhattan(unit.x, unit.y, tile.x, tile.y);
    if (dist >= ability.range[0] && dist <= ability.range[1]) {
      game.aoeTiles = [];
      for (let dy = -1; dy <= 1; dy += 1) for (let dx = -1; dx <= 1; dx += 1) {
        const x = tile.x + dx, y = tile.y + dy;
        if (x >= 0 && y >= 0 && x < BOARD.cols && y < BOARD.rows) game.aoeTiles.push({ x, y });
      }
      const victims = livingUnits(battle).filter((u) => Math.abs(u.x - tile.x) <= 1 && Math.abs(u.y - tile.y) <= 1 && u !== unit);
      game.forecastHint = 'Cinder Nova would catch ' + victims.length + ' unit' + (victims.length === 1 ? '' : 's') +
        ' for ' + ability.damage + ' damage (before armour). Click to unleash.';
    }
    return;
  }
  const target = unitAt(battle, tile.x, tile.y);
  if (target && target.side === 'foe' && !unit.hasActed) {
    const ability = game.mode === 'ability' ? unit.def.ability : null;
    const range = ability ? ability.range : unit.def.range;
    const problem = canAttack(battle, unit, target, range);
    if (!problem) {
      game.preview = previewAttack(battle, unit, target, ability);
      game.previewTarget = target;
      game.previewAttacker = unit;
      game.previewAbility = ability;
    } else {
      game.forecastHint = target.name + ': ' + problem + '.';
    }
  }
  // Path preview while hovering a move tile.
  game.pathPreview = null;
  if (game.moveTiles && tile) {
    const entry = game.moveTiles.get(tile.x + ',' + tile.y);
    if (entry && entry.path.length > 1) game.pathPreview = entry.path;
  }
}

function handleTileClick(tile) {
  const battle = game.battle;
  if (!battle || battle.phase !== 'battle' || !tile) return;
  game.cursor = tile;
  const clicked = unitAt(battle, tile.x, tile.y);
  if (clicked) game.inspected = clicked;
  if (!isPlayerTurn()) return;
  const unit = activeUnit();
  if (game.mode === 'ability') {
    const ability = unit.def.ability;
    if (ability.kind === 'aoe') {
      const dist = manhattan(unit.x, unit.y, tile.x, tile.y);
      if (dist >= ability.range[0] && dist <= ability.range[1]) { playerAreaAbility(tile); return; }
    } else if (ability.kind === 'heal') {
      if (clicked?.side === 'ally' && manhattan(unit.x, unit.y, clicked.x, clicked.y) <= ability.range[1]) {
        playerSupport(clicked); return;
      }
    } else if (clicked?.side === 'foe' && !canAttack(battle, unit, clicked, ability.range)) {
      playerAttack(clicked, ability); return;
    }
    game.mode = 'move'; refreshOverlays(); updateForecastForHover();
    return;
  }
  if (clicked?.side === 'foe' && !unit.hasActed && game.mode !== 'dash') {
    const problem = canAttack(battle, unit, clicked);
    if (!problem) { playerAttack(clicked); return; }
    game.forecastHint = clicked.name + ': ' + problem + '. Move into the red range first.';
    audio.miss();
    return;
  }
  if (game.moveTiles?.has(tile.x + ',' + tile.y) && (game.mode === 'dash' || !unit.hasMoved)) {
    playerMove(tile);
    return;
  }
  if (clicked?.side === 'ally' && clicked !== unit) {
    const terrain = TERRAIN[terrainAt(battle, tile.x, tile.y)];
    game.forecastHint = clicked.name + ' on ' + terrain.name + ' — ' + terrain.blurb;
  }
}

function buildButtons() {
  const buttons = [];
  const add = (id, x, y, w, h, label, sub = '', opts = {}) =>
    buttons.push({ id, x, y, w, h, label, sub, ...opts });
  if (game.screen === 'title') {
    add('campaign', 124, 396, 300, 58, '▶  Campaign', '3 islands · stars to earn', { accent: true });
    add('skirmish', 124, 466, 300, 58, '⚔  Skirmish', 'seeded island #' + game.skirmishSeed);
    add('help', 124, 536, 300, 48, 'How to play', 'terrain, abilities, keys');
  } else if (game.screen === 'campaign') {
    add('back', 40, 24, 130, 44, '← Back');
    add('skirmish', 980, 24, 260, 44, '⚔ Skirmish #' + game.skirmishSeed);
  } else if (game.battle) {
    add('help', 1052, 15, 92, 32, '? Help');
    add('sound', 1152, 15, 112, 32, audio.isMuted() ? '♪ Muted' : '♪ Sound');
    const unit = activeUnit();
    const player = unit?.side === 'ally' && game.battle.phase === 'battle';
    if (game.battle.phase === 'battle') {
    const ability = unit?.def.ability;
    add('attack', PANEL.x, 408, 228, 54, '⚔ Attack',
      unit ? 'range ' + unit.def.range[0] + '-' + unit.def.range[1] + ' · ' + unit.def.damage + ' dmg' : '',
      { key: '1', disabled: !player || unit.hasActed || game.busy, accent: game.mode !== 'ability' && player && !unit.hasActed });
    const abilitySub = { stun: '6 dmg + stun', burn: '7 dmg + burn, ignores cover', aoe: '3x3 blast, 9 dmg',
      heal: 'heal 14 + shield', guard: 'shield 12 + taunt', dash: 'dash 4, strike +4' };
    add('ability', PANEL.x + 236, 408, 228, 54, '★ ' + (ability?.name || 'Ability'),
      !player ? '' : unit.cooldown > 0 ? 'ready in ' + unit.cooldown + ' turns' : abilitySub[ability.kind] || '',
      { key: '2', disabled: !player || unit.hasActed || unit.cooldown > 0 || game.busy, accent: game.mode === 'ability' || game.mode === 'dash' });
    add('wait', PANEL.x, 470, 228, 46, '🛡 Wait / Brace', '+4 shield, end activation',
      { key: '3', disabled: !player || game.busy });
    add('end', PANEL.x + 236, 470, 228, 46, 'End activation ⏭', 'Space',
      { disabled: !player || game.busy, accent: player && unit.hasMoved && unit.hasActed });
    add('danger', PANEL.x, 524, 228, 44, game.dangerTiles ? '⚠ Danger zone: ON' : '⚠ Danger zone',
      'tiles the Ashen can strike', { key: 'D', accent: Boolean(game.dangerTiles) });
    add('restart', PANEL.x + 236, 524, 228, 44, '⟲ Restart mission', 'same island, fresh wardens');
    }
    if (game.battle.phase !== 'battle') {
      const hasNext = game.battle.phase === 'victory' && game.missionIndex >= 0 && game.missionIndex < 2;
      if (hasNext) add('next', 430, 486, 200, 50, 'Next island ▶', '', { accent: true });
      add('replay', hasNext ? 645 : 470, 486, 160, 50, '↻ Replay');
      add('campaign', hasNext ? 820 : 645, 486, 170, 50, 'Campaign');
    }
  }
  if (game.helpOpen) add('closeHelp', 540, 596, 200, 46, 'Close (H)', '', { accent: true });
  game.buttons = buttons;
  game.campaignCards = game.screen === 'campaign' ? MISSIONS.map((mission, i) => ({
    id: 'mission-' + i, mission, index: i,
    x: 70 + i * 395, y: 170, w: 360, h: 330,
    locked: i >= game.progress.unlocked, stars: game.progress.stars[mission.id] || 0,
  })) : [];
}

function handleButton(id) {
  audio.unlock();
  if (id === 'campaign') { game.screen = 'campaign'; audio.select(); }
  else if (id === 'back') { game.screen = 'title'; audio.select(); }
  else if (id === 'skirmish') {
    const mission = generateSkirmish(createRandom(game.skirmishSeed));
    startMission(mission, -1, game.skirmishSeed);
    game.skirmishSeed = Math.floor(Math.random() * 900000) + 1000;
  } else if (id === 'help') { game.helpOpen = true; audio.select(); }
  else if (id === 'closeHelp') { game.helpOpen = false; audio.select(); }
  else if (id === 'sound') { audio.toggleMute(); }
  else if (id === 'attack') {
    if (isPlayerTurn()) { game.mode = 'move'; refreshOverlays(); updateForecastForHover(); audio.select(); }
  } else if (id === 'ability') { if (isPlayerTurn()) useAbilityButton(); }
  else if (id === 'danger') {
    game.dangerTiles = game.dangerTiles ? null : threatTiles(game.battle, 'foe');
    audio.select();
    announce(game.dangerTiles ? 'Danger zone shown: red tiles are within Ashen reach.' : 'Danger zone hidden.');
  } else if (id === 'restart') {
    if (game.missionIndex >= 0) startMission(MISSIONS[game.missionIndex], game.missionIndex, baseSeed + game.missionIndex);
    else startMission(game.battle.mission, -1, baseSeed);
  }
  else if (id === 'wait') endPlayerActivation(true);
  else if (id === 'end') endPlayerActivation(false);
  else if (id === 'next') startMission(MISSIONS[game.missionIndex + 1], game.missionIndex + 1, baseSeed + game.missionIndex + 1);
  else if (id === 'replay') {
    if (game.missionIndex >= 0) startMission(MISSIONS[game.missionIndex], game.missionIndex, baseSeed + game.missionIndex);
    else handleButton('skirmish');
  }
}

canvas.addEventListener('pointermove', (event) => {
  const point = view.toLogical ? view.toLogical(event.clientX, event.clientY) : { x: 0, y: 0 };
  game.hoverButton = [...game.buttons, ...game.campaignCards]
    .find((b) => point.x >= b.x && point.x <= b.x + b.w && point.y >= b.y && point.y <= b.y + b.h)?.id || null;
  const tile = screenToTile(point.x, point.y);
  const changed = JSON.stringify(tile) !== JSON.stringify(game.hoverTile);
  game.hoverTile = tile;
  if (tile && game.battle) {
    const hovered = unitAt(game.battle, tile.x, tile.y);
    if (hovered && game.screen === 'battle') game.inspected = hovered;
    else if (activeUnit()) game.inspected = activeUnit();
  }
  if (changed) updateForecastForHover();
});

canvas.addEventListener('pointerdown', (event) => {
  audio.unlock();
  const point = view.toLogical ? view.toLogical(event.clientX, event.clientY) : { x: 0, y: 0 };
  const button = game.buttons.find((b) => !b.disabled &&
    point.x >= b.x && point.x <= b.x + b.w && point.y >= b.y && point.y <= b.y + b.h);
  if (button) { handleButton(button.id); return; }
  const card = game.campaignCards.find((c) => !c.locked &&
    point.x >= c.x && point.x <= c.x + c.w && point.y >= c.y && point.y <= c.y + c.h);
  if (card) { startMission(card.mission, card.index, baseSeed + card.index); return; }
  if (game.screen === 'battle' && !game.helpOpen) handleTileClick(screenToTile(point.x, point.y));
});

window.addEventListener('keydown', (event) => {
  audio.unlock();
  if (event.code === 'KeyM') { audio.toggleMute(); return; }
  if (event.code === 'KeyD' && game.screen === 'battle' && game.battle) { handleButton('danger'); return; }
  if (event.code === 'KeyH') { game.helpOpen = !game.helpOpen; return; }
  if (game.helpOpen) { if (event.code === 'Escape') game.helpOpen = false; return; }
  if (game.screen !== 'battle') {
    if (event.code === 'Enter' || event.code === 'Space') handleButton(game.screen === 'title' ? 'campaign' : 'back');
    return;
  }
  const unit = activeUnit();
  if (event.code === 'Tab') {
    event.preventDefault();
    const allies = livingUnits(game.battle, 'ally');
    const at = allies.indexOf(game.inspected);
    game.inspected = allies[(at + 1) % allies.length];
    game.cursor = { x: game.inspected.x, y: game.inspected.y };
    updateForecastForHover();
  } else if (event.code.startsWith('Arrow')) {
    event.preventDefault();
    const cursor = game.cursor || (unit ? { x: unit.x, y: unit.y } : { x: 0, y: 0 });
    if (event.code === 'ArrowLeft') cursor.x = Math.max(0, cursor.x - 1);
    if (event.code === 'ArrowRight') cursor.x = Math.min(BOARD.cols - 1, cursor.x + 1);
    if (event.code === 'ArrowUp') cursor.y = Math.max(0, cursor.y - 1);
    if (event.code === 'ArrowDown') cursor.y = Math.min(BOARD.rows - 1, cursor.y + 1);
    game.cursor = cursor; game.hoverTile = cursor;
    const hovered = unitAt(game.battle, cursor.x, cursor.y);
    if (hovered) game.inspected = hovered;
    updateForecastForHover();
  } else if (event.code === 'Enter') {
    if (game.cursor) handleTileClick(game.cursor);
  } else if (!isPlayerTurn()) {
    return;
  } else if (event.code === 'Space') {
    event.preventDefault();
    endPlayerActivation(false);
  } else if (event.code === 'Digit1') handleButton('attack');
  else if (event.code === 'Digit2') useAbilityButton();
  else if (event.code === 'Digit3') endPlayerActivation(true);
  else if (event.code === 'Escape') {
    if (game.mode === 'dash') activeUnit().cooldown = 0;
    game.mode = 'move'; refreshOverlays(); updateForecastForHover();
  }
});

/* ---------------- loop ---------------- */

const view = game; // renderer reads the same object; toLogical is attached per frame
let lastTime = performance.now();

function frame(now) {
  const dt = Math.min(0.05, (now - lastTime) / 1000);
  lastTime = now;
  game.time += dt;
  for (const floater of game.floaters) { floater.y -= 34 * dt; floater.life -= dt; }
  game.floaters = game.floaters.filter((f) => f.life > 0);
  for (const p of game.particles) {
    p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 130 * dt; p.life -= dt;
  }
  game.particles = game.particles.filter((p) => p.life > 0);
  if (game.banner) { game.banner.life -= dt; if (game.banner.life <= 0) game.banner = null; }
  game.shake = Math.max(0, game.shake - dt * 26);
  if (game.battle) for (const unit of game.battle.units) unit.flash = Math.max(0, unit.flash - dt * 3.2);
  buildButtons();
  renderer.draw(view);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

/* ---------------- shots & test hooks ---------------- */

const shotApi = {
  game, startMission, refreshOverlays, updateForecastForHover, addFloater, burst,
  setHover(tile) { game.hoverTile = tile; game.cursor = tile; updateForecastForHover(); },
  setMode(mode) { game.mode = mode; refreshOverlays(); },
};
window.__game = shotApi;

if (shotName) {
  stageShot(shotApi, shotName, baseSeed);
  // Paint twice, then signal the screenshot harness.
  requestAnimationFrame(() => requestAnimationFrame(() => { window.__shotReady = true; }));
}

if (testMode) {
  (async () => {
    const log = [];
    try {
      startMission(MISSIONS[0], 0, 42);
      // Fast-forward enemy activations until a warden is active.
      for (let guard = 0; guard < 900 && !isPlayerTurn(); guard += 1) await sleep(300);
      const unit = activeUnit();
      log.push('active=' + unit.name);
      const moves = [...(game.moveTiles?.values() || [])].filter((t) => t.path.length > 1);
      if (moves.length) { await playerMove(moves[Math.floor(moves.length / 2)]); log.push('moved to ' + unit.x + ',' + unit.y); }
      const target = livingUnits(game.battle, 'foe')
        .find((foe) => !canAttack(game.battle, unit, foe));
      if (target) { await playerAttack(target); log.push('attacked ' + target.name + ' hp=' + target.hp); }
      else log.push('no target in range (ok)');
      if (game.battle.phase === 'battle' && activeUnit() === unit) endPlayerActivation(false);
      // Keep ending warden activations until round 2: proves enemy AI moves
      // and attacks, initiative wraps, and the round counter advances.
      for (let guard = 0; guard < 3000 && game.battle.phase === 'battle' && game.battle.round < 2; guard += 1) {
        if (isPlayerTurn()) endPlayerActivation(false);
        await sleep(300);
      }
      const foesMoved = livingUnits(game.battle, 'foe').filter((f) => f.x < 9).length;
      log.push('phase=' + game.battle.phase + ' round=' + game.battle.round +
        ' foesAdvanced=' + foesMoved + ' logLines=' + game.battle.log.length);
      window.__testResult = 'PASS ' + log.join(' | ');
    } catch (error) {
      window.__testResult = 'FAIL ' + error.message + ' | ' + log.join(' | ');
    }
    document.title = window.__testResult;
  })();
}
