/* Wacko Editor video effects — props.vfx. Zero dependencies.

   A clip (or an adjustment layer) carries up to four effects, run in order on
   its picture after the key, cut-out and grade, before it is composited:
     props.vfx = [{ type: "kaleidoscope", amount: 0.6, speed: 1 },
                  { type: "body-glow", color: "#22d3ee" }]
   amount 0…1 is the strength, speed 0…4 how fast an animated one moves
   (time is the clip's own), color / color2 tint the ones that take a colour,
   on:false keeps one without showing it.

   Groups: Basic (glow, sharpen, zoom blur, flash, film…), 2D (kaleidoscope,
   pixelate, glitch, VHS, halftone, sketch…), 3D (flip, cube, tilt, swing…: the
   picture turned in perspective inside its own frame) and Body (glow, neon
   outline, background blur, colour pop… — they need the person, found by the
   same AI segmentation as props.bgRemove, so they work on video and image clips).

   Everything renders in one WebGL2 fragment shader, the same in preview and
   export. Without WebGL2 the effects are skipped (the clip draws as it is).
   Loaded by the editor as a plain script (global WackoVfx) and required by
   the MCP server and the tests for validation. */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.WackoVfx = api;
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  const MAX = 4;
  /* [id, name, group, shader type, default amount, options]
     options: speed (animated), color / color2 (defaults), mask (needs the person),
     lod (reads a blurred copy: the input gets mipmaps) */
  const E = (id, name, group, type, amount, o = {}) => ({ id, name, group, type, amount, ...o });
  const EFFECTS = [
    // Basic
    E("glow", "Soft glow", "Basic", 1, 0.6, { lod: true }),
    E("sharpen", "Sharpen", "Basic", 2, 0.5, { lod: true }),
    E("zoom-blur", "Zoom blur", "Basic", 3, 0.5),
    E("chromatic", "Chromatic", "Basic", 4, 0.5),
    E("flash", "Flash", "Basic", 5, 0.8, { speed: 1 }),
    E("strobe", "Strobe", "Basic", 6, 0.7, { speed: 1 }),
    E("light-leak", "Light leak", "Basic", 7, 0.7, { speed: 1, color: "#ff8a3d" }),
    E("film", "Old film", "Basic", 8, 0.7, { speed: 1 }),
    E("beat-zoom", "Beat zoom", "Basic", 27, 0.6, { speed: 1 }),
    E("shake-blur", "Shake", "Basic", 28, 0.6, { speed: 1 }),
    // 2D
    E("pixelate", "Pixelate", "2D", 9, 0.5),
    E("tiles", "Tiles", "2D", 10, 0.5),
    E("mirror", "Mirror", "2D", 11, 1),
    E("kaleidoscope", "Kaleidoscope", "2D", 12, 0.5, { speed: 1 }),
    E("fisheye", "Fisheye", "2D", 13, 0.6),
    E("swirl", "Swirl", "2D", 14, 0.5, { speed: 1 }),
    E("wave", "Wave", "2D", 15, 0.5, { speed: 1 }),
    E("glitch", "Glitch", "2D", 16, 0.6, { speed: 1 }),
    E("vhs", "VHS tape", "2D", 17, 0.7, { speed: 1 }),
    E("posterize", "Posterize", "2D", 18, 0.6),
    E("duotone", "Duotone", "2D", 19, 1, { color: "#ffd166", color2: "#3a1c71" }),
    E("halftone", "Halftone", "2D", 20, 0.7),
    E("sketch", "Sketch", "2D", 21, 0.9),
    E("comic", "Comic", "2D", 22, 0.8),
    E("neon-edges", "Neon edges", "2D", 23, 0.8),
    E("thermal", "Thermal", "2D", 24, 1),
    E("crt", "CRT screen", "2D", 25, 0.7),
    E("prism", "Prism", "2D", 26, 0.5, { speed: 1 }),
    E("rain", "Rain drops", "2D", 29, 0.6, { speed: 1 }),
    // 3D
    E("flip-3d", "3D flip", "3D", 30, 1, { speed: 1 }),
    E("tilt-3d", "3D tilt", "3D", 31, 0.6, { speed: 1 }),
    E("swing-3d", "3D swing", "3D", 32, 0.6, { speed: 1 }),
    E("tumble-3d", "3D tumble", "3D", 33, 1, { speed: 1 }),
    E("floor-3d", "3D floor", "3D", 34, 0.6),
    E("cube-3d", "3D cube", "3D", 35, 1, { speed: 1 }),
    E("orbit-3d", "3D orbit", "3D", 36, 0.6, { speed: 1 }),
    // Body
    E("body-glow", "Body glow", "Body", 40, 0.7, { color: "#22d3ee", mask: true, lod: true }),
    E("body-outline", "Neon outline", "Body", 41, 0.8, { color: "#ff4fd8", mask: true, lod: true, speed: 1 }),
    E("bg-blur", "Background blur", "Body", 42, 0.7, { mask: true, lod: true }),
    E("color-pop", "Colour pop", "Body", 43, 1, { mask: true }),
    E("spotlight", "Spotlight", "Body", 44, 0.7, { mask: true, lod: true }),
    E("body-shadow", "Drop shadow", "Body", 45, 0.7, { mask: true, lod: true }),
    E("clone", "Clones", "Body", 46, 0.8, { mask: true }),
    E("aura", "Aura", "Body", 47, 0.7, { color: "#ffd166", mask: true, lod: true, speed: 1 }),
    E("bg-color", "Background colour", "Body", 48, 1, { color: "#7b6cff", color2: "#ff7ac8", mask: true }),
  ];
  const BY_ID = new Map(EFFECTS.map((e) => [e.id, e]));
  const GROUPS = ["Basic", "2D", "3D", "Body"];
  const KEYS = ["type", "amount", "speed", "color", "color2", "on"];
  const HEX = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

  /** props.vfx → the sparse list ([{type, amount?, …}]) or null; strict: throw on bad input (agents). */
  function normalizeVfx(v, strict = false) {
    const bad = (msg) => { if (strict) throw new Error("vfx " + msg); return null; };
    if (v == null) return null;
    if (!Array.isArray(v)) v = [v];
    if (v.length > MAX) { if (strict) return bad(`has ${v.length} effects (at most ${MAX} on one clip — put more on an adjustment layer)`); v = v.slice(0, MAX); }
    const out = [];
    v.forEach((e, i) => {
      if (typeof e === "string") e = { type: e };
      if (!e || typeof e !== "object" || Array.isArray(e)) return bad(`[${i}] must be {type: "glow", amount?: 0…1}`);
      const def = BY_ID.get(e.type);
      if (!def) return bad(`[${i}].type ${JSON.stringify(e.type)} is not an effect (${EFFECTS.map((x) => x.id).join(", ")})`);
      const n = { type: def.id };
      for (const k of Object.keys(e)) if (!KEYS.includes(k)) return bad(`[${i}] has an unknown key ${JSON.stringify(k)} (${KEYS.join(", ")})`);
      if (e.amount != null) {
        if (typeof e.amount !== "number" || !Number.isFinite(e.amount)) return bad(`[${i}].amount must be a number 0…1`);
        const a = +clamp(e.amount, 0, 1).toFixed(3);
        if (a !== def.amount) n.amount = a;
      }
      if (e.speed != null) {
        if (typeof e.speed !== "number" || !Number.isFinite(e.speed)) return bad(`[${i}].speed must be a number 0…4`);
        const s = +clamp(e.speed, 0, 4).toFixed(3);
        if (s !== 1) n.speed = s;
      }
      for (const k of ["color", "color2"]) {
        if (e[k] == null) continue;
        if (typeof e[k] !== "string" || !HEX.test(e[k])) return bad(`[${i}].${k} must be a colour like "#22d3ee"`);
        if (e[k].toLowerCase() !== String(def[k] || "").toLowerCase()) n[k] = e[k].toLowerCase();
      }
      if (e.on === false) n.on = false;
      out.push(n);
    });
    return out.length ? out : null;
  }
  const active = (list) => (Array.isArray(list) ? list.filter((e) => e && e.on !== false && BY_ID.has(e.type) && (e.amount == null || e.amount > 0)) : []);
  /** Does this list need the person mask? */
  const needsMask = (list) => active(list).some((e) => BY_ID.get(e.type).mask);
  const label = (list) => active(list).map((e) => {
    const d = BY_ID.get(e.type);
    return d.name + (e.amount != null && e.amount !== d.amount ? ` ${Math.round(e.amount * 100)}%` : "");
  }).join(" + ");
  function hexRgb(h) {
    let s = String(h || "#ffffff").slice(1);
    if (s.length === 3) s = s.split("").map((c) => c + c).join("");
    const n = parseInt(s, 16) || 0;
    return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
  }
  /** The uniform values of one effect at clip time t. */
  function uniforms(e, t) {
    const d = BY_ID.get(e.type);
    return {
      type: d.type, amount: e.amount != null ? e.amount : d.amount, speed: e.speed != null ? e.speed : 1,
      time: Math.max(0, +t || 0), col: hexRgb(e.color || d.color), col2: hexRgb(e.color2 || d.color2 || "#000000"),
      mask: !!d.mask, lod: !!d.lod,
    };
  }

  const VERT = `#version 300 es
in vec2 aPos;
uniform vec4 uRect;   // the input's crop: x, y, w, h in texture coords (y down; h < 0 reads a framebuffer bottom-up)
out vec2 vUv;         // 0…1 over the output, y down
void main() {
  vec2 t = aPos * 0.5 + 0.5;
  vUv = vec2(t.x, 1.0 - t.y);
  gl_Position = vec4(aPos, 0.0, 1.0);
}`;
  const FRAG = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uTex, uMask;
