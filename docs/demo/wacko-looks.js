/* Wacko Editor: Filters — colour looks (LUTs) in one click.

   · Bin rail tab "Filters": every built-in look from luts.js, grouped
     Cinematic · Warm · Cool · Dramatic · Vintage · Black & white · Creative,
     then the .cube files kept in library/luts ("My LUTs"). Each tile shows the
     look on the frame under the playhead (or a sample scene when there is
     none), and the monitor previews it while the pointer rests on the tile.
     A click puts it on the selected clips (a second click takes it off), or,
     with nothing selected, on a new filter layer over everything below it.
     Intensity sets how much of the look shows. Import .cube… keeps a LUT from
     any grading tool for every project.
   · The Color tab gets a LUT section: the same looks, an amount, import, and
     "Save .cube" to take a look to another tool.

   A look is `grade.lut` on the clip (color.js runs it on the GPU, luts.js
   holds the tables), so preview, export and an agent's setGrade all agree.
   Loaded after wacko-library.js. DOM nodes only, no innerHTML. */
(function () {
  "use strict";
  const W = self.WackoLibrary, L = self.WackoLuts, Color = self.WackoColor;
  if (!W || !W.kit || !L || !Color || typeof project === "undefined") return;
  const { el, tile, targets, edit, addEffectLayer, refreshSoon } = W.kit;

  const TW = 112, TH = 63;                 // thumbnail size (16:9)
  const lutOf = (c) => (c && c.props && c.props.grade && c.props.grade.lut) || null;
  const sameLut = (a, b) => !!(a && b && (a.id ? a.id === b.id : a.src === b.src));
  const lutKey = (l) => (l ? (l.id ? "id:" + l.id : "src:" + l.src) : "none");
  const fileName = (src) => decodeURIComponent(String(src).split("/").pop()).replace(/\.cube$/i, "");
  const lutName = (l) => (!l ? "None" : l.id ? (L.look(l.id) || { name: l.id }).name : l.name || fileName(l.src));
  /** The clips a filter goes on: the selection, those a grade can go on. */
  const gradables = () => targets({ adjust: true }).filter((c) => isGradable(c));
  const canHover = matchMedia("(hover: hover) and (pointer: fine)");

  /* ── My LUTs: the .cube files in library/luts ── */
  const mine = { list: [], at: 0, busy: null };
  function refreshMine(force) {
    if (mine.busy || (!force && performance.now() - mine.at < 3000)) return mine.busy || Promise.resolve(false);
    mine.busy = fetch("/api/library?dir=luts").then((r) => (r.ok ? r.json() : []))
      .then((items) => {
        const list = (Array.isArray(items) ? items : []).filter((f) => /\.cube$/i.test(f.name))
          .map((f) => ({ src: f.src, name: f.name.replace(/\.cube$/i, "") }))
          .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
        const changed = JSON.stringify(list) !== JSON.stringify(mine.list);
        mine.list = list;
        return changed;
      })
      .catch(() => false)
      .finally(() => { mine.at = performance.now(); mine.busy = null; });
    return mine.busy;
  }

  /* ── Applying ── */
  function writeLut(c, lut) {
    const next = Color.mergeGrade(c.props.grade, { lut });
    if (next) c.props.grade = next; else delete c.props.grade;
  }
  /** Put `lut` ({id} or {src}; null = none) on the selection, or on a new filter layer. */
  function applyLut(lut) {
    previewOff();
    const list = gradables(), name = lutName(lut);
    if (!list.length) {
      if (!lut) { toast("Select a clip to take its filter off"); return; }
      addEffectLayer(`${name} filter`, { grade: { lut: { ...lut } } });
      return;
    }
    const off = !lut || list.every((c) => sameLut(lutOf(c), lut));   // a second click takes it off
    if (off && !list.some((c) => lutOf(c))) { toast("No filter on the selected clips"); return; }
    edit(list, off ? "Filter removed" : `${name} filter`, (c) => {
      const cur = lutOf(c);   // switching looks keeps the intensity the clip had
      writeLut(c, off ? null : { ...lut, ...(cur && cur.amount != null ? { amount: cur.amount } : {}) });
    });
  }

  /* ── Previewing on the monitor while a tile is hovered ── */
  function previewOn(lut) {
    if (!canHover.matches || state.exporting) return;
    const list = gradables();
    runtime.lookPreview = list.length ? { ids: new Set(list.map((c) => c.id)), lut } : { all: true, lut };
    if (lut && lut.src) loadLutFile(lut.src);
    noteActivity();
  }
  function previewOff() {
    if (!runtime.lookPreview) return;
    runtime.lookPreview = null;
    noteActivity();
  }

  /* ── Thumbnails: the look run over a small picture, a few per frame ── */
  let scene = null;
  /** A little landscape with a person in it: sky, sun, hills, a field, skin. */
  function sampleScene() {
    if (scene) return scene;
    const cv = document.createElement("canvas");
    cv.width = TW; cv.height = TH;
    const g = cv.getContext("2d", { willReadFrequently: true });
    let gr = g.createLinearGradient(0, 0, 0, TH * 0.7);
    gr.addColorStop(0, "#2f6fc4"); gr.addColorStop(1, "#bfe0f7");
    g.fillStyle = gr; g.fillRect(0, 0, TW, TH);
    gr = g.createRadialGradient(TW * 0.8, TH * 0.26, 1, TW * 0.8, TH * 0.26, TH * 0.5);
    gr.addColorStop(0, "rgba(255,248,222,1)"); gr.addColorStop(0.16, "rgba(255,224,150,.95)"); gr.addColorStop(1, "rgba(255,190,110,0)");
    g.fillStyle = gr; g.fillRect(0, 0, TW, TH);
    const ridge = (y0, amp, fill, seed) => {
      g.beginPath(); g.moveTo(0, TH);
      for (let x = 0; x <= TW; x += 4) g.lineTo(x, y0 - amp * (0.6 * Math.sin(x / 13 + seed) + 0.4 * Math.sin(x / 5.3 + seed * 2)));
      g.lineTo(TW, TH); g.closePath(); g.fillStyle = fill; g.fill();
    };
    ridge(TH * 0.56, 5, "#7c93ad", 1);
    gr = g.createLinearGradient(0, TH * 0.6, 0, TH); gr.addColorStop(0, "#5f9a3c"); gr.addColorStop(1, "#2c5a22");
    ridge(TH * 0.68, 3, gr, 4);
    gr = g.createLinearGradient(0, TH * 0.82, 0, TH); gr.addColorStop(0, "#d2ad55"); gr.addColorStop(1, "#9a7330");
    g.fillStyle = gr; g.fillRect(0, TH * 0.84, TW, TH * 0.16);
    // a person: red top, skin with a lit and a shaded side, dark hair
    g.fillStyle = "#b8322f"; g.beginPath(); g.ellipse(TW * 0.3, TH * 1.02, TH * 0.24, TH * 0.3, 0, Math.PI, 0); g.fill();
    gr = g.createLinearGradient(TW * 0.3 - 10, 0, TW * 0.3 + 10, 0); gr.addColorStop(0, "#f1c3a2"); gr.addColorStop(1, "#a8735a");
    g.fillStyle = gr; g.beginPath(); g.ellipse(TW * 0.3, TH * 0.56, TH * 0.13, TH * 0.16, 0, 0, Math.PI * 2); g.fill();
    g.fillStyle = "#2a1d18"; g.beginPath(); g.ellipse(TW * 0.3, TH * 0.47, TH * 0.14, TH * 0.08, 0, Math.PI, 0); g.fill();
    scene = g.getImageData(0, 0, TW, TH);
    return scene;
  }
  /** The frame under the playhead, without the selection's own look (so a tile
   *  never shows two looks at once); the sample scene when nothing is on screen. */
  function grabFrame() {
    let onScreen = false;
    try { onScreen = !isSourceMode() && visibleClipsAt(state.time).some((c) => c.kind !== "audio" && c.kind !== "adjust"); } catch { }
    if (!onScreen) return { data: sampleScene(), key: "scene" };
    const first = gradables()[0], cur = lutOf(first);
    const cv = document.createElement("canvas");
    cv.width = TW; cv.height = TH;
    const g = cv.getContext("2d", { willReadFrequently: true });
    try {
      if (cur) {
        runtime.gradeOverride = { id: first.id, grade: Color.mergeGrade(first.props.grade, { lut: null }) };
        runtime.sampling = true;
        drawFrame(state.time);
      }
      const pv = els.preview, k = Math.max(TW / pv.width, TH / pv.height), dw = pv.width * k, dh = pv.height * k;
      g.drawImage(pv, (TW - dw) / 2, (TH - dh) / 2, dw, dh);
      return { data: g.getImageData(0, 0, TW, TH), key: `${state.time.toFixed(2)}|${project.revision}|${first ? first.id : ""}` };
    } catch { return { data: sampleScene(), key: "scene" }; }
    finally {
      if (cur) { runtime.gradeOverride = null; runtime.sampling = false; drawFrame(state.time); }
    }
  }
  let source = null;   // {data: ImageData, key}
  const painted = new Map();   // look key → ImageData, for source.key
  const queue = [];
  let pumping = false;
  function paintLater(cv, lut) {
    queue.push({ cv, lut });
    if (!pumping) { pumping = true; setTimeout(pump, 0); }
  }
  function pump() {
    const t0 = performance.now();
    while (queue.length && performance.now() - t0 < 10) {
      const job = queue.shift();
      if (job.cv.isConnected) paint(job);
    }
    if (queue.length) setTimeout(pump, 16); else pumping = false;
  }
  function paint({ cv, lut }) {
    const g = cv.getContext("2d");
    const k = lutKey(lut);
    let img = painted.get(k);
    if (!img) {
      if (!lut) img = source.data;
      else {
        const t = L.tableFor(lut);
        if (!t) {   // a .cube file still on its way: paint it when it lands
          if (lut.src && L.fileState(lut.src) !== "error") loadLutFile(lut.src).then(() => { if (cv.isConnected && L.tableFor(lut)) paintLater(cv, lut); });
          return;
        }
        const s = source.data.data;
        img = new ImageData(TW, TH);
        const d = img.data, o = [0, 0, 0];
        for (let i = 0; i < s.length; i += 4) {
          L.sample(t, s[i] / 255, s[i + 1] / 255, s[i + 2] / 255, o);
          d[i] = o[0] * 255 + 0.5; d[i + 1] = o[1] * 255 + 0.5; d[i + 2] = o[2] * 255 + 0.5; d[i + 3] = 255;
        }
      }
      painted.set(k, img);
    }
    g.putImageData(img, 0, 0);
  }
  function thumb(lut) {
    const cv = el("canvas", { class: "wk-lut-thumb", width: TW, height: TH, "aria-hidden": "true" });
    const k = lutKey(lut);
    if (painted.has(k)) cv.getContext("2d").putImageData(painted.get(k), 0, 0);
    else paintLater(cv, lut);
    return cv;
  }

  /* ── Import a .cube ── */
  const picker = el("input", { type: "file", accept: ".cube", multiple: true, hidden: true, "aria-hidden": "true", tabindex: "-1" });
  document.body.append(picker);
  let onImported = null;
  function importCube(then) {
    onImported = then;
    picker.value = "";
    picker.click();
  }
  picker.addEventListener("change", async () => {
    const files = [...picker.files];
    if (!files.length) return;
    let first = null;
    for (const f of files) {
      if (f.size > 16 * 1024 * 1024) { toast(`${f.name} is larger than 16 MB — not a LUT this editor can read`); continue; }
      try {
        const r = await fetch("/api/luts?name=" + encodeURIComponent(f.name), { method: "POST", headers: { "Content-Type": "text/plain" }, body: f });
        const j = await r.json().catch(() => ({}));
        if (!r.ok) { toast(`${f.name}: ${j.error || "could not be imported"}`); continue; }
        first = first || { src: j.src, name: j.name.replace(/\.cube$/i, "") };
      } catch (err) { toast(`${f.name}: ${err.message || err}`); }
    }
    await refreshMine(true);
    if (!first) return;
    toast(files.length > 1 ? `${files.length} LUTs imported — in My LUTs` : `${first.name} imported — in My LUTs`);
    const fn = onImported;
    onImported = null;
    if (fn) fn({ src: first.src }); else applyLut({ src: first.src });
    if (state.binTab === "filters") W.renderBinTab("filters", document.getElementById("libList"));
  });

  /* ── Intensity ── */
  function intensityRow(list) {
    const withLut = list.filter((c) => lutOf(c));
    const cur = withLut[0] ? lutOf(withLut[0]) : null;
    const pct = cur ? Math.round((cur.amount == null ? 1 : cur.amount) * 100) : 100;
    const range = el("input", { type: "range", min: "1", max: "100", step: "1", value: String(pct), "aria-label": "Filter intensity", disabled: !cur });
    const val = el("span", { class: "wk-dur-val", text: cur ? pct + "%" : "—" });
    let gesture = false;
    range.addEventListener("input", () => {
      const v = +range.value / 100;
      const now = gradables().filter((c) => lutOf(c));
      if (!now.length) return;
      if (now.some((c) => isGroupLocked(c))) { toastLocked(); return; }
      if (!gesture) { pushUndo(); gesture = true; }
      for (const c of now) writeLut(c, { amount: v });
      val.textContent = range.value + "%";
      inspPropGen++;
      scheduleSave();
      noteActivity();
    });
    range.addEventListener("change", () => { gesture = false; renderInspector(); });
    return el("div", { class: "wk-dur", title: cur ? "How much of the look shows" : "Put a filter on the selected clips first" },
      el("span", { class: "wk-dur-label", text: "Intensity" }), range, val);
  }

  /* ── The Filters tab ── */
  function renderFilters(root) {
    previewOff();
    const list = gradables(), first = list[0], cur = lutOf(first);
    const src = grabFrame();
    if (!source || source.key !== src.key) { source = src; painted.clear(); }
    queue.length = 0;

    const importBtn = el("button", { type: "button", class: "btn tiny", title: "Keep a .cube LUT from any grading tool in My LUTs, for every project", onclick: () => importCube(null) }, "Import .cube…");
    root.append(
      el("div", { class: "wk-lib-head" }, el("b", { text: "Filters" }),
        el("span", { text: first ? "Click to apply to the selected clips · again to take it off" : "Select clips, or click to add a filter layer" })),
      intensityRow(list),
      el("div", { class: "wk-lib-tools" }, importBtn,
        el("span", { class: "wk-lib-note", text: cur ? `On this clip: ${lutName(cur)}` : `${L.LOOKS.length} looks` })));

    const grid = (items) => {
      const g = el("div", { class: "wk-grid wk-lut-grid" });
      for (const it of items) {
        const on = it.lut ? sameLut(cur, it.lut) : !!first && !cur;
        const t = tile({ name: it.name, thumb: thumb(it.lut), active: on, title: it.title || `${it.name} — click to apply`, onApply: () => applyLut(it.lut) });
        t.addEventListener("pointerenter", () => previewOn(it.lut));
        t.addEventListener("pointerleave", previewOff);
        g.append(t);
      }
      g.addEventListener("pointerleave", previewOff);
      return g;
    };
    root.append(grid([{ name: "None", lut: null, title: "No filter — click to take the look off the selected clips" }]));
    for (const group of L.GROUPS) {
      root.append(el("div", { class: "wk-group-head", text: group }),
        grid(L.LOOKS.filter((l) => l.group === group).map((l) => ({ name: l.name, lut: { id: l.id } }))));
    }
    root.append(el("div", { class: "wk-group-head", text: "My LUTs" }));
    if (mine.list.length) root.append(grid(mine.list.map((f) => ({ name: f.name, lut: { src: f.src }, title: `${f.name}.cube — click to apply` }))));
    else root.append(el("p", { class: "wk-lib-empty", text: "Import a .cube LUT from Resolve, Premiere or any grading tool, or drop one into library/luts. It appears here for every project." }));
    refreshMine(false).then((changed) => {
      if (changed && state.binTab === "filters") W.renderBinTab("filters", document.getElementById("libList"));
    });
  }
  W.addBinTab("filters", renderFilters, (c) => JSON.stringify(lutOf(c)));
  // leaving the tab (or the window) never leaves a preview behind
  document.getElementById("binTabs")?.addEventListener("click", previewOff);
  window.addEventListener("blur", previewOff);

  /* ── The Color tab's LUT section ── */
  function colorRow(c) {
    const lut = lutOf(c), locked = isGroupLocked(c);
    const sel = el("select", { "aria-label": "LUT", disabled: locked });
    sel.append(el("option", { value: "none", text: "None" }));
    for (const group of L.GROUPS) {
      const og = el("optgroup", { label: group });
      for (const l of L.LOOKS.filter((x) => x.group === group)) og.append(el("option", { value: "id:" + l.id, text: l.name }));
      sel.append(og);
    }
    const files = mine.list.slice();
    if (lut && lut.src && !files.some((f) => f.src === lut.src)) files.push({ src: lut.src, name: lut.name || fileName(lut.src) });
    if (files.length) {
      const og = el("optgroup", { label: "My LUTs" });
      for (const f of files) og.append(el("option", { value: "src:" + f.src, text: f.name }));
      sel.append(og);
    }
    sel.value = lutKey(lut);
    const pct = lut ? Math.round((lut.amount == null ? 1 : lut.amount) * 100) : 100;
    const range = el("input", { type: "range", min: "1", max: "100", step: "1", value: String(pct), disabled: !lut || locked, "aria-label": "LUT amount" });
    const num = el("input", { type: "number", class: "cp-num", min: "1", max: "100", step: "1", value: String(pct), disabled: !lut || locked, "aria-label": "LUT amount, percent" });
    const state0 = lut && lut.src ? L.fileState(lut.src) : "ready";
    const note = state0 === "error" ? el("div", { class: "wk-lut-warn", text: "This .cube file can't be read (moved, or not a LUT) — the clip shows without it." }) : null;

    const set = (next, gesture) => {
      if (isGroupLocked(c)) { toastLocked(); return false; }
      if (!gesture) pushUndo();
      writeLut(c, next);
      colorState.sig = colorPageSig(c);
      inspPropGen++;
      scheduleSave();
      noteActivity();
      return true;
    };
    sel.addEventListener("change", () => {
      const v = sel.value, cur = lutOf(c);
      const next = v === "none" ? null : v.startsWith("id:") ? { id: v.slice(3) } : { src: v.slice(4) };
      if (next && cur && cur.amount != null) next.amount = cur.amount;
      if (set(next, false)) { renderColorPage(true); refreshSoon(true); }
    });
    let gesture = false;
    const onAmount = (v) => {
      v = Math.max(1, Math.min(100, Math.round(+v || 0)));
      if (!lutOf(c)) return;
      if (set({ amount: v / 100 }, gesture)) { gesture = true; range.value = String(v); num.value = String(v); }
    };
    range.addEventListener("input", () => onAmount(range.value));
    range.addEventListener("change", () => { gesture = false; refreshSoon(true); });
    num.addEventListener("change", () => { gesture = false; onAmount(num.value); gesture = false; refreshSoon(true); });

    const saveBtn = el("button", { type: "button", class: "btn tiny", disabled: !lut || !L.tableFor(lut), title: "Download this look as a .cube file for Resolve, Premiere or any grading tool" }, "Save .cube");
    saveBtn.addEventListener("click", () => {
      const l = lutOf(c), t = l && L.tableFor(l);
      if (!t) return;
      const name = lutName(l);
      const a = el("a", { href: URL.createObjectURL(new Blob([L.toCube(t, name)], { type: "text/plain" })), download: `${name.replace(/[^\w &.-]+/g, "_")}.cube` });
      document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    });
    const impBtn = el("button", { type: "button", class: "btn tiny", disabled: locked, title: "Import a .cube LUT and put it on this clip" }, "Import .cube…");
    impBtn.addEventListener("click", () => importCube((l) => {
      const cc = getClip(c.id);
      if (!cc || !set(l, false)) return;
      renderColorPage(true); refreshSoon(true);
    }));
    return el("div", { class: "insp-section wk-lut-row", "data-clip": c.id },
      el("h3", { text: "LUT · look" }),
      el("div", { class: "insp-row cp-row" }, el("label", { class: "cp-label", text: "Look" }), sel),
      el("div", { class: "insp-row cp-row" }, el("label", { class: "cp-label", text: "Amount", title: "Double-click: 100%", ondblclick: () => { if (lutOf(c)) { gesture = false; onAmount(100); gesture = false; } } }), range, num),
      note,
      el("div", { class: "cp-head cp-tools wk-lut-tools" }, impBtn, saveBtn,
        el("span", { class: "wk-lut-hint", text: "After the grade and curves · whole clip" })));
  }
  function syncColorRow() {
    const root = els.colorPage;
    if (!root) return;
    const c = getClip(state.selId);
    const old = root.querySelector(".wk-lut-row");
    if (!isGradable(c) || !root.querySelector(".cp-tools")) { if (old) old.remove(); return; }
    // the amount is left out: a drag on its slider must not rebuild the row under the pointer
    const sig = JSON.stringify([c.id, lutKey(lutOf(c)), isGroupLocked(c), mine.list.length, lutOf(c) && lutOf(c).src ? L.fileState(lutOf(c).src) : ""]);
    if (old && old.dataset.sig === sig) {
      const l = lutOf(c), pct = String(Math.round((l && l.amount != null ? l.amount : 1) * 100));
      for (const inp of old.querySelectorAll("input")) if (document.activeElement !== inp && inp.value !== pct) inp.value = pct;
      return;
    }
    const row = colorRow(c);
    row.dataset.sig = sig;
    if (old) old.replaceWith(row);
    else root.querySelector(".cp-tools").after(row);   // a clip's look, above the grade layers
  }
  if (typeof window.renderColorPage === "function") {
    const orig = window.renderColorPage;
    window.renderColorPage = function () {
      const r = orig.apply(this, arguments);
      try { syncColorRow(); } catch (err) { console.warn("[Wacko] LUT row:", err); }
      return r;
    };
    refreshMine(true).then(() => { try { syncColorRow(); } catch { } });
  }

  self.WackoLooks = Object.freeze({ applyLut, refreshMine, looks: L.LOOKS });
})();
