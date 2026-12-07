import { spawn } from "node:child_process";
import net from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";

const frontendRoot = fileURLToPath(new URL("../", import.meta.url));
const apiRoot = path.resolve(frontendRoot, "../aimm-staging-api-server");
const apiPort = "22871";
const frontendPort = "22870";
const publishableKey =
  process.env.CLERK_PUBLISHABLE_KEY ||
  process.env.VITE_CLERK_PUBLISHABLE_KEY ||
  "";

const apiEnv = {
  PATH: process.env.PATH,
  HOME: process.env.HOME,
  PORT: apiPort,
  BASE_PATH: "/aimm-staging/",
  NODE_ENV: "development",
  FRAUDGUARD_ENABLED: "false",
  CLERK_PUBLISHABLE_KEY: publishableKey,
  VITE_CLERK_PUBLISHABLE_KEY: publishableKey,
  STAGING_BOSS_AI_EXECUTION_APPROVED:
    process.env.STAGING_BOSS_AI_EXECUTION_APPROVED === "true" ? "true" : "false",
  STAGING_FRAUDGUARD_RECEIVER_URL:
    process.env.STAGING_FRAUDGUARD_RECEIVER_URL,
  STAGING_FRAUDGUARD_CLIENT_KEY:
    process.env.STAGING_FRAUDGUARD_CLIENT_KEY,
  STAGING_FRAUDGUARD_PROFILE_HMAC_KEY:
    process.env.STAGING_FRAUDGUARD_PROFILE_HMAC_KEY,
};
const frontendEnv = {
  PATH: process.env.PATH,
  HOME: process.env.HOME,
  PORT: frontendPort,
  BASE_PATH: "/aimm-staging/",
  AIMM_STAGING_API_PORT: apiPort,
  NODE_ENV: "development",
  VITE_CLERK_PUBLISHABLE_KEY: publishableKey,
  REPL_ID: process.env.REPL_ID,
};

const children = [];
let stopping = false;
let vite;

function stop(code = 0, signal = "SIGTERM") {
  if (stopping) return;
  stopping = true;
  process.exitCode = code;
  for (const child of children) {
    if (child.exitCode === null) child.kill(signal);
  }
  if (vite && vite.exitCode === null) vite.kill(signal);
}

function watch(child, name) {
  child.on("error", (error) => {
    console.error(`${name} process failed: ${error.message}`);
    stop(1);
  });
  child.on("exit", (code) => {
    if (!stopping) {
      console.error(`${name} process exited unexpectedly.`);
      stop(code ?? 1);
    }
  });
}

function canReachApi() {
  return new Promise((resolve) => {
    const socket = net.createConnection({
      host: "127.0.0.1",
      port: Number(apiPort),
    });
    socket.once("connect", () => {
      socket.destroy();
      resolve(true);
    });
    socket.once("error", () => resolve(false));
  });
}

async function waitForApi(child) {
  const deadline = Date.now() + 60000;
  while (Date.now() < deadline && child.exitCode === null) {
    if (await canReachApi()) return true;
    await new Promise((resolve) => setTimeout(resolve, 150));
  }
  return false;
}

process.on("SIGINT", () => stop(0, "SIGINT"));
process.on("SIGTERM", () => stop(0, "SIGTERM"));

const api = spawn(process.execPath, ["src/launch.mjs"], {
  cwd: apiRoot,
  env: apiEnv,
  stdio: "inherit",
});
children.push(api);
watch(api, "Staging API");

if (!(await waitForApi(api))) {
  console.error("Staging API did not become ready on its private loopback port.");
  stop(1);
} else if (!stopping) {
  vite = spawn(process.execPath, ["scripts/vite.mjs"], {
    cwd: frontendRoot,
    env: frontendEnv,
    stdio: "inherit",
  });
  watch(vite, "Staging frontend");
}
