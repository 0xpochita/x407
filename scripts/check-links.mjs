import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const IGNORE_DIRS = new Set(["node_modules", ".git", ".next", "lib", "out", "cache", "dist"]);

function walkMd(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (IGNORE_DIRS.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walkMd(full, out);
    else if (entry.isFile() && entry.name.endsWith(".md")) out.push(full);
  }
  return out;
}

function stripCode(md) {
  const withoutFences = md.replace(/```[\s\S]*?```/g, "");
  return withoutFences.replace(/`[^`\n]+`/g, "");
}

const files = walkMd(ROOT).sort();
const failures = [];
let linkCount = 0;

for (const file of files) {
  const raw = fs.readFileSync(file, "utf8");
  const cleaned = stripCode(raw);
  const relFile = path.relative(ROOT, file);
  const re = /!?\[[^\]]*\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g;
  for (const m of cleaned.matchAll(re)) {
    const target = m[1];
    if (
      target.startsWith("http://") ||
      target.startsWith("https://") ||
      target.startsWith("mailto:") ||
      target.startsWith("data:") ||
      target.startsWith("#")
    ) {
      continue;
    }
    linkCount++;
    const cleanTarget = target.split("#")[0].split("?")[0];
    if (!cleanTarget) continue;
    const resolved = path.resolve(path.dirname(file), cleanTarget);
    if (!fs.existsSync(resolved)) {
      failures.push(`${relFile}: broken link -> ${target}`);
    }
  }
}

if (failures.length > 0) {
  for (const f of failures) console.error(`FAIL: ${f}`);
  process.exit(1);
}

console.log(`check:links ok (${files.length} markdown files, ${linkCount} relative links)`);
