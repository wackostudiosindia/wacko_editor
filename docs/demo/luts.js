/* Wacko Editor LUTs — 3D colour lookup tables for the grade.
   Zero dependencies. A plain script in the editor (global `WackoLuts`) and
   a module for color.js, the MCP server and the tests.

   A grade takes one LUT, applied after its primary correction and curves and
   before its layers:
     props.grade.lut = { id: "teal-orange", amount: 0.8 }        a built-in look
     props.grade.lut = { src: "/library/luts/Mine.cube" }         a .cube file
   amount 0…1 mixes the LUT in (default 1).

   The built-in looks are written here as colour operations on display values
   (0…1, sRGB-encoded, the space .cube creative LUTs use), and baked into a
   33×33×33 table the first time they are used — the same table on the GPU,
   in the CPU fallback and in an exported .cube. They are this project's own
   (no film-stock or brand emulations). .cube files (Resolve / Adobe format,
   LUT_3D_SIZE 2…65 or LUT_1D_SIZE, DOMAIN_MIN / DOMAIN_MAX) load the same
   way, so a LUT from any grading tool works, and any look here can be saved
   as a .cube for another tool. */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.WackoLuts = api;
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  const SIZE = 33;            // built-in tables: 33³, the common grading size
  const MAX_CUBE = 65;        // the largest .cube 3D size we take
  const MAX_CUBE_1D = 65536;
  const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
  const luma = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  const each = (c, f) => [f(c[0], 0), f(c[1], 1), f(c[2], 2)];
  const smooth = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };

  function rgbToHsv(r, g, b) {
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
    let h = 0;
    if (d > 1e-9) {
      h = mx === r ? (g - b) / d : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
      h /= 6; if (h < 0) h += 1;
    }
    return [h, mx > 1e-9 ? d / mx : 0, mx];
  }
  function hsvToRgb(h, s, v) {
    const k = (n) => { const q = (n + h * 6) % 6; return v - v * s * Math.max(0, Math.min(q, 4 - q, 1)); };
    return [k(5), k(3), k(1)];
  }

  /* ── Colour operations: each returns a function [r, g, b] → [r, g, b] ── */
  const op = {
    /** Saturation around Rec.709 luma (1 = as is). */
    sat: (s) => (c) => { const y = luma(c); return each(c, (v) => y + (v - y) * s); },
    /** S-curve contrast that keeps black and white where they are (k 0…0.9). */
    scurve: (k) => (c) => each(c, (v) => v - k * Math.sin(2 * Math.PI * v) / (2 * Math.PI)),
    /** Per-channel S-curves, for cross-processing. */
    scurveRGB: (k) => (c) => each(c, (v, i) => v - k[i] * Math.sin(2 * Math.PI * v) / (2 * Math.PI)),
    /** Linear contrast around a pivot. */
    contrast: (k, pivot = 0.5) => (c) => each(c, (v) => pivot + (v - pivot) * k),
    /** Lifted blacks and lowered whites, a matte finish (per channel when arrays). */
    fade: (black, white = 1) => (c) => each(c, (v, i) => {
      const b = Array.isArray(black) ? black[i] : black, w = Array.isArray(white) ? white[i] : white;
      return b + v * (w - b);
    }),
    /** Channel gains: white balance and colour casts. */
    gains: (g) => (c) => each(c, (v, i) => v * g[i]),
    /** Warm (+) or cool (−) white balance, and green (+) / magenta (−) tint. */
    temp: (t, tint = 0) => (c) => [c[0] * (1 + 0.1 * t), c[1] * (1 + 0.06 * tint), c[2] * (1 - 0.1 * t)],
    /** Brightness power curve: > 1 brightens the mids. */
    gamma: (g) => (c) => each(c, (v) => Math.pow(clamp01(v), 1 / (Array.isArray(g) ? g[0] : g))),
    gammaRGB: (g) => (c) => each(c, (v, i) => Math.pow(clamp01(v), 1 / g[i])),
    /** Exposure in stops, applied in linear light. */
    exposure: (stops) => (c) => {
      const k = Math.pow(2, stops);
      return each(c, (v) => {
        const l = v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
        const o = clamp01(l * k);
        return o <= 0.0031308 ? o * 12.92 : 1.055 * Math.pow(o, 1 / 2.4) - 0.055;
      });
    },
    /** Tint shadows and highlights (offsets added, weighted by luma). */
    split: (shadows, highlights, amount = 1) => (c) => {
      const y = clamp01(luma(c)), ws = (1 - y) * (1 - y), wh = y * y;
      return each(c, (v, i) => v + (shadows[i] * ws + highlights[i] * wh) * amount);
    },
    /** Tint the midtones. */
    mids: (m) => (c) => { const y = clamp01(luma(c)), w = 4 * y * (1 - y); return each(c, (v, i) => v + m[i] * w); },
    /** Change one hue band: move it (shift°), saturate it (sat ×), brighten it (val). */
    hue: (center, width, { shift = 0, sat = 1, val = 0 } = {}) => (c) => {
      const [h, s, v] = rgbToHsv(clamp01(c[0]), clamp01(c[1]), clamp01(c[2]));
      const d = Math.abs((((h * 360 - center) % 360) + 540) % 360 - 180);
      if (d >= width) return c;
      const w = 0.5 + 0.5 * Math.cos(Math.PI * d / width);
      const h2 = (((h + (shift / 360) * w) % 1) + 1) % 1;
      const s2 = clamp01(s * (1 + (sat - 1) * w));
      return hsvToRgb(h2, s2, clamp01(v + val * w * s));
    },
    /** Pull one hue band toward a target hue (strength 0…1 at the band's centre)
     *  and scale its saturation — the move behind teal & orange and autumn looks. */
    toward: (center, width, target, strength = 0.5, satMul = 1) => (c) => {
      const [h, s, v] = rgbToHsv(clamp01(c[0]), clamp01(c[1]), clamp01(c[2]));
      if (s < 1e-4) return c;
      const hd = h * 360, d = ((hd - center) % 360 + 540) % 360 - 180;
      if (Math.abs(d) >= width) return c;
      const w = 0.5 + 0.5 * Math.cos(Math.PI * d / width);
      const toT = ((target - hd) % 360 + 540) % 360 - 180;
      const h2 = (((hd + toT * strength * w) / 360) % 1 + 1) % 1;
      return hsvToRgb(h2, clamp01(s * (1 + (satMul - 1) * w)), v);
    },
    /** Desaturate everything except one hue band (a colour-keep look). */
    satExcept: (center, width, s) => (c) => {
      const [h, sv] = rgbToHsv(clamp01(c[0]), clamp01(c[1]), clamp01(c[2]));
      const d = Math.abs((((h * 360 - center) % 360) + 540) % 360 - 180);
      const keep = d >= width ? 0 : 0.5 + 0.5 * Math.cos(Math.PI * d / width);
      const k = s + (1 - s) * keep * Math.min(1, sv * 3);
      const y = luma(c);
      return each(c, (x) => y + (x - y) * k);
    },
    /** Black and white through a weighted channel mix (a coloured filter). */
    mono: (wr = 0.2126, wg = 0.7152, wb = 0.0722) => (c) => { const y = c[0] * wr + c[1] * wg + c[2] * wb; return [y, y, y]; },
    /** Mix a channel matrix in (rows give r, g, b from the input r, g, b). */
    matrix: (m) => (c) => [
      m[0][0] * c[0] + m[0][1] * c[1] + m[0][2] * c[2],
      m[1][0] * c[0] + m[1][1] * c[1] + m[1][2] * c[2],
      m[2][0] * c[0] + m[2][1] * c[1] + m[2][2] * c[2],
    ],
    /** Bleach bypass: the picture overlaid with its own luma, then desaturated. */
    bleach: (amount = 1) => (c) => {
      const y = clamp01(luma(c));
      const o = each(c, (v) => (y < 0.5 ? 2 * v * y : 1 - 2 * (1 - v) * (1 - y)));
      return each(c, (v, i) => v + (o[i] - v) * amount);
    },
    /** Soft highlight roll-off (keeps detail in bright skies). */
    rolloff: (knee = 0.8) => (c) => each(c, (v) => (v <= knee ? v : knee + (1 - knee) * Math.tanh((v - knee) / (1 - knee)))),
    /** Mix any operation in partly. */
    blend: (f, t) => (c) => { const o = f(c); return each(c, (v, i) => v + (o[i] - v) * t); },
  };
  const pipe = (...fs) => (c) => fs.reduce((x, f) => each(f(x), clamp01), each(c, clamp01));

  /* ── The built-in looks ──
     Groups: Cinematic · Warm · Cool · Dramatic · Vintage · Black & white · Creative. */
  const LOOKS = [
    // Cinematic
    { id: "teal-orange", name: "Teal & Orange", group: "Cinematic",
      fn: pipe(op.toward(190, 75, 188, 0.7, 1.2), op.toward(25, 55, 28, 0.55, 1.12), op.toward(110, 45, 175, 0.6, 0.8),
        op.split([-0.09, 0.02, 0.08], [0.08, 0.02, -0.07]), op.scurve(0.35)) },
    { id: "blockbuster", name: "Blockbuster", group: "Cinematic",
      fn: pipe(op.toward(180, 90, 192, 0.65, 1.1), op.toward(40, 45, 30, 0.45, 1.08), op.split([-0.12, 0.03, 0.12], [0.1, 0.03, -0.08]),
        op.sat(0.85), op.scurve(0.6), op.rolloff(0.82)) },
    { id: "epic", name: "Epic", group: "Cinematic",
      fn: pipe(op.sat(0.62), op.split([-0.05, 0.0, 0.06], [0.05, 0.03, -0.02]), op.scurve(0.65), op.fade(0.015, 0.96)) },
    { id: "indie", name: "Indie Film", group: "Cinematic",
      fn: pipe(op.toward(100, 50, 80, 0.4, 0.8), op.split([-0.03, 0.05, 0.02], [0.06, 0.03, -0.04]), op.fade(0.11, 0.94), op.sat(0.78), op.scurve(0.25)) },
    { id: "soft-matte", name: "Soft Matte", group: "Cinematic",
      fn: pipe(op.scurve(0.3), op.fade(0.13, 0.92), op.sat(0.85), op.split([0, 0.01, 0.035], [0.025, 0.012, 0])) },
    { id: "night-teal", name: "Night Teal", group: "Cinematic",
      fn: pipe(op.gains([0.82, 0.98, 1.1]), op.split([-0.05, 0.02, 0.07], [-0.02, 0.03, 0.05]), op.toward(300, 60, 200, 0.6, 0.7),
        op.gamma(0.85), op.scurve(0.35), op.sat(0.8)) },
    { id: "desert-heat", name: "Desert Heat", group: "Cinematic",
      fn: pipe(op.temp(0.8, -0.1), op.toward(220, 60, 200, 0.3, 0.55), op.sat(0.85), op.scurve(0.35), op.fade(0.04, 0.98)) },
    // Warm
    { id: "golden-hour", name: "Golden Hour", group: "Warm",
      fn: pipe(op.temp(0.7), op.split([0.02, 0.0, -0.03], [0.08, 0.05, -0.04]), op.toward(50, 40, 40, 0.3, 1.15), op.sat(1.1), op.rolloff(0.85)) },
    { id: "sunset-glow", name: "Sunset Glow", group: "Warm",
      fn: pipe(op.split([0.05, -0.03, 0.07], [0.1, 0.03, -0.05]), op.toward(30, 50, 22, 0.4, 1.25), op.sat(1.1), op.scurve(0.25)) },
    { id: "honey", name: "Honey", group: "Warm",
      fn: pipe(op.temp(0.6, 0.08), op.mids([0.05, 0.03, -0.05]), op.fade(0.05, 0.97), op.scurve(0.2), op.sat(1.04)) },
    { id: "autumn", name: "Autumn", group: "Warm",
      fn: pipe(op.toward(110, 70, 34, 0.75, 1.1), op.toward(55, 30, 38, 0.4, 1.15), op.temp(0.35), op.sat(1.12), op.scurve(0.25)) },
    { id: "summer-pop", name: "Summer Pop", group: "Warm",
      fn: pipe(op.temp(0.25), op.sat(1.35), op.hue(200, 50, { sat: 1.15 }), op.gamma(1.06), op.scurve(0.3)) },
    // Cool
    { id: "moody-blue", name: "Moody Blue", group: "Cool",
      fn: pipe(op.temp(-0.45), op.split([-0.03, 0.0, 0.07], [0.0, 0.01, 0.03]), op.sat(0.7), op.gamma(0.88), op.scurve(0.35)) },
    { id: "winter", name: "Winter", group: "Cool",
      fn: pipe(op.temp(-0.5, -0.05), op.sat(0.65), op.fade(0.05, 1), op.gamma(1.1), op.toward(30, 40, 20, 0.2, 0.75)) },
    { id: "clean-crisp", name: "Clean & Crisp", group: "Cool",
      fn: pipe(op.temp(-0.15), op.scurve(0.35), op.sat(1.1), op.rolloff(0.9)) },
    { id: "arctic", name: "Arctic", group: "Cool",
      fn: pipe(op.temp(-0.6, -0.1), op.sat(0.55), op.exposure(0.2), op.fade(0.05, 1), op.split([0, 0.015, 0.04], [0, 0.02, 0.03])) },
    // Dramatic
    { id: "bleach-bypass", name: "Bleach Bypass", group: "Dramatic",
      fn: pipe(op.bleach(0.85), op.sat(0.5), op.scurve(0.25), op.rolloff(0.9)) },
    { id: "dark-gritty", name: "Dark & Gritty", group: "Dramatic",
      fn: pipe(op.sat(0.55), op.split([-0.01, 0.025, 0.03], [0.03, 0.02, 0.0]), op.gamma(0.8), op.scurve(0.65)) },
    { id: "thriller", name: "Thriller", group: "Dramatic",
      fn: pipe(op.gains([0.88, 1.04, 0.86]), op.split([-0.03, 0.05, 0.02], [0.02, 0.05, -0.04]), op.sat(0.6), op.scurve(0.5)) },
    { id: "war-torn", name: "War Torn", group: "Dramatic",
      fn: pipe(op.sat(0.32), op.temp(0.25), op.mids([0.03, 0.015, -0.03]), op.scurve(0.6), op.fade(0.03, 0.95)) },
    { id: "horror", name: "Horror", group: "Dramatic",
      fn: pipe(op.hue(0, 30, { sat: 1.6 }), op.satExcept(0, 30, 0.35), op.split([-0.04, 0.05, 0.04], [-0.02, 0.04, 0.0]), op.gamma(0.78), op.scurve(0.5)) },
    // Vintage
    { id: "seventies", name: "70s Film", group: "Vintage",
      fn: pipe(op.temp(0.45, 0.05), op.split([0.03, 0.015, -0.04], [0.06, 0.05, -0.03]), op.fade([0.12, 0.09, 0.06], [0.96, 0.93, 0.84]), op.sat(0.8)) },
    { id: "faded-memories", name: "Faded Memories", group: "Vintage",
      fn: pipe(op.fade(0.16, 0.92), op.split([-0.03, 0.03, 0.06], [0.06, 0.04, 0.0]), op.sat(0.7), op.scurve(0.12)) },
    { id: "cross-process", name: "Cross Process", group: "Vintage",
      fn: pipe(op.scurveRGB([0.5, 0.35, -0.35]), op.split([-0.04, 0.0, 0.08], [0.04, 0.05, -0.08]), op.sat(1.12)) },
    { id: "instant-photo", name: "Instant Photo", group: "Vintage",
      fn: pipe(op.split([-0.01, 0.05, 0.08], [0.08, 0.04, -0.03]), op.fade([0.1, 0.11, 0.14], [0.97, 0.94, 0.86]), op.scurve(0.25), op.sat(0.8)) },
    { id: "sepia", name: "Sepia", group: "Vintage",
      fn: pipe(op.mono(), op.scurve(0.15), op.gains([1.07, 0.93, 0.72]), op.fade(0.04, 0.98)) },
    // Black & white
    { id: "bw-classic", name: "Classic B&W", group: "Black & white",
      fn: pipe(op.mono(), op.scurve(0.3)) },
    { id: "bw-contrast", name: "High-Contrast B&W", group: "Black & white",
      fn: pipe(op.mono(0.45, 0.5, 0.05), op.scurve(0.75), op.gamma(0.95)) },
    { id: "bw-silver", name: "Silver", group: "Black & white",
      fn: pipe(op.mono(0.3, 0.6, 0.1), op.fade(0.06, 0.97), op.scurve(0.25), op.gains([0.97, 0.99, 1.03])) },
    // Creative
    { id: "bright-airy", name: "Bright & Airy", group: "Creative",
      fn: pipe(op.exposure(0.55), op.fade(0.08, 1), op.temp(-0.12), op.sat(0.85), op.toward(110, 50, 130, 0.2, 0.75), op.rolloff(0.86)) },
    { id: "moody-brown", name: "Moody Brown", group: "Creative",
      fn: pipe(op.toward(100, 90, 34, 0.8, 0.55), op.toward(210, 60, 200, 0.3, 0.45), op.mids([0.04, 0.005, -0.04]), op.temp(0.25),
        op.fade(0.08, 0.93), op.scurve(0.35), op.sat(0.7)) },
    { id: "pastel-dream", name: "Pastel Dream", group: "Creative",
      fn: pipe(op.fade(0.2, 1), op.sat(0.6), op.split([0.05, 0.0, 0.07], [0.05, 0.015, 0.04]), op.gamma(1.15)) },
    { id: "neon-pop", name: "Neon Pop", group: "Creative",
      fn: pipe(op.split([0.02, -0.03, 0.08], [0.06, -0.01, 0.05]), op.hue(300, 60, { sat: 1.4 }), op.hue(190, 60, { sat: 1.4 }), op.sat(1.35), op.scurve(0.35)) },
    { id: "infrared", name: "Infrared", group: "Creative",
      fn: pipe(op.hue(110, 75, { shift: 190, sat: 0.75, val: 0.25 }), op.hue(220, 60, { sat: 1.2, val: -0.15 }), op.scurve(0.3), op.sat(0.9)) },
  ];
  const BY_ID = new Map(LOOKS.map((l) => [l.id, l]));
  const GROUPS = [...new Set(LOOKS.map((l) => l.group))];

  /* ── Tables ──
     A table is { size, data: Float32Array(size³ × 4) RGBA, domainMin, domainMax, title },
     red fastest, then green, then blue (the .cube order, and a 3D texture's x, y, z). */
  function bake(fn, size = SIZE, title = "") {
    const data = new Float32Array(size * size * size * 4);
    const n = size - 1;
    let i = 0;
    for (let b = 0; b < size; b++)
      for (let g = 0; g < size; g++)
        for (let r = 0; r < size; r++, i += 4) {
          const o = fn([r / n, g / n, b / n]);
          data[i] = clamp01(o[0]); data[i + 1] = clamp01(o[1]); data[i + 2] = clamp01(o[2]); data[i + 3] = 1;
        }
    return { size, data, domainMin: [0, 0, 0], domainMax: [1, 1, 1], title };
  }
  const baked = new Map();
  /** The baked table of a built-in look (null when there is no such id). */
  function builtinTable(id) {
    const look = BY_ID.get(id);
    if (!look) return null;
    let t = baked.get(id);
    if (!t) { t = bake(look.fn, SIZE, look.name); baked.set(id, t); }
    return t;
  }

  /** Parse a .cube file (3D, or 1D — a 1D table is expanded to a 3D one).
   *  Throws with a reason a person can act on. */
  function parseCube(text) {
    if (typeof text !== "string") throw new Error("a .cube file is text");
    let title = "", size3 = 0, size1 = 0;
    let dmin = [0, 0, 0], dmax = [1, 1, 1];
    const rows = [];
    for (const raw of text.split(/\r?\n/)) {
      const line = raw.replace(/#.*$/, "").trim();
      if (!line) continue;
      const m = /^([A-Z_0-9]+)\s+(.*)$/.exec(line);
      if (m && /^[A-Z]/.test(m[1])) {
        const [, key, rest] = m;
        if (key === "TITLE") title = rest.replace(/^"|"$/g, "").slice(0, 80);
        else if (key === "LUT_3D_SIZE") size3 = parseInt(rest, 10);
        else if (key === "LUT_1D_SIZE") size1 = parseInt(rest, 10);
        else if (key === "DOMAIN_MIN") dmin = rest.split(/\s+/).map(Number);
        else if (key === "DOMAIN_MAX") dmax = rest.split(/\s+/).map(Number);
        // LUT_3D_INPUT_RANGE / LUT_1D_INPUT_RANGE (older Adobe form): one min max pair
        else if (/INPUT_RANGE$/.test(key)) { const [a, b] = rest.split(/\s+/).map(Number); dmin = [a, a, a]; dmax = [b, b, b]; }
        continue;
      }
      const v = line.split(/\s+/).map(Number);
      if (v.length < 3 || v.slice(0, 3).some((n) => !Number.isFinite(n))) throw new Error(`not a .cube line: "${line.slice(0, 40)}"`);
      rows.push(v[0], v[1], v[2]);
    }
    if (dmin.length !== 3 || dmax.length !== 3 || [...dmin, ...dmax].some((n) => !Number.isFinite(n)) || dmax.some((v, i) => v <= dmin[i]))
      throw new Error("DOMAIN_MIN / DOMAIN_MAX must be three numbers each, max above min");
    if (size3) {
      if (!(size3 >= 2 && size3 <= MAX_CUBE)) throw new Error(`LUT_3D_SIZE ${size3} is out of range (2…${MAX_CUBE})`);
      const want = size3 * size3 * size3;
      if (rows.length / 3 !== want) throw new Error(`a ${size3}³ LUT has ${want} rows, this file has ${rows.length / 3}`);
      const data = new Float32Array(want * 4);
      for (let i = 0, j = 0; i < want; i++, j += 3) {
        data[i * 4] = rows[j]; data[i * 4 + 1] = rows[j + 1]; data[i * 4 + 2] = rows[j + 2]; data[i * 4 + 3] = 1;
      }
      return { size: size3, data, domainMin: dmin, domainMax: dmax, title };
    }
    if (size1) {
      if (!(size1 >= 2 && size1 <= MAX_CUBE_1D)) throw new Error(`LUT_1D_SIZE ${size1} is out of range (2…${MAX_CUBE_1D})`);
      if (rows.length / 3 !== size1) throw new Error(`a 1D LUT of ${size1} has ${size1} rows, this file has ${rows.length / 3}`);
      const at = (x, ch) => { // x in the domain → output, linear between rows
        const f = clamp01((x - dmin[ch]) / (dmax[ch] - dmin[ch])) * (size1 - 1), i = Math.floor(f), j = Math.min(i + 1, size1 - 1);
        return rows[i * 3 + ch] + (rows[j * 3 + ch] - rows[i * 3 + ch]) * (f - i);
      };
      const t = bake((c) => [at(dmin[0] + c[0] * (dmax[0] - dmin[0]), 0), at(dmin[1] + c[1] * (dmax[1] - dmin[1]), 1), at(dmin[2] + c[2] * (dmax[2] - dmin[2]), 2)], SIZE, title);
      t.domainMin = dmin; t.domainMax = dmax;
      return t;
    }
    throw new Error("no LUT_3D_SIZE or LUT_1D_SIZE line: is this a .cube file?");
  }

  /** A table as .cube text (what "Save as .cube" writes). */
  function toCube(t, title = t.title || "Wacko Editor look") {
    const lines = [`# Made with Wacko Editor (wackostudios.in)`, `TITLE "${String(title).replace(/"/g, "'")}"`, `LUT_3D_SIZE ${t.size}`];
    if (t.domainMin.some((v) => v !== 0) || t.domainMax.some((v) => v !== 1)) {
      lines.push(`DOMAIN_MIN ${t.domainMin.join(" ")}`, `DOMAIN_MAX ${t.domainMax.join(" ")}`);
    }
    const n = t.size * t.size * t.size;
    for (let i = 0; i < n; i++) lines.push(`${t.data[i * 4].toFixed(6)} ${t.data[i * 4 + 1].toFixed(6)} ${t.data[i * 4 + 2].toFixed(6)}`);
    return lines.join("\n") + "\n";
  }

  /** Trilinear read of a table at an input colour (in its domain). */
  function sample(t, r, g, b, out = [0, 0, 0]) {
    const n = t.size - 1, d = t.data, s = t.size;
    const fx = clamp01((r - t.domainMin[0]) / (t.domainMax[0] - t.domainMin[0])) * n;
    const fy = clamp01((g - t.domainMin[1]) / (t.domainMax[1] - t.domainMin[1])) * n;
    const fz = clamp01((b - t.domainMin[2]) / (t.domainMax[2] - t.domainMin[2])) * n;
    const x0 = Math.min(Math.floor(fx), n - 1), y0 = Math.min(Math.floor(fy), n - 1), z0 = Math.min(Math.floor(fz), n - 1);
    const u = fx - x0, v = fy - y0, w = fz - z0;
    const at = (x, y, z) => ((z * s + y) * s + x) * 4;
    const i000 = at(x0, y0, z0), i100 = at(x0 + 1, y0, z0), i010 = at(x0, y0 + 1, z0), i110 = at(x0 + 1, y0 + 1, z0);
    const i001 = at(x0, y0, z0 + 1), i101 = at(x0 + 1, y0, z0 + 1), i011 = at(x0, y0 + 1, z0 + 1), i111 = at(x0 + 1, y0 + 1, z0 + 1);
    for (let c = 0; c < 3; c++) {
      const c00 = d[i000 + c] + (d[i100 + c] - d[i000 + c]) * u, c10 = d[i010 + c] + (d[i110 + c] - d[i010 + c]) * u;
      const c01 = d[i001 + c] + (d[i101 + c] - d[i001 + c]) * u, c11 = d[i011 + c] + (d[i111 + c] - d[i011 + c]) * u;
      const c0 = c00 + (c10 - c00) * v, c1 = c01 + (c11 - c01) * v;
      out[c] = c0 + (c1 - c0) * w;
    }
    return out;
  }

  /* ── grade.lut: validation ── */
  const SRC_RE = /^\/(library|media)\/[^?#]+\.cube$/i;
  /** {id | src, amount?} → the sparse form, or null (strict: throw instead of dropping). */
  function normalizeLut(v, strict = false) {
    const bad = (msg) => { if (strict) throw new Error("grade.lut " + msg); return null; };
    if (v == null) return null;
    if (typeof v === "string") v = BY_ID.has(v) ? { id: v } : { src: v };
    if (typeof v !== "object" || Array.isArray(v)) return bad(`must be {id: "${LOOKS[0].id}", amount: 0.8} or {src: "/library/luts/Look.cube"}`);
    for (const k of Object.keys(v)) if (!["id", "src", "amount", "name"].includes(k)) return bad(`has an unknown key ${JSON.stringify(k)} (id, src, amount)`);
    const out = {};
    if (v.id != null && v.src != null) return bad("takes id or src, not both");
    if (v.id != null) {
      if (!BY_ID.has(v.id)) return bad(`id ${JSON.stringify(v.id)} is not a built-in look (${LOOKS.map((l) => l.id).join(", ")})`);
      out.id = v.id;
    } else if (v.src != null) {
      if (typeof v.src !== "string" || !SRC_RE.test(v.src) || /(^|\/)\.\.(\/|$)/.test(v.src)) return bad(`src must be a .cube file under /library/ or /media/, like "/library/luts/Look.cube"`);
      out.src = v.src;
      if (typeof v.name === "string" && v.name.trim()) out.name = v.name.trim().slice(0, 60);
    } else return bad("needs an id (a built-in look) or a src (a .cube file)");
    if (v.amount != null) {
      if (typeof v.amount !== "number" || !Number.isFinite(v.amount)) return bad("amount must be a number 0…1");
      const a = +clamp01(v.amount).toFixed(3);
      if (a === 0) return null;
      if (a !== 1) out.amount = a;
    }
    return out;
  }
  /** A short label for a grade's LUT: "Teal & Orange 80%". */
  function label(l) {
    if (!l) return "";
    const name = l.id ? (BY_ID.get(l.id) || {}).name || l.id : l.name || decodeURIComponent(String(l.src).split("/").pop()).replace(/\.cube$/i, "");
    return l.amount != null && l.amount !== 1 ? `${name} ${Math.round(l.amount * 100)}%` : name;
  }

  /* Tables of .cube files, filled by whoever can read them (the editor fetches
     /library/… and /media/… files); a grade whose file isn't loaded yet is
     drawn without its LUT until it is. */
  const files = new Map();   // src → table | Error
  /** The table a grade.lut uses, or null (not loaded yet, or broken). */
  function tableFor(l) {
    if (!l) return null;
    if (l.id) return builtinTable(l.id);
    const t = files.get(l.src);
    return t && !(t instanceof Error) ? t : null;
  }
  function setFile(src, tableOrError) { files.set(src, tableOrError); }
  function fileState(src) { const t = files.get(src); return t === undefined ? "missing" : t instanceof Error ? "error" : "ready"; }

  return {
    SIZE, LOOKS: LOOKS.map(({ id, name, group }) => ({ id, name, group })), GROUPS, op, pipe,
    has: (id) => BY_ID.has(id), look: (id) => { const l = BY_ID.get(id); return l ? { id: l.id, name: l.name, group: l.group } : null; },
    bake, builtinTable, parseCube, toCube, sample, normalizeLut, label, tableFor, setFile, fileState,
    rgbToHsv, hsvToRgb,
  };
});
