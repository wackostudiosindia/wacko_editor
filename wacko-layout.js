/* ═══════════════════════════════════════════════════════════════════════════
   Wacko Editor: a layout for every window, split screens included
   Loaded after app.js. style.css ("Responsive layout") does the layout; this
   file keeps the little state it needs:

     • Wide (1000 px and up)   library · monitor · inspector side by side.
                               Click the active library tab to fold the library
                               down to its rail (a bigger monitor); click any tab
                               to bring it back.
     • Compact (below 1000)    half of a laptop screen: the library and the
                               inspector share one dock beside the monitor. The
                               rail switches it: library tabs, Inspector, and
                               Scopes in the Color workspace. Click the open
                               page's tab again to fold the dock away.
     • Drawer (below 600)      the dock floats over the monitor and folds away
                               when you go back to the monitor or the timeline.
     • Top bar                 the layout and track-height buttons move into a
                               "⋯" menu when the bar runs out of room.
   No dependencies, no innerHTML.
   ═══════════════════════════════════════════════════════════════════════════ */
"use strict";
(() => {
  const app = document.getElementById("app");
  const upper = document.querySelector(".upper");
  const rail = document.getElementById("binTabs");
  if (!app || !upper || !rail) return;

  const COMPACT = matchMedia("(max-width: 999px)");
  const DRAWER = matchMedia("(max-width: 599px)");
  const FOLD_KEY = "wacko-editor.libraryFolded";
  const FOLD_HINT_KEY = "wacko-editor.foldHint";
  const store = {
    get(k) { try { return localStorage.getItem(k); } catch { return null; } },
    set(k, v) { try { if (v) localStorage.setItem(k, v); else localStorage.removeItem(k); } catch { } },
  };
  const say = (msg) => { if (typeof toast === "function") toast(msg); };
  const colorWs = () => app.classList.contains("ws-color");
  const hasMedia = () => { try { return !!(project && project.media && project.media.length); } catch { return false; } };

  /* Panels that change size need their overlays (safe area, export frame,
     meters) and the timeline re-measured: app.js does that on "resize". */
  let nudgeQueued = false;
  function nudge() {
    if (nudgeQueued) return;
    nudgeQueued = true;
    requestAnimationFrame(() => { nudgeQueued = false; window.dispatchEvent(new Event("resize")); });
  }

  /* ── Compact / drawer: what the dock shows ─────────────────────────────── */
  let dock = upper.dataset.dock || "library";
  let lastOpen = dock === "none" ? "library" : dock;   // the page to reopen
  function setDock(next, { refresh = true } = {}) {
    if (next === "scopes" && !colorWs()) next = "inspector";
    if (!["library", "inspector", "scopes", "none"].includes(next)) next = "library";
    const changed = next !== dock;
    dock = next;
    if (next !== "none") lastOpen = next;
    upper.dataset.dock = next;
    for (const b of rail.querySelectorAll("[data-dock]")) {
      const on = b.dataset.dock === next;
      b.classList.toggle("on", on);
      b.setAttribute("aria-pressed", String(on));
    }
    rail.classList.toggle("dock-away", next !== "library");
    // a page that was hidden measured nothing: draw it again now that it shows
    if (changed && refresh && next === "inspector" && typeof origSetSideTab === "function") {
      const cur = document.querySelector("#sideTabs [data-side].on")?.dataset.side || "inspector";
      origSetSideTab(cur);
    }
    if (changed) nudge();
  }

  /* ── Wide: fold the library to its rail ────────────────────────────────── */
  const folded = () => upper.classList.contains("lib-folded");
  function setFold(on, { persist = true } = {}) {
    if (on === folded()) return;
    upper.classList.toggle("lib-folded", on);
    if (persist) store.set(FOLD_KEY, on ? "1" : "");
    if (on && !store.get(FOLD_HINT_KEY)) {
      store.set(FOLD_HINT_KEY, "1");
      say("Library folded away for a bigger monitor. Click any library tab to bring it back.");
    }
    nudge();
  }

  /* The rail: capture phase, so a click on the open tab can fold the panel
     before app.js's own listener (which only switches tabs) runs. */
  rail.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b || !rail.contains(b)) return;
    if (b.dataset.dock) {
      e.stopPropagation();
      if (!COMPACT.matches) return;
      setDock(dock === b.dataset.dock && e.isTrusted ? "none" : b.dataset.dock);
      return;
    }
    if (!b.dataset.tab) return;
    const wasOpen = b.classList.contains("on");
    if (COMPACT.matches) {
      if (wasOpen && dock === "library" && e.isTrusted) { e.stopPropagation(); setDock("none"); return; }
      setDock("library");
    } else if (!colorWs()) {
      if (wasOpen && e.isTrusted && !folded()) { e.stopPropagation(); setFold(true); return; }
      setFold(false);
    }
  }, true);

  /* Anything that opens a side page (a Color workspace switch, command search,
     a side tab) shows the inspector in the compact dock. */
  const origSetSideTab = typeof window.setSideTab === "function" ? window.setSideTab : null;
  if (origSetSideTab) {
    window.setSideTab = function (tab) {
      const r = origSetSideTab.apply(this, arguments);
      if (COMPACT.matches && dock !== "inspector") setDock("inspector", { refresh: false });
      return r;
    };
  }
  /* "Reveal in project" asks for the library. */
  if (typeof window.revealInProject === "function") {
    const origReveal = window.revealInProject;
    window.revealInProject = function () {
      if (COMPACT.matches) setDock("library");
      else setFold(false);
      return origReveal.apply(this, arguments);
    };
  }

  /* The Color workspace has scopes instead of the library; leaving it, a dock
     that showed scopes goes back to the library. */
  let wasColor = colorWs();
  new MutationObserver(() => {
    const isColor = colorWs();
    if (isColor === wasColor) return;
    wasColor = isColor;
    if (!isColor && dock === "scopes") setDock("library");
    nudge();
  }).observe(app, { attributes: true, attributeFilter: ["class"] });

  /* Drawer: going back to the monitor or the timeline folds the dock away.
     Menus and dialogs opened from the dock live outside these, so using them
     leaves it open. */
  document.addEventListener("pointerdown", (e) => {
    if (!DRAWER.matches || dock === "none" || e.button !== 0) return;
    const t = e.target;
    if (!(t instanceof Element)) return;
    if (t.closest(".panel.monitor, #timelinePanel")) setDock("none");
  }, true);

  function applyMode() {
    if (COMPACT.matches) {
      upper.classList.remove("lib-folded");
      // a fresh compact window: the library (or the Color page), unless the
      // drawer would cover a monitor that has something to show
      let start = colorWs() ? "inspector" : "library";
      if (DRAWER.matches && hasMedia()) start = "none";
      setDock(start);
    } else {
      setDock("library", { refresh: false });
      if (store.get(FOLD_KEY) === "1") setFold(true, { persist: false });
    }
    setMore(false);
    nudge();
  }
  COMPACT.addEventListener("change", applyMode);
  DRAWER.addEventListener("change", () => {
    if (DRAWER.matches && dock !== "none" && hasMedia()) setDock("none");
    // out of the drawer there is room for the dock again
    else if (!DRAWER.matches && COMPACT.matches && dock === "none") setDock(lastOpen === "scopes" && !colorWs() ? "library" : lastOpen);
    nudge();
  });

  /* ⊡ Layout also unfolds the library and opens the dock again. */
  document.getElementById("btnLayoutReset")?.addEventListener("click", () => {
    store.set(FOLD_KEY, "");
    upper.classList.remove("lib-folded");
    if (COMPACT.matches) setDock(colorWs() ? "inspector" : "library");
    setMore(false);
    nudge();
  });

  /* ── Top bar: the "⋯" menu for layout and track height ─────────────────── */
  const topbar = document.querySelector(".topbar");
  const moreBtn = document.getElementById("btnTopMore");
  const tools = document.getElementById("layoutTools");
  const moreOpen = () => !!topbar && topbar.classList.contains("more-open");
  function setMore(open) {
    if (!topbar || !moreBtn || !tools) return;
    topbar.classList.toggle("more-open", open);
    moreBtn.setAttribute("aria-expanded", String(open));
    if (open) {
      const r = moreBtn.getBoundingClientRect();
      tools.style.setProperty("--more-top", Math.round(r.bottom + 6) + "px");
      tools.style.setProperty("--more-right", Math.max(6, Math.round(window.innerWidth - r.right)) + "px");
    }
  }
  if (topbar && moreBtn && tools) {
    moreBtn.addEventListener("click", () => setMore(!moreOpen()));
    document.addEventListener("pointerdown", (e) => {
      if (moreOpen() && !tools.contains(e.target) && !moreBtn.contains(e.target)) setMore(false);
    }, true);
    document.addEventListener("keydown", (e) => {
      if (e.key !== "Escape" || !moreOpen()) return;
      e.stopPropagation();
      setMore(false);
      moreBtn.focus();
    }, true);
    window.addEventListener("resize", () => { if (moreOpen()) setMore(true); });
  }

  /* ── Rows and the rail scroll when they run out of room. A soft edge shows
     there is more (classes more-l / more-r / more-t / more-b), and a mouse
     wheel scrolls a row sideways (not only a trackpad). ─────────────────── */
  const edgeWatch = typeof ResizeObserver === "function"
    ? new ResizeObserver((entries) => { for (const en of entries) markEdges(en.target); }) : null;
  function markEdges(n) {
    const x = n.scrollWidth - n.clientWidth > 1, y = n.scrollHeight - n.clientHeight > 1;
    n.classList.toggle("more-l", x && n.scrollLeft > 1);
    n.classList.toggle("more-r", x && n.scrollLeft < n.scrollWidth - n.clientWidth - 1);
    n.classList.toggle("more-t", y && n.scrollTop > 1);
    n.classList.toggle("more-b", y && n.scrollTop < n.scrollHeight - n.clientHeight - 1);
  }
  function watchEdges(n, sideways) {
    if (!n) return;
    n.addEventListener("scroll", () => markEdges(n), { passive: true });
    if (edgeWatch) { edgeWatch.observe(n); for (const kid of n.children) edgeWatch.observe(kid); }
    if (sideways) {
      n.addEventListener("wheel", (e) => {
        if (n.scrollWidth <= n.clientWidth + 1 || Math.abs(e.deltaX) >= Math.abs(e.deltaY)) return;
        n.scrollLeft += e.deltaY;
        e.preventDefault();
      }, { passive: false });
    }
    markEdges(n);
  }
  watchEdges(document.querySelector(".panel.monitor > .panel-head > .panel-head-actions"), true);
  watchEdges(document.getElementById("sideTabs"), true);
  watchEdges(rail, false);

  applyMode();
  self.WackoLayout = { setDock, setFold, get dock() { return dock; }, get folded() { return folded(); } };
})();
