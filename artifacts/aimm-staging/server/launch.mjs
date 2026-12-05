// Start the entire staging process without inheriting application credentials.
// Never log or enumerate the values removed here.
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { prepareBossAuth } from "./boss/bootstrap.mjs";

const cwd = fileURLToPath(new URL("../", import.meta.url));
const bossDirectory = path.resolve(cwd, "../../.local/aimm-boss-private");
// Fetch public Clerk verification metadata before the no-egress sandbox starts.
// Model, messaging, FraudGuard and billing credentials are still not inherited.
const publishableKey = process.env.CLERK_PUBLISHABLE_KEY || process.env.VITE_CLERK_PUBLISHABLE_KEY || "";
await prepareBossAuth(publishableKey, bossDirectory);
// Refresh public auth verification keys, not application/provider credentials.
const authRefresh = setInterval(() => {
  void prepareBossAuth(publishableKey, bossDirectory).catch(() => undefined);
}, 3600000);
authRefresh.unref();
const child = spawn(process.execPath, ["server/start.mjs"], {
  cwd,
  stdio: "inherit",
  env: {
    PATH: process.env.PATH,
    HOME: process.env.HOME,
    PORT: process.env.PORT || "22870",
    BASE_PATH: "/aimm-staging/",
    NODE_ENV: "development",
    FRAUDGUARD_ENABLED: "false",
    CLERK_PUBLISHABLE_KEY: publishableKey,
    VITE_CLERK_PUBLISHABLE_KEY: publishableKey,
    AIMM_BOSS_DATA_DIR: bossDirectory,
    // Separate operator approval; default absent/OFF. No UI can enable it.
    STAGING_BOSS_AI_EXECUTION_APPROVED: process.env.STAGING_BOSS_AI_EXECUTION_APPROVED === "true" ? "true" : "false",
    // Dedicated staging names only; never inherit Main's FraudGuard secrets.
    STAGING_FRAUDGUARD_RECEIVER_URL: process.env.STAGING_FRAUDGUARD_RECEIVER_URL,
    STAGING_FRAUDGUARD_CLIENT_KEY: process.env.STAGING_FRAUDGUARD_CLIENT_KEY,
    STAGING_FRAUDGUARD_PROFILE_HMAC_KEY: process.env.STAGING_FRAUDGUARD_PROFILE_HMAC_KEY,
  },
});
for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => child.kill(signal));
}
child.on("exit", (code) => { clearInterval(authRefresh); process.exit(code ?? 1); });
