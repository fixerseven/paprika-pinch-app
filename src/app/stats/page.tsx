import Link from "next/link";
import { getDb } from "@/lib/db";
import { loadBrandConfig, syncBrands } from "@/lib/brands";
import { requireApprover } from "@/lib/session";
import { cleanRun, publishingReport, type PageReport } from "@/lib/report";
import Icon from "../ui/Icon";

export const dynamic = "force-dynamic";

const GOAL = 14;

/** A few numbers per page: what went out, what didn't, how long a yes takes, and the two-clean-weeks count. */
export default async function Stats() {
  await requireApprover("/stats");
  const db = getDb();
  const brands = loadBrandConfig();
  syncBrands(db, brands);
  const week = publishingReport(db, brands, { days: 7 }).pages;
  const month = publishingReport(db, brands, { days: 30 }).pages;

  return (
    <div className="page">
      <Link href="/" className="back">
        <Icon name="back" />
        Inbox
      </Link>
      <header className="page-head">
        <h1>Numbers</h1>
        <p className="sub">The last 7 and 30 days, up to yesterday.</p>
      </header>

      {brands.map((b, i) => {
        const run = week[i].postsThroughPinch ? cleanRun(db, brands, b.slug) : null;
        return (
          <section key={b.slug} className="part" style={{ margin: "0 24px 16px" }}>
            <h2>{b.name}</h2>
            {run ? (
              <p className="small" style={{ margin: "2px 0 8px" }}>
                {run.cleanDays >= GOAL ? (
                  <b>Two clean weeks: done ({run.cleanDays} clean posting days in a row).</b>
                ) : (
                  <>
                    <b>
                      {run.cleanDays} of {GOAL}
                    </b>{" "}
                    clean posting days in a row
                    {run.brokenOn && <span className="muted"> · last broken {run.brokenOn}: {run.brokenBy}</span>}
                  </>
                )}
              </p>
            ) : (
              <p className="muted small" style={{ margin: "2px 0 8px" }}>
                Old pipeline; Pinch only reads, so it can&apos;t say what went out.
              </p>
            )}
            <ul className="plain">
              <Line label="Last 7 days" p={week[i]} />
              <Line label="Last 30 days" p={month[i]} />
            </ul>
          </section>
        );
      })}
    </div>
  );
}

function Line({ label, p }: { label: string; p: PageReport }) {
  if (!p.planned) return <li>{label}: no posts planned</li>;
  const bits = p.postsThroughPinch
    ? [
        `${p.posted} of ${p.planned} posted`,
        p.failed.length && `${p.failed.length} didn't go out`,
        p.missed.length && `${p.missed.length} confirmed but not out`,
        p.notConfirmed.length && `${p.notConfirmed.length} not confirmed in time`,
        p.stopped.length && `${p.stopped.length} stopped by you`,
        p.doublePosts.length && `${p.doublePosts.length} posted twice`,
      ]
    : [`${p.planned} planned`];
  if (p.medianHoursToYes != null) bits.push(`${p.medianHoursToYes} h from ready to yes`);
  return (
    <li>
      {label}: {bits.filter(Boolean).join(" · ")}
    </li>
  );
}
