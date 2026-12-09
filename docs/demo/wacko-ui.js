/* ═══════════════════════════════════════════════════════════════════════════
   Wacko Editor: navigation layer by Wacko Studios
   Loaded after app.js. It only drives the editor's own buttons and global
   functions, so every command behaves the same as clicking it, undo included.

     • Command search    Ctrl/Cmd+K. Type what you want ("split", "mixer",
                         "reels export") and press Enter. Recent commands come first.
     • Welcome guide     a four-step tour, shown on the first visit and
                         re-openable from command search or Settings.
     • "?"               opens Keyboard shortcuts.
     • <label> buttons   (+ Import, Import…) become keyboard-focusable.
   No dependencies. Everything user-facing is built with DOM text nodes, never
   innerHTML, so project and file names can't inject markup.
   ═══════════════════════════════════════════════════════════════════════════ */
"use strict";
(() => {
  const $id = (id) => document.getElementById(id);
  const IS_MAC = /Mac|iPhone|iPad/i.test(navigator.userAgentData?.platform || navigator.platform || navigator.userAgent);
  const MOD = IS_MAC ? "⌘" : "Ctrl";
  const RECENT_KEY = "wacko-editor.recentCommands";
  const WELCOME_KEY = "wacko-editor.welcome";   // "on" = show at startup · "off" = don't · unset = first visit
  const params = new URLSearchParams(location.search);
  /* Headless renders (agent exports, transcription) and embeds never get UI chrome. */
  const HEADLESS = params.has("exportJob") || params.has("embed") || navigator.webdriver === true;

  const store = {
    get(k) { try { return localStorage.getItem(k); } catch { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch { } },
  };
  const el = (tag, props = {}, ...kids) => {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) {
      if (v == null || v === false) continue;
      if (k === "class") n.className = v;
      else if (k === "text") n.textContent = v;
      else if (k.startsWith("on")) n.addEventListener(k.slice(2), v);
      else n.setAttribute(k, v === true ? "" : v);
    }
    for (const kid of kids.flat()) if (kid != null) n.append(kid);
    return n;
  };
  const say = (msg) => (typeof toast === "function" ? toast(msg) : console.info("[Wacko Editor]", msg));
  const typing = (t) => typeof isTypingTarget === "function" ? isTypingTarget(t)
    : !!t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));

  /* ── Small fixes the base editor doesn't make ─────────────────────────── */
  // <label for=file> buttons are not reachable with Tab; make them real buttons for keyboards.
  for (const lab of document.querySelectorAll("label.btn[for]")) {
    lab.tabIndex = 0;
    lab.setAttribute("role", "button");
    lab.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") { e.preventDefault(); lab.click(); }
    });
  }
  const kbd = $id("cmdkKbd");
  if (kbd) kbd.textContent = IS_MAC ? "⌘K" : "Ctrl K";
  fetch("/package.json", { cache: "no-store" }).then((r) => r.ok ? r.json() : null).then((pkg) => {
    const v = $id("aboutVersion");
    if (v && pkg && pkg.version) v.textContent = `Version ${pkg.version}.`;
  }).catch(() => { });

  /* ── Commands ─────────────────────────────────────────────────────────── */
  const visible = (n) => !!n && !n.disabled && n.getClientRects().length > 0;
  const byId = (id) => () => $id(id);
  const bySel = (sel) => () => document.querySelector(sel);
  /** A command that clicks an editor control. `target` returns the element. */
  const click = (id, group, title, hint, keywords = "", target = byId(id)) => ({
    id, group, title, hint, keywords,
    available: () => visible(target()),
    run: () => target().click(),
  });
  /** A command that calls one of app.js's global functions. */
  const call = (id, group, title, hint, keywords, fnName, ...args) => ({
    id, group, title, hint, keywords,
    available: () => typeof window[fnName] === "function",
    run: () => window[fnName](...args),
  });
  const tab = (attr, value, group, title, keywords = "") => {
    const target = bySel(`[${attr}="${value}"]`);
    return { id: `${attr}:${value}`, group, title, keywords, available: () => !!target(), run: () => target().click() };
  };

  const COMMANDS = [
    // File and project
    click("btnImport", "File", "Import media…", "drag & drop", "add files open video audio image upload"),
    click("btnImportUrl", "File", "Import from a link…", "", "download link url https web youtube instagram tiktok x twitter facebook vimeo reddit social post reel short picture photo image"),
    click("btnProjectsDash", "File", "Open Projects…", `${MOD} O`, "project dashboard new duplicate archive switch"),
    call("saveVersion", "File", "Save a version", `${MOD} S`, "snapshot checkpoint backup history", "saveVersionNow"),
    click("btnExport", "File", "Export…", "", "render deliver output mp4 reels youtube shorts tiktok"),
    call("exportQueue", "File", "Show export queue", "", "batch render jobs", "openQueue"),
    // Add
    click("btnTitle", "Add", "Title at the playhead", "", "text caption lower third"),
    click("btnAdjust", "Add", "Adjustment layer", "", "grade everything below look"),
    click("btnAddV", "Add", "Video track", "", "new layer track v"),
    click("btnAddA", "Add", "Audio track", "", "new sound track a"),
    call("marker", "Add", "Marker at the playhead", "M", "flag note bookmark", "toggleMarker"),
    call("transition", "Add", "Transition at the playhead", "Alt T", "dissolve fade wipe", "addTransitionAtPlayhead"),
    call("crossfade", "Add", "Audio crossfade at the cut", "⇧ D", "fade sound blend", "crossfadeSelected"),
    // Edit
    call("undo", "Edit", "Undo", `${MOD} Z`, "back revert", "undo"),
    call("redo", "Edit", "Redo", `${MOD} ⇧ Z`, "again forward", "redo"),
    click("btnSplit", "Edit", "Split at the playhead", "S", "cut razor blade"),
    click("btnDelete", "Edit", "Delete selected clips", "Del", "remove"),
    click("btnRippleDelete", "Edit", "Ripple delete", "⇧ Del", "remove close gap"),
    click("btnCloseGap", "Edit", "Close the gap at the playhead", "⇧ G", "remove space ripple"),
    click("btnNextGap", "Edit", "Find the next gap", "G", "space empty"),
    click("btnLift", "Edit", "Lift IN → OUT", ";", "remove range leave gap"),
    click("btnExtract", "Edit", "Extract IN → OUT", "'", "remove range close gap"),
    click("btnTrimIO", "Edit", "Trim clips to IN / OUT", "⇧ T", "heads tails"),
    {
      id: "selectAll", group: "Edit", title: "Select all clips", hint: `${MOD} A`, keywords: "everything",
      available: () => typeof setSelection === "function" && typeof project !== "undefined",
      run: () => setSelection(project.clips.map((c) => c.id)),
    },
    // Tools
    click("tool:select", "Tools", "Selection tool", "V", "pointer arrow move", bySel('[data-edit-tool="select"]')),
    click("tool:ripple", "Tools", "Ripple edit tool", "B", "trim", bySel('[data-edit-tool="ripple"]')),
    click("tool:roll", "Tools", "Rolling edit tool", "R", "trim cut", bySel('[data-edit-tool="roll"]')),
    click("tool:slip", "Tools", "Slip tool", "Y", "source", bySel('[data-edit-tool="slip"]')),
    click("tool:slide", "Tools", "Slide tool", "U", "move neighbours", bySel('[data-edit-tool="slide"]')),
    // Playback
    click("btnPlay", "Playback", "Play / pause", "Space", "preview start stop"),
    click("btnHome", "Playback", "Go to the start", "Home", "beginning"),
    click("btnEnd", "Playback", "Go to the end", "End", "finish"),
    click("btnMarkIn", "Playback", "Mark IN", "I", "in point work area"),
    click("btnMarkOut", "Playback", "Mark OUT", "O", "out point work area"),
    click("btnSpeed", "Playback", "Cycle preview speed", "J K L", "fast shuttle 2x"),
    click("btnWorkAreaPlay", "Playback", "Limit playback to IN / OUT", "", "loop range"),
    click("btnAudioHold", "Playback", "Audio hold", "", "scrub listen frame"),
    // View
    click("btnZoomFit", "View", "Zoom the timeline to fit", "⇧ Z", "whole overview"),
    click("btnSnap", "View", "Snapping on / off", "N", "magnet align"),
    click("btnSnapMenu", "View", "Snap targets…", "", "magnet options"),
    click("btnMarkers", "View", "Markers list", "", "flags jump"),
    click("btnSequences", "View", "Sequences…", "", "timeline switch new duplicate"),
    click("btnGuides", "View", "Safe-area guides", "", "title action overlay"),
    click("btnExportFrame", "View", "Export frame overlay", "", "crop reframe"),
    click("btnProxy", "View", "Play proxies", "", "performance light copies"),
    click("btnMonSource", "View", "Source monitor", "", "clip viewer"),
    click("btnMonProgram", "View", "Program monitor", "", "timeline viewer"),
    click("btnZoom100", "View", "Fit the monitor", "", "reset view zoom"),
    click("btnLayoutReset", "View", "Reset the panel layout", "", "default restore panels"),
    click("track:s", "View", "Compact track height", "", "small tracks s", bySel('[data-track-size="s"]')),
    click("track:m", "View", "Medium track height", "", "tracks m", bySel('[data-track-size="m"]')),
    click("track:l", "View", "Large track height", "", "thumbnails tracks l", bySel('[data-track-size="l"]')),
    // Panels
    tab("data-ws", "edit", "Panels", "Edit workspace", "editing bin inspector"),
    tab("data-ws", "color", "Panels", "Color workspace", "grade scopes wheels colour"),
    tab("data-side", "inspector", "Panels", "Inspector", "properties transform effects"),
    tab("data-side", "animate", "Panels", "Animate", "animation motion in out combo emphasis loop camera presets one click"),
    { id: "wk:describe", group: "Add", title: "Animate by describing it…", keywords: "prompt motion animation words pop slide float fade",
      available: () => !!self.WackoLibrary, run: () => self.WackoLibrary.openAnimate(true) },
    tab("data-side", "mixer", "Panels", "Mixer", "audio faders levels sound"),
    tab("data-side", "color", "Panels", "Color panel", "grade colour"),
    tab("data-side", "transcript", "Panels", "Transcript", "words speech captions subtitles"),
    tab("data-tab", "project", "Panels", "Media", "project bin files"),
    tab("data-tab", "sfx", "Panels", "Audio library", "sound effects sfx"),
    tab("data-tab", "text", "Panels", "Text styles", "titles fonts typography"),
    tab("data-tab", "svg", "Panels", "Stickers", "svg animated vector"),
    tab("data-tab", "elements", "Panels", "Elements library", "overlays light leaks textures"),
    tab("data-tab", "effects", "Panels", "Effects and looks", "filters vhs grain glitch shake looks"),
    tab("data-tab", "transitions", "Panels", "Transitions", "fade wipe whip slide cut"),
    tab("data-tab", "shapes", "Panels", "Shapes", "layers null rectangle ellipse"),
    tab("data-tab", "templates", "Panels", "Templates", "lower thirds logo social"),
    {
      id: "binSearch", group: "Panels", title: "Search the Project bin", keywords: "find media file",
      available: () => visible($id("binSearch")) || !!document.querySelector('[data-tab="project"]'),
      run: () => {
        if (!visible($id("binSearch"))) document.querySelector('[data-tab="project"]')?.click();
        $id("binSearch")?.focus();
      },
    },
    // Help
    click("btnHelp", "Help", "Keyboard shortcuts", "?", "keys hotkeys help"),
    click("btnSettings", "Help", "Settings and about", "", "preferences options version"),
    { id: "welcome", group: "Help", title: "Welcome guide", keywords: "tour getting started onboarding", available: () => true, run: () => openWelcome() },
    {
      id: "wackostudios", group: "Help", title: "Visit wackostudios.in", hint: "new tab", keywords: "wacko studios website agency contact",
      available: () => true, run: () => window.open("https://wackostudios.in", "_blank", "noopener,noreferrer"),
    },
  ];

  /* ── Matching ─────────────────────────────────────────────────────────── */
  const norm = (s) => String(s || "").toLowerCase();
  /** Score a command for a query (higher is better), or -1 when a word is missing. */
  function score(cmd, words) {
    if (!words.length) return 0;
    const title = norm(cmd.title), hay = `${title} ${norm(cmd.group)} ${norm(cmd.keywords)} ${norm(cmd.hint)}`;
    let total = 0;
    for (const w of words) {
      const i = hay.indexOf(w);
      if (i < 0) return -1;
      const t = title.indexOf(w);
      if (t === 0) total += 30;
      else if (t > 0 && /[\s/(-]/.test(title[t - 1])) total += 20;
      else if (t > 0) total += 10;
      else if (norm(cmd.group).startsWith(w)) total += 8;   // "add" → the Add group before keyword hits
      else total += 4;
    }
    return total;
  }
  const recent = () => { try { return JSON.parse(store.get(RECENT_KEY) || "[]"); } catch { return []; } };
  const remember = (id) => store.set(RECENT_KEY, JSON.stringify([id, ...recent().filter((x) => x !== id)].slice(0, 5)));

  /* ── Command search UI ────────────────────────────────────────────────── */
  function searchIcon() {
    const NS = "http://www.w3.org/2000/svg";
    const node = (tag, attrs) => { const n = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v); return n; };
    const svg = node("svg", { viewBox: "0 0 16 16", width: "15", height: "15" });
    svg.append(node("circle", { cx: "7", cy: "7", r: "4.75", fill: "none", stroke: "currentColor", "stroke-width": "1.6" }),
      node("path", { d: "M10.6 10.6l3.6 3.6", stroke: "currentColor", "stroke-width": "1.7", "stroke-linecap": "round" }));
    return svg;
  }
  let pal = null;   // {overlay, input, list, items, active, returnFocus}

  function buildPalette() {
    const input = el("input", {
      class: "cmdk-input", type: "text", placeholder: "Search commands, panels and tools…",
      "aria-label": "Search commands", role: "combobox", "aria-expanded": "true",
      "aria-controls": "cmdkList", "aria-autocomplete": "list", autocomplete: "off", spellcheck: "false",
    });
    const list = el("ul", { class: "cmdk-list", id: "cmdkList", role: "listbox", "aria-label": "Commands" });
    const icon = el("span", { "aria-hidden": "true" }, searchIcon());
    const foot = el("div", { class: "cmdk-foot", "aria-hidden": "true" },
      el("span", {}, el("kbd", { class: "cmdk-key", text: "↑ ↓" }), " move"),
      el("span", {}, el("kbd", { class: "cmdk-key", text: "Enter" }), " run"),
      el("span", {}, el("kbd", { class: "cmdk-key", text: "Esc" }), " close"),
      el("span", { class: "cmdk-brand" }, el("img", { src: "icons/wacko-mark.svg", alt: "" }), "Wacko Editor"));
    const box = el("div", { class: "cmdk" }, el("div", { class: "cmdk-search" }, icon, input), list, foot);
    const overlay = el("div", { class: "cmdk-overlay", role: "dialog", "aria-modal": "true", "aria-label": "Command search" }, box);
    overlay.addEventListener("pointerdown", (e) => { if (e.target === overlay) closePalette(); });
    overlay.addEventListener("keydown", onPaletteKey);
    // Keys typed here belong to the search box, never to the timeline behind it.
    overlay.addEventListener("keyup", (e) => e.stopPropagation());
    input.addEventListener("input", () => render());
    return { overlay, input, list, items: [], active: 0, returnFocus: null };
  }

  function render() {
    const words = norm(pal.input.value).split(/\s+/).filter(Boolean);
    let rows;
    if (!words.length) {
      const rec = recent().map((id) => COMMANDS.find((c) => c.id === id)).filter(Boolean);
      rows = [...rec.map((c) => ({ c, group: "Recent" })), ...COMMANDS.filter((c) => !rec.includes(c)).map((c) => ({ c, group: c.group }))];
    } else {
      rows = COMMANDS.map((c) => ({ c, s: score(c, words), group: "Best matches" }))
        .filter((r) => r.s >= 0)
        .sort((a, b) => (b.c.available() - a.c.available()) || (b.s - a.s));
    }
    pal.list.replaceChildren();
    pal.items = [];
    if (!rows.length) {
      pal.list.append(el("li", { class: "cmdk-empty", role: "presentation", text: "No command matches that. Try “split”, “mixer” or “export”." }));
      pal.input.removeAttribute("aria-activedescendant");
      return;
    }
    let lastGroup = null;
    rows.forEach(({ c, group }, i) => {
      if (group !== lastGroup) { pal.list.append(el("li", { class: "cmdk-group", role: "presentation", text: group })); lastGroup = group; }
      const ok = c.available();
      const title = el("span", { class: "cmdk-title" });
      highlight(title, c.title, words);
      const li = el("li", {
        class: "cmdk-item" + (ok ? "" : " unavailable"), role: "option", id: `cmdk-opt-${i}`,
        "aria-selected": "false", "aria-disabled": ok ? null : "true",
        title: ok ? null : "Not available right now",
      }, title, c.hint ? el("span", { class: "cmdk-hint", text: c.hint }) : null);
      li.addEventListener("pointermove", () => setActive(i));
      li.addEventListener("click", () => runAt(i));
      pal.list.append(li);
      pal.items.push({ c, li });
    });
    setActive(0);
  }
  /** Title text with the typed words marked, as text nodes (safe for any string). */
  function highlight(node, text, words) {
    const low = norm(text);
    const marks = new Array(text.length).fill(false);
    for (const w of words) { let i = low.indexOf(w); while (i >= 0) { for (let k = 0; k < w.length; k++) marks[i + k] = true; i = low.indexOf(w, i + w.length); } }
    let i = 0;
    while (i < text.length) {
      let j = i;
      while (j < text.length && marks[j] === marks[i]) j++;
      const part = text.slice(i, j);
      node.append(marks[i] ? el("mark", { text: part }) : document.createTextNode(part));
      i = j;
    }
  }
  function setActive(i) {
    if (!pal.items.length) return;
    pal.active = (i + pal.items.length) % pal.items.length;
    pal.items.forEach((it, k) => it.li.setAttribute("aria-selected", k === pal.active ? "true" : "false"));
    const li = pal.items[pal.active].li;
    pal.input.setAttribute("aria-activedescendant", li.id);
    li.scrollIntoView({ block: "nearest" });
  }
  function runAt(i) {
    const it = pal.items[i];
    if (!it) return;
    if (!it.c.available()) { say(`“${it.c.title}” isn't available right now`); return; }
    remember(it.c.id);
    closePalette(false);
    try { it.c.run(); } catch (err) { console.error("[Wacko Editor] command failed:", it.c.id, err); say(`Couldn't run “${it.c.title}”`); }
  }
  function onPaletteKey(e) {
    e.stopPropagation();   // the editor's own shortcuts stay quiet while searching
    if (e.key === "ArrowDown") { e.preventDefault(); setActive(pal.active + 1); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setActive(pal.active - 1); }
    else if (e.key === "PageDown") { e.preventDefault(); setActive(Math.min(pal.active + 8, pal.items.length - 1)); }
    else if (e.key === "PageUp") { e.preventDefault(); setActive(Math.max(pal.active - 8, 0)); }
    else if (e.key === "Enter") { e.preventDefault(); runAt(pal.active); }
    else if (e.key === "Escape") { e.preventDefault(); closePalette(); }
    else if (e.key === "Tab") { e.preventDefault(); pal.input.focus(); }   // a one-field dialog: keep focus inside
    else if ((e.ctrlKey || e.metaKey) && (e.key === "k" || e.key === "K")) { e.preventDefault(); closePalette(); }
  }
  function openPalette() {
    if (!pal) pal = buildPalette();
    if (pal.overlay.isConnected) return;
    pal.returnFocus = document.activeElement;
    pal.input.value = "";
    document.body.append(pal.overlay);
    $id("btnCommand")?.setAttribute("aria-expanded", "true");
    render();
    pal.input.focus();
  }
  function closePalette(restoreFocus = true) {
    if (!pal || !pal.overlay.isConnected) return;
    pal.overlay.remove();
    $id("btnCommand")?.setAttribute("aria-expanded", "false");
    if (restoreFocus && pal.returnFocus && pal.returnFocus.isConnected) pal.returnFocus.focus?.();
  }

  $id("btnCommand")?.addEventListener("click", openPalette);
  // Capture phase: Ctrl/Cmd+K wins over the browser's search shortcut and the editor's handlers.
  window.addEventListener("keydown", (e) => {
    if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey || (e.key !== "k" && e.key !== "K")) return;
    if (HEADLESS) return;
    e.preventDefault();
    e.stopPropagation();
    if (pal && pal.overlay.isConnected) closePalette(); else openPalette();
  }, true);
  // "?" opens Keyboard shortcuts (Shift+/ on most layouts) when no field or dialog has the keys.
  window.addEventListener("keydown", (e) => {
    const isHelpKey = e.key === "?" || (e.key === "/" && e.shiftKey);   // some layouts / automation report Shift+/
    if (!isHelpKey || e.ctrlKey || e.metaKey || e.altKey || typing(document.activeElement)) return;
    if (document.querySelector(".overlay:not(.hidden), .cmdk-overlay")) return;
    e.preventDefault();
    $id("btnHelp")?.click();
  });

  /* ── Welcome guide ────────────────────────────────────────────────────── */
  let welcome = null;
  function buildWelcome() {
    const startup = el("input", { type: "checkbox", id: "wkShowAtStartup" });
    startup.checked = store.get(WELCOME_KEY) === "on";
    startup.addEventListener("change", () => {
      store.set(WELCOME_KEY, startup.checked ? "on" : "off");
      const s = $id("setShowWelcome");
      if (s) s.checked = startup.checked;
    });
    const step = (title, text) => el("li", {}, el("div", {}, el("b", { text: title }), el("br"), el("span", { text: text })));
    const title = el("h2", { id: "wkWelcomeTitle" }, "Welcome to Wacko ", el("em", { text: "Editor" }));
    const go = el("button", { type: "button", class: "btn primary", text: "Start editing", onclick: () => closeWelcome() });
    const keys = el("button", { type: "button", class: "btn", text: "Keyboard shortcuts", onclick: () => { closeWelcome(); $id("btnHelp")?.click(); } });
    const dialog = el("div", { class: "dialog wk-welcome", role: "dialog", "aria-modal": "true", "aria-labelledby": "wkWelcomeTitle", "aria-describedby": "wkWelcomeLead" },
      el("div", { class: "wk-welcome-hero" },
        el("img", { src: "icons/wacko-mark.svg", alt: "Wacko Studios" }),
        title,
        el("p", { id: "wkWelcomeLead", text: "Cut, grade, mix and deliver, all on this machine. Here's where everything lives." })),
      el("ol", { class: "wk-steps" },
        step("Bring in your footage", "Drop files on the Media bin (left), or use + Import. + URL downloads a video or picture from a link: a file, or a YouTube, Instagram or TikTok post."),
        step("Build the cut", "Drag clips onto the timeline. S splits at the playhead and ⇧Del closes the gap."),
        step("Polish it", "Select a clip to tune it in the Inspector: on the right, or behind Inspector at the top of the left rail in a narrow window. Animate, Mixer, Color and Transcript are tabs beside it."),
        step("Deliver", "Export has ready presets for Reels, Shorts, YouTube and more. Batch several sizes from one render.")),
      el("p", { class: "settings-hint", style: "padding: 4px 28px 0; margin: 0" },
        "Lost? Press ", el("kbd", { class: "cmdk-key", text: `${MOD} K` }), " and type what you want to do. ",
        el("kbd", { class: "cmdk-key", text: "?" }), " lists every shortcut."),
      el("div", { class: "dialog-actions" },
        el("label", { class: "wk-dont", for: "wkShowAtStartup" }, startup, "Show at startup"),
        keys, go));
    const overlay = el("div", { class: "overlay wk-welcome-overlay" }, dialog);
    overlay.addEventListener("pointerdown", (e) => { if (e.target === overlay) closeWelcome(); });
    overlay.addEventListener("keydown", (e) => {
      e.stopPropagation();
      if (e.key === "Escape") { e.preventDefault(); closeWelcome(); }
      else if (e.key === "Tab") {   // focus stays inside the dialog
        const f = [...dialog.querySelectorAll("button, input, a[href]")].filter((n) => !n.disabled);
        const i = f.indexOf(document.activeElement);
        if (e.shiftKey && i <= 0) { e.preventDefault(); f[f.length - 1].focus(); }
        else if (!e.shiftKey && i === f.length - 1) { e.preventDefault(); f[0].focus(); }
      }
    });
    return { overlay, go, startup };
  }
  function openWelcome() {
    if (!welcome) welcome = buildWelcome();
    welcome.startup.checked = store.get(WELCOME_KEY) === "on";
    if (welcome.overlay.isConnected) return;
    welcome.returnFocus = document.activeElement;
    document.body.append(welcome.overlay);
    welcome.go.focus();
  }
  function closeWelcome() {
    if (!welcome || !welcome.overlay.isConnected) return;
    welcome.overlay.remove();
    if (store.get(WELCOME_KEY) == null) store.set(WELCOME_KEY, "off");   // first visit: shown once
    const back = welcome.returnFocus;
    if (back && back.isConnected && back !== document.body) back.focus?.();
    else document.activeElement?.blur?.();   // the timeline's shortcuts work straight away
  }

  // Settings → "Show the welcome guide when the editor opens"
  const setShow = $id("setShowWelcome");
  if (setShow) {
    setShow.checked = store.get(WELCOME_KEY) === "on";
    setShow.addEventListener("change", () => store.set(WELCOME_KEY, setShow.checked ? "on" : "off"));
  }
  $id("btnSettings")?.addEventListener("click", () => { if (setShow) setShow.checked = store.get(WELCOME_KEY) === "on"; });

  if (!HEADLESS && store.get(WELCOME_KEY) !== "off") {
    // after app.js has painted the first frame, so the tour sits over a live editor
    requestAnimationFrame(() => setTimeout(openWelcome, 250));
  }

  // For agents and tests poking the page.
  window.WackoUI = Object.freeze({ openPalette, closePalette, openWelcome, closeWelcome, commands: () => COMMANDS.map((c) => ({ id: c.id, group: c.group, title: c.title, available: c.available() })) });
})();
