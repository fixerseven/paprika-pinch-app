# Connect your AI to Pinch

Pinch is a remote MCP server. Add one URL to Claude or ChatGPT and your AI can plan, draft and send posts for review. A person still says yes to every post.

**MCP server URL:** `https://<your workspace>/mcp`

Each workspace has its own URL in the form `https://<your workspace>/mcp`, sent to you when your workspace is set up.

## Add it to your chat

### Claude

1. Open **Customize → Connectors** on claude.ai.
2. Choose **Add**, then **Add custom connector**.
3. Paste the Pinch URL and click **Continue**, then **Add**.
4. Click **Connect** and approve the connection in Pinch.

On a Team or Enterprise plan, an owner adds the connector for the organization first.

### ChatGPT

1. Open **Plugins** on chatgpt.com.
2. Choose the plus button, then **Add custom MCP server**.
3. Name it Pinch, paste the URL as the **Server URL** and pick **OAuth**.
4. Create it, install it, and approve the connection in Pinch. Type `@Pinch` in a chat to use it.

### Any other MCP client

Transport: streamable HTTP at the URL above. Auth: OAuth 2.1 with PKCE and dynamic client registration. Discovery: `/.well-known/oauth-authorization-server` and `/.well-known/oauth-protected-resource` on the same host.

## Tools

| Tool | Kind | What it does |
| --- | --- | --- |
| `list_brands` | Read | The pages in this workspace, with their usual posting times and channels. |
| `list_posts` | Read | The calendar for a date range: planned, approved, scheduled, posted, held or sent back. Empty usual slots are listed too. |
| `get_post` | Read | One post in full: caption, files, channels, flags, every version and decision. Can include the images. |
| `review_queue` | Read | What's waiting for a person's yes, soonest first. |
| `list_sent_back` | Read | Posts a person sent back for changes, with the latest note on each. |
| `submit_post` | Write | Send a new post, or a new version of an existing one, into Review. It never approves or schedules anything. |
| `decide_post` | Approver only | Record the person's own decision (approve, drop, send back, undo). Only shown to an approver's connection, and only for a decision they stated in the chat. Approving never publishes. |

Read tools carry the MCP `readOnlyHint`; chat apps ask before every write.

## Rules every agent follows

1. Never publish. No tool posts to a social network. Publishing needs the person's approval and their confirm on the day, in the Pinch app.
2. Never approve on your own judgment. Call decide_post only when the person clearly told you to, in this chat, for that post, and pass the version_id they saw.
3. Keep pages apart. Send each post to the page it belongs to; Pinch refuses a post whose id or files belong to another page.
4. Revise, don't resubmit. To change a post, send it again with the same external_id and a note saying what changed. It goes back to Review as a new version.
5. Read the note. Before revising a sent-back post, read its latest note with list_sent_back or get_post.

Pinch enforces these rules on the server. An agent that ignores them gets a refusal, not a post.

## Files for agents

- [llms.txt](https://pinchhq.com/llms.txt): a map of this site.
- [llms-full.txt](https://pinchhq.com/llms-full.txt): every page as Markdown.
- [Agent skills index](https://pinchhq.com/.well-known/agent-skills/index.json): `pinch-connect` and `pinch-drafting`.
- Every page has a Markdown twin at its path plus `.md`.
