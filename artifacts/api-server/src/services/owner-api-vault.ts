import {
  createCipheriv,
  createDecipheriv,
  hkdfSync,
  randomBytes,
  scrypt as scryptCallback,
  timingSafeEqual,
} from "node:crypto";
import { and, eq } from "drizzle-orm";
import {
  db,
  ownerApiCredentials,
  ownerApiSecuritySettings,
} from "@workspace/db";
import { recordCredentialFailure } from "./credential-attempt-policy";

const CREDENTIAL_PROVIDERS = [
  "sie",
  "whatsapp",
  "telegram",
  "youtube",
  "fraudguard",
] as const;
export type OwnerCredentialProvider = (typeof CREDENTIAL_PROVIDERS)[number];

export function isOwnerCredentialProvider(
  value: string,
): value is OwnerCredentialProvider {
  return CREDENTIAL_PROVIDERS.includes(value as OwnerCredentialProvider);
}

function encryptionKey(): Buffer {
  const sessionSecret = process.env.SESSION_SECRET?.trim();
  if (!sessionSecret) {
    throw new Error("Owner credential encryption is not configured.");
  }
  return Buffer.from(
    hkdfSync(
      "sha256",
      Buffer.from(sessionSecret, "utf8"),
      Buffer.from("ai-money-maker-owner-vault-v1", "utf8"),
      Buffer.from("owner-api-credentials", "utf8"),
      32,
    ),
  );
}

export function encryptOwnerCredential(value: string): {
  encryptedValue: string;
  iv: string;
  authTag: string;
} {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(), iv);
  const encrypted = Buffer.concat([
    cipher.update(value, "utf8"),
    cipher.final(),
  ]);
  return {
    encryptedValue: encrypted.toString("base64"),
    iv: iv.toString("base64"),
    authTag: cipher.getAuthTag().toString("base64"),
  };
}

export function decryptOwnerCredential(input: {
  encryptedValue: string;
  iv: string;
  authTag: string;
}): string {
  const decipher = createDecipheriv(
    "aes-256-gcm",
    encryptionKey(),
    Buffer.from(input.iv, "base64"),
  );
  decipher.setAuthTag(Buffer.from(input.authTag, "base64"));
  return Buffer.concat([
    decipher.update(Buffer.from(input.encryptedValue, "base64")),
    decipher.final(),
  ]).toString("utf8");
}

export async function saveOwnerCredential(
  ownerId: string,
  provider: OwnerCredentialProvider,
  value: string,
): Promise<void> {
  const encrypted = encryptOwnerCredential(value);
  await db
    .insert(ownerApiCredentials)
    .values({ ownerId, provider, ...encrypted })
    .onConflictDoUpdate({
      target: [ownerApiCredentials.ownerId, ownerApiCredentials.provider],
      set: { ...encrypted, updatedAt: new Date() },
    });
}

export async function getOwnerCredential(
  ownerId: string,
  provider: OwnerCredentialProvider,
): Promise<string | null> {
  const [record] = await db
    .select()
    .from(ownerApiCredentials)
    .where(
      and(
        eq(ownerApiCredentials.ownerId, ownerId),
        eq(ownerApiCredentials.provider, provider),
      ),
    );
  if (!record) return null;
  return decryptOwnerCredential(record);
}

export async function listOwnerCredentialProviders(
  ownerId: string,
): Promise<Set<string>> {
  const rows = await db
    .select({ provider: ownerApiCredentials.provider })
    .from(ownerApiCredentials)
    .where(eq(ownerApiCredentials.ownerId, ownerId));
  return new Set(rows.map((row) => row.provider));
}

export async function deleteOwnerCredential(
  ownerId: string,
  provider: OwnerCredentialProvider,
): Promise<void> {
  await db
    .delete(ownerApiCredentials)
    .where(
      and(
        eq(ownerApiCredentials.ownerId, ownerId),
        eq(ownerApiCredentials.provider, provider),
      ),
    );
}

export async function hashOwnerSecret(value: string): Promise<string> {
  const salt = randomBytes(16);
  const derived = await deriveSecret(value, salt);
  return `scrypt$16384$${salt.toString("base64")}$${derived.toString("base64")}`;
}

