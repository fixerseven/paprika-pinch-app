---
name: pinch-connect
description: Use when a person wants their AI chat or agent to work with Pinch (approval-first social publishing) - connecting to the Pinch MCP server, reading the post calendar or review queue, or recording a decision the person stated. Covers the server URL, sign-in, the tools and the rules Pinch enforces.
---

# Connect to Pinch

Pinch is the approval desk for social posts. Makers (people or AI) send drafts in; a person approves each post once, then confirms it on the day it goes out. Nothing publishes without both yeses on the same version.

## Connect

- MCP server: `https://<your workspace>/mcp`. Each workspace has its own URL of the form `https://<workspace>/mcp`; ask the person for theirs.
- Transport: streamable HTTP.
- Auth: OAuth 2.1 with PKCE and dynamic client registration. Discovery at `/.well-known/oauth-authorization-server` and `/.well-known/oauth-protected-resource` on the same host. The person approves the connection in Pinch.
- In Claude: Customize, Connectors, Add, Add custom connector, paste the URL. In ChatGPT: Plugins, plus button, Add custom MCP server, OAuth.

## Tools

| Tool | Use it to |
| --- | --- |
| `list_brands` | See the pages, their usual posting times and channels. Call first. |
| `list_posts` | Read the calendar for a date range, including empty usual slots. |
| `get_post` | Read one post in full, with versions, decisions and optionally images. |
| `review_queue` | See what's waiting for the person's yes, soonest first. |
| `list_sent_back` | See posts sent back for changes and the note on each. |
| `submit_post` | Send a new post or a new version into Review. See the pinch-drafting skill. |
| `decide_post` | Approver connections only. Record a decision the person stated. |

## Rules (Pinch enforces them)

1. Never try to publish. No tool posts to a network; publishing needs the person's approval and day-of confirm in the Pinch app.
2. Call `decide_post` only when the person clearly told you to, in this conversation, for that specific post. Pass the `version_id` they saw. Never approve in bulk or on your own judgment.
3. Keep pages apart. A post belongs to exactly one page; ids and files from another page are refused.
4. Times are the page's local time unless a tool says otherwise. Check `list_brands`.
5. When a tool refuses, tell the person what it said. Don't retry around it.

More: https://pinchhq.com/agents.md
