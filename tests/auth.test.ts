import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { readSession, safeNext, sameOrigin } from "@/lib/auth";
import { fileInBrand } from "@/lib/brands";

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("sign-in", () => {
  it("only lets everyone in without a passcode outside production", () => {
    vi.stubEnv("PINCH_PASSCODE", "");
    vi.stubEnv("NODE_ENV", "development");
    expect(readSession(undefined)).toBe("dev");
    vi.stubEnv("NODE_ENV", "production");
    expect(readSession(undefined)).toBeNull();
  });

  it("only follows same-site paths after sign-in", () => {
    expect(safeNext("/review?x=1")).toBe("/review?x=1");
    for (const bad of ["//evil.com", "/\\evil.com", "https://evil.com", "/\tevil", "", undefined, 3])
      expect(safeNext(bad)).toBe("/review");
  });

  it("refuses another site's Origin", () => {
    const req = (origin?: string) =>
      new Request("http://localhost/x", { method: "POST", headers: { host: "pinch.example", ...(origin ? { origin } : {}) } });
    expect(sameOrigin(req("https://pinch.example"))).toBe(true);
    expect(sameOrigin(req("https://evil.example"))).toBe(false);
    expect(sameOrigin(req("not a url"))).toBe(false);
    expect(sameOrigin(req())).toBe(true);
    expect(sameOrigin(req(), true)).toBe(false);
  });
});

describe("brand folders", () => {
  it("never follows a symlink out of a brand's folder", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "pinch-"));
    const andar = path.join(tmp, "andar");
    const nest = path.join(tmp, "nest");
    fs.mkdirSync(andar);
    fs.mkdirSync(nest);
    fs.writeFileSync(path.join(andar, "a.png"), "a");
    fs.writeFileSync(path.join(nest, "n.png"), "n");
    fs.symlinkSync(path.join(nest, "n.png"), path.join(andar, "sneaky.png"));
    expect(fileInBrand(andar, "a.png")).toBe(fs.realpathSync(path.join(andar, "a.png")));
    expect(fileInBrand(andar, "sneaky.png")).toBeNull();
    expect(fileInBrand(andar, "../nest/n.png")).toBeNull();
    expect(fileInBrand(andar, "missing.png")).toBeNull();
    fs.rmSync(tmp, { recursive: true });
  });
});
