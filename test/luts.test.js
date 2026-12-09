"use strict";
/* LUTs: luts.js (built-in looks, .cube files) and the grade's LUT stage in color.js. */
const test = require("node:test");
const assert = require("node:assert/strict");
const L = require("../luts");
const Color = require("../color");
const P = require("../project-ops");

const near = (a, b, eps = 1e-4) => a.every((v, i) => Math.abs(v - b[i]) <= eps);

test("every built-in look bakes into a valid 33³ table and changes the picture", () => {
  assert.ok(L.LOOKS.length >= 30, "about thirty looks");
  assert.deepEqual(L.GROUPS, ["Cinematic", "Warm", "Cool", "Dramatic", "Vintage", "Black & white", "Creative"]);
  const ids = new Set();
  for (const look of L.LOOKS) {
    assert.ok(!ids.has(look.id), `${look.id} is listed once`); ids.add(look.id);
    const t = L.builtinTable(look.id);
    assert.equal(t.size, 33);
    assert.equal(t.data.length, 33 ** 3 * 4);
    assert.ok(t.data.every((v) => v >= 0 && v <= 1), `${look.id} stays in 0…1`);
    // a look is visible: some colour of a small grid moves by at least 3 levels
    let moved = 0;
    for (const c of [[0.8, 0.6, 0.5], [0.3, 0.55, 0.85], [0.2, 0.6, 0.25], [0.5, 0.5, 0.5], [0.9, 0.8, 0.2]]) {
      const o = L.sample(t, ...c);
      moved = Math.max(moved, ...o.map((v, i) => Math.abs(v - c[i])));
    }
    assert.ok(moved > 3 / 255, `${look.id} changes the picture`);
  }
  assert.equal(L.builtinTable("no-such-look"), null);
});

test("black & white looks have no colour, and grey stays near grey in the warm and cool looks", () => {
  for (const id of ["bw-classic", "bw-contrast"]) {
    const o = L.sample(L.builtinTable(id), 0.9, 0.3, 0.2);
    assert.ok(Math.abs(o[0] - o[1]) < 1e-3 && Math.abs(o[1] - o[2]) < 1e-3, `${id} is grey`);
  }
  const warm = L.sample(L.builtinTable("golden-hour"), 0.5, 0.5, 0.5), cool = L.sample(L.builtinTable("moody-blue"), 0.5, 0.5, 0.5);
  assert.ok(warm[0] > warm[2], "golden hour warms grey");
  assert.ok(cool[2] > cool[0], "moody blue cools grey");
});

test(".cube files: 3D, 1D, domains, and a round trip through toCube", () => {
  const identity = L.bake((c) => c, 9, "Identity");
  const back = L.parseCube(L.toCube(identity));
  assert.equal(back.size, 9);
  assert.equal(back.title, "Identity");
  for (const c of [[0.13, 0.5, 0.97], [0, 1, 0.5], [0.77, 0.2, 0.31]]) assert.ok(near(L.sample(back, ...c), c, 1e-5));

  const cube = ["# comment", 'TITLE "Swap"', "LUT_3D_SIZE 2", "DOMAIN_MIN 0 0 0", "DOMAIN_MAX 1 1 1"];
  for (let b = 0; b < 2; b++) for (let g = 0; g < 2; g++) for (let r = 0; r < 2; r++) cube.push(`${b} ${g} ${r}`);   // swaps red and blue
  const swap = L.parseCube(cube.join("\r\n"));
  assert.ok(near(L.sample(swap, 0.9, 0.4, 0.1), [0.1, 0.4, 0.9], 1e-6));

  const oneD = L.parseCube("LUT_1D_SIZE 3\n0 0 0\n0.25 0.5 0.75\n1 1 1\n");
  assert.ok(near(L.sample(oneD, 0.5, 0.5, 0.5), [0.25, 0.5, 0.75], 1e-3));

  const wide = L.parseCube("LUT_3D_SIZE 2\nDOMAIN_MIN -0.5 -0.5 -0.5\nDOMAIN_MAX 1.5 1.5 1.5\n" + Array.from({ length: 8 }, (_, i) => `${i & 1} ${(i >> 1) & 1} ${(i >> 2) & 1}`).join("\n"));
  assert.ok(near(L.sample(wide, 0.5, 0.5, 0.5), [0.5, 0.5, 0.5], 1e-6), "the domain maps the input");
  assert.ok(L.toCube(wide).includes("DOMAIN_MIN -0.5 -0.5 -0.5"), "a non-default domain is written back");

  for (const [bad, why] of [
    ["hello", /not a \.cube line/],
    ["TITLE x\n", /no LUT_3D_SIZE/],
    ["LUT_3D_SIZE 2\n0 0 0\n", /has 8 rows, this file has 1/],
    ["LUT_3D_SIZE 99\n", /out of range/],
    ["LUT_3D_SIZE 2\nDOMAIN_MIN 1 1 1\nDOMAIN_MAX 0 0 0\n" + "0 0 0\n".repeat(8), /DOMAIN/],
  ]) assert.throws(() => L.parseCube(bad), why);
});

