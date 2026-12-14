import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { openDb, type DB } from "@/lib/db";
import { loadBrandConfig, syncBrands, type BrandConfig } from "@/lib/brands";
import { importBrand } from "@/lib/import/importer";
import { fileTag, mediaTags, tagMedia } from "@/lib/mediaStamp";
import { mediaSrc } from "@/lib/mediaSrc";
import sharp from "sharp";
import { warmResized } from "@/lib/resized";

const FIX = path.join(__dirname, "fixtures");
const NOW = new Date("2026-11-16T03:00:00Z");
let db: DB;
let brands: BrandConfig[];
let tmp: string;
const saved = { ...process.env };

beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "pinch-media-"));
  process.env.PINCH_ANDAR_ROOT = path.join(FIX, "andar");
  process.env.PINCH_DB_PATH = path.join(tmp, "pinch.db");
  db = openDb(":memory:");
  brands = loadBrandConfig();
  syncBrands(db, brands);
  importBrand(db, brands.find((b) => b.slug === "andar")!, path.join(FIX, "andar"), { now: NOW });
});
afterEach(() => {
  process.env = { ...saved };
  fs.rmSync(tmp, { recursive: true, force: true });
});

const ids = () => (db.prepare("SELECT id FROM media ORDER BY id").all() as { id: number }[]).map((r) => r.id);

describe("photo URLs carry the file's tag", () => {
  it("tags each media row with its file's size and time", () => {
    const row = db.prepare("SELECT id, path FROM media ORDER BY id LIMIT 1").get() as { id: number; path: string };
    const tags = mediaTags(db, ids());
    expect(tags.get(row.id)).toBe(fileTag(fs.statSync(path.join(FIX, "andar", row.path))));
  });

  it("leaves rows untagged when the brand's folder isn't set", () => {
    delete process.env.PINCH_ANDAR_ROOT;
    expect(mediaTags(db, ids()).size).toBe(0);
    const list = [{ id: ids()[0] } as { id: number; v?: string }];
    tagMedia(db, [list]);
    expect(list[0].v).toBeUndefined();
    expect(mediaSrc(list[0], 240)).toBe(`/api/media/${list[0].id}?w=240`);
  });

  it("builds URLs with the width and tag", () => {
    expect(mediaSrc({ id: 7, v: "abc-123" }, 1080)).toBe("/api/media/7?w=1080&v=abc-123");
    expect(mediaSrc({ id: 7 })).toBe("/api/media/7");
  });
});

describe("small copies made ahead", () => {
  it("makes both sizes for upcoming photos once, then nothing", async () => {
    // The fixture PNGs are placeholders; give a copy of the folder real photos.
    const copy = path.join(tmp, "andar");
    fs.cpSync(path.join(FIX, "andar"), copy, { recursive: true });
    for (const r of db.prepare("SELECT path FROM media WHERE kind = 'image'").all() as { path: string }[]) {
      await sharp({ create: { width: 1600, height: 2000, channels: 3, background: "#c84" } }).png().toFile(path.join(copy, r.path));
    }
    process.env.PINCH_ANDAR_ROOT = copy;
    const first = await warmResized(db, brands, { now: NOW });
    // 6 upcoming photos (the scheduled A2-21 too), two sizes each; the video is skipped.
    expect(first.made).toBe(12);
    expect(first.failed).toBe(0);
    expect(fs.readdirSync(path.join(tmp, "resized")).filter((f) => f.endsWith(".webp")).length).toBe(first.made);
    const again = await warmResized(db, brands, { now: NOW });
    expect(again.made).toBe(0);
  });
});
