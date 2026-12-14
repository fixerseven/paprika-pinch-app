import { afterEach, describe, expect, it, vi } from "vitest";
// @ts-expect-error plain JS worker, no types
import { check } from "../deploy/uptime/worker.mjs";

const kv = () => {
  const m = new Map<string, string>();
  return { get: async (k: string) => m.get(k) ?? null, put: async (k: string, v: string) => void m.set(k, v) };
};

afterEach(() => vi.unstubAllGlobals());

describe("uptime worker", () => {
  it("one message after two failures, one when back, nothing in between", async () => {
    const env = { PINCH_URL: "https://pinch.example", STATE: kv() };
    const sent: string[] = [];
    const send = async (t: string) => void sent.push(t);
    let status = 530;
    vi.stubGlobal("fetch", async () => new Response("bad gateway", { status }));
    await check(env, send);
    expect(sent).toEqual([]);
    await check(env, send);
    await check(env, send);
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatch(/Pinch is down: the Mac mini or its tunnel isn't answering \(HTTP 530\)/);
    status = 200;
    vi.stubGlobal("fetch", async () => Response.json({ ok: true, publisher: "ok" }));
    await check(env, send);
    await check(env, send);
    expect(sent).toEqual([sent[0], "Pinch is back up."]);
  });

  it("names a silent publisher", async () => {
    const env = { PINCH_URL: "https://pinch.example", STATE: kv() };
    const sent: string[] = [];
    vi.stubGlobal("fetch", async () => Response.json({ ok: false, publisher: "silent" }, { status: 503 }));
    await check(env, async (t: string) => void sent.push(t));
    await check(env, async (t: string) => void sent.push(t));
    expect(sent[0]).toMatch(/the publisher hasn't run for over 5 minutes/);
  });
});
