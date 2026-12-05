// One place for every URL and name the site prints. Change these, run `npm run build`.
// SITE_URL is a proposal until Nath picks the marketing domain (see README).
export const site = {
  name: "Pinch",
  url: (process.env.SITE_URL || "https://pinchhq.com").replace(/\/$/, ""),
  // The app and its MCP connector. Today this is Nath's own workspace on the Mac mini.
  appUrl: (process.env.APP_URL || "https://pinch.hellopaprika.com").replace(/\/$/, ""),
  // Early-access requests go here until there is a sign-up form. Placeholder: confirm before deploy.
  contactEmail: process.env.CONTACT_EMAIL || "hello@pinchhq.com",
  tagline: "The approval desk for social posts.",
  summary:
    "Pinch is an approval-first social publishing tool. Your team, your agency or your AI drafts the posts; " +
    "you approve each one, then confirm it on the day it goes out. Nothing publishes without both. " +
    "Any Claude or ChatGPT chat can drive Pinch over MCP.",
};
export const mcpUrl = () => `${site.appUrl}/mcp`;
export const earlyAccess = () =>
  `mailto:${site.contactEmail}?subject=${encodeURIComponent("Pinch early access")}`;