test("grade.lut is validated: a built-in id or a .cube under /library or /media, amount 0…1", () => {
  assert.deepEqual(Color.normalizeGrade({ lut: { id: "teal-orange", amount: 0.8 } }, true), { lut: { id: "teal-orange", amount: 0.8 } });
  assert.deepEqual(Color.normalizeGrade({ lut: { src: "/library/luts/My Look.cube" } }, true), { lut: { src: "/library/luts/My Look.cube" } });
  assert.deepEqual(Color.normalizeGrade({ lut: "sepia" }, true), { lut: { id: "sepia" } }, "a bare id is accepted");
  assert.equal(Color.normalizeGrade({ lut: { id: "sepia", amount: 0 } }), null, "amount 0 is no LUT");
  assert.deepEqual(Color.normalizeGrade({ lut: { id: "sepia", amount: 1 } }), { lut: { id: "sepia" } }, "amount 1 is the default");
  for (const [g, why] of [
    [{ lut: { id: "nope" } }, /not a built-in look/],
    [{ lut: { src: "/etc/passwd" } }, /src must be a \.cube file/],
    [{ lut: { src: "/media/../secret.cube" } }, /src must be a \.cube file/],
    [{ lut: { src: "https://example.com/a.cube" } }, /src must be a \.cube file/],
    [{ lut: { id: "sepia", src: "/media/a.cube" } }, /not both/],
    [{ lut: { id: "sepia", amount: "x" } }, /amount must be a number/],
    [{ lut: { id: "sepia", strength: 1 } }, /unknown key "strength"/],
    [{ layers: [{ lut: { id: "sepia" } }] }, /not on a layer/],
  ]) assert.throws(() => Color.normalizeGrade(g, true), why);
  assert.ok(!Color.isNeutral({ lut: { id: "sepia" } }));
  assert.equal(Color.summarizeGrade({ lut: { id: "teal-orange", amount: 0.8 } }), "lut(Teal & Orange 80%)");
  assert.equal(Color.withoutCurves({ lut: { id: "sepia" }, exposure: 1 }).lut, undefined, "pickers sample before the LUT");
});

test("mergeGrade: {lut:{amount}} keeps the look, an id or src picks another, null removes it", () => {
  const g = { lut: { id: "teal-orange", amount: 0.8 }, exposure: 0.2 };
  assert.deepEqual(Color.mergeGrade(g, { lut: { amount: 0.5 } }), { lut: { id: "teal-orange", amount: 0.5 }, exposure: 0.2 });
  assert.deepEqual(Color.mergeGrade(g, { lut: { id: "sepia" } }), { lut: { id: "sepia" }, exposure: 0.2 });
  assert.deepEqual(Color.mergeGrade(g, { lut: null }), { exposure: 0.2 });
});

