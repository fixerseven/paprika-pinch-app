import fs from "node:fs";
import path from "node:path";

/**
 * A small client for Postiz's public API (the same calls the `postiz` CLI makes).
 *
 * Pinch talks to the self-hosted Postiz on the Mac mini, normally
 * POSTIZ_API_URL=http://localhost:4007/api, with the key from
 * Postiz → Settings → Public API in POSTIZ_API_KEY.
 */

export interface PostizIntegration {
  id: string;
  name: string;
  identifier: string;
  disabled?: boolean;
  profile?: string;
}

export interface PostizMedia {
  id: string;
  path: string;
}

export interface PostizPost {
  id: string;
  state: string; // QUEUE | PUBLISHED | ERROR | DRAFT
  publishDate?: string;
  releaseURL?: string | null;
  integration?: { id: string };
  error?: string | null;
}

export interface CreatePostInput {
  type: "schedule" | "draft";
  date: string; // ISO UTC
  integrationId: string;
  content: string;
  media: PostizMedia[];
  settings?: Record<string, unknown>;
}

/** What the publisher needs from Postiz. Tests pass a fake. */
export interface PostizApi {
  integrations(): Promise<PostizIntegration[]>;
  upload(file: string): Promise<PostizMedia>;
  createPost(input: CreatePostInput): Promise<string>;
  listPosts(start: string, end: string): Promise<PostizPost[]>;
  deletePost(id: string): Promise<void>;
}

/** Postiz answered, and said no. Safe to treat as "nothing was created". */
export class PostizRefused extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}

const TYPES: Record<string, string> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".mp4": "video/mp4",
  ".mov": "video/quicktime",
  ".m4v": "video/x-m4v",
  ".webm": "video/webm",
};

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function postizFromEnv(env: NodeJS.ProcessEnv = process.env): HttpPostiz | null {
  const url = env.POSTIZ_API_URL;
  const key = env.POSTIZ_API_KEY;
  if (!url || !key) return null;
  return new HttpPostiz(url, key, { gapMs: Number(env.POSTIZ_CALL_GAP_MS ?? 1500) });
}

export class HttpPostiz implements PostizApi {
  private last = 0;
  constructor(
    private apiUrl: string,
    private apiKey: string,
    private opts: { gapMs?: number; backoffMs?: number[] } = {},
  ) {
    this.apiUrl = apiUrl.replace(/\/+$/, "");
  }

  /** Postiz throttles bursts (429), so space calls out and back off on a 429, like the old scripts did. */
  private async call(endpoint: string, init: RequestInit = {}): Promise<any> {
    const backoff = this.opts.backoffMs ?? [30_000, 60_000, 120_000];
    for (let attempt = 0; ; attempt++) {
      const wait = (this.opts.gapMs ?? 1500) - (Date.now() - this.last);
      if (wait > 0) await sleep(wait);
      this.last = Date.now();
      const res = await fetch(`${this.apiUrl}${endpoint}`, {
        ...init,
        headers: { Authorization: this.apiKey, ...(init.body instanceof FormData ? {} : { "Content-Type": "application/json" }), ...init.headers },
        signal: AbortSignal.timeout(120_000),
      });
      if (res.status === 429 && attempt < backoff.length) {
        await sleep(backoff[attempt]);
        continue;
      }
      const text = await res.text();
      if (!res.ok) throw new PostizRefused(`Postiz said ${res.status}: ${text.slice(0, 300)}`, res.status);
      try {
        return text ? JSON.parse(text) : null;
      } catch {
        return text;
      }
    }
  }

  async integrations(): Promise<PostizIntegration[]> {
    const r = await this.call("/public/v1/integrations");
    return Array.isArray(r) ? r : (r?.integrations ?? []);
  }

  async upload(file: string): Promise<PostizMedia> {
    const type = TYPES[path.extname(file).toLowerCase()];
    if (!type) throw new PostizRefused(`Postiz won't take ${path.extname(file)} files`, 415);
    const form = new FormData();
    form.append("file", new Blob([fs.readFileSync(/*turbopackIgnore: true*/ file)], { type }), path.basename(file));
    const r = await this.call("/public/v1/upload", { method: "POST", body: form });
    if (!r?.path) throw new Error(`Postiz upload gave no path: ${JSON.stringify(r).slice(0, 200)}`);
    return { id: String(r.id ?? r.name ?? path.basename(file)), path: r.path };
  }

  async createPost(input: CreatePostInput): Promise<string> {
    const body = {
      type: input.type,
      date: input.date,
      shortLink: false,
      tags: [],
      posts: [
        {
          integration: { id: input.integrationId },
          value: [{ content: input.content, image: input.media.map((m) => ({ id: m.id, path: m.path })) }],
          ...(input.settings ? { settings: input.settings } : {}),
        },
      ],
    };
    const r = await this.call("/public/v1/posts", { method: "POST", body: JSON.stringify(body) });
    const id = firstPostId(r);
    if (!id) throw new Error(`Postiz created the post but sent back no id: ${JSON.stringify(r).slice(0, 200)}`);
    return id;
  }

  async listPosts(start: string, end: string): Promise<PostizPost[]> {
    const q = new URLSearchParams({ startDate: start, endDate: end });
    const r = await this.call(`/public/v1/posts?${q}`);
    return Array.isArray(r) ? r : (r?.posts ?? []);
  }

  async deletePost(id: string): Promise<void> {
    await this.call(`/public/v1/posts/${encodeURIComponent(id)}`, { method: "DELETE" });
  }
}

/** Postiz answers a create with [{ postId, integration }] (older builds: { id } objects). */
export function firstPostId(r: unknown): string | null {
  if (Array.isArray(r)) {
    for (const x of r) {
      const id = firstPostId(x);
      if (id) return id;
    }
    return null;
  }
  if (r && typeof r === "object") {
    const o = r as Record<string, unknown>;
    if (typeof o.postId === "string") return o.postId;
    if (typeof o.id === "string") return o.id;
    for (const v of Object.values(o)) {
      const id = firstPostId(v);
      if (id) return id;
    }
  }
  return null;
}
