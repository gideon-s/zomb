'use strict';

// ---------------- Player ----------------
class Player {
  constructor(x, y) {
    this.x = x; this.y = y; this.r = 12;
    this.speed = 230;
    this.maxHp = 4; this.hp = this.maxHp;
    this.angle = 0;
    this.gunKey = 'm1911'; this.ammo = 28;
    this.meleeKey = 'fists';
    this.fireCd = 0; this.meleeCd = 0; this.invuln = 0; this.emptyMsgCd = 0;
    this.swingT = 0; this.walk = 0; this.moving = false; this.recoil = 0;
    this.kvx = 0; this.kvy = 0;
    this.dead = false;
  }
  get gun() { return GUNS[this.gunKey]; }
  get melee() { return MELEE[this.meleeKey]; }

  update(dt, game) {
    const I = Input;
    let mx = (I.down('KeyD', 'ArrowRight') ? 1 : 0) - (I.down('KeyA', 'ArrowLeft') ? 1 : 0);
    let my = (I.down('KeyS', 'ArrowDown') ? 1 : 0) - (I.down('KeyW', 'ArrowUp') ? 1 : 0);
    const len = Math.hypot(mx, my);
    if (len > 0) { mx /= len; my /= len; }
    this.moving = len > 0;
    if (this.moving) this.walk += dt * 11;
    this.swingT -= dt; this.recoil = Math.max(0, this.recoil - dt * 30);
    this.x += (mx * this.speed + this.kvx) * dt;
    game.level.collide(this);
    this.y += (my * this.speed + this.kvy) * dt;
    game.level.collide(this);
    this.kvx *= Math.pow(0.001, dt); this.kvy *= Math.pow(0.001, dt);

    this.angle = Math.atan2(I.mouse.y - this.y, I.mouse.x - this.x);
    this.fireCd -= dt; this.meleeCd -= dt; this.invuln -= dt; this.emptyMsgCd -= dt;

    if (I.mouse.down && this.fireCd <= 0) this.shoot(game);
    if ((I.mouse.rdown || I.down('Space', 'ShiftLeft', 'ShiftRight')) && this.meleeCd <= 0) this.swing(game);
  }

  shoot(game) {
    const w = this.gun;
    if (this.ammo <= 0) {                       // dry fire
      this.fireCd = 0.25;
      Sfx.click();
      if (this.emptyMsgCd <= 0) { game.message('EMPTY — USE MELEE', 0.8); this.emptyMsgCd = 1.2; }
      return;
    }
    this.ammo--;
    this.fireCd = w.rate;
    const mx = this.x + Math.cos(this.angle) * (this.r + 8);
    const my = this.y + Math.sin(this.angle) * (this.r + 8);
    for (let i = 0; i < w.count; i++) {
      // even fan across the spread cone for multi-shot, random jitter inside it for single shots
      let a = this.angle;
      if (w.count > 1) a += lerp(-w.spread / 2, w.spread / 2, i / (w.count - 1)) + rand(-w.spread, w.spread) * 0.08;
      else a += rand(-w.spread / 2, w.spread / 2);
      const spd = w.speed * rand(0.94, 1.06);
      game.bullets.push(new Bullet(mx, my, Math.cos(a) * spd, Math.sin(a) * spd, w.damage, w.life, w.color));
    }
    // recoil
    this.recoil = 3 + Math.min(3, w.count);
    this.kvx -= Math.cos(this.angle) * 40 * Math.min(3, w.count);
    this.kvy -= Math.sin(this.angle) * 40 * Math.min(3, w.count);
    game.shake = Math.max(game.shake, 1.5 + w.count * 0.5);
    for (let i = 0; i < 3; i++) game.particles.push(Particle.spark(mx, my, this.angle, w.color));
    game.noise(this.x, this.y, 460);       // gunfire is LOUD
    Sfx.shoot();
  }

  swing(game) {
    const m = this.melee;
    this.meleeCd = m.rate;
    game.rings.push(new MeleeRing(this, m, m.color));
    game.shake = Math.max(game.shake, 3);
    this.swingT = m.rate;
    game.noise(this.x, this.y, m.radius + 60);   // melee is quiet
    Sfx.melee();
  }

  hurt(game, fromX, fromY, dmg = 1) {
    if (this.invuln > 0 || this.dead) return;
    this.hp -= dmg;
    this.invuln = 1.0;
    const a = Math.atan2(this.y - fromY, this.x - fromX);
    this.kvx += Math.cos(a) * 320; this.kvy += Math.sin(a) * 320;
    game.shake = 12;
    game.flash = 0.35;
    game.noise(this.x, this.y, 220);
    for (let i = 0; i < 14; i++) game.particles.push(Particle.blood(this.x, this.y, a, '#f44'));
    Sfx.hurt();
    if (this.hp <= 0) { this.dead = true; game.onPlayerDied(); }
  }

