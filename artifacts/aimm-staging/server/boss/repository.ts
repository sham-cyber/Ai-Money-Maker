import type { PGlite } from "@electric-sql/pglite";
import { freshBoss, type StoredBoss } from "./engine.ts";

export function createBossRepository(client: PGlite) {
  let initialized: Promise<unknown> | undefined;
  function init() {
    initialized ??= client.exec(`CREATE TABLE IF NOT EXISTS private_boss_workspaces (
      owner_id TEXT PRIMARY KEY, state JSONB NOT NULL, updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )`);
    return initialized;
  }
  return {
    async withBoss<T>(ownerId: string, fn: (state: StoredBoss) => T | Promise<T>): Promise<T> {
      if (!ownerId || ownerId === "staging-owner") throw new Error("Real authenticated owner required");
      await init();
      return client.transaction(async tx => {
        await tx.query("INSERT INTO private_boss_workspaces(owner_id,state) VALUES ($1,$2) ON CONFLICT DO NOTHING",
          [ownerId, JSON.stringify(freshBoss())]);
        const rows = await tx.query<{ state: StoredBoss }>("SELECT state FROM private_boss_workspaces WHERE owner_id=$1 FOR UPDATE", [ownerId]);
        const state = structuredClone(rows.rows[0]!.state);
        state.aiState ??= freshBoss().aiState;
        state.aiState.sessionId ??= "";
        for (const manager of state.managers) manager.phone ??= "";
        state.analyses ??= [];
        state.settings.dailyAiRequestCap ??= 0;
        const result = await fn(state);
        await tx.query("UPDATE private_boss_workspaces SET state=$1,updated_at=now() WHERE owner_id=$2",
          [JSON.stringify(state), ownerId]);
        return result;
      });
    },
    async allBossOwners() {
      await init();
      return (await client.query<{ owner_id: string }>("SELECT owner_id FROM private_boss_workspaces")).rows.map(r => r.owner_id);
    },
  };
}
