# Emberlight Wardens

[![make.fun](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600.svg)](https://make.fun/c/best-turn-based-tactics-game-20261213-1600)
[![rank](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/Krwanz/best-turn-based-tactics-game-20261213-1600/rank.svg)](https://make.fun/c/best-turn-based-tactics-game-20261213-1600)
[![reward](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/Krwanz/best-turn-based-tactics-game-20261213-1600/reward.svg)](https://make.fun/c/best-turn-based-tactics-game-20261213-1600)

Entry for the [Make the best turn-based tactics game](https://make.fun/c/best-turn-based-tactics-game-20261213-1600) bounty on make.fun.

Turn-based tactics on the floating isles. Six wardens of the great lighthouse —
Captain, Lantern Archer, Ember Mage, Tide Mender, Bulwark and Sky Scout — hold
three islands against the Ashen host and the Drowned Bell that tolls for them.

## How to play

- **Turn order** — units act one at a time, fastest first (see the ribbon).
  On your activation: move once and take one action, in either order.
- **Move & strike** — blue tiles are movement, red outlines are strike range.
  Hover any enemy for a **damage forecast** (hit chance with every modifier
  named, damage after armour, crit, lethal warning) before you commit.
- **Terrain** — lanternwood gives cover (-20% to be hit), high crags grant
  +10% hit and +2 damage, ash vents burn, ember shrines heal, ruin walls block
  sight, and only flyers cross the cloudsea. Bridges are chokepoints.
- **Abilities** — every class has a signature ability on cooldown: Shield Bash
  (stun), Flare Shot (burn, ignores cover), Cinder Nova (3x3 area, friendly
  fire), Mending Light (heal + shield), Aegis Guard (taunt), Gale Step (dash).
- **Enemies** — ash imps leap, cinder brutes slam, hex slingers poison, gloom
  bats drain, stone revenants quake, and the Drowned Bell tolls a stunning
  area blast. Their AI scores expected damage, kills, cover and high ground.
- **Campaign & skirmish** — three missions with par rounds and star ratings,
  plus seeded skirmish islands (same seed, same shore). Progress is saved.
- **Keys** — `1` attack, `2` ability, `3` wait/brace, `Space` end activation,
  `Tab` inspect, arrows + `Enter` cursor control, `D` danger zone, `H` help,
  `M` mute. Procedural WebAudio sound, no audio files.

## Run it

Static files, no build step, no network: serve `game/` with any static server
(`node serve.ts`, then open the local address it prints) and play in desktop
Chrome. `main.ts` hands the entry in: it copies `game/` and `screenshots/` to
the output directory and writes `dossier.json` with the vendored make.fun
library (`MAKEFUN_OUTPUT_DIR` stands in for `/output` outside the grader).

## Source layout

- `game/src/config.js` — tuning, palette, terrain and class definitions
- `game/src/maps.js` — the three missions and the skirmish generator
- `game/src/state.js` — battle state, initiative, log, win/lose
- `game/src/rules.js` — movement, line of sight, forecasts, abilities, status
- `game/src/ai.js` — enemy activation planning
- `game/src/render.js` — canvas drawing: terrain, silhouettes, overlays, HUD
- `game/src/main.js` — screens, input, animation, activation loop
- `game/src/audio.js` — procedural sound effects
- `game/src/shots.js` — deterministic screenshot scenes (`?shot=...`)
