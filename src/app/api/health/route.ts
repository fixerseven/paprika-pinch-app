import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { loadBrandConfig } from "@/lib/brands";
import { liveness } from "@/lib/health";

export const dynamic = "force-dynamic";

/**
 * Public, for the uptime check outside the Mac mini (deploy/uptime). Says only
 * whether Pinch answers and whether the publisher has run in the last 5 minutes:
 * 200 when fine, 503 when the publisher is silent.
 */
export async function GET() {
  const r = liveness(getDb(), loadBrandConfig());
  return NextResponse.json(r, { status: r.ok ? 200 : 503, headers: { "Cache-Control": "no-store" } });
}
