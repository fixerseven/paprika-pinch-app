import type { DB } from "../db";
import { imageInfo, type PublicFiles } from "../mediaPrep";
import { getCredential, recordCheck } from "../meta/credentials";
import { GraphError, type Graph } from "../meta/graph";
import type { ChannelTarget, DirectJob, DirectProvider, PostFile, Prepared, Published, Resolution } from "./types";
import { ProviderRefused } from "./types";

/**
 * Pinch's own engine for Facebook Pages and Instagram (business accounts linked
 * to a Page), through the Graph API with Pinch's own Meta app.
 *
 * What goes where:
 *   Facebook feed   one photo → /photos; several → unpublished photos, then /feed with attached_media;
 *                   one video → a Reel
 *   Facebook story  photo → unpublished photo, then /photo_stories; video → /video_stories
 *   Facebook reel   /video_reels (start, upload, finish)
 *   Instagram feed  one image; one video (a Reel, shared to the feed); or a carousel (up to 20)
 *   Instagram story STORIES container
 *   Instagram reel  REELS container
 * Instagram fetches media by URL, so files go through the outbox (JPEG for images) behind a signed, expiring link.
 */

const POLL_MS = 5_000;
const POLL_TRIES = 12; // up to a minute per run; a slow video carries on next run
const IG_CAPTION_MAX = 2200;
const IG_HASHTAGS_MAX = 30;
const IG_CAROUSEL_MAX = 20;
const FB_PHOTO_MAX = 10 * 1024 * 1024;

const norm = (s: string | null | undefined) => (s ?? "").trim().toLowerCase().replace(/^@/, "");
const sleep = (ms: number) => (ms > 0 ? new Promise((r) => setTimeout(r, ms)) : Promise.resolve());

interface IgRef {
  c?: string[]; // carousel children
  p?: string | null; // the container that gets published
}

export class MetaProvider implements DirectProvider {
  readonly name = "meta" as const;
  readonly mode = "direct" as const;
  readonly prepareLeadMs: number;
  private checked = new Map<number, string | null>();
  private pollMs: number;

  constructor(
    private db: DB,
    private graph: Graph,
    private files: PublicFiles,
    opts: { prepareLeadMs?: number; pollMs?: number } = {},
  ) {
    this.prepareLeadMs = opts.prepareLeadMs ?? 30 * 60_000;
    this.pollMs = opts.pollMs ?? POLL_MS;
  }

  private cred(channelId: number) {
    const c = getCredential(this.db, channelId, "meta");
    if (!c) throw new ProviderRefused("This channel isn't connected to Pinch yet; connect it on the Channels screen", 401);
    if (!c.token) throw new ProviderRefused("The saved login can't be read on this machine (did PINCH_SECRET change?); reconnect on the Channels screen", 401);
    return { ...c, token: c.token };
  }

  /** Connected, the right page, allowed to post. Checked once per run per channel. */
  async checkChannel(t: Pick<ChannelTarget, "channelId" | "key" | "platform" | "name">): Promise<string | null> {
    if (this.checked.has(t.channelId)) return this.checked.get(t.channelId)!;
    let problem: string | null = null;
    try {
      problem = await this.check(t);
    } catch (e) {
      if (e instanceof ProviderRefused && !e.transient) problem = e.message;
      else throw e; // Meta unreachable: say so for this run, but don't mark the channel broken
    }
    this.checked.set(t.channelId, problem);
    if (getCredential(this.db, t.channelId, "meta")) recordCheck(this.db, t.channelId, problem);
    return problem;
  }

