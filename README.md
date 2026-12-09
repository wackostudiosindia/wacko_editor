<div align="center">

<img src="docs/readme/banner.png" alt="Wacko Editor by Wacko Studios" width="100%">

<br>

**The video editor of [Wacko Studios](https://wackostudios.in): a full timeline, colour, audio and motion editor<br>that runs on your machine and that an AI agent can drive.**

<br>

[![Node 22+](https://img.shields.io/badge/node-22%2B-113462?style=for-the-badge&logo=nodedotjs&logoColor=white)](#-quick-start)
[![Zero dependencies](https://img.shields.io/badge/npm%20deps-0-E77249?style=for-the-badge)](#-under-the-hood)
[![MCP ready](https://img.shields.io/badge/MCP-ready-113462?style=for-the-badge)](#-let-an-ai-agent-edit)
[![Local only](https://img.shields.io/badge/runs-100%25%20local-234F8C?style=for-the-badge)](#-security)
[![MIT](https://img.shields.io/badge/license-MIT-E77249?style=for-the-badge)](#-credits-and-licence)

[**Quick start**](#-quick-start) &nbsp;·&nbsp;
[**Tour**](#-a-quick-tour) &nbsp;·&nbsp;
[**Features**](#-what-it-can-do) &nbsp;·&nbsp;
[**Shortcuts**](#-keyboard-essentials) &nbsp;·&nbsp;
[**AI agents**](#-let-an-ai-agent-edit) &nbsp;·&nbsp;
[**Security**](#-security) &nbsp;·&nbsp;
[**What's new**](#-whats-new-in-the-wacko-edition)

</div>

<br>

<img src="docs/readme/editor.jpg" alt="Wacko Editor: the library rail and Text styles on the left, the Program monitor in the middle, the Animate tab with a described motion and the Pop in and out combo on the right, and a multi-track timeline below" width="100%">

<br>

## ✱ Why Wacko Editor

Brands that blend in get scrolled past. Content has to ship fast, in every shape
(Reels, Shorts, YouTube, square ads) and still look deliberate. Wacko Editor is
the in-house cutting room of Wacko Studios:

<table>
<tr>
<td width="33%" valign="top">

### 🎬 A real NLE
Multi-track timeline, ripple / roll / slip / slide, colour wheels and scopes, a
mixer with effects, masks, tracking, motion graphics and captions. Not a toy
trimmer.

</td>
<td width="33%" valign="top">

### 🤖 Agent-ready
The whole edit is one `project.json`. Claude (or any MCP / REST client) can cut,
grade and export while you watch the timeline update live.

</td>
<td width="33%" valign="top">

### 🔒 Yours, locally
One `node server.js`, no npm install, no cloud upload. Footage stays on your
disk; the server only answers this machine.

</td>
</tr>
</table>

<br>

## 🚀 Quick start

> **You need:** [Node.js 22+](https://nodejs.org) and a Chromium browser (Chrome, Edge, Arc, Brave).
> [ffmpeg](https://ffmpeg.org/download.html) on your `PATH` is optional but recommended: it powers fast export and upload remuxing.
> [yt-dlp](https://github.com/yt-dlp/yt-dlp) is optional too: with it, **+ URL** downloads posts from YouTube, Instagram, TikTok, X and more (`brew install yt-dlp` · `winget install yt-dlp` · `pip install yt-dlp`).

```bash
cd Wacko_Editer
node server.js          # or: npm start
```

Open **http://localhost:7777**. That's it: there's nothing to install and nothing to build.

<details>
<summary><b>Options</b>: keep your work somewhere else, change the port, use it on your LAN</summary>
<br>

| Variable | What it does | Default |
|---|---|---|
| `PORT` | Port the editor listens on | `7777` |
| `WACKO_DATA_DIR` | Folder for `project.json`, `media/`, `exports/`, `analysis/` and `library/`. Point it outside the code so updates never touch your work | the app folder |
| `HOST` | Interface to bind. **Leave it alone** unless you need LAN access | `127.0.0.1` |
| `WACKO_ALLOWED_HOSTS` | Extra host names allowed to reach the editor when `HOST` is not local, e.g. `192.168.1.20` | none |
| `WACKO_AUTO_VERSION_MIN` | Minutes between automatic project versions | `10` |

```bash
WACKO_DATA_DIR=~/WackoEditor PORT=8080 node server.js
```

The environment variables keep their `WACKO_` names so existing setups and agents keep working.
</details>

<br>

## 👋 A quick tour

<table>
<tr>
<td width="50%" valign="top">
<img src="docs/readme/welcome.jpg" alt="The welcome guide: four steps from importing footage to delivering" width="100%">
<p align="center"><sub><b>Welcome guide</b>: four steps, shown on your first visit.<br>Re-open it any time from command search or Settings.</sub></p>
</td>
<td width="50%" valign="top">
<img src="docs/readme/command-search.jpg" alt="Command search listing Add commands such as Title at the playhead and Adjustment layer" width="100%">
<p align="center"><sub><b>Command search</b>: press <kbd>⌘K</kbd> / <kbd>Ctrl K</kbd> and type what you want.<br>Over 70 commands, panels and tools, with your recent ones first.</sub></p>
</td>
</tr>
</table>

| Where | What lives there |
|---|---|
| **Top bar** | Projects · the open project and its connection status · 🔍 command search · **Edit / Color** workspaces · layout and track height · settings · shortcuts · **Export** |
| **Left: library rail** | **Media** (your files: drop them here or use **+ Import** / **+ URL**), **Audio**, **Text**, **Stickers**, **Elements**, **Effects**, **Transitions**, **Shapes** and **Templates**, as tiles you add with one click |
| **Centre: Monitor** | Source / Program viewer, canvas and frame-rate presets, safe areas, export frame, proxies, transport |
| **Right: side panel** | **Inspector** (the selected clip), **Animate** (one-click motion), **Mixer**, **Color** and **Transcript** |
| **Bottom: Timeline** | Sequences · edit tools · split, gaps, delete, lift / extract · snapping and markers · zoom |

<br>

## ✨ What it can do

### One click, then fine-tune

Most of what makes a short video look finished is one click away. Then every
one of those clicks is ordinary keyframes, props and clips, so the pro tools
take over when you need more.

| Library | Click a tile to… |
|---|---|
| **Animate** (beside the Inspector) | Put a motion on the selected clips: **19 In · 18 Out · 13 Combos · 10 Emphasis · 7 Loops · 12 Camera moves**. Tiles play their motion on hover. A new In replaces the old In, and **Duration** retimes it. |
| **Describe it** (top of Animate) | Type *"pop in, float, fade out slowly"*, *"slow push in"* or *"shake on the beat"*. It shows what it understood as you type; **Enter** applies the lot. |
| **Text** | Add one of 21 title styles at the playhead, on a free lane. |
| **Effects** | Apply a look (Cinematic, Teal orange, Noir…) or an effect (VHS, film grain, RGB split, camera shake, dream glow…) to the selection. With nothing selected it goes on an adjustment layer over everything below. A second click takes an effect off. |
| **Transitions** | Put one at the cut nearest the playhead (half on each side), or on the selected clip's nearer end, with one **Length** for all. |

Every click is one undo step: the timeline toolbar now has ↶ ↷ buttons too.

**📥 Import from any link.** Paste a YouTube, Instagram, TikTok, X, Facebook or Vimeo post, a Dropbox or Google Drive share, a web page or a plain file link into **+ URL**. Pick **Video** or **Picture** (a photo post's photo, a video's thumbnail), and it downloads into your media folder, named after the post, with a progress bar. Posts come down through [yt-dlp](https://github.com/yt-dlp/yt-dlp) when it's installed; if a post needs you signed in, choose your browser under **Sign-in**. Only import what you have the rights to use.

<table>
<tr>
<td width="50%" valign="top">

**✂️ Editing**
- Multi-track timeline: up to 16 video and 16 audio lanes
- Selection, ripple, rolling, slip and slide tools
- Split, ripple delete, lift / extract, close gaps, three-point insert / overwrite
- Track targeting, locking, solo; clip disable, lock and link / unlink
- Markers, IN / OUT work area, snapping to anything
- Undo / redo plus project **versions** you can compare and restore

**🎨 Colour**
- Colour workspace with waveform, parade, vectorscope and histogram
- Lift, gamma, gain and offset wheels; exposure, white balance, curves
- Secondary corrections with qualifiers and masks
- Adjustment layers that grade everything below them

</td>
<td width="50%" valign="top">

**🔊 Audio**
- Mixer with track faders, pan, submix buses and a LUFS master meter
- EQ, compressor, limiter, gate, reverb, pitch and more, with presets
- Loudness normalise, auto-duck music under voice, denoise
- Find and cut silences; beat detection that snaps cuts to the music

**🌀 Motion, text and AI**
- Keyframes with easing, motion paths, motion blur, parenting
- Shape layers, compositions, templates and lower thirds
- Title styles, animated captions, text on a path
- In-browser speech-to-text: edit by deleting words, export SRT / VTT
- Auto-reframe to 9:16, 1:1 or 4:5; highlight reels from long footage

</td>
</tr>
<tr>
<td colspan="2" valign="top">

**📦 Delivery**: ready presets for **Reels, Shorts, TikTok, YouTube, X, LinkedIn**, master and broadcast (ProRes) files. Batch several outputs from one render, normalise loudness on export, and queue jobs. Fast export uses ffmpeg; a WebCodecs hardware path is built in too.

</td>
</tr>
</table>

Want every detail? The complete feature reference lives in **[docs/FEATURES.md](docs/FEATURES.md)**.

<br>

## ⚡ Keyboard essentials

| Keys | Action | | Keys | Action |
|---|---|---|---|---|
| <kbd>⌘/Ctrl</kbd> <kbd>K</kbd> | **Command search** | | <kbd>S</kbd> | Split at the playhead |
| <kbd>?</kbd> | All shortcuts | | <kbd>⇧</kbd> <kbd>Del</kbd> | Ripple delete |
| <kbd>Space</kbd> | Play / pause | | <kbd>G</kbd> / <kbd>⇧</kbd> <kbd>G</kbd> | Find / close a gap |
| <kbd>J</kbd> <kbd>K</kbd> <kbd>L</kbd> | Shuttle back · stop · forward | | <kbd>V</kbd> <kbd>B</kbd> <kbd>R</kbd> <kbd>Y</kbd> <kbd>U</kbd> | Select · ripple · roll · slip · slide |
| <kbd>I</kbd> / <kbd>O</kbd> | Mark IN / OUT | | <kbd>M</kbd> | Add a marker |
| <kbd>←</kbd> <kbd>→</kbd> | Step a frame (<kbd>⇧</kbd> = 1 s) | | <kbd>⇧</kbd> <kbd>Z</kbd> | Zoom the timeline to fit |
| <kbd>⌘/Ctrl</kbd> <kbd>Z</kbd> | Undo (<kbd>⇧</kbd> to redo) | | <kbd>⌘/Ctrl</kbd> <kbd>S</kbd> | Save a version |

The <kbd>?</kbd> dialog has every shortcut, with a filter box.

<br>

## 🤖 Let an AI agent edit

Wacko Editor keeps the full agent surface of the engine it is built on. Three equivalent ways in:

<table>
<tr>
<td width="33%" valign="top">

**1. MCP** (Claude Code, Claude Desktop, any MCP client)

```bash
claude mcp add -s user wacko-editor \
  -- node "/path/to/Wacko_Editer/mcp-server.js"
```

Then ask: *"Cut my clips in ./media into a 30-second reel on the beat."*

<sub>Already registered upstream Wacko Editor as <code>wacko-editor</code>? Remove it first (<code>claude mcp remove -s user wacko-editor</code>) so the tools aren't listed twice.</sub>

</td>
<td width="33%" valign="top">

**2. REST**

```bash
curl localhost:7777/api/project
curl -X PUT localhost:7777/api/project \
  -H 'Content-Type: application/json' \
  --data @project.json
```

The open editor live-reloads within about 150 ms.

</td>
<td width="33%" valign="top">

**3. The file itself**

Edit `project.json` with any tool. Bump `revision` on every write and the UI picks it up instantly.

</td>
</tr>
</table>

The agent manual, covering the schema, every prop and the recipes, is **[CLAUDE.md](CLAUDE.md)**. The MCP tools keep their `wacko_*` names (`wacko_status`, `wacko_patch_project`, `wacko_frame`, …) so existing prompts and skills work unchanged.

<br>

## 🔒 Security

Wacko Editor is a **local, single-user** app with file APIs behind it, so the server guards that boundary:

- **Localhost only.** It binds `127.0.0.1`; LAN use needs an explicit `HOST` and allow-list.
- **Host and Origin allow-lists.** These stop DNS rebinding and keep other websites from writing to your project.
- **SSRF-safe URL import.** Imports are HTTPS-only and refuse private, loopback and link-local addresses, for every file a page or post leads to as well. Remote SVGs are refused. yt-dlp runs with its catch-all extractor off, so a pasted link only reaches the sites it knows, and the link can never be read as an option.
- **Sandboxed SVG.** `.svg` media is served with a `sandbox` CSP so it can't run script on the editor's origin.

**Hardened in the Wacko edition:**

| Issue | Before | Now |
|---|---|---|
| One request with a malformed URL (`/%E0%A4%A`) | **Crashed the whole server.** Any web page you had open could do it with an `<img>` tag. | Answers `400`; a guard turns any unexpected error into a `500`, never a crash |
| A reversed or out-of-range `Range` header, or a range on an empty file | **Crashed the server** (`ERR_OUT_OF_RANGE`) | Answers `416`, with RFC 9110 suffix ranges (`bytes=-500`) handled correctly |
| Framing the editor from another site | Allowed: a page could overlay it and trick clicks (clickjacking) | `X-Frame-Options` and CSP `frame-ancestors` refuse it |
| Other sites embedding your media or files | Possible | `Cross-Origin-Resource-Policy: same-origin`, `nosniff`, `no-referrer` |
| Uploading a big camera file | Buffered whole in memory before writing | Streamed straight to disk, with no partial file left if the upload drops |
| A stray `%` in a media path | Could break the bin, Media info and Relink rendering | Shown as-is |
| Files beside the app (the default data folder is the install folder) | Served as plain files: `.git/`, `projects/` with every version, `analysis/` including the headless browser's profile | The static handler serves the app's own files only; project data goes through the guarded API |

Don't expose the port to the internet. If you must share it, put your own authentication in front.

<br>

## 🧡 What's new in the Wacko edition

- **One-click libraries.** A library rail with icons replaces the row of bin tabs. Text, Effects and Transitions are new libraries of preview tiles, and Elements and Stickers show as tiles too. See [One click, then fine-tune](#one-click-then-fine-tune).
- **Animate tab and describe-a-motion.** 66 motions (33 new: blur, glitch, elastic, swing and flash entrances and exits; punches and heartbeats; camera pushes, drifts, Ken Burns, handheld and orbit) plus 13 combos, all previewed on hover. Type the motion you want in plain words and it's applied.
- **Import from any link.** **+ URL** downloads a post's video or picture from YouTube, Instagram, TikTok, X and more, reads any page's preview video or picture, and opens Dropbox and Google Drive share links. It fixes "URL did not return a media file" on page links.
- **Looks and LUTs.** A **Filters** tab of 34 colour looks (Cinematic, Warm, Cool, Dramatic, Vintage, Black & white, Creative) with an intensity slider, plus your own `.cube` LUTs from Resolve, Premiere or any grading tool.
- **Video and body effects.** 45 GPU effects in the **Effects** tab, previewed on hover: glows, VHS, glitch, kaleidoscope, halftone, comic, thermal, 3D flips, cubes and orbits, and body effects that follow the person (glow, outline, background blur, colour pop, clones, aura).
- **Swarm rebuild and creative motion.** Particle transitions (swarm rebuild, vortex, dust scatter, shatter, pixel rain), six per-letter title entrances (swarm, drop, flip, blur, spin, glitch type) and 17 more one-click motions.
- **Fonts and font pairs.** Basic text styles, 25 heading-and-subline font pairs, and a Hindi (Devanagari) group in the font picker.
- **Hindi and Hinglish captions.** Auto-captions in English, Hindi, or Hinglish: Hindi speech written in Roman letters, the way people type it ("aaj hum samajhna chahte hain").
- **Sound effects and music.** 30 sound effects (funny, cinematic, transitions, UI) and 10 music beds, synthesized for the editor, so they're yours to use.
- **Social overlays.** 24 animated stickers: subscribe with a bell ring, follow, like, comment, share, link in bio, live, swipe, end screen and more.
- **Fits any window.** From a split-screen laptop window to a wide desktop: on narrow windows the Inspector folds into a rail button, clicking the open library tab folds it, and toolbar extras move into a ⋯ menu.
- **Undo / redo buttons** on the timeline toolbar.
- **Wacko Studios look.** Deep-navy surfaces tuned so footage reads true, one orange accent, and Montserrat bundled locally (it works offline). The W✱ mark sits in the top bar, favicon and app icons.
- **Command search** (<kbd>⌘/Ctrl</kbd> <kbd>K</kbd>). Find any of over 70 commands, panels and tools by name, with recent ones first, so you don't need to memorise the toolbar.
- **Welcome guide.** A four-step orientation on the first visit; you can turn it back on in Settings.
- **Cleaner chrome.** The timeline toolbar is grouped into tools, edits and snapping; track heights are labelled; the project status shows as a quiet dot instead of an emoji; there's an About card in Settings.
- **Accessibility.** Visible keyboard focus everywhere; **+ Import** and **Import…** reachable by keyboard; proper dialog roles; <kbd>?</kbd> opens the shortcuts.
- **Steadier numbers.** Tabular figures keep timecodes and meters from jittering during playback.
- **Security fixes.** See the [Security](#-security) table above.

<br>

## 🧱 Under the hood

```
server.js        zero-dependency HTTP server: static files, REST API, SSE live reload, ffmpeg export
app.js           the editor: timeline, compositor, keyframes, text engine, audio graph, exporters
wacko-ui.js      Wacko layer: command search, welcome guide, keyboard access
wacko-library.js one-click libraries: Animate tab, describe-a-motion, Text, Effects, Transitions
templates.js     animation presets, combos, the motion reader and motion-graphics templates
import-url.js    the guarded HTTPS downloader (no private addresses, redirects re-checked)
link-import.js   import from a link: files, social posts (yt-dlp) and pages' preview media
index.html       the single-page UI          style.css   Wacko Studios theme
mcp-server.js    stdio MCP server for AI agents (wacko_* tools)
CLAUDE.md        the agent manual: schema, props, recipes
icons/           Wacko Studios mark, favicon and app icons
library/         bundled fonts, elements, SVG animations, templates
docs/            FEATURES.md (full reference), README images
project.json · media/ · exports/ · analysis/   your work (git-ignored)
```

```bash
npm test                                  # the full test suite (node --test)
node .github/scripts/release-check.js     # versions, metadata, MCP handshake
```

<br>

## 📜 Credits and licence


<br>

<div align="center">

<img src="icons/wacko-mark.svg" alt="Wacko Studios" width="72">

**Made by [Wacko Studios](https://wackostudios.in)**<br>
<sub>Creative marketing for brands that refuse to blend in.</sub>

[Website](https://wackostudios.in) · [Instagram](https://instagram.com/wackostudios.in)

</div>
