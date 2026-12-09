#!/usr/bin/env node
/* ═══════════════════════════════════════════════════════════════════════════
   `wacko-editor` command (npm package).

     wacko-editor          start the editor  →  http://localhost:7777
     wacko-editor mcp      run the MCP server on stdio (what agents launch)

   Installed from npm, the user's work lives in ~/WackoEditor (see paths.js), so
   an update never touches it. WACKO_DATA_DIR still overrides.
   ═══════════════════════════════════════════════════════════════════════════ */
"use strict";

const cmd = process.argv[2];

if (cmd === "mcp") {
  require("./mcp-server.js");
} else if (!cmd || cmd === "start") {
  require("./server.js");
} else if (cmd === "-v" || cmd === "--version") {
  console.log(require("./package.json").version);
} else {
  const help = cmd === "-h" || cmd === "--help";
  (help ? console.log : console.error)(
    "Usage:\n" +
    "  wacko-editor          start the editor at http://localhost:7777\n" +
    "  wacko-editor mcp      run the MCP server on stdio\n" +
    "  wacko-editor -v       print the version\n\n" +
    "Register with Claude Code:\n" +
    "  claude mcp add -s user wacko-editor -- npx -y wacko-editor mcp");
  process.exit(help ? 0 : 1);
}
