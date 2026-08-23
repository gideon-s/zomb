'use strict';
// Tiny WebAudio synth – no assets required.
const Sfx = {
  ctx: null,
  init() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) this.ctx = new AC();
    }
    if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
  },
  tone(freq, dur, type = 'square', vol = 0.06, slide = 0, delay = 0) {
    if (!this.ctx) return;
    const t0 = this.ctx.currentTime + delay;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t0);
    o.frequency.linearRampToValueAtTime(Math.max(20, freq + slide), t0 + dur);
    g.gain.setValueAtTime(vol, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g).connect(this.ctx.destination);
    o.start(t0);
    o.stop(t0 + dur + 0.02);
  },
  noise(dur, vol = 0.08) {
    if (!this.ctx) return;
    const n = Math.floor(this.ctx.sampleRate * dur);
    const buf = this.ctx.createBuffer(1, n, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
    const s = this.ctx.createBufferSource();
    const g = this.ctx.createGain();
    g.gain.value = vol;
    s.buffer = buf;
    s.connect(g).connect(this.ctx.destination);
    s.start();
  },
  shoot()  { this.tone(260, 0.07, 'square', 0.05, -180); this.noise(0.04, 0.04); },
  melee()  { this.tone(70, 0.22, 'sawtooth', 0.08, 260); },
  hit()    { this.tone(140, 0.05, 'triangle', 0.07, -60); },
  kill()   { this.tone(90, 0.18, 'sawtooth', 0.09, -50); this.noise(0.12, 0.06); },
  hurt()   { this.tone(110, 0.35, 'square', 0.12, -70); this.noise(0.2, 0.1); },
  pickup() { this.tone(440, 0.08, 'sine', 0.07); this.tone(660, 0.08, 'sine', 0.07, 0, 0.08); this.tone(880, 0.12, 'sine', 0.07, 0, 0.16); },
  door()   { this.tone(200, 0.12, 'triangle', 0.06, 200); },
  otto()   { this.tone(55, 0.5, 'sawtooth', 0.1, 30); },
  click()  { this.tone(1200, 0.03, 'square', 0.04, -600); this.tone(500, 0.03, 'square', 0.03, -300, 0.05); },
  wall()   { this.tone(900, 0.03, 'square', 0.03, -400); },
};
