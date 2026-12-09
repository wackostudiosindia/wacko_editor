#!/usr/bin/env node
/* Wacko Editor — synthesizes the starter sound effects and music beds in
   library/sfx/ (funny, cinematic, transitions, ui, music). Everything is made
   from oscillators and noise in this file: no samples, nothing to license, the
   same output every run (seeded). Needs ffmpeg with libmp3lame.
   Run: node tools/make-audio.js            (all)
        node tools/make-audio.js boing riser (only those whose name contains a word) */
"use strict";
const fs = require("fs"), path = require("path"), os = require("os"), { execFileSync } = require("child_process");
const SR = 44100, TAU = Math.PI * 2;
const OUT = path.join(__dirname, "..", "library", "sfx");
let seed = 1;
const rand = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
const noise = () => rand() * 2 - 1;
const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

class Track {
  constructor(sec) { this.n = Math.ceil(sec * SR); this.L = new Float32Array(this.n); this.R = new Float32Array(this.n); }
  add(i, v, pan = 0) {
    if (i < 0 || i >= this.n) return;
    const a = (clamp(pan, -1, 1) + 1) * Math.PI / 4;
    this.L[i] += v * Math.cos(a) * 1.4142; this.R[i] += v * Math.sin(a) * 1.4142;
  }
  mix(o, g = 1) { for (let i = 0; i < Math.min(this.n, o.n); i++) { this.L[i] += o.L[i] * g; this.R[i] += o.R[i] * g; } return this; }
}
class Biquad {
  constructor() { this.x1 = this.x2 = this.y1 = this.y2 = 0; this.set("lp", 1000, 0.7); }
  set(type, f, q = 0.707) {
    const w = TAU * clamp(f, 10, SR * 0.45) / SR, c = Math.cos(w), al = Math.sin(w) / (2 * q);
    let b0, b1, b2;
    if (type === "lp") { b0 = (1 - c) / 2; b1 = 1 - c; b2 = b0; }
    else if (type === "hp") { b0 = (1 + c) / 2; b1 = -(1 + c); b2 = b0; }
    else { b0 = al; b1 = 0; b2 = -al; }   // band-pass
    const a0 = 1 + al;
    this.b0 = b0 / a0; this.b1 = b1 / a0; this.b2 = b2 / a0; this.a1 = -2 * c / a0; this.a2 = (1 - al) / a0;
    return this;
  }
  run(x) {
    const y = this.b0 * x + this.b1 * this.x1 + this.b2 * this.x2 - this.a1 * this.y1 - this.a2 * this.y2;
    this.x2 = this.x1; this.x1 = x; this.y2 = this.y1; this.y1 = y;
    return y;
  }
}
/* a small Schroeder reverb, in place, mix 0…1 */
function reverb(tr, mix = 0.25, size = 1) {
  for (const [ch, off] of [[tr.L, 0], [tr.R, 23]]) {
    const combs = [1116, 1188, 1277, 1356].map((d) => ({ buf: new Float32Array(Math.round((d + off) * size)), i: 0, f: 0 }));
    const aps = [556, 441].map((d) => ({ buf: new Float32Array(d + off), i: 0 }));
    for (let n = 0; n < tr.n; n++) {
      const x = ch[n];
      let y = 0;
      for (const c of combs) { const o = c.buf[c.i]; c.f = o * 0.8 + c.f * 0.2; c.buf[c.i] = x + c.f * 0.84; c.i = (c.i + 1) % c.buf.length; y += o; }
      y *= 0.25;
      for (const a of aps) { const o = a.buf[a.i]; const v = y + o * 0.5; a.buf[a.i] = v; a.i = (a.i + 1) % a.buf.length; y = o - v * 0.5; }
      ch[n] = x * (1 - mix * 0.5) + y * mix;
    }
  }
  return tr;
}
const env = (t, a, d) => (t < a ? t / a : Math.exp(-(t - a) / d));   // attack, then exponential decay

