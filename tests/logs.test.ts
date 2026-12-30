import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { trimLogs } from "@/lib/logs";

describe("trimLogs", () => {
  it("copies a big log aside, empties it in place, and keeps a few old copies", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pinch-logs-"));
    const log = path.join(dir, "import.log");
    const small = path.join(dir, "publish.log");
    fs.writeFileSync(small, "ok\n");
    const fd = fs.openSync(log, "a"); // like launchd: held open in append mode
    for (let round = 1; round <= 4; round++) {
      fs.writeSync(fd, `round ${round} `.repeat(200));
      expect(trimLogs(dir, { maxBytes: 100, keep: 2 })).toEqual([expect.stringMatching(/^import\.log/)]);
      expect(fs.statSync(log).size).toBe(0);
    }
    fs.writeSync(fd, "after\n");
    fs.closeSync(fd);
    expect(fs.readFileSync(log, "utf8")).toBe("after\n"); // the open writer carries on at the start
    expect(fs.readFileSync(`${log}.1`, "utf8")).toMatch(/^round 4/);
    expect(fs.readFileSync(`${log}.2`, "utf8")).toMatch(/^round 3/);
    expect(fs.existsSync(`${log}.3`)).toBe(false);
    expect(fs.readFileSync(small, "utf8")).toBe("ok\n");
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it("does nothing when the folder is missing", () => {
    expect(trimLogs("/nonexistent/pinch")).toEqual([]);
  });
});
