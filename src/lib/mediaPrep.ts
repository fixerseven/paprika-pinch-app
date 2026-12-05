import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { outboxDir, signOutboxLink } from "./outbox";
import { ProviderRefused } from "./providers/types";

/** Image size and format, for the checks before anything is sent. */
export async function imageInfo(file: string): Promise<{ width: number; height: number; format: string; bytes: number }> {
  const m = await sharp(file).metadata();
  // Phone photos carry their rotation in EXIF; what the network shows is the rotated size.
  const turned = (m.orientation ?? 1) >= 5;
  return {
    width: (turned ? m.height : m.width) ?? 0,
    height: (turned ? m.width : m.height) ?? 0,
    format: m.format ?? "unknown",
    bytes: fs.statSync(file).size,
  };
}

/** Instagram takes JPEG only, at most 8 MB. */
const IG_MAX_BYTES = 8 * 1024 * 1024;

export interface PublicFiles {
  /** A public, expiring link to this file, as JPEG when asked (Instagram). */
  link(file: string, opts: { jpeg: boolean }): Promise<string>;
}

/** Makes outbox copies (converted to JPEG for Instagram) and signs links to them. */
export class OutboxFiles implements PublicFiles {
  constructor(
    private baseUrl: string,
    private dir = outboxDir(),
  ) {}

  async link(file: string, opts: { jpeg: boolean }): Promise<string> {
    if (!this.baseUrl) throw new ProviderRefused("PINCH_PUBLIC_URL isn't set, so Instagram has no way to fetch the files", 400);
    fs.mkdirSync(this.dir, { recursive: true });
    const st = fs.statSync(file);
    const ext = opts.jpeg ? ".jpg" : path.extname(file).toLowerCase() === ".mov" ? ".mov" : ".mp4";
    const id = crypto.createHash("sha256").update(`${file}\0${st.size}\0${st.mtimeMs}\0${ext}\0${crypto.randomBytes(8).toString("hex")}`).digest("hex");
    const name = `${id}${ext}`;
    const out = path.join(this.dir, name);
    if (opts.jpeg) {
      let quality = 92;
      for (;;) {
        await sharp(file).rotate().flatten({ background: "#ffffff" }).jpeg({ quality, mozjpeg: true }).toFile(out);
        if (fs.statSync(out).size <= IG_MAX_BYTES || quality <= 60) break;
        quality -= 10;
      }
    } else {
      fs.copyFileSync(file, out);
    }
    return signOutboxLink(this.baseUrl, name);
  }
}