/* ── instruments: each writes into a track at time t (s) ── */
const I = {
  kick(tr, t, v = 1) { let ph = 0; for (let i = 0; i < 0.5 * SR; i++) { const s = i / SR, f = 45 + 80 * Math.exp(-s * 30); ph += f / SR; tr.add(Math.round(t * SR) + i, (Math.sin(TAU * ph) * Math.exp(-s * 7) + (i < 60 ? noise() * 0.4 : 0)) * v); } },
  snare(tr, t, v = 1, pan = 0) { const bp = new Biquad().set("bp", 1900, 0.8); let ph = 0; for (let i = 0; i < 0.25 * SR; i++) { const s = i / SR; ph += 190 / SR; tr.add(Math.round(t * SR) + i, (bp.run(noise()) * 1.4 * Math.exp(-s * 18) + Math.sin(TAU * ph) * 0.5 * Math.exp(-s * 30)) * v, pan); } },
  clap(tr, t, v = 1, pan = 0) { const bp = new Biquad().set("bp", 1300, 1); for (let i = 0; i < 0.22 * SR; i++) { const s = i / SR, burst = s < 0.03 ? (Math.floor(s / 0.01) % 2 ? 0.3 : 1) : 1; tr.add(Math.round(t * SR) + i, bp.run(noise()) * 1.6 * burst * Math.exp(-s * 16) * v, pan); } },
  hat(tr, t, v = 0.4, open = false, pan = 0.25) { const hp = new Biquad().set("hp", 7500, 0.7); const d = open ? 0.22 : 0.035; for (let i = 0; i < (open ? 0.4 : 0.08) * SR; i++) tr.add(Math.round(t * SR) + i, hp.run(noise()) * Math.exp(-(i / SR) / d) * v, pan); },
  tom(tr, t, f = 110, v = 1, pan = 0) { let ph = 0; for (let i = 0; i < 0.8 * SR; i++) { const s = i / SR; ph += f * (1 + 0.6 * Math.exp(-s * 18)) / SR; tr.add(Math.round(t * SR) + i, Math.sin(TAU * ph) * Math.exp(-s * 4) * v, pan); } },
  block(tr, t, v = 0.5, pan = 0) { for (let i = 0; i < 0.08 * SR; i++) { const s = i / SR; tr.add(Math.round(t * SR) + i, (Math.sin(TAU * 1050 * s) + 0.5 * Math.sin(TAU * 1730 * s)) * Math.exp(-s * 60) * v, pan); } },
  shaker(tr, t, v = 0.2, pan = -0.3) { const bp = new Biquad().set("bp", 6000, 1.2); for (let i = 0; i < 0.09 * SR; i++) { const s = i / SR; tr.add(Math.round(t * SR) + i, bp.run(noise()) * Math.sin(Math.PI * s / 0.09) * v, pan); } },
  sub(tr, t, f, dur, v = 0.6) { let ph = 0; for (let i = 0; i < (dur + 0.1) * SR; i++) { const s = i / SR; ph += f / SR; const e = Math.min(1, s * 80) * (s < dur ? 1 : Math.exp(-(s - dur) * 40)); tr.add(Math.round(t * SR) + i, (Math.sin(TAU * ph) + 0.25 * Math.sin(2 * TAU * ph)) * e * v); } },
  bass(tr, t, f, dur, v = 0.45, cut = 900) { const lp = new Biquad(); let ph = 0; for (let i = 0; i < (dur + 0.08) * SR; i++) { const s = i / SR; ph += f / SR; if (!(i & 31)) lp.set("lp", cut * (0.4 + 1.6 * Math.exp(-s * 8)), 1.1); const saw = 2 * (ph % 1) - 1, e = Math.min(1, s * 200) * (s < dur ? 1 : Math.exp(-(s - dur) * 40)); tr.add(Math.round(t * SR) + i, lp.run(saw) * e * v); } },
  pluck(tr, t, f, v = 0.5, pan = 0, bright = 0.5) {   // Karplus-Strong string
    const N = Math.max(2, Math.round(SR / f)), buf = new Float32Array(N);
    for (let i = 0; i < N; i++) buf[i] = noise();
    let idx = 0, last = 0;
    const damp = 0.494 + 0.005 * bright;
    for (let i = 0; i < 1.6 * SR; i++) {
      const a = buf[idx], b = buf[(idx + 1) % N], y = (a + b) * damp;
      buf[idx] = y; idx = (idx + 1) % N;
      last = last * (1 - bright) + y * bright;
      tr.add(Math.round(t * SR) + i, (y * 0.6 + last * 0.4) * v, pan);
    }
  },
  keys(tr, t, f, dur, v = 0.25, pan = 0) {   // electric-piano-ish: sine + bell partial, tremolo
    for (let i = 0; i < (dur + 0.6) * SR; i++) {
      const s = i / SR, e = Math.min(1, s * 60) * Math.exp(-s * 1.3) * (s < dur ? 1 : Math.exp(-(s - dur) * 6));
      const trem = 1 + 0.12 * Math.sin(TAU * 4.5 * s);
      tr.add(Math.round(t * SR) + i, (Math.sin(TAU * f * s) + 0.3 * Math.sin(TAU * f * 2 * s) * Math.exp(-s * 4) + 0.08 * Math.sin(TAU * f * 7.1 * s) * Math.exp(-s * 12)) * e * trem * v, pan);
    }
  },
  pad(tr, t, f, dur, v = 0.12, cut = 1400, pan = 0) {
    const lp = new Biquad().set("lp", cut, 0.6), ph = [0, 0, 0], det = [1, 1.006, 0.994];
    for (let i = 0; i < (dur + 1) * SR; i++) {
      const s = i / SR, e = Math.min(1, s / 0.6) * (s < dur ? 1 : Math.exp(-(s - dur) * 2.5));
      let x = 0;
      for (let k = 0; k < 3; k++) { ph[k] += f * det[k] / SR; x += 2 * (ph[k] % 1) - 1; }
      tr.add(Math.round(t * SR) + i, lp.run(x / 3) * e * v, pan + (i % 2 ? 0 : 0));
    }
  },
  saw(tr, t, f, dur, v = 0.1, cut = 3500, pan = 0, voices = 5) {   // bright detuned stack
    const lp = new Biquad().set("lp", cut, 0.8), ph = Array.from({ length: voices }, () => rand());
    for (let i = 0; i < (dur + 0.2) * SR; i++) {
      const s = i / SR, e = Math.min(1, s * 100) * (s < dur ? 1 : Math.exp(-(s - dur) * 18));
      let x = 0;
      for (let k = 0; k < voices; k++) { ph[k] += f * (1 + (k - (voices - 1) / 2) * 0.009) / SR; x += 2 * (ph[k] % 1) - 1; }
      tr.add(Math.round(t * SR) + i, lp.run(x / voices) * e * v, pan);
    }
  },
  bell(tr, t, f, v = 0.25, dec = 1.2, pan = 0) {   // FM bell
    for (let i = 0; i < dec * 4 * SR; i++) {
      const s = i / SR, idx = 3 * Math.exp(-s * 3);
      tr.add(Math.round(t * SR) + i, Math.sin(TAU * f * s + idx * Math.sin(TAU * f * 3.5 * s)) * Math.min(1, s * 400) * Math.exp(-s / dec) * v, pan);
    }
  },
  square(tr, t, f, dur, v = 0.12, pan = 0, cut = 3000) {
    const lp = new Biquad().set("lp", cut, 0.7);
    for (let i = 0; i < (dur + 0.05) * SR; i++) { const s = i / SR, e = Math.min(1, s * 300) * (s < dur ? 1 : Math.exp(-(s - dur) * 60)); tr.add(Math.round(t * SR) + i, lp.run(Math.sin(TAU * f * s) >= 0 ? 1 : -1) * e * v, pan); }
  },
};
/* a noise sweep through a band-pass: whooshes, risers */
function sweep(tr, t, dur, f0, f1, v, panFrom = 0, panTo = 0, shape = (u) => Math.sin(Math.PI * u), q = 1.2) {
  const bp = new Biquad();
  for (let i = 0; i < dur * SR; i++) {
    const u = i / (dur * SR);
    if (!(i & 15)) bp.set("bp", f0 * Math.pow(f1 / f0, u), q);
    tr.add(Math.round(t * SR) + i, bp.run(noise()) * shape(u) * v, panFrom + (panTo - panFrom) * u);
  }
}
const voice = (tr, t, dur, fn, pan = 0) => { const p = { ph: 0 }; for (let i = 0; i < dur * SR; i++) tr.add(Math.round(t * SR) + i, fn(i / SR, p), pan); };