  draw(ctx) {
    if (this.invuln > 0 && Math.floor(this.invuln * 16) % 2 === 0) return; // blink
    const G = this.gun, M = this.melee;
    ctx.save();
    ctx.translate(this.x, this.y);
    ctx.rotate(this.angle);                       // +x = facing
    ctx.lineWidth = 2; ctx.lineCap = 'round';
    const step = this.moving ? Math.sin(this.walk) : 0;

    // feet (under everything): alternate forward/back while walking
    ctx.fillStyle = '#0a9'; ctx.shadowBlur = 0;
    ctx.beginPath(); ctx.ellipse(-1 + step * 5, -6.5, 4.5, 2.5, 0, 0, TAU); ctx.fill();
    ctx.beginPath(); ctx.ellipse(-1 - step * 5, 6.5, 4.5, 2.5, 0, 0, TAU); ctx.fill();

    // melee weapon: on the back when idle, swept around when swinging
    const swinging = this.swingT > M.rate * 0.55;
    const bladeLen = 10 + M.radius / 8;
    ctx.strokeStyle = M.color; ctx.shadowColor = M.color; ctx.shadowBlur = 8; ctx.lineWidth = M.radius > 90 ? 3 : 2;
    if (swinging) {
      const t = 1 - (this.swingT - M.rate * 0.55) / (M.rate * 0.45); // 0..1 over the swing
      const a = lerp(-1.6, 1.6, t);
      ctx.save(); ctx.rotate(a);
      ctx.beginPath(); ctx.moveTo(6, 0); ctx.lineTo(6 + bladeLen * 1.3, 0); ctx.stroke();
      ctx.restore();
    } else {
      ctx.beginPath(); ctx.moveTo(-8, -bladeLen / 2); ctx.lineTo(-8, bladeLen / 2); ctx.stroke();
    }

    // shoulders / torso (wide across the facing axis)
    ctx.fillStyle = '#073b44'; ctx.strokeStyle = '#0ff'; ctx.shadowColor = '#0ff'; ctx.shadowBlur = 5; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.ellipse(0, 0, 8, 13, 0, 0, TAU); ctx.fill(); ctx.stroke();

    // arms: two-hand grip out front; hands recoil back when firing
    const hx = 14 - this.recoil;
    ctx.shadowBlur = 0; ctx.strokeStyle = '#0bb'; ctx.lineWidth = 3.5;
    ctx.beginPath(); ctx.moveTo(2, -11); ctx.lineTo(hx, -3); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(2, 11); ctx.lineTo(hx, 3); ctx.stroke();
    // hands
    ctx.fillStyle = '#0ff';
    ctx.beginPath(); ctx.arc(hx, -2.5, 2.6, 0, TAU); ctx.fill();
    ctx.beginPath(); ctx.arc(hx, 2.5, 2.6, 0, TAU); ctx.fill();
    // gun
    const gunLen = 9 + G.speed / 180 + (G.count > 1 ? 3 : 0);
    ctx.strokeStyle = G.color; ctx.shadowColor = G.color; ctx.shadowBlur = 10; ctx.lineWidth = G.name === 'MINIGUN' ? 5 : 3;
    ctx.beginPath(); ctx.moveTo(hx - 2, 0); ctx.lineTo(hx + gunLen, 0); ctx.stroke();
    if (this.ammo <= 0) { ctx.fillStyle = '#f33'; ctx.shadowBlur = 0; ctx.fillRect(hx + gunLen - 2, -4, 2, 2); }

    // head on top: bright, with a dark nose wedge showing facing
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#1ee'; ctx.strokeStyle = '#033'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(-1, 0, 6.5, 0, TAU); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#022';
    ctx.beginPath(); ctx.moveTo(6.5, 0); ctx.lineTo(2.5, -2.5); ctx.lineTo(2.5, 2.5); ctx.closePath(); ctx.fill();
    ctx.restore();
  }
}

// ---------------- Zombies ----------------
const ZOMBIE_TYPES = {
  walker: { hp: 2, speed: [60, 95],   r: 12, color: '#5f5', score: 10, sides: 6, sight: 340 },
  runner: { hp: 1, speed: [150, 200], r: 10, color: '#ff5', score: 15, sides: 3, sight: 420 },
  brute:  { hp: 6, speed: [40, 60],   r: 19, color: '#f55', score: 40, sides: 5, sight: 380 },
};