  private async check(t: Pick<ChannelTarget, "channelId" | "key" | "platform" | "name">): Promise<string | null> {
    if (t.platform !== "facebook" && t.platform !== "instagram") return `Pinch's own engine doesn't post to ${t.platform} yet`;
    const c = this.cred(t.channelId);
    if (c.tokenExpiresAt && Date.parse(c.tokenExpiresAt) < Date.now()) return "The login for this page expired; reconnect it on the Channels screen";
    if (t.platform === "facebook") {
      const me = await this.graph.get(c.accountId, { fields: "id,name" }, c.token);
      if (String(me?.id) !== c.accountId) return `Meta answered for a different page (${me?.id})`;
      if (norm(me?.name) !== norm(t.name)) return `${t.key} is connected to "${me?.name}", not "${t.name}"; check it's the right page`;
      return null;
    }
    const me = await this.graph.get(c.accountId, { fields: "id,username,name" }, c.token);
    if (String(me?.id) !== c.accountId) return `Meta answered for a different account (${me?.id})`;
    if (norm(me?.username) !== norm(t.name) && norm(me?.name) !== norm(t.name))
      return `${t.key} is connected to @${me?.username}, not "${t.name}"; check it's the right account`;
    const lim = await this.graph.get(`${c.accountId}/content_publishing_limit`, { fields: "quota_usage,config" }, c.token);
    const row = lim?.data?.[0];
    const total = row?.config?.quota_total;
    if (typeof total === "number" && typeof row?.quota_usage === "number" && row.quota_usage >= total)
      return `Instagram's limit of ${total} posts a day from apps is used up; it frees up within 24 hours`;
    return null;
  }

