import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { getAuth } from "@clerk/express";
import { eq } from "drizzle-orm";
import { Router, type Request, type RequestHandler, type Response } from "express";
import { z } from "zod/v4";
import { db, ownerApiSecuritySettings } from "@workspace/db";
import { deleteSIECredentialAndDisableAI } from "../services/invoice-followup-settings";
import { getFraudGuardStatus } from "../services/fraudguard-telemetry";
import {
  deleteOwnerCredential,
  hashOwnerSecret,
  isOwnerCredentialProvider,
  listOwnerCredentialProviders,
  saveOwnerCredential,
  verifyOwnerSecret,
} from "../services/owner-api-vault";

const router = Router();
const UNLOCK_COOKIE = "owner_api_unlock";
const UNLOCK_TTL_MS = 15 * 60 * 1000;
const MAX_FAILURES = 5;
const LOCKOUT_MS = 15 * 60 * 1000;
const passwordSchema = z.string().min(12).max(128);
const pinSchema = z.string().regex(/^\d{4,8}$/);
const secretSchema = z.string().trim().min(8).max(4096);

const requireUser: RequestHandler = (req, res, next) => {
  const userId = getAuth(req).userId;
  if (!userId) {
    res.status(401).json({ error: "Sign in to manage your private API settings." });
    return;
  }
  res.locals.ownerId = userId;
  next();
};

router.use("/owner/api-settings", requireUser);

function ownerIdFrom(res: Response): string {
  return res.locals.ownerId as string;
}

async function getOrCreateSecurity(ownerId: string) {
  const [existing] = await db
    .select()
    .from(ownerApiSecuritySettings)
    .where(eq(ownerApiSecuritySettings.ownerId, ownerId))
    .limit(1);
  if (existing) return existing;
  const [created] = await db
    .insert(ownerApiSecuritySettings)
    .values({ ownerId })
    .onConflictDoNothing()
    .returning();
  if (created) return created;
  const [afterConflict] = await db
    .select()
    .from(ownerApiSecuritySettings)
    .where(eq(ownerApiSecuritySettings.ownerId, ownerId))
    .limit(1);
  if (!afterConflict) throw new Error("Owner API security settings could not be loaded.");
  return afterConflict;
}

function sessionKey(): Buffer {
  const value = process.env.SESSION_SECRET?.trim();
  if (!value) throw new Error("Owner API settings are not configured.");
  return Buffer.from(value, "utf8");
}

function signUnlock(ownerId: string, expiresAt: number): string {
  const body = `${ownerId}.${expiresAt}.${randomBytes(16).toString("base64url")}`;
  const signature = createHmac("sha256", sessionKey())
    .update(body)
    .digest("base64url");
  return `${body}.${signature}`;
}

function cookieValue(request: Request, name: string): string | null {
  const cookieHeader = request.headers.cookie;
  if (!cookieHeader) return null;
  const prefix = `${name}=`;
  const part = cookieHeader.split(";").map((value) => value.trim()).find((value) => value.startsWith(prefix));
  return part ? decodeURIComponent(part.slice(prefix.length)) : null;
}

function isVaultUnlocked(
  request: Request,
  ownerId: string,
): boolean {
  const token = cookieValue(request, UNLOCK_COOKIE);
  if (!token) return false;
  const parts = token.split(".");
  if (parts.length !== 4) return false;
  const [tokenOwner, expiryText, nonce, signature] = parts;
  if (tokenOwner !== ownerId || !nonce || !signature) return false;
  const expiry = Number(expiryText);
  if (!Number.isSafeInteger(expiry) || expiry <= Date.now()) return false;
  const body = `${tokenOwner}.${expiryText}.${nonce}`;
  const expected = createHmac("sha256", sessionKey()).update(body).digest();
  let actual: Buffer;
  try {
    actual = Buffer.from(signature, "base64url");
  } catch {
    return false;
  }
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

function requireVaultSession(
  request: Request,
  response: Response,
): boolean {
  if (isVaultUnlocked(request, ownerIdFrom(response))) return true;
  response.status(423).json({ error: "Unlock Owner API settings to continue." });
  return false;
}

function setUnlockCookie(
  response: Response,
  ownerId: string,
): void {
  const expiresAt = Date.now() + UNLOCK_TTL_MS;
  response.cookie(UNLOCK_COOKIE, signUnlock(ownerId, expiresAt), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
    path: "/api/owner/api-settings",
    maxAge: UNLOCK_TTL_MS,
  });
}

function clearUnlockCookie(response: Response): void {
  response.clearCookie(UNLOCK_COOKIE, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
    path: "/api/owner/api-settings",
  });
}

