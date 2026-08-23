'use strict';
// Persistent top-10, arcade style.
// Online: talks to server.js (/api/scores) so the board is shared by everyone on that server.
// Offline (file://, python http.server, server down): falls back to localStorage.
const Leaderboard = {
  KEY: 'zomb.leaderboard.v1',
  NAME_KEY: 'zomb.initials',
  MAX: 10,
  API: 'api/scores',     // relative to the page, so the game works mounted at / or /zomb/
  _entries: null,
  online: false,       // did the last fetch succeed?
  checked: false,      // have we tried the API at all?
  onChange: null,      // callback(entries) when the board updates asynchronously

  // ---- local store ----
  load() {
    if (this._entries) return this._entries;
    try {
      const raw = JSON.parse(localStorage.getItem(this.KEY) || '[]');
      this._entries = Array.isArray(raw) ? raw.filter(e => e && typeof e.score === 'number') : [];
    } catch (e) { this._entries = []; }
    this._sort();
    return this._entries;
  },
  _sort() { this._entries.sort((a, b) => b.score - a.score || b.kills - a.kills); },
  save() {
    try { localStorage.setItem(this.KEY, JSON.stringify(this._entries.slice(0, this.MAX))); } catch (e) { /* private mode etc. */ }
  },
  top(n = this.MAX) { return this.load().slice(0, n); },
  best() { const t = this.load(); return t.length ? t[0].score : 0; },
  qualifies(score) {
    if (score <= 0) return false;
    const t = this.load();
    return t.length < this.MAX || score > t[t.length - 1].score;
  },
  lastInitials() { try { return localStorage.getItem(this.NAME_KEY) || ''; } catch (e) { return ''; } },
  clear() { this._entries = []; this.save(); },

  // ---- remote ----
  // Pull the shared board; on success it replaces the local cache.
  refresh() {
    if (typeof fetch !== 'function' || (typeof location !== 'undefined' && location.protocol === 'file:')) { this.checked = true; return Promise.resolve(false); }
    return fetch(this.API, { cache: 'no-store' })
      .then(r => (r.ok ? r.json() : Promise.reject(new Error(r.status))))
      .then(d => {
        if (!d || !Array.isArray(d.top)) throw new Error('bad payload');
        this._entries = d.top; this._sort(); this.save();
        this.online = true; this.checked = true;
        if (this.onChange) this.onChange(this._entries);
        return true;
      })
      .catch(() => { this.online = false; this.checked = true; return false; });
  },

  // Add an entry. Returns the local rank immediately; if online, submits to the server and calls
  // done(rank) again with the authoritative rank once the server answers.
  add(entry, done) {
    const t = this.load();
    const e = { name: (entry.name || 'AAA').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 3) || 'AAA',
                score: entry.score | 0, kills: entry.kills | 0, room: entry.room | 0,
                date: entry.date || new Date().toISOString().slice(0, 10) };
    t.push(e); this._sort(); t.splice(this.MAX);
    this.save();
    try { localStorage.setItem(this.NAME_KEY, e.name); } catch (err) { /* ignore */ }
    const localRank = t.indexOf(e);
    if (this.online && typeof fetch === 'function') {
      fetch(this.API, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(e) })
        .then(r => (r.ok ? r.json() : Promise.reject(new Error(r.status))))
        .then(d => {
          if (!d || !Array.isArray(d.top)) throw new Error('bad payload');
          this._entries = d.top; this._sort(); this.save();
          if (this.onChange) this.onChange(this._entries);
          if (done) done(typeof d.rank === 'number' ? d.rank : -1);
        })
        .catch(() => { this.online = false; });
    }
    return localRank;
  },
};
