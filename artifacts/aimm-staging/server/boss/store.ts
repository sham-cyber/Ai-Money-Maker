import { localClient } from "../db";
import { vaultMasterKey } from "./auth.ts";
import { createBossRepository } from "./repository.ts";
import { sealBossKey, openBossKey } from "./vault.ts";
const repository = createBossRepository(localClient);
export const withBoss = repository.withBoss;
export const allBossOwners = repository.allBossOwners;
export { hashBossPin, verifyBossPin } from "./vault.ts";
export async function encryptBossKey(value: string) { return sealBossKey(value, await vaultMasterKey()); }
export async function decryptBossKey(value: string) { return openBossKey(value, await vaultMasterKey()); }
