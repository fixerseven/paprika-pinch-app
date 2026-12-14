import type { DB } from "../db";
import type { BrandConfig } from "../brands";
import { hmac, sameString } from "../secrets";
import { saveCredential } from "./credentials";
import { DEFAULT_GRAPH_VERSION, type Graph } from "./graph";

/**
 * Connecting Facebook Pages and their Instagram accounts to Pinch's own Meta app.
 *
 * Nath signs in with Facebook once (Facebook Login, or a Business Manager
 * system-user token through `npm run meta -- connect`). Pinch exchanges it for
 * a long-lived login, reads the Pages it was allowed, and matches them to the
 * channels in config/brands.json by id (metaId) or exact name. Page tokens
 * that come from a long-lived login don't expire; Pinch keeps them encrypted.
 *
 * Connecting never switches a channel over: a channel posts through Pinch only
 * when its "provider" is "meta" in config and its page publishes through Pinch.
 */

export const META_SCOPES = [
  "pages_show_list",
  "pages_read_engagement",
  "pages_manage_posts",
  "instagram_basic",
  "instagram_content_publish",
  "business_management",
];

export interface MetaApp {
  appId: string;
  appSecret: string;
  redirectUri: string;
  version: string;
  /** Facebook Login for Business uses a configuration (set up in the app) instead of a scope list. */
  configId?: string;
}

export function metaAppFromEnv(env: NodeJS.ProcessEnv = process.env): MetaApp | null {
  const base = env.PINCH_PUBLIC_URL?.trim().replace(/\/+$/, "");
  if (!env.META_APP_ID || !env.META_APP_SECRET || !base) return null;
  return {
    appId: env.META_APP_ID,
    appSecret: env.META_APP_SECRET,
    redirectUri: `${base}/api/meta/callback`,
    version: env.META_GRAPH_VERSION || DEFAULT_GRAPH_VERSION,
    configId: env.META_LOGIN_CONFIG_ID || undefined,
  };
}

export function loginUrl(app: MetaApp, state: string): string {
  const q = new URLSearchParams({
    client_id: app.appId,
    redirect_uri: app.redirectUri,
    state,
    response_type: "code",
    ...(app.configId ? { config_id: app.configId } : { scope: META_SCOPES.join(",") }),
  });
  return `https://www.facebook.com/${app.version}/dialog/oauth?${q}`;
}

/** OAuth state: a nonce (also kept in a cookie), an expiry, and a signature. */
export function makeState(nonce: string, now = Date.now()): string {
  const exp = Math.floor(now / 1000) + 600;
  return `${nonce}.${exp}.${hmac(`meta-state.${nonce}.${exp}`)}`;
}

export function checkState(state: string | null, cookieNonce: string | undefined, now = Date.now()): boolean {
  if (!state || !cookieNonce) return false;
  const [nonce, exp, sig] = state.split(".");
  if (!nonce || !exp || !sig || !sameString(nonce, cookieNonce)) return false;
  if (Number(exp) * 1000 < now) return false;
  return sameString(sig, hmac(`meta-state.${nonce}.${exp}`));
}

export async function exchangeCode(graph: Graph, app: MetaApp, code: string): Promise<string> {
  const appToken = `${app.appId}|${app.appSecret}`;
  const short = await graph.get("oauth/access_token", { client_id: app.appId, client_secret: app.appSecret, redirect_uri: app.redirectUri, code }, appToken);
  const long = await graph.get(
    "oauth/access_token",
    { grant_type: "fb_exchange_token", client_id: app.appId, client_secret: app.appSecret, fb_exchange_token: short.access_token },
    appToken,
  );
  return String(long.access_token ?? short.access_token);
}

export interface MetaPage {
  id: string;
  name: string;
  access_token: string;
  tasks?: string[];
  instagram_business_account?: { id: string; username?: string; name?: string };
}

export async function listPages(graph: Graph, userToken: string): Promise<MetaPage[]> {
  const out: MetaPage[] = [];
  let after: string | undefined;
  for (let i = 0; i < 10; i++) {
    const r = await graph.get(
      "me/accounts",
      { fields: "id,name,access_token,tasks,instagram_business_account{id,username,name}", limit: 100, after },
      userToken,
    );
    out.push(...(r?.data ?? []));
    after = r?.paging?.next ? r?.paging?.cursors?.after : undefined;
    if (!after) break;
  }
  return out;
}

export interface Match {
  brandSlug: string;
  channelKey: string;
  platform: "facebook" | "instagram";
  accountId: string;
  accountName: string;
  pageId: string;
  token: string;
}

const norm = (s: string | null | undefined) => (s ?? "").trim().toLowerCase().replace(/^@/, "");

