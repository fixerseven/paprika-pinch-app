"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

/** One button that calls /api/posts/:id/publish and refreshes the page. */
export default function PublishButton({
  postId,
  action,
  versionId,
  label,
  kind = "pri",
}: {
  postId: number | number[];
  action: "confirm" | "stop" | "retry";
  versionId?: number | number[] | null;
  label: string;
  kind?: "pri" | "sec";
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function go() {
    setBusy(true);
    setError(null);
    const ids = Array.isArray(postId) ? postId : [postId];
    const versions = Array.isArray(versionId) ? versionId : [versionId];
    try {
      for (let i = 0; i < ids.length; i++) {
        const res = await fetch(`/api/posts/${ids[i]}/publish`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action, versionId: versions[i] ?? null }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || `Failed (${res.status})`);
      }
      router.refresh();
    } catch (e) {
      setError((e as Error).message);
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button type="button" className={kind} onClick={go} disabled={busy} style={{ width: kind === "pri" ? "100%" : undefined }}>
        {busy ? "…" : label}
      </button>
      {error && (
        <p className="flag bad" role="alert">
          {error}
        </p>
      )}
    </>
  );
}
