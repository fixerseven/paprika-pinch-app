// For AI agents (and the people setting them up): how to connect over MCP and what an agent may do.
const tools = [
  ["list_brands", "Read", "The pages in this workspace, with their usual posting times and channels."],
  ["list_posts", "Read", "The calendar for a date range: planned, approved, scheduled, posted, held or sent back. Empty usual slots are listed too."],
  ["get_post", "Read", "One post in full: caption, files, channels, flags, every version and decision. Can include the images."],
  ["review_queue", "Read", "What's waiting for a person's yes, soonest first."],
  ["list_sent_back", "Read", "Posts a person sent back for changes, with the latest note on each."],
  ["submit_post", "Write", "Send a new post, or a new version of an existing one, into Review. It never approves or schedules anything."],
  ["decide_post", "Approver only", "Record the person's own decision (approve, drop, send back, undo). Only shown to an approver's connection, and only for a decision they stated in the chat. Approving never publishes."],
];

const rules = [
  "Never publish. No tool posts to a social network. Publishing needs the person's approval and their confirm on the day, in the Pinch app.",
  "Never approve on your own judgment. Call decide_post only when the person clearly told you to, in this chat, for that post, and pass the version_id they saw.",
  "Keep pages apart. Send each post to the page it belongs to; Pinch refuses a post whose id or files belong to another page.",
  "Revise, don't resubmit. To change a post, send it again with the same external_id and a note saying what changed. It goes back to Review as a new version.",
  "Read the note. Before revising a sent-back post, read its latest note with list_sent_back or get_post.",
];

const html = (c) => `
<section class="page-hero">
  <div class="wrap" data-enter>
    <div>
      <h1>Connect your AI to Pinch<span class="grain" aria-hidden="true"></span></h1>
      <p class="lede">Pinch is a remote MCP server. Add one URL to Claude or ChatGPT and your AI can plan, draft and send posts for review. A person still says yes to every post.</p>
      <div class="urlbox"><code id="mcp">{{MCP_URL}}</code>${c.site.appUrl ? `<button class="btn btn-pri btn-sm" type="button" data-copy="#mcp">Copy URL</button>` : ""}</div>
      <p class="muted small" style="margin-top:12px">Each workspace has its own URL in this form: <code>https://&lt;your workspace&gt;/mcp</code>. We send yours when we set up your workspace.</p>
    </div>
  </div>
</section>

<section>
  <div class="wrap">
    <div class="toc-row">
      <h2>Add it to your chat</h2>
      <div class="prose">
        <h3 style="margin-top:0">Claude</h3>
        <ol>
          <li>Open <b>Customize → Connectors</b> on claude.ai.</li>
          <li>Choose <b>Add</b>, then <b>Add custom connector</b>.</li>
          <li>Paste the Pinch URL and click <b>Continue</b>, then <b>Add</b>.</li>
          <li>Click <b>Connect</b> and approve the connection in Pinch.</li>
        </ol>
        <p>On a Team or Enterprise plan, an owner adds the connector for the organization first.</p>
        <h3>ChatGPT</h3>
        <ol>
          <li>Open <b>Plugins</b> on chatgpt.com.</li>
          <li>Choose the plus button, then <b>Add custom MCP server</b>.</li>
          <li>Name it Pinch, paste the URL as the <b>Server URL</b> and pick <b>OAuth</b>.</li>
          <li>Create it, install it, and approve the connection in Pinch. Type <code>@Pinch</code> in a chat to use it.</li>
        </ol>
        <h3>Any other MCP client</h3>
        <p>Use streamable HTTP at the URL above. Sign-in is OAuth 2.1 with PKCE and dynamic client registration; the discovery documents are at <code>/.well-known/oauth-authorization-server</code> and <code>/.well-known/oauth-protected-resource</code> on the same host.</p>
      </div>
    </div>

    <div class="toc-row">
      <h2>What your AI can do</h2>
      <div class="prose">
        <table>
          <thead><tr><th>Tool</th><th>Kind</th><th>What it does</th></tr></thead>
          <tbody>
${tools.map(([n, k, d]) => `            <tr><td><code>${n}</code></td><td>${k}</td><td>${d}</td></tr>`).join("\n")}
          </tbody>
        </table>
        <p>Read tools are marked read-only, so your chat app won't ask before using them. It asks before every write.</p>
      </div>
    </div>

    <div class="toc-row">
      <h2>Rules every agent follows</h2>
      <div class="prose">
        <ol>
${rules.map((r) => { const [h, ...t] = r.split(". "); return `          <li><b>${h}.</b> ${t.join(". ")}</li>`; }).join("\n")}
        </ol>
        <p>These rules are enforced by Pinch, not just asked for. An agent that ignores them gets a refusal, not a post.</p>
      </div>
    </div>

    <div class="toc-row">
      <h2>Files for agents</h2>
      <div class="prose">
        <ul>
          <li><a class="text-link" href="/llms.txt">llms.txt</a>: a map of this site for language models.</li>
          <li><a class="text-link" href="/llms-full.txt">llms-full.txt</a>: every page as Markdown, in one file.</li>
          <li><a class="text-link" href="/.well-known/agent-skills/index.json">Agent skills</a>: <code>pinch-connect</code> and <code>pinch-drafting</code>, ready to load.</li>
          <li>Every page has a Markdown twin: add <code>.md</code> to its path, like <a class="text-link" href="/agents.md">/agents.md</a>.</li>
        </ul>
      </div>
    </div>
  </div>
</section>

<script>
document.querySelectorAll("[data-copy]").forEach((b) => b.addEventListener("click", async () => {
  const t = document.querySelector(b.dataset.copy).textContent;
  try { await navigator.clipboard.writeText(t); b.textContent = "Copied"; } catch { b.textContent = "Select and copy"; }
  setTimeout(() => (b.textContent = "Copy URL"), 1800);
}));
</script>
`;

