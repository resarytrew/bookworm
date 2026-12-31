import { execFileSync } from "node:child_process";

// Single-process loopback preview, isolated from both dev and hosted databases.
execFileSync(process.execPath, ["node_modules/next/dist/bin/next", "start", "-H", "127.0.0.1", "-p", "3000"], {
  stdio: "inherit",
  env: { ...process.env, DATABASE_URL: "", BOOKWORM_LOCAL_PREVIEW: "1" },
});