class Zombie {
  constructor(x, y, type) {
    this.type = type; const t = ZOMBIE_TYPES[type];
    this.x = x; this.y = y; this.r = t.r;
    this.hp = t.hp; this.maxHp = t.hp;
    this.speed = rand(t.speed[0], t.speed[1]);
    this.color = t.color; this.score = t.score; this.sides = t.sides; this.sight = t.sight;
    this.kvx = 0; this.kvy = 0;
    this.stuck = 0; this.detour = 0; this.dx = 0; this.dy = 0;
    this.hurtFlash = 0; this.dead = false;
    this.spin = rand(TAU); this.wobble = rand(TAU);
    // brain
    this.alert = false; this.alertFlash = 0; this.los = false; this.losTimer = rand(0.15);
    this.wanderT = 0; this.wx = 0; this.wy = 0;
    this.flank = Math.random() < 0.5 ? -1 : 1;        // runners: which side to come around
    this.charge = null; this.chargeCd = rand(0.5, 2);  // brutes
    this.stun = 0; this.shoutT = rand(0.5);
    this.fx = 1; this.fy = 0;
    // look: which arm hangs limp, head tilt, gait phase
    this.limp = Math.random() < 0.4 ? (Math.random() < 0.5 ? -1 : 1) : 0;
    this.tilt = rand(-0.35, 0.35);
    this.scale = type === 'brute' ? 1.5 : type === 'runner' ? 0.9 : 1;
  }

  alerted(game) {
    if (this.alert) return;
    this.alert = true; this.alertFlash = 0.6;
  }

  update(dt, game) {
    const p = game.player, L = game.level;
    this.hurtFlash -= dt; this.alertFlash -= dt; this.losTimer -= dt; this.shoutT -= dt; this.stun -= dt;
    this.chargeCd -= dt;
    this.wobble += dt * (this.speed / 20);
    const ddx = p.x - this.x, ddy = p.y - this.y, d = Math.hypot(ddx, ddy) || 1;
    const ux = ddx / d, uy = ddy / d;

    // perception: line of sight, checked a few times a second (staggered)
    if (this.losTimer <= 0) {
      this.losTimer = 0.12 + rand(0.1);
      this.los = d < this.sight + 80 && L.hasLOS(this.x, this.y, p.x, p.y);
      if (this.los && d < this.sight && !p.dead) this.alerted(game);
    }
    // alert spreads through the pack
    if (this.alert && this.shoutT <= 0) {
      this.shoutT = 0.5;
      for (const o of game.zombies) if (!o.alert && o !== this && dist(o.x, o.y, this.x, this.y) < 70) o.alerted(game);
    }

    let dirx = 0, diry = 0, spd = this.speed;

    if (this.stun > 0) {
      spd = 0;
    } else if (!this.alert) {
      // shamble about aimlessly
      this.wanderT -= dt;
      if (this.wanderT <= 0) {
        this.wanderT = rand(0.8, 2.5);
        if (Math.random() < 0.3) { this.wx = this.wy = 0; }
        else { const a = rand(TAU); this.wx = Math.cos(a); this.wy = Math.sin(a); }
      }
      dirx = this.wx; diry = this.wy; spd = this.speed * 0.35;
    } else if (this.type === 'brute' && this.updateCharge(dt, game, d, ux, uy)) {
      return; // charging handles its own movement
    } else {
      // hunt: straight at the player when visible and close, otherwise follow the flow field
      const direct = this.los && d < 240;
      const f = direct ? null : L.flowDir(this.x, this.y);
      if (f) { dirx = f.x; diry = f.y; } else { dirx = ux; diry = uy; }
      if (this.type === 'runner' && this.los && d > 70 && d < 260) {
        // flank: come around the side rather than straight down the barrel (unless a wall is there)
        const sx = -uy * this.flank, sy = ux * this.flank;
        const lx = this.x + sx * 30, ly = this.y + sy * 30;
        if (L.pointBlocked(lx, ly) || lx < 20 || ly < 20 || lx > ROOM_W - 20 || ly > ROOM_H - 20) this.flank = -this.flank;
        else { dirx += sx * 0.9; diry += sy * 0.9; const n = Math.hypot(dirx, diry) || 1; dirx /= n; diry /= n; }
      }
      if (this.detour > 0) { this.detour -= dt; dirx = this.dx; diry = this.dy; }
    }

    // separation from other zombies
    for (const o of game.zombies) {
      if (o === this) continue;
      const ox = this.x - o.x, oy = this.y - o.y, od = Math.hypot(ox, oy);
      const min = this.r + o.r;
      if (od > 0 && od < min) { const f = (min - od) / min * 60; dirx += ox / od * f * dt; diry += oy / od * f * dt; }
    }

    if (spd > 0 && (dirx || diry)) { this.fx = dirx; this.fy = diry; }
    const px0 = this.x, py0 = this.y;
    this.x += (dirx * spd + this.kvx) * dt; L.collide(this);
    this.y += (diry * spd + this.kvy) * dt; L.collide(this);
    this.kvx *= Math.pow(0.002, dt); this.kvy *= Math.pow(0.002, dt);
    this.x = clamp(this.x, this.r, ROOM_W - this.r); this.y = clamp(this.y, this.r, ROOM_H - this.r);

    // last-resort unstick (flow field usually prevents this; brutes clip corners)
    const moved = dist(px0, py0, this.x, this.y);
    if (spd > 0 && moved < spd * dt * 0.35 && this.detour <= 0) {
      this.stuck += dt;
      if (this.stuck > 0.3) {
        const sg = Math.random() < 0.5 ? -1 : 1;
        this.dx = -diry * sg; this.dy = dirx * sg;
        this.detour = rand(0.3, 0.6); this.stuck = 0; this.flank = -this.flank;
        if (!this.alert) this.wanderT = 0;
      }
    } else this.stuck = 0;

    // bite
    if (!p.dead && d < this.r + p.r) { this.alerted(game); p.hurt(game, this.x, this.y, 1); }
  }

