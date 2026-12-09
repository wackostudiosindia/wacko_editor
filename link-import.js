/* Import from a link: whatever someone pastes.

   1. A link to a file (…/clip.mp4, a CDN URL, a Dropbox or Google Drive share)
      downloads as it is (import-url.js, with its SSRF guards).
   2. A post on YouTube, Instagram, TikTok, X, Facebook, Vimeo, Reddit and the
      other sites yt-dlp knows is downloaded by yt-dlp, when it is installed
      (like ffmpeg, an optional tool found on PATH: brew / winget / pip install
      yt-dlp). Its catch-all "generic" extractor is turned off, so it only ever
      talks to the sites it knows, never to an address a page points it at.
   3. Any other page: the video or picture it names for link previews
      (og:video, og:image, twitter:image, JSON-LD), downloaded through the same
      guarded downloader.

   want "video" (the default) takes a post's video, or its picture when it has
   no video; want "image" takes the picture (a photo post's photo, a video's
   thumbnail). The file is named after the post's title. */
"use strict";
const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawn, spawnSync } = require("child_process");
const {
  downloadImportUrl, parseImportUrl, assertPublicTarget, kindFromName, safeName, openUniqueFile,
  ffmpegAvailable, MAX_BYTES,
} = require("./import-url");

/* Sites whose links are posts, not files: go straight to yt-dlp (or the page's tags). */
const SOCIAL_HOSTS = [
  "youtube.com", "youtu.be", "youtube-nocookie.com", "instagram.com", "tiktok.com", "x.com", "twitter.com",
  "facebook.com", "fb.watch", "fb.com", "vimeo.com", "reddit.com", "redd.it", "twitch.tv", "dailymotion.com",
  "dai.ly", "threads.net", "threads.com", "pinterest.com", "pin.it", "linkedin.com", "snapchat.com",
  "bilibili.com", "soundcloud.com", "streamable.com", "tumblr.com", "vk.com", "rumble.com", "kick.com",
  "bsky.app", "9gag.com", "imgur.com", "loom.com", "ted.com", "flickr.com",
];
const SITE_NAMES = {
  "youtube.com": "YouTube", "youtu.be": "YouTube", "instagram.com": "Instagram", "tiktok.com": "TikTok",
  "x.com": "X", "twitter.com": "X", "facebook.com": "Facebook", "fb.watch": "Facebook", "vimeo.com": "Vimeo",
  "reddit.com": "Reddit", "threads.net": "Threads", "threads.com": "Threads", "pinterest.com": "Pinterest",
  "linkedin.com": "LinkedIn", "snapchat.com": "Snapchat",
};
const hostOf = (u) => String(u.hostname || "").toLowerCase().replace(/^www\.|^m\./, "");
const matchHost = (h, list) => list.find((d) => h === d || h.endsWith("." + d)) || null;
function isSocialHost(hostname) { return !!matchHost(String(hostname || "").toLowerCase(), SOCIAL_HOSTS); }
function siteName(u) { const d = matchHost(hostOf(u), Object.keys(SITE_NAMES)); return d ? SITE_NAMES[d] : null; }

/* Browsers yt-dlp may borrow a sign-in from (Instagram and X often want one); nothing else is passed on. */
const COOKIE_BROWSERS = ["chrome", "chromium", "edge", "firefox", "safari", "brave", "opera", "vivaldi"];

/** Share links that open a page, rewritten to the link that serves the file. */
function directShareLink(raw) {
  let u;
  try { u = new URL(String(raw || "").trim()); } catch { return String(raw || "").trim(); }
  const h = u.hostname.toLowerCase();
  if (h === "www.dropbox.com" || h === "dropbox.com") {
    if (u.searchParams.has("dl")) u.searchParams.set("dl", "1"); else u.searchParams.append("dl", "1");
    return u.href;
  }
  if (h === "drive.google.com") {
    const m = /\/file\/d\/([\w-]{10,})/.exec(u.pathname) || (u.pathname === "/open" && /^([\w-]{10,})$/.exec(u.searchParams.get("id") || ""));
    if (m) return `https://drive.usercontent.google.com/download?id=${m[1]}&export=download&confirm=t`;
  }
  return u.href;
}

