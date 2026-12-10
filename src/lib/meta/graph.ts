import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { ProviderRefused } from "../providers/types";

/**
 * A small Graph API client for Facebook Pages and Instagram (Facebook Login).
 * Written from Meta's docs; no code from Postiz or Trypost (both AGPL-3.0).
 *
 * Every call passes the token as access_token and, when META_APP_SECRET is set,
 * appsecret_proof, so a leaked token alone can't be used from elsewhere.
 */

export const DEFAULT_GRAPH_VERSION = "v27.0";

export type Params = Record<string, string | number | boolean | undefined | null>;

/** What the Meta provider needs from the network. Tests pass a fake. */
export interface Graph {
  get(node: string, params: Params, token: string): Promise<any>;
  post(node: string, params: Params, token: string, file?: { field: string; path: string }): Promise<any>;
  /** Binary upload to a rupload.facebook.com URL (Facebook reels and video stories). */
  upload(url: string, file: string, token: string): Promise<any>;
}

/** Meta answered with an error: nothing was created by that call. */
export class GraphError extends ProviderRefused {
  constructor(
    message: string,
    status: number,
    public code: number | null,
    public subcode: number | null,
    transient: boolean,
  ) {
    super(message, status, transient, code === 4 || code === 17 || code === 32 || code === 613);
  }
}

/** Plain words for the errors Pinch is most likely to meet, with what to do. */
export function explainGraphError(e: { code?: number; error_subcode?: number; message?: string; error_user_msg?: string; is_transient?: boolean }): string {
  const code = e.code ?? 0;
  const sub = e.error_subcode ?? 0;
  const raw = (e.error_user_msg || e.message || "Meta refused it").trim();
  if (code === 190) return "The login for this page expired or was taken back; reconnect it on Pinch's Channels screen";
  if (code === 10 || (code >= 200 && code < 300))
    return `Pinch doesn't have permission to post here (${raw}); reconnect on the Channels screen and allow every permission`;
  if (code === 4 || code === 17 || code === 32 || code === 613) return "Meta says too many calls right now; Pinch will wait and try the next run";
  if (code === 368) return `Meta has temporarily blocked posting from this page (${raw})`;
  if (sub === 2207042 || code === 9) return "Instagram's daily limit for posts from apps is used up; it frees up within 24 hours";
  if (sub === 2207050) return "Instagram says this account is restricted; open the Instagram app and clear any prompts";
  if (sub === 2207003 || sub === 2207020) return "Instagram couldn't download the file from Pinch in time; check pinch.hellopaprika.com is up, then try again";
  if (sub === 2207026) return "Instagram doesn't accept this video's format; export it as MP4 (H.264, AAC), 9:16, under 90 seconds";
  if (sub === 2207004 || sub === 2207005) return "Instagram says the image is too big or not a format it takes";
  if (sub === 2207009) return "Instagram doesn't accept this aspect ratio (feed images must be between 4:5 and 1.91:1)";
  if (sub === 2207027 || code === 9007) return "Instagram hadn't finished processing the media yet";
  if (sub === 2207001 || sub === 2207032) return "Instagram had a hiccup; Pinch will try again on the next run";
  if (code === 100 && /page publishing authorization|publishing authorization/i.test(raw))
    return "Facebook wants Page Publishing Authorization done for this page (Page settings → Page Publishing Authorization)";
  return raw;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function graphFromEnv(env: NodeJS.ProcessEnv = process.env): HttpGraph {
  return new HttpGraph({ version: env.META_GRAPH_VERSION || DEFAULT_GRAPH_VERSION, appSecret: env.META_APP_SECRET || undefined });
}

export class HttpGraph implements Graph {
  readonly base: string;
  constructor(private opts: { version?: string; appSecret?: string; timeoutMs?: number; host?: string } = {}) {
    this.base = `${opts.host ?? "https://graph.facebook.com"}/${opts.version ?? DEFAULT_GRAPH_VERSION}`;
  }

  private auth(token: string): Record<string, string> {
    const out: Record<string, string> = { access_token: token };
    if (this.opts.appSecret) out.appsecret_proof = crypto.createHmac("sha256", this.opts.appSecret).update(token).digest("hex");
    return out;
  }

  private async send(url: string, init: RequestInit): Promise<any> {
    // Rate limits are answered as errors with a code; one short wait, then give up for this run.
    // Only reads are retried here: a POST may have gone through (Meta can answer code 1/2 after
    // publishing), so a write is never sent twice by this loop. The publisher resolves those instead.
    for (let attempt = 0; ; attempt++) {
      const res = await fetch(url, { ...init, signal: AbortSignal.timeout(this.opts.timeoutMs ?? 120_000) });
      const text = await res.text();
      let body: any = null;
      try {
        body = text ? JSON.parse(text) : null;
      } catch {
        body = text;
      }
      if (res.ok && !(body && typeof body === "object" && body.error)) return body;
      const err = body && typeof body === "object" ? body.error : null;
      if (res.status >= 500 && !err) throw new Error(`Meta answered ${res.status} with no details`);
      const code = err?.code ?? null;
      const transient = !!err?.is_transient || code === 1 || code === 2 || code === 4 || code === 17 || code === 32 || code === 613;
      if (transient && attempt === 0 && (code === 1 || code === 2) && (init.method ?? "GET") === "GET") {
        await sleep(3000);
        continue;
      }
      throw new GraphError(explainGraphError(err ?? { message: `Meta said ${res.status}` }), res.status, code, err?.error_subcode ?? null, transient);
    }
  }

  async get(node: string, params: Params, token: string): Promise<any> {
    const q = new URLSearchParams({ ...clean(params), ...this.auth(token) });
    return this.send(`${this.base}/${node.replace(/^\//, "")}?${q}`, { method: "GET" });
  }

  async post(node: string, params: Params, token: string, file?: { field: string; path: string }): Promise<any> {
    const url = `${this.base}/${node.replace(/^\//, "")}`;
    const fields = { ...clean(params), ...this.auth(token) };
    if (file) {
      const form = new FormData();
      for (const [k, v] of Object.entries(fields)) form.append(k, v);
      form.append(file.field, new Blob([fs.readFileSync(/*turbopackIgnore: true*/ file.path)]), path.basename(file.path));
      return this.send(url, { method: "POST", body: form });
    }
    return this.send(url, { method: "POST", body: new URLSearchParams(fields) });
  }

  async upload(url: string, file: string, token: string): Promise<any> {
    const data = fs.readFileSync(/*turbopackIgnore: true*/ file);
    return this.send(url, {
      method: "POST",
      headers: { Authorization: `OAuth ${token}`, offset: "0", file_size: String(data.length), "Content-Type": "application/octet-stream" },
      body: data,
    });
  }
}

function clean(p: Params): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(p)) if (v !== undefined && v !== null) out[k] = String(v);
  return out;
}
