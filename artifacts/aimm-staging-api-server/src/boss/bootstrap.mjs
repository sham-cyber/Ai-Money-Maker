// Public authentication metadata only. No private key or API credential is read.
import { copyFile, mkdir, readFile, writeFile, rename } from "node:fs/promises";
import { createPublicKey, randomBytes } from "node:crypto";
import path from "node:path";

export async function prepareBossAuth(publishableKey, directory) {
  await mkdir(directory, { recursive: true, mode: 0o700 });
  await copyFile(new URL("./provider-worker.mjs", import.meta.url), path.join(directory, "provider-worker.mjs"));
  await copyFile(new URL("./website-worker.mjs", import.meta.url), path.join(directory, "website-worker.mjs"));
  const authFile = path.join(directory, "auth-public.json");
  let issuer = "";
  try {
    const suffix = publishableKey.replace(/^pk_(test|live)_/, "");
    const host = Buffer.from(suffix, "base64").toString("utf8").replace(/\$$/, "");
    if (!host || !/^[a-zA-Z0-9.-]+$/.test(host) || !host.includes(".") || host.includes(".."))
      throw new Error("Invalid authentication host");
    issuer = `https://${host}`;
    const response = await fetch(`${issuer}/.well-known/jwks.json`, {
      signal: AbortSignal.timeout(5000), redirect: "error",
    });
    if (!response.ok) throw new Error("Authentication metadata unavailable");
    const data = await response.json();
    if (!Array.isArray(data.keys) || !data.keys.length || data.keys.length > 10)
      throw new Error("Invalid authentication metadata");
    const keys = data.keys.filter(k => k.kty === "RSA" && k.kid && k.n && k.e).map(k => ({
      kid: k.kid, pem: createPublicKey({ key: k, format: "jwk" }).export({ type: "spki", format: "pem" }),
    }));
    if (!keys.length) throw new Error("No compatible authentication key");
    await writeFile(`${authFile}.tmp`, JSON.stringify({ issuer, keys, refreshedAt: Date.now() }), { mode: 0o600 });
    await rename(`${authFile}.tmp`, authFile);
  } catch {
    // A missing/stale cache fails closed in auth.ts; never substitute test auth.
    try {
      const cached = JSON.parse(await readFile(authFile, "utf8"));
      if (cached.issuer !== issuer) await writeFile(authFile, "{}", { mode: 0o600 });
    } catch { /* protected login stays unavailable */ }
  }
  const keyFile = path.join(directory, "vault-key");
  try { await writeFile(keyFile, randomBytes(32), { flag: "wx", mode: 0o600 }); }
  catch (error) { if (error.code !== "EEXIST") throw error; }
}
