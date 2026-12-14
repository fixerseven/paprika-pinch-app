import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { forgetMetaUser, parseSignedRequest } from "@/lib/meta/deletion";

export const dynamic = "force-dynamic";

/**
 * Meta's "Data deletion request" callback. Set in the Meta app under
 * Settings → Basic → Data deletion: PINCH_PUBLIC_URL/api/meta/data-deletion.
 * Deletes the Facebook user's connected logins and answers with a status page and code.
 */
export async function POST(req: Request) {
  const secret = process.env.META_APP_SECRET ?? "";
  const form = await req.formData().catch(() => null);
  const payload = parseSignedRequest(form?.get("signed_request")?.toString(), secret);
  if (!payload?.user_id) return NextResponse.json({ error: "Bad signed_request" }, { status: 400 });
  const { code } = forgetMetaUser(getDb(), String(payload.user_id), "data-deletion");
  const base = (process.env.PINCH_PUBLIC_URL ?? new URL(req.url).origin).replace(/\/+$/, "");
  return NextResponse.json({ url: `${base}/data-deletion?code=${code}`, confirmation_code: code });
}
