import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { currentApprover } from "@/lib/session";
import { loginUrl, makeState, metaAppFromEnv } from "@/lib/meta/connect";

export const dynamic = "force-dynamic";

/** Start "Connect Facebook and Instagram": off to Facebook's sign-in with Pinch's own Meta app. */
export async function GET() {
  if (!(await currentApprover())) return new NextResponse(null, { status: 303, headers: { Location: "/login?next=/channels" } });
  const app = metaAppFromEnv();
  if (!app) return new NextResponse(null, { status: 303, headers: { Location: "/channels?error=setup" } });
  const nonce = crypto.randomBytes(16).toString("base64url");
  const res = new NextResponse(null, { status: 303, headers: { Location: loginUrl(app, makeState(nonce)) } });
  res.cookies.set("pinch_meta_nonce", nonce, { httpOnly: true, secure: (process.env.PINCH_PUBLIC_URL ?? "").startsWith("https:"), sameSite: "lax", path: "/api/meta", maxAge: 600 });
  return res;
}
