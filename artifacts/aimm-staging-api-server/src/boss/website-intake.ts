import { fork } from "node:child_process";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { z } from "zod/v4";
import { bossIntakeInputSchema } from "@workspace/aimm-staging-contracts";
import { applyBossCommand, audit, bossDate, BossError, type StoredBoss } from "./engine.ts";

type IntakeInput = z.infer<typeof bossIntakeInputSchema>;
const output = z.object({
  brief: z.string().max(900), gstin: z.string().max(15).nullable(),
  candidates: z.array(z.string().max(15)).max(10), sourceExcerpt: z.string().max(600),
  status: z.enum(["source_unverified", "no_match"]), note: z.string().max(240),
  httpStatus: z.literal(200),
}).strict();
const running = new Map<string, () => void>();
const generations = new Map<string, number>();
export function websiteGeneration(owner: string) { return generations.get(owner) || 0; }
export function stopWebsiteLookup(owner: string) {
  generations.set(owner, websiteGeneration(owner) + 1);
  running.get(owner)?.();
}
export function stopIntakeRows(state: StoredBoss) {
  for (const row of state.intakes || []) if (row.status === "pending") {
    row.status = "stopped"; row.note = "Stopped. No follow-up page or automatic retry.";
  }
}
export function createIntake(state: StoredBoss, input: IntakeInput, now: Date) {
  const rows = state.intakes ||= [];
  if (rows.length >= 500 || state.records.length >= 999) throw new BossError(409, "Department sheet is full. Export before adding records.");
  if (input.mode === "search" && rows.some(row => row.status === "pending"))
    throw new BossError(409, "A website check is already pending. Stop it before another.");
  if (input.mode === "search" && rows.filter(row => row.mode === "search" &&
      now.getTime() - Date.parse(row.createdAt) < 60000).length >= 3)
    throw new BossError(429, "Three website checks per minute. No background queue or retry.");
  const row: StoredBoss["intakes"][number] = {
    id: randomUUID(), mode: input.mode, department: input.department, question: input.question,
    url: input.url, brief: "", gstin: null, candidates: [], sourceExcerpt: "",
    status: "pending", createdAt: now.toISOString(), recordId: null, note: "",
  };
  rows.push(row); audit(state, "department_intake_started", row.id, now);
  if (input.mode === "manual") completeIntake(state, row.id, {
    brief: input.text, gstin: input.gstin || null, candidates: input.gstin ? [input.gstin] : [],
    sourceExcerpt: "", status: "manual", note: "Manually supplied; not verified against GST records.",
  }, now);
  return row.id;
}
export function completeIntake(state: StoredBoss, id: string, result: {
  brief?: string; gstin?: string | null; candidates?: string[]; sourceExcerpt?: string;
  status: "manual" | "source_unverified" | "no_match" | "timeout" | "failed"; note: string;
}, now: Date) {
  const row = state.intakes?.find(row => row.id === id);
  if (!row || row.status !== "pending") return false; // A stop invalidates late results.
  Object.assign(row, result);
  if (["manual", "source_unverified", "no_match"].includes(row.status) && state.records.length < 1000) {
    applyBossCommand(state, { action: "record_save", payload: {
      title: `${row.department} · ${row.mode === "manual" ? "Manual" : "Website"} · ${row.question}`.slice(0, 160),
      text: [`Question: ${row.question}`, row.brief, `GSTIN: ${row.gstin || "not provided/established"}`,
        row.note, `Source: ${row.url || "manual owner entry"}`, row.sourceExcerpt].join("\n"),
      date: bossDate(now).date, role: row.department, reviewed: false,
      classification: "business_record", notPolicyOrTraining: true,
    } }, now);
    row.recordId = state.records.at(-1)!.id;
  }
  audit(state, "department_intake_stopped", row.id, now);
  return true;
}
export async function lookupWebsite(owner: string, input: Extract<IntakeInput, { mode: "search" }>, generation = websiteGeneration(owner), deadline = Date.now() + 7000) {
  if (generation !== websiteGeneration(owner)) throw new BossError(423, "Website check was stopped before it started.");
  if (Date.now() >= deadline) throw new BossError(504, "Website deadline already reached; no page requested.");
  if (running.has(owner) || running.size >= 5) throw new BossError(429, "Website worker is busy. No request was queued.");
  const child = fork(path.join(process.env.AIMM_BOSS_DATA_DIR!, "website-worker.mjs"), [], {
    env: { PATH: process.env.PATH }, stdio: ["ignore", "ignore", "ignore", "ipc"],
  });
  return await new Promise<z.infer<typeof output>>((resolve, reject) => {
    let settled = false;
    const finish = (error?: BossError, data?: z.infer<typeof output>) => {
      if (settled) return; settled = true;
      clearTimeout(timer); running.delete(owner); child.kill();
      if (error) reject(error); else resolve(data!);
    };
    running.set(owner, () => finish(new BossError(423, "Website check stopped. No retry.")));
    const timer = setTimeout(() => finish(new BossError(504, "Website deadline reached. No retry.")), Math.max(1, Math.min(7000, deadline - Date.now())));
    child.once("error", () => finish(new BossError(502, "Website worker unavailable.")));
    child.once("exit", () => { if (!settled) finish(new BossError(502, "Website worker stopped.")); });
    child.once("message", (message: unknown) => {
      const parsed = output.safeParse(message);
      if (!parsed.success) {
        const timeout = message && typeof message === "object" && "error" in message && message.error === "timeout";
        finish(new BossError(timeout ? 504 : 502, "Exact page unavailable, unsafe, too large or redirected. No other page was fetched."));
      } else finish(undefined, parsed.data);
    });
    child.send({ url: input.url, question: input.question, department: input.department });
  });
}
