import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { forgetMetaUser, parseSignedRequest } from "@/lib/meta/deletion";

export const dynamic = "force-dynamic";

/**
 * Meta's "Deauthorize callback": someone removed Pinch's app from their account.
 * Set in the Meta app under Facebook Login → Settings: PINCH_PUBLIC_URL/api/meta/deauthorize.
 * Their logins are deleted; channels that used them show "not connected" on the inbox.
 */
export async function POST(req: Request) {
  const form = await req.formData().catch(() => null);
  const payload = parseSignedRequest(form?.get("signed_request")?.toString(), process.env.META_APP_SECRET ?? "");
  if (!payload?.user_id) return NextResponse.json({ error: "Bad signed_request" }, { status: 400 });
  forgetMetaUser(getDb(), String(payload.user_id), "deauthorize");
  return NextResponse.json({ ok: true });
}