  // Brute charge: wind up, then dash in a straight line; slam into walls and get stunned.
  updateCharge(dt, game, d, ux, uy) {
    const p = game.player, L = game.level;
    if (!this.charge) {
      if (this.los && this.chargeCd <= 0 && d > 70 && d < 300 && !p.dead) {
        this.charge = { phase: 'windup', t: 0.45, dx: ux, dy: uy };
        Sfx.tone(60, 0.4, 'sawtooth', 0.08, 40);
      }
      return false;
    }
    const c = this.charge;
    c.t -= dt;
    if (c.phase === 'windup') {
      // track the player while winding up, then lock direction
      c.dx = ux; c.dy = uy;
      this.x -= ux * 20 * dt; this.y -= uy * 20 * dt; L.collide(this);   // slight rear-back
      if (c.t <= 0) { c.phase = 'dash'; c.t = 0.55; game.shake = Math.max(game.shake, 3); }
      return true;
    }
    // dash
    const sp = this.speed * 4.5;
    this.fx = c.dx; this.fy = c.dy;
    this.x += c.dx * sp * dt; this.y += c.dy * sp * dt;
    const hitWall = L.collide(this);
    this.x = clamp(this.x, this.r, ROOM_W - this.r); this.y = clamp(this.y, this.r, ROOM_H - this.r);
    for (let i = 0; i < 2; i++) game.particles.push(Particle.spark(this.x - c.dx * this.r, this.y - c.dy * this.r, Math.atan2(-c.dy, -c.dx), this.color));
    if (!p.dead && dist(this.x, this.y, p.x, p.y) < this.r + p.r) {
      p.hurt(game, this.x, this.y, 1);
      p.kvx += c.dx * 300; p.kvy += c.dy * 300;
      this.charge = null; this.chargeCd = 2.5; this.stun = 0.4;
      return true;
    }
    if (hitWall || c.t <= 0) {
      if (hitWall) { this.stun = 0.9; game.shake = Math.max(game.shake, 5); Sfx.noise(0.1, 0.08); }
      this.charge = null; this.chargeCd = rand(2, 3.5);
    }
    return true;
  }

  damage(dmg, game, fromAngle, knock) {
    if (this.dead) return;
    this.hp -= dmg;
    this.hurtFlash = 0.1;
    this.alerted(game);
    if (this.charge && this.charge.phase === 'windup') this.charge = null;
    this.kvx += Math.cos(fromAngle) * knock; this.kvy += Math.sin(fromAngle) * knock;
    for (let i = 0; i < 4; i++) game.particles.push(Particle.blood(this.x, this.y, fromAngle, '#c11'));
    if (this.hp <= 0) { this.dead = true; game.onZombieKilled(this, fromAngle); }
    else Sfx.hit();
  }

