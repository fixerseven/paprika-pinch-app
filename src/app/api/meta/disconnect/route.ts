import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { COOKIE, readSession, sameOrigin } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { disconnectChannel } from "@/lib/meta/deletion";

export const dynamic = "force-dynamic";

/** Channels → Disconnect: delete one channel's login to Pinch's own engine. Approver only, same-origin only. */
export async function POST(req: Request) {
  const actor = readSession((await cookies()).get(COOKIE)?.value);
  if (!actor) return new NextResponse(null, { status: 303, headers: { Location: "/login?next=/channels" } });
  if (!sameOrigin(req, true)) return NextResponse.json({ error: "Cross-site request refused" }, { status: 403 });
  const form = await req.formData().catch(() => null);
  const key = form?.get("channel")?.toString() ?? "";
  const r = disconnectChannel(getDb(), key, actor);
  const q = r.error ? `?error=busy` : r.removed ? `?disconnected=${encodeURIComponent(key)}` : "";
  return new NextResponse(null, { status: 303, headers: { Location: `/channels${q}` } });
}