/* ── sound effects ── */
const SFX = {
  "funny/boing": () => { const tr = new Track(1); voice(tr, 0, 1, (s, p) => { const f = 160 + 140 * Math.exp(-s * 3) * (1 + 0.45 * Math.sin(TAU * 14 * s)); p.ph += f / SR; return Math.sin(TAU * p.ph) * env(s, 0.004, 0.3) * 0.9; }); return tr; },
  "funny/pop": () => { const tr = new Track(0.25); voice(tr, 0, 0.25, (s, p) => { p.ph += (220 + 900 * Math.exp(-s * 60)) / SR; return Math.sin(TAU * p.ph) * env(s, 0.002, 0.04) + (s < 0.004 ? noise() * 0.5 : 0); }); return tr; },
  "funny/slide-whistle-up": () => { const tr = new Track(1); voice(tr, 0, 0.95, (s, p) => { p.ph += (480 * Math.pow(3.6, s / 0.9) * (1 + 0.01 * Math.sin(TAU * 6 * s))) / SR; return (Math.sin(TAU * p.ph) * 0.8 + noise() * 0.03) * Math.min(1, s * 20) * Math.min(1, (0.95 - s) * 15); }); return tr; },
  "funny/slide-whistle-down": () => { const tr = new Track(1); voice(tr, 0, 0.95, (s, p) => { p.ph += (1700 * Math.pow(1 / 3.6, s / 0.9) * (1 + 0.01 * Math.sin(TAU * 6 * s))) / SR; return (Math.sin(TAU * p.ph) * 0.8 + noise() * 0.03) * Math.min(1, s * 20) * Math.min(1, (0.95 - s) * 15); }); return tr; },
  "funny/rimshot": () => { const tr = new Track(2); I.tom(tr, 0, 190, 0.8, -0.2); I.tom(tr, 0.17, 130, 0.9, 0.2); const hp = new Biquad().set("hp", 5000); for (let i = 0; i < 1.4 * SR; i++) tr.add(Math.round(0.4 * SR) + i, hp.run(noise()) * Math.exp(-(i / SR) * 3) * 0.45, 0.3); I.kick(tr, 0.4, 0.6); return tr; },
  "funny/sad-trombone": () => {
    const tr = new Track(3.4), lp = new Biquad();
    [[58, 0, 0.42], [57, 0.45, 0.42], [56, 0.9, 0.42], [55, 1.35, 1.7]].forEach(([m, t0, d], n) => {
      let ph = 0;
      for (let i = 0; i < d * SR; i++) { const s = i / SR, vib = n === 3 ? 1 + 0.012 * Math.sin(TAU * 5.5 * s) * Math.min(1, s * 2) : 1; ph += mtof(m) * vib / SR; if (!(i & 31)) lp.set("lp", 500 + 1400 * Math.min(1, s * 8) * (n === 3 ? Math.exp(-s * 0.8) : 1), 2);
        tr.add(Math.round(t0 * SR) + i, lp.run(2 * (ph % 1) - 1) * Math.min(1, s * 30) * Math.min(1, (d - s) * 20) * 0.6); }
    });
    return reverb(tr, 0.15);
  },
  "funny/clown-honk": () => { const tr = new Track(0.9); for (const t0 of [0, 0.38]) { const lp = new Biquad().set("lp", 1600, 3); voice(tr, t0, 0.24, (s, p) => { p.ph += (330 - 40 * s) / SR; const sq = (p.ph % 1) < 0.5 ? 1 : -1, sq2 = ((p.ph * 1.26) % 1) < 0.5 ? 1 : -1; return lp.run((sq + sq2) * 0.4) * Math.min(1, s * 60) * Math.min(1, (0.24 - s) * 40); }); } return tr; },
  "funny/wobble": () => { const tr = new Track(1.4), lp = new Biquad(); voice(tr, 0, 1.4, (s, p) => { p.ph += 98 / SR; if (!((s * SR) & 15)) lp.set("lp", 300 + 2200 * (0.5 + 0.5 * Math.sin(TAU * 6 * s - 1.5)), 6); return lp.run(2 * (p.ph % 1) - 1) * 0.6 * Math.min(1, s * 30) * Math.min(1, (1.4 - s) * 8); }); return tr; },
  "funny/squeak": () => { const tr = new Track(0.7); for (const t0 of [0, 0.32]) voice(tr, t0, 0.22, (s, p) => { p.ph += (1250 + 450 * Math.sin(Math.PI * s / 0.22) + 60 * Math.sin(TAU * 32 * s)) / SR; return Math.sin(TAU * p.ph) * Math.sin(Math.PI * s / 0.22) * 0.5; }); return tr; },
  "cinematic/impact-boom": () => { const tr = new Track(4); voice(tr, 0, 3.5, (s, p) => { p.ph += (34 + 50 * Math.exp(-s * 5)) / SR; return Math.tanh(Math.sin(TAU * p.ph) * 1.6) * env(s, 0.003, 0.9) * 0.9; }); const lp = new Biquad().set("lp", 900); for (let i = 0; i < 1.2 * SR; i++) tr.add(i, lp.run(noise()) * Math.exp(-(i / SR) * 5) * 0.9); return reverb(tr, 0.35, 1.3); },
  "cinematic/braam": () => { const tr = new Track(4.5); for (const [m, pan] of [[33, -0.3], [45, 0.3], [40, 0], [21, 0]]) { const lp = new Biquad(); const ph = [0, 0, 0]; voice(tr, 0.02, 3.6, (s) => { let x = 0; [1, 1.008, 0.992].forEach((d, k) => { ph[k] += mtof(m) * d / SR; x += 2 * (ph[k] % 1) - 1; }); if (!((s * SR) & 31)) lp.set("lp", 120 + 1500 * Math.min(1, s * 3) * Math.exp(-s * 0.6), 1.2); return Math.tanh(lp.run(x / 3) * 2.2) * env(s, 0.05, 1.6) * 0.35; }, pan); } return reverb(tr, 0.4, 1.4); },
  "cinematic/riser": () => { const tr = new Track(4.2); sweep(tr, 0, 4, 150, 9000, 1.1, -0.4, 0.4, (u) => Math.pow(u, 2.2), 1.6); voice(tr, 0, 4, (s, p) => { p.ph += (90 * Math.pow(14, s / 4)) / SR; return Math.sin(TAU * p.ph) * Math.pow(s / 4, 2) * 0.35; }); return reverb(tr, 0.2); },
  "cinematic/sub-drop": () => { const tr = new Track(2); voice(tr, 0, 2, (s, p) => { p.ph += (95 * Math.pow(30 / 95, Math.min(1, s / 1.4))) / SR; return Math.sin(TAU * p.ph) * env(s, 0.01, 0.6) * 0.95; }); return tr; },
  "cinematic/reverse-swell": () => { const src = new Track(3); for (const m of [50, 57, 62, 65]) I.pad(src, 0, mtof(m), 0.2, 0.25, 2500); sweep(src, 0, 0.3, 3000, 600, 0.5); reverb(src, 0.95, 1.5); const tr = new Track(2.6); for (let i = 0; i < tr.n; i++) { const j = tr.n - 1 - i, k = Math.pow(i / tr.n, 1.5); tr.L[i] = src.L[j] * k * 2.2; tr.R[i] = src.R[j] * k * 2.2; } return tr; },
  "cinematic/metal-hit": () => { const tr = new Track(3.5); [[1, 1, 1.2], [2.76, 0.6, 0.8], [5.4, 0.4, 0.5], [8.93, 0.25, 0.3], [13.3, 0.15, 0.2]].forEach(([r, a, d]) => voice(tr, 0, 3.4, (s) => Math.sin(TAU * 196 * r * s) * a * env(s, 0.001, d) * 0.4)); const hp = new Biquad().set("hp", 2500); for (let i = 0; i < 0.05 * SR; i++) tr.add(i, hp.run(noise()) * Math.exp(-(i / SR) * 80)); return reverb(tr, 0.3, 1.2); },
  "cinematic/heartbeat": () => { const tr = new Track(1.8); for (const t0 of [0, 0.9]) { I.tom(tr, t0, 52, 1); I.tom(tr, t0 + 0.24, 46, 0.75); } const lp = new Biquad().set("lp", 160); for (let i = 0; i < tr.n; i++) { tr.L[i] = lp.run(tr.L[i]) * 1.6; tr.R[i] = tr.L[i]; } return tr; },
  "transitions/whoosh-fast": () => { const tr = new Track(0.7); sweep(tr, 0, 0.65, 400, 2600, 1.6, -0.8, 0.8, (u) => Math.pow(Math.sin(Math.PI * Math.pow(u, 0.7)), 2)); return reverb(tr, 0.1); },
  "transitions/whoosh-soft": () => { const tr = new Track(1.3); sweep(tr, 0, 1.25, 250, 1200, 1.4, 0.6, -0.6, (u) => Math.pow(Math.sin(Math.PI * u), 2), 0.8); return reverb(tr, 0.2); },
  "transitions/swish": () => { const tr = new Track(0.3); sweep(tr, 0, 0.28, 1500, 7000, 1.5, -0.3, 0.3, (u) => Math.sin(Math.PI * u), 1.5); return tr; },
  "transitions/glitch": () => { const tr = new Track(0.6); let t0 = 0; while (t0 < 0.55) { const d = 0.02 + rand() * 0.05, f = 80 + rand() * 1800, kind = rand(); voice(tr, t0, d, (s) => (kind < 0.4 ? (Math.sin(TAU * f * s) > 0 ? 0.5 : -0.5) : kind < 0.75 ? Math.round(noise() * 3) / 6 : Math.sin(TAU * f * s) * 0.6), rand() * 1.6 - 0.8); t0 += d + rand() * 0.02; } return tr; },
  "transitions/swipe": () => { const tr = new Track(0.35); sweep(tr, 0, 0.32, 800, 5000, 1.3, -0.5, 0.5, (u) => Math.pow(u, 0.5) * (1 - u) * 2.5, 2); return tr; },
  "transitions/camera-shutter": () => { const tr = new Track(0.4); const hp = new Biquad().set("hp", 1800); for (const [t0, v] of [[0, 0.9], [0.09, 0.7]]) for (let i = 0; i < 0.03 * SR; i++) tr.add(Math.round(t0 * SR) + i, hp.run(noise()) * Math.exp(-(i / SR) * 160) * v); sweep(tr, 0.01, 0.08, 3000, 1500, 0.15); return tr; },
  "ui/click": () => { const tr = new Track(0.1); voice(tr, 0, 0.05, (s) => (Math.sin(TAU * 2200 * s) * 0.6 + noise() * 0.4) * Math.exp(-s * 220)); return tr; },
  "ui/notification": () => { const tr = new Track(1.2); I.bell(tr, 0, mtof(88), 0.3, 0.35); I.bell(tr, 0.14, mtof(95), 0.3, 0.45); return reverb(tr, 0.2); },
  "ui/bell-ding": () => { const tr = new Track(3); I.bell(tr, 0, 880, 0.45, 0.9); return reverb(tr, 0.25, 1.1); },
  "ui/success": () => { const tr = new Track(1.4); [72, 76, 79].forEach((m, k) => I.bell(tr, k * 0.09, mtof(m), 0.22, 0.4, (k - 1) * 0.3)); for (const m of [72, 76, 79, 84]) I.bell(tr, 0.32, mtof(m), 0.12, 0.6); return reverb(tr, 0.25); },
  "ui/error": () => { const tr = new Track(0.5); for (const t0 of [0, 0.19]) I.square(tr, t0, 155, 0.14, 0.3, 0, 1200); return tr; },
  "ui/typing": () => { const tr = new Track(2.2); let t0 = 0.02; while (t0 < 2) { const bp = new Biquad().set("bp", 2000 + rand() * 2500, 2); const v = 0.5 + rand() * 0.5; for (let i = 0; i < 0.03 * SR; i++) tr.add(Math.round(t0 * SR) + i, bp.run(noise()) * Math.exp(-(i / SR) * 200) * v, rand() * 0.4 - 0.2); t0 += 0.06 + rand() * 0.12; } return tr; },
  "ui/coin": () => { const tr = new Track(1); [[88, 0], [93, 0.07], [97, 0.14]].forEach(([m, t0]) => voice(tr, t0, 0.5, (s) => (Math.sin(TAU * mtof(m) * s) * 0.6 + Math.abs(((mtof(m) * s) % 1) * 4 - 2) - 1) * 0.25 * env(s, 0.002, 0.12))); return reverb(tr, 0.15); },
  "ui/level-up": () => { const tr = new Track(1.4); [60, 64, 67, 72, 76, 79].forEach((m, k) => I.square(tr, k * 0.07, mtof(m + 12), 0.09, 0.14, (k % 2 ? 0.3 : -0.3), 4000)); I.square(tr, 0.45, mtof(96), 0.5, 0.12, 0, 4000); return reverb(tr, 0.2); },
};

