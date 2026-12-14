import { getDb } from "@/lib/db";
import { deletionStatus } from "@/lib/meta/deletion";

export const dynamic = "force-dynamic";
export const metadata = { title: "Data deletion · Pinch" };

/** Public: the status page Meta links to after a data-deletion request. Shows only what the code covers. */
export default async function DataDeletion({ searchParams }: { searchParams: Promise<{ code?: string }> }) {
  const { code } = await searchParams;
  const r = code && /^[\w-]{6,40}$/.test(code) ? deletionStatus(getDb(), code) : null;
  return (
    <div className="page">
      <header className="page-head">
        <h1>Data deletion</h1>
      </header>
      <section className="part" style={{ margin: "0 24px 24px" }}>
        {r ? (
          <>
            <p>
              Request <b>{r.code}</b>, received {r.receivedAt.slice(0, 10)}: done.
            </p>
            <p className="muted small">
              {r.removed
                ? `Pinch deleted ${r.removed} connected ${r.removed === 1 ? "login" : "logins"} for this Facebook account.`
                : "Pinch held no logins for this Facebook account."}{" "}
              Pinch keeps nothing else from Facebook: no profile, friends, messages or page insights.
            </p>
          </>
        ) : (
          <p className="muted">
            {code ? "No request with that code." : "To remove Pinch's access, remove the Pinch app in Facebook's settings, under Business integrations or Apps and websites."}
          </p>
        )}
      </section>
    </div>
  );
}