  draw(ctx) {
    const charging = this.charge && this.charge.phase === 'dash';
    const winding = this.charge && this.charge.phase === 'windup';
    const flash = this.hurtFlash > 0 || (winding && Math.floor(this.charge.t * 20) % 2);
    const look = ZOMBIE_LOOKS[this.type];
    const line = flash ? '#fff' : look.line, fill = flash ? '#ddd' : look.fill, skin = flash ? '#fff' : look.skin;
    const sc = this.scale, alert = this.alert;
    const gait = Math.sin(this.wobble * (this.type === 'runner' ? 2.2 : 1));
    ctx.save();
    ctx.translate(this.x, this.y);
    ctx.rotate(Math.atan2(this.fy, this.fx));
    ctx.scale(sc, sc);
    ctx.globalAlpha = alert ? 1 : 0.6;
    ctx.lineCap = 'round';

    // feet
    ctx.fillStyle = look.dark; ctx.shadowBlur = 0;
    const stride = alert ? 5 : 2.5;
    ctx.beginPath(); ctx.ellipse(-1 + gait * stride, -6, 4, 2.3, 0, 0, TAU); ctx.fill();
    ctx.beginPath(); ctx.ellipse(-1 - gait * stride, 6, 4, 2.3, 0, 0, TAU); ctx.fill();

    // arms: the classic reach. idle = hanging at the sides; alert = stretched toward you.
    ctx.strokeStyle = line; ctx.lineWidth = this.type === 'brute' ? 3.2 : 2.6;
    ctx.shadowColor = line; ctx.shadowBlur = alert ? 6 : 0;
    for (const side of [-1, 1]) {
      const limp = this.limp === side;
      let hx, hy;
      if (!alert) { hx = 3 + Math.sin(this.wobble + side) * 1.5; hy = side * 12; }
      else if (this.type === 'runner') { hx = 6 + gait * side * 7; hy = side * 9; }            // pumping arms
      else if (limp) { hx = -2 + Math.sin(this.wobble * 0.7) * 2; hy = side * 11.5; }           // dangling
      else { hx = 15 + Math.sin(this.wobble * 1.3 + side) * 2; hy = side * (4 + Math.sin(this.wobble + side) * 1.5); }
      if (charging) { hx = 17; hy = side * 3; }
      ctx.beginPath(); ctx.moveTo(1, side * 9); ctx.lineTo(hx, hy); ctx.stroke();
      ctx.fillStyle = skin; ctx.beginPath(); ctx.arc(hx, hy, 2.2, 0, TAU); ctx.fill();
    }

    // torso / shoulders
    ctx.fillStyle = fill; ctx.strokeStyle = line; ctx.lineWidth = 2; ctx.shadowBlur = alert ? (charging ? 18 : 8) : 0;
    ctx.beginPath(); ctx.ellipse(0, 0, this.type === 'runner' ? 6 : 7, this.type === 'runner' ? 9 : 11, 0, 0, TAU); ctx.fill(); ctx.stroke();
    // a gash of gore across the chest
    ctx.strokeStyle = '#a11'; ctx.lineWidth = 1.5; ctx.shadowBlur = 0;
    ctx.beginPath(); ctx.moveTo(-3, -4); ctx.lineTo(2, 5); ctx.stroke();

    // head (lolls to one side), eyes, slack jaw
    ctx.save();
    ctx.rotate(this.tilt + Math.sin(this.wobble * 0.8) * 0.15);
    ctx.fillStyle = skin; ctx.strokeStyle = look.dark; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(-1, 0, 5.5, 0, TAU); ctx.fill(); ctx.stroke();
    ctx.fillStyle = alert ? '#f00' : '#622'; ctx.shadowColor = '#f00'; ctx.shadowBlur = alert ? 6 : 0;
    ctx.fillRect(1, -3.2, 2, 2); ctx.fillRect(1, 1.2, 2, 2);
    ctx.shadowBlur = 0; ctx.fillStyle = '#200';
    ctx.fillRect(3.2, -1.2, 1.6, 2.4);                  // open mouth
    ctx.restore();
    ctx.restore();

    // overlays (unscaled)
    if (this.alertFlash > 0) {
      ctx.fillStyle = '#ff0'; ctx.font = 'bold 14px monospace'; ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
      ctx.fillText('!', this.x, this.y - this.r - 6);
    }
    if (this.stun > 0) {
      ctx.strokeStyle = '#fff'; ctx.lineWidth = 1; ctx.beginPath();
      ctx.arc(this.x, this.y - this.r - 8, 5, this.stun * 8, this.stun * 8 + 4); ctx.stroke();
    }
    if (this.maxHp > 1 && this.hp < this.maxHp) {
      ctx.fillStyle = '#300'; ctx.fillRect(this.x - this.r, this.y - this.r - 7, this.r * 2, 3);
      ctx.fillStyle = '#f33'; ctx.fillRect(this.x - this.r, this.y - this.r - 7, this.r * 2 * this.hp / this.maxHp, 3);
    }
  }
}

const ZOMBIE_LOOKS = {
  walker: { line: '#5f5', fill: '#143d1a', skin: '#7c9',  dark: '#0a3' },
  runner: { line: '#ff5', fill: '#3d3a10', skin: '#cc8',  dark: '#774' },
  brute:  { line: '#f55', fill: '#401010', skin: '#c66',  dark: '#611' },
};

// ---------------- Bullet ----------------
class Bullet {
  constructor(x, y, vx, vy, damage, life, color) {
    this.x = x; this.y = y; this.vx = vx; this.vy = vy; this.r = 3;
    this.damage = damage; this.life = life; this.color = color; this.dead = false;
    this.px = x; this.py = y;
  }
  update(dt, game) {
    this.life -= dt; if (this.life <= 0) { this.dead = true; return; }
    this.px = this.x; this.py = this.y;
    const speed = Math.hypot(this.vx, this.vy);
    const steps = Math.max(1, Math.ceil(speed * dt / 4)); // never skip a thin wall
    const sx = this.vx * dt / steps, sy = this.vy * dt / steps;
    for (let s = 0; s < steps; s++) {
      this.x += sx; this.y += sy;
      if (game.level.pointBlocked(this.x, this.y)) {
        this.dead = true;
        for (let i = 0; i < 4; i++) game.particles.push(Particle.spark(this.x, this.y, Math.atan2(-this.vy, -this.vx), '#fff'));
        Sfx.wall();
        return;
      }
      if (this.x < -20 || this.x > ROOM_W + 20 || this.y < -20 || this.y > ROOM_H + 20) { this.dead = true; return; }
      for (const z of game.zombies) {
        if (z.dead) continue;
        if (dist(this.x, this.y, z.x, z.y) < z.r + this.r) {
          z.damage(this.damage, game, Math.atan2(this.vy, this.vx), 90);
          this.dead = true; return;
        }
      }
    }
  }
  draw(ctx) {
    ctx.strokeStyle = this.color; ctx.lineWidth = 2;
    ctx.shadowColor = this.color; ctx.shadowBlur = 8;
    ctx.beginPath(); ctx.moveTo(this.px, this.py); ctx.lineTo(this.x, this.y); ctx.stroke();
  }
}

