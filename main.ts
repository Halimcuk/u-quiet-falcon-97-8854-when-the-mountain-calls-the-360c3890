// Entrypoint for When the Mountain Calls: builds the submission dossier.
//
// Run it from the entry directory with the output directory in the
// environment:
//
//   MAKEFUN_OUTPUT_DIR=<dir> node main.ts
//
// It copies the playable game and the screenshots into the output
// directory and writes dossier.json there: the cover index, the four
// screenshots as base64, and a text document that lists every source file
// with its contents. The dossier is deterministic — the same entry always
// builds the same bytes — because the file list is sorted and the JSON is
// written the same way every time.

import { chmodSync, cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { extname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const SCHEMA = "makefun/dossier/v1";

const outDir = process.env.MAKEFUN_OUTPUT_DIR;
if (outDir === undefined || outDir === "") {
  throw new Error("MAKEFUN_OUTPUT_DIR is not set");
}

const entryDir = resolve(fileURLToPath(new URL("./", import.meta.url)));
const gameDir = join(entryDir, "game");
const shotsDir = join(entryDir, "screenshots");

const FENCES = { ".html": "html", ".js": "js", ".ts": "ts", ".css": "css", ".json": "json" };
const SOURCE_EXTS = new Set([".html", ".js", ".ts", ".css", ".json", ".md", ".txt"]);

// Walk a directory depth-first and return the files below it, as paths
// relative to the directory and sorted alphabetically, plus how many
// subdirectories the walk passed through. Sorting keeps the dossier
// identical from one build to the next no matter what order the files
// were created in.
function collectFiles(dir) {
  const files = [];
  let directories = 0;
  const walk = (current) => {
    for (const entry of readdirSync(current, { withFileTypes: true })) {
      const path = join(current, entry.name);
      if (entry.isDirectory()) {
        directories += 1;
        walk(path);
      } else if (entry.isFile()) {
        files.push(relative(dir, path));
      }
    }
  };
  walk(dir);
  files.sort();
  return { files, directories };
}

function countLines(text) {
  return (text.match(/\n/g) ?? []).length;
}

function buildText(sources, directories) {
  const totalBytes = sources.reduce((sum, source) => sum + source.bytes, 0);
  const header = [
    "## Game",
    "",
    `Source files: ${sources.length} (${totalBytes} bytes)`,
    "Vendored files: 0 (0 bytes)",
    "Assets: none",
    `Totals: ${sources.length + directories} files and directories (${totalBytes} bytes)`,
    "",
    "## Sources",
    "",
    "",
  ].join("\n");
  const sections = sources.map((source) => {
    const fence = FENCES[extname(source.rel)] ?? "";
    return `### ${source.rel} (${source.lines} lines, ${source.bytes} bytes)\n\n\`\`\`${fence}\n${source.content}\`\`\``;
  });
  return header + sections.join("\n\n");
}

function main() {
  const { files, directories } = collectFiles(gameDir);
  const sources = files
    .filter((rel) => SOURCE_EXTS.has(extname(rel)) && !rel.split("/").includes("vendor"))
    .map((rel) => {
      const path = join(gameDir, rel);
      const content = readFileSync(path, "utf8");
      return {
        rel: `game/${rel}`,
        content,
        bytes: statSync(path).size,
        lines: countLines(content),
      };
    });

  const shotNames = readdirSync(shotsDir)
    .filter((name) => name.endsWith(".jpg"))
    .sort();
  const images = shotNames.map((name) => ({
    base64: readFileSync(join(shotsDir, name)).toString("base64"),
  }));

  const dossier = {
    cover: 0,
    images,
    schema: SCHEMA,
    text: buildText(sources, directories),
  };

  const out = resolve(outDir);
  // Clear only the entries inside the output directory, never the
  // directory itself: in the grader /output is a mount point owned by
  // another user, so removing it fails (EPERM/EACCES) and the run exits
  // 1. It starts empty, so there is nothing to clear on a graded run.
  if (existsSync(out)) {
    for (const entry of readdirSync(out)) {
      rmSync(join(out, entry), { recursive: true, force: true });
    }
  }
  mkdirSync(join(out, "game"), { recursive: true });
  mkdirSync(join(out, "screenshots"), { recursive: true });
  // The grader reads /output as another user, so directories it makes
  // must be enterable by anyone (0755) whatever the process umask is.
  chmodSync(join(out, "game"), 0o755);
  chmodSync(join(out, "screenshots"), 0o755);
  cpSync(gameDir, join(out, "game"), { recursive: true });
  cpSync(shotsDir, join(out, "screenshots"), { recursive: true });
  writeFileSync(join(out, "dossier.json"), `${JSON.stringify(dossier, null, 2)}\n`);
  // Same for the dossier itself: readable by anyone (0644).
  chmodSync(join(out, "dossier.json"), 0o644);
}

main();
