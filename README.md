# ZOMB

Top-down zombie survival: **Berzerk** rooms, **Major Havoc** neon vectors, **Hotline Miami** tempo.

Plain HTML5 canvas + vanilla JS, no build step, no dependencies.

## Play

```sh
npm start            # = node server.js  ->  http://localhost:8000
```

`server.js` is a zero-dependency Node server (Node ≥ 18) that serves the game **and** the
shared leaderboard API. Live at https://theblackgoatsociety.com/zomb/ (deploy notes in
`deploy/DEPLOY.md`). You can also just open `index.html` directly or use any static
server — the game works the same, the leaderboard just falls back to local-only.

| Input | Action |
|---|---|
| `WASD` / arrows | move |
| mouse | aim |
| `LMB` | shoot |
| `RMB` / `Space` / `Shift` | melee kill circle |
| walk over gun / blade | swap that slot (your old one drops) |
| walk over ammo box | refill current gun |
| `Enter` | start / retry |

Clear the room (bonus) or just leave through any green door to the next one; the door you
entered through seals behind you. Rooms get bigger hordes, more runners and brutes, and more
walls. Linger too long and **Otto** arrives — he ignores walls and can't be killed.

## Two slots: a gun and a blade

You always carry **one gun** (left mouse) and **one melee weapon** (right mouse / space).
They are separate tables in `src/weapons.js` and swap independently: walking over a gun
drops your current gun (with whatever rounds were left in it); walking over a blade drops
your current blade (fists can't be dropped).

```js
GUNS[key]  = { speed, spread, count, rate, damage, life, ammo, maxAmmo }
MELEE[key] = { radius, speed, persist, damage, rate, knock }
```

* **Guns** — `count` bullets fan evenly across `spread` radians at `speed` px/s; `rate` is
  the cooldown. Each gun has its own ammo: you pick it up with `ammo` rounds and can carry at
  most `maxAmmo`. Dry-firing clicks and nags you to swing. Green **ammo boxes** refill
  whatever you're holding (they stay on the floor if you're full).
  M1911 (start, 28 rds), MP5, AR-15, Pump 12G, Hunting Rifle, Minigun.
* **Melee** — a kill circle centred on the player expands at `speed` px/s until it reaches
  `radius`, holds for `persist` seconds, then fades; everything it touches is hit once per
  swing and knocked back by `knock`. **Walls block it** — only zombies in your line of sight
  get hit, and the circle is drawn clipped to what you can reach. Never runs out.
  Fists (start), Butcher Knife, Baseball Bat, Machete, Katana, Sledgehammer.

Loot spawns on room floors and drops from kills (brutes are generous). Tuning is entirely
data-driven — edit the tables.

## Enemy AI

* **Perception** — zombies start out shambling aimlessly. They wake up when they get line of
  sight on you within their sight range, when they *hear* something, or when an alert
  zombie passes within shouting distance. Gunfire is loud (≈460px); a melee swing is barely
  louder than the kill circle itself. Taking a hit makes noise too.
* **Navigation** — a BFS flow field from the player's position over a 16px nav grid
  (`Level.computeFlow`, recomputed ~8×/s) steers alert zombies around walls. Close enough and
  in sight, they go straight for you.
* **Walkers** follow the field. **Runners** flank — they swing around to one side instead of
  running down your barrel (and switch sides when a wall is in the way). **Brutes** wind up
  and charge in a straight line when they see you; a charge into a wall stuns them.

## Leaderboard

Arcade-style top 10. Die with a qualifying score and you're asked for three initials
(letters/digits, Backspace, Enter — your last initials are pre-filled); the board shows on
the title and death screens with your new row highlighted.

* **Shared** (`● SHARED` in the board header): when served by `server.js`, the client uses
  `GET/POST /api/scores`. Scores persist in `data/scores.json` (top 100 stored, top 10
  served; atomic debounced writes; basic validation and a per-IP submit throttle).
  Deploy it anywhere Node runs — `PORT=80 node server.js`.
* **Local only** (`○ LOCAL ONLY`): from `file://`, a plain static server, or if the API is
  down, the board lives in `localStorage` instead. The local copy doubles as a cache of the
  shared board. `Leaderboard.clear()` in the console wipes the local copy; delete
  `data/scores.json` to reset the shared one.

No anti-cheat beyond sanity checks — it's a browser game; treat the board as friendly.

## Enemy AI

* **Perception** — zombies start out shambling aimlessly. They wake up when they get line of
  sight on you within their sight range, when they *hear* something, or when an alert
  zombie passes within shouting distance. Gunfire is loud (≈460px); a melee swing is barely
  louder than the kill circle itself. Taking a hit makes noise too.
* **Navigation** — a BFS flow field from the player's position over a 16px nav grid
  (`Level.computeFlow`, recomputed ~8×/s) steers alert zombies around walls. Close enough and
  in sight, they go straight for you.
* **Walkers** follow the field. **Runners** flank — they swing around to one side instead of
  running down your barrel (and switch sides when a wall is in the way). **Brutes** wind up
  and charge in a straight line when they see you; a charge into a wall stuns them.

## Leaderboard

A persistent arcade-style top 10 lives in `localStorage` (`src/leaderboard.js`), so it
survives across sessions in the same browser. Die with a qualifying score and you're asked
for three initials (letters/digits, Backspace, Enter — your last initials are pre-filled);
the board shows on the title and death screens with your new entry highlighted. To wipe it,
run `Leaderboard.clear()` in the browser console. A shared, cross-device board would need a
tiny backend — the module's `load/save` are the only two places to swap in a fetch.

## Layout

```
server.js         zero-dep Node server: static files + /api/scores (shared leaderboard)
data/scores.json  shared scores (created on first submit; gitignored)
index.html        canvas + script tags
style.css
src/util.js       math / collision helpers
src/sfx.js        WebAudio synth (no audio files)
src/input.js      keyboard + mouse
src/leaderboard.js top-10 client: shared via /api/scores, localStorage fallback
src/weapons.js    GUNS (with ammo) and MELEE tables
src/level.js      room generator, collision, reachability, nav grid / flow field / LOS
src/entities.js   Player (top-down sprite), Zombie AI, Bullet, MeleeRing, Pickup, Particle, Otto
src/main.js       game loop, rooms, scoring, HUD, title/death screens
```

Scripts are classic (non-module) so the game runs straight from `file://`.