// ---------------- Melee kill circle ----------------
class MeleeRing {
  constructor(owner, m, color) {
    this.owner = owner; this.x = owner.x; this.y = owner.y;
    this.r = 0; this.maxR = m.radius; this.speed = m.speed; this.persist = m.persist;
    this.damage = m.damage; this.knock = m.knock; this.color = color;
    this.hold = 0; this.hit = new Set(); this.dead = false;
  }
  update(dt, game) {
    this.x = this.owner.x; this.y = this.owner.y;     // circle rides with the player
    if (this.r < this.maxR) this.r = Math.min(this.maxR, this.r + this.speed * dt);
    else { this.hold += dt; if (this.hold >= this.persist) this.dead = true; }
    for (const z of game.zombies) {
      if (z.dead || this.hit.has(z)) continue;
      const d = dist(this.x, this.y, z.x, z.y);
      if (d <= this.r + z.r) {
        if (!game.level.hasLOS(this.x, this.y, z.x, z.y)) continue;   // walls stop the swing
        this.hit.add(z);
        z.damage(this.damage, game, Math.atan2(z.y - this.y, z.x - this.x), this.knock);
        game.shake = Math.max(game.shake, 4);
      }
    }
  }
  draw(ctx, level) {
    const a = this.r < this.maxR ? 1 : 1 - this.hold / this.persist;
    // sample the ring; only the parts the player can "reach" (line of sight) are drawn
    const N = 64, vis = new Array(N);
    for (let i = 0; i < N; i++) {
      const t = i / N * TAU;
      vis[i] = !level || level.hasLOS(this.x, this.y, this.x + Math.cos(t) * this.r, this.y + Math.sin(t) * this.r);
    }
    ctx.save();
    ctx.globalAlpha = Math.max(0, a);
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 3; ctx.lineCap = 'round';
    ctx.shadowColor = this.color; ctx.shadowBlur = 20;
    ctx.beginPath();
    for (let i = 0; i < N; i++) {
      if (!vis[i]) continue;
      const t0 = i / N * TAU, t1 = (i + 1) / N * TAU;
      ctx.moveTo(this.x + Math.cos(t0) * this.r, this.y + Math.sin(t0) * this.r);
      ctx.arc(this.x, this.y, this.r, t0, t1);
    }
    ctx.stroke();
    // faint fill as a fan of visible wedges
    ctx.globalAlpha = Math.max(0, a) * 0.15; ctx.shadowBlur = 0;
    ctx.fillStyle = this.color;
    ctx.beginPath();
    for (let i = 0; i < N; i++) {
      if (!vis[i]) continue;
      ctx.moveTo(this.x, this.y);
      ctx.arc(this.x, this.y, this.r, i / N * TAU, (i + 1) / N * TAU);
      ctx.closePath();
    }
    ctx.fill();
    ctx.restore();
  }
}

// ---------------- Pickup ----------------
// kind: 'gun' (key + ammo carried), 'melee' (key), 'ammo' (amount for whatever gun you hold)
class Pickup {
  constructor(x, y, kind, key, ammo) {
    this.x = x; this.y = y; this.r = 14; this.kind = kind; this.key = key;
    this.ammo = ammo; this.t = rand(TAU); this.dead = false; this.cooldown = 0;
  }
  static gun(x, y, key, ammo) { return new Pickup(x, y, 'gun', key, ammo === undefined ? GUNS[key].ammo : ammo); }
  static melee(x, y, key) { return new Pickup(x, y, 'melee', key); }
  static ammoBox(x, y, amount) { return new Pickup(x, y, 'ammo', 'ammo', amount); }
  get def() { return this.kind === 'gun' ? GUNS[this.key] : this.kind === 'melee' ? MELEE[this.key] : AMMO_BOX; }

