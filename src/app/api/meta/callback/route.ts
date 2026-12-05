import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { currentApprover } from "@/lib/session";
import { getDb } from "@/lib/db";
import { loadBrandConfig, syncBrands } from "@/lib/brands";
import { checkState, connectFromUserToken, exchangeCode, metaAppFromEnv } from "@/lib/meta/connect";
import { graphFromEnv } from "@/lib/meta/graph";
import { setStatus } from "@/lib/health";

export const dynamic = "force-dynamic";

const back = (q: string) => {
  const res = new NextResponse(null, { status: 303, headers: { Location: `/channels${q}` } });
  res.cookies.delete({ name: "pinch_meta_nonce", path: "/api/meta" });
  return res;
};

/** Facebook sends Nath back here. Exchange the code, read the Pages, connect the matching channels. */
export async function GET(req: Request) {
  const who = await currentApprover();
  if (!who) return new NextResponse(null, { status: 303, headers: { Location: "/login?next=/channels" } });
  const app = metaAppFromEnv();
  if (!app) return back("?error=setup");
  const url = new URL(req.url);
  if (url.searchParams.get("error")) return back("?error=declined");
  const code = url.searchParams.get("code");
  if (!code || !checkState(url.searchParams.get("state"), (await cookies()).get("pinch_meta_nonce")?.value)) return back("?error=state");

  const db = getDb();
  const brands = loadBrandConfig();
  syncBrands(db, brands);
  try {
    const graph = graphFromEnv();
    const token = await exchangeCode(graph, app, code);
    const r = await connectFromUserToken(db, graph, brands, token, who);
    setStatus(db, "meta.last_connect", JSON.stringify({ at: new Date().toISOString(), ...r }));
    return back("?connected=1");
  } catch (e) {
    setStatus(db, "meta.last_connect", JSON.stringify({ at: new Date().toISOString(), error: (e as Error).message }));
    return back("?error=failed");
  }
}
