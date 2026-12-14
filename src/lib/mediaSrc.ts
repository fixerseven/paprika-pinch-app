/** The URL of a post's photo or video. Safe to import from client components. */
export function mediaSrc(m: { id: number; v?: string | null }, w?: 240 | 1080): string {
  const q = new URLSearchParams();
  if (w) q.set("w", String(w));
  if (m.v) q.set("v", m.v);
  return `/api/media/${m.id}${q.size ? `?${q}` : ""}`;
}
