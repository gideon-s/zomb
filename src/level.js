'use strict';
const ROOM_W = 960, ROOM_H = 560;     // playfield (HUD lives below)
const WALL_T = 8;                     // wall thickness
const DOOR_W = 96;                    // door gap width
const COLS = 5, ROWS = 3;             // Berzerk layout: 5x3 cells -> 4x2 interior posts
const DIRS = { N: [0, -1], S: [0, 1], E: [1, 0], W: [-1, 0] };
const OPPOSITE = { N: 'S', S: 'N', E: 'W', W: 'E' };

class Level {
  constructor(index, entryDir, spawnX, spawnY) {
    this.index = index;
    this.entryDir = entryDir;          // door we came in through (sealed), or null for first room
    this.hue = (200 + index * 37) % 360;
    this.cache = null;
    // Regenerate until every open door can be reached from the spawn point (no dead-end rooms).
    for (let tries = 0; tries < 40; tries++) {
      this.walls = [];                 // axis-aligned rects
      this.doors = {};                 // dir -> {rect, open}
      this.reach = [];                 // reachable spawn points
      this._solids = null;
      this.generate();
      this.buildReach(spawnX, spawnY);
      const need = tries < 30 ? 'all' : 'any';
      const open = Object.keys(this.doors).filter(d => this.doors[d].open);
      const ok = open.map(d => this.doorReachable(d));
      if (need === 'all' ? ok.every(Boolean) : ok.some(Boolean)) break;
    }
    this.buildNav();
  }

  // ---------- navigation: flow field + line of sight ----------
  buildNav() {
    const cs = 16, margin = 13;
    const cols = Math.ceil(ROOM_W / cs), rows = Math.ceil(ROOM_H / cs);
    const solids = this.solids();
    const blocked = new Uint8Array(cols * rows);
    for (let c = 0; c < cols; c++) for (let r = 0; r < rows; r++) {
      const cell = { x: c * cs - margin, y: r * cs - margin, w: cs + margin * 2, h: cs + margin * 2 };
      for (const w of solids) if (rectsOverlap(cell, w)) { blocked[c + r * cols] = 1; break; }
    }
    this.nav = { cs, cols, rows, blocked, dist: new Int32Array(cols * rows).fill(-1), queue: new Int32Array(cols * rows) };
    this.flowCell = -1;
  }

  navCell(x, y) {
    const n = this.nav;
    return clamp(Math.floor(x / n.cs), 0, n.cols - 1) + clamp(Math.floor(y / n.cs), 0, n.rows - 1) * n.cols;
  }

  // BFS distances from the player's cell. Cheap enough to run several times a second.
  computeFlow(px, py) {
    const n = this.nav;
    let start = this.navCell(px, py);
    if (n.blocked[start]) {            // player hugging a wall: start from nearest open cell
      const sc = start % n.cols, sr = (start / n.cols) | 0;
      let bd = Infinity;
      for (let dc = -3; dc <= 3; dc++) for (let dr = -3; dr <= 3; dr++) {
        const c = sc + dc, r = sr + dr;
        if (c < 0 || r < 0 || c >= n.cols || r >= n.rows || n.blocked[c + r * n.cols]) continue;
        const d = dc * dc + dr * dr;
        if (d < bd) { bd = d; start = c + r * n.cols; }
      }
    }
    if (start === this.flowCell) return;
    this.flowCell = start;
    const { cols, rows, blocked, dist, queue } = n;
    dist.fill(-1);
    let head = 0, tail = 0;
    queue[tail++] = start; dist[start] = 0;
    while (head < tail) {
      const k = queue[head++];
      const c = k % cols, r = (k / cols) | 0, dk = dist[k] + 1;
      if (c > 0 && !blocked[k - 1] && dist[k - 1] < 0) { dist[k - 1] = dk; queue[tail++] = k - 1; }
      if (c < cols - 1 && !blocked[k + 1] && dist[k + 1] < 0) { dist[k + 1] = dk; queue[tail++] = k + 1; }
      if (r > 0 && !blocked[k - cols] && dist[k - cols] < 0) { dist[k - cols] = dk; queue[tail++] = k - cols; }
      if (r < rows - 1 && !blocked[k + cols] && dist[k + cols] < 0) { dist[k + cols] = dk; queue[tail++] = k + cols; }
    }
  }