/* ── reading a page ── */
const ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", "#39": "'", nbsp: " " };
function decodeEntities(s) {
  return String(s || "").replace(/&(#x[0-9a-f]+|#\d+|[a-z]+\d*);/gi, (m, e) => {
    const k = e.toLowerCase();
    if (k.startsWith("#x")) { const n = parseInt(k.slice(2), 16); return n > 0 && n < 0x110000 ? String.fromCodePoint(n) : m; }
    if (k.startsWith("#")) { const n = parseInt(k.slice(1), 10); return n > 0 && n < 0x110000 ? String.fromCodePoint(n) : m; }
    return ENTITIES[k] ?? m;
  });
}
function attrsOf(tag) {
  const out = {};
  for (const m of tag.matchAll(/([\w:.-]+)\s*=\s*("([^"]*)"|'([^']*)'|([^\s"'>]+))/g))
    out[m[1].toLowerCase()] = decodeEntities(m[3] ?? m[4] ?? m[5] ?? "");
  return out;
}
/** The video, picture and title a page names for link previews. URLs are absolute and https (http ones are
    upgraded; allowHttp keeps them, for the loopback test fixture — the downloader still decides what it fetches). */
function pageMedia(html, pageUrl, { allowHttp = false } = {}) {
  const meta = {};
  for (const m of String(html || "").matchAll(/<meta\b[^>]*>/gi)) {
    const a = attrsOf(m[0]);
    const key = (a.property || a.name || a.itemprop || "").toLowerCase();
    if (key && a.content != null && !(key in meta)) meta[key] = a.content.trim();
  }
  const abs = (v) => {
    if (!v) return null;
    try {
      const u = new URL(v, pageUrl);
      if (u.protocol === "http:" && !allowHttp) u.protocol = "https:";
      return u.protocol === "https:" || (allowHttp && u.protocol === "http:") ? u.href : null;
    } catch { return null; }
  };
  const videos = [], images = [];
  const isFileUrl = (v) => { try { return /\.(mp4|m4v|mov|webm)$/i.test(new URL(v).pathname); } catch { return false; } };
  const vType = (meta["og:video:type"] || "").toLowerCase();
  for (const k of ["og:video:secure_url", "og:video:url", "og:video", "twitter:player:stream"]) {
    const v = abs(meta[k]);
    if (v && (vType.startsWith("video/") || isFileUrl(v)) && !videos.includes(v)) videos.push(v);
  }
  /* a site's stock share picture (X's logo card, "default-og.png") says nothing about the post */
  const isStock = (v) => { try { return /(^|[/_.-])default[-_.]?(og|share|social|card|image|thumb)|(^|[/_.-])(og|share|social)[-_.]?default/i.test(new URL(v).pathname); } catch { return false; } };
  for (const k of ["og:image:secure_url", "og:image:url", "og:image", "twitter:image", "twitter:image:src"]) {
    const v = abs(meta[k]);
    if (v && !isStock(v) && !images.includes(v)) images.push(v);
  }
  // JSON-LD: VideoObject.contentUrl, ImageObject / thumbnailUrl
  for (const m of String(html || "").matchAll(/<script\b[^>]*type\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    let data; try { data = JSON.parse(m[1].trim()); } catch { continue; }
    const walk = (o, depth) => {
      if (!o || typeof o !== "object" || depth > 6) return;
      if (Array.isArray(o)) { for (const x of o) walk(x, depth + 1); return; }
      const type = [].concat(o["@type"] || []).join(" ");
      if (/VideoObject/.test(type)) { const v = abs(o.contentUrl); if (v && isFileUrl(v) && !videos.includes(v)) videos.push(v); }
      for (const k of ["thumbnailUrl", "image"]) {
        for (const x of [].concat(o[k] || [])) {
          const v = abs(typeof x === "string" ? x : x && (x.url || x.contentUrl));
          if (v && !images.includes(v)) images.push(v);
        }
      }
      for (const k of ["video", "@graph", "mainEntity", "associatedMedia"]) walk(o[k], depth + 1);
    };
    walk(data, 0);
  }
  const titleTag = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(String(html || ""));
  const title = (meta["og:title"] || meta["twitter:title"] || (titleTag ? decodeEntities(titleTag[1]) : "")).replace(/\s+/g, " ").trim();
  const ogType = (meta["og:type"] || "").toLowerCase();
  const isVideo = videos.length > 0 || ogType.startsWith("video") || !!meta["og:video"] || !!meta["twitter:player"];
  return { videos, images, title, isVideo };
}

/* ── yt-dlp ── */
let ytdlpFound, ytdlpCheckedAt = 0;
/** yt-dlp, if it is installed: WACKO_YTDLP, yt-dlp on PATH or in the usual install folders, or python -m yt_dlp.
    A miss is checked again after 20 s, so installing it while the editor runs is enough. */
function findYtDlp({ fresh = false } = {}) {
  if (!fresh && ytdlpFound) return ytdlpFound;
  if (!fresh && ytdlpFound === null && Date.now() - ytdlpCheckedAt < 20_000) return null;
  ytdlpCheckedAt = Date.now();
  const cands = [];
  if (process.env.WACKO_YTDLP) cands.push([process.env.WACKO_YTDLP]);
  cands.push(["yt-dlp"]);
  for (const d of ["/opt/homebrew/bin", "/usr/local/bin", path.join(os.homedir(), ".local", "bin")]) cands.push([path.join(d, "yt-dlp")]);
  cands.push(["python3", "-m", "yt_dlp"], ["python", "-m", "yt_dlp"]);
  for (const [cmd, ...pre] of cands) {
    try {
      const r = spawnSync(cmd, [...pre, "--version"], { encoding: "utf8", timeout: 20_000, windowsHide: true });
      if (r.status === 0 && /^\d{4}\.\d/.test(String(r.stdout).trim())) return (ytdlpFound = { cmd, pre, version: String(r.stdout).trim() });
    } catch { /* next */ }
  }
  return (ytdlpFound = null);
}

/** The arguments for one yt-dlp run. want: "video" (best ≤ 1080p, H.264 + AAC preferred, in MP4) or "thumb". */
function ytdlpArgs(url, workDir, { want = "video", cookiesFrom = null, maxBytes = MAX_BYTES } = {}) {
  if (cookiesFrom != null && !COOKIE_BROWSERS.includes(cookiesFrom)) throw new Error("unknown browser for sign-in: " + cookiesFrom);
  const args = [
    "--ignore-config", "--no-playlist", "--ies", "default,-generic", "--no-mtime", "--no-colors", "--newline",
    "--no-simulate", "--print", "video:WK:TITLE %(title)s", "--print", "after_move:WK:FILE %(filepath)s",
  ];
  if (cookiesFrom) args.push("--cookies-from-browser", cookiesFrom);
  if (want === "thumb") {
    args.push("--skip-download", "--write-thumbnail", "-o", "thumbnail:" + path.join(workDir, "thumb.%(ext)s"), "-o", path.join(workDir, "media.%(ext)s"));
    if (ffmpegAvailable()) args.push("--convert-thumbnails", "jpg");
  } else {
    args.push(
      "--progress", "--progress-template", "download:WK:PROG %(progress.downloaded_bytes)s %(progress.total_bytes)s %(progress.total_bytes_estimate)s %(info.vcodec)s",
      "--max-filesize", String(Math.max(1, Math.floor(maxBytes / (1024 * 1024)))) + "M",
      "-f", "bv*+ba/b", "-S", "res:1080,codec:h264,ext:mp4:m4a",
      "-o", path.join(workDir, "media.%(ext)s"));
    if (ffmpegAvailable()) args.push("--merge-output-format", "mp4");
  }
  args.push("--", url);
  return args;
}

/** yt-dlp's error line, said for a person. noVideo / unsupported mark the ones where another way may still work. */
function explainYtdlpError(stderr, u) {
  const line = (String(stderr || "").split("\n").reverse().find((l) => /ERROR:/.test(l)) || String(stderr || "").trim().split("\n").pop() || "").replace(/^.*?ERROR:\s*/, "").trim();
  // "[twitter] 123: No video … (caused by …) See https://… for more details." → "No video …"
  const said = line.replace(/^\[[\w:.-]+\]\s*[^:]{1,80}:\s*/, "").replace(/\s*\(caused by[\s\S]*$/i, "")
    .replace(/\s*See\s+https?:\/\/\S+[^.]*\.?/gi, "").replace(/\s*Use --cookies[\s\S]*$/i, "").trim();
  const site = siteName(u) || "That site";
  const err = (message, extra = {}) => Object.assign(new Error(message), { ytdlp: line }, extra);
  if (/unsupported url/i.test(line)) return err("yt-dlp doesn't know this site", { unsupported: true });
  if (/\bno video\b|there is no video|no media found|(has|contains) no video|does not contain (a |any )?video/i.test(line))
    return err("this post has no video", { noVideo: true });
  if (/timed out|connection (refused|reset|aborted)|could not resolve|name resolution|resolve host|getaddrinfo|network is unreachable|no route to host|\bssl\b|certificate/i.test(line))
    return err(`couldn't reach ${site === "That site" ? "the site" : site} from this computer: it didn't answer. Check the internet connection (the site may also be blocked on this network).`);
  if (/private video|video is private|account is private/i.test(line)) return err(`${site} says this one is private`);
  if (/login required|log ?in|sign in|cookies|rate-limit|not a bot|authentication|age[- ]restricted|confirm your age/i.test(line))
    return err(`${site} wants you signed in for this one. Choose your browser under "Sign-in" and try again (yt-dlp borrows that browser's sign-in, on this computer only).`, { login: true });
  if (/private|unavailable|not available|removed|deleted|does not exist|404/i.test(line)) return err(`${site} says this post isn't available (private, removed or region-locked)`);
  if (/max.?filesize|larger than max/i.test(line)) return err("the video is larger than the 2 GB import limit");
  if (/requested format is not available/i.test(line)) return err("no downloadable version of this video was offered");
  return err("yt-dlp couldn't download it: " + (said || line || "it stopped without saying why").slice(0, 240));
}

/** Run yt-dlp into a private folder inside destDir, then move the result into destDir under the post's title. */
function runYtdlp(yt, url, destDir, { want = "video", cookiesFrom = null, signal, onProgress, maxBytes = MAX_BYTES, timeoutMs = 60 * 60_000 } = {}) {
  fs.mkdirSync(destDir, { recursive: true });
  const work = fs.mkdtempSync(path.join(destDir, ".incoming-"));   // a dot folder: hidden from the media list
  const clean = () => { try { fs.rmSync(work, { recursive: true, force: true }); } catch {} };
  let args;
  try { args = ytdlpArgs(url, work, { want, cookiesFrom, maxBytes }); } catch (e) { clean(); return Promise.reject(e); }
  const u = new URL(url);
  return new Promise((resolve, reject) => {
    const child = spawn(yt.cmd, [...yt.pre, ...args], { windowsHide: true, stdio: ["ignore", "pipe", "pipe"] });
    let title = "", file = "", stderr = "", settled = false;
    const fail = (e) => { if (settled) return; settled = true; try { child.kill("SIGTERM"); } catch {} clean(); reject(e); };
    const timer = setTimeout(() => fail(new Error("the download took over an hour and was stopped")), timeoutMs);
    if (signal) {
      if (signal.aborted) return fail(Object.assign(new Error("aborted"), { code: "ABORT_ERR" }));
      signal.addEventListener("abort", () => fail(Object.assign(new Error("aborted"), { code: "ABORT_ERR" })), { once: true });
    }
    const onLine = (line) => {
      if (line.startsWith("WK:TITLE ")) title = line.slice(9).trim();
      else if (line.startsWith("WK:FILE ")) file = line.slice(8).trim();
      else if (line.startsWith("WK:PROG ")) {
        const [done, total, est, vcodec] = line.slice(8).trim().split(/\s+/);
        const t = Number(total) || Number(est) || 0, d = Number(done) || 0;
        const pct = t > 0 ? Math.min(100, Math.round((d / t) * 100)) : null;
        if (onProgress) onProgress({ pct, bytes: d, total: t, part: vcodec === "none" ? "sound" : "video", title });
      }
    };
    let buf = "";
    child.stdout.on("data", (c) => {
      buf += c;
      let i;
      while ((i = buf.indexOf("\n")) >= 0) { onLine(buf.slice(0, i).replace(/\r$/, "")); buf = buf.slice(i + 1); }
    });
    child.stderr.on("data", (c) => { stderr += c; if (stderr.length > 2e5) stderr = stderr.slice(-1e5); });
    child.on("error", (e) => { clearTimeout(timer); fail(new Error("couldn't start yt-dlp: " + e.message)); });
    child.on("close", (code) => {
      clearTimeout(timer);
      if (settled) return;
      if (buf) onLine(buf.trim());
      if (code !== 0) return fail(explainYtdlpError(stderr, u));
      // what it made: the file it printed, else whatever media sits in the folder
      let made = file && fs.existsSync(file) && path.dirname(path.resolve(file)) === path.resolve(work) ? file : "";
      if (!made) {
        const pick = fs.readdirSync(work).filter((f) => !/\.(part|ytdl|tmp)$/i.test(f) && kindFromName(f))
          .filter((f) => (want === "thumb" ? kindFromName(f) === "image" : kindFromName(f) !== "image"));
        made = pick.length ? path.join(work, pick[0]) : "";
      }
      if (!made) return fail(want === "thumb" ? new Error("no picture was offered for this post") : explainYtdlpError(stderr || "ERROR: no video formats found", u));
      const ext = path.extname(made).toLowerCase();
      if (!kindFromName(made)) return fail(new Error(`yt-dlp made a ${ext || "file"} the editor can't use`));
      try {
        const base = safeName((title || path.basename(made, ext)).slice(0, 100)) || "download";
        const { target, fd } = openUniqueFile(destDir, base + ext);
        fs.closeSync(fd);
        fs.renameSync(made, target);
        clean();
        settled = true;
        resolve({ target, name: path.basename(target), title, via: "yt-dlp" });
      } catch (e) { fail(e); }
    });
  });
}

/* ── the whole import ── */
/** Import whatever `raw` links to into destDir. Resolves {target, name, title, via}; via is file · yt-dlp · page.
    opts: want ("video" | "image"), cookiesFrom (a browser), signal, onProgress({phase, pct?, title?}),
    allowLoopback (tests), ytdlp (a found yt-dlp, null for none; default: look for it). */
async function importLink(raw, destDir, opts = {}) {
  const want = opts.want === "image" ? "image" : "video";
  const { signal, allowLoopback } = opts;
  const say = (phase, extra = {}) => { if (opts.onProgress) opts.onProgress({ phase, ...extra }); };
  const yt = opts.ytdlp !== undefined ? opts.ytdlp : findYtDlp();
  const href = directShareLink(raw);
  const u = parseImportUrl(href, { allowLoopback });
  await assertPublicTarget(u, { allowLoopback });
  const social = isSocialHost(u.hostname);
  const fileProgress = (bytes, total) => say("download", { pct: total ? Math.round((bytes / total) * 100) : null, bytes, total });
  const fetchFile = (link, baseName) => downloadImportUrl(link, destDir, { signal, allowLoopback, baseName, onProgress: fileProgress });

  // 1. a link to a file
  let page = null, pageErr = null;
  if (!social) {
    say("connect");
    try {
      const got = await downloadImportUrl(u.href, destDir, { signal, allowLoopback, page: true, onProgress: fileProgress });
      if (got.target) return { ...got, title: "", via: "file" };
      page = got.page;
    } catch (e) {
      // a site that turns the editor away (403, 404 for robots) may still be one yt-dlp knows
      if (e.code === "ABORT_ERR" || !yt || !/^download failed: HTTP \d/.test(e.message)) throw e;
      pageErr = e;
    }
  }

  // 2. a post on a site yt-dlp knows
  let ytErr = null;
  if (yt) {
    try {
      say("connect", { tool: "yt-dlp" });
      return await runYtdlp(yt, u.href, destDir, {
        want: want === "image" ? "thumb" : "video", cookiesFrom: opts.cookiesFrom || null, signal,
        onProgress: (p) => say("download", p),
      });
    } catch (e) {
      if (e.code === "ABORT_ERR") throw e;
      ytErr = e;
      // a picture can still come from the page's own tags; a video only when yt-dlp doesn't know the site or the post has none
      if (want === "video" && !e.unsupported && !e.noVideo) throw e;
    }
  }

  // 3. the video or picture the page names
  const site = siteName(u);
  /* Nothing usable: say why, preferring what yt-dlp found out over what the page lacked. */
  const giveUp = (fallback) => {
    if (ytErr && ytErr.login) return ytErr;
    if (ytErr && ytErr.noVideo) return new Error(want === "image"
      ? `${site || "The site"} didn't share this post's picture with the editor`
      : `this post has no video, and ${site || "the site"} didn't share a picture of it either`);
    if (ytErr && !ytErr.unsupported) return ytErr;
    return fallback;
  };
  if (!page && pageErr) throw giveUp(pageErr);
  if (!page) {
    say("connect");
    let got;
    try { got = await downloadImportUrl(u.href, destDir, { signal, allowLoopback, page: true }); }
    catch (e) { if (e.code === "ABORT_ERR") throw e; throw giveUp(e); }
    if (got.target) return { ...got, title: "", via: "file" };
    page = got.page;
  }
  const found = pageMedia(page.html, page.url, { allowHttp: !!allowLoopback });
  const base = found.title ? found.title.slice(0, 100) : "";
  if (want === "video" && !(ytErr && ytErr.noVideo)) {
    for (const v of found.videos) {
      try { return { ...(await fetchFile(v, base)), title: found.title, via: "page" }; }
      catch (e) { if (e.code === "ABORT_ERR") throw e; }
    }
    if (found.isVideo || (social && !found.images.length)) {
      throw new Error(yt
        ? `couldn't get the video from this ${site || "page"}${ytErr ? ": " + ytErr.message : ""}`
        : `${site ? site + " videos" : "Videos on this page"} need yt-dlp, a free downloader. Install it once (Mac: brew install yt-dlp · Windows: winget install yt-dlp · or pip install yt-dlp), then paste the link again. Or choose Picture to take its picture.`);
    }
  }
  for (const img of found.images) {
    try {
      const got = await fetchFile(img, base);
      if (kindFromName(got.name) === "image") return { ...got, title: found.title, via: "page" };
      try { fs.rmSync(got.target, { force: true }); } catch {}
    } catch (e) { if (e.code === "ABORT_ERR") throw e; }
  }
  throw giveUp(new Error(want === "image" ? "found no picture on that page" : "found no video or picture on that page"));
}

module.exports = {
  importLink, pageMedia, directShareLink, isSocialHost, findYtDlp, ytdlpArgs, explainYtdlpError, runYtdlp,
  decodeEntities, COOKIE_BROWSERS, SOCIAL_HOSTS,
};
