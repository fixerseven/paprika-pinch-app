// Builds the Pinch site into dist/. No dependencies: Node 20+.
// Every page is written once in src/pages/*.mjs with an HTML body and its Markdown twin,
// so humans and AI agents read the same facts. llms.txt, llms-full.txt, the agent-skills
// index, the sitemap and Cloudflare Pages headers are generated from the same list.
import { createHash } from "node:crypto";
import { cpSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { site, mcpUrl, earlyAccess } from "./site.config.mjs";

const root = dirname(fileURLToPath(import.meta.url));
const out = join(root, "dist");
const src = join(root, "src");

const ctx = { site, mcpUrl: mcpUrl(), earlyAccess: earlyAccess(), year: new Date().getFullYear() };
const fill = (s, html = false) =>
  s
    .replaceAll("{{SITE_URL}}", site.url)
    .replaceAll("{{MCP_URL}}", html ? esc(ctx.mcpUrl) : ctx.mcpUrl)
    .replaceAll("{{CONTACT_EMAIL}}", site.contactEmail);
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const write = (rel, body) => {
  const p = join(out, rel);
  mkdirSync(dirname(p), { recursive: true });
  writeFileSync(p, body);
  return body;
};
const sha256 = (buf) => "sha256:" + createHash("sha256").update(buf).digest("hex");

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
cpSync(join(src, "static"), out, { recursive: true });

const logo = readFileSync(join(src, "logo.svg"), "utf8").trim().replace(' role="img" aria-label="Pinch"', ' aria-hidden="true"');

// Pages, in nav and llms.txt order.
const pageFiles = readdirSync(join(src, "pages")).filter((f) => f.endsWith(".mjs")).sort();
const pages = [];
for (const f of pageFiles) {
  const mod = await import(pathToFileURL(join(src, "pages", f)).href);
  pages.push(mod.default);
}
pages.sort((a, b) => a.order - b.order);

// "/" -> index.html + index.md; "/agents" -> agents/index.html + agents.md
const htmlFile = (p) => (p.path === "/" ? "index.html" : `${p.path.slice(1)}/index.html`);
const mdPath = (p) => (p.path === "/" ? "/index.md" : `${p.path}.md`);
const abs = (path) => site.url + (path === "/" ? "/" : path);

const NAV = [
  { href: "/#how", label: "How it works" },
  { href: "/agents", label: "For AI agents" },
  { href: "/pricing", label: "Pricing" },
];

function layout(p, body) {
  const ld = [
    {
      "@context": "https://schema.org",
      "@type": "SoftwareApplication",
      name: site.name,
      applicationCategory: "BusinessApplication",
      operatingSystem: "Web",
      description: site.summary,
      url: site.url + "/",
    },
    ...(p.jsonld ? p.jsonld(ctx) : []),
  ];
  const current = (href) => (href === p.path ? ' aria-current="page"' : "");
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(p.title)}</title>
<meta name="description" content="${esc(p.description)}">
<link rel="canonical" href="${abs(p.path)}">
<link rel="alternate" type="text/markdown" href="${mdPath(p)}" title="This page in Markdown">
<link rel="alternate" type="text/plain" href="/llms.txt" title="llms.txt">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Pinch">
<meta property="og:title" content="${esc(p.title)}">
<meta property="og:description" content="${esc(p.description)}">
<meta property="og:url" content="${abs(p.path)}">
<meta property="og:image" content="${site.url}/og.png">
<meta name="twitter:card" content="summary_large_image">
<meta name="theme-color" content="#fffdf7" media="(prefers-color-scheme: light)">
<meta name="theme-color" content="#17150f" media="(prefers-color-scheme: dark)">
<link rel="icon" href="/icon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<link rel="stylesheet" href="/assets/site.css">
<script type="application/ld+json">${JSON.stringify(ld.length === 1 ? ld[0] : ld)}</script>
</head>
<body>
<a class="skip" href="#main">Skip to content</a>
<header class="nav">
  <div class="wrap">
    <a class="logo" href="/" aria-label="Pinch home">${logo}</a>
    <ul id="menu">
${NAV.map((n) => `      <li><a href="${n.href}"${current(n.href)}>${n.label}</a></li>`).join("\n")}
    </ul>
    <div class="end">
${site.appUrl ? `      <a class="signin" href="${site.appUrl}/login">Sign in</a>\n` : ""}      <a class="btn btn-pri btn-sm" href="${ctx.earlyAccess}">Get early access</a>
      <button class="menu-btn" type="button" aria-controls="menu" aria-expanded="false" aria-label="Open menu">
        <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true"><path d="M2 5h14M2 13h14" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>
      </button>
    </div>
  </div>
</header>
<main id="main">
${body}
</main>
<footer>
  <div class="wrap">
    <div class="brand">
      <a class="logo" href="/" aria-label="Pinch home">${logo}</a>
      <p class="muted small" style="margin-top:14px;max-width:24em">${esc(site.tagline)} Nothing posts without your yes.</p>
    </div>
    <div>
      <h4>Product</h4>
      <ul><li><a href="/#how">How it works</a></li><li><a href="/pricing">Pricing</a></li>${site.appUrl ? `<li><a href="${site.appUrl}/login">Sign in</a></li>` : ""}</ul>
    </div>
    <div>
      <h4>For AI agents</h4>
      <ul><li><a href="/agents">Connect over MCP</a></li><li><a href="/llms.txt">llms.txt</a></li><li><a href="/.well-known/agent-skills/index.json">Agent skills</a></li></ul>
    </div>
    <div>
      <h4>Contact</h4>
      <ul><li><a href="${ctx.earlyAccess}">Get early access</a></li><li><a href="${mdPath(p)}">This page in Markdown</a></li></ul>
    </div>
    <div class="fine"><span>© ${ctx.year} Pinch, made by Paprika.</span><span>Built for people who approve posts, and the AI that drafts them.</span></div>
  </div>
</footer>
<script>
(() => {
  const nav = document.querySelector(".nav");
  const btn = document.querySelector(".menu-btn");
  const onScroll = () => nav.classList.toggle("scrolled", scrollY > 4);
  addEventListener("scroll", onScroll, { passive: true }); onScroll();
  btn.addEventListener("click", () => {
    const open = nav.classList.toggle("open");
    btn.setAttribute("aria-expanded", String(open));
    btn.setAttribute("aria-label", open ? "Close menu" : "Open menu");
  });
  nav.querySelectorAll("#menu a").forEach((a) => a.addEventListener("click", () => { nav.classList.remove("open"); btn.setAttribute("aria-expanded", "false"); }));
})();
</script>
</body>
</html>
`;
}

const twins = [];
for (const p of pages) {
  write(htmlFile(p), layout(p, fill(p.html(ctx), true)));
  const md = fill(p.md(ctx)).trim() + "\n";
  write(mdPath(p).slice(1), md);
  twins.push({ p, md });
}

// 404
write(
  "404.html",
  layout(
    { path: "/404", title: "Page not found · Pinch", description: "This page doesn't exist.", order: 99 },
    `<section class="close"><div class="wrap"><h2>This page isn't here<span class="grain"></span></h2><p class="lede">The link may be old. Everything Pinch does starts on the home page.</p><div class="actions"><a class="btn btn-pri" href="/">Go to the home page</a></div></div></section>`,
  ).replaceAll(`href="/404.md"`, `href="/index.md"`),
);

