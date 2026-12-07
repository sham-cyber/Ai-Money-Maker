import { Router } from "express";
import path from "node:path";
import { mkdir, readFile, writeFile, rename } from "node:fs/promises";
import { localReadiness } from "./fraudguard-config";
import { makeOfflineProof } from "./fraudguard-offline";
import {
  GetStagingFraudGuardReadinessResponse as getStagingFraudGuardReadinessResponse,
  RunStagingFraudGuardOfflineProofResponse as runStagingFraudGuardOfflineProofResponse,
} from "@workspace/aimm-staging-contracts";

const router = Router();
const proofDir = path.resolve(import.meta.dirname, "../../../.local/aimm-staging-checks");
const proofPath = path.join(proofDir, "offline-proof.json");
async function readProof() {
  try {
    return runStagingFraudGuardOfflineProofResponse.parse(JSON.parse(await readFile(proofPath, "utf8")));
  } catch { return null; }
}
router.get("/staging/fraudguard", async (_req, res) => {
  res.json(getStagingFraudGuardReadinessResponse.parse({
    ...localReadiness(process.env), lastProof: await readProof(),
  }));
});
router.post("/staging/fraudguard/offline-proof", async (_req, res) => {
  if (_req.body && Object.keys(_req.body).length > 0) {
    res.status(400).json({ error: "Offline proof accepts no URL, credentials, event data or options." });
    return;
  }
  // Local deterministic fixtures only; no injected config, credentials or URL.
  const proof = runStagingFraudGuardOfflineProofResponse.parse(await makeOfflineProof());
  await mkdir(proofDir, { recursive: true });
  const temp = `${proofPath}.${crypto.randomUUID()}.tmp`;
  await writeFile(temp, JSON.stringify(proof, null, 2), { mode: 0o600 });
  await rename(temp, proofPath);
  res.json(proof);
});
// Do not add a health proxy, sender endpoint or approval endpoint here.
export default router;