  // Unit direction toward the player along the flow field, or null if unreachable.
  flowDir(x, y) {
    const n = this.nav, { cols, rows, blocked, dist, cs } = n;
    const k = this.navCell(x, y);
    const c = k % cols, r = (k / cols) | 0;
    let best = -1, bestD = dist[k] >= 0 ? dist[k] : Infinity, bc = c, br = r;
    for (let dc = -1; dc <= 1; dc++) for (let dr = -1; dr <= 1; dr++) {
      if (!dc && !dr) continue;
      const nc = c + dc, nr = r + dr;
      if (nc < 0 || nr < 0 || nc >= cols || nr >= rows) continue;
      const nk = nc + nr * cols;
      if (blocked[nk] || dist[nk] < 0) continue;
      if (dc && dr && (blocked[k + dc] || blocked[k + dr * cols])) continue; // no corner cutting
      const dd = dist[nk] + (dc && dr ? 0.4 : 0);
      if (dd < bestD) { bestD = dd; best = nk; bc = nc; br = nr; }
    }
    if (best < 0) return null;
    const tx = bc * cs + cs / 2, ty = br * cs + cs / 2;
    const dx = tx - x, dy = ty - y, d = Math.hypot(dx, dy) || 1;
    return { x: dx / d, y: dy / d };
  }

