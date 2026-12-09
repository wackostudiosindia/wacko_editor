/* link-import.js: importing whatever someone pastes. A link to a file, a file
   served without a type, a page that names its video or picture, a post that
   yt-dlp downloads (a fake yt-dlp here, so the tests need neither the internet
   nor yt-dlp installed), and the errors that say what to do next. Downloads
   use a local HTTP server with allowLoopback (127.0.0.1 only). */
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const L = require("../link-import");

const MP4 = Buffer.concat([Buffer.from([0, 0, 0, 0x18]), Buffer.from("ftypisom"), Buffer.alloc(64, 1)]);
const PNG = Buffer.concat([Buffer.from([0x89]), Buffer.from("PNG\r\n\x1a\n"), Buffer.alloc(64, 2)]);
const JPG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(64, 3)]);

function tmpDir(t) {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "wk-link-"));
  t.after(() => fs.rmSync(d, { recursive: true, force: true }));
  return d;
}
const page = (head) => `<!doctype html><html><head>${head}</head><body>post</body></html>`;

async function fixture(t) {
  const server = http.createServer((req, res) => {
    const send = (type, body) => { res.writeHead(200, { "Content-Type": type }); res.end(body); };
    switch (req.url) {
      case "/file.mp4": return send("video/mp4", MP4);
      case "/blob": return send("application/octet-stream", PNG);
      case "/v.mp4": return send("video/mp4", MP4);
      case "/img.png": return send("image/png", PNG);
      case "/poster": return send("image/jpeg", JPG);
      case "/page-video": return send("text/html; charset=utf-8", page(`<meta property="og:title" content="Beach day &amp; waves"><meta property="og:type" content="video.other"><meta property="og:video" content="/v.mp4"><meta property="og:video:type" content="video/mp4"><meta property="og:image" content="/poster">`));
      case "/page-photo": return send("text/html", page(`<meta property="og:title" content="Sunset"><meta property="og:image" content="/img.png">`));
      case "/page-embed": return send("text/html", page(`<meta property="og:title" content="A talk"><meta property="og:type" content="video.other"><meta property="og:video:url" content="https://player.example.com/embed/1"><meta property="og:image" content="/poster">`));
      case "/page-empty": return send("text/html", page(`<title>Nothing here</title>`));
      default:
        if (req.url === "/yt/gone") { res.writeHead(404); return res.end(); }
        if (req.url.startsWith("/yt/")) return send("text/html", page(`<meta property="og:title" content="Post"><meta property="og:image" content="/img.png">`));
        res.writeHead(404); res.end();
    }
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  t.after(() => server.close());
  return `http://127.0.0.1:${server.address().port}`;
}

/* A stand-in for yt-dlp: it answers by the link's path and logs its arguments. */
function fakeYtdlp(t) {
  const dir = tmpDir(t);
  const script = path.join(dir, "fake-yt-dlp.js"), log = path.join(dir, "args.json");
  fs.writeFileSync(script, `
const fs = require("fs"), path = require("path");
const args = process.argv.slice(2);
fs.writeFileSync(${JSON.stringify(log)}, JSON.stringify(args));
const url = args[args.indexOf("--") + 1];
const outs = args.map((a, i) => (a === "-o" ? args[i + 1] : null)).filter(Boolean);
const media = outs.find((o) => !o.startsWith("thumbnail:"));
const thumb = (outs.find((o) => o.startsWith("thumbnail:")) || "").slice(10);
const p = new URL(url).pathname;
if (p === "/yt/video") {
  console.log("WK:TITLE My clip: part 1/2");
  console.log("WK:PROG 50 100 NA avc1"); console.log("WK:PROG 100 100 NA avc1"); console.log("WK:PROG 10 10 NA none");
  const f = media.replace("%(ext)s", "mp4");
  fs.writeFileSync(f, Buffer.concat([Buffer.from([0,0,0,0x18]), Buffer.from("ftypisom")]));
  console.log("WK:FILE " + f);
} else if (p === "/yt/video" || p === "/yt/thumb" || (p === "/yt/photo" && args.includes("--skip-download"))) {
  console.log("WK:TITLE Thumb post");
  fs.writeFileSync(thumb.replace("%(ext)s", "jpg"), Buffer.from([0xff, 0xd8, 0xff, 0xe0]));
} else if (p === "/yt/login") {
  console.error("ERROR: [Instagram] abc: Requested content is not available, rate-limit reached or login required. Use --cookies-from-browser");
  process.exit(1);
} else if (p === "/yt/gone") {
  console.error("ERROR: [twitter] 1: No video could be found in this tweet");
  process.exit(1);
} else if (p === "/yt/photo") {
  console.error("ERROR: [Instagram] abc: There is no video in this post");
  process.exit(1);
} else {
  console.error("ERROR: Unsupported URL: " + url);
  process.exit(1);
}
`);
  return { yt: { cmd: process.execPath, pre: [script], version: "test" }, args: () => JSON.parse(fs.readFileSync(log, "utf8")) };
}
const opts = (extra) => ({ allowLoopback: true, ytdlp: null, ...extra });

test("pageMedia reads a page's video, picture and title from its preview tags", () => {
  const html = `<title>Fallback</title>
    <meta property="og:title" content="Sunset &amp; surf &#8212; day 2">
    <meta content="https://cdn.example.com/v/clip.mp4?a=1&amp;b=2" property="og:video:secure_url">
    <meta property="og:video" content="https://www.example.com/embed/9">
    <meta property="og:image" content="/img/poster.jpg">
    <meta name="twitter:image" content="http://cdn.example.com/a.jpg">
    <script type="application/ld+json">{"@type":"VideoObject","contentUrl":"https://cdn.example.com/b.webm","thumbnailUrl":["https://cdn.example.com/t.jpg"]}</script>`;
  const m = L.pageMedia(html, "https://example.com/post/1");
  assert.deepEqual(m.videos, ["https://cdn.example.com/v/clip.mp4?a=1&b=2", "https://cdn.example.com/b.webm"], "only links to video files; an embed page is not a video file");
  assert.deepEqual(m.images, ["https://example.com/img/poster.jpg", "https://cdn.example.com/a.jpg", "https://cdn.example.com/t.jpg"], "relative links resolve; http is upgraded");
  assert.equal(m.title, "Sunset & surf — day 2");
  assert.equal(m.isVideo, true);
  assert.equal(L.pageMedia("<title>A &amp; B</title>", "https://x.test/").title, "A & B");
  assert.deepEqual(L.pageMedia("<meta property='og:image' content='javascript:alert(1)'>", "https://x.test/").images, []);
  assert.deepEqual(L.pageMedia("<meta property='og:image' content='https://abs.twimg.com/x-web/assets/og/default-og.a2e1.jpg'>", "https://x.com/").images, [],
    "a site's stock share card is not the post's picture");
});

test("share links that open a page become links to the file", () => {
  assert.equal(L.directShareLink("https://www.dropbox.com/scl/fi/abc/clip.mp4?rlkey=x&dl=0"), "https://www.dropbox.com/scl/fi/abc/clip.mp4?rlkey=x&dl=1");
  assert.equal(L.directShareLink("https://www.dropbox.com/s/abc/clip.mp4"), "https://www.dropbox.com/s/abc/clip.mp4?dl=1");
  assert.equal(L.directShareLink("https://drive.google.com/file/d/1AbCdEfGhIjKlMnOp/view?usp=sharing"),
    "https://drive.usercontent.google.com/download?id=1AbCdEfGhIjKlMnOp&export=download&confirm=t");
  assert.equal(L.directShareLink("https://cdn.example.com/a.mp4"), "https://cdn.example.com/a.mp4");
  assert.ok(L.isSocialHost("www.youtube.com") && L.isSocialHost("youtu.be") && L.isSocialHost("m.facebook.com") && L.isSocialHost("www.instagram.com"));
  assert.ok(!L.isSocialHost("notyoutube.com") && !L.isSocialHost("cdn.example.com"));
});

test("a file link downloads; a file without a type is known by its first bytes", async (t) => {
  const base = await fixture(t), dir = tmpDir(t);
  const a = await L.importLink(base + "/file.mp4", dir, opts());
  assert.equal(a.via, "file"); assert.equal(a.name, "file.mp4");
  const b = await L.importLink(base + "/blob", dir, opts());
  assert.equal(b.name, "blob.png", "octet-stream with PNG bytes is a .png");
  assert.deepEqual(fs.readFileSync(b.target), PNG, "the bytes held back to look at are written too");
});

test("a page's video, or its picture, downloads under the post's title", async (t) => {
  const base = await fixture(t), dir = tmpDir(t);
  const seen = [];
  const v = await L.importLink(base + "/page-video", dir, opts({ onProgress: (p) => seen.push(p.phase) }));
  assert.equal(v.via, "page"); assert.equal(v.name, "Beach day _ waves.mp4"); assert.equal(v.title, "Beach day & waves");
  assert.ok(seen.includes("connect"));
  const pic = await L.importLink(base + "/page-video", dir, opts({ want: "image" }));
  assert.equal(pic.name, "Beach day _ waves.jpg", "Picture takes the poster, typed by its bytes");
  const photo = await L.importLink(base + "/page-photo", dir, opts());
  assert.equal(photo.name, "Sunset.png", "a post with no video gives its picture");
});

test("a video page whose video only yt-dlp can get says how to get it", async (t) => {
  const base = await fixture(t), dir = tmpDir(t);
  await assert.rejects(L.importLink(base + "/page-embed", dir, opts()), /need yt-dlp.*brew install yt-dlp/s);
  const pic = await L.importLink(base + "/page-embed", dir, opts({ want: "image" }));
  assert.equal(pic.name, "A talk.jpg", "but its picture can still be taken");
  await assert.rejects(L.importLink(base + "/page-empty", dir, opts()), /found no video or picture/);
  assert.deepEqual(fs.readdirSync(dir).sort(), ["A talk.jpg"], "failed imports leave nothing behind");
});

test("yt-dlp downloads a post: safe arguments, progress, the title as the name", async (t) => {
  const base = await fixture(t), dir = tmpDir(t), fake = fakeYtdlp(t);
  const prog = [];
  const got = await L.importLink(base + "/yt/video", dir, opts({ ytdlp: fake.yt, onProgress: (p) => p.phase === "download" && prog.push(p) }));
  assert.equal(got.via, "yt-dlp");
  assert.equal(got.name, "My clip_ part 1_2.mp4");
  assert.equal(got.title, "My clip: part 1/2");
  assert.deepEqual(prog.map((p) => [p.pct, p.part]), [[50, "video"], [100, "video"], [100, "sound"]]);
  const args = fake.args();
  for (const a of ["--ignore-config", "--no-playlist"]) assert.ok(args.includes(a), a);
  assert.equal(args[args.indexOf("--ies") + 1], "default,-generic", "yt-dlp only talks to sites it knows");
  assert.equal(args[args.length - 2], "--", "the link can never be read as an option");
  assert.ok(!args.includes("--cookies-from-browser"), "no sign-in unless asked");
  assert.deepEqual(fs.readdirSync(dir), ["My clip_ part 1_2.mp4"], "its work folder is gone");
});

test("yt-dlp errors: sign-in, no video (then the picture), and the Picture choice", async (t) => {
  const base = await fixture(t), dir = tmpDir(t), fake = fakeYtdlp(t);
  await assert.rejects(L.importLink(base + "/yt/login", dir, opts({ ytdlp: fake.yt })), (e) => e.login && /signed in.*Sign-in/s.test(e.message));
  await L.importLink(base + "/yt/login", dir, opts({ ytdlp: fake.yt, cookiesFrom: "firefox" })).catch(() => {});
  const args = fake.args();
  assert.equal(args[args.indexOf("--cookies-from-browser") + 1], "firefox");
  await assert.rejects(L.importLink(base + "/yt/login", dir, opts({ ytdlp: fake.yt, cookiesFrom: "chrome --exec rm" })), /unknown browser/);
  const photo = await L.importLink(base + "/yt/photo", dir, opts({ ytdlp: fake.yt }));
  assert.equal(photo.via, "page"); assert.equal(photo.name, "Post.png", "a post with no video: its picture from the page");
  const thumb = await L.importLink(base + "/yt/thumb", dir, opts({ ytdlp: fake.yt, want: "image" }));
  assert.equal(thumb.via, "yt-dlp"); assert.equal(thumb.name, "Thumb post.jpg");
  assert.ok(fake.args().includes("--skip-download"));
  // a site yt-dlp doesn't know falls through to the page's own tags
  const v = await L.importLink(base + "/page-video", dir, opts({ ytdlp: fake.yt }));
  assert.equal(v.via, "page");
  // no video, and a page that won't open: yt-dlp's reason, not the page's 404
  await assert.rejects(L.importLink(base + "/yt/gone", dir, opts({ ytdlp: fake.yt })), /has no video, and the site didn't share a picture/);
  await assert.rejects(L.importLink(base + "/yt/gone", dir, opts({ ytdlp: fake.yt, want: "image" })), /didn't share this post's picture/);
  assert.ok(!fs.readdirSync(dir).some((f) => f.startsWith(".incoming")), "no work folders left");
});

test("explainYtdlpError says it for a person", () => {
  const ig = new URL("https://www.instagram.com/p/x/"), yt = new URL("https://www.youtube.com/watch?v=x");
  assert.match(L.explainYtdlpError("ERROR: [youtube] x: Private video. Sign in if you've been granted access", yt).message, /YouTube says this one is private/);
  assert.match(L.explainYtdlpError("ERROR: [youtube] x: Video unavailable. This video has been removed", yt).message, /isn't available/);
  assert.match(L.explainYtdlpError("ERROR: [Instagram] x: login required", ig).message, /^Instagram wants you signed in/);
  assert.ok(L.explainYtdlpError("ERROR: Unsupported URL: https://a.test/", ig).unsupported);
  assert.match(L.explainYtdlpError("ERROR: something new broke", yt).message, /yt-dlp couldn't download it: something new broke/);
  assert.ok(L.explainYtdlpError("ERROR: [twitter] 18636: No video could be found in this tweet", new URL("https://x.com/a/status/1")).noVideo);
  assert.match(L.explainYtdlpError("ERROR: [TikTok] 674: Unable to download webpage: Failed to perform, curl: (28) Connection timed out after 20001 milliseconds. See https://curl.se/libcurl/c/libcurl-errors.html first for more details. (caused by TransportError('x'))",
    new URL("https://www.tiktok.com/@a/video/1")).message, /^couldn't reach TikTok from this computer/);
  assert.equal(L.explainYtdlpError("ERROR: [foo] 12: Something odd happened. See https://example.com/faq for more details. (caused by <HTTPError 500>)", yt).message,
    "yt-dlp couldn't download it: Something odd happened.", "the extractor tag, links and Python detail are left out");
});

test("social links never reach a private address, with or without yt-dlp", async () => {
  for (const raw of ["https://127.0.0.1/watch?v=x", "https://localhost/reel/1", "http://www.youtube.com/watch?v=x", "file:///etc/passwd"])
    await assert.rejects(L.importLink(raw, os.tmpdir(), { ytdlp: null }), /https|blocked|invalid/i, raw);
});
