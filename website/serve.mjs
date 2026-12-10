// Local preview of dist/ (Cloudflare Pages-style routing: /agents -> /agents/index.html).
import { createServer } from "node:http";
import { readFileSync, existsSync, statSync } from "node:fs";
import { join, extname, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const dist = fileURLToPath(new URL("./dist/", import.meta.url));
const types = { ".html": "text/html; charset=utf-8", ".css": "text/css", ".js": "text/javascript", ".svg": "image/svg+xml",
  ".png": "image/png", ".json": "application/json", ".md": "text/markdown; charset=utf-8", ".txt": "text/plain; charset=utf-8", ".xml": "application/xml" };
export function resolve(urlPath) {
  const p = normalize(decodeURIComponent(urlPath.split("?")[0].split("#")[0])).replace(/^(\.\.[/\\])+/, "");
  for (const c of [p, join(p, "index.html")]) {
    const f = join(dist, c);
    if (f.startsWith(dist) && existsSync(f) && statSync(f).isFile()) return f;
  }
  return null;
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT || 4321);
  createServer((req, res) => {
    const f = resolve(req.url);
    if (!f) { res.writeHead(404, { "content-type": types[".html"] }); return res.end(readFileSync(join(dist, "404.html"))); }
    res.writeHead(200, { "content-type": types[extname(f)] || "application/octet-stream" });
    res.end(readFileSync(f));
  }).listen(port, "127.0.0.1", () => console.log(`http://127.0.0.1:${port}/`));
}
