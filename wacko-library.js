/* Wacko Editor: the one-click libraries (CapCut-style).

   · Bin rail tabs Text, Effects and Transitions: grids of tiles that preview on
     hover and add or apply in one click.
   · The Animate side tab: In / Out / Combo / Emphasis / Loop / Camera motions
     from templates.js, a duration control, and "describe a motion"
     (WackoTemplates.motionFromPrompt).

   Loaded after app.js, whose globals it uses (project, state, pushUndo, …).
   Every edit is one undo step and respects locks, exactly like the
   Inspector's own controls. Builds its UI with DOM nodes only. */
(function () {
  "use strict";
  const T = self.WackoTemplates;
  if (!T || typeof project === "undefined" || typeof state === "undefined") return;

  const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)");
  const KEYS = { cat: "wacko-editor.animCat", transLen: "wacko-editor.transLen" };
  const store = {
    get(k) { try { return localStorage.getItem(k); } catch { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch { } },
  };
  const NS = "http://www.w3.org/2000/svg";

  function el(tag, attrs = {}, ...kids) {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (v == null || v === false) continue;
      if (k === "class") n.className = v;
      else if (k === "text") n.textContent = v;
      else if (k === "style") n.style.cssText = v;
      else if (k.startsWith("on")) n.addEventListener(k.slice(2), v);
      else n.setAttribute(k, v === true ? "" : v);
    }
    for (const kid of kids.flat()) if (kid != null && kid !== false) n.append(kid);
    return n;
  }
  function icon(paths, size = 14) {
    const s = document.createElementNS(NS, "svg");
    for (const [k, v] of Object.entries({ viewBox: "0 0 16 16", width: size, height: size, "aria-hidden": "true", fill: "none", stroke: "currentColor", "stroke-width": "1.5", "stroke-linecap": "round", "stroke-linejoin": "round" })) s.setAttribute(k, v);
    for (const d of [].concat(paths)) { const p = document.createElementNS(NS, "path"); p.setAttribute("d", d); s.append(p); }
    return s;
  }
  const human = (s) => String(s || "").replace(/-/g, " ").replace(/^./, (c) => c.toUpperCase());
  const secs = (v) => (v >= 1 ? v.toFixed(1) : v.toFixed(2).replace(/0$/, "")) + " s";

  /* ── Targets ── */
  /** The clips a one-click motion or effect goes on: the selection, visual clips only. */
  function targets({ adjust = false } = {}) {
    const ok = (c) => c && (isVisualClip(c) || (adjust && c.kind === "adjust"));
    const sel = selectedClips().filter(ok);
    if (sel.length) return sel;
    const c = getClip(state.selId);
    return ok(c) ? [c] : [];
  }
  function nudgeTimeline() {
    const tl = document.getElementById("timelinePanel");
    if (!tl || reduceMotion.matches) return;
    tl.classList.remove("wk-nudge"); void tl.offsetWidth; tl.classList.add("wk-nudge");
  }
  /** Run an edit on `list` as one undo step. */
  function edit(list, label, fn) {
    if (!list.length) { toast("Select a clip on the timeline first, then one click applies it"); nudgeTimeline(); return false; }
    if (list.some((c) => isGroupLocked(c))) { toastLocked(); return false; }
    pushUndo();
    for (const c of list) fn(c);
    inspPropGen++;
    state.dirtyTimeline = true;
    scheduleSave();
    toast(`${label} → ${list.length === 1 ? (list[0].name || "clip") : list.length + " clips"} · ${navigator.platform.includes("Mac") ? "⌘" : "Ctrl+"}Z undoes it`);
    renderInspector();
    refreshSoon(true);
    return true;
  }
  const overlaps = (track, a, b) => project.clips.some((c) => c.track === track && c.start < b - 1e-6 && clipEnd(c) > a + 1e-6);
  const videoIds = () => TRACKS.filter((t) => t.kind === "video").map((t) => t.id).sort((x, y) => parseInt(x.slice(1), 10) - parseInt(y.slice(1), 10));
  /** A free, unlocked video lane above V1 for [a, b] (lowest first, or highest with top:true); adds one when every lane is taken. */
  function freeLane(a, b, { top = false } = {}) {
    const ids = videoIds().filter((id) => id !== "V1");
    const order = top ? ids.reverse() : ids;
    const id = order.find((x) => !isTrackLocked(x) && !overlaps(x, a, b));
    if (id) return id;
    // a lane added for a one-click item keeps the timeline the height the user left it (the +V button grows it to fit)
    const panel = document.getElementById("timelinePanel"), was = panel && panel.getBoundingClientRect().height;
    const saved = localStorage.getItem(TL_H_KEY);
    const t = addTimelineTrack("video");   // returns the new track (null at the track limit)
    if (t && was) {
      setTimelineHeight(was);
      if (saved == null) localStorage.removeItem(TL_H_KEY); else localStorage.setItem(TL_H_KEY, saved);
    }
    return t ? t.id : null;
  }

  /* ── Live previews: a preset's keys played on a tile with the Web Animations API ── */
  const EASE = {
    linear: (u) => u, "ease-in": (u) => u * u, "ease-out": (u) => 1 - (1 - u) * (1 - u),
    "ease-in-out": (u) => (u < 0.5 ? 2 * u * u : 1 - 2 * (1 - u) * (1 - u)),
  };
  function valueAt(list, t) {
    if (!list || !list.length) return null;
    if (t <= list[0].t) return list[0].v;
    for (let i = 1; i < list.length; i++) {
      const a = list[i - 1], b = list[i];
      if (t <= b.t) { const u = b.t - a.t > 1e-6 ? (t - a.t) / (b.t - a.t) : 1; return a.v + (b.v - a.v) * (EASE[b.ease] || EASE["ease-in-out"])(u); }
    }
    return list[list.length - 1].v;
  }
  const shift = (keys, f) => Object.fromEntries(Object.entries(keys).map(([ch, l]) => [ch, l.map((x) => ({ ...x, t: f(x.t) }))]));
  /** A preset (or a combo) laid out on a preview clock: {D seconds, keys}. */
  function layout(item) {
    const parts = item.parts ? item.parts.map((id) => T.findPreset(id)).filter(Boolean) : [item];
    const timed = parts.some((p) => p.anchor !== "whole");
    const D = item.parts ? 2.8 : timed ? Math.max(1.5, item.length + 1) : 2.6;
    const keys = {};
    for (const p of parts) {
      let k;
      if (p.anchor === "whole") k = p.gen ? p.gen(D) : shift(p.keys, (t) => t * D);
      else {
        const L = p.length, w0 = p.anchor === "in" ? 0.3 : p.anchor === "out" ? D - 0.3 - L : (D - L) / 2;
        k = shift(p.keys, (t) => w0 + t);
      }
      for (const [ch, l] of Object.entries(k)) keys[ch] = [...(keys[ch] || []), ...l].sort((a, b) => a.t - b.t);
    }
    return { D, keys };
  }
  function frames({ D, keys }, camera) {
    const N = Math.max(16, Math.round(D * 30)), f = camera ? 0.2 : 0.11, out = [];
    for (let i = 0; i <= N; i++) {
      const t = (i / N) * D;
      const v = (ch, rest) => { const x = valueAt(keys[ch], t); return x == null ? rest : x; };
      let x = v("x", 0) * f, y = v("y", 0) * f;
      const shake = v("shake", 0);
      if (shake) { x += Math.sin(t * 57) * shake * 0.14; y += Math.cos(t * 43) * shake * 0.14; }
      const s = v("scale", 1), r = v("rotation", 0), o = Math.max(0, Math.min(1, v("opacity", 1)));
      const blur = Math.max(0, v("blur", 0)) * 0.12, bright = Math.max(0, 1 + v("brightness", 0) / 100), rgb = v("rgbSplit", 0) * 0.12;
      const vis = Math.max(0, Math.min(100, 100 + v("trimEnd", 0)));
      out.push({
        offset: i / N,
        transform: `translate(${x.toFixed(2)}px, ${y.toFixed(2)}px) rotate(${r.toFixed(2)}deg) scale(${s.toFixed(4)})`,
        opacity: o.toFixed(3),
        filter: `blur(${blur.toFixed(2)}px) brightness(${bright.toFixed(3)}) drop-shadow(${rgb.toFixed(2)}px 0 0 rgba(255,40,90,.85)) drop-shadow(${(-rgb).toFixed(2)}px 0 0 rgba(0,220,255,.85))`,
        clipPath: `inset(0 ${(100 - vis).toFixed(1)}% 0 0)`,
      });
    }
    return out;
  }
  /** Play `make()`'s animation on `subject` while `tile` is hovered or focused. */
  function hoverPlay(tile, subject, make) {
    let anim = null;
    const start = () => {
      if (anim) return;
      const a = make();
      if (!a) return;
      anim = subject.animate(a.frames, { duration: a.ms, iterations: reduceMotion.matches ? 1 : Infinity, easing: "linear" });
    };
    const stop = () => { if (anim) { anim.cancel(); anim = null; } };
    tile.addEventListener("pointerenter", start);
    tile.addEventListener("pointerleave", stop);
    tile.addEventListener("focus", start);
    tile.addEventListener("blur", stop);
  }
  function tile({ name, sub, thumb, active, title, onApply }) {
    const t = el("button", { type: "button", class: "wk-tile" + (active ? " on" : ""), title: title || name, "aria-pressed": active ? "true" : "false", onclick: onApply },
      el("span", { class: "wk-tile-thumb" }, thumb, el("span", { class: "wk-tile-add", "aria-hidden": "true" }, active ? "✓" : "+")),
      el("span", { class: "wk-tile-name", text: name }),
      sub ? el("span", { class: "wk-tile-sub", text: sub }) : null);
    return t;
  }
  const scene = () => el("span", { class: "wk-scene" }, el("span", { class: "wk-sun" }), el("span", { class: "wk-hill" }));
  const card = () => el("span", { class: "wk-card" }, el("span", { class: "wk-card-bar" }), el("span", { class: "wk-card-bar short" }));
  function motionThumb(item, isCamera) {
    const subject = isCamera ? scene() : card();
    const stage = el("span", { class: "wk-stage" + (isCamera ? " camera" : "") }, subject);
    return { stage, subject, make: () => { const l = layout(item); return { frames: frames(l, isCamera), ms: l.D * 1000 }; } };
  }

  /* ═════════════ ANIMATE (side tab) ═════════════ */
  const CATS = [["in", "In"], ["out", "Out"], ["combo", "Combo"], ["at", "Emphasis"], ["whole", "Loop"], ["camera", "Camera"]];
  const anim = { cat: CATS.some(([k]) => k === store.get(KEYS.cat)) ? store.get(KEYS.cat) : "in", len: null, prompt: "" };
  /** This session's one-click motions, per clip id and part of the clip: the channels and the window each one keyed, so a new pick replaces the old one. */
  const applied = new Map();
  const SLOTS = ["in", "out", "whole"];
  const EPS = 1e-4;
  /** The window a motion in `slot` covers on clip `c` today ([0, L] for an entrance, the last L seconds for an exit, all of it for a loop). */
  const windowOf = (c, slot, L) => (slot === "in" ? [0, Math.min(L, c.duration)] : slot === "out" ? [Math.max(0, c.duration - L), c.duration] : [-Infinity, Infinity]);
  function fingerprint(c, rec) {
    const [w0, w1] = windowOf(c, rec.slot, rec.L);
    return rec.chans.map((ch) => ch + "=" + ((c.keyframes || {})[ch] || []).filter((x) => x.t >= w0 - EPS && x.t <= w1 + EPS).map((x) => x.t + ":" + x.v).join(",")).join(";");
  }
  /** Is a recorded motion still on the clip as it was put there (undo, a reload or a hand edit may have changed it)? */
  const live = (c, rec) => !!rec && !!c.keyframes && fingerprint(c, rec) === rec.fp;
  /** Take a recorded motion off: an entrance or exit clears its window on its channels; a loop clears its channels only while they are still its own. */
  function removeRecorded(c, rec) {
    if (!rec || !c.keyframes) return;
    if (rec.slot === "whole" && !live(c, rec)) return;
    const [w0, w1] = windowOf(c, rec.slot, rec.L);
    for (const ch of rec.chans) {
      const keep = (c.keyframes[ch] || []).filter((x) => x.t < w0 - EPS || x.t > w1 + EPS);
      if (keep.length) c.keyframes[ch] = keep; else delete c.keyframes[ch];
    }
  }
  const ORDER = { whole: 0, at: 1, in: 2, out: 3 };
  /** Put several presets on a clip as one pick: every part of the clip they replace is cleared first,
      so one pick's clean-up never cuts into another's keys; loops go first, entrances and exits settle on top. */
  function applyPicks(c, picks) {
    const rec = applied.get(c.id) || {};
    for (const { preset } of picks) if (SLOTS.includes(preset.anchor) && rec[preset.anchor]) { removeRecorded(c, rec[preset.anchor]); delete rec[preset.anchor]; }
    delete rec.combo;
    for (const { preset: p, opts } of [...picks].sort((a, b) => ORDER[a.preset.anchor] - ORDER[b.preset.anchor])) {
      const chans = T.applyPreset(c, p, opts);
      if (!SLOTS.includes(p.anchor)) continue;
      const L = p.anchor === "whole" ? Infinity : Math.min(c.duration, opts.length > 0 ? opts.length : p.length);
      rec[p.anchor] = { id: p.id, slot: p.anchor, chans, L, length: opts.length || null };
    }
    // fingerprints last: a later part may have re-keyed an earlier part's channel
    for (const s of SLOTS) if (rec[s] && picks.some((x) => x.preset.anchor === s)) rec[s].fp = fingerprint(c, rec[s]);
    applied.set(c.id, rec);
    return rec;
  }
  const partsOf = (combo) => combo.parts.map((id) => T.findPreset(id)).filter(Boolean);
  function applyItem(c, item, length) {
    const timed = (p) => (p.anchor === "in" || p.anchor === "out") && length ? { length } : {};
    if (item.parts) applyPicks(c, partsOf(item).map((p) => ({ preset: p, opts: timed(p) }))).combo = item.id;
    else applyPicks(c, [{ preset: item, opts: { ...(length ? { length } : {}), at: state.time - c.start } }]);
  }
  function isActive(c, item) {
    const rec = c && applied.get(c.id);
    if (!rec) return false;
    if (item.parts) return rec.combo === item.id && partsOf(item).every((p) => !SLOTS.includes(p.anchor) || (rec[p.anchor] && rec[p.anchor].id === p.id && live(c, rec[p.anchor])));
    const slot = item.anchor;
    return SLOTS.includes(slot) && !!rec[slot] && rec[slot].id === item.id && live(c, rec[slot]);
  }
  function itemsFor(cat) {
    const saved = (typeof savedLib !== "undefined" && savedLib.presets) || [];
    if (cat === "combo") return T.COMBOS;
    if (cat === "camera") return T.PRESETS.filter((p) => p.group === "Camera");
    const builtIn = T.PRESETS.filter((p) => p.anchor === cat && p.group !== "Camera");
    return [...builtIn, ...saved.filter((p) => p.anchor === cat)];
  }
  function clearMotion() {
    const list = targets();
    edit(list, "Motion cleared", (c) => {
      for (const ch of T.CHANNELS) if (c.keyframes && c.keyframes[ch]) delete c.keyframes[ch];
      applied.delete(c.id);
    });
  }
  function applyFromPrompt(text) {
    const r = T.motionFromPrompt(text, (typeof savedLib !== "undefined" && savedLib.presets) || []);
    if (!r.picks.length) { toast(`Couldn't match "${text}" — try words like pop, slide, fade, float, shake, push in`); return; }
    const picks = [...r.picks].sort((a, b) => ORDER[a.preset.anchor] - ORDER[b.preset.anchor]);
    edit(targets(), picks.map((x) => x.preset.name).join(" + "), (c) => {
      applyPicks(c, picks.map((x) => ({ preset: x.preset, opts: { ...(x.length ? { length: x.length } : {}), at: state.time - c.start } })));
    });
  }

  let animRefs = null;
  function buildAnimate(page) {
    page.replaceChildren();
    const target = el("div", { class: "wk-anim-target" });
    const clearBtn = el("button", { type: "button", class: "btn tiny", title: "Remove every keyframe on position, scale, rotation, opacity and the other motion channels of the selected clips", onclick: clearMotion }, "Clear motion");
    const input = el("input", { type: "text", class: "wk-prompt-input", placeholder: "Describe it: pop in, float, fade out", "aria-label": "Describe a motion", maxlength: "160", spellcheck: "false", autocomplete: "off" });
    const read = el("div", { class: "wk-prompt-read", "aria-live": "polite" });
    const go = el("button", { type: "button", class: "btn tiny primary", title: "Apply these motions to the selected clips (Enter)" }, "Apply");
    const showRead = () => {
      anim.prompt = input.value;
      read.replaceChildren();
      const text = input.value.trim();
      if (!text) { read.append(el("span", { class: "wk-hint", text: "Words like pop, slide up, glitch, float, shake on the beat, slow push in, handheld." })); return; }
      const r = T.motionFromPrompt(text, (typeof savedLib !== "undefined" && savedLib.presets) || []);
      const label = { in: "In", out: "Out", at: "Emphasis", whole: "Loop" };
      for (const x of r.picks) read.append(el("span", { class: "wk-chip-read" }, el("b", { text: x.preset.group === "Camera" ? "Camera" : label[x.preset.anchor] || "" }), " " + x.preset.name + (x.length ? ` · ${secs(x.length)}` : "")));
      for (const u of r.unmatched) read.append(el("span", { class: "wk-chip-read miss", title: "No motion matches these words" }, "? " + u));
    };
    input.value = anim.prompt;
    input.addEventListener("input", showRead);
    input.addEventListener("keydown", (e) => { e.stopPropagation(); if (e.key === "Enter") { e.preventDefault(); applyFromPrompt(input.value.trim()); } });
    go.addEventListener("click", () => applyFromPrompt(input.value.trim()));
    const chips = el("div", { class: "wk-cats", role: "tablist", "aria-label": "Motion type" });
    for (const [k, label] of CATS) {
      chips.append(el("button", { type: "button", role: "tab", class: "wk-cat" + (anim.cat === k ? " on" : ""), "aria-selected": anim.cat === k ? "true" : "false", "data-cat": k,
        onclick: () => { anim.cat = k; store.set(KEYS.cat, k); for (const b of chips.children) { const on = b.dataset.cat === k; b.classList.toggle("on", on); b.setAttribute("aria-selected", on); } syncDuration(); fillGrid(); } }, label));
    }
    const range = el("input", { type: "range", min: "0.2", max: "3", step: "0.05", "aria-label": "Duration" });
    const val = el("span", { class: "wk-dur-val" });
    const auto = el("button", { type: "button", class: "btn tiny", title: "Back to each motion's own length" }, "Reset");
    const dur = el("div", { class: "wk-dur" }, el("span", { class: "wk-dur-label", text: "Duration" }), range, val, auto);
    const syncDuration = () => {
      const timed = anim.cat === "in" || anim.cat === "out" || anim.cat === "combo" || anim.cat === "at";
      dur.classList.toggle("hidden", !timed);
      range.value = anim.len || 0.6;
      val.textContent = anim.len ? secs(anim.len) : "Auto";
      auto.classList.toggle("hidden", !anim.len);
    };
    const reapply = () => {
      // like CapCut: with a motion already picked for this part of the clip, the slider retimes it
      const list = targets();
      const slot = anim.cat === "combo" ? null : anim.cat;
      const pick = (c) => { const rec = applied.get(c.id); if (!rec) return null; if (anim.cat === "combo") return rec.combo ? T.findCombo(rec.combo) : null; return rec[slot] && live(c, rec[slot]) ? T.findPreset(rec[slot].id, savedLib.presets) : null; };
      const todo = list.map((c) => [c, pick(c)]).filter(([, p]) => p);
      if (!todo.length) return;
      if (todo.some(([c]) => isGroupLocked(c))) { toastLocked(); return; }
      pushUndo();
      for (const [c, p] of todo) applyItem(c, p, anim.len);
      inspPropGen++; state.dirtyTimeline = true; scheduleSave();
      renderInspector();
      refreshSoon(true);
    };
    range.addEventListener("input", () => { anim.len = +(+range.value).toFixed(2); val.textContent = secs(anim.len); auto.classList.remove("hidden"); });
    range.addEventListener("change", reapply);
    auto.addEventListener("click", () => { anim.len = null; syncDuration(); reapply(); });
    const grid = el("div", { class: "wk-grid" });
    const fillGrid = () => {
      grid.replaceChildren();
      const first = targets()[0];
      for (const item of itemsFor(anim.cat)) {
        const camera = item.group === "Camera";
        const th = motionThumb(item, camera);
        const sub = item.parts ? item.parts.map((id) => (T.findPreset(id) || {}).name).filter(Boolean).join(" + ")
          : item.anchor === "whole" ? (camera ? "whole clip" : "loops") : item.anchor === "at" ? `${secs(item.length)} at playhead` : secs(item.length);
        const t = tile({ name: item.name, sub, thumb: th.stage, active: isActive(first, item), title: `${item.name} — ${sub}. Click to apply to the selected clips.`,
          onApply: () => edit(targets(), item.name, (c) => applyItem(c, item, anim.len)) });
        hoverPlay(t, th.subject, th.make);
        grid.append(t);
      }
    };
    page.append(
      el("div", { class: "wk-anim-head" }, target, clearBtn),
      el("div", { class: "wk-prompt" }, el("div", { class: "wk-prompt-row" }, icon(["M6.6 1.75l1.3 3.75 3.75 1.3-3.75 1.3-1.3 3.75-1.3-3.75L1.55 6.8l3.75-1.3z", "M12.4 9.4l.6 1.7 1.7.6-1.7.6-.6 1.7-.6-1.7-1.7-.6 1.7-.6z"], 15), input, go), read),
      chips, dur, grid,
      el("p", { class: "wk-note", text: "Motions move the clip from where it already sits, so they work on titles, stickers, pictures and video alike. Hover a tile to preview it." }));
    showRead();
    syncDuration();
    fillGrid();
    animRefs = { page, target, clearBtn, fillGrid };
  }
  function syncAnimateTarget() {
    if (!animRefs) return;
    const list = targets();
    const { target, clearBtn } = animRefs;
    target.replaceChildren();
    if (!list.length) {
      target.append(el("span", { class: "wk-target-empty" }, el("b", { text: "No clip selected" }), el("span", { text: "Pick a title, sticker or video on the timeline, then click a motion." })));
    } else {
      const c = list[0];
      target.append(el("span", { class: "wk-target-kind", text: c.kind }), el("b", { class: "wk-target-name", text: list.length > 1 ? `${list.length} clips` : (c.name || "Clip") }),
        el("span", { class: "wk-target-dur", text: list.length > 1 ? "" : secs(c.duration) }));
    }
    clearBtn.disabled = !list.length;
  }
  function renderAnimate() {
    const page = document.getElementById("animPage");
    if (!page || page.classList.contains("hidden")) return;
    if (!animRefs || animRefs.page !== page || !page.firstChild) buildAnimate(page);
    else animRefs.fillGrid();
    syncAnimateTarget();
  }

  /* ═════════════ TEXT (bin tab) ═════════════ */
  function textThumb(st) {
    const P = st.props || {};
    const sample = el("span", { class: "wk-text-sample", text: st.label });
    const s = sample.style;
    s.fontFamily = `"${P.font || "Montserrat"}", var(--font-ui)`;
    s.fontWeight = P.weight || (P.bold === false ? 400 : 800);
    if (P.italic) s.fontStyle = "italic";
    if (P.uppercase) s.textTransform = "uppercase";
    if (P.letterSpacing) s.letterSpacing = Math.min(4, P.letterSpacing / 3) + "px";
    if (P.rotation) s.transform = `rotate(${P.rotation}deg)`;
    if (P.color2) { s.backgroundImage = `linear-gradient(180deg, ${P.color || "#fff"}, ${P.color2})`; s.webkitBackgroundClip = "text"; s.backgroundClip = "text"; s.color = "transparent"; }
    else s.color = P.color || "#fff";
    if (P.strokeWidth) s.webkitTextStroke = `${Math.min(2, P.strokeWidth / 4)}px ${P.strokeColor || "#000"}`;
    if (P.glow) s.textShadow = `0 0 6px ${P.glowColor || P.color || "#fff"}, 0 0 14px ${P.glowColor || P.color || "#fff"}`;
    else if (P.textShadow) s.textShadow = "0 2px 6px rgba(0,0,0,.6)";
    if (P.bgOpacity) { s.background = P.bgColor || "#000"; s.padding = "2px 6px"; s.borderRadius = "4px"; if (P.bgOpacity < 1) s.background = hexA(P.bgColor || "#000000", P.bgOpacity); }
    if (typeof ensureFont === "function") ensureFont(P.font);
    return el("span", { class: "wk-stage text" }, sample);
  }
  function hexA(hex, a) {
    const m = /^#?([0-9a-f]{6})/i.exec(hex || "");
    if (!m) return `rgba(0,0,0,${a})`;
    const n = parseInt(m[1], 16);
    return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`;
  }
  function addStyledTitle(name) {
    const start = Math.max(0, state.time), dur = 4;
    pushUndo();   // first, so undo also takes away a lane added for it
    const track = freeLane(start, start + dur);
    if (!track) return;
    const c = { id: "c_" + uid(), mediaId: null, kind: "text", track, start, in: 0, duration: dur, name: (TITLE_STYLES[name] || {}).label || "Title", props: { ...DEFAULT_PROPS } };
    applyTitleStyle(c, name);
    project.clips.push(c);
    selectClip(c.id);
    state.dirtyTimeline = true;
    scheduleSave();
    toast(`${c.name} title added on ${track} — type your words in the Inspector`);
  }
  function renderText(root) {
    root.append(el("div", { class: "wk-lib-head" }, el("b", { text: "Text styles" }), el("span", { text: "Click to add a title at the playhead" })));
    const grid = el("div", { class: "wk-grid" });
    for (const [name, st] of Object.entries(TITLE_STYLES)) {
      const how = st.props && st.props.textAnim && st.props.textAnim !== "none" ? human(st.props.textAnim) : "Still";
      grid.append(tile({ name: st.label, sub: how, thumb: textThumb(st), title: `${st.label} — ${(st.props || {}).font || ""}, ${how.toLowerCase()}. Click to add at the playhead.`, onApply: () => addStyledTitle(name) }));
    }
    root.append(grid);
    if (self.WackoFonts) self.WackoFonts.render(root);   // Basic styles and font pairs (wacko-fonts.js)
  }

  /* ═════════════ EFFECTS (bin tab) ═════════════ */
  const FX = [
    { id: "vhs", name: "VHS", props: { rgbSplit: 4, grain: 35, saturation: 120 } },
    { id: "film-grain", name: "Film grain", props: { grain: 22 } },
    { id: "old-film", name: "Old film", props: { sepia: 45, grain: 30, vignette: 40, contrast: 92 } },
    { id: "rgb-split", name: "RGB split", props: { rgbSplit: 9 } },
    { id: "camera-shake", name: "Camera shake", props: { shake: 10 } },
    { id: "soft-blur", name: "Soft blur", props: { blur: 4 } },
    { id: "dream", name: "Dream glow", props: { blur: 1.2, brightness: 110, saturation: 115 } },
    { id: "vignette", name: "Vignette", props: { vignette: 55 } },
    { id: "black-white", name: "Black & white", props: { grayscale: 100, contrast: 110 } },
    { id: "invert", name: "Invert", props: { invert: 100 } },
  ];
  function cssFilter(P) {
    const f = [];
    const pct = (k) => (P[k] == null ? null : P[k] / 100);
    if (P.brightness != null) f.push(`brightness(${pct("brightness")})`);
    if (P.contrast != null) f.push(`contrast(${pct("contrast")})`);
    if (P.saturation != null) f.push(`saturate(${pct("saturation")})`);
    if (P.grayscale) f.push(`grayscale(${pct("grayscale")})`);
    if (P.sepia) f.push(`sepia(${pct("sepia")})`);
    if (P.invert) f.push(`invert(${pct("invert")})`);
    if (P.hue) f.push(`hue-rotate(${P.hue}deg)`);
    if (P.blur) f.push(`blur(${Math.min(3, P.blur * 0.35)}px)`);
    if (P.rgbSplit) f.push(`drop-shadow(${P.rgbSplit * 0.3}px 0 0 rgba(255,40,90,.7)) drop-shadow(${-P.rgbSplit * 0.3}px 0 0 rgba(0,220,255,.7))`);
    return f.join(" ") || "none";
  }
  function fxThumb(P) {
    const sc = scene();
    sc.style.filter = cssFilter(P);
    const stage = el("span", { class: "wk-stage camera" }, sc);
    if (P.temperature) stage.append(el("span", { class: "wk-tint", style: `background:${P.temperature > 0 ? "#ff8a3d" : "#3d8bff"};opacity:${Math.min(0.35, Math.abs(P.temperature) / 90)}` }));
    if (P.vignette) stage.append(el("span", { class: "wk-vignette", style: `opacity:${Math.min(1, P.vignette / 55)}` }));
    if (P.grain) stage.append(el("span", { class: "wk-grain", style: `opacity:${Math.min(0.5, P.grain / 70)}` }));
    return { stage, subject: sc };
  }
  const fxOn = (c, fx) => c && Object.entries(fx.props).every(([k, v]) => c.props && c.props[k] === v);
  function applyLook(id) {
    const list = targets({ adjust: true });
    const label = id === "none" ? "Look removed" : `${human(id)} look`;
    if (list.length) return edit(list, label, (c) => { c.props.filterPreset = id; });
    if (id === "none") { toast("Select a clip to remove its look"); return; }
    addEffectLayer(label, { filterPreset: id });
  }
  function applyFx(fx) {
    const list = targets({ adjust: true });
    if (!list.length) { addEffectLayer(fx.name, fx.props); return; }
    const off = list.every((c) => fxOn(c, fx));   // a second click takes it off again
    edit(list, off ? `${fx.name} removed` : fx.name, (c) => {
      for (const [k, v] of Object.entries(fx.props)) c.props[k] = off ? DEFAULT_PROPS[k] : v;
    });
  }
  /** No clip selected: the effect goes on an adjustment layer at the playhead, over everything below it (as CapCut puts effects on their own track). */
  function addEffectLayer(name, props) {
    const start = Math.max(0, state.time), dur = 4;
    pushUndo();
    const track = freeLane(start, start + dur, { top: true });
    if (!track) return;
    const c = { id: "c_" + uid(), mediaId: null, kind: "adjust", track, start, in: 0, duration: dur, name, props: { ...DEFAULT_PROPS, ...props } };
    project.clips.push(c);
    selectClip(c.id);
    state.dirtyTimeline = true;
    scheduleSave();
    toast(`${name} added as an effect layer on ${track} — it changes everything below it`);
    refreshSoon(true);
  }
  function renderEffects(root) {
    const first = targets({ adjust: true })[0];
    if (self.WackoFx) self.WackoFx.render(root);   // the video effects (wacko-fx.js); colour looks live in the Filters tab
    root.append(el("div", { class: "wk-lib-head" }, el("b", { text: "Classic" }), el("span", { text: first ? "Click again to take one off" : "Select clips, or click to add an effect layer" })));
    const fxGrid = el("div", { class: "wk-grid" });
    for (const fx of FX) {
      const th = fxThumb(fx.props);
      const t = tile({ name: fx.name, thumb: th.stage, active: fxOn(first, fx), onApply: () => applyFx(fx) });
      if (fx.props.shake) hoverPlay(t, th.subject, () => ({ frames: [0, 1, 2, 3, 4, 5, 6].map((i) => ({ transform: `translate(${(Math.sin(i * 2.1) * 2).toFixed(1)}px, ${(Math.cos(i * 1.7) * 2).toFixed(1)}px)` })), ms: 420 }));
      fxGrid.append(t);
    }
    root.append(fxGrid);
  }

  /* ═════════════ TRANSITIONS (bin tab) ═════════════ */
  const TRANS_NAMES = { wipe: "Wipe left", whip: "Whip pan", iris: "Iris", pop: "Pop", swarm: "Swarm rebuild", vortex: "Vortex", scatter: "Dust scatter", shatter: "Shatter", "pixel-rain": "Pixel rain" };
  const TRANS_PREVIEW = {
    fade: [{ opacity: 0 }, { opacity: 1 }],
    "slide-left": [{ transform: "translateX(100%)" }, { transform: "translateX(0)" }],
    "slide-right": [{ transform: "translateX(-100%)" }, { transform: "translateX(0)" }],
    "slide-up": [{ transform: "translateY(100%)" }, { transform: "translateY(0)" }],
    "slide-down": [{ transform: "translateY(-100%)" }, { transform: "translateY(0)" }],
    zoom: [{ transform: "scale(.2)", opacity: 0 }, { transform: "scale(1)", opacity: 1 }],
    wipe: [{ clipPath: "inset(0 0 0 100%)" }, { clipPath: "inset(0 0 0 0)" }],
    "wipe-right": [{ clipPath: "inset(0 100% 0 0)" }, { clipPath: "inset(0 0 0 0)" }],
    "wipe-up": [{ clipPath: "inset(100% 0 0 0)" }, { clipPath: "inset(0 0 0 0)" }],
    "wipe-down": [{ clipPath: "inset(0 0 100% 0)" }, { clipPath: "inset(0 0 0 0)" }],
    iris: [{ clipPath: "circle(0% at 50% 50%)" }, { clipPath: "circle(75% at 50% 50%)" }],
    spin: [{ transform: "rotate(-180deg) scale(.2)", opacity: 0 }, { transform: "rotate(0) scale(1)", opacity: 1 }],
    blur: [{ filter: "blur(8px)", opacity: 0 }, { filter: "blur(0)", opacity: 1 }],
    whip: [{ transform: "translateX(-110%)", filter: "blur(6px)" }, { transform: "translateX(0)", filter: "blur(0)" }],
    glitch: [{ transform: "translateX(-8px)", opacity: 0, offset: 0 }, { transform: "translateX(6px)", opacity: 1, offset: 0.3 }, { transform: "translateX(-4px)", offset: 0.55 }, { transform: "translateX(2px)", offset: 0.8 }, { transform: "translateX(0)", opacity: 1, offset: 1 }],
    pop: [{ transform: "scale(0)", offset: 0 }, { transform: "scale(1.15)", offset: 0.7 }, { transform: "scale(1)", offset: 1 }],
    swarm: [{ transform: "scale(.2) rotate(-160deg)", filter: "blur(6px)", opacity: 0 }, { transform: "scale(1) rotate(0)", filter: "blur(0)", opacity: 1 }],
    vortex: [{ transform: "rotate(-540deg) scale(0)", opacity: 0 }, { transform: "rotate(0) scale(1)", opacity: 1 }],
    scatter: [{ transform: "translate(-60%, -20%) scale(.6)", filter: "blur(5px)", opacity: 0 }, { transform: "translate(0,0) scale(1)", filter: "blur(0)", opacity: 1 }],
    shatter: [{ transform: "scale(1.6) rotate(12deg)", filter: "blur(3px)", opacity: 0 }, { transform: "scale(1) rotate(0)", filter: "blur(0)", opacity: 1 }],
    "pixel-rain": [{ transform: "translateY(-110%)", filter: "blur(2px)", opacity: 0 }, { transform: "translateY(0)", filter: "blur(0)", opacity: 1 }],
  };
  const trans = { len: Math.min(2, Math.max(0.2, +store.get(KEYS.transLen) || 0.5)) };
  function transThumb(type) {
    const b = el("span", { class: "wk-tb" });
    const stage = el("span", { class: "wk-stage trans" }, el("span", { class: "wk-ta" }), b);
    return { stage, subject: b, make: () => ({ frames: TRANS_PREVIEW[type] || TRANS_PREVIEW.fade, ms: 900 }) };
  }
  const CUT_EPS = 0.05;
  /** The cut nearest the playhead (within 1 s) on the visual tracks: {a, b}. */
  /** The clip edge nearest the playhead (within 1 s): a cut between two clips, else one clip's start or end. */
  function nearestCut() {
    let best = null;
    const consider = (d, cand) => { if (d <= 1 && (!best || d < best.d - 1e-6 || (Math.abs(d - best.d) <= 1e-6 && cand.a && cand.b))) best = { ...cand, d }; };
    for (const c of project.clips) {
      if (!isVisualClip(c) || c.disabled) continue;
      const before = project.clips.find((x) => x !== c && x.track === c.track && isVisualClip(x) && Math.abs(clipEnd(x) - c.start) < CUT_EPS);
      consider(Math.abs(c.start - state.time), before ? { a: before, b: c } : { a: null, b: c, side: "in" });
      const after = project.clips.find((x) => x !== c && x.track === c.track && isVisualClip(x) && Math.abs(x.start - clipEnd(c)) < CUT_EPS);
      if (!after) consider(Math.abs(clipEnd(c) - state.time), { a: c, b: null, side: "out" });
    }
    return best;
  }
  function applyTransition(type) {
    const len = trans.len, name = TRANS_NAMES[type] || human(type);
    const sel = targets();
    let a = null, b = null, side = "in";
    if (sel.length === 1) {
      const c = sel[0];
      side = state.time >= c.start && state.time < clipEnd(c) && (state.time - c.start) / c.duration >= 0.5 ? "out" : "in";
      if (side === "in") { b = c; a = project.clips.find((x) => x !== c && x.track === c.track && isVisualClip(x) && Math.abs(clipEnd(x) - c.start) < CUT_EPS) || null; }
      else { a = c; b = project.clips.find((x) => x !== c && x.track === c.track && isVisualClip(x) && Math.abs(x.start - clipEnd(c)) < CUT_EPS) || null; }
    } else if (!sel.length) {
      const cut = nearestCut();
      if (!cut) { toast("Select a clip, or put the playhead near a clip's start, end or a cut"); nudgeTimeline(); return; }
      ({ a, b } = cut);
      if (cut.side) side = cut.side;
    } else {
      return edit(sel, `${name} in`, (c) => { c.transitionIn = { type, duration: +Math.min(len, c.duration).toFixed(3) }; });
    }
    // at a cut, the clip before it plays the exit half and the clip after it the entrance half
    const both = a && b, list = [a, b].filter(Boolean);
    edit(list, both ? `${name} at the cut` : `${name} ${side}`, (c) => {
      const half = both ? len / 2 : len;
      const d = +Math.max(MIN_TRANS_DUR, Math.min(half, c.duration)).toFixed(3);
      if (c === b && (both || side === "in")) { c.transitionIn = { type, duration: d }; saveLastTransition("in", c.transitionIn); }
      if (c === a && (both || side === "out")) { c.transitionOut = { type, duration: d }; saveLastTransition("out", c.transitionOut); }
    });
  }
  function renderTransitions(root) {
    const first = targets()[0];
    const range = el("input", { type: "range", min: "0.2", max: "2", step: "0.05", value: String(trans.len), "aria-label": "Transition length" });
    const val = el("span", { class: "wk-dur-val", text: secs(trans.len) });
    range.addEventListener("input", () => { trans.len = +(+range.value).toFixed(2); val.textContent = secs(trans.len); store.set(KEYS.transLen, trans.len); });
    root.append(el("div", { class: "wk-lib-head" }, el("b", { text: "Transitions" }), el("span", { text: "Click: on the selected clip, or at the cut nearest the playhead" })),
      el("div", { class: "wk-dur" }, el("span", { class: "wk-dur-label", text: "Length" }), range, val));
    const grid = el("div", { class: "wk-grid" });
    for (const type of TRANSITIONS.filter((x) => x !== "none")) {
      const th = transThumb(type);
      const on = first && ((first.transitionIn && first.transitionIn.type === type) || (first.transitionOut && first.transitionOut.type === type));
      const t = tile({ name: TRANS_NAMES[type] || human(type), thumb: th.stage, active: !!on, onApply: () => applyTransition(type) });
      hoverPlay(t, th.subject, th.make);
      grid.append(t);
    }
    root.append(grid);
  }

  /* ═════════════ wiring ═════════════ */
  const BIN_TABS = { text: renderText, effects: renderEffects, transitions: renderTransitions };
  const TAB_SIGS = {};   // tab → (clip) → what its active marks depend on (tabs added by other files)
  function renderBinTab(tab, root) {
    const fn = BIN_TABS[tab];
    if (!fn) return;
    const scroll = root.scrollTop;
    root.replaceChildren();
    fn(root);
    root.scrollTop = scroll;
  }
  /* Selection, undo and outside edits all end in renderInspector: refresh the
     active marks when what they depend on changed. */
  let sig = "", queued = false;
  function signature() {
    return [...state.selIds].map((id) => {
      const c = getClip(id);
      if (!c) return id;
      const kf = c.keyframes ? Object.entries(c.keyframes).map(([k, l]) => k + l.length + ":" + (l[0] ? l[0].t + "," + l[0].v : "")).join(";") : "";
      return [id, c.duration, c.props && c.props.filterPreset, c.transitionIn && c.transitionIn.type, c.transitionOut && c.transitionOut.type, kf,
        FX.map((fx) => (fxOn(c, fx) ? 1 : 0)).join(""), JSON.stringify(c.props && c.props.vfx || ""), TAB_SIGS[state.binTab] ? TAB_SIGS[state.binTab](c) : ""].join("|");
    }).join("/") + "@" + state.binTab;
  }
  let forceNext = false;
  function refreshSoon(force) {
    if (force) forceNext = true;   // a forced refresh joins one already queued instead of being dropped
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => {
      queued = false;
      const s = signature(), forced = forceNext;
      forceNext = false;
      if (!forced && s === sig) return;
      sig = s;
      if (BIN_TABS[state.binTab]) renderBinTab(state.binTab, document.getElementById("libList"));
      renderAnimate();
    });
  }
  if (typeof window.renderInspector === "function") {
    const orig = window.renderInspector;
    window.renderInspector = function (...args) { const r = orig.apply(this, args); refreshSoon(false); return r; };
  }
  document.getElementById("btnUndo")?.addEventListener("click", () => undo());
  document.getElementById("btnRedo")?.addEventListener("click", () => redo());
  // the side tab or bin tab may have been restored before this file loaded
  if (document.getElementById("animPage") && !document.getElementById("animPage").classList.contains("hidden")) renderAnimate();
  if (BIN_TABS[state.binTab]) renderBinTab(state.binTab, document.getElementById("libList"));

  /** Another file's bin tab (Filters, …): render(root) fills it, sig(clip) says
   *  what its active marks depend on, so a change to it redraws them. */
  function addBinTab(name, render, sig) {
    BIN_TABS[name] = render;
    if (sig) TAB_SIGS[name] = sig;
    if (state.binTab === name) renderBinTab(name, document.getElementById("libList"));
  }
  self.WackoLibrary = Object.freeze({
    renderBinTab, renderAnimate, applyFromPrompt, addBinTab,
    /* the pieces the other library files build with */
    kit: Object.freeze({ el, icon, tile, hoverPlay, targets, edit, addEffectLayer, freeLane, nudgeTimeline, refreshSoon, human, secs, store, reduceMotion }),
    openAnimate(focusPrompt) {
      document.querySelector('[data-side="animate"]')?.click();
      if (focusPrompt) requestAnimationFrame(() => document.querySelector(".wk-prompt-input")?.focus());
    },
  });
})();
