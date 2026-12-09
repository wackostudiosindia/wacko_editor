/* Wacko Editor — the Text tab's Basic styles and font pairs.
   Basic: plain titles with no animation (title, subtitle, body, caption, label,
   quote). Pairs: a heading and a subline in two faces that go together; one
   click puts both at the playhead, the subline parented to the heading so they
   move as one. Hindi pairs use Devanagari faces. Fonts are Google Fonts (OFL),
   loaded on first use. No innerHTML. */
(function () {
  "use strict";
  const W = self.WackoLibrary;
  if (!W) return;
  const { el, tile, freeLane, refreshSoon } = W.kit;
  const HI = { h: "आपका बड़ा आइडिया", s: "एक लाइन जो कहानी बताए" };
  const BASIC = [
    { id: "plain", name: "Plain title", props: { font: "Inter", weight: 700, fontSize: 84, textShadow: 6 } },
    { id: "subtitle", name: "Subtitle", props: { font: "Inter", weight: 500, fontSize: 44, textShadow: 6, text: "Subtitle" } },
    { id: "body", name: "Body text", props: { font: "Roboto", weight: 400, fontSize: 34, align: "left", boxW: 720, boxH: 220, vAlign: "top", textShadow: 4, text: "Write a few lines here. The box wraps them." } },
    { id: "caption", name: "Caption", props: { font: "Roboto", weight: 500, fontSize: 38, bgColor: "#000000", bgOpacity: 0.6, textShadow: 0, text: "A caption on a bar", yk: 0.36 } },
    { id: "label", name: "Label", props: { font: "Montserrat", weight: 600, fontSize: 30, uppercase: true, letterSpacing: 6, textShadow: 0, text: "Label" } },
    { id: "quote", name: "Quote", props: { font: "Lora", italic: true, bold: false, weight: 400, fontSize: 56, textShadow: 8, text: "“A line worth quoting.”" } },
  ];
  /* [name, heading font, weight, subline font, weight, heading anim, heading colour, subline colour, hindi?] */
  const PAIRS = [
    ["Editorial", "Playfair Display", 700, "Inter", 400, "clip-reveal"],
    ["Bold modern", "Bebas Neue", 400, "Montserrat", 500, "rise-mask", "#ffffff", "#ffd166"],
    ["Headline", "Anton", 400, "Roboto", 400, "word-slide"],
    ["Luxury", "Cinzel", 600, "Lato", 300, "clip-reveal", "#f5e6c8", "#d9c08a"],
    ["Magazine", "Abril Fatface", 400, "Poppins", 400, "zoom-in"],
    ["Punchy", "Archivo Black", 400, "Inter", 400, "word-pop", "#ffd166"],
    ["Elegant", "Cormorant Garamond", 600, "Montserrat", 400, "rise-mask"],
    ["Sport", "Oswald", 600, "Open Sans", 400, "word-slide", "#ffffff", "#22d3ee"],
    ["Wedding", "Great Vibes", 400, "Lato", 300, "clip-reveal", "#fff4ea", "#f2d3c2"],
    ["Playful", "Pacifico", 400, "Nunito", 600, "bounce", "#ff9ecb"],
    ["Tech", "Unbounded", 700, "Space Grotesk", 400, "glitch-type", "#7df9ff"],
    ["Studio", "Syne", 800, "DM Sans", 400, "letter-pop"],
    ["Retro pop", "Righteous", 400, "Poppins", 300, "drop", "#ff6ec7"],
    ["Neon retro", "Monoton", 400, "Space Mono", 400, "flip", "#ff6ec7", "#7df9ff"],
    ["Café", "Lobster", 400, "Raleway", 400, "blur-in", "#ffe0b2"],
    ["News", "Fjalla One", 400, "Merriweather", 400, "rise-mask"],
    ["Clean serif", "DM Serif Display", 400, "DM Sans", 400, "blur-in"],
    ["Handmade", "Permanent Marker", 400, "Kalam", 400, "word-pop", "#ffffff", "#ffd166"],
    ["Gaming", "Russo One", 400, "Roboto Condensed", 400, "swarm", "#7cff6b"],
    ["Vintage", "Josefin Sans", 700, "Libre Baskerville", 400, "typewriter", "#f3e3c3"],
    ["Fitness", "Teko", 600, "Barlow", 500, "spin-in", "#ff3b4d"],
    ["Classic", "Marcellus", 400, "Lora", 400, "clip-reveal"],
    ["Hindi bold", "Rozha One", 400, "Mukta", 500, "rise-mask", "#ffd166", "#ffffff", true],
    ["Hindi festive", "Yatra One", 400, "Hind", 400, "word-pop", "#ff9f43", "#ffffff", true],
    ["Hindi classic", "Tiro Devanagari Hindi", 400, "Noto Sans Devanagari", 400, "clip-reveal", "#ffffff", "#e6e6e6", true],
  ];
  const loaded = new Set();
  const load = (f) => { if (!loaded.has(f)) { loaded.add(f); try { ensureFont(f); } catch { } } };

  function addClips(specs, label) {
    const start = Math.max(0, state.time), dur = 4;
    pushUndo();
    const made = [];
    for (const s of specs) {
      const track = freeLane(start, start + dur);
      if (!track) break;
      const c = { id: "c_" + uid(), mediaId: null, kind: "text", track, start, in: 0, duration: dur, name: s.name, props: { ...DEFAULT_PROPS, ...s.props } };
      if (s.parentOf != null && made[s.parentOf]) c.parent = made[s.parentOf].id;
      if (s.transitionIn) c.transitionIn = s.transitionIn;
      project.clips.push(c);
      made.push(c);
      load(c.props.font);
    }
    if (!made.length) return;
    selectClip(made[0].id);
    state.dirtyTimeline = true;
    scheduleSave();
    toast(`${label} added at the playhead — type your words in the Inspector`);
    refreshSoon(true);
  }
  function addBasic(b) {
    const H = project.height || 1080, p = { ...b.props };
    const yk = p.yk || 0; delete p.yk;
    addClips([{ name: b.name, props: { textAnim: "none", bold: p.weight >= 600, text: "Title", ...p, fontSize: Math.round(p.fontSize * H / 1080), y: Math.round(H * yk) } }], b.name);
  }
  function addPair(pr) {
    const [name, hf, hw, sf, sw, anim, hc = "#ffffff", sc = "#e8e8e8", hindi] = pr;
    const H = project.height || 1080, k = H / 1080;
    addClips([
      { name: `${name} heading`, props: { text: hindi ? HI.h : "Your Big Idea", font: hf, weight: hw, bold: hw >= 600, fontSize: Math.round(110 * k), color: hc, textAnim: anim, textShadow: 10, y: Math.round(-30 * k) } },
      { name: `${name} subline`, parentOf: 0, transitionIn: { type: "fade", duration: 0.6 },
        props: { text: hindi ? HI.s : "A line that sets the scene", font: sf, weight: sw, bold: sw >= 600, fontSize: Math.round(40 * k), color: sc, textAnim: "none", textShadow: 6, letterSpacing: hindi ? 0 : 1, y: Math.round(95 * k) } },
    ], `${name} pair`);
  }
  const face = (font, weight, size, text, color, extra = "") =>
    el("span", { class: "wk-pair-line", style: `font-family:'${font}';font-weight:${weight};font-size:${size}px;color:${color};${extra}`, text });
  function renderFonts(root) {
    root.append(el("div", { class: "wk-group-head" }, el("b", { text: "Basic" }), el("span", { text: "Plain text, no animation" })));
    const g1 = el("div", { class: "wk-grid" });
    for (const b of BASIC) {
      load(b.props.font);
      g1.append(tile({ name: b.name, thumb: el("span", { class: "wk-pair" }, face(b.props.font, b.props.weight, b.id === "body" ? 9 : b.id === "label" ? 9 : 15, b.id === "body" ? "Body text that wraps in a box" : b.name, "#fff", b.props.italic ? "font-style:italic" : b.props.uppercase ? "text-transform:uppercase;letter-spacing:2px" : "")), title: `${b.name} — ${b.props.font}`, onApply: () => addBasic(b) }));
    }
    root.append(g1, el("div", { class: "wk-group-head" }, el("b", { text: "Font pairs" }), el("span", { text: "A heading and a subline that go together" })));
    const g2 = el("div", { class: "wk-grid" });
    for (const pr of PAIRS) {
      const [name, hf, hw, sf, sw, , hc = "#ffffff", sc = "#cfcfcf", hindi] = pr;
      load(hf); load(sf);
      g2.append(tile({ name, sub: `${hf} + ${sf}`, title: `${name}: ${hf} heading, ${sf} subline. Click to add both at the playhead.`,
        thumb: el("span", { class: "wk-pair" }, face(hf, hw, 17, hindi ? "बड़ा आइडिया" : "Big Idea", hc), face(sf, sw, 8.5, hindi ? "कहानी की एक लाइन" : "a line that sets the scene", sc)),
        onApply: () => addPair(pr) }));
    }
    root.append(g2);
  }
  self.WackoFonts = Object.freeze({ render: renderFonts, pairs: PAIRS.map((p) => ({ name: p[0], heading: p[1], subline: p[3] })), basic: BASIC.map((b) => b.name) });
  refreshSoon(true);
})();
