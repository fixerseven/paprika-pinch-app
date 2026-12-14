import Link from "next/link";
import { notFound } from "next/navigation";
import { getDb } from "@/lib/db";
import { getPost } from "@/lib/queries";
import { requireApprover } from "@/lib/session";
import { FLAG_TONE, PLATFORM_SHORT, STATE_LABEL, formatDay, formatWhen } from "@/lib/labels";
import Icon from "../../ui/Icon";
import PublishButton from "../../ui/PublishButton";
import { loadBrandConfig } from "@/lib/brands";
import { hasConfirm, publishesViaPinch } from "@/lib/publish";
import { getReviewStack, hasYes } from "@/lib/review";
import BackLink from "../../ui/BackLink";
import { tagMedia } from "@/lib/mediaStamp";
import { mediaSrc } from "@/lib/mediaSrc";
import { todayIn } from "@/lib/time";

export const dynamic = "force-dynamic";

/** History reads as sentences: "Sent back by nath", not "nath: revise". */
const DID: Record<string, string> = {
  import: "Imported",
  approve: "Approved",
  reject: "Dropped",
  revise: "Sent back",
  confirm: "Confirmed for the day",
  hold: "Put on hold",
  undo: "Undone",
};

export default async function PostPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await requireApprover(`/posts/${id}`);
  const data = getPost(getDb(), Number(id));
  if (!data) notFound();
  const { post, version, media, versions, channels, decisions, jobs } = data;
  const db = getDb();
  tagMedia(db, [media as { id: number; v?: string }[]]);
  const viaPinch = publishesViaPinch(loadBrandConfig().find((b) => b.slug === post.brand_slug));
  const yes = hasYes(db, post.id, post.current_version_id);
  const confirmed = hasConfirm(db, post.id);
  const isToday = todayIn(post.timezone) === post.local_date;
  const pinchJobs = jobs.filter((j: any) => j.source === "pinch" && j.status !== "cancelled");
  const canConfirm = viaPinch && post.state === "approved" && yes && !confirmed && isToday;
  const canStop = viaPinch && ["approved", "scheduled", "failed"].includes(post.state) && confirmed && !pinchJobs.some((j: any) => j.status === "published");
  const canRetry = viaPinch && post.state === "failed";
  const d = formatDay(post.local_date);
  const inReview = getReviewStack(db).some((c) => c.id === post.id);
  const channelNames = [...new Set(channels.map((c: any) => PLATFORM_SHORT[c.platform] ?? c.platform))];
  // The importer's reason repeats the maker line ("New from ac"), so only show it when it adds something.
  const reason = post.state_reason && !(post.owner && post.state_reason.includes(post.owner)) ? post.state_reason : null;

  const parts = ["feed", "story", "reel"] as const;

  return (
    <article className="page post-page" style={{ "--brand": post.brand_colour } as React.CSSProperties}>
      <BackLink />

      <h1>{post.title}</h1>
      <p className="meta num">
        <span className="bd" aria-hidden />
        <b>{post.brand_name}</b>
        {d.weekday} {d.day} {d.month}, {post.local_time} · {STATE_LABEL[post.state as keyof typeof STATE_LABEL]}
      </p>
      <p className="sub small num" style={{ marginTop: 4 }}>
        {post.external_id}
        {channelNames.length > 0 && ` · ${channelNames.join(", ")}`}
        {post.track && <> · {post.track}</>}
        {post.owner && <> · from {post.owner}</>}
      </p>
      {reason && <p className="sub small">{reason}</p>}

      {post.flags.map((f: { code: string; text: string }, i: number) => (
        <p key={i} className={`flag ${FLAG_TONE[f.code] === "bad" ? "bad" : ""}`} style={FLAG_TONE[f.code] ? undefined : { color: "var(--ink-2)" }}>
          <Icon name="warn" />
          {f.text}
        </p>
      ))}

      {inReview && (
        <div className="cta-inline">
          <Link href={`/review?from=${post.id}`} className="pri">
            Review this post
          </Link>
        </div>
      )}

      {parts.map((part) => {
        const items = media.filter((m: any) => m.part === part);
        if (!items.length) return null;
        const to = channels.filter((c: any) => c.part === part).map((c: any) => PLATFORM_SHORT[c.platform]);
        return (
          <section key={part} className="part">
            <h2>
              {part === "feed" && items.length > 1 ? `Carousel, ${items.length} slides` : part[0].toUpperCase() + part.slice(1)}
              {to.length > 0 && <span className="muted"> · {to.join(", ")}</span>}
            </h2>
            <div className={`media media-${part}`}>
              {items.map((m: any) =>
                m.kind === "video" ? (
                  <video key={m.id} src={mediaSrc(m)} controls playsInline preload="metadata" />
                ) : (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img key={m.id} src={mediaSrc(m, 1080)} alt={`${part} ${m.position}`} loading="lazy" />
                ),
              )}
            </div>
          </section>
        );
      })}

      <section className="part">
        <h2>Caption{version && versions.length > 1 && <span className="muted"> · version {version.number}</span>}</h2>
        {version?.caption ? <pre className="caption">{version.caption}</pre> : <p className="muted">No caption.</p>}
        {version?.caption_ref && <p className="src">From {version.caption_ref}</p>}
      </section>

      {post.notes && (
        <section className="part">
          <h2>Notes from the queue</h2>
          <p>{post.notes}</p>
        </section>
      )}

      {viaPinch && (canConfirm || canStop || canRetry || (post.state === "approved" && yes && !isToday)) && (
        <section className="part">
          <h2>Going out</h2>
          {post.state === "approved" && yes && !confirmed && !isToday && (
            <p className="muted small">Approved. You&apos;ll confirm it on the day, {d.weekday} {d.day} {d.month}.</p>
          )}
          {canConfirm && <PublishButton postId={post.id} versionId={post.current_version_id} action="confirm" label={`Confirm for ${post.local_time} today`} />}
          {confirmed && post.state === "approved" && (
            <p className="muted small">
              {channels.some((c: any) => c.provider && c.provider !== "postiz") ? `Confirmed. Pinch posts it at ${post.local_time}.` : "Confirmed. Pinch is sending it to Postiz."}
            </p>
          )}
          {canRetry && <PublishButton postId={post.id} action="retry" label="Try again" />}
          {canStop && (
            <div style={{ marginTop: 8 }}>
              <PublishButton postId={post.id} action="stop" label="Stop, don't post" kind="sec" />
            </div>
          )}
        </section>
      )}

      {jobs.length > 0 && (
        <section className="part">
          <h2>{jobs.some((j: any) => j.provider && j.provider !== "postiz") ? "Going out" : "In Postiz"}</h2>
          <ul className="plain">
            {jobs.map((j: any) => (
              <li key={j.id}>
                {j.platform ? `${PLATFORM_SHORT[j.platform] ?? j.platform} ` : ""}
                {j.part}: {j.status === "sending" && j.stage === "prepared" ? "ready, waiting for its time" : j.status === "sending" && j.stage === "preparing" ? "getting ready" : j.status}
                {j.publish_at && <> for {formatWhen(j.publish_at)}</>}
                {j.release_url && (
                  <>
                    {" "}
                    · <a href={j.release_url} target="_blank" rel="noreferrer">see it</a>
                  </>
                )}
                {j.error && <span className="muted small"> · {j.error}</span>}
                {j.remote_post_id && <span className="muted small"> · {j.remote_post_id}</span>}
              </li>
            ))}
          </ul>
          {!viaPinch && <p className="muted small">Recorded by the old pipeline. This page doesn&apos;t post through Pinch yet.</p>}
        </section>
      )}

      <section className="part">
        <h2>History</h2>
        <ul className="plain">
          {decisions.map((x: any) => (
            <li key={x.id}>
              {DID[x.action] ?? x.action}
              {x.actor !== "import" && <> by {x.actor}</>}
              <span className="muted"> · {formatWhen(x.created_at)}</span>
              {x.comment && <span style={{ display: "block" }}>{x.action === "import" ? x.comment.replace(/^Imported: /, "") : `“${x.comment}”`}</span>}
            </li>
          ))}
        </ul>
      </section>
    </article>
  );
}