/* ── music beds ── */
function bed(bpm, bars, build) {
  const beat = 60 / bpm, sec = bars * 4 * beat + 1.5;
  const dry = new Track(sec), wet = new Track(sec);
  build({ dry, wet, beat, bar: 4 * beat, bars });
  reverb(wet, 0.3, 1.1);
  return dry.mix(wet);
}
const chordAt = (prog, bar) => prog[bar % prog.length];
const MUSIC = {
  "music/lofi-chill": () => bed(72, 8, ({ dry, wet, beat, bar, bars }) => {
    const prog = [[53, 57, 60, 64], [52, 55, 59, 62], [50, 53, 57, 60], [48, 52, 55, 59]];
    for (let b = 0; b < bars; b++) {
      const t = b * bar, ch = chordAt(prog, b);
      ch.forEach((m, k) => I.keys(wet, t + k * 0.012, mtof(m), bar * 0.95, 0.16, (k - 1.5) * 0.25));
      I.sub(dry, t, mtof(ch[0] - 12), beat * 1.5, 0.5); I.sub(dry, t + beat * 2.5, mtof(ch[0] - 12), beat, 0.4);
      for (let q = 0; q < 4; q++) { if (q === 0 || q === 2.5) I.kick(dry, t + q * beat, 0.8); if (q % 2 === 1) I.snare(dry, t + q * beat + 0.02, 0.45); }
      I.kick(dry, t + 2.5 * beat, 0.6);
      for (let e = 0; e < 8; e++) I.hat(dry, t + e * beat / 2 + (e % 2 ? 0.05 : 0), e % 2 ? 0.12 : 0.18);
    }
    const lp = new Biquad().set("lp", 5200);
    for (let i = 0; i < dry.n; i++) { if (rand() < 0.0009) dry.add(i, noise() * 0.25, rand() - 0.5); dry.L[i] = lp.run(dry.L[i]); }
  }),
  "music/upbeat-pop": () => bed(118, 12, ({ dry, wet, beat, bar, bars }) => {
    const prog = [[55, 59, 62], [50, 54, 57], [52, 55, 59], [48, 52, 55]];
    for (let b = 0; b < bars; b++) {
      const t = b * bar, ch = chordAt(prog, b);
      for (let q = 0; q < 4; q++) { I.kick(dry, t + q * beat, 0.9); if (q % 2) I.clap(dry, t + q * beat, 0.55); }
      for (let e = 0; e < 8; e++) I.hat(dry, t + (e + 0.5) * beat / 2, 0.16, e === 7);
      for (let e = 0; e < 8; e++) if (e !== 3 && e !== 7) ch.forEach((m, k) => I.saw(wet, t + e * beat / 2, mtof(m + 12), beat * 0.35, 0.045, 3200, (k - 1) * 0.4, 3));
      for (let e = 0; e < 8; e++) I.bass(dry, t + e * beat / 2, mtof(ch[0] - 12 + (e === 6 ? 7 : 0)), beat * 0.4, 0.32, 700);
      if (b >= 4) [0, 1.5, 3].forEach((q, k) => I.pluck(wet, t + q * beat, mtof(ch[k % 3] + 24), 0.32, 0.2, 0.6));
    }
  }),
  "music/cinematic-epic": () => bed(84, 8, ({ dry, wet, beat, bar, bars }) => {
    const prog = [[50, 53, 57], [46, 50, 53], [53, 57, 60], [48, 52, 55]];
    for (let b = 0; b < bars; b++) {
      const t = b * bar, ch = chordAt(prog, b);
      ch.forEach((m) => { I.pad(wet, t, mtof(m), bar, 0.07, 1500, -0.3); I.pad(wet, t, mtof(m + 12), bar, 0.05, 2200, 0.3); });
      I.pad(wet, t, mtof(ch[0] - 24), bar, 0.12, 500);
      if (b >= 2) for (const q of [0, 1.5, 2, 3, 3.5]) I.tom(dry, t + q * beat, q % 1 ? 82 : 68, q === 0 ? 1 : 0.65, q % 1 ? 0.3 : -0.2);
      if (b >= 4) { I.saw(wet, t, mtof(ch[0]), beat * 0.8, 0.1, 1800); I.saw(wet, t, mtof(ch[1]), beat * 0.8, 0.08, 1800); I.kick(dry, t, 1); }
    }
  }),
  "music/funny-quirky": () => bed(112, 12, ({ dry, wet, beat, bar, bars }) => {
    const prog = [[53, 57, 60], [58, 62, 65], [60, 64, 67], [53, 57, 60]], tune = [72, 74, 76, 77, 79, 77, 76, 74];
    for (let b = 0; b < bars; b++) {
      const t = b * bar, ch = chordAt(prog, b);
      for (let q = 0; q < 4; q++) { I.bass(dry, t + q * beat, mtof((q % 2 ? ch[2] : ch[0]) - 24), beat * 0.3, 0.35, 600); I.block(dry, t + q * beat + beat / 2, 0.35, q % 2 ? 0.4 : -0.4); }
      ch.forEach((m) => { I.pluck(wet, t + beat, mtof(m + 12), 0.2, -0.3, 0.7); I.pluck(wet, t + 3 * beat, mtof(m + 12), 0.2, 0.3, 0.7); });
      if (b >= 4) tune.forEach((m, k) => I.square(wet, t + k * beat / 2, mtof(m + (b % 2 ? -2 : 0)), beat * 0.3, 0.05, 0.1, 2000));
      I.kick(dry, t, 0.6); I.kick(dry, t + 2 * beat, 0.5);
    }
  }),
  "music/ambient-calm": () => bed(60, 6, ({ wet, bar, bars }) => {
    const prog = [[48, 55, 59, 62, 64], [45, 52, 55, 59, 60], [41, 48, 52, 55, 57], [43, 50, 53, 57, 62]];
    for (let b = 0; b < bars; b++) {
      const t = b * bar, ch = chordAt(prog, b);
      ch.forEach((m, k) => I.pad(wet, t, mtof(m), bar * 1.05, 0.06, 1100, (k - 2) * 0.3));
      for (let k = 0; k < 3; k++) I.bell(wet, t + bar * (0.15 + k * 0.3), mtof(ch[2 + k] + 24), 0.06, 1.4, (k - 1) * 0.5);
    }
  }),
  "music/hiphop-beat": () => bed(88, 8, ({ dry, wet, beat, bar, bars }) => {
    const prog = [[57, 60, 64, 67], [50, 53, 57, 60], [52, 55, 59, 62], [57, 60, 64, 67]];
    for (let b = 0; b < bars; b++) {
      const t = b * bar, ch = chordAt(prog, b);
      for (const q of [0, 1.75, 2.5]) I.kick(dry, t + q * beat, 1);
      for (const q of [1, 3]) I.snare(dry, t + q * beat, 0.8);
      for (let e = 0; e < 16; e++) I.hat(dry, t + e * beat / 4, e % 4 === 2 ? 0.14 : 0.08);
      I.sub(dry, t, mtof(ch[0] - 24), beat * 1.6, 0.7); I.sub(dry, t + 2.5 * beat, mtof(ch[0] - 24), beat, 0.6);
      [0, 0.75, 2, 2.75].forEach((q, k) => I.keys(wet, t + q * beat, mtof(ch[k % 4] + 12), beat * 0.6, 0.12, (k - 1.5) * 0.3));
    }
  }),
  "music/suspense": () => bed(80, 8, ({ dry, wet, beat, bar, bars }) => {
    for (let b = 0; b < bars; b++) {
      const t = b * bar;
      for (let e = 0; e < 8; e++) I.bass(dry, t + e * beat / 2, mtof(e === 6 ? 37 : 36), beat * 0.3, 0.3, 500);
      for (let q = 0; q < 4; q++) I.block(dry, t + q * beat, 0.12, 0.5);
      I.pad(wet, t, mtof(48), bar, 0.06, 700); I.pad(wet, t, mtof(b % 2 ? 49 : 55), bar, 0.04, 900);
      if (b % 2) I.bell(wet, t + 3 * beat, mtof(85), 0.05, 1.5, 0.6);
      if (b >= 4) I.tom(dry, t, 55, 0.9);
    }
  }),
  "music/corporate-bright": () => bed(110, 12, ({ dry, wet, beat, bar, bars }) => {
    const prog = [[60, 64, 67], [55, 59, 62], [57, 60, 64], [53, 57, 60]];
    for (let b = 0; b < bars; b++) {
      const t = b * bar, ch = chordAt(prog, b);
      for (let e = 0; e < 8; e++) I.pluck(wet, t + e * beat / 2, mtof(ch[e % 3] + 12 + (e > 3 ? 12 : 0)), 0.22, e % 2 ? 0.35 : -0.35, 0.55);
      ch.forEach((m) => I.pad(wet, t, mtof(m), bar, 0.035, 1800));
      I.bass(dry, t, mtof(ch[0] - 24), beat * 1.8, 0.3, 500); I.bass(dry, t + 2 * beat, mtof(ch[0] - 24), beat * 1.8, 0.3, 500);
      if (b >= 2) { I.kick(dry, t, 0.7); I.kick(dry, t + 2 * beat, 0.7); I.clap(dry, t + beat, 0.35); I.clap(dry, t + 3 * beat, 0.35); for (let e = 0; e < 8; e++) I.shaker(dry, t + e * beat / 2, 0.15); }
    }
  }),
  "music/edm-drop": () => bed(126, 16, ({ dry, wet, beat, bar, bars }) => {
    const prog = [[57, 60, 64], [53, 57, 60], [60, 64, 67], [55, 59, 62]];
    for (let b = 0; b < bars; b++) {
      const t = b * bar, ch = chordAt(prog, b), drop = b >= 8;
      if (!drop) {   // the build: pads, rising snare roll
        ch.forEach((m) => I.pad(wet, t, mtof(m), bar, 0.05, 900 + b * 300));
        const n = b < 4 ? 4 : b < 6 ? 8 : 16;
        for (let e = 0; e < n; e++) I.snare(dry, t + e * bar / n, 0.25 + 0.06 * b, 0);
        if (b === 7) sweep(wet, t, bar, 300, 9000, 0.5, -0.5, 0.5, (u) => u * u);
      } else {
        for (let q = 0; q < 4; q++) { I.kick(dry, t + q * beat, 1); I.hat(dry, t + q * beat + beat / 2, 0.22, true); if (q % 2) I.clap(dry, t + q * beat, 0.5); }
        for (let e = 0; e < 8; e++) if (e !== 2 && e !== 6) ch.forEach((m, k) => I.saw(wet, t + e * beat / 2, mtof(m + 12), beat * 0.42, 0.05, 4200, (k - 1) * 0.5, 5));
        for (let e = 0; e < 8; e++) I.bass(dry, t + e * beat / 2 + beat / 4, mtof(ch[0] - 12), beat * 0.22, 0.32, 1200);
      }
    }
    // side-chain pump on the melodic layer during the drop
    const start = Math.round(8 * bar * SR), period = beat * SR;
    for (let i = start; i < wet.n; i++) { const ph = ((i - start) % period) / period, g = 0.25 + 0.75 * Math.min(1, ph * 3.2); wet.L[i] *= g; wet.R[i] *= g; }
  }),
  "music/happy-acoustic": () => bed(116, 12, ({ dry, wet, beat, bar, bars }) => {
    const prog = [[60, 64, 67, 72], [57, 60, 64, 69], [53, 57, 60, 65], [55, 59, 62, 67]];
    const strum = [0, 1, 1.5, 2.5, 3, 3.5];
    for (let b = 0; b < bars; b++) {
      const t = b * bar, ch = chordAt(prog, b);
      strum.forEach((q, n) => ch.forEach((m, k) => I.pluck(wet, t + q * beat + k * 0.012 * (n % 2 ? -1 : 1) + (n % 2 ? 0.036 : 0), mtof(m), n % 2 ? 0.16 : 0.22, (k - 1.5) * 0.25, 0.65)));
      I.bass(dry, t, mtof(ch[0] - 24), beat * 0.9, 0.3, 450); I.bass(dry, t + 2 * beat, mtof(ch[0] - 17), beat * 0.9, 0.28, 450);
      if (b >= 2) { I.kick(dry, t, 0.6); I.kick(dry, t + 2 * beat, 0.55); I.clap(dry, t + beat, 0.4); I.clap(dry, t + 3 * beat, 0.4); for (let e = 0; e < 8; e++) I.shaker(dry, t + e * beat / 2, 0.12); }
    }
  }),
};