async function attemptPasswordFailure(ownerId: string): Promise<void> {
  const settings = await getOrCreateSecurity(ownerId);
  const failures = settings.apiPasswordFailures + 1;
  await db
    .update(ownerApiSecuritySettings)
    .set({
      apiPasswordFailures: failures >= MAX_FAILURES ? 0 : failures,
      apiPasswordLockedUntil:
        failures >= MAX_FAILURES ? new Date(Date.now() + LOCKOUT_MS) : null,
      updatedAt: new Date(),
    })
    .where(eq(ownerApiSecuritySettings.ownerId, ownerId));
}

router.get("/owner/api-settings", async (req, res): Promise<void> => {
  const ownerId = ownerIdFrom(res);
  const settings = await getOrCreateSecurity(ownerId);
  const unlocked = isVaultUnlocked(req, ownerId);
  const configured = unlocked ? await listOwnerCredentialProviders(ownerId) : new Set<string>();
  res.json({
    passwordConfigured: Boolean(settings.apiPasswordHash),
    pinConfigured: Boolean(settings.aiPinHash),
    unlocked,
    credentials: {
      sie: configured.has("sie"),
      whatsapp: configured.has("whatsapp"),
      telegram: configured.has("telegram"),
      fraudguard: configured.has("fraudguard"),
    },
    fraudGuard: unlocked
      ? getFraudGuardStatus({
          ownerId,
          ownerKeyConfigured: configured.has("fraudguard"),
          ownerEventsStopped: settings.fraudGuardEventsStopped,
        })
      : null,
  });
});

router.post("/owner/api-settings/password", async (req, res): Promise<void> => {
  const ownerId = ownerIdFrom(res);
  const currentPassword = req.body?.currentPassword;
  const nextPassword = passwordSchema.safeParse(req.body?.newPassword);
  if (!nextPassword.success) {
    res.status(400).json({ error: "Use a password with 12–128 characters." });
    return;
  }
  const settings = await getOrCreateSecurity(ownerId);
  if (settings.apiPasswordLockedUntil && settings.apiPasswordLockedUntil > new Date()) {
    res.status(429).json({ error: "Too many attempts. Try again after the lockout." });
    return;
  }
  if (settings.apiPasswordHash) {
    const validCurrent =
      typeof currentPassword === "string" &&
      (await verifyOwnerSecret(currentPassword, settings.apiPasswordHash));
    if (!validCurrent) {
      await attemptPasswordFailure(ownerId);
      res.status(403).json({ error: "The current API settings password is incorrect." });
      return;
    }
  }
  const apiPasswordHash = await hashOwnerSecret(nextPassword.data);
  await db
    .update(ownerApiSecuritySettings)
    .set({
      apiPasswordHash,
      apiPasswordFailures: 0,
      apiPasswordLockedUntil: null,
      updatedAt: new Date(),
    })
    .where(eq(ownerApiSecuritySettings.ownerId, ownerId));
  clearUnlockCookie(res);
  res.json({ passwordConfigured: true });
});

router.post("/owner/api-settings/unlock", async (req, res): Promise<void> => {
  const ownerId = ownerIdFrom(res);
  const password = z.string().min(1).max(128).safeParse(req.body?.password);
  if (!password.success) {
    res.status(400).json({ error: "Enter your API settings password." });
    return;
  }
  const settings = await getOrCreateSecurity(ownerId);
  if (settings.apiPasswordLockedUntil && settings.apiPasswordLockedUntil > new Date()) {
    res.status(429).json({ error: "Too many attempts. Try again after the lockout." });
    return;
  }
  if (
    !settings.apiPasswordHash ||
    !(await verifyOwnerSecret(password.data, settings.apiPasswordHash))
  ) {
    await attemptPasswordFailure(ownerId);
    res.status(403).json({ error: "The API settings password is incorrect." });
    return;
  }
  await db
    .update(ownerApiSecuritySettings)
    .set({ apiPasswordFailures: 0, apiPasswordLockedUntil: null, updatedAt: new Date() })
    .where(eq(ownerApiSecuritySettings.ownerId, ownerId));
  setUnlockCookie(res, ownerId);
  res.json({ unlocked: true });
});

router.post("/owner/api-settings/lock", (_req, res): void => {
  clearUnlockCookie(res);
  res.json({ unlocked: false });
});

router.put("/owner/api-settings/fraudguard-stop", async (req, res): Promise<void> => {
  if (!requireVaultSession(req, res)) return;
  const parsed = z.object({ stopped: z.boolean() }).strict().safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Choose whether to stop this account’s event telemetry." });
    return;
  }

  const ownerId = ownerIdFrom(res);
  await getOrCreateSecurity(ownerId);
  await db
    .update(ownerApiSecuritySettings)
    .set({
      fraudGuardEventsStopped: parsed.data.stopped,
      updatedAt: new Date(),
    })
    .where(eq(ownerApiSecuritySettings.ownerId, ownerId));

  res.json({ stopped: parsed.data.stopped });
});

