/* Wacko Editor hardening: requests that used to crash the server, the security
   headers every response carries, streamed uploads, and the Wacko UI layer
   being wired into the page. Each test gets its own port and data dir. */
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { ROOT, makeDataDir, startServer, rawGet } = require("./helpers");

const NO_WATCH = { WACKO_NO_FS_WATCH: "1" };
const boot = async (t) => {
  const dir = makeDataDir(t);
  const srv = await startServer(t, dir, NO_WATCH);
  return { dir, ...srv };
};
const alive = async (base) => (await fetch(base + "/api/project")).status === 200;

test("a malformed percent-encoded path answers 400 and the server stays up", async (t) => {
  const { base, port } = await boot(t);
  const res = await rawGet(port, "/%E0%A4%A");
  assert.equal(res.status, 400);
  assert.ok(await alive(base), "the server must survive a malformed URL");
});

test("an error a route does not catch answers instead of ending the process", async (t) => {
  const { base, port } = await boot(t);
  const res = await rawGet(port, "/api/analyze?src=%25");
  assert.ok(res.status >= 400 && res.status < 600, `got ${res.status}`);
  assert.ok(await alive(base));
});

test("Range: unsatisfiable ranges answer 416, suffix ranges serve the tail", async (t) => {
  const { dir, base, port } = await boot(t);
  fs.mkdirSync(path.join(dir, "media"), { recursive: true });
  fs.writeFileSync(path.join(dir, "media", "ten.bin"), "0123456789");
  fs.writeFileSync(path.join(dir, "media", "empty.bin"), "");

  const reversed = await rawGet(port, "/media/ten.bin", { Range: "bytes=8-2" });
  assert.equal(reversed.status, 416);
  assert.equal(reversed.headers["content-range"], "bytes */10");

  const past = await rawGet(port, "/media/ten.bin", { Range: "bytes=50-" });
  assert.equal(past.status, 416);

  const empty = await rawGet(port, "/media/empty.bin", { Range: "bytes=0-" });
  assert.equal(empty.status, 416);

  const tail = await rawGet(port, "/media/ten.bin", { Range: "bytes=-3" });
  assert.equal(tail.status, 206);
  assert.equal(tail.body, "789");
  assert.equal(tail.headers["content-range"], "bytes 7-9/10");

  const mid = await rawGet(port, "/media/ten.bin", { Range: "bytes=2-4" });
  assert.equal(mid.status, 206);
  assert.equal(mid.body, "234");

  const clamp = await rawGet(port, "/media/ten.bin", { Range: "bytes=6-99" });
  assert.equal(clamp.status, 206);
  assert.equal(clamp.body, "6789");

  const junk = await rawGet(port, "/media/ten.bin", { Range: "lines=1-2" });
  assert.equal(junk.status, 200, "a range unit we don't understand serves the whole file");
  assert.equal(junk.body, "0123456789");

  assert.ok(await alive(base));
});

test("every response carries the anti-framing and same-origin headers", async (t) => {
  const { port } = await boot(t);
  for (const p of ["/", "/api/project", "/favicon.svg", "/nope.txt"]) {
    const { headers } = await rawGet(port, p);
    assert.equal(headers["x-frame-options"], "SAMEORIGIN", p);
    assert.match(headers["content-security-policy"] || "", /frame-ancestors 'self'/, p);
    assert.equal(headers["x-content-type-options"], "nosniff", p);
    assert.equal(headers["cross-origin-resource-policy"], "same-origin", p);
    assert.equal(headers["referrer-policy"], "no-referrer", p);
  }
  // SVG keeps its stricter sandbox policy
  const svg = await rawGet(port, "/favicon.svg");
  assert.match(svg.headers["content-security-policy"], /^sandbox;/);
});

test("uploads stream to disk under a fresh name and keep their bytes", async (t) => {
  const { dir, base } = await boot(t);
  const body = Buffer.alloc(3 * 1024 * 1024, 7);   // 3 MB: several chunks
  const up = (name) => fetch(`${base}/api/upload?name=${name}`, { method: "POST", body });
  const a = await (await up("clip.bin")).json();
  const b = await (await up("clip.bin")).json();
  assert.equal(a.src, "/media/clip.bin");
  assert.equal(b.src, "/media/clip_1.bin", "a second upload must not overwrite the first");
  assert.deepEqual(fs.readFileSync(path.join(dir, "media", "clip.bin")), body);
  assert.deepEqual(fs.readFileSync(path.join(dir, "media", "clip_1.bin")), body);
});