  async preflight(t: ChannelTarget, files: PostFile[], caption: string): Promise<string | null> {
    if (t.platform !== "facebook" && t.platform !== "instagram") return `Pinch's own engine doesn't post to ${t.platform} yet`;
    if (!files.length) return `No ${t.part} files`;
    const images = files.filter((f) => f.kind === "image");
    const videos = files.filter((f) => f.kind === "video");
    const infos = new Map<number, Awaited<ReturnType<typeof imageInfo>>>();
    for (const f of images) {
      try {
        infos.set(f.id, await imageInfo(f.abs));
      } catch {
        return `Can't read ${f.rel} as an image`;
      }
    }
    if (t.part === "story" && files.length !== 1) return `A story is one file; this has ${files.length}`;
    if (t.part === "reel" && (files.length !== 1 || !videos.length)) return "A reel is one video";

    if (t.platform === "facebook") {
      if (t.part === "feed" && videos.length && files.length > 1) return "Facebook can't mix photos and videos, or post several videos, in one post";
      for (const f of images) if (infos.get(f.id)!.bytes > FB_PHOTO_MAX) return `${f.rel} is over 10 MB, too big for Facebook`;
      return null;
    }

    // Instagram
    if (t.part !== "story") {
      if (caption.length > IG_CAPTION_MAX) return `Too long for Instagram (${caption.length} > ${IG_CAPTION_MAX} characters)`;
      const tags = caption.match(/#[\p{L}\p{N}_]+/gu)?.length ?? 0;
      if (tags > IG_HASHTAGS_MAX) return `Instagram takes at most ${IG_HASHTAGS_MAX} hashtags; this has ${tags}`;
    }
    if (t.part === "feed") {
      if (files.length > IG_CAROUSEL_MAX) return `Instagram carousels take at most ${IG_CAROUSEL_MAX} items`;
      for (const f of images) {
        const i = infos.get(f.id)!;
        const r = i.width / i.height;
        if (r < 0.8 - 0.005 || r > 1.91 + 0.005)
          return `${f.rel} is ${i.width}×${i.height}; Instagram feed images must be between 4:5 (portrait) and 1.91:1 (landscape)`;
      }
    }
    return null;
  }

  // -------------------------------------------------------------------------

  async prepare(job: DirectJob): Promise<Prepared> {
    const c = this.cred(job.target.channelId);
    return job.target.platform === "facebook" ? this.prepareFacebook(job, c.accountId, c.token) : this.prepareInstagram(job, c.accountId, c.token);
  }

  async publish(job: DirectJob): Promise<Published> {
    const c = this.cred(job.target.channelId);
    return job.target.platform === "facebook" ? this.publishFacebook(job, c.accountId, c.token) : this.publishInstagram(job, c.accountId, c.token);
  }

  async resolve(job: DirectJob): Promise<Resolution> {
    const c = this.cred(job.target.channelId);
    return job.target.platform === "facebook" ? this.resolveFacebook(job, c.accountId, c.token) : this.resolveInstagram(job, c.token);
  }

  // --- Facebook ------------------------------------------------------------

  private fbKind(job: DirectJob): "photo" | "photos" | "photo-story" | "reel" | "video-story" {
    const video = job.files.some((f) => f.kind === "video");
    if (job.target.part === "story") return video ? "video-story" : "photo-story";
    if (video) return "reel";
    return job.files.length === 1 ? "photo" : "photos";
  }

  private async prepareFacebook(job: DirectJob, page: string, token: string): Promise<Prepared> {
    const kind = this.fbKind(job);
    if (kind === "photo") return { ref: null, ready: true }; // one call at the slot
    if (job.ref) return { ref: job.ref, ready: true };
    if (kind === "photos" || kind === "photo-story") {
      const ids: string[] = [];
      for (const f of job.files) {
        // Unpublished: uploaded to the page but not shown anywhere until the post or story uses it.
        const r = await this.graph.post(`${page}/photos`, { published: false }, token, { field: "source", path: f.abs });
        ids.push(String(r.id));
      }
      return { ref: JSON.stringify(ids), ready: true };
    }
    const edge = kind === "reel" ? "video_reels" : "video_stories";
    const start = await this.graph.post(`${page}/${edge}`, { upload_phase: "start" }, token);
    const videoId = String(start.video_id);
    const url = start.upload_url ?? `https://rupload.facebook.com/video-upload/${videoId}`;
    await this.graph.upload(url, job.files[0].abs, token);
    return { ref: videoId, ready: true };
  }

  private async publishFacebook(job: DirectJob, page: string, token: string): Promise<Published> {
    const kind = this.fbKind(job);
    let remoteId: string;
    if (kind === "photo") {
      const r = await this.graph.post(`${page}/photos`, { message: job.caption, published: true }, token, { field: "source", path: job.files[0].abs });
      remoteId = String(r.post_id ?? r.id);
    } else if (kind === "photos") {
      const ids: string[] = JSON.parse(job.ref!);
      const params: Record<string, string> = { message: job.caption };
      ids.forEach((id, i) => (params[`attached_media[${i}]`] = JSON.stringify({ media_fbid: id })));
      remoteId = String((await this.graph.post(`${page}/feed`, params, token)).id);
    } else if (kind === "photo-story") {
      const [photoId] = JSON.parse(job.ref!) as string[];
      remoteId = String((await this.graph.post(`${page}/photo_stories`, { photo_id: photoId }, token)).post_id ?? photoId);
    } else if (kind === "reel") {
      await this.graph.post(`${page}/video_reels`, { upload_phase: "finish", video_id: job.ref, video_state: "PUBLISHED", description: job.caption }, token);
      remoteId = job.ref!;
    } else {
      const r = await this.graph.post(`${page}/video_stories`, { upload_phase: "finish", video_id: job.ref }, token);
      remoteId = String(r.post_id ?? job.ref);
    }
    return { remoteId, url: kind === "photo-story" || kind === "video-story" ? null : await this.link(remoteId, "permalink_url", token) };
  }

  private async resolveFacebook(job: DirectJob, page: string, token: string): Promise<Resolution> {
    const kind = this.fbKind(job);
    if ((kind === "reel" || kind === "video-story") && job.ref) {
      const v = await this.graph.get(job.ref, { fields: "status" }, token);
      const st = v?.status ?? {};
      if (st.video_status === "error" || st.publishing_phase?.status === "error")
        return { state: "not-posted", error: st.publishing_phase?.errors?.[0]?.message ?? "Facebook couldn't process the video" };
      if (st.publishing_phase?.status === "complete") return { state: "published", remoteId: job.ref, url: await this.link(job.ref, "permalink_url", token) };
      return { state: "unknown" };
    }
    if (kind === "photo" || kind === "photos") {
      // Look for a post with these exact words made since the claim: the network is the source of truth.
      const since = Math.floor(Date.parse(job.claimedAt) / 1000) - 60;
      const r = await this.graph.get(`${page}/published_posts`, { fields: "id,message,created_time,permalink_url", since, limit: 25 }, token);
      const hit = (r?.data ?? []).find((p: any) => (p.message ?? "").trim() === job.caption.trim());
      if (hit) return { state: "published", remoteId: String(hit.id), url: hit.permalink_url ?? null };
    }
    return { state: "unknown" };
  }

  // --- Instagram -----------------------------------------------------------

  private async prepareInstagram(job: DirectJob, ig: string, token: string): Promise<Prepared> {
    const ref: IgRef = job.ref ? JSON.parse(job.ref) : {};
    const save = () => JSON.stringify(ref);
    const { part } = job.target;
    const linkFor = (f: PostFile) => this.files.link(f.abs, { jpeg: f.kind === "image" });

    if (!ref.p && !ref.c) {
      if (part === "feed" && job.files.length > 1) {
        ref.c = [];
        for (const f of job.files) {
          const url = await linkFor(f);
          const r = await this.graph.post(
            `${ig}/media`,
            f.kind === "image" ? { image_url: url, is_carousel_item: true } : { media_type: "VIDEO", video_url: url, is_carousel_item: true },
            token,
          );
          ref.c.push(String(r.id));
        }
      } else {
        const f = job.files[0];
        const url = await linkFor(f);
        const params =
          part === "story"
            ? f.kind === "image"
              ? { media_type: "STORIES", image_url: url }
              : { media_type: "STORIES", video_url: url }
            : f.kind === "video"
              ? { media_type: "REELS", video_url: url, caption: job.caption, share_to_feed: true }
              : { image_url: url, caption: job.caption };
        ref.p = String((await this.graph.post(`${ig}/media`, params, token)).id);
      }
    }

    if (ref.c && !ref.p) {
      if (!(await this.waitFinished(ref.c, token))) return { ref: save(), ready: false };
      ref.p = String((await this.graph.post(`${ig}/media`, { media_type: "CAROUSEL", children: ref.c.join(","), caption: job.caption }, token)).id);
    }
    return { ref: save(), ready: await this.waitFinished([ref.p!], token) };
  }

  /** True when every container is FINISHED; false if still processing after a minute. Throws if one failed. */
  private async waitFinished(ids: string[], token: string): Promise<boolean> {
    for (let i = 0; ; i++) {
      let pending = false;
      for (const id of ids) {
        const s = await this.graph.get(id, { fields: "status_code,status" }, token);
        if (s?.status_code === "FINISHED" || s?.status_code === "PUBLISHED") continue;
        if (s?.status_code === "ERROR" || s?.status_code === "EXPIRED")
          throw new ProviderRefused(`Instagram couldn't use the file: ${s?.status ?? s.status_code}`, 400);
        pending = true;
      }
      if (!pending) return true;
      if (i >= POLL_TRIES - 1) return false;
      await sleep(this.pollMs);
    }
  }

  private async publishInstagram(job: DirectJob, ig: string, token: string): Promise<Published> {
    const ref: IgRef = JSON.parse(job.ref!);
    const r = await this.graph.post(`${ig}/media_publish`, { creation_id: ref.p }, token);
    const id = String(r.id);
    return { remoteId: id, url: await this.link(id, "permalink", token) };
  }

  private async resolveInstagram(job: DirectJob, token: string): Promise<Resolution> {
    const ref: IgRef | null = job.ref ? JSON.parse(job.ref) : null;
    if (!ref?.p) return { state: "not-posted", error: "Nothing was ready to publish" };
    const s = await this.graph.get(ref.p, { fields: "status_code,status" }, token);
    if (s?.status_code === "PUBLISHED") return { state: "published" };
    if (s?.status_code === "FINISHED") return { state: "not-posted", error: "The publish call never answered, and Instagram didn't post it" };
    if (s?.status_code === "ERROR" || s?.status_code === "EXPIRED") return { state: "not-posted", error: `Instagram: ${s?.status ?? s.status_code}` };
    return { state: "unknown" };
  }

  /** The live link. The post is already out, so a failure here is never an error. */
  private async link(id: string, field: "permalink_url" | "permalink", token: string): Promise<string | null> {
    try {
      const r = await this.graph.get(id, { fields: field }, token);
      const u = r?.[field];
      if (!u) return null;
      return String(u).startsWith("/") ? `https://www.facebook.com${u}` : String(u);
    } catch {
      return null;
    }
  }
}

export { GraphError };