/**
 * Match the pages Nath allowed to the channels in config. A channel connects
 * only to exactly one page or account, by metaId or exact name; anything
 * ambiguous, or anything that would put one brand's account on another brand's
 * channel, is left out with a note saying why.
 */
export function matchChannels(brands: BrandConfig[], pages: MetaPage[]): { matches: Match[]; notes: string[] } {
  const matches: Match[] = [];
  const notes: string[] = [];
  for (const b of brands) {
    for (const c of b.channels) {
      if (c.active === false || (c.platform !== "facebook" && c.platform !== "instagram")) continue;
      if (c.platform === "facebook") {
        const hits = pages.filter((p) => (c.metaId ? p.id === c.metaId : norm(p.name) === norm(c.name)));
        if (hits.length !== 1) {
          notes.push(hits.length ? `${c.key}: several pages are called "${c.name}"; set "metaId" on the channel` : `${c.key}: no page called "${c.name}" among the pages you allowed`);
          continue;
        }
        const p = hits[0];
        if (p.tasks && !p.tasks.includes("CREATE_CONTENT")) {
          notes.push(`${c.key}: your role on "${p.name}" can't create posts; you need full control or content access`);
          continue;
        }
        matches.push({ brandSlug: b.slug, channelKey: c.key, platform: "facebook", accountId: p.id, accountName: p.name, pageId: p.id, token: p.access_token });
      } else {
        const hits = pages.filter((p) => {
          const ig = p.instagram_business_account;
          if (!ig) return false;
          return c.metaId ? ig.id === c.metaId : norm(ig.username) === norm(c.name) || norm(ig.name) === norm(c.name);
        });
        if (hits.length !== 1) {
          notes.push(
            hits.length
              ? `${c.key}: several Instagram accounts match "${c.name}"; set "metaId" on the channel`
              : `${c.key}: no Instagram business account "${c.name}" is linked to the pages you allowed`,
          );
          continue;
        }
        const p = hits[0];
        const ig = p.instagram_business_account!;
        matches.push({
          brandSlug: b.slug,
          channelKey: c.key,
          platform: "instagram",
          accountId: ig.id,
          accountName: ig.username ?? ig.name ?? ig.id,
          pageId: p.id,
          token: p.access_token,
        });
      }
    }
  }

  // Never mix brands: an account matched twice, or an Instagram account linked to another brand's page, is refused.
  const refused = new Set<string>();
  for (const m of matches) {
    const twice = matches.filter((x) => x.platform === m.platform && x.accountId === m.accountId);
    if (twice.length > 1) {
      refused.add(m.channelKey);
      notes.push(`${m.channelKey}: "${m.accountName}" matches ${twice.map((x) => x.channelKey).join(" and ")}; refusing to connect it to more than one channel`);
    }
    if (m.platform === "instagram") {
      const owner = matches.find((x) => x.platform === "facebook" && x.pageId === m.pageId);
      if (owner && owner.brandSlug !== m.brandSlug) {
        refused.add(m.channelKey);
        notes.push(`${m.channelKey}: @${m.accountName} is linked to ${owner.accountName}'s page, which belongs to another brand; refusing to mix brands`);
      }
    }
  }
  return { matches: matches.filter((m) => !refused.has(m.channelKey)), notes: [...new Set(notes)] };
}

/** Read the pages behind a login, match them, and save the matches. */
export async function connectFromUserToken(db: DB, graph: Graph, brands: BrandConfig[], userToken: string, by: string, now = new Date()) {
  const pages = await listPages(graph, userToken);
  const { matches, notes } = matchChannels(brands, pages);
  // Who signed in (app-scoped id), so Meta's data-deletion callback can remove exactly their logins.
  let metaUserId: string | null = null;
  try {
    const me = await graph.get("me", { fields: "id" }, userToken);
    metaUserId = me?.id ? String(me.id) : null;
  } catch {
    // Not knowing it only means a deletion callback can't match; disconnecting by hand still works.
  }
  const connected: string[] = [];
  for (const m of matches) {
    const ch = db.prepare("SELECT id FROM channels WHERE key = ?").get(m.channelKey) as { id: number } | undefined;
    if (!ch) {
      notes.push(`${m.channelKey}: not in the database yet; restart Pinch so it reads config/brands.json`);
      continue;
    }
    try {
      saveCredential(db, { channelId: ch.id, accountId: m.accountId, accountName: m.accountName, pageId: m.pageId, token: m.token, scopes: META_SCOPES.join(","), by, metaUserId }, now);
      connected.push(`${m.channelKey} → ${m.platform === "instagram" ? "@" : ""}${m.accountName}`);
    } catch (e) {
      notes.push(`${m.channelKey}: ${(e as Error).message}`);
    }
  }
  return { pages: pages.length, connected, notes };
}