  update(dt, game) {
    this.t += dt * 3;
    this.cooldown -= dt;
    const p = game.player;
    if (p.dead || this.cooldown > 0 || dist(this.x, this.y, p.x, p.y) >= this.r + p.r) return;
    if (this.kind === 'gun') {
      const drop = Pickup.gun(this.x, this.y, p.gunKey, p.ammo);   // your old gun keeps its rounds
      drop.cooldown = 1.2;
      game.pickups.push(drop);
      p.gunKey = this.key; p.ammo = this.ammo; p.fireCd = 0.15;
      game.message(`${GUNS[this.key].name}  [${this.ammo}]`);
    } else if (this.kind === 'melee') {
      if (p.meleeKey !== 'fists') {
        const drop = Pickup.melee(this.x, this.y, p.meleeKey);
        drop.cooldown = 1.2;
        game.pickups.push(drop);
      }
      p.meleeKey = this.key; p.meleeCd = 0.15;
      game.message(MELEE[this.key].name);
    } else { // ammo box: only if it helps
      const g = p.gun;
      if (p.ammo >= g.maxAmmo) return;
      const got = Math.min(this.ammo, g.maxAmmo - p.ammo);
      p.ammo += got;
      game.message(`+${got} AMMO`, 0.8);
    }
    this.dead = true;
    Sfx.pickup();
  }

  draw(ctx) {
    const d = this.def;
    const bob = Math.sin(this.t) * 3;
    ctx.save();
    ctx.translate(this.x, this.y + bob);
    ctx.strokeStyle = d.color; ctx.shadowColor = d.color; ctx.shadowBlur = 12; ctx.lineWidth = 2;
    ctx.fillStyle = d.color; ctx.font = 'bold 9px monospace'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    if (this.kind === 'gun') {
      ctx.strokeRect(-12, -7, 24, 14);
      ctx.fillText(d.name.replace(/[^A-Z0-9]/g, '').slice(0, 3), 0, 1);
      ctx.shadowBlur = 0; ctx.fillStyle = this.ammo > 0 ? '#ccc' : '#f55'; ctx.font = '9px monospace';
      ctx.fillText(String(this.ammo), 0, 16);
    } else if (this.kind === 'melee') {
      ctx.beginPath(); ctx.moveTo(0, -12); ctx.lineTo(10, 0); ctx.lineTo(0, 12); ctx.lineTo(-10, 0); ctx.closePath(); ctx.stroke();
      ctx.fillText(d.name.replace(/[^A-Z]/g, '').slice(0, 3), 0, 1);
    } else {
      ctx.strokeRect(-9, -7, 18, 14);
      ctx.fillRect(-6, -2, 3, 5); ctx.fillRect(-1, -2, 3, 5); ctx.fillRect(4, -2, 3, 5);
    }
    ctx.restore();
  }
}

// ---------------- Particles / decals ----------------
class Particle {
  constructor(x, y, vx, vy, life, color, size, decal) {
    this.x = x; this.y = y; this.vx = vx; this.vy = vy; this.life = life; this.maxLife = life;
    this.color = color; this.size = size; this.decal = decal; this.dead = false;
  }
  static blood(x, y, angle, color) {
    const a = angle + rand(-0.9, 0.9), s = rand(40, 260);
    return new Particle(x, y, Math.cos(a) * s, Math.sin(a) * s, rand(0.2, 0.6), color, rand(2, 5), true);
  }
  static spark(x, y, angle, color) {
    const a = angle + rand(-0.6, 0.6), s = rand(80, 300);
    return new Particle(x, y, Math.cos(a) * s, Math.sin(a) * s, rand(0.05, 0.18), color, 2, false);
  }
  update(dt, game) {
    this.life -= dt;
    this.x += this.vx * dt; this.y += this.vy * dt;
    this.vx *= Math.pow(0.01, dt); this.vy *= Math.pow(0.01, dt);
    if (this.life <= 0) {
      this.dead = true;
      if (this.decal) game.addDecal(this.x, this.y, this.size * rand(1, 2.2), this.color);
    }
  }
  draw(ctx) {
    ctx.globalAlpha = clamp(this.life / this.maxLife, 0, 1);
    ctx.fillStyle = this.color;
    ctx.fillRect(this.x - this.size / 2, this.y - this.size / 2, this.size, this.size);
    ctx.globalAlpha = 1;
  }
}

