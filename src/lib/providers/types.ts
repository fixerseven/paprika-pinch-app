/**
 * Pinch's publishing engine talks to the networks through providers.
 *
 * - "meta"   : Pinch's own engine. Pinch holds the Page tokens and posts to
 *              Facebook and Instagram through the Graph API itself, at the slot.
 * - "postiz" : the self-hosted Postiz on the Mac mini, as before. Pinch hands a
 *              post over ahead of time and Postiz posts it. Kept as the fallback.
 * - "zernio" : planned (hosted API, more platforms). Not built yet; same shape
 *              as Postiz: hand over ahead of time, then follow the status.
 *
 * Each channel in config/brands.json picks one with "provider" (default postiz).
 *
 * Two kinds:
 * - handoff providers (Postiz, later Zernio) take the post ahead of time and
 *   post it themselves; Pinch follows their status and can take it back.
 * - direct providers (Meta) are driven by Pinch step by step:
 *     prepare  (upload, build; nothing public; safe to redo)
 *     publish  (the one call that makes it public, made at the slot)
 *     resolve  (when publish never answered: ask the network what happened)
 *   Each step is written to the database before the next call, so a crash or
 *   timeout never posts twice (the double-post loop that hit Postiz, #1321).
 */

import type { Part } from "../import/queue";

export type ProviderName = "postiz" | "meta" | "zernio";

export interface ChannelTarget {
  channelId: number;
  key: string;
  platform: string;
  name: string;
  part: Part;
  provider: ProviderName;
  integrationId: string | null; // Postiz's id for the channel
}

export interface PostFile {
  id: number;
  abs: string;
  rel: string;
  kind: "image" | "video";
}

export interface DirectJob {
  target: ChannelTarget;
  caption: string;
  files: PostFile[];
  /** The slot (or, for a missed slot, now). */
  at: Date;
  stage: "preparing" | "prepared" | "publishing";
  /** What prepare left behind: a container id, a video id, photo ids. */
  ref: string | null;
  /** When the job was claimed: used to look for the post on the network after an unanswered publish. */
  claimedAt: string;
}

export interface Prepared {
  ref: string | null;
  /** false: still processing on the network's side (a video); try again next run. */
  ready: boolean;
}

export interface Published {
  remoteId: string;
  url?: string | null;
}

export type Resolution =
  | { state: "published"; remoteId?: string | null; url?: string | null }
  | { state: "not-posted"; error: string }
  | { state: "unknown" };

/** Pinch's own engine (Meta now). */
export interface DirectProvider {
  readonly name: ProviderName;
  readonly mode: "direct";
  /** How long before the slot preparing may start. */
  readonly prepareLeadMs: number;
  /** Is the channel connected, the right page, and able to post? A reason, or null. Cached per run by the caller. */
  checkChannel(target: Pick<ChannelTarget, "channelId" | "key" | "platform" | "name">): Promise<string | null>;
  /** Local checks before anything is sent: formats, sizes, aspect ratios, caption limits. */
  preflight(target: ChannelTarget, files: PostFile[], caption: string): Promise<string | null>;
  prepare(job: DirectJob): Promise<Prepared>;
  publish(job: DirectJob): Promise<Published>;
  resolve(job: DirectJob): Promise<Resolution>;
}

/**
 * The provider answered and said no: nothing was posted. Anything else thrown
 * (timeout, dropped connection, 5xx) means "don't know", and Pinch never
 * retries that on its own.
 */
export class ProviderRefused extends Error {
  constructor(
    message: string,
    public status: number,
    /** The network says trying again later may work (rate limit, hiccup). */
    public transient = false,
    /** Turned away by a rate limit before anything was done: safe to try the same call again. */
    public throttled = false,
  ) {
    super(message);
  }
}
