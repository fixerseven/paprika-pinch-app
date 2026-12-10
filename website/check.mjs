// Checks dist/: internal links land, every page has its Markdown twin, skill digests match the files,
// llms.txt only points at files that exist, and the placeholder contact address is still flagged.
import { createHash } from "node:crypto";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { resolve } from "./serve.mjs";
import { site } from "./site.config.mjs";

const dist = fileURLToPath(new URL("./dist/", import.meta.url));
const walk = (d) => readdirSync(d).flatMap((f) => (statSync(join(d, f)).isDirectory() ? walk(join(d, f)) : [join(d, f)]));
const files = walk(dist);
const problems = [];

for (const f of files.filter((f) => f.endsWith(".html"))) {
  const html = readFileSync(f, "utf8");
  for (const [, tag, url] of html.matchAll(/<(\w+)[^>]*?\s(?:href|src)="([^"]+)"/g)) {
    if (/^(https?:|mailto:|#)/.test(url)) {
      if (tag === "a" && url.startsWith(site.url)) problems.push(`${relative(dist, f)}: absolute link to own site ${url}`);
      continue;
    }
    if (!resolve(url)) problems.push(`${relative(dist, f)}: broken link ${url}`);
  }
  const alt = html.match(/rel="alternate" type="text\/markdown" href="([^"]+)"/);
  if (!alt || !resolve(alt[1])) problems.push(`${relative(dist, f)}: no Markdown twin`);
  if (!/<h1[\s>]/.test(html) && !f.endsWith("404.html")) problems.push(`${relative(dist, f)}: no h1`);
}

const index = JSON.parse(readFileSync(join(dist, ".well-known/agent-skills/index.json"), "utf8"));
for (const s of index.skills) {
  const body = readFileSync(join(dist, s.url));
  const d = "sha256:" + createHash("sha256").update(body).digest("hex");
  if (d !== s.digest) problems.push(`skill ${s.name}: digest mismatch`);
  if (!/^[a-z0-9-]{1,64}$/.test(s.name)) problems.push(`skill ${s.name}: bad name`);
  if (!s.description || s.description.length > 1024) problems.push(`skill ${s.name}: description missing or too long`);
}

for (const [, url] of readFileSync(join(dist, "llms.txt"), "utf8").matchAll(/\]\((https?:[^)]+)\)/g)) {
  if (!url.startsWith(site.url)) continue;
  if (!resolve(url.slice(site.url.length))) problems.push(`llms.txt: ${url} does not exist`);
}

for (const f of files.filter((f) => /\.(html|md|txt)$/.test(f))) {
  const t = readFileSync(f, "utf8");
  if (/\{\{[A-Z_]+\}\}/.test(t)) problems.push(`${relative(dist, f)}: unfilled {{placeholder}}`);
}

if (problems.length) { console.error(problems.join("\n")); process.exit(1); }
console.log(`ok: ${files.length} files checked`);
