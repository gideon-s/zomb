#!/usr/bin/env node
'use strict';
// ZOMB server: serves the game and a tiny shared-leaderboard API. Zero dependencies.
//   node server.js            -> http://localhost:8000
//   PORT=9000 node server.js
// Scores persist in data/scores.json (override dir with ZOMB_DATA_DIR).
// Behind nginx, proxy /zomb/api/ -> http://127.0.0.1:PORT/api/ and serve the static files directly.
const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = __dirname;
const PORT = +(process.env.PORT || 8000);
const DATA_DIR = process.env.ZOMB_DATA_DIR ? path.resolve(process.env.ZOMB_DATA_DIR) : path.join(ROOT, 'data');
const DATA_FILE = path.join(DATA_DIR, 'scores.json');
const KEEP = 100;        // rows stored
const TOP = 10;          // rows served
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
               '.json': 'application/json; charset=utf-8', '.png': 'image/png', '.ico': 'image/x-icon', '.md': 'text/plain; charset=utf-8' };

let scores = [];
try { scores = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8')); if (!Array.isArray(scores)) scores = []; } catch (e) { scores = []; }
const sortScores = () => scores.sort((a, b) => b.score - a.score || b.kills - a.kills || a.ts - b.ts);
sortScores();

let saveTimer = null;
function save() {            // debounced atomic write
  if (saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    try {
      fs.mkdirSync(DATA_DIR, { recursive: true });
      fs.writeFileSync(DATA_FILE + '.tmp', JSON.stringify(scores, null, 1));
      fs.renameSync(DATA_FILE + '.tmp', DATA_FILE);
    } catch (e) { console.error('save failed:', e.message); }
  }, 200);
}

const publicRow = e => ({ name: e.name, score: e.score, kills: e.kills, room: e.room, date: e.date });
const top = () => scores.slice(0, TOP).map(publicRow);

// very light per-IP throttle on submissions
const lastPost = new Map();
function throttled(ip) {
  const now = Date.now(), last = lastPost.get(ip) || 0;
  if (now - last < 1500) return true;
  lastPost.set(ip, now);
  if (lastPost.size > 5000) lastPost.clear();
  return false;
}

function json(res, code, body) {
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'Access-Control-Allow-Origin': '*' });
  res.end(JSON.stringify(body));
}

function handleApi(req, res, url) {
  if (req.method === 'OPTIONS') {
    res.writeHead(204, { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET,POST,OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type' });
    return res.end();
  }
  if (url.pathname === '/api/scores' && req.method === 'GET') return json(res, 200, { top: top(), count: scores.length });
  if (url.pathname === '/api/scores' && req.method === 'POST') {
    const ip = req.socket.remoteAddress;
    if (throttled(ip)) return json(res, 429, { error: 'slow down' });
    let body = '';
    req.on('data', c => { body += c; if (body.length > 2048) req.destroy(); });
    req.on('end', () => {
      let d;
      try { d = JSON.parse(body); } catch (e) { return json(res, 400, { error: 'bad json' }); }
      const name = String(d.name || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 3);
      const score = d.score | 0, kills = d.kills | 0, room = d.room | 0;
      if (!name || score <= 0 || score > 1e8 || kills < 0 || kills > 1e6 || room < 1 || room > 1e5) return json(res, 400, { error: 'bad entry' });
      const e = { name, score, kills, room, date: new Date().toISOString().slice(0, 10), ts: Date.now() };
      scores.push(e); sortScores();
      const rank = scores.indexOf(e);
      scores.length = Math.min(scores.length, KEEP);
      save();
      console.log(`score: ${name} ${score} (kills ${kills}, room ${room}) -> rank ${rank + 1}`);
      return json(res, 200, { rank: rank < TOP ? rank : -1, top: top() });
    });
    return;
  }
  json(res, 404, { error: 'not found' });
}

function serveStatic(req, res, url) {
  let p = decodeURIComponent(url.pathname);
  if (p === '/') p = '/index.html';
  const file = path.normalize(path.join(ROOT, p));
  if (!file.startsWith(ROOT + path.sep) || file.startsWith(DATA_DIR) || /^(server\.js|package\.json|\.gitignore)$/.test(path.basename(file)) || p.startsWith('/deploy/')) { res.writeHead(403); return res.end('forbidden'); }
  fs.readFile(file, (err, buf) => {
    if (err) { res.writeHead(404); return res.end('not found'); }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    res.end(buf);
  });
}

http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname.startsWith('/api/')) return handleApi(req, res, url);
  if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); return res.end(); }
  serveStatic(req, res, url);
}).listen(PORT, () => console.log(`ZOMB  http://localhost:${PORT}   (scores -> ${path.relative(ROOT, DATA_FILE)})`));