/* ── master: loudness, soft limit, fades; write WAV; encode MP3 ── */
function master(tr, music) {
  let sum = 0;
  for (let i = 0; i < tr.n; i++) sum += tr.L[i] * tr.L[i] + tr.R[i] * tr.R[i];
  const rms = Math.sqrt(sum / (2 * tr.n)) || 1e-9, target = music ? 0.16 : 0.2;
  let g = target / rms, peak = 0;
  for (let i = 0; i < tr.n; i++) { tr.L[i] = Math.tanh(tr.L[i] * g * 1.1) / 1.1; tr.R[i] = Math.tanh(tr.R[i] * g * 1.1) / 1.1; peak = Math.max(peak, Math.abs(tr.L[i]), Math.abs(tr.R[i])); }
  let s2 = 0;
  for (let i = 0; i < tr.n; i++) s2 += tr.L[i] * tr.L[i] + tr.R[i] * tr.R[i];
  const rms2 = Math.sqrt(s2 / (2 * tr.n)) || 1e-9;
  g = Math.min(peak > 0 ? 0.89 / peak : 1, target / rms2);   // -1 dBFS peak, and no louder than the others
  const fin = Math.round(0.004 * SR), fout = Math.round((music ? 1.5 : 0.02) * SR);
  for (let i = 0; i < tr.n; i++) { const e = Math.min(1, i / fin, (tr.n - 1 - i) / fout); tr.L[i] *= g * e; tr.R[i] *= g * e; }
  return tr;
}
function wav(tr) {
  const b = Buffer.alloc(44 + tr.n * 4);
  b.write("RIFF", 0); b.writeUInt32LE(36 + tr.n * 4, 4); b.write("WAVEfmt ", 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(2, 22);
  b.writeUInt32LE(SR, 24); b.writeUInt32LE(SR * 4, 28); b.writeUInt16LE(4, 32); b.writeUInt16LE(16, 34); b.write("data", 36); b.writeUInt32LE(tr.n * 4, 40);
  for (let i = 0; i < tr.n; i++) { b.writeInt16LE(Math.round(clamp(tr.L[i], -1, 1) * 32767), 44 + i * 4); b.writeInt16LE(Math.round(clamp(tr.R[i], -1, 1) * 32767), 46 + i * 4); }
  return b;
}
const want = process.argv.slice(2);
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "wacko-audio-"));
const all = { ...SFX, ...MUSIC };
let n = 0;
for (const [name, make] of Object.entries(all)) {
  if (want.length && !want.some((w) => name.includes(w))) continue;
  seed = [...name].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7) || 1;
  const music = name.startsWith("music/");
  const tr = master(make(), music);
  const w = path.join(tmp, name.replace("/", "_") + ".wav"), out = path.join(OUT, name + ".mp3");
  fs.writeFileSync(w, wav(tr));
  fs.mkdirSync(path.dirname(out), { recursive: true });
  execFileSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-i", w, "-af", "alimiter=limit=0.891:level=false", "-codec:a", "libmp3lame", ...(music ? ["-b:a", "128k"] : ["-q:a", "4"]),
    "-metadata", `title=${path.basename(name).replace(/-/g, " ")}`, "-metadata", "artist=Wacko Editor", "-metadata", "comment=Synthesized by tools/make-audio.js (free to use)", out]);
  n++;
  process.stdout.write(`${name} (${(tr.n / SR).toFixed(1)} s)\n`);
}
fs.rmSync(tmp, { recursive: true, force: true });
console.log(`wrote ${n} files to ${path.relative(process.cwd(), OUT)}`);
