'use strict';
const HUD_H = 80;

class Game {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    Input.init(canvas);
    this.state = 'title';
    this.best = Leaderboard.best();
    this.entryName = ''; this.entryRank = -1; this.lastEntry = null; this.deathTime = 0;
    Leaderboard.onChange = () => { this.best = Leaderboard.best(); };
    Leaderboard.refresh();
    this.reset();
    this.last = performance.now();
    requestAnimationFrame(t => this.frame(t));
  }

  reset() {
    this.score = 0; this.kills = 0; this.combo = 0; this.comboTimer = 0;
    this.shake = 0; this.flash = 0; this.msgs = [];
    this.player = new Player(ROOM_W / 2, ROOM_H / 2);
    this.roomsCleared = 0;
    this.enterRoom(0, null);
  }

  enterRoom(index, entryDir) {
    this.roomIndex = index;
    this.bullets = []; this.zombies = []; this.pickups = []; this.rings = [];
    this.particles = []; this.decals = []; this.otto = null; this.roomTime = 0; this.roomCleared = false;
    const p = this.player;
    p.kvx = p.kvy = 0;
    const pad = 30;
    if (entryDir === 'W') { p.x = pad; p.y = ROOM_H / 2; }
    else if (entryDir === 'E') { p.x = ROOM_W - pad; p.y = ROOM_H / 2; }
    else if (entryDir === 'N') { p.x = ROOM_W / 2; p.y = pad; }
    else if (entryDir === 'S') { p.x = ROOM_W / 2; p.y = ROOM_H - pad; }
    else { p.x = ROOM_W / 2; p.y = ROOM_H / 2; }
    this.level = new Level(index, entryDir, p.x, p.y);
    this.flowTimer = 0;

    // zombies: more and nastier as you go deeper
    const n = Math.min(26, 4 + Math.floor(index * 1.6));
    for (let i = 0; i < n; i++) {
      const r = Math.random();
      const type = index >= 2 && r < 0.12 + index * 0.015 ? 'brute' : index >= 1 && r < 0.40 ? 'runner' : 'walker';
      const s = this.level.randomReachable(p.x, p.y, 220);
      this.zombies.push(new Zombie(s.x + rand(-6, 6), s.y + rand(-6, 6), type));
    }
    // loot on the floor: guns, melee weapons, ammo
    const spot = () => this.level.randomReachable(p.x, p.y, 120);
    if (index === 0 || Math.random() < 0.40) { const s = spot(); this.pickups.push(Pickup.gun(s.x, s.y, randomGunKey(p.gunKey))); }
    if (index === 0 || Math.random() < 0.35) { const s = spot(); this.pickups.push(Pickup.melee(s.x, s.y, randomMeleeKey(p.meleeKey))); }
    if (Math.random() < 0.45) { const s = spot(); this.pickups.push(Pickup.ammoBox(s.x, s.y, randInt(8, 20))); }
    this.level.ottoAt = 18 + Math.max(0, 8 - index);   // seconds before Otto shows up
    if (index > 0) { this.message(`ROOM ${index + 1}`); Sfx.door(); }
  }

  // Something loud happened: wake every zombie within radius.
  noise(x, y, radius) {
    for (const z of this.zombies) if (!z.alert && dist(z.x, z.y, x, y) < radius) z.alerted(this);
  }
  message(text, time = 1.6) { this.msgs.push({ text, time, max: time }); }
  addDecal(x, y, size, color) {
    if (x < 0 || y < 0 || x > ROOM_W || y > ROOM_H) return;
    this.decals.push({ x, y, size, color });
    if (this.decals.length > 600) this.decals.shift();
  }

  onZombieKilled(z, angle) {
    this.kills++;
    this.combo++; this.comboTimer = 2.2;
    const pts = z.score * this.combo;
    this.score += pts;
    for (let i = 0; i < 18; i++) this.particles.push(Particle.blood(z.x, z.y, angle, '#d11'));
    this.addDecal(z.x, z.y, z.r * 1.8, '#7a0a0a');
    this.shake = Math.max(this.shake, 6);
    this.message(`+${pts}${this.combo > 1 ? '  x' + this.combo : ''}`, 0.7);
    // loot drops
    const r = Math.random(), brute = z.type === 'brute';
    if (r < (brute ? 0.30 : 0.04)) this.pickups.push(Pickup.gun(z.x, z.y, randomGunKey(this.player.gunKey)));
    else if (r < (brute ? 0.55 : 0.07)) this.pickups.push(Pickup.melee(z.x, z.y, randomMeleeKey(this.player.meleeKey)));
    else if (r < (brute ? 0.90 : 0.20)) this.pickups.push(Pickup.ammoBox(z.x, z.y, randInt(5, 14)));
    Sfx.kill();
  }

  onPlayerDied() {
    this.shake = 20;
    this.deathTime = 0;
    this.entryRank = -1; this.lastEntry = null;
    Leaderboard.refresh();
    if (Leaderboard.qualifies(this.score)) {
      this.state = 'entry';
      this.entryName = Leaderboard.lastInitials();
    } else {
      this.state = 'dead';
    }
  }

  submitScore() {
    const name = this.entryName || 'AAA';
    this.entryRank = Leaderboard.add({ name, score: this.score, kills: this.kills, room: this.roomIndex + 1 },
      rank => { this.entryRank = rank; this.best = Leaderboard.best(); });
    this.lastEntry = Leaderboard.top()[this.entryRank] || null;
    this.best = Leaderboard.best();
    this.state = 'dead';
    Sfx.pickup();
  }

  // Arcade initials entry: letters/digits type, Backspace deletes, Enter confirms.
  updateEntry() {
    for (const code of Input.pressed) {
      let ch = null;
      if (/^Key[A-Z]$/.test(code)) ch = code[3];
      else if (/^Digit[0-9]$/.test(code)) ch = code[5];
      if (ch && this.entryName.length < 3) { this.entryName += ch; Sfx.tone(600 + this.entryName.length * 100, 0.05, 'square', 0.04); }
      else if (code === 'Backspace') this.entryName = this.entryName.slice(0, -1);
      else if (code === 'Enter' || code === 'NumpadEnter') { this.submitScore(); return; }
    }
  }

  // ---------------- update ----------------
  update(dt) {
    if (this.state === 'title') {
      if (Input.justPressed('Enter', 'Space') || Input.mouse.clicked) { this.reset(); this.state = 'playing'; this.player.fireCd = this.player.meleeCd = 0.3; }
      return;
    }
    if (this.state === 'entry') {
      this.tickEffects(dt);
      this.deathTime += dt;
      this.updateEntry();
      return;
    }
    if (this.state === 'dead') {
      this.tickEffects(dt);
      this.deathTime += dt;
      // short grace so the Enter that confirmed initials (or the death itself) doesn't instantly restart
      if (this.deathTime > 0.6 && (Input.justPressed('Enter', 'KeyR') || Input.mouse.clicked)) { this.reset(); this.state = 'playing'; this.player.fireCd = this.player.meleeCd = 0.3; }
      return;
    }
    this.roomTime += dt;
    const p = this.player;
    this.flowTimer -= dt;
    if (this.flowTimer <= 0) { this.flowTimer = 0.12; this.level.computeFlow(p.x, p.y); }
    p.update(dt, this);
    for (const b of this.bullets) b.update(dt, this);
    for (const r of this.rings) r.update(dt, this);
    for (const z of this.zombies) z.update(dt, this);
    for (const k of this.pickups) k.update(dt, this);
    if (this.otto) this.otto.update(dt, this);
    this.tickEffects(dt);

    this.bullets = this.bullets.filter(b => !b.dead);
    this.rings = this.rings.filter(r => !r.dead);
    this.zombies = this.zombies.filter(z => !z.dead);
    this.pickups = this.pickups.filter(k => !k.dead);

    if (this.comboTimer > 0) { this.comboTimer -= dt; if (this.comboTimer <= 0) this.combo = 0; }

    if (!this.roomCleared && this.zombies.length === 0) {
      this.roomCleared = true; this.roomsCleared++;
      const bonus = 50 * (this.roomIndex + 1);
      this.score += bonus;
      this.message(`ROOM CLEARED  +${bonus}`, 2);
    }

    // Otto arrives if you linger
    if (!this.otto && this.roomTime > this.level.ottoAt) {
      const d = this.level.entryDir || 'W';
      const r = this.level.doors[d].rect;
      this.otto = new Otto(r.x + r.w / 2, r.y + r.h / 2, 95 + this.roomIndex * 6);
      this.message('IT HAS FOUND YOU', 2);
      Sfx.otto();
    }

    // leave through a door -> next room
    const exit = this.level.exitDir(p.x, p.y, p.r);
    if (exit) this.enterRoom(this.roomIndex + 1, OPPOSITE[exit]);
  }

  tickEffects(dt) {
    for (const pt of this.particles) pt.update(dt, this);
    this.particles = this.particles.filter(pt => !pt.dead);
    this.shake = Math.max(0, this.shake - dt * 40);
    this.flash = Math.max(0, this.flash - dt);
    for (const m of this.msgs) m.time -= dt;
    this.msgs = this.msgs.filter(m => m.time > 0);
  }

  // ---------------- draw ----------------
  draw() {
    const ctx = this.ctx, c = this.canvas;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#0a0a12'; ctx.fillRect(0, 0, c.width, c.height);
    ctx.save();
    if (this.shake > 0) ctx.translate(rand(-this.shake, this.shake), rand(-this.shake, this.shake));

    // floor grid
    ctx.strokeStyle = 'rgba(80,80,140,0.12)'; ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = 0; x <= ROOM_W; x += 40) { ctx.moveTo(x, 0); ctx.lineTo(x, ROOM_H); }
    for (let y = 0; y <= ROOM_H; y += 40) { ctx.moveTo(0, y); ctx.lineTo(ROOM_W, y); }
    ctx.stroke();
    // blood decals
    for (const d of this.decals) { ctx.fillStyle = d.color; ctx.beginPath(); ctx.arc(d.x, d.y, d.size, 0, TAU); ctx.fill(); }

    this.level.draw(ctx);
    for (const k of this.pickups) k.draw(ctx);
    for (const r of this.rings) r.draw(ctx, this.level);
    for (const z of this.zombies) z.draw(ctx);
    for (const b of this.bullets) b.draw(ctx);
    if (!this.player.dead) this.player.draw(ctx);
    if (this.otto) this.otto.draw(ctx);
    ctx.shadowBlur = 0;
    for (const pt of this.particles) pt.draw(ctx);
    ctx.restore();

    if (this.flash > 0) { ctx.fillStyle = `rgba(255,0,0,${this.flash * 0.6})`; ctx.fillRect(0, 0, ROOM_W, ROOM_H); }
    // floating messages
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    this.msgs.forEach((m, i) => {
      ctx.globalAlpha = clamp(m.time / m.max * 2, 0, 1);
      ctx.fillStyle = '#fff'; ctx.font = 'bold 22px monospace';
      ctx.shadowColor = '#f0f'; ctx.shadowBlur = 12;
      ctx.fillText(m.text, ROOM_W / 2, 90 + i * 28);
    });
    ctx.globalAlpha = 1; ctx.shadowBlur = 0;

    this.drawHud(ctx);
    if (this.state === 'title') this.drawTitle(ctx);
    if (this.state === 'dead' || this.state === 'entry') this.drawDead(ctx);
  }

  drawHud(ctx) {
    const y0 = ROOM_H;
    ctx.fillStyle = '#05050a'; ctx.fillRect(0, y0, ROOM_W, HUD_H);
    ctx.strokeStyle = '#f0f'; ctx.lineWidth = 2; ctx.shadowColor = '#f0f'; ctx.shadowBlur = 10;
    ctx.beginPath(); ctx.moveTo(0, y0 + 1); ctx.lineTo(ROOM_W, y0 + 1); ctx.stroke();
    ctx.shadowBlur = 0;
    const p = this.player, G = p.gun, M = p.melee;
    // hearts
    ctx.textAlign = 'left'; ctx.textBaseline = 'top'; ctx.font = 'bold 13px monospace';
    ctx.fillStyle = '#888'; ctx.fillText('HP', 16, y0 + 12);
    for (let i = 0; i < p.maxHp; i++) {
      ctx.fillStyle = i < p.hp ? '#f33' : '#311';
      ctx.shadowColor = '#f33'; ctx.shadowBlur = i < p.hp ? 10 : 0;
      ctx.fillRect(44 + i * 20, y0 + 12, 14, 14);
    }
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#888'; ctx.fillText(`ROOM ${this.roomIndex + 1}`, 16, y0 + 38);
    ctx.fillStyle = '#ccc'; ctx.fillText(`KILLS ${this.kills}`, 16, y0 + 56);

    const bar = (label, x, y, frac, col) => {
      ctx.fillStyle = '#888'; ctx.font = '10px monospace'; ctx.fillText(label, x, y);
      ctx.fillStyle = '#222'; ctx.fillRect(x + 46, y + 1, 70, 8);
      ctx.fillStyle = col; ctx.fillRect(x + 46, y + 1, 70 * clamp(frac, 0.03, 1), 8);
    };
    // ---- gun slot ----
    const wx = 150;
    ctx.fillStyle = G.color; ctx.shadowColor = G.color; ctx.shadowBlur = 10; ctx.font = 'bold 16px monospace';
    ctx.fillText(G.name, wx, y0 + 10);
    ctx.shadowBlur = 0;
    const empty = p.ammo <= 0;
    ctx.fillStyle = empty ? (Math.floor(performance.now() / 250) % 2 ? '#f33' : '#600') : '#fff';
    ctx.font = 'bold 20px monospace';
    ctx.fillText(empty ? 'EMPTY' : String(p.ammo), wx, y0 + 30);
    ctx.fillStyle = '#666'; ctx.font = '10px monospace';
    ctx.fillText(`/ ${G.maxAmmo}  [LMB]`, wx + (empty ? 62 : 12 + String(p.ammo).length * 12), y0 + 38);
    // ammo gauge
    ctx.fillStyle = '#222'; ctx.fillRect(wx, y0 + 56, 110, 5);
    ctx.fillStyle = empty ? '#f33' : G.color; ctx.fillRect(wx, y0 + 56, 110 * clamp(p.ammo / G.maxAmmo, 0, 1), 5);
    ctx.fillStyle = p.fireCd > 0 ? '#444' : G.color; ctx.fillRect(wx, y0 + 66, 40, 3);
    bar('speed', wx + 130, y0 + 14, G.speed / 1500, G.color);
    bar('spread', wx + 130, y0 + 26, G.spread / 0.5, G.color);
    bar('count', wx + 130, y0 + 38, G.count / 8, G.color);
    bar('rate', wx + 130, y0 + 50, 0.05 / G.rate, G.color);
    bar('dmg', wx + 130, y0 + 62, G.damage / 4, G.color);

    // ---- melee slot ----
    const mx = wx + 290;
    ctx.strokeStyle = '#333'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(mx - 14, y0 + 12); ctx.lineTo(mx - 14, y0 + 72); ctx.stroke();
    ctx.fillStyle = M.color; ctx.shadowColor = M.color; ctx.shadowBlur = 10; ctx.font = 'bold 16px monospace';
    ctx.fillText(M.name, mx, y0 + 10);
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#666'; ctx.font = '10px monospace'; ctx.fillText('[RMB / SPACE]', mx, y0 + 30);
    ctx.fillStyle = p.meleeCd > 0 ? '#444' : M.color; ctx.fillRect(mx, y0 + 66, 40, 3);
    // kill-circle preview
    ctx.strokeStyle = M.color; ctx.globalAlpha = 0.6;
    ctx.beginPath(); ctx.arc(mx + 80, y0 + 52, M.radius / 6, 0, TAU); ctx.stroke();
    ctx.globalAlpha = 1;
    bar('diam', mx + 130, y0 + 14, M.radius / 120, M.color);
    bar('speed', mx + 130, y0 + 26, M.speed / 800, M.color);
    bar('hold', mx + 130, y0 + 38, M.persist / 0.35, M.color);
    bar('dmg', mx + 130, y0 + 50, M.damage / 6, M.color);
    bar('rate', mx + 130, y0 + 62, 0.3 / M.rate, M.color);

    // score
    ctx.textAlign = 'right'; ctx.font = 'bold 22px monospace'; ctx.fillStyle = '#fff';
    ctx.shadowColor = '#0ff'; ctx.shadowBlur = 10;
    ctx.fillText(String(this.score).padStart(7, '0'), ROOM_W - 16, y0 + 10);
    ctx.shadowBlur = 0;
    ctx.font = '12px monospace'; ctx.fillStyle = '#888';
    ctx.fillText(`BEST ${this.best}`, ROOM_W - 16, y0 + 38);
    if (this.combo > 1) {
      ctx.fillStyle = '#ff0'; ctx.font = 'bold 14px monospace';
      ctx.fillText(`COMBO x${this.combo}`, ROOM_W - 16, y0 + 56);
    }
    // Otto warning
    if (this.state === 'playing' && !this.otto) {
      const left = this.level.ottoAt - this.roomTime;
      if (left < 6) { ctx.fillStyle = '#f0f'; ctx.font = 'bold 12px monospace'; ctx.textAlign = 'center';
        ctx.fillText(`MOVE. ${Math.ceil(left)}`, ROOM_W / 2, ROOM_H - 16); }
    }
  }

  drawBoard(ctx, x, y, w, highlightRank = -1, rows = 10) {
    const top = Leaderboard.top(rows);
    ctx.textAlign = 'left'; ctx.textBaseline = 'top';
    ctx.font = 'bold 14px monospace'; ctx.fillStyle = '#f0f'; ctx.shadowColor = '#f0f'; ctx.shadowBlur = 10;
    ctx.fillText('HIGH SCORES', x, y);
    ctx.shadowBlur = 0;
    ctx.font = '10px monospace'; ctx.fillStyle = Leaderboard.online ? '#0f0' : '#777';
    ctx.fillText(Leaderboard.online ? '● SHARED' : Leaderboard.checked ? '○ LOCAL ONLY' : '… connecting', x + 110, y + 3);
    ctx.font = '12px monospace'; ctx.fillStyle = '#666';
    ctx.fillText('#   NAME   SCORE   KILLS  ROOM', x, y + 20);
    if (!top.length) { ctx.fillStyle = '#555'; ctx.fillText('-- no survivors yet --', x, y + 40); return; }
    ctx.font = '13px monospace';
    top.forEach((e, i) => {
      const hl = i === highlightRank;
      const yy = y + 40 + i * 18;
      if (hl) { ctx.fillStyle = 'rgba(255,255,0,0.12)'; ctx.fillRect(x - 6, yy - 2, w, 17); }
      ctx.fillStyle = hl ? (Math.floor(this.deathTime * 4) % 2 ? '#ff0' : '#fff') : i === 0 ? '#0ff' : '#ccc';
      const line = `${String(i + 1).padStart(2)}  ${e.name.padEnd(3)}  ${String(e.score).padStart(7)}   ${String(e.kills).padStart(4)}   ${String(e.room).padStart(3)}`;
      ctx.fillText(line, x, yy);
    });
  }

  drawTitle(ctx) {
    ctx.fillStyle = 'rgba(5,5,10,0.82)'; ctx.fillRect(0, 0, ROOM_W, ROOM_H);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = 'bold 84px monospace'; ctx.fillStyle = '#0ff'; ctx.shadowColor = '#0ff'; ctx.shadowBlur = 30;
    ctx.fillText('Z O M B', ROOM_W / 2, 110);
    ctx.shadowBlur = 0; ctx.font = '15px monospace'; ctx.fillStyle = '#ccc'; ctx.textAlign = 'left'; ctx.textBaseline = 'top';
    const lines = [
      'WASD / arrows   move',
      'mouse           aim',
      'LMB             shoot (loud — wakes the dead)',
      'RMB / SPACE     melee kill circle (quiet)',
      '',
      'walk over a gun or blade to swap it;',
      'your old one drops. guns run dry —',
      'grab ammo boxes.',
      '',
      'leave through any green door to reach',
      'the next room. don\'t linger: something',
      'comes for stragglers.',
    ];
    lines.forEach((l, i) => ctx.fillText(l, 60, 190 + i * 22));
    this.drawBoard(ctx, 560, 190, 340, -1, 10);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = Math.floor(performance.now() / 500) % 2 ? '#fff' : '#888'; ctx.font = 'bold 18px monospace';
    ctx.fillText('press ENTER or click to start', ROOM_W / 2, ROOM_H - 40);
  }

  drawDead(ctx) {
    ctx.fillStyle = 'rgba(40,0,0,0.7)'; ctx.fillRect(0, 0, ROOM_W, ROOM_H);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = 'bold 64px monospace'; ctx.fillStyle = '#f33'; ctx.shadowColor = '#f33'; ctx.shadowBlur = 30;
    ctx.fillText('YOU DIED', ROOM_W / 2, 70);
    ctx.shadowBlur = 0; ctx.font = '18px monospace'; ctx.fillStyle = '#fff';
    ctx.fillText(`SCORE ${this.score}   KILLS ${this.kills}   ROOM ${this.roomIndex + 1}`, ROOM_W / 2, 125);
    if (this.state === 'entry') {
      ctx.fillStyle = '#ff0'; ctx.font = 'bold 20px monospace'; ctx.shadowColor = '#ff0'; ctx.shadowBlur = 12;
      ctx.fillText('HIGH SCORE!  ENTER YOUR INITIALS', ROOM_W / 2, 175);
      ctx.shadowBlur = 0;
      // three letter boxes
      for (let i = 0; i < 3; i++) {
        const bx = ROOM_W / 2 - 60 + i * 40, by = 200;
        const active = i === Math.min(this.entryName.length, 2) && this.entryName.length < 3 || (this.entryName.length === 3 && i === 2);
        ctx.strokeStyle = active && Math.floor(this.deathTime * 4) % 2 ? '#ff0' : '#888'; ctx.lineWidth = 2;
        ctx.strokeRect(bx, by, 32, 40);
        ctx.fillStyle = '#fff'; ctx.font = 'bold 28px monospace';
        ctx.fillText(this.entryName[i] || (active ? '_' : ''), bx + 16, by + 21);
      }
      ctx.fillStyle = '#aaa'; ctx.font = '13px monospace';
      ctx.fillText('type letters · BACKSPACE · ENTER to confirm', ROOM_W / 2, 262);
      this.drawBoard(ctx, 310, 295, 340, -1, 10);
    } else {
      this.drawBoard(ctx, 310, 175, 340, this.entryRank, 10);
      if (this.deathTime > 0.6) {
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillStyle = Math.floor(this.deathTime * 2) % 2 ? '#fff' : '#888'; ctx.font = 'bold 16px monospace';
        ctx.fillText('ENTER / click to try again', ROOM_W / 2, ROOM_H - 40);
      }
    }
  }

  frame(t) {
    const dt = Math.min(0.05, (t - this.last) / 1000);
    this.last = t;
    this.update(dt);
    this.draw();
    Input.endFrame();
    requestAnimationFrame(tt => this.frame(tt));
  }
}

window.addEventListener('load', () => { window.game = new Game(document.getElementById('game')); });