// ---------------- Otto: the thing that comes if you dawdle ----------------
class Otto {
  constructor(x, y, speed) {
    this.x = x; this.y = y; this.r = 22; this.speed = speed; this.t = 0; this.dead = false;
    this.vx = 0; this.vy = 0;
    this.tendrils = Array.from({ length: 7 }, (_, i) => ({ phase: rand(TAU), len: rand(28, 52), spread: (i - 3) * 0.22 }));
  }
  update(dt, game) {
    this.t += dt;
    const p = game.player;
    const a = Math.atan2(p.y - this.y, p.x - this.x);
    this.vx = Math.cos(a) * this.speed; this.vy = Math.sin(a) * this.speed;
    this.x += this.vx * dt;
    this.y += this.vy * dt;   // ignores walls, like Evil Otto
    if (Math.random() < 0.5) game.particles.push(new Particle(this.x + rand(-12, 12), this.y + rand(-12, 12), -this.vx * 0.2 + rand(-20, 20), -this.vy * 0.2 + rand(-20, 20), rand(0.3, 0.7), '#600', rand(2, 4), false));
    if (!p.dead && dist(this.x, this.y, p.x, p.y) < this.r + p.r) p.hurt(game, this.x, this.y, 1);
    for (const z of game.zombies) { // Otto crushes zombies in its path too
      if (!z.dead && dist(this.x, this.y, z.x, z.y) < this.r + z.r) z.damage(99, game, a, 200);
    }
  }
  draw(ctx) {
    const jx = rand(-1.5, 1.5), jy = rand(-1.5, 1.5);          // it never holds still
    const heading = Math.atan2(this.vy, this.vx);
    ctx.save();
    ctx.translate(this.x + jx, this.y + jy);

    // tendrils trailing behind
    ctx.strokeStyle = '#3a0008'; ctx.lineWidth = 3; ctx.lineCap = 'round'; ctx.shadowColor = '#f00'; ctx.shadowBlur = 8;
    for (const td of this.tendrils) {
      const base = heading + Math.PI + td.spread;
      ctx.beginPath(); ctx.moveTo(0, 0);
      let px = 0, py = 0;
      for (let k = 1; k <= 4; k++) {
        const f = k / 4, wig = Math.sin(this.t * 7 + td.phase + k) * 9 * f;
        px = Math.cos(base) * td.len * f + Math.cos(base + Math.PI / 2) * wig;
        py = Math.sin(base) * td.len * f + Math.sin(base + Math.PI / 2) * wig;
        ctx.lineTo(px, py);
      }
      ctx.stroke();
    }

    // jagged aura, two layers, slowly counter-rotating
    for (let layer = 0; layer < 2; layer++) {
      ctx.beginPath();
      const N = 26, rot = this.t * (layer ? -1.3 : 0.9);
      for (let i = 0; i <= N; i++) {
        const a = i / N * TAU + rot;
        const rr = this.r + 6 + layer * 5 + Math.sin(a * 5 + this.t * 11) * 4 + Math.sin(a * 9 - this.t * 6) * 3;
        i ? ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr) : ctx.moveTo(Math.cos(a) * rr, Math.sin(a) * rr);
      }
      ctx.closePath();
      ctx.fillStyle = layer ? 'rgba(120,0,10,0.22)' : 'rgba(60,0,0,0.45)';
      ctx.fill();
    }

    // the hood: black void with a blood rim
    ctx.shadowColor = '#f00'; ctx.shadowBlur = 22;
    ctx.fillStyle = '#000'; ctx.strokeStyle = '#900'; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(0, 0, this.r, 0, TAU); ctx.fill(); ctx.stroke();

    // the skull inside, facing its prey
    ctx.save();
    ctx.rotate(heading + Math.PI / 2);       // skull "up" points toward heading
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#d9d2c5';
    ctx.beginPath();
    ctx.moveTo(-11, -2); ctx.bezierCurveTo(-12, -16, 12, -16, 11, -2);   // cranium
    ctx.lineTo(9, 6); ctx.lineTo(6, 12); ctx.lineTo(-6, 12); ctx.lineTo(-9, 6); ctx.closePath();
    ctx.fill();
    // eye sockets + burning pupils
    ctx.fillStyle = '#000';
    ctx.beginPath(); ctx.ellipse(-5, -3, 3.6, 4.2, 0.3, 0, TAU); ctx.fill();
    ctx.beginPath(); ctx.ellipse(5, -3, 3.6, 4.2, -0.3, 0, TAU); ctx.fill();
    const pulse = 0.6 + Math.abs(Math.sin(this.t * 9)) * 0.4;
    ctx.fillStyle = '#f20'; ctx.shadowColor = '#f40'; ctx.shadowBlur = 14 * pulse;
    ctx.beginPath(); ctx.arc(-5, -2, 1.7, 0, TAU); ctx.fill();
    ctx.beginPath(); ctx.arc(5, -2, 1.7, 0, TAU); ctx.fill();
    ctx.shadowBlur = 0;
    // nasal cavity
    ctx.fillStyle = '#000';
    ctx.beginPath(); ctx.moveTo(0, 1); ctx.lineTo(-2, 5.5); ctx.lineTo(2, 5.5); ctx.closePath(); ctx.fill();
    // teeth: grinning zig-zag
    ctx.strokeStyle = '#000'; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.moveTo(-7, 8);
    for (let i = 0; i <= 7; i++) ctx.lineTo(-7 + i * 2, 8 + (i % 2 ? 3 : 0));
    ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-7, 8); ctx.lineTo(7, 8); ctx.stroke();
    ctx.restore();
    ctx.restore();
  }
}