  hasLOS(x1, y1, x2, y2) {
    const d = Math.hypot(x2 - x1, y2 - y1), steps = Math.ceil(d / 6);
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      if (this.pointBlocked(x1 + (x2 - x1) * t, y1 + (y2 - y1) * t)) return false;
    }
    return true;
  }

  // Is the inside of door `d` in the reachable set?
  doorReachable(d) {
    const r = this.doors[d].rect, inset = 36;
    const x = d === 'W' ? inset : d === 'E' ? ROOM_W - inset : r.x + r.w / 2;
    const y = d === 'N' ? inset : d === 'S' ? ROOM_H - inset : r.y + r.h / 2;
    return this.reach.some(p => Math.abs(p.x - x) <= 20 && Math.abs(p.y - y) <= 20);
  }

  generate() {
    const W = ROOM_W, H = ROOM_H, T = WALL_T, D = DOOR_W;
    const w = this.walls;
    // Border with centred door gaps
    const hx0 = (W - D) / 2, hx1 = (W + D) / 2, vy0 = (H - D) / 2, vy1 = (H + D) / 2;
    w.push({ x: 0, y: 0, w: hx0, h: T }, { x: hx1, y: 0, w: W - hx1, h: T });          // top
    w.push({ x: 0, y: H - T, w: hx0, h: T }, { x: hx1, y: H - T, w: W - hx1, h: T });  // bottom
    w.push({ x: 0, y: 0, w: T, h: vy0 }, { x: 0, y: vy1, w: T, h: H - vy1 });          // left
    w.push({ x: W - T, y: 0, w: T, h: vy0 }, { x: W - T, y: vy1, w: T, h: H - vy1 });  // right
    this.doors = {
      N: { rect: { x: hx0, y: 0, w: D, h: T }, open: true },
      S: { rect: { x: hx0, y: H - T, w: D, h: T }, open: true },
      W: { rect: { x: 0, y: vy0, w: T, h: D }, open: true },
      E: { rect: { x: W - T, y: vy0, w: T, h: D }, open: true },
    };
    if (this.entryDir) this.doors[this.entryDir].open = false;
    // Interior posts: each grows one (sometimes two) walls toward a neighbouring post / border.
    const cw = W / COLS, ch = H / ROWS;
    const extraChance = Math.min(0.45, 0.15 + this.index * 0.03);
    for (let i = 1; i < COLS; i++) {
      for (let j = 1; j < ROWS; j++) {
        const px = i * cw, py = j * ch;
        const dirs = Object.keys(DIRS);
        const first = pick(dirs);
        const chosen = [first];
        if (Math.random() < extraChance) {
          const second = pick(dirs.filter(d => d !== first && d !== OPPOSITE[first]));
          chosen.push(second);
        }
        for (const d of chosen) {
          const [dx, dy] = DIRS[d];
          const ex = px + dx * cw, ey = py + dy * ch;
          const x0 = Math.min(px, ex), y0 = Math.min(py, ey);
          if (dx !== 0) w.push({ x: x0 - T / 2, y: py - T / 2, w: cw + T, h: T });
          else w.push({ x: px - T / 2, y: y0 - T / 2, w: T, h: ch + T });
        }
      }
    }
  }

  // Solid rects = walls + any sealed doors
  solids() {
    const s = this.walls.slice();
    for (const d in this.doors) if (!this.doors[d].open) s.push(this.doors[d].rect);
    return s;
  }

  // Push a circular entity out of all solids. Returns true if any collision happened.
  collide(e) {
    let hit = false;
    for (const r of this._solids || (this._solids = this.solids())) {
      const p = circleRectPush(e.x, e.y, e.r, r);
      if (p) { e.x = p.x; e.y = p.y; hit = true; }
    }
    return hit;
  }

  pointBlocked(x, y) {
    for (const r of this._solids || (this._solids = this.solids())) if (pointInRect(x, y, r)) return true;
    return false;
  }

  // Which door (if any) did a circle at x,y leave the room through?
  exitDir(x, y, r) {
    if (x < -r) return 'W';
    if (x > ROOM_W + r) return 'E';
    if (y < -r) return 'N';
    if (y > ROOM_H + r) return 'S';
    return null;
  }

  // Flood-fill a coarse grid from (px,py); cells reachable by a ~14px-radius body become spawn points.
  buildReach(px, py) {
    const cs = 20, margin = 14;
    const cols = Math.ceil(ROOM_W / cs), rows = Math.ceil(ROOM_H / cs);
    const solids = this.solids();
    const blocked = new Uint8Array(cols * rows);
    for (let c = 0; c < cols; c++) for (let r = 0; r < rows; r++) {
      const cell = { x: c * cs - margin, y: r * cs - margin, w: cs + margin * 2, h: cs + margin * 2 };
      for (const s of solids) if (rectsOverlap(cell, s)) { blocked[c + r * cols] = 1; break; }
    }
    const seen = new Uint8Array(cols * rows);
    let sc = clamp(Math.floor(px / cs), 0, cols - 1), sr = clamp(Math.floor(py / cs), 0, rows - 1);
    // start from the nearest unblocked cell (the player may stand inside the wall margin by a door)
    if (blocked[sc + sr * cols]) {
      let best = null, bd = Infinity;
      for (let c = 0; c < cols; c++) for (let r = 0; r < rows; r++) {
        if (blocked[c + r * cols]) continue;
        const d = (c - sc) ** 2 + (r - sr) ** 2;
        if (d < bd) { bd = d; best = [c, r]; }
      }
      if (best) [sc, sr] = best;
    }
    const q = [[sc, sr]]; seen[sc + sr * cols] = 1;
    this.reach = [];
    while (q.length) {
      const [c, r] = q.pop();
      if (blocked[c + r * cols]) continue;
      this.reach.push({ x: c * cs + cs / 2, y: r * cs + cs / 2 });
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nc = c + dx, nr = r + dy;
        if (nc < 0 || nr < 0 || nc >= cols || nr >= rows) continue;
        const k = nc + nr * cols;
        if (!seen[k]) { seen[k] = 1; q.push([nc, nr]); }
      }
    }
  }

  randomReachable(awayX, awayY, minDist) {
    for (let tries = 0; tries < 80; tries++) {
      const p = pick(this.reach);
      if (p && dist(p.x, p.y, awayX, awayY) >= minDist) return p;
    }
    return pick(this.reach) || { x: ROOM_W / 2, y: ROOM_H / 2 };
  }

  // Render walls once to an offscreen canvas (glow is expensive).
  draw(ctx) {
    if (!this.cache) {
      const c = document.createElement('canvas');
      c.width = ROOM_W; c.height = ROOM_H;
      const g = c.getContext('2d');
      const col = `hsl(${this.hue},100%,60%)`;
      g.shadowColor = col; g.shadowBlur = 18;
      g.fillStyle = col;
      for (const r of this.walls) g.fillRect(r.x, r.y, r.w, r.h);
      g.shadowBlur = 0;
      g.fillStyle = '#fff';
      for (const r of this.walls) g.fillRect(r.x + 2, r.y + 2, Math.max(1, r.w - 4), Math.max(1, r.h - 4));
      // sealed door
      for (const d in this.doors) if (!this.doors[d].open) {
        const r = this.doors[d].rect;
        g.shadowColor = '#f33'; g.shadowBlur = 18; g.fillStyle = '#f33';
        g.fillRect(r.x, r.y, r.w, r.h);
        g.shadowBlur = 0;
      }
      // open door markers
      g.strokeStyle = '#0f0'; g.lineWidth = 2; g.setLineDash([6, 6]);
      for (const d in this.doors) if (this.doors[d].open) {
        const r = this.doors[d].rect;
        g.strokeRect(r.x + 0.5, r.y + 0.5, r.w - 1, r.h - 1);
      }
      this.cache = c;
    }
    ctx.drawImage(this.cache, 0, 0);
  }
}