function deriveSecret(value: string, salt: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scryptCallback(
      value,
      salt,
      64,
      { N: 16_384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 },
      (error, derived) => {
        if (error) reject(error);
        else resolve(derived as Buffer);
      },
    );
  });
}

export async function verifyOwnerSecret(
  value: string,
  savedHash: string,
): Promise<boolean> {
  const [algorithm, cost, saltText, hashText] = savedHash.split("$");
  if (algorithm !== "scrypt" || cost !== "16384" || !saltText || !hashText) {
    return false;
  }
  try {
    const expected = Buffer.from(hashText, "base64");
    const actual = await deriveSecret(value, Buffer.from(saltText, "base64"));
    return expected.length === actual.length && timingSafeEqual(expected, actual);
  } catch {
    return false;
  }
}

export async function recordFailedOwnerCredentialAttempt(
  ownerId: string,
  credential: "password" | "pin",
): Promise<{ blocked: boolean; newlyLocked: boolean }> {
  return db.transaction(async (tx) => {
    await tx
      .insert(ownerApiSecuritySettings)
      .values({ ownerId })
      .onConflictDoNothing();
    const [settings] = await tx
      .select()
      .from(ownerApiSecuritySettings)
      .where(eq(ownerApiSecuritySettings.ownerId, ownerId))
      .for("update");
    if (!settings) throw new Error("Owner security settings could not be loaded.");

    const now = new Date();
    if (credential === "pin") {
      const decision = recordCredentialFailure(
        settings.aiPinFailures,
        settings.aiPinLockedUntil,
        now,
      );
      if (!decision.newlyLocked && decision.blocked) {
        return { blocked: true, newlyLocked: false };
      }
      await tx
        .update(ownerApiSecuritySettings)
        .set({
          aiPinFailures: decision.nextFailures,
          aiPinLockedUntil: decision.nextLockedUntil,
          updatedAt: now,
        })
        .where(eq(ownerApiSecuritySettings.ownerId, ownerId));
      return { blocked: decision.blocked, newlyLocked: decision.newlyLocked };
    }

    const decision = recordCredentialFailure(
      settings.apiPasswordFailures,
      settings.apiPasswordLockedUntil,
      now,
    );
    if (!decision.newlyLocked && decision.blocked) {
      return { blocked: true, newlyLocked: false };
    }
    await tx
      .update(ownerApiSecuritySettings)
      .set({
        apiPasswordFailures: decision.nextFailures,
        apiPasswordLockedUntil: decision.nextLockedUntil,
        updatedAt: now,
      })
      .where(eq(ownerApiSecuritySettings.ownerId, ownerId));
    return { blocked: decision.blocked, newlyLocked: decision.newlyLocked };
  });
}

export async function verifyOwnerAIPin(
  ownerId: string,
  pin: string,
): Promise<{ ok: true } | { ok: false; status: 403 | 429; message: string }> {
  const [settings] = await db
    .select()
    .from(ownerApiSecuritySettings)
    .where(eq(ownerApiSecuritySettings.ownerId, ownerId))
    .limit(1);
  if (!settings?.aiPinHash) {
    return {
      ok: false,
      status: 403,
      message: "Set an AI PIN on the Owner API settings page first.",
    };
  }
  if (settings.aiPinLockedUntil && settings.aiPinLockedUntil > new Date()) {
    return {
      ok: false,
      status: 429,
      message: "Too many PIN attempts. Try again after the lockout.",
    };
  }
  if (!(await verifyOwnerSecret(pin, settings.aiPinHash))) {
    const failure = await recordFailedOwnerCredentialAttempt(ownerId, "pin");
    return {
      ok: false,
      status: failure.blocked && !failure.newlyLocked ? 429 : 403,
      message:
        failure.blocked && !failure.newlyLocked
          ? "Too many PIN attempts. Try again after the lockout."
          : "The AI PIN is incorrect.",
    };
  }
  await db
    .update(ownerApiSecuritySettings)
    .set({
      aiPinFailures: 0,
      aiPinLockedUntil: null,
      updatedAt: new Date(),
    })
    .where(eq(ownerApiSecuritySettings.ownerId, ownerId));
  return { ok: true };
}