// Agent skills: /.well-known/agent-skills/<name>/SKILL.md + index.json (discovery RFC v0.2.0)
const skills = [];
for (const name of readdirSync(join(src, "skills")).sort()) {
  const body = fill(readFileSync(join(src, "skills", name, "SKILL.md"), "utf8"));
  const fm = body.match(/^---\n([\s\S]*?)\n---/);
  if (!fm) throw new Error(`skills/${name}/SKILL.md has no front matter`);
  const fmName = fm[1].match(/^name:\s*(.+)$/m)?.[1].trim();
  const desc = fm[1].match(/^description:\s*(.+)$/m)?.[1].trim().replace(/^["']|["']$/g, "");
  if (fmName !== name) throw new Error(`skills/${name}: front matter name is "${fmName}"`);
  const rel = `.well-known/agent-skills/${name}/SKILL.md`;
  write(rel, body);
  skills.push({ name, type: "skill-md", description: desc, url: `/${rel}`, digest: sha256(Buffer.from(body)) });
}
write(
  ".well-known/agent-skills/index.json",
  JSON.stringify({ $schema: "https://schemas.agentskills.io/discovery/0.2.0/schema.json", skills }, null, 2) + "\n",
);

// llms.txt (llmstxt.org format) and llms-full.txt (every page's Markdown twin, in order)
write(
  "llms.txt",
  `# Pinch

> ${site.summary}

Pinch's own rule: an AI agent may draft, submit, list and check posts, but only a person approves, and every post needs a second yes on the day it goes out. Connect over MCP at ${ctx.mcpUrl} (OAuth 2.1; the person approves the connection).

## Pages

${twins.map(({ p }) => `- [${p.llmsTitle || p.title}](${site.url}${mdPath(p)}): ${p.llms}`).join("\n")}

## For AI agents

- [Connect to Pinch over MCP](${site.url}/agents.md): server URL, sign-in, tools and the rules agents follow
${skills.map((s) => `- [Skill: ${s.name}](${site.url}${s.url}): ${s.description}`).join("\n")}

## Optional

- [Everything on one page](${site.url}/llms-full.txt): all pages above as Markdown
`,
);
write(
  "llms-full.txt",
  `# Pinch: full site text\n\nSource: ${site.url}/ . Each section below is one page of the site, also served at the URL in its heading.\n\n` +
    twins.map(({ p, md }) => `<!-- ${site.url}${mdPath(p)} -->\n\n${md}`).join("\n\n---\n\n"),
);

// robots and sitemap
write(
  "robots.txt",
  `# AI crawlers and agents are welcome. Start at /llms.txt.
User-agent: *
Allow: /

Sitemap: ${site.url}/sitemap.xml
`,
);
write(
  "sitemap.xml",
  `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${pages.map((p) => `  <url><loc>${abs(p.path)}</loc></url>`).join("\n")}
</urlset>
`,
);

// Cloudflare Pages headers: Markdown served as Markdown, open CORS for agent files, Link discovery.
write(
  "_headers",
  `/*
  X-Content-Type-Options: nosniff
  Referrer-Policy: strict-origin-when-cross-origin
  Link: </llms.txt>; rel="alternate"; type="text/plain", </.well-known/agent-skills/index.json>; rel="agent-skills"; type="application/json"

/*.md
  Content-Type: text/markdown; charset=utf-8
  Access-Control-Allow-Origin: *

/llms.txt
  Content-Type: text/plain; charset=utf-8
  Access-Control-Allow-Origin: *

/llms-full.txt
  Content-Type: text/plain; charset=utf-8
  Access-Control-Allow-Origin: *

/.well-known/agent-skills/*
  Access-Control-Allow-Origin: *

/.well-known/agent-skills/index.json
  Content-Type: application/json; charset=utf-8

/.well-known/agent-skills/*/SKILL.md
  Content-Type: text/markdown; charset=utf-8

/assets/*
  Cache-Control: public, max-age=86400
`,
);

if (!existsSync(join(out, "og.png"))) console.warn("note: dist/og.png missing (share image)");
console.log(`built ${pages.length} pages, ${skills.length} skills -> ${out} (site ${site.url})`);
