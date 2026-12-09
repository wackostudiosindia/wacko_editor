"use strict";
/* Wacko features: video effects (vfx.js), Hinglish (hinglish.js), social overlays,
   the synthesized sound library, creative presets and Hindi captions. */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs"), path = require("path");
const ROOT = path.join(__dirname, "..");
const Vfx = require("../vfx"), H = require("../hinglish"), T = require("../transcribe"), Cap = require("../captions"), Tpl = require("../templates");

test("vfx: about forty effects in four groups, validated strictly for agents", () => {
  assert.deepEqual(Vfx.GROUPS, ["Basic", "2D", "3D", "Body"]);
  assert.ok(Vfx.EFFECTS.length >= 40);
  for (const g of Vfx.GROUPS) assert.ok(Vfx.EFFECTS.filter((e) => e.group === g).length >= 7, g);
  assert.deepEqual(Vfx.normalizeVfx(["glow", { type: "duotone", amount: 1, color: "#FFD166" }, { type: "kaleidoscope", amount: 0.8, speed: 2 }]),
    [{ type: "glow" }, { type: "duotone" }, { type: "kaleidoscope", amount: 0.8, speed: 2 }], "defaults are left out");
  assert.equal(Vfx.normalizeVfx([]), null);
  assert.ok(Vfx.needsMask([{ type: "bg-blur" }]) && !Vfx.needsMask([{ type: "glow" }]) && !Vfx.needsMask([{ type: "bg-blur", on: false }]));
  for (const [v, why] of [[[{ type: "x" }], /not an effect/], [[{ type: "glow", amount: "1" }], /amount must be a number/],
    [[{ type: "glow", color: "red" }], /must be a colour/], [[{ type: "glow", size: 2 }], /unknown key/], [["glow", "vhs", "crt", "film", "tiles"], /at most 4/]])
    assert.throws(() => Vfx.normalizeVfx(v, true), why);
  assert.match(Vfx.FRAG, /uniform int uType/);
  for (const e of Vfx.EFFECTS) assert.ok(Vfx.uniforms({ type: e.id }, 1).type > 0, e.id);
});

test("hinglish: Devanagari words become casual Roman Hindi; Latin passes through", () => {
  assert.equal(H.romanize("आज हम समझना चाहते हैं कि कमरा बदल गया"), "aaj hum samajhna chahte hain ki kamra badal gaya");
  assert.equal(H.romanize("मतलब बचपन का काम करना है।"), "matlab bachpan ka kaam karna hai.");
  assert.equal(H.romanize("वीडियो को like करो"), "video ko like karo");
  assert.equal(T.language("hinglish"), "hinglish");
  assert.equal(T.LANGUAGES.hinglish, "Hinglish (Roman Hindi)");
});

test("captions in Devanagari get a face with the script", () => {
  const c = Cap.clip({ start: 0, end: 2, text: "नमस्ते दोस्तों" }, { style: "highlight" });
  assert.equal(c.props.font, "Mukta");
  assert.equal(c.props.uppercase, false);
  assert.notEqual(Cap.clip({ start: 0, end: 2, text: "hello there" }, { style: "highlight" }).props.font, "Mukta");
});

test("social overlays follow the animated-SVG rules", () => {
  const dir = path.join(ROOT, "library/svg/social"), files = fs.readdirSync(dir).filter((f) => f.endsWith(".svg"));
  assert.ok(files.length >= 24);
  for (const f of files) {
    const s = fs.readFileSync(path.join(dir, f), "utf8");
    assert.match(s, /^<svg [^>]*width="\d+" height="\d+"/, f);
    assert.ok(!/animation-delay/.test(s), `${f}: stagger with --d, never animation-delay`);
    assert.ok(!/href="(?!#)/.test(s) && !/<script/i.test(s), `${f}: self-contained`);
  }
});

test("the sound library ships original effects and music beds", () => {
  const dir = path.join(ROOT, "library/sfx");
  const count = (sub) => fs.readdirSync(path.join(dir, sub)).filter((f) => f.endsWith(".mp3")).length;
  assert.ok(count("funny") + count("cinematic") + count("transitions") + count("ui") >= 30);
  assert.ok(count("music") >= 10);
  assert.ok(JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8")).files.includes("library/sfx/"));
});

test("creative presets are there and valid", () => {
  for (const id of ["roll-in", "stamp-in", "zoom-blur-in", "color-in", "rgb-in", "tilt-in", "light-in", "hue-in", "roll-out", "hue-out", "jelly", "rgb-pulse"])
    assert.ok(Tpl.findPreset(id), id);
});
