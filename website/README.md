# Pinch website

The public marketing site for Pinch: static HTML, no framework, no dependencies (Node 20+). It is separate from the app: nothing here talks to the Mac mini, and the app never serves these files.

```bash
cd website
npm run build     # writes dist/
npm run check     # build, then check links, Markdown twins, skill digests, llms.txt
npm run dev       # build and preview at http://127.0.0.1:4321/
```

## How it's built

- `src/pages/*.mjs`: one file per page. Each exports the page's `html` (for people) and its `md` twin (for agents), side by side so they say the same thing. Add a page by adding a file; the nav lives in `build.mjs`.
- `site.config.mjs`: every URL the site prints (site domain, app URL, MCP URL, contact email). Override with `SITE_URL`, `APP_URL`, `CONTACT_EMAIL`.
- `src/static/`: CSS, icons and the share image, copied as-is. Colours are the app's Saffron tokens.
- `src/skills/<name>/SKILL.md`: agent skills published at `/.well-known/agent-skills/`.

## What an AI agent finds (AEO kit)

| URL | What |
| --- | --- |
| `/llms.txt` | Map of the site in the llmstxt.org format |
| `/llms-full.txt` | Every page as Markdown in one file |
| `/<page>.md`, `/index.md` | Markdown twin of every page, linked with `rel="alternate" type="text/markdown"` |
| `/.well-known/agent-skills/index.json` | Skills index (discovery RFC v0.2.0, sha256 digests computed at build) |
| `/agents` | How to connect over MCP, tools and rules |
| `/robots.txt`, `/sitemap.xml` | Crawlers welcome |
| `_headers` | Markdown served as `text/markdown`, open CORS on agent files, `Link` header to the skills index |

## Hosting (proposal)

Cloudflare Pages, since hellopaprika.com's DNS is already on Cloudflare and `_headers` works there as-is.

- Build command: `cd website && node build.mjs`. Output directory: `website/dist`. Set `SITE_URL` to the chosen domain.
- Domain: not decided. `pinchhq.com` was free at Namecheap on 5 Dec 2026 (most `pinch` names are taken). Until a domain is picked, `SITE_URL` defaults to it.
- `APP_URL` stays unset until Pinch opens to clients: the site then hides Sign in and shows the MCP URL as `https://<your workspace>/mcp`. Never set it to Nath's private workspace (pinch.hellopaprika.com).

## Placeholders to settle before going live

- Pricing (`src/pages/03-pricing.mjs`): model only, no prices, until the client plan settles.
- Contact email (`CONTACT_EMAIL`, default `hello@pinchhq.com`) must exist before deploy.
- Networks listed in the home FAQ (Instagram and Facebook first).
- Comparison pages (vs Buffer, Hootsuite, Postiz) are next.
