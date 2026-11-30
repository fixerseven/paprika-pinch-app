import Link from "next/link";
import type { HealthIssue } from "@/lib/health";

/** Publishing problems on one red line, like broken channels; tap for the list. */
export default function PublishIssues({ issues }: { issues: HealthIssue[] }) {
  if (!issues.length) return null;
  const label = issues.length === 1 ? issues[0].text : `${issues.length} publishing problems`;
  return (
    <details className="alert">
      <summary>
        <i aria-hidden />
        <span>{label}</span>
        <b>Look</b>
      </summary>
      <ul>
        {issues.map((x, i) => (
          <li key={i}>
            {x.postId ? <Link href={`/posts/${x.postId}`}>{x.text}</Link> : <span>{x.text}</span>}
          </li>
        ))}
        {issues.some((x) => x.code === "publisher-silent" || x.code === "publisher-error") && (
          <li className="hint">On the Mac mini: tail ~/pinch/data/publish.log, and check launchctl list | grep pinch-publish.</li>
        )}
      </ul>
    </details>
  );
}