const md = (c) => `
# Connect your AI to Pinch

Pinch is a remote MCP server. Add one URL to Claude or ChatGPT and your AI can plan, draft and send posts for review. A person still says yes to every post.

**MCP server URL:** \`{{MCP_URL}}\`

Each workspace has its own URL in the form \`https://<your workspace>/mcp\`, sent to you when your workspace is set up.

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
4. Create it, install it, and approve the connection in Pinch. Type \`@Pinch\` in a chat to use it.

### Any other MCP client

Transport: streamable HTTP at the URL above. Auth: OAuth 2.1 with PKCE and dynamic client registration. Discovery: \`/.well-known/oauth-authorization-server\` and \`/.well-known/oauth-protected-resource\` on the same host.

## Tools

| Tool | Kind | What it does |
| --- | --- | --- |
${tools.map(([n, k, d]) => `| \`${n}\` | ${k} | ${d} |`).join("\n")}

Read tools carry the MCP \`readOnlyHint\`; chat apps ask before every write.

## Rules every agent follows

${rules.map((r, i) => `${i + 1}. ${r}`).join("\n")}

Pinch enforces these rules on the server. An agent that ignores them gets a refusal, not a post.

## Files for agents

- [llms.txt](${c.site.url}/llms.txt): a map of this site.
- [llms-full.txt](${c.site.url}/llms-full.txt): every page as Markdown.
- [Agent skills index](${c.site.url}/.well-known/agent-skills/index.json): \`pinch-connect\` and \`pinch-drafting\`.
- Every page has a Markdown twin at its path plus \`.md\`.
`;

export default {
  order: 2,
  path: "/agents",
  title: "Connect your AI to Pinch over MCP · Pinch",
  llmsTitle: "For AI agents",
  description:
    "Add Pinch to Claude or ChatGPT as a custom MCP connector. Your AI drafts and sends posts for review; a person approves every one. Server URL, sign-in, tools and rules.",
  llms: "MCP server URL, how to add it in Claude and ChatGPT, OAuth, the tool list and the rules agents follow",
  html,
  md,
};
