import fs from "node:fs";
import os from "node:os";
import path from "node:path";

/** Read KEY=value lines into process.env, without overriding what is already set. */
function loadEnv(file: string) {
  if (!fs.existsSync(file)) return;
  for (const line of fs.readFileSync(file, "utf8").split("\n")) {
    const m = /^\s*([A-Z_][A-Z0-9_]*)\s*=\s*(.*?)\s*$/.exec(line);
    if (!m || !m[2] || process.env[m[1]]) continue;
    process.env[m[1]] = m[2].replace(/^(['"])(.*)\1$/, "$2");
  }
}

/** Pinch's .env, then the old scripts' Postiz settings. Scripts call this first, like `next start` does for the app. */
export function loadScriptEnv() {
  loadEnv(path.join(process.cwd(), ".env"));
  loadEnv(path.join(os.homedir(), ".config", "nest-postiz", "env"));
}
