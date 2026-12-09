/* Wacko Editor — video effects in the Effects tab (the shaders are vfx.js).

   Tiles grouped Basic · 2D · 3D · Body. Each tile shows its effect on a little
   scene; hovering one plays it there and previews it on the program monitor over
   the selection. One click adds it to the selected clips (again takes it off);
   with nothing selected it lands on a new adjustment layer at the playhead. The
   effects on the selected clip are listed above the tiles with their strength,
   speed and colours. Body effects follow the person (the same AI cut-out as
   "AI bg remove"), so they go on video and picture clips. No innerHTML. */
(function () {
  "use strict";
  const W = self.WackoLibrary, Vfx = self.WackoVfx;
  if (!W || !Vfx) return;
  const { el, tile, targets, edit, addEffectLayer, refreshSoon } = W.kit;
  const TW = 224, TH = 126;
  const FX_KINDS = ["video", "image", "svg", "comp", "adjust"];
  const canHover = matchMedia("(hover: hover) and (pointer: fine)");
  const fxTargets = (def) => targets({ adjust: true }).filter((c) => (def && def.mask ? ["video", "image"] : FX_KINDS).includes(c.kind));
  const listOf = (c) => (c && Array.isArray(c.props.vfx) ? c.props.vfx : []);
  const has = (c, type) => listOf(c).some((e) => e.type === type);
  const GROUP_NOTE = {
    Basic: "Glow, flashes and film looks",
    "2D": "Distort, stylize and retro",
    "3D": "The picture turned in perspective",
    Body: "Follow the person — AI, loads once",
  };

  /* ── A little scene with a person, and the person's mask, for the tiles ── */
  let scene = null;
  function makeScene() {
    if (scene) return scene;
    const cv = document.createElement("canvas"), mk = document.createElement("canvas");
    cv.width = mk.width = TW; cv.height = mk.height = TH;
    const g = cv.getContext("2d"), m = mk.getContext("2d");
    const sky = g.createLinearGradient(0, 0, 0, TH);
    sky.addColorStop(0, "#2b2d6e"); sky.addColorStop(0.55, "#e0765c"); sky.addColorStop(1, "#f4c06b");
    g.fillStyle = sky; g.fillRect(0, 0, TW, TH);
    g.fillStyle = "#ffe29a"; g.beginPath(); g.arc(TW * 0.22, TH * 0.48, 15, 0, Math.PI * 2); g.fill();
    g.fillStyle = "#3d2a52"; g.beginPath(); g.moveTo(0, TH * 0.72);
    for (let x = 0; x <= TW; x += 8) g.lineTo(x, TH * 0.7 + Math.sin(x / 23) * 6);
    g.lineTo(TW, TH); g.lineTo(0, TH); g.fill();
    g.fillStyle = "#1f6f5c"; g.fillRect(0, TH * 0.86, TW, TH * 0.14);
    const person = (c, body, skin) => {
      c.fillStyle = body; c.beginPath(); c.roundRect(TW * 0.56, TH * 0.48, TW * 0.2, TH * 0.6, 18); c.fill();
      c.fillStyle = skin; c.beginPath(); c.arc(TW * 0.66, TH * 0.34, TH * 0.13, 0, Math.PI * 2); c.fill();
    };
    person(g, "#22a6b3", "#e9b48a");
    g.fillStyle = "#2b1a12"; g.beginPath(); g.arc(TW * 0.66, TH * 0.3, TH * 0.13, Math.PI, Math.PI * 2); g.fill();
    person(m, "#fff", "#fff");
    scene = { cv, mask: mk };
    return scene;
  }
  let runner = null;
  function paintThumb(cv, type, t) {
    const s = makeScene();
    runner = runner || Vfx.createRunner();
    const out = runner.run(s.cv, 0, 0, TW, TH, TW, TH, [{ type }], t, { canvas: s.mask, rect: [0, 0, 1, 1] });
    const g = cv.getContext("2d");
    g.clearRect(0, 0, TW, TH);
    g.drawImage(out || s.cv, 0, 0, TW, TH);
  }
  /* static thumbnails, painted a few per frame so the tab opens at once */
  const queue = [];
  let pumping = false;
  function pump() {
    pumping = true;
    const t0 = performance.now();
    while (queue.length && performance.now() - t0 < 10) { const [cv, type] = queue.shift(); if (cv.isConnected) paintThumb(cv, type, 0.35); }
    if (queue.length) requestAnimationFrame(pump); else pumping = false;
  }
  function thumb(def) {
    const cv = el("canvas", { class: "wk-lut-thumb", width: String(TW), height: String(TH) });
    queue.push([cv, def.id]);
    if (!pumping) requestAnimationFrame(pump);
    return cv;
  }
  /* hover: the effect plays on its tile, and previews on the monitor */
  let playing = null;
  function hoverOn(cv, def) {
    if (!canHover.matches || state.exporting) return;
    const list = fxTargets(def);
    runtime.vfxPreview = list.length ? { ids: new Set(list.map((c) => c.id)), fx: { type: def.id } } : def.mask ? null : { all: true, fx: { type: def.id } };
    noteActivity();
    const start = performance.now(), me = playing = {};
    const step = (now) => {
      if (playing !== me || !cv.isConnected) return;
      paintThumb(cv, def.id, 0.35 + (now - start) / 1000);
      requestAnimationFrame(step);
    };
    if (def.animated || def.group === "3D") requestAnimationFrame(step);
  }
  function hoverOff(cv, def) {
    playing = null;
    if (cv && cv.isConnected) paintThumb(cv, def.id, 0.35);
    if (runtime.vfxPreview) { runtime.vfxPreview = null; noteActivity(); }
  }
  addEventListener("blur", () => hoverOff(null));

  /* ── Applying ── */
  function applyFx(def) {
    hoverOff(null, def);
    const list = fxTargets(def);
    if (!list.length) {
      if (def.mask) {
        if (targets({ adjust: true }).length) toast(`${def.name} follows a person — select a video or picture clip`);
        else toast(`Select a video or picture with a person in it — ${def.name} follows them`);
        return;
      }
      addEffectLayer(`${def.name} effect`, { vfx: [{ type: def.id }] });
      return;
    }
    const off = list.every((c) => has(c, def.id));   // a second click takes it off
    edit(list, off ? `${def.name} removed` : def.name, (c) => {
      const cur = listOf(c).filter((e) => e.type !== def.id);
      if (!off) cur.push({ type: def.id });
      const next = Vfx.normalizeVfx(cur.slice(-Vfx.MAX));
      if (next) c.props.vfx = next; else delete c.props.vfx;
    });
    if (!off && def.mask) ensureBgSeg();
  }
  /* one undo step per slider gesture, like the other sliders in the tabs */
  function tweak(c, type, set, gesture) {
    if (isGroupLocked(c)) { toastLocked(); return false; }
    if (!gesture.on) { pushUndo(); gesture.on = true; }
    const list = listOf(c).map((e) => (e.type === type ? { ...e, ...set } : e));
    const next = Vfx.normalizeVfx(list);
    if (next) c.props.vfx = next; else delete c.props.vfx;
    inspPropGen++;
    scheduleSave();
    noteActivity();
    return true;
  }
  function onClipRows(c) {
    const box = el("div", { class: "wk-fx-on" });
    for (const e of listOf(c)) {
      const def = Vfx.effect(e.type);
      if (!def) continue;
      const gesture = { on: false };
      const done = () => { gesture.on = false; renderInspector(); };
      const amt = el("input", { type: "range", min: "0", max: "100", step: "1", value: String(Math.round((e.amount ?? def.amount) * 100)), "aria-label": `${def.name} strength` });
      amt.addEventListener("input", () => tweak(c, e.type, { amount: +amt.value / 100 }, gesture));
      amt.addEventListener("change", done);
      const parts = [el("span", { class: "wk-fx-name", text: def.name }), amt];
      if (def.speed != null) {
        const sp = el("input", { type: "range", min: "0", max: "400", step: "5", value: String(Math.round((e.speed ?? 1) * 100)), "aria-label": `${def.name} speed`, title: "Speed" });
        sp.addEventListener("input", () => tweak(c, e.type, { speed: +sp.value / 100 }, gesture));
        sp.addEventListener("change", done);
        parts.push(sp);
      }
      for (const k of ["color", "color2"]) {
        if (!def[k]) continue;
        const col = el("input", { type: "color", value: e[k] || def[k], "aria-label": `${def.name} ${k === "color" ? "colour" : "second colour"}` });
        col.addEventListener("input", () => tweak(c, e.type, { [k]: col.value }, gesture));
        col.addEventListener("change", done);
        parts.push(col);
      }
      parts.push(el("button", { type: "button", class: "btn tiny", title: `Remove ${def.name}`, "aria-label": `Remove ${def.name}`, onclick: () => applyFx(def) }, "×"));
      box.append(el("div", { class: "wk-fx-row" }, ...parts));
    }
    return box;
  }

  /** Fills the top of the Effects tab (wacko-library.js adds the classic effects below). */
  function render(root) {
    const sel = targets({ adjust: true }), first = sel.find((c) => FX_KINDS.includes(c.kind));
    queue.length = 0;
    root.append(el("div", { class: "wk-lib-head" }, el("b", { text: "Video effects" }),
      el("span", { text: sel.length ? "Click to add to the selected clips · again to take it off" : "Select clips, or click to add an effect layer" })));
    if (first && listOf(first).length) {
      root.append(el("div", { class: "wk-lib-note", text: `On ${first.name || "this clip"} (${listOf(first).length}/${Vfx.MAX}) — strength, speed, colour` }), onClipRows(first));
    }
    for (const group of Vfx.GROUPS) {
      root.append(el("div", { class: "wk-group-head" }, el("b", { text: group }), el("span", { text: GROUP_NOTE[group] || "" })));
      const grid = el("div", { class: "wk-grid" });
      for (const def of Vfx.EFFECTS.filter((d) => d.group === group)) {
        const cv = thumb(def);
        const on = sel.length > 0 && fxTargets(def).length > 0 && fxTargets(def).every((c) => has(c, def.id));
        const t = tile({ name: def.name, thumb: cv, active: on, title: def.mask ? `${def.name} — follows the person in a video or picture` : def.name, onApply: () => applyFx(def) });
        t.addEventListener("pointerenter", () => hoverOn(cv, def));
        t.addEventListener("pointerleave", () => hoverOff(cv, def));
        grid.append(t);
      }
      root.append(grid);
    }
  }
  self.WackoFx = Object.freeze({ render, applyFx, effects: Vfx.EFFECTS });
  refreshSoon(true);
})();
