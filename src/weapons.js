'use strict';
// ---------------- GUNS (left mouse) ----------------
//   speed (px/s), spread (radians, total cone), count (bullets per shot), rate (s between shots),
//   damage, life (s before the bullet expires), ammo (rounds when found), maxAmmo (carry cap)
const GUNS = {
  m1911: {
    name: 'M1911', color: '#ffd166', weight: 2,
    speed: 720,  spread: 0.06, count: 1, rate: 0.26,  damage: 1, life: 1.2, ammo: 21,  maxAmmo: 35,
  },
  mp5: {
    name: 'MP5', color: '#06d6a0', weight: 4,
    speed: 860,  spread: 0.20, count: 1, rate: 0.07,  damage: 1, life: 0.9, ammo: 90,  maxAmmo: 150,
  },
  ar15: {
    name: 'AR-15', color: '#4cc9f0', weight: 4,
    speed: 1100, spread: 0.05, count: 1, rate: 0.11,  damage: 2, life: 1.3, ammo: 60,  maxAmmo: 120,
  },
  shotgun: {
    name: 'PUMP 12G', color: '#ff7b00', weight: 3,
    speed: 820,  spread: 0.45, count: 7, rate: 0.85,  damage: 1, life: 0.32, ammo: 12, maxAmmo: 24,
  },
  hunting: {
    name: 'HUNTING RIFLE', color: '#e0e0e0', weight: 2,
    speed: 1500, spread: 0.01, count: 1, rate: 0.60,  damage: 4, life: 1.5, ammo: 10,  maxAmmo: 20,
  },
  minigun: {
    name: 'MINIGUN', color: '#b5179e', weight: 1,
    speed: 900,  spread: 0.32, count: 2, rate: 0.045, damage: 1, life: 0.8, ammo: 200, maxAmmo: 400,
  },
};

// ---------------- MELEE (right mouse / space) ----------------
//   radius (max radius of the kill circle), speed (px/s it expands), persist (s the full circle holds),
//   damage, rate (s between swings), knock (knockback impulse)
const MELEE = {
  fists: {
    name: 'FISTS', color: '#bbbbbb', weight: 0,
    radius: 34,  speed: 400, persist: 0.03, damage: 1, rate: 0.40, knock: 100,
  },
  knife: {
    name: 'BUTCHER KNIFE', color: '#f72585', weight: 4,
    radius: 50,  speed: 520, persist: 0.06, damage: 2, rate: 0.32, knock: 120,
  },
  bat: {
    name: 'BASEBALL BAT', color: '#c8a165', weight: 3,
    radius: 75,  speed: 450, persist: 0.12, damage: 2, rate: 0.60, knock: 320,
  },
  machete: {
    name: 'MACHETE', color: '#ff4d6d', weight: 3,
    radius: 70,  speed: 600, persist: 0.15, damage: 3, rate: 0.45, knock: 200,
  },
  katana: {
    name: 'KATANA', color: '#ffffff', weight: 2,
    radius: 110, speed: 800, persist: 0.20, damage: 4, rate: 0.55, knock: 220,
  },
  sledge: {
    name: 'SLEDGEHAMMER', color: '#ff9e00', weight: 1,
    radius: 95,  speed: 300, persist: 0.35, damage: 6, rate: 1.10, knock: 400,
  },
};

const AMMO_BOX = { name: 'AMMO', color: '#9ef01a' };

function weightedKey(table, not) {
  const pool = Object.keys(table).filter(k => k !== not && table[k].weight > 0);
  const total = pool.reduce((s, k) => s + table[k].weight, 0);
  let r = Math.random() * total;
  for (const k of pool) { r -= table[k].weight; if (r <= 0) return k; }
  return pool[pool.length - 1];
}
const randomGunKey = not => weightedKey(GUNS, not);
const randomMeleeKey = not => weightedKey(MELEE, not);
