// Static server for When the Mountain Calls.
//
// Serves the game/ directory on http://localhost:8080 so the game can be
// played from a plain browser visit. Run it from the entry directory:
//
//   node serve.ts
//
// Only files inside game/ are served. The root path serves the game's
// index page, and anything outside the directory — or not on disk — is a
// 404 instead of a file leak.

import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const PORT = 8080;
const gameDir = resolve(fileURLToPath(new URL("./game/", import.meta.url)));

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
};

function notFound(res) {
  res.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
  res.end("not found\n");
}

const server = createServer(async (req, res) => {
  const path = decodeURIComponent(new URL(req.url ?? "/", "http://localhost").pathname);
  const rel = path === "/" ? "index.html" : path.replace(/^\/+/, "");
  const file = resolve(join(gameDir, normalize(rel)));
  if (file !== gameDir && !file.startsWith(`${gameDir}/`)) {
    notFound(res);
    return;
  }
  try {
    const body = await readFile(file);
    res.writeHead(200, { "content-type": TYPES[extname(file)] ?? "application/octet-stream" });
    res.end(body);
  } catch {
    notFound(res);
  }
});

server.listen(PORT, () => {
  console.log(`When the Mountain Calls is served at http://localhost:${PORT}`);
});
