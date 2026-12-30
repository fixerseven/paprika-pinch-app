import fs from "node:fs";
import path from "node:path";

/**
 * Keep the LaunchAgents' log files small. launchd keeps each file open in append
 * mode, so a log is copied aside and then emptied in place ("copytruncate"):
 * the jobs keep writing to the same file without a restart.
 *
 * A log over `maxBytes` becomes `name.log.1` (older copies shift to `.2`, `.3`, …)
 * and the live file starts empty. At most `keep` old copies stay.
 */
export function trimLogs(dir: string, opts: { maxBytes?: number; keep?: number } = {}): string[] {
  const maxBytes = opts.maxBytes ?? 5 * 1024 * 1024;
  const keep = Math.max(1, opts.keep ?? 3);
  const trimmed: string[] = [];
  let names: string[];
  try {
    names = fs.readdirSync(dir).filter((n) => n.endsWith(".log"));
  } catch {
    return trimmed;
  }
  for (const name of names) {
    const file = path.join(dir, name);
    let size: number;
    try {
      size = fs.statSync(file).size;
    } catch {
      continue;
    }
    if (size <= maxBytes) continue;
    fs.rmSync(`${file}.${keep}`, { force: true });
    for (let i = keep - 1; i >= 1; i--) {
      if (fs.existsSync(`${file}.${i}`)) fs.renameSync(`${file}.${i}`, `${file}.${i + 1}`);
    }
    fs.copyFileSync(file, `${file}.1`);
    fs.truncateSync(file, 0);
    trimmed.push(`${name} (${Math.round(size / 1024)} KB)`);
  }
  return trimmed;
}