router.put("/owner/api-settings/ai-pin", async (req, res): Promise<void> => {
  if (!requireVaultSession(req, res)) return;
  const ownerId = ownerIdFrom(res);
  const parsed = pinSchema.safeParse(req.body?.pin);
  if (!parsed.success) {
    res.status(400).json({ error: "Choose a 4–8 digit AI PIN." });
    return;
  }
  const aiPinHash = await hashOwnerSecret(parsed.data);
  await db
    .update(ownerApiSecuritySettings)
    .set({
      aiPinHash,
      aiPinFailures: 0,
      aiPinLockedUntil: null,
      updatedAt: new Date(),
    })
    .where(eq(ownerApiSecuritySettings.ownerId, ownerId));
  res.json({ pinConfigured: true });
});

router.put("/owner/api-settings/credentials/:provider", async (req, res): Promise<void> => {
  if (!requireVaultSession(req, res)) return;
  const ownerId = ownerIdFrom(res);
  const provider = Array.isArray(req.params.provider)
    ? req.params.provider[0]
    : req.params.provider;
  if (!provider || !isOwnerCredentialProvider(provider)) {
    res.status(404).json({ error: "That integration is not available yet." });
    return;
  }
  const parsed = secretSchema.safeParse(req.body?.secret);
  if (!parsed.success) {
    res.status(400).json({ error: "Enter a valid credential value." });
    return;
  }
  let secret = parsed.data;
  if (provider === "whatsapp") {
    try {
      const value: unknown = JSON.parse(parsed.data);
      if (
        typeof value !== "object" ||
        value === null ||
        !("accessToken" in value) ||
        typeof value.accessToken !== "string" ||
        value.accessToken.trim().length < 8 ||
        !("phoneNumberId" in value) ||
        typeof value.phoneNumberId !== "string" ||
        !/^\d{6,30}$/.test(value.phoneNumberId.trim())
      ) {
        res.status(400).json({ error: "WhatsApp needs an access token and phone number ID." });
        return;
      }
      secret = JSON.stringify({
        accessToken: value.accessToken.trim(),
        phoneNumberId: value.phoneNumberId.trim(),
      });
    } catch {
      res.status(400).json({ error: "WhatsApp connection data is invalid." });
      return;
    }
  }
  if (provider === "fraudguard") {
    try {
      const value: unknown = JSON.parse(parsed.data);
      if (
        typeof value !== "object" ||
        value === null ||
        !("clientKey" in value) ||
        typeof value.clientKey !== "string" ||
        value.clientKey.trim().length < 8 ||
        value.clientKey.trim().length > 4096 ||
        !("profileHmacKey" in value) ||
        typeof value.profileHmacKey !== "string" ||
        Buffer.byteLength(value.profileHmacKey.trim(), "utf8") < 32 ||
        Buffer.byteLength(value.profileHmacKey.trim(), "utf8") > 4096 ||
        Object.keys(value).some(
          (key) => key !== "clientKey" && key !== "profileHmacKey",
        )
      ) {
        res.status(400).json({
          error: "FraudGuard needs this business’s sender key and an HMAC key of at least 32 bytes.",
        });
        return;
      }
      secret = JSON.stringify({
        clientKey: value.clientKey.trim(),
        profileHmacKey: value.profileHmacKey.trim(),
      });
    } catch {
      res.status(400).json({ error: "FraudGuard connection data is invalid." });
      return;
    }
  }
  await saveOwnerCredential(ownerId, provider, secret);
  res.json({ provider, configured: true });
});

router.delete("/owner/api-settings/credentials/:provider", async (req, res): Promise<void> => {
  if (!requireVaultSession(req, res)) return;
  const ownerId = ownerIdFrom(res);
  const provider = Array.isArray(req.params.provider)
    ? req.params.provider[0]
    : req.params.provider;
  if (!provider || !isOwnerCredentialProvider(provider)) {
    res.status(404).json({ error: "That integration is not available yet." });
    return;
  }
  if (provider === "telegram") {
    res.status(409).json({
      error: "Disconnect Telegram from Marketing so its webhook is removed safely.",
    });
    return;
  }
  if (provider === "sie") {
    await deleteSIECredentialAndDisableAI(ownerId);
  } else {
    await deleteOwnerCredential(ownerId, provider);
  }
  res.json({ provider, configured: false });
});

export default router;
