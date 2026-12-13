// Screenshot scenes behind ?shot=cover|ability|campaign|victory. Each stages a
// real battle state (same units, terrain and rules the player gets) at a
// deterministic mid-game moment, so the frame is what the game truly looks
// like: cover = a bridge fight with move/range overlays and the damage
// forecast open; ability = Cinder Nova aimed at the Drowned Bell's guard;
// campaign = the three-island map; victory = the three-star results screen.
import { MISSIONS } from './maps.js';
import { createRandom } from './random.js';
import { createBattle, initiativeOrder, pushLog } from './state.js';

function place(battle, classKey, occurrence, x, y, hp) {
  const unit = battle.units.filter((u) => u.classKey === classKey)[occurrence];
  unit.x = x; unit.y = y; unit.drawX = x; unit.drawY = y;
  if (hp !== undefined) unit.hp = hp;
  return unit;
}

function activate(api, battle, unit) {
  battle.order = [unit, ...initiativeOrder(battle).filter((u) => u !== unit)];
  battle.turnIndex = 0;
  battle.active = unit;
  api.game.inspected = unit;
  api.game.banner = null;
  api.refreshOverlays();
}

function stageCover(api, seed) {
  const battle = createBattle(MISSIONS[1], createRandom(seed));
  api.game.battle = battle;
  api.game.missionIndex = 1;
  api.game.screen = 'battle';
  battle.round = 4;
  const captain = place(battle, 'captain', 0, 5, 3, 26);
  captain.shield = 4;
  place(battle, 'bulwark', 0, 3, 3, 38).statuses.guard = 2;
  place(battle, 'archer', 0, 3, 2, 24).doneRound = true;
  place(battle, 'mage', 0, 4, 5, 17);
  place(battle, 'mender', 0, 3, 4, 22);
  place(battle, 'scout', 0, 5, 1, 20);
  const brute = place(battle, 'brute', 0, 6, 3, 29);
  place(battle, 'imp', 0, 7, 4, 11).statuses.burn = 2;
  place(battle, 'imp', 1, 9, 4, 18);
  place(battle, 'slinger', 0, 8, 2, 20);
  place(battle, 'slinger', 1, 10, 5, 14).statuses.poison = 2;
  place(battle, 'bat', 0, 6, 5, 15);
  place(battle, 'revenant', 0, 8, 6, 38);
  pushLog(battle, 'Sky Scout crosses the cloudsea on the flank.', 'good');
  pushLog(battle, 'Lantern Archer hits Hex Slinger for 9.', 'good');
  pushLog(battle, 'Ash Imp burns (3).', 'warn');
  pushLog(battle, 'Cinder Brute holds the far end of the bridge.', 'bad');
  activate(api, battle, captain);
  api.setHover({ x: brute.x, y: brute.y });
}

function stageAbility(api, seed) {
  const battle = createBattle(MISSIONS[2], createRandom(seed));
  api.game.battle = battle;
  api.game.missionIndex = 2;
  api.game.screen = 'battle';
  battle.round = 6;
  const mage = place(battle, 'mage', 0, 5, 4, 18);
  place(battle, 'captain', 0, 3, 5, 24);
  place(battle, 'archer', 0, 2, 6, 24);
  place(battle, 'mender', 0, 6, 5, 26);
  place(battle, 'bulwark', 0, 4, 6, 33).statuses.guard = 1;
  place(battle, 'scout', 0, 8, 5, 19);
  place(battle, 'bell', 0, 5, 1, 54);
  place(battle, 'revenant', 0, 4, 2, 30);
  place(battle, 'revenant', 1, 6, 2, 38);
  place(battle, 'brute', 0, 5, 3, 35);
  place(battle, 'slinger', 0, 2, 1, 20);
  place(battle, 'slinger', 1, 9, 1, 12);
  place(battle, 'bat', 0, 3, 3, 20);
  place(battle, 'bat', 1, 8, 3, 9).statuses.burn = 1;
  pushLog(battle, 'The Drowned Bell tolls — wardens scatter!', 'bad');
  pushLog(battle, 'Ember Mage steps onto the shrine and gathers fire.', 'gold');
  activate(api, battle, mage);
  api.setMode('ability');
  api.setHover({ x: 5, y: 2 });
  api.burst(5, 2, '#ff7a3c', 26, 70);
  api.addFloater(5, 1, 'CINDER NOVA — 4 in the blast!', '#ffb37a');
}

function stageCampaign(api) {
  api.game.screen = 'campaign';
  api.game.battle = null;
  api.game.progress = { unlocked: 3, stars: { shoals: 3, causeway: 2 } };
}

function stageVictory(api, seed) {
  const battle = createBattle(MISSIONS[0], createRandom(seed));
  api.game.battle = battle;
  api.game.missionIndex = 0;
  api.game.screen = 'battle';
  battle.round = 5;
  battle.kills = 5;
  battle.losses = 0;
  battle.damageDealt = 87;
  place(battle, 'captain', 0, 7, 4, 28);
  place(battle, 'archer', 0, 5, 3, 24);
  place(battle, 'mage', 0, 6, 5, 19);
  place(battle, 'mender', 0, 5, 5, 26);
  place(battle, 'bulwark', 0, 8, 4, 40);
  for (const foe of battle.units.filter((u) => u.side === 'foe')) { foe.alive = false; foe.hp = 0; }
  battle.phase = 'victory';
  battle.active = battle.units[0];
  battle.order = initiativeOrder(battle);
  battle.turnIndex = 0;
  api.game.inspected = battle.units[0];
  api.game.stars = 3;
  api.game.banner = null;
  pushLog(battle, 'The island is safe. The lanterns burn on.', 'gold');
  api.refreshOverlays();
}

export function stageShot(api, name, seed) {
  if (name === 'cover') stageCover(api, seed);
  else if (name === 'ability') stageAbility(api, seed);
  else if (name === 'campaign') stageCampaign(api);
  else if (name === 'victory') stageVictory(api, seed);
}
