import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { getDb } from "@/lib/db";
import { COOKIE, readSession } from "@/lib/auth";
import { loadBrandConfig } from "@/lib/brands";
import { DecisionError } from "@/lib/review";
import { confirmPost, retryPost, stopPost } from "@/lib/publish";

export const dynamic = "force-dynamic";

/**
 * The day-of confirm, and its two escape hatches. Approver only, same-origin only.
 *  confirm: "yes, this goes out today" for the version shown (needs the content yes already)
 *  stop:    take a confirmed post back before it goes out
 *  retry:   after a failed send, try the channels that didn't make it
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const actor = readSession((await cookies()).get(COOKIE)?.value);
  if (!actor) return NextResponse.json({ error: "Sign in first" }, { status: 401 });
  const origin = req.headers.get("origin");
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  if (origin && new URL(origin).host !== host)
    return NextResponse.json({ error: "Cross-site request refused" }, { status: 403 });

  const { id } = await params;
  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Send JSON" }, { status: 400 });
  }
  const db = getDb();
  const brands = loadBrandConfig();
  try {
    switch (body?.action) {
      case "confirm":
        return NextResponse.json(
          confirmPost(db, Number(id), { actor, brands, versionId: typeof body.versionId === "number" ? body.versionId : null }),
        );
      case "stop":
        return NextResponse.json(stopPost(db, Number(id), { actor }));
      case "retry":
        return NextResponse.json(retryPost(db, Number(id), { actor, brands }));
      default:
        return NextResponse.json({ error: "Unknown action" }, { status: 400 });
    }
  } catch (e) {
    if (e instanceof DecisionError) return NextResponse.json({ error: e.message }, { status: e.status });
    throw e;
  }
}
