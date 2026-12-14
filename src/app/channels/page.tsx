import Link from "next/link";
import { getDb } from "@/lib/db";
import { loadBrandConfig, syncBrands } from "@/lib/brands";
import { requireApprover } from "@/lib/session";
import { getStatus } from "@/lib/health";
import { metaAppFromEnv } from "@/lib/meta/connect";
import { publishesViaPinch } from "@/lib/publish";
import { PLATFORM_SHORT, formatWhen } from "@/lib/labels";
import Icon from "../ui/Icon";

export const dynamic = "force-dynamic";

const ENGINE: Record<string, string> = { meta: "Pinch", postiz: "Postiz", zernio: "Zernio" };
const ERRORS: Record<string, string> = {
  setup: "Pinch's Meta app isn't set up on the Mac mini yet (META_APP_ID, META_APP_SECRET and PINCH_PUBLIC_URL in .env).",
  declined: "Facebook sign-in was cancelled. Nothing changed.",
  state: "That sign-in link expired or came from somewhere else. Try again from this screen.",
  failed: "Facebook sign-in didn't finish. Nothing changed.",
  busy: "A post is on its way out on that channel. Stop it first, or wait until it's out, then disconnect.",
};

/** Which engine posts for each channel, whether Pinch's own engine is connected, and the last check. */
export default async function Channels({ searchParams }: { searchParams: Promise<{ error?: string; connected?: string; disconnected?: string }> }) {
  await requireApprover("/channels");
  const { error, connected, disconnected } = await searchParams;
  const db = getDb();
  const brands = loadBrandConfig();
  syncBrands(db, brands);
  const rows = db
    .prepare(
      `SELECT c.key, c.provider, c.platform, k.account_name, k.connected_at, k.checked_at, k.problem
       FROM channels c LEFT JOIN channel_credentials k ON k.channel_id = c.id`,
    )
    .all() as { key: string; provider: string; platform: string; account_name: string | null; connected_at: string | null; checked_at: string | null; problem: string | null }[];
  const byKey = new Map(rows.map((r) => [r.key, r]));
  const app = metaAppFromEnv();
  const last = getStatus(db, "meta.last_connect");
  const lastConnect = last ? (JSON.parse(last.value) as { connected?: string[]; notes?: string[]; error?: string }) : null;
  // Facebook's sign-in comes back to the public address, so start it there too (the session cookie lives per address).
  const connectHref = `${(process.env.PINCH_PUBLIC_URL ?? "").replace(/\/+$/, "")}/api/meta/connect`;

  return (
    <div className="page">
      <Link href="/" className="back">
        <Icon name="back" />
        Inbox
      </Link>
      <header className="page-head">
        <h1>Channels</h1>
        <p className="sub">Where each page posts from. Pinch posts itself once a channel is connected and switched to Pinch.</p>
      </header>

      {error && <p className="sub small" style={{ margin: "0 24px 12px" }}>{ERRORS[error] ?? "Something went wrong."}</p>}
      {disconnected && (
        <p className="sub small" style={{ margin: "0 24px 12px" }}>
          Disconnected {disconnected}. Pinch deleted its login; nothing posts there through Pinch&apos;s own engine until you connect it again.
        </p>
      )}
      {connected && lastConnect && (
        <section className="part" style={{ margin: "0 24px 12px" }}>
          <ul className="plain">
            {(lastConnect.connected ?? []).map((c) => (
              <li key={c}>Connected {c}</li>
            ))}
            {(lastConnect.notes ?? []).map((n) => (
              <li key={n} className="muted">
                {n}
              </li>
            ))}
            {lastConnect.error && <li className="muted">{lastConnect.error}</li>}
          </ul>
        </section>
      )}

      {brands.map((b) => (
        <section key={b.slug} className="part" style={{ margin: "0 24px 16px" }}>
          <h2>{b.name}</h2>
          <p className="muted small" style={{ margin: "2px 0 8px" }}>
            {publishesViaPinch(b) ? "Posts through Pinch" : "Old pipeline; Pinch only reads"}
          </p>
          <ul className="plain">
            {b.channels.map((c) => {
              const r = byKey.get(c.key);
              const via = c.provider ?? "postiz";
              const native = c.platform === "facebook" || c.platform === "instagram";
              return (
                <li key={c.key}>
                  <b>{PLATFORM_SHORT[c.platform] ?? c.platform}</b> · {c.name}
                  {c.active === false ? (
                    <span className="muted"> · off</span>
                  ) : (
                    <span className="muted"> · posts from {ENGINE[via] ?? via}</span>
                  )}
                  {native && (
                    <div className="small muted">
                      {r?.account_name
                        ? `Connected to Pinch as ${c.platform === "instagram" ? "@" : ""}${r.account_name}`
                        : "Not connected to Pinch yet"}
                      {r?.checked_at && ` · checked ${formatWhen(r.checked_at)}: ${r.problem ?? "ok"}`}
                      {r?.account_name && (
                        <form method="post" action="/api/meta/disconnect" style={{ display: "inline" }}>
                          <input type="hidden" name="channel" value={c.key} />
                          {" · "}
                          <button type="submit" className="link small">
                            Disconnect
                          </button>
                        </form>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      ))}

      <section className="part" style={{ margin: "0 24px 24px" }}>
        {app ? (
          <a className="sec" href={connectHref} style={{ width: "100%" }}>
            Connect Facebook and Instagram
          </a>
        ) : (
          <p className="muted small">
            To connect pages, set META_APP_ID, META_APP_SECRET and PINCH_PUBLIC_URL in Pinch&apos;s .env on the Mac mini, then restart Pinch.
          </p>
        )}
        <p className="muted small" style={{ marginTop: 8 }}>
          Connecting doesn&apos;t change where anything posts. A channel switches to Pinch only when it&apos;s set to &quot;meta&quot; in config/brands.json.
        </p>
      </section>
    </div>
  );
}
