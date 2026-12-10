import Link from "next/link";
import { getDb } from "@/lib/db";
import { loadBrandConfig } from "@/lib/brands";
import { getPost } from "@/lib/queries";
import { requireApprover } from "@/lib/session";
import { awaitingConfirm } from "@/lib/publish";
import { loudFlags } from "@/lib/labels";
import Icon from "../ui/Icon";
import PublishButton from "../ui/PublishButton";

export const dynamic = "force-dynamic";

/**
 * The day-of confirm. Each post here already has Nath's yes on its content;
 * this is the second yes, on the day, that sends it to Postiz.
 */
export default async function Today() {
  await requireApprover("/today");
  const db = getDb();
  const posts = awaitingConfirm(db, loadBrandConfig())
    .map((p) => getPost(db, p.id)!)
    .filter(Boolean);

  return (
    <div className="page">
      <Link href="/" className="back">
        <Icon name="back" />
        Inbox
      </Link>
      {posts.length === 0 && (
        <section className="empty">
          <h1>Nothing to confirm</h1>
          <p>Posts you approved show up here on the morning they go out. One more tap and they&apos;re sent.</p>
          <Link href="/calendar" className="sec" style={{ marginTop: 8 }}>
            See the calendar
          </Link>
        </section>
      )}
      {posts.length > 0 && (
        <header className="page-head">
          <h1>Confirm {posts.length} for today</h1>
        </header>
      )}
      {posts.length > 0 && (
        <p className="sub" style={{ margin: "0 24px 8px" }}>
          You approved these. Confirm and Pinch sends them to Postiz for their time.
        </p>
      )}
      <ul className="rows">
        {posts.map(({ post, version, media }) => {
          const thumb = media.find((m: any) => m.kind === "image");
          const loud = loudFlags(post.flags as { code: string; text: string }[])[0];
          return (
            <li key={post.id} style={{ padding: "12px 24px", borderTop: "1px solid var(--line)" }}>
              <Link href={`/posts/${post.id}`} className="row" style={{ padding: 0, borderTop: "none", "--brand": post.brand_colour } as React.CSSProperties}>
                {thumb ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img className="th" src={`/api/media/${thumb.id}`} alt="" loading="lazy" />
                ) : (
                  <span className="th" aria-hidden />
                )}
                <span className="mid">
                  <span className="t">{post.title}</span>
                  <span className="s num">
                    <span className="bd" aria-hidden />
                    {post.brand_name} · {post.local_time}
                  </span>
                </span>
                {loud && <span className={`rt ${loud.tone}`}>{loud.tone === "bad" ? "Fix" : "Check"}</span>}
              </Link>
              {loud && <p className="sub small">{loud.text}</p>}
              <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 8 }}>
                <PublishButton postId={post.id} versionId={version?.id ?? null} action="confirm" label="Confirm" kind="sec" />
              </div>
            </li>
          );
        })}
      </ul>
      {posts.length > 1 && (
        <>
          <div className="cta">
            <PublishButton
              postId={posts.map((p) => p.post.id)}
              versionId={posts.map((p) => p.version?.id ?? null)}
              action="confirm"
              label={`Confirm all ${posts.length}`}
            />
          </div>
          <div style={{ height: 76 }} />
        </>
      )}
    </div>
  );
}