uniform vec4 uRect, uMaskRect;
uniform int uType, uHasMask, uPremul;
uniform float uAmt, uTime, uAspect, uLod0;
uniform vec2 uRes;
uniform vec3 uCol, uCol2;
out vec4 outColor;
const float PI = 3.14159265;
vec2 inUv(vec2 p) { return uRect.xy + clamp(p, 0.0, 1.0) * uRect.zw; }
vec4 src(vec2 p) { return texture(uTex, inUv(p)); }
vec4 srcLod(vec2 p, float lod) { return textureLod(uTex, inUv(p), lod); }
float maskAt(vec2 p) { return uHasMask == 1 ? texture(uMask, uMaskRect.xy + clamp(p, 0.0, 1.0) * uMaskRect.zw).a : 1.0; }
float maskLod(vec2 p, float lod) { return uHasMask == 1 ? textureLod(uMask, uMaskRect.xy + clamp(p, 0.0, 1.0) * uMaskRect.zw, lod).a : 1.0; }
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
float luma(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
vec3 screen(vec3 a, vec3 b) { return 1.0 - (1.0 - a) * (1.0 - b); }
/* a soft blur of radius r output px: the input's mipmaps, four taps around p */
vec4 blurAt(vec2 p, float r) {
  float lod = max(0.0, log2(max(r, 1.0)) + uLod0 - 0.5);
  vec2 d = 0.5 * r / uRes;
  return 0.25 * (srcLod(p + vec2(d.x, d.y), lod) + srcLod(p + vec2(-d.x, d.y), lod) + srcLod(p + vec2(d.x, -d.y), lod) + srcLod(p + vec2(-d.x, -d.y), lod));
}
float maskBlur(vec2 p, float r) {
  float lod = max(0.0, log2(max(r, 1.0)) - 0.5) + 1.0;
  vec2 d = 0.5 * r / uRes;
  return 0.25 * (maskLod(p + vec2(d.x, d.y), lod) + maskLod(p + vec2(-d.x, d.y), lod) + maskLod(p + vec2(d.x, -d.y), lod) + maskLod(p + vec2(-d.x, -d.y), lod));
}
float lumaAt(vec2 p) { return luma(src(p).rgb); }
float sobel(vec2 p, float w) {
  vec2 e = w / uRes;
  float tl = lumaAt(p + vec2(-e.x, -e.y)), tc = lumaAt(p + vec2(0.0, -e.y)), tr = lumaAt(p + vec2(e.x, -e.y));
  float ml = lumaAt(p + vec2(-e.x, 0.0)), mr = lumaAt(p + vec2(e.x, 0.0));
  float bl = lumaAt(p + vec2(-e.x, e.y)), bc = lumaAt(p + vec2(0.0, e.y)), br = lumaAt(p + vec2(e.x, e.y));
  float gx = -tl - 2.0 * ml - bl + tr + 2.0 * mr + br;
  float gy = -tl - 2.0 * tc - tr + bl + 2.0 * bc + br;
  return length(vec2(gx, gy));
}
mat3 rotX(float a) { float c = cos(a), s = sin(a); return mat3(1.0, 0.0, 0.0, 0.0, c, s, 0.0, -s, c); }
mat3 rotY(float a) { float c = cos(a), s = sin(a); return mat3(c, 0.0, -s, 0.0, 1.0, 0.0, s, 0.0, c); }
mat3 rotZ(float a) { float c = cos(a), s = sin(a); return mat3(c, s, 0.0, -s, c, 0.0, 0.0, 0.0, 1.0); }
/* The picture as a card (aspect × 1) turned by R about pivot, its centre pushed to depth z,
   seen from a camera at distance 2.4. xyz: picture coordinate and 1 on its back, or -1 on a miss. */
vec3 card(vec2 uv, mat3 R, vec3 pivot, float z, float scale) {
  vec2 q = (uv - 0.5) * vec2(uAspect, 1.0);
  float D = 2.4;
  vec3 ro = vec3(0.0, 0.0, -D), rd = normalize(vec3(q, D));
  mat3 Ri = transpose(R);
  vec3 o = Ri * (ro - vec3(0.0, 0.0, z) - pivot) + pivot, d = Ri * rd;
  if (abs(d.z) < 1e-5) return vec3(-1.0);
  float t = -o.z / d.z;
  if (t <= 0.0) return vec3(-1.0);
  vec2 h = (o + d * t).xy / scale / vec2(uAspect, 1.0) + 0.5;
  if (h.x < 0.0 || h.y < 0.0 || h.x > 1.0 || h.y > 1.0) return vec3(-1.0);
  float back = (R * vec3(0.0, 0.0, -1.0)).z > 0.0 ? 1.0 : 0.0;   // its front faces -z (the camera) unturned
  return vec3(back > 0.5 ? 1.0 - h.x : h.x, h.y, back);
}
vec4 cardColor(vec3 h) {
  if (h.x < 0.0) return vec4(0.0);
  vec4 c = src(h.xy);
  c.rgb *= h.z > 0.5 ? 0.82 : 1.0;
  return c;
}
vec4 cube(vec2 uv, float ry, float rx) {
  vec2 q = (uv - 0.5) * vec2(uAspect, 1.0);
  float a = uAspect, s = 0.6, D = 2.4;
  vec3 hx = vec3(a, 1.0, a) * 0.5 * s;
  vec3 ctr = vec3(0.0, 0.0, hx.z);
  mat3 R = rotY(ry) * rotX(rx), Ri = transpose(R);
  vec3 ro = vec3(0.0, 0.0, -D), rd = normalize(vec3(q, D));
  vec3 o = Ri * (ro - ctr), d = Ri * rd;
  vec3 inv = 1.0 / (d + sign(d) * 1e-6 + vec3(equal(d, vec3(0.0))) * 1e-6);
  vec3 t0 = (-hx - o) * inv, t1 = (hx - o) * inv;
  vec3 tn = min(t0, t1), tf = max(t0, t1);
  float tN = max(max(tn.x, tn.y), tn.z), tF = min(min(tf.x, tf.y), tf.z);
  if (tN > tF || tF < 0.0) return vec4(0.0);
  vec3 p = o + d * tN;
  vec3 n; vec2 f;
  if (tN == tn.x) { n = vec3(sign(p.x), 0.0, 0.0); f = vec2(n.x * p.z / (a * s) + 0.5, p.y / s + 0.5); }
  else if (tN == tn.y) { n = vec3(0.0, sign(p.y), 0.0); f = vec2(p.x / (a * s) + 0.5, p.z / (a * s) + 0.5); }
  else { n = vec3(0.0, 0.0, sign(p.z)); f = vec2(-n.z * p.x / (a * s) + 0.5, p.y / s + 0.5); }
  vec4 c = src(clamp(f, 0.0, 1.0));
  float light = 0.55 + 0.45 * max(0.0, dot(R * n, vec3(0.0, 0.0, -1.0)));
  if (n.y != 0.0) light *= 0.6;
  c.rgb *= light;
  return c;
}
vec3 heat(float l) {
  vec3 c = mix(vec3(0.05, 0.0, 0.25), vec3(0.45, 0.0, 0.7), smoothstep(0.0, 0.25, l));
  c = mix(c, vec3(0.95, 0.1, 0.15), smoothstep(0.25, 0.5, l));
  c = mix(c, vec3(1.0, 0.75, 0.0), smoothstep(0.5, 0.75, l));
  return mix(c, vec3(1.0, 1.0, 0.9), smoothstep(0.75, 1.0, l));
}
void main() {
  vec2 uv = vUv, ctr = vec2(0.5);
  float A = uAmt, T = uTime;
  vec4 col = src(uv);
  int k = uType;
  if (k == 1) {            // soft glow: the bright parts bloom
    vec4 b = blurAt(uv, uRes.y * (0.015 + 0.03 * A));
    col.rgb = screen(col.rgb, max(b.rgb - 0.45, 0.0) * (1.2 + 2.2 * A));
    col.rgb = mix(col.rgb, screen(col.rgb, b.rgb * 0.35), A * 0.5);
  } else if (k == 2) {     // sharpen: unsharp mask
    col.rgb = clamp(col.rgb + (col.rgb - blurAt(uv, 2.5).rgb) * (0.6 + 2.4 * A), 0.0, 1.0);
  } else if (k == 3) {     // zoom blur toward the centre
    vec4 s = vec4(0.0);
    for (int i = 0; i < 20; i++) s += src(mix(uv, ctr, float(i) / 20.0 * 0.22 * A));
    col = s / 20.0;
  } else if (k == 4) {     // radial chromatic aberration
    vec2 d = uv - ctr;
    float s = 0.02 * A * (0.3 + length(d) * 2.0);
    col.r = src(ctr + d * (1.0 + s)).r;
    col.b = src(ctr + d * (1.0 - s)).b;
  } else if (k == 5) {     // flash: a white burst once a second (× speed)
    float f = exp(-fract(T) * 7.0);
    col.rgb = mix(col.rgb, vec3(1.0), f * A);
  } else if (k == 6) {     // strobe
    float on = step(0.5, fract(T * 6.0));
    col.rgb = mix(col.rgb, col.rgb * 0.12, on * A);
  } else if (k == 7) {     // light leak drifting across
    vec2 p = uv * vec2(uAspect, 1.0);
    float x = 0.5 + 0.6 * sin(T * 0.6), y = 0.3 + 0.25 * sin(T * 0.43 + 1.3);
    float g1 = exp(-3.0 * length(p - vec2(x * uAspect, y))), g2 = exp(-4.0 * length(p - vec2((1.0 - x) * uAspect, 1.0 - y)));
    vec3 leak = uCol * g1 * 1.4 + mix(uCol, vec3(1.0, 0.2, 0.35), 0.6) * g2 * 0.9;
    col.rgb = screen(col.rgb, leak * A);
  } else if (k == 8) {     // old film: flicker, scratches, dust, sepia-ish fade
    float fr = floor(T * 18.0);
    float fl = 1.0 + (hash(vec2(fr, 1.7)) - 0.5) * 0.18 * A;
    float l = luma(col.rgb);
    col.rgb = mix(col.rgb, vec3(l) * vec3(1.06, 0.98, 0.84), 0.6 * A) * fl;
    float sx = hash(vec2(fr, 3.1)), scratch = smoothstep(0.0015, 0.0, abs(uv.x - sx)) * step(0.55, hash(vec2(fr, 9.2)));
    float dust = step(0.9985, hash(floor(uv * uRes / 3.0) + fr));
    col.rgb = mix(col.rgb, vec3(0.92), scratch * 0.6 * A);
    col.rgb = mix(col.rgb, vec3(0.05), dust * A);
    vec2 v = uv - ctr; col.rgb *= 1.0 - dot(v, v) * 1.2 * A;
  } else if (k == 9) {     // pixelate
    float n = mix(160.0, 18.0, A);
    vec2 cells = vec2(n * uAspect, n);
    col = src((floor(uv * cells) + 0.5) / cells);
  } else if (k == 10) {    // tiles: the picture repeated
    float n = floor(mix(2.0, 5.0, A) + 0.5);
    col = src(fract(uv * n));
  } else if (k == 11) {    // mirror: the left half reflected
    vec2 p = uv;
    if (p.x > 0.5) p.x = 1.0 - p.x;
    if (A > 0.66 && p.y > 0.5) p.y = 1.0 - p.y;
    col = src(p);
  } else if (k == 12) {    // kaleidoscope
    vec2 d = (uv - ctr) * vec2(uAspect, 1.0);
    float n = floor(mix(4.0, 12.0, A) + 0.5) * 2.0, seg = 2.0 * PI / n;
    float a = atan(d.y, d.x) + T * 0.25, r = length(d);
    a = mod(a, seg); a = abs(a - seg * 0.5);
    col = src(ctr + vec2(cos(a), sin(a)) * r / vec2(uAspect, 1.0));
  } else if (k == 13) {    // fisheye bulge
    vec2 d = (uv - ctr) * vec2(uAspect, 1.0);
    float r = length(d), R = 0.5 * max(uAspect, 1.0);
    float f = r < R ? mix(1.0, pow(r / R, 0.6 * A + 0.2) * R / max(r, 1e-4), A) : 1.0;
    col = src(ctr + d * f / vec2(uAspect, 1.0));
  } else if (k == 14) {    // swirl
    vec2 d = (uv - ctr) * vec2(uAspect, 1.0);
    float r = length(d), R = 0.6;
    float ang = r < R ? (1.0 - r / R) * (1.0 - r / R) * A * 6.0 * (0.85 + 0.15 * sin(T * 1.5)) : 0.0;
    float c = cos(ang), s = sin(ang);
    col = src(ctr + vec2(c * d.x - s * d.y, s * d.x + c * d.y) / vec2(uAspect, 1.0));
  } else if (k == 15) {    // wave
    vec2 p = uv;
    p.x += sin(uv.y * 18.0 + T * 4.0) * 0.014 * A;
    p.y += cos(uv.x * 14.0 + T * 3.0) * 0.01 * A;
    col = src(p);
  } else if (k == 16) {    // glitch: torn blocks, split colour, a flipped band now and then
    float fr = floor(T * 10.0);
    float band = floor(uv.y * 14.0 + hash(vec2(fr, 2.0)) * 3.0);
    float hit = step(1.0 - 0.45 * A, hash(vec2(band, fr)));
    float off = (hash(vec2(band, fr + 7.0)) - 0.5) * 0.16 * A * hit;
    vec2 p = vec2(uv.x + off, uv.y);
    float s = 0.008 * A + abs(off) * 0.4;
    col = vec4(src(p + vec2(s, 0.0)).r, src(p).g, src(p - vec2(s, 0.0)).b, src(p).a);
    if (hit > 0.5 && hash(vec2(band, fr + 3.0)) > 0.85) col.rgb = 1.0 - col.rgb;
  } else if (k == 17) {    // VHS tape: line jitter, colour bleed, a rolling noise band, scanlines
    float fr = floor(T * 30.0), line = floor(uv.y * uRes.y / 2.0);
    float jit = (hash(vec2(line, fr)) - 0.5) * 0.004 * A;
    float roll = fract(T * 0.15), bandY = smoothstep(0.06, 0.0, abs(uv.y - roll));
    vec2 p = vec2(uv.x + jit + bandY * 0.02 * A, uv.y);
    float b = 0.004 * A;
    col.rgb = vec3(src(p + vec2(b, 0.0)).r, src(p).g, src(p - vec2(b, 0.0)).b);
    col.rgb = mix(col.rgb, vec3(luma(col.rgb)), 0.25 * A);
    col.rgb += (hash(uv * uRes + fr) - 0.5) * 0.12 * A + bandY * 0.15 * A;
    col.rgb *= 1.0 - 0.18 * A * step(0.5, fract(uv.y * uRes.y / 3.0));
  } else if (k == 18) {    // posterize
    float n = mix(10.0, 3.0, A);
    col.rgb = floor(col.rgb * n + 0.5) / n;
  } else if (k == 19) {    // duotone
    float l = smoothstep(0.05, 0.95, luma(col.rgb));
    col.rgb = mix(col.rgb, mix(uCol2, uCol, l), A);
  } else if (k == 20) {    // halftone dots
    float cell = mix(10.0, 5.0, A) * uRes.y / 540.0;
    vec2 px = uv * uRes, rot = mat2(0.7071, -0.7071, 0.7071, 0.7071) * px;
    vec2 cc = (floor(rot / cell) + 0.5) * cell;
    vec2 back = mat2(0.7071, 0.7071, -0.7071, 0.7071) * cc / uRes;
    float l = luma(src(back).rgb);
    float rad = cell * 0.5 * sqrt(1.0 - l) * 1.25;
    float dotm = smoothstep(rad + 0.8, rad - 0.8, length(rot - cc));
    vec3 ht = mix(vec3(0.98, 0.96, 0.9), vec3(0.08, 0.07, 0.1), dotm);
    col.rgb = mix(col.rgb, ht, A);
  } else if (k == 21) {    // pencil sketch
    float e = sobel(uv, 1.2);
    float l = luma(col.rgb);
    float hatch = 1.0 - 0.25 * step(l, 0.45) * step(0.5, fract((uv.x + uv.y) * uRes.y / 6.0));
    vec3 sk = vec3(clamp(1.0 - e * 2.2, 0.0, 1.0) * hatch) * vec3(1.0, 0.98, 0.94);
    col.rgb = mix(col.rgb, sk, A);
  } else if (k == 22) {    // comic: flat colours, ink lines
    vec3 q = floor(col.rgb * 4.0 + 0.5) / 4.0;
    float lq = luma(q); q = mix(vec3(lq), q, 1.35);
    float e = sobel(uv, 1.0);
    col.rgb = mix(col.rgb, q * (1.0 - smoothstep(0.25, 0.5, e)), A);
  } else if (k == 23) {    // neon edges on black
    float e = sobel(uv, 1.0);
    vec3 hue = normalize(col.rgb + 0.05) * 1.6;
    vec3 ne = hue * smoothstep(0.08, 0.5, e) * 1.6;
    col.rgb = mix(col.rgb, ne, A);
  } else if (k == 24) {    // thermal camera
    col.rgb = mix(col.rgb, heat(luma(blurAt(uv, 2.0).rgb)), A);
  } else if (k == 25) {    // CRT: curved glass, scanlines, phosphor mask
    vec2 d = uv - ctr;
    vec2 p = ctr + d * (1.0 + dot(d, d) * 0.35 * A);
    if (p.x < 0.0 || p.y < 0.0 || p.x > 1.0 || p.y > 1.0) col = vec4(0.0, 0.0, 0.0, 1.0);
    else {
      col = src(p);
      float sl = 0.75 + 0.25 * sin(p.y * uRes.y * PI);
      float m = mod(floor(p.x * uRes.x), 3.0);
      vec3 mk = m < 1.0 ? vec3(1.0, 0.8, 0.8) : m < 2.0 ? vec3(0.8, 1.0, 0.8) : vec3(0.8, 0.8, 1.0);
      col.rgb = mix(col.rgb, col.rgb * sl * mk * 1.25, A);
      col.rgb *= 1.0 - dot(d, d) * 1.4 * A;
    }
  } else if (k == 26) {    // prism: three colour copies drifting apart
    vec2 o = vec2(cos(T), sin(T)) * 0.018 * A;
    col.rgb = vec3(src(uv + o).r, src(uv).g, src(uv - o).b);
  } else if (k == 27) {    // beat zoom: a punch-in on every beat
    float s = 1.0 + 0.14 * A * exp(-fract(T) * 6.0);
    col = src(ctr + (uv - ctr) / s);
  } else if (k == 28) {    // shake with motion blur
    vec2 o = vec2(sin(T * 37.0) + sin(T * 23.0) * 0.5, cos(T * 31.0) + sin(T * 17.0) * 0.5) * 0.012 * A;
    col = (src(uv + o) + src(uv + o * 0.5) + src(uv) + src(uv - o * 0.5)) * 0.25;
  } else if (k == 29) {    // rain drops on glass
    vec2 g = uv * vec2(uAspect, 1.0) * 9.0;
    vec2 id = floor(g), f = fract(g) - 0.5;
    float h = hash(id);
    float y = fract(T * (0.15 + h * 0.2) + h) * 1.4 - 0.7;
    vec2 dp = vec2(f.x - (h - 0.5) * 0.4, f.y + y);
    float drop = smoothstep(0.16, 0.08, length(dp * vec2(1.0, 0.8))) * step(0.35, h);
    col = src(uv + dp * drop * 0.06 * A);
    col.rgb += drop * 0.06 * A;
  } else if (k == 30) {    // 3D flip
    col = cardColor(card(uv, rotY(T * PI * 0.5 * A + 0.0001), vec3(0.0), 0.0, 1.0));
  } else if (k == 31) {    // 3D tilt
    mat3 R = rotX(sin(T * 1.3) * 0.32 * A) * rotY(cos(T) * 0.42 * A);
    col = cardColor(card(uv, R, vec3(0.0), 0.35 * A, 1.0));
  } else if (k == 32) {    // 3D swing from the left edge
    col = cardColor(card(uv, rotY(sin(T * 2.0) * 0.9 * A), vec3(-0.5 * uAspect, 0.0, 0.0), 0.0, 1.0));
  } else if (k == 33) {    // 3D tumble
    col = cardColor(card(uv, rotX(T * PI * 0.5 * A + 0.0001), vec3(0.0), 0.0, 1.0));
  } else if (k == 34) {    // 3D floor: laid back in perspective
    col = cardColor(card(uv, rotX(-1.0 * A), vec3(0.0), 0.2 * A, 1.0));
  } else if (k == 35) {    // 3D cube
    col = cube(uv, T * PI * 0.25 * A + 0.35, -0.3 * A);
  } else if (k == 36) {    // 3D orbit
    mat3 R = rotY(sin(T * 0.8) * 0.75 * A) * rotZ(sin(T * 0.8) * 0.05 * A);
    col = cardColor(card(uv, R, vec3(0.0), 0.3 + 0.15 * sin(T * 1.6) * A, 1.0));
  } else if (k == 40) {    // body glow
    float m = maskAt(uv), g = maskBlur(uv, uRes.y * 0.035) * (1.0 - m);
    col.rgb = screen(col.rgb, uCol * g * 2.2 * A);
  } else if (k == 41) {    // neon outline
    float m = maskBlur(uv, uRes.y * 0.006);
    float ring = smoothstep(0.18, 0.42, m) * (1.0 - smoothstep(0.42, 0.66, m));
    float halo = maskBlur(uv, uRes.y * 0.03) * (1.0 - maskAt(uv));
    vec3 c2 = mix(uCol, uCol.gbr, 0.5 + 0.5 * sin(T * 2.0));
    col.rgb = screen(col.rgb, c2 * (ring * 2.0 + halo * 0.9) * A);
  } else if (k == 42) {    // background blur
    float m = maskAt(uv);
    vec4 b = blurAt(uv, uRes.y * (0.01 + 0.04 * A));
    col.rgb = mix(b.rgb, col.rgb, m);
  } else if (k == 43) {    // colour pop: the person in colour, the rest grey
    float m = maskAt(uv);
    col.rgb = mix(mix(col.rgb, vec3(luma(col.rgb)), A), col.rgb, m);
  } else if (k == 44) {    // spotlight
    float m = maskBlur(uv, uRes.y * 0.02);
    col.rgb *= mix(1.0 - 0.8 * A, 1.0 + 0.08 * A, m);
  } else if (k == 45) {    // drop shadow behind the person
    vec2 o = vec2(0.03, 0.02) * A * vec2(1.0, uAspect);
    float m = maskAt(uv), sh = maskBlur(uv - o, uRes.y * 0.02) * (1.0 - m);
    col.rgb *= 1.0 - sh * 0.75 * A;
  } else if (k == 46) {    // clones beside the person
    float m = maskAt(uv);
    for (int i = 0; i < 2; i++) {
      vec2 o = vec2(i == 0 ? 0.26 : -0.26, 0.0);
      float mo = maskAt(uv - o) * (1.0 - m);
      col.rgb = mix(col.rgb, src(uv - o).rgb * 0.92, mo * A);
    }
  } else if (k == 47) {    // aura: rings breathing out of the person
    float m = maskAt(uv), far = maskBlur(uv, uRes.y * 0.06);
    float rings = 0.5 + 0.5 * sin(far * 28.0 - T * 5.0);
    col.rgb = screen(col.rgb, uCol * far * (1.0 - m) * (0.6 + 0.8 * rings) * 1.6 * A);
  } else if (k == 48) {    // background colour: a gradient behind the person
    float m = maskAt(uv);
    vec3 bg = mix(uCol, uCol2, uv.y + 0.08 * sin(T + uv.x * 3.0));
    col.rgb = mix(mix(col.rgb, bg, A), col.rgb, m);
  }
  col = clamp(col, 0.0, 1.0);
  outColor = uPremul == 1 ? vec4(col.rgb * col.a, col.a) : col;
}`;

  /* ── The GPU runner (browser only) ── */
  function createRunner() {
    const r = { gl: null, tried: false, canvas: null };
    function init() {
      if (r.tried) return r.gl;
      r.tried = true;
      try {
        const cv = typeof OffscreenCanvas === "function" && false ? null : document.createElement("canvas");
        const gl = cv.getContext("webgl2", { premultipliedAlpha: true, preserveDrawingBuffer: true, antialias: false, alpha: true });
        if (!gl) return null;
        const sh = (type, s) => {
          const o = gl.createShader(type);
          gl.shaderSource(o, s); gl.compileShader(o);
          if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o));
          return o;
        };
        const prog = gl.createProgram();
        gl.attachShader(prog, sh(gl.VERTEX_SHADER, VERT));
        gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FRAG));
        gl.linkProgram(prog);
        if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
        gl.useProgram(prog);
        const buf = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, buf);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
        const aPos = gl.getAttribLocation(prog, "aPos");
        gl.enableVertexAttribArray(aPos);
        gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
        const loc = {};
        for (const n of ["uTex", "uMask", "uRect", "uMaskRect", "uType", "uHasMask", "uPremul", "uAmt", "uTime", "uAspect", "uLod0", "uRes", "uCol", "uCol2"])
          loc[n] = gl.getUniformLocation(prog, n);
        gl.uniform1i(loc.uTex, 0); gl.uniform1i(loc.uMask, 1);
        const tex = (unit) => {
          const t = gl.createTexture();
          gl.activeTexture(gl.TEXTURE0 + unit);
          gl.bindTexture(gl.TEXTURE_2D, t);
          for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]])
            gl.texParameteri(gl.TEXTURE_2D, k, v);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 0]));
          gl.activeTexture(gl.TEXTURE0);
          return t;
        };
        Object.assign(r, { gl, canvas: cv, loc, srcTex: tex(0), maskTex: tex(1), fbos: [] });
        cv.addEventListener("webglcontextlost", (e) => { e.preventDefault(); r.gl = null; });
        cv.addEventListener("webglcontextrestored", () => { r.tried = false; });
        return gl;
      } catch (err) {
        console.warn("[Wacko] video effects unavailable (WebGL2):", err && err.message);
        r.gl = null;
        return null;
      }
    }
    function fbo(i, w, h) {
      const gl = r.gl;
      let f = r.fbos[i];
      if (!f) {
        f = r.fbos[i] = { fb: gl.createFramebuffer(), tex: gl.createTexture(), w: 0, h: 0 };
        gl.bindTexture(gl.TEXTURE_2D, f.tex);
        for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]])
          gl.texParameteri(gl.TEXTURE_2D, k, v);
      }
      if (f.w !== w || f.h !== h) {
        gl.bindTexture(gl.TEXTURE_2D, f.tex);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
        gl.bindFramebuffer(gl.FRAMEBUFFER, f.fb);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, f.tex, 0);
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        f.w = w; f.h = h;
      }
      return f;
    }
    /** Run `list` on the (sx, sy, sw, sh) rect of src into a w × h picture.
     *  mask: {canvas, rect:[x, y, w, h] in the mask's 0…1} or null. t: clip seconds.
     *  Returns the runner's canvas (premultiplied; draw it at once) or null. */
    function run(src, sx, sy, sw, sh, w, h, list, t, mask) {
      const effects = active(list).filter((e) => !BY_ID.get(e.type).mask || (mask && mask.canvas && mask.canvas.width));
      if (!effects.length) return null;
      const gl = init();
      if (!gl) return null;
      w = Math.max(2, Math.round(w)); h = Math.max(2, Math.round(h));
      const SW = src.videoWidth || src.displayWidth || src.naturalWidth || src.width || 1;
      const SH = src.videoHeight || src.displayHeight || src.naturalHeight || src.height || 1;
      const { canvas: cv, loc } = r;
      try {
        if (cv.width !== w) cv.width = w;
        if (cv.height !== h) cv.height = h;
        gl.viewport(0, 0, w, h);
        const U = effects.map((e) => uniforms(e, t));
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, r.srcTex);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
        const lod0 = U[0].lod;
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, lod0 ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
        if (lod0) gl.generateMipmap(gl.TEXTURE_2D);
        const hasMask = U.some((u) => u.mask);
        if (hasMask) {
          gl.activeTexture(gl.TEXTURE1);
          gl.bindTexture(gl.TEXTURE_2D, r.maskTex);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, mask.canvas);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
          gl.generateMipmap(gl.TEXTURE_2D);
          gl.activeTexture(gl.TEXTURE0);
          const mr = mask.rect || [sx / SW, sy / SH, sw / SW, sh / SH];
          gl.uniform4f(loc.uMaskRect, mr[0], mr[1], mr[2], mr[3]);
        }
        gl.uniform2f(loc.uRes, w, h);
        gl.uniform1f(loc.uAspect, w / h);
        U.forEach((u, i) => {
          const last = i === U.length - 1;
          if (i === 0) {
            gl.uniform4f(loc.uRect, sx / SW, sy / SH, sw / SW, sh / SH);
            gl.uniform1f(loc.uLod0, Math.max(0, Math.log2(Math.max(1e-3, sw / w))));
          } else {
            const prev = fbo((i - 1) % 2, w, h);
            gl.activeTexture(gl.TEXTURE0);
            gl.bindTexture(gl.TEXTURE_2D, prev.tex);
            if (u.lod) gl.generateMipmap(gl.TEXTURE_2D);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, u.lod ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
            gl.uniform4f(loc.uRect, 0, 1, 1, -1);   // a framebuffer reads bottom-up
            gl.uniform1f(loc.uLod0, 0);
          }
          gl.bindFramebuffer(gl.FRAMEBUFFER, last ? null : fbo(i % 2, w, h).fb);
          gl.uniform1i(loc.uType, u.type);
          gl.uniform1i(loc.uHasMask, u.mask && hasMask ? 1 : 0);
          gl.uniform1i(loc.uPremul, last ? 1 : 0);
          gl.uniform1f(loc.uAmt, u.amount);
          gl.uniform1f(loc.uTime, u.time * u.speed);
          gl.uniform3fv(loc.uCol, u.col); gl.uniform3fv(loc.uCol2, u.col2);
          gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
          gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        });
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        return cv;
      } catch (err) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        if (err && err.name === "SecurityError") return null;
        console.warn("[Wacko] video effect pass failed:", err && err.message);
        r.gl = null;
        return null;
      }
    }
    return { run, init };
  }

  return {
    MAX, EFFECTS: EFFECTS.map(({ id, name, group, amount, speed, color, color2, mask }) => ({ id, name, group, amount, animated: speed != null, color, color2, mask: !!mask })),
    GROUPS, VERT, FRAG,
    has: (id) => BY_ID.has(id), effect: (id) => { const e = BY_ID.get(id); return e ? { ...e } : null; },
    normalizeVfx, needsMask, label, uniforms, active, createRunner,
  };
});