test("the editor page loads the Wacko UI layer and its brand assets ship", () => {
  const html = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
  const appAt = html.indexOf('<script src="app.js">'), uiAt = html.indexOf('<script src="wacko-ui.js">');
  assert.ok(appAt > 0 && uiAt > appAt, "wacko-ui.js must load after app.js (it drives app.js's controls)");
  const libAt = html.indexOf('<script src="wacko-library.js">');
  assert.ok(libAt > appAt && html.indexOf('<script src="templates.js">') < libAt, "wacko-library.js loads after app.js and templates.js");
  for (const tab of ["project", "sfx", "text", "svg", "elements", "effects", "transitions", "shapes", "templates"])
    assert.match(html, new RegExp(`data-tab="${tab}"`), `the library rail lacks ${tab}`);
  assert.match(html, /data-side="animate"/);
  assert.match(html, /id="animPage"/);
  assert.match(html, /id="btnCommand"/, "the top bar has the command search button");
  assert.match(html, /<title>Wacko Editor/);
  for (const f of ["icons/wacko-mark.svg", "favicon.svg", "icons/favicon-32.png", "library/fonts/Montserrat.woff2"])
    assert.ok(fs.existsSync(path.join(ROOT, f)), `${f} is missing`);
  const ui = fs.readFileSync(path.join(ROOT, "wacko-ui.js"), "utf8");
  // command search and the one-click libraries render names with text nodes only
  const layoutAt = html.indexOf('<script src="wacko-layout.js">');
  assert.ok(layoutAt > uiAt, "wacko-layout.js loads after wacko-ui.js (it wraps app.js's setSideTab)");
  // the compact dock: the rail switches to the inspector and scopes, the top bar has its overflow menu
  assert.match(html, /data-dock="inspector"/);
  assert.match(html, /data-dock="scopes"/);
  assert.match(html, /class="upper" data-dock="library"/, "the dock starts on the library so nothing flashes before the script runs");
  assert.match(html, /id="btnTopMore"[^>]*aria-controls="layoutTools"/);
  assert.match(html, /id="layoutTools"/);
  const looksAt = html.indexOf('<script src="wacko-looks.js">');
  assert.ok(libAt > layoutAt && looksAt > libAt, "wacko-looks.js loads after wacko-library.js (it adds the Filters tab to it)");
  const lutsAt = html.indexOf('<script src="luts.js">'), colorAt = html.indexOf('<script src="color.js">');
  assert.ok(lutsAt > 0 && lutsAt < colorAt, "luts.js loads before color.js (the grade's LUT stage uses it)");
  assert.match(html, /data-tab="filters"/, "the rail has the Filters tab");
  for (const f of ["wacko-ui.js", "wacko-library.js", "wacko-layout.js", "wacko-looks.js", "wacko-fx.js", "wacko-fonts.js"])
    assert.doesNotMatch(fs.readFileSync(path.join(ROOT, f), "utf8"), /\.(innerHTML|outerHTML)\s*[+]?=|insertAdjacentHTML\(/, `${f} builds UI with DOM nodes, never HTML strings`);
  // every control a command clicks by id exists in the page
  const ids = [...ui.matchAll(/click\("(btn[A-Za-z0-9]+)"/g)].map((m) => m[1]);
  assert.ok(ids.length > 30);
  for (const id of ids) assert.match(html, new RegExp(`id="${id}"`), `command targets #${id}, which index.html lacks`);
});

test("the static handler serves the app, not the data or dot-folders beside it", async (t) => {
  const { port } = await boot(t);
  for (const p of ["/index.html", "/app.js", "/wacko-library.js", "/icons/wacko-mark.svg"])
    assert.equal((await rawGet(port, p)).status, 200, p);
  // ROOT holds these when the data dir is the install dir (the default); the API serves the project, guarded
  for (const p of ["/.git/config", "/.mcp.json", "/projects/index.json", "/analysis/browser-profile/Default/Cookies",
    "/project.json", "/media/%2e%2e/project.json", "/project.corrupt-1.json", "/test/helpers.js", "/node_modules/x/package.json"])
    assert.notEqual((await rawGet(port, p)).status, 200, p + " must not be served");
});
