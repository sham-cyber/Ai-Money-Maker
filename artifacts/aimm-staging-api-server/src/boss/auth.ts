import { readFile } from "node:fs/promises";
import path from "node:path";
import type { Request } from "express";
import { verifyOfflineBossToken } from "./auth-verify.ts";

export const bossDirectory = path.resolve(import.meta.dirname, "../../../../.local/aimm-boss-private");
// During bundling import.meta.dirname is dist/, so paths are supplied by launch.
function directory() { return process.env.AIMM_BOSS_DATA_DIR || bossDirectory; }
export async function bossAuthConfigured() {
  try {
    const doc = JSON.parse(await readFile(path.join(directory(), "auth-public.json"), "utf8"));
    return Boolean(doc.issuer && doc.keys?.length && Date.now() - doc.refreshedAt < 86400000);
  } catch { return false; }
}
export async function bossUser(req: Request): Promise<string | null> {
  if (!(await bossAuthConfigured())) return null;
  try {
    const cookies = Object.fromEntries((req.headers.cookie || "").split(";").map(pair => {
      const i = pair.indexOf("=");
      return i < 0 ? ["", ""] : [pair.slice(0, i).trim(), pair.slice(i + 1).trim()];
    }));
    const token = cookies.__session;
    if (!token || token.length > 16000) return null;
    const doc = JSON.parse(await readFile(path.join(directory(), "auth-public.json"), "utf8"));
    const forwarded = req.headers["x-forwarded-proto"];
    const protocol = typeof forwarded === "string" ? forwarded.split(",")[0].trim() : req.protocol;
    if (!["https", "http"].includes(protocol)) return null;
    const origin = `${protocol}://${req.get("host")}`;
    return verifyOfflineBossToken(token, origin, doc);
  } catch { return null; }
}
export async function vaultMasterKey() {
  const bytes = await readFile(path.join(directory(), "vault-key"));
  if (bytes.length !== 32) throw new Error("Protected vault key is invalid");
  return bytes;
}
