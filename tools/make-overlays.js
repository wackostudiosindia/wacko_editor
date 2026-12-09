#!/usr/bin/env node
/* Wacko Editor — writes the social overlay stickers into library/svg/social/.
   Original artwork, no platform logos. Every file follows the editor's animated
   SVG rules: CSS @keyframes in a <style>, staggered with --d (never a literal
   animation-delay), fill-mode both for one-shots, fill-box transform origins.
   Run: node tools/make-overlays.js */
"use strict";
const fs = require("fs"), path = require("path");
const OUT = path.join(__dirname, "..", "library", "svg", "social");
fs.mkdirSync(OUT, { recursive: true });

const FONT = "'Arial Black','Helvetica Neue',Arial,sans-serif";
const C = { red: "#ff3b4d", blue: "#2f80ff", pink: "#ff4f8b", gold: "#ffd166", violet: "#7b6cff", ink: "#141420", grey: "#5b5f6b", green: "#22c55e", white: "#ffffff" };
const KEYS = {
  pop: "@keyframes pop{0%{transform:scale(0);opacity:0}60%{transform:scale(1.12);opacity:1}80%{transform:scale(.96)}100%{transform:scale(1);opacity:1}}",
  rise: "@keyframes rise{0%{transform:translateY(40px);opacity:0}100%{transform:translateY(0);opacity:1}}",
  drop: "@keyframes drop{0%{transform:translateY(-140px);opacity:0}70%{transform:translateY(8px);opacity:1}100%{transform:translateY(0);opacity:1}}",
  fadeOut: "@keyframes fadeOut{0%{opacity:1}100%{opacity:0}}",
  fadeIn: "@keyframes fadeIn{0%{opacity:0}100%{opacity:1}}",
  press: "@keyframes press{0%,100%{transform:scale(1)}50%{transform:scale(.9)}}",
  ring: "@keyframes ring{0%,55%,100%{transform:rotate(0)}62%{transform:rotate(18deg)}69%{transform:rotate(-15deg)}76%{transform:rotate(10deg)}83%{transform:rotate(-6deg)}90%{transform:rotate(3deg)}}",
  ping: "@keyframes ping{0%{transform:scale(.6);opacity:.9}100%{transform:scale(1.8);opacity:0}}",
  pulse: "@keyframes pulse{0%,100%{transform:scale(1)}50%{transform:scale(1.08)}}",
  blink: "@keyframes blink{0%,49%{opacity:1}50%,100%{opacity:.25}}",
  bob: "@keyframes bob{0%,100%{transform:translateY(0)}50%{transform:translateY(-16px)}}",
  nudgeL: "@keyframes nudgeL{0%,100%{transform:translateX(0);opacity:.3}50%{transform:translateX(-26px);opacity:1}}",
  spinIn: "@keyframes spinIn{0%{transform:rotate(-200deg) scale(0);opacity:0}100%{transform:rotate(0) scale(1);opacity:1}}",
  burst: "@keyframes burst{0%{transform:scale(.2);opacity:0}30%{opacity:1}100%{transform:scale(1.4);opacity:0}}",
  draw: "@keyframes draw{0%{stroke-dashoffset:1}100%{stroke-dashoffset:0}}",
  grow: "@keyframes grow{0%{transform:scaleX(0)}100%{transform:scaleX(1)}}",
  float: "@keyframes float{0%{transform:translateY(0);opacity:0}20%{opacity:1}100%{transform:translateY(-180px);opacity:0}}",
  flicker: "@keyframes flicker{0%,100%{transform:scale(1,1)}25%{transform:scale(1.06,.94)}50%{transform:scale(.95,1.07)}75%{transform:scale(1.04,.97)}}",
  roll: "@keyframes roll{0%{transform:translateY(0)}100%{transform:translateY(-900px)}}",
  fly: "@keyframes fly{0%{transform:translate(0,0) rotate(0);opacity:1}100%{transform:translate(260px,-160px) rotate(12deg);opacity:0}}",
};
/* a cursor that glides in and clicks at (x, y) at the click fraction of `dur` */
function cursor(x, y, dur = 2.6, at = 0.55) {
  const a = Math.round(at * 100), b = Math.min(99, a + 6);
  return {
    css: `.cur{animation:cur ${dur}s cubic-bezier(.3,.7,.2,1) both}
@keyframes cur{0%{transform:translate(${x + 260}px,${y + 200}px);opacity:0}15%{opacity:1}${a - 8}%{transform:translate(${x}px,${y}px) scale(1)}${a}%{transform:translate(${x}px,${y}px) scale(.82)}${b}%{transform:translate(${x}px,${y}px) scale(1)}100%{transform:translate(${x + 30}px,${y + 40}px);opacity:1}}
.rip{transform-box:fill-box;transform-origin:center;animation:rip ${dur}s ease-out both}
@keyframes rip{0%,${a - 1}%{transform:scale(0);opacity:0}${a}%{transform:scale(.3);opacity:.8}${Math.min(100, a + 20)}%{transform:scale(1.6);opacity:0}100%{opacity:0}}`,
    svg: `<circle class="rip" cx="${x}" cy="${y}" r="38" fill="none" stroke="#fff" stroke-width="6"/>
<g class="cur"><path d="M0 0L0 46L12 35L21 54L29 50L20 32L37 32Z" fill="#fff" stroke="${C.ink}" stroke-width="4" stroke-linejoin="round"/></g>`,
    after: (s) => `${(at * dur).toFixed(2)}s`,
  };
}
const bellPath = (s = 1) => `<g transform="scale(${s})"><path d="M0 -62c-38 0-56 28-56 66c0 36-12 48-20 58h152c-8-10-20-22-20-58c0-38-18-66-56-66z"/><circle cy="-64" r="10"/><circle cy="74" r="14"/></g>`;
const heartPath = "M0 34C-70-8-50-74 0-38C50-74 70-8 0 34Z";
const check = (x, y, s = 1, color = "#fff") => `<path d="M${x - 18 * s} ${y}l${12 * s} ${12 * s} ${24 * s}-${26 * s}" fill="none" stroke="${color}" stroke-width="${8 * s}" stroke-linecap="round" stroke-linejoin="round"/>`;
const txt = (x, y, size, color, s, extra = "") => `<text x="${x}" y="${y}" font-family="${FONT}" font-size="${size}" font-weight="900" fill="${color}" text-anchor="middle" dominant-baseline="central" ${extra}>${s}</text>`;
function write(name, w, h, keys, css, body, note) {
  const style = [`.c{transform-box:fill-box;transform-origin:center}`, ...keys.map((k) => KEYS[k]), css].filter(Boolean).join("\n");
  fs.writeFileSync(path.join(OUT, name + ".svg"),
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">\n<!-- Wacko Editor overlay · ${note} -->\n<style>\n${style}\n</style>\n${body}\n</svg>\n`);
  made.push(name);
}
const made = [];

/* 1. Subscribe + click + bell ring */
{ const cu = cursor(330, 150, 3.2, 0.42);
  write("subscribe-click", 900, 300, ["pop", "fadeOut", "fadeIn", "press", "ring", "ping"],
    `.pill{animation:pop .5s cubic-bezier(.34,1.56,.64,1) both}
.press{animation:press .25s ease-in-out both}
.a{animation:fadeOut .2s linear both}.b{animation:fadeIn .25s linear both}
.bell{transform-box:fill-box;transform-origin:50% 8%;animation:ring 1.6s ease-in-out infinite}
.dot{animation:ping 1.6s ease-out infinite}
${cu.css}`,
    `<g class="c pill" style="--d:0s"><g class="c press" style="--d:1.3s">
<rect x="90" y="95" width="520" height="110" rx="55" fill="${C.red}"/>
<rect class="b" style="--d:1.34s" x="90" y="95" width="520" height="110" rx="55" fill="${C.grey}"/>
<g class="a" style="--d:1.34s">${txt(350, 150, 54, "#fff", "SUBSCRIBE")}</g>
<g class="b" style="--d:1.4s">${txt(375, 150, 50, "#fff", "SUBSCRIBED")}${check(165, 150, 1.1)}</g>
</g></g>
<g class="c pill" style="--d:1.7s"><circle cx="730" cy="150" r="74" fill="#fff"/><circle class="c dot" style="--d:2.1s" cx="730" cy="150" r="74" fill="none" stroke="#fff" stroke-width="6"/>
<g class="bell" style="--d:2.1s" fill="${C.ink}" transform="translate(730 148)">${bellPath(0.55)}</g></g>
${cu.svg}`, "subscribe button, a click, then the bell rings"); }

/* 2. Subscribe + bell (no cursor), bell rings on a loop */
write("subscribe-bell-ring", 800, 260, ["pop", "ring", "ping"],
  `.pill{animation:pop .5s cubic-bezier(.34,1.56,.64,1) both}
.bell{transform-box:fill-box;transform-origin:50% 8%;animation:ring 1.8s ease-in-out infinite}
.dot{animation:ping 1.8s ease-out infinite}`,
  `<g class="c pill" style="--d:0s"><rect x="40" y="70" width="500" height="120" rx="60" fill="${C.red}"/>${txt(290, 130, 58, "#fff", "SUBSCRIBE")}</g>
<g class="c pill" style="--d:.25s"><circle cx="660" cy="130" r="86" fill="${C.red}"/><circle class="c dot" style="--d:.6s" cx="660" cy="130" r="86" fill="none" stroke="${C.red}" stroke-width="8"/>
<g class="bell" style="--d:.6s" fill="#fff" transform="translate(660 126)">${bellPath(0.62)}</g></g>`, "subscribe pill and a ringing bell");

/* 3. Follow → Following */
{ const cu = cursor(300, 140, 3, 0.45);
  write("follow-tap", 700, 280, ["pop", "fadeOut", "fadeIn", "press"],
    `.pill{animation:pop .5s cubic-bezier(.34,1.56,.64,1) both}.press{animation:press .25s ease-in-out both}
.a{animation:fadeOut .2s linear both}.b{animation:fadeIn .25s linear both}${cu.css}`,
    `<g class="c pill" style="--d:0s"><g class="c press" style="--d:1.25s">
<rect x="110" y="85" width="480" height="110" rx="55" fill="${C.blue}"/>
<rect class="b" style="--d:1.3s" x="110" y="85" width="480" height="110" rx="55" fill="#e8ebf2"/>
<g class="a" style="--d:1.3s">${txt(350, 140, 54, "#fff", "+ FOLLOW")}</g>
<g class="b" style="--d:1.36s">${txt(370, 140, 50, C.ink, "FOLLOWING")}${check(175, 140, 1, C.ink)}</g></g></g>
${cu.svg}`, "follow button tapped to following"); }

/* 4. Like (thumbs up) with burst and +1 */
write("like-thumb", 500, 500, ["pop", "burst", "float", "press"],
  `.bg{animation:pop .5s cubic-bezier(.34,1.56,.64,1) both}.th{animation:press .3s ease-in-out both}
.fill{animation:pop .4s cubic-bezier(.34,1.56,.64,1) both}.bu{animation:burst .7s ease-out both}.up{animation:float 1.4s ease-out both}`,
  `<g class="c bg" style="--d:0s"><circle cx="250" cy="250" r="150" fill="#fff"/></g>
<circle class="c fill" style="--d:.7s" cx="250" cy="250" r="150" fill="${C.blue}"/>
<g class="c bu" style="--d:.72s" stroke="${C.gold}" stroke-width="10" stroke-linecap="round">${[0, 45, 90, 135, 180, 225, 270, 315].map((a) => `<line x1="${250 + Math.cos(a * Math.PI / 180) * 175}" y1="${250 + Math.sin(a * Math.PI / 180) * 175}" x2="${250 + Math.cos(a * Math.PI / 180) * 215}" y2="${250 + Math.sin(a * Math.PI / 180) * 215}"/>`).join("")}</g>
<g class="c th" style="--d:.6s"><path d="M178 238h40v92h-40z M232 330h88c14 0 24-10 26-22l14-70c3-16-9-30-25-30h-50l8-40c3-18-8-32-22-36l-39 82z" fill="${C.ink}"/></g>
<g class="c th" style="--d:.6s"><path class="fill" style="--d:.7s" d="M178 238h40v92h-40z M232 330h88c14 0 24-10 26-22l14-70c3-16-9-30-25-30h-50l8-40c3-18-8-32-22-36l-39 82z" fill="#fff"/></g>
<g class="up" style="--d:.8s">${txt(390, 130, 56, C.gold, "+1")}</g>`, "thumbs-up like with a burst");

/* 5. Heart double-tap with floating hearts */
write("heart-burst", 500, 500, ["pop", "burst", "float"],
  `.h{animation:pop .55s cubic-bezier(.34,1.56,.64,1) both}.bu{animation:burst .8s ease-out both}.f{animation:float 1.6s ease-out both}`,
  `<g class="c bu" style="--d:.15s"><circle cx="250" cy="250" r="170" fill="none" stroke="${C.pink}" stroke-width="10"/></g>
<g class="c h" style="--d:0s"><path d="${heartPath}" transform="translate(250 262) scale(2.6)" fill="${C.pink}"/></g>
${[[150, 330, 0.3, 0.9], [340, 340, 0.45, 0.8], [210, 300, 0.6, 0.6], [300, 310, 0.75, 0.7], [250, 350, 0.9, 0.5]].map(([x, y, d, s]) => `<g class="f" style="--d:${d}s"><path d="${heartPath}" transform="translate(${x} ${y}) scale(${s})" fill="${C.pink}"/></g>`).join("\n")}`, "heart pops with floating hearts");

/* 6. Comment below with typing dots */
write("comment-below", 820, 300, ["pop", "rise", "blink"],
  `.b{animation:pop .5s cubic-bezier(.34,1.56,.64,1) both}.t{animation:rise .45s ease-out both}.d{animation:blink .9s steps(1) infinite}`,
  `<g class="c b" style="--d:0s"><path d="M60 70h180a30 30 0 0 1 30 30v90a30 30 0 0 1-30 30h-120l-40 36v-36h-20a30 30 0 0 1-30-30v-90a30 30 0 0 1 30-30z" fill="${C.violet}"/>
<circle class="d" style="--d:.5s" cx="110" cy="145" r="14" fill="#fff"/><circle class="d" style="--d:.8s" cx="150" cy="145" r="14" fill="#fff"/><circle class="d" style="--d:1.1s" cx="190" cy="145" r="14" fill="#fff"/></g>
<g class="t" style="--d:.3s"><rect x="300" y="95" width="480" height="104" rx="20" fill="#fff"/>${txt(540, 147, 52, C.ink, "COMMENT BELOW")}</g>`, "speech bubble with typing dots");

/* 7. Share */
write("share-it", 760, 280, ["pop", "rise", "fly"],
  `.i{animation:pop .5s cubic-bezier(.34,1.56,.64,1) both}.t{animation:rise .45s ease-out both}.ar{animation:fly 1.2s ease-in both}`,
  `<g class="c i" style="--d:0s"><circle cx="140" cy="140" r="100" fill="${C.green}"/>
<g class="ar" style="--d:1.1s"><path d="M95 190c0-60 34-86 78-86v-34l50 52-50 52v-34c-36 0-58 12-78 50z" fill="#fff"/></g>
<path d="M95 190c0-60 34-86 78-86v-34l50 52-50 52v-34c-36 0-58 12-78 50z" fill="#fff" opacity=".9"/></g>
<g class="t" style="--d:.25s"><rect x="280" y="88" width="440" height="104" rx="52" fill="#fff"/>${txt(500, 140, 54, C.ink, "SHARE IT")}</g>`, "share arrow and label");

/* 8. Save this post (bookmark fills) */
write("save-post", 760, 280, ["pop", "rise", "fadeIn"],
  `.i{animation:pop .5s cubic-bezier(.34,1.56,.64,1) both}.t{animation:rise .45s ease-out both}.f{animation:fadeIn .25s linear both}`,
  `<g class="c i" style="--d:0s"><rect x="40" y="40" width="200" height="200" rx="40" fill="#fff"/>
<path d="M100 80h80v124l-40-28-40 28z" fill="none" stroke="${C.ink}" stroke-width="12" stroke-linejoin="round"/>
<path class="f" style="--d:.9s" d="M100 80h80v124l-40-28-40 28z" fill="${C.gold}" stroke="${C.ink}" stroke-width="12" stroke-linejoin="round"/></g>
<g class="t" style="--d:.25s"><rect x="280" y="88" width="450" height="104" rx="20" fill="${C.ink}"/>${txt(505, 140, 48, "#fff", "SAVE THIS POST")}</g>`, "bookmark fills in");

/* 9. Notification card: new video */
write("notification-new-video", 900, 260, ["drop", "ring"],
  `.n{animation:drop .6s cubic-bezier(.34,1.4,.64,1) both}.bell{transform-box:fill-box;transform-origin:50% 8%;animation:ring 1.8s ease-in-out infinite}`,
  `<g class="n" style="--d:0s"><rect x="30" y="30" width="840" height="200" rx="36" fill="#ffffff" fill-opacity=".96"/>
<circle cx="130" cy="130" r="64" fill="${C.red}"/><g class="bell" style="--d:.6s" fill="#fff" transform="translate(130 126)">${bellPath(0.45)}</g>
<text x="230" y="105" font-family="${FONT}" font-size="46" font-weight="900" fill="${C.ink}">New video is out!</text>
<text x="230" y="165" font-family="Arial,Helvetica,sans-serif" font-size="34" fill="${C.grey}">Tap to watch it now · just now</text></g>`, "a notification card drops in");

/* 10. Turn on notifications */
write("turn-on-notifications", 900, 240, ["pop", "ring", "ping"],
  `.p{animation:pop .5s cubic-bezier(.34,1.56,.64,1) both}.bell{transform-box:fill-box;transform-origin:50% 8%;animation:ring 1.4s ease-in-out infinite}.dot{animation:ping 1.4s ease-out infinite}`,
  `<g class="c p" style="--d:0s"><rect x="20" y="50" width="860" height="140" rx="70" fill="${C.ink}"/>
<circle cx="100" cy="120" r="52" fill="${C.gold}"/><circle class="c dot" style="--d:.4s" cx="100" cy="120" r="52" fill="none" stroke="${C.gold}" stroke-width="6"/>
<g class="bell" style="--d:.4s" fill="${C.ink}" transform="translate(100 117)">${bellPath(0.38)}</g>${txt(500, 120, 50, "#fff", "TURN ON NOTIFICATIONS")}</g>`, "bell rings in a pill");

/* 11. Link in bio */
write("link-in-bio", 700, 360, ["pop", "bob"],
  `.p{animation:pop .5s cubic-bezier(.34,1.56,.64,1) both}.ar{animation:bob 1s ease-in-out infinite}`,
  `<g class="ar" style="--d:.5s"><path d="M350 30l50 60h-32v50h-36v-50h-32z" fill="${C.gold}"/></g>
<g class="c p" style="--d:0s"><rect x="80" y="170" width="540" height="120" rx="60" fill="#fff"/>
<g fill="none" stroke="${C.violet}" stroke-width="12" stroke-linecap="round"><rect x="132" y="212" width="54" height="36" rx="18" transform="rotate(-35 159 230)"/><rect x="168" y="212" width="54" height="36" rx="18" transform="rotate(-35 195 230)"/></g>
${txt(400, 230, 56, C.ink, "LINK IN BIO")}</g>`, "link pill with a bouncing arrow");

/* 12. Live badge */
write("live-badge", 420, 200, ["pop", "blink", "ping"],
  `.p{animation:pop .45s cubic-bezier(.34,1.56,.64,1) both}.dot{animation:blink 1s steps(1) infinite}.pg{animation:ping 1s ease-out infinite}`,
  `<g class="c p" style="--d:0s"><rect x="30" y="40" width="360" height="120" rx="24" fill="${C.red}"/>
<circle class="c pg" style="--d:.3s" cx="105" cy="100" r="22" fill="#fff"/><circle class="dot" style="--d:.3s" cx="105" cy="100" r="20" fill="#fff"/>${txt(245, 100, 64, "#fff", "LIVE")}</g>`, "pulsing live badge");

/* 13. Thanks for watching */
{ const words = ["THANKS", "FOR", "WATCHING"];
  write("thanks-for-watching", 1000, 420, ["pop", "draw", "spinIn"],
    `.w{animation:pop .5s cubic-bezier(.34,1.56,.64,1) both}.u{stroke-dasharray:1;animation:draw .7s ease-out both}.s{animation:spinIn .6s ease-out both}`,
    `${words.map((w, i) => `<g class="c w" style="--d:${(i * 0.18).toFixed(2)}s">${txt(500, 95 + i * 105, 96, i === 2 ? C.gold : "#fff", w, `stroke="${C.ink}" stroke-width="10" paint-order="stroke"`)}</g>`).join("\n")}
<path class="u" style="--d:.7s" pathLength="1" d="M220 370C380 340 620 340 780 372" fill="none" stroke="${C.pink}" stroke-width="14" stroke-linecap="round"/>
<g class="c s" style="--d:.9s"><path d="M880 60l12 30 30 12-30 12-12 30-12-30-30-12 30-12z" fill="${C.gold}"/></g>
<g class="c s" style="--d:1.05s"><path d="M120 300l9 22 22 9-22 9-9 22-9-22-22-9 22-9z" fill="#fff"/></g>`, "end title with an underline and sparkles"); }

/* 14. Swipe left (carousel hint) */
write("swipe-left", 700, 240, ["pop", "nudgeL"],
  `.p{animation:pop .5s cubic-bezier(.34,1.56,.64,1) both}.ch{animation:nudgeL 1.1s ease-in-out infinite}`,
  `<g class="c p" style="--d:0s"><rect x="40" y="60" width="620" height="120" rx="60" fill="${C.ink}" fill-opacity=".85"/>${txt(440, 120, 54, "#fff", "SWIPE")}
${[0, 1, 2].map((i) => `<g class="ch" style="--d:${(i * 0.15).toFixed(2)}s"><path d="M${210 - i * 40} 90l-30 30 30 30" fill="none" stroke="${C.gold}" stroke-width="12" stroke-linecap="round" stroke-linejoin="round"/></g>`).join("")}</g>`, "chevrons nudging left");

/* 15. Tap here (ripple) */
write("tap-here", 500, 500, ["ping", "pop", "bob"],
  `.r{animation:ping 1.2s ease-out infinite}.t{animation:pop .5s cubic-bezier(.34,1.56,.64,1) both}.f{animation:bob 1.2s ease-in-out infinite}`,
  `<circle class="c r" style="--d:0s" cx="250" cy="220" r="70" fill="none" stroke="#fff" stroke-width="8"/>
<circle class="c r" style="--d:.4s" cx="250" cy="220" r="70" fill="none" stroke="#fff" stroke-width="8"/>
<circle cx="250" cy="220" r="34" fill="#fff"/>
<g class="c t" style="--d:.2s"><rect x="110" y="350" width="280" height="90" rx="45" fill="${C.gold}"/>${txt(250, 395, 44, C.ink, "TAP HERE")}</g>`, "tap ripple and label");

/* 16. Follow for more (avatar card) */
write("follow-for-more", 860, 300, ["rise", "pop", "spinIn"],
  `.card{animation:rise .5s ease-out both}.av{animation:pop .5s cubic-bezier(.34,1.56,.64,1) both}.pl{animation:spinIn .5s ease-out both}`,
  `<g class="card" style="--d:0s"><rect x="30" y="40" width="800" height="220" rx="40" fill="#fff"/>
<g class="c av" style="--d:.2s"><circle cx="150" cy="150" r="80" fill="${C.violet}"/><circle cx="150" cy="128" r="30" fill="#fff"/><path d="M98 200c8-30 30-42 52-42s44 12 52 42z" fill="#fff"/></g>
<g class="c pl" style="--d:.55s"><circle cx="212" cy="212" r="28" fill="${C.pink}"/><path d="M212 196v32M196 212h32" stroke="#fff" stroke-width="8" stroke-linecap="round"/></g>
<text x="270" y="125" font-family="${FONT}" font-size="58" font-weight="900" fill="${C.ink}">FOLLOW</text>
<text x="270" y="195" font-family="${FONT}" font-size="58" font-weight="900" fill="${C.pink}">FOR MORE</text></g>`, "avatar card with a plus");

/* 17. Like · comment · share row */
write("like-comment-share", 900, 280, ["pop", "rise"],
  `.i{animation:pop .45s cubic-bezier(.34,1.56,.64,1) both}.l{animation:rise .4s ease-out both}`,
  [[150, C.pink, `<path d="${heartPath}" transform="translate(150 126) scale(1.1)" fill="#fff"/>`, "LIKE"],
   [450, C.violet, `<path d="M400 90h100a16 16 0 0 1 16 16v50a16 16 0 0 1-16 16h-60l-24 22v-22h-16a16 16 0 0 1-16-16v-50a16 16 0 0 1 16-16z" fill="#fff"/>`, "COMMENT"],
   [750, C.green, `<path d="M712 160c0-40 22-56 52-56v-22l34 34-34 34v-22c-24 0-38 8-52 32z" fill="#fff"/>`, "SHARE"]].map(([x, col, icon, label], i) => `<g class="c i" style="--d:${(i * 0.2).toFixed(1)}s"><circle cx="${x}" cy="125" r="80" fill="${col}"/>${icon}</g>
<g class="l" style="--d:${(0.15 + i * 0.2).toFixed(2)}s">${txt(x, 245, 40, "#fff", label, `stroke="${C.ink}" stroke-width="8" paint-order="stroke"`)}</g>`).join("\n"), "three icons pop in a row");

/* 18. Views odometer */
write("views-counter", 760, 260, ["pop", "roll"],
  `.p{animation:pop .45s cubic-bezier(.34,1.56,.64,1) both}.dg{animation:roll 1.6s cubic-bezier(.2,.8,.2,1) both}`,
  `<g class="c p" style="--d:0s"><rect x="20" y="40" width="720" height="180" rx="40" fill="${C.ink}"/>
<ellipse cx="130" cy="130" rx="70" ry="44" fill="#fff"/><circle cx="130" cy="130" r="24" fill="${C.ink}"/>
<clipPath id="win"><rect x="230" y="60" width="300" height="140"/></clipPath>
<g clip-path="url(#win)"><g class="dg" style="--d:.3s">${Array.from({ length: 10 }, (_, i) => txt(380, 130 + i * 100, 96, "#fff", ["0", "12K", "48K", "96K", "150K", "290K", "480K", "650K", "820K", "1M"][i])).join("")}</g></g>
${txt(630, 130, 56, C.gold, "VIEWS")}</g>`, "views rolling up to 1M");

/* 19. Poll */
write("poll-yes-no", 720, 420, ["rise", "grow", "fadeIn"],
  `.card{animation:rise .5s ease-out both}.bar{transform-box:fill-box;transform-origin:left center;animation:grow .9s cubic-bezier(.2,.8,.2,1) both}.pc{animation:fadeIn .4s linear both}`,
  `<g class="card" style="--d:0s"><rect x="20" y="20" width="680" height="380" rx="40" fill="#fff"/>
${txt(360, 85, 48, C.ink, "WHICH ONE?")}
<rect x="60" y="140" width="600" height="96" rx="24" fill="#eef0f6"/><rect class="bar" style="--d:.5s" x="60" y="140" width="408" height="96" rx="24" fill="${C.violet}"/>
<text x="90" y="188" font-family="${FONT}" font-size="40" font-weight="900" fill="#fff" dominant-baseline="central">YES</text><g class="pc" style="--d:1.2s">${txt(610, 188, 40, C.ink, "68%")}</g>
<rect x="60" y="262" width="600" height="96" rx="24" fill="#eef0f6"/><rect class="bar" style="--d:.65s" x="60" y="262" width="192" height="96" rx="24" fill="${C.pink}"/>
<text x="90" y="310" font-family="${FONT}" font-size="40" font-weight="900" fill="#fff" dominant-baseline="central">NO</text><g class="pc" style="--d:1.3s">${txt(610, 310, 40, C.ink, "32%")}</g></g>`, "a poll whose bars fill");

/* 20. DM me (paper plane) */
write("dm-me", 760, 280, ["pop", "fly"],
  `.p{animation:pop .5s cubic-bezier(.34,1.56,.64,1) both}.pl{animation:fly 1.4s ease-in both}`,
  `<g class="c p" style="--d:0s"><rect x="40" y="90" width="440" height="110" rx="55" fill="${C.blue}"/>${txt(260, 145, 56, "#fff", "DM ME")}</g>
<g class="pl" style="--d:.8s"><path d="M520 150l200-70-70 190-40-70z" fill="#fff"/><path d="M610 200l40-120" stroke="${C.blue}" stroke-width="6"/></g>`, "a paper plane flies off");

/* 21. Trending (flame) */
write("trending", 640, 260, ["pop", "flicker"],
  `.p{animation:pop .5s cubic-bezier(.34,1.56,.64,1) both}.fl{transform-box:fill-box;transform-origin:50% 100%;animation:flicker .5s ease-in-out infinite}`,
  `<g class="c p" style="--d:0s"><rect x="20" y="60" width="600" height="140" rx="70" fill="${C.ink}"/>
<g class="fl" style="--d:.3s"><path d="M120 190c-44 0-64-30-58-64c5-28 28-38 26-74c26 16 46 40 42 70c10-6 14-18 14-28c16 16 28 36 24 58c-4 24-22 38-48 38z" fill="#ff7a1a"/><path d="M120 190c-20 0-30-14-27-30c3-14 14-20 14-36c14 10 22 22 20 36c6-4 8-8 9-14c8 10 12 20 10 30c-2 10-12 14-26 14z" fill="${C.gold}"/></g>
${txt(375, 130, 62, "#fff", "TRENDING")}</g>`, "flame flickers beside the label");

/* 22. End screen (two video slots + subscribe circle) */
write("end-screen", 1280, 720, ["pop", "rise", "ping"],
  `.v{animation:rise .5s ease-out both}.s{animation:pop .5s cubic-bezier(.34,1.56,.64,1) both}.pg{animation:ping 1.6s ease-out infinite}`,
  `<g class="v" style="--d:0s"><rect x="90" y="180" width="520" height="292" rx="22" fill="#ffffff" fill-opacity=".12" stroke="#fff" stroke-width="6"/><path d="M325 285l70 41-70 41z" fill="#fff"/>${txt(350, 520, 36, "#fff", "WATCH NEXT")}</g>
<g class="v" style="--d:.15s"><rect x="670" y="180" width="520" height="292" rx="22" fill="#ffffff" fill-opacity=".12" stroke="#fff" stroke-width="6"/><path d="M905 285l70 41-70 41z" fill="#fff"/>${txt(930, 520, 36, "#fff", "BEST OF")}</g>
<g class="c s" style="--d:.4s"><circle class="c pg" style="--d:.9s" cx="640" cy="610" r="64" fill="none" stroke="${C.red}" stroke-width="8"/><circle cx="640" cy="610" r="64" fill="${C.red}"/><path d="M612 610l20 20 36-40" fill="none" stroke="#fff" stroke-width="10" stroke-linecap="round" stroke-linejoin="round"/></g>
${txt(640, 90, 64, "#fff", "THANKS FOR WATCHING", `stroke="${C.ink}" stroke-width="10" paint-order="stroke"`)}`, "end screen layout: two video slots and subscribe");

/* 23. Cursor click (standalone) */
{ const cu = cursor(250, 230, 2.2, 0.6);
  write("cursor-click", 500, 460, [], cu.css, cu.svg, "a cursor glides in and clicks"); }

/* 24. Coming soon */
write("coming-soon", 820, 280, ["pop", "rise", "blink"],
  `.p{animation:pop .5s cubic-bezier(.34,1.56,.64,1) both}.t{animation:rise .5s ease-out both}.d{animation:blink 1s steps(1) infinite}`,
  `<g class="c p" style="--d:0s"><rect x="30" y="50" width="760" height="180" rx="30" fill="${C.gold}"/>
<g opacity=".18">${Array.from({ length: 14 }, (_, i) => `<path d="M${30 + i * 60} 230l60-180h28l-60 180z" fill="${C.ink}"/>`).join("")}</g></g>
<g class="t" style="--d:.25s">${txt(410, 140, 84, C.ink, "COMING SOON")}</g>
<circle class="d" style="--d:.6s" cx="760" cy="80" r="14" fill="${C.red}"/>`, "striped coming-soon card");

console.log(`wrote ${made.length} overlays to ${path.relative(process.cwd(), OUT)}: ${made.join(", ")}`);