test("the grade applies the LUT after its curves, mixed in by amount (CPU path = the shader's reference)", () => {
  const t = L.builtinTable("bw-classic");
  const px = [0.3, 0.6, 0.9];
  const full = Color.gradePixel(px, { lut: { id: "bw-classic" } });
  assert.ok(near(full, L.sample(t, ...px), 1e-6));
  const half = Color.gradePixel(px, { lut: { id: "bw-classic", amount: 0.5 } });
  assert.ok(near(half, px.map((v, i) => v + (full[i] - v) * 0.5), 1e-6));
  // after exposure: the LUT reads the corrected picture
  const ex = Color.gradePixel(px, { exposure: 0.5, lut: { id: "bw-classic" } });
  assert.ok(near(ex, L.sample(t, ...Color.gradePixel(px, { exposure: 0.5 })), 1e-6));
  // the CPU image path matches gradePixel
  const data = new Uint8ClampedArray([77, 153, 230, 255]);
  Color.gradeImageData(data, { lut: { id: "bw-classic" } });
  assert.ok(Math.abs(data[0] - Math.round(L.sample(t, 77 / 255, 153 / 255, 230 / 255)[0] * 255)) <= 1);
  // a .cube that isn't loaded yet draws without it; once loaded it applies
  const src = "/library/luts/Swap.cube";
  assert.ok(near(Color.gradePixel(px, { lut: { src } }), px, 1e-6));
  const swap = L.bake((c) => [c[2], c[1], c[0]], 5);
  L.setFile(src, swap);
  assert.ok(near(Color.gradePixel(px, { lut: { src } }), [0.9, 0.6, 0.3], 1e-6));
  assert.equal(L.fileState(src), "ready");
  assert.equal(L.fileState("/library/luts/Other.cube"), "missing");
  // the GPU pass gets the table and its amount
  const u = Color.gradePasses({ lut: { id: "sepia", amount: 0.25 } })[0];
  assert.equal(u.lut, L.builtinTable("sepia"));
  assert.equal(u.uLutAmt, 0.25);
  assert.match(Color.GRADE_FRAG, /uniform sampler3D uLut/);
});

test("agents: setGrade takes a LUT and an amount-only change; bad looks refuse the patch", () => {
  const doc = {
    name: "t", width: 1280, height: 720, fps: 30, revision: 1,
    media: [{ id: "m", name: "a.mp4", kind: "video", src: "/media/a.mp4", duration: 10 }],
    clips: [{ id: "c1", mediaId: "m", kind: "video", track: "V1", start: 0, in: 0, duration: 5, props: {} },
      { id: "c2", mediaId: "m", kind: "video", track: "V1", start: 5, in: 0, duration: 5, props: {} }],
  };
  let r = P.applyPatch(doc, [{ op: "setGrade", id: "c1", grade: { lut: { id: "teal-orange", amount: 0.7 }, exposure: 0.2 } }]);
  assert.match(r.notes.join(" "), /lut\(Teal & Orange 70%\)/);
  P.applyPatch(doc, [{ op: "setGrade", id: "c1", grade: { lut: { amount: 0.4 } } }]);
  assert.deepEqual(doc.clips[0].props.grade, { lut: { id: "teal-orange", amount: 0.4 }, exposure: 0.2 });
  assert.throws(() => P.applyPatch(doc, [{ op: "setGrade", id: "c1", grade: { lut: { id: "film-stock-x" } } }]), /not a built-in look/);
  assert.throws(() => P.applyPatch(doc, [{ op: "setGrade", id: "c2", grade: { lut: { amount: 0.5 } } }]), /needs an id/);
  assert.match(P.compactView(doc).text || String(P.compactView(doc)), /"lut":\{"id":"teal-orange","amount":0.4\}/);
});
