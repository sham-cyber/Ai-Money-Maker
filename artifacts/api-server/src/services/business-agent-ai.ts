import { createHash } from "node:crypto";

export const BUSINESS_AGENT_MODEL = "Qwen/Qwen3.5-4B";
export const BUSINESS_AGENT_TIMEOUT_MS = 7_000;
export const BUSINESS_AGENT_BACKUP_STOP_MS = 10_000;
export const MAX_AGENT_INPUT_TOKEN_BYTES = 50;
export const MAX_AGENT_OUTPUT_TOKENS = 50;

export type BusinessAgentSource = {
  id: number;
  managerName: string;
  role: string;
  date: string;
  text: string;
};

export type SupervisorFinding = {
  signal: "positive" | "negative" | "uncertain";
  summary: string;
  needsBossIntervention: boolean;
  recommendations: string[];
  evidenceIds: number[];
};

export type BossFinding = {
  summary: string;
  questions: string[];
  evidenceIds: number[];
};

export class BusinessAgentAIError extends Error {
  constructor(
    readonly kind: "timeout" | "provider" | "invalid_output" | "too_many_words",
    message: string,
  ) {
    super(message);
    this.name = "BusinessAgentAIError";
  }
}

export function countAgentWords(value: string): number {
  return value.trim().split(/\s+/u).filter(Boolean).length;
}

const supervisorSystemPrompt =
  "Supervisor AI reviews only supplied owner-reviewed evidence. This is a short excerpt; missing, incomplete, or conflicting evidence is uncertain. Classify positive, negative, or uncertain. Recommend only; never message, spend, approve, file GST, hire, or fire. Cite the supplied report ID. Ask Boss only for a cited negative needing intervention. Return strict JSON with signal, short summary, needsBossIntervention, at most one recommendation, and evidenceIds.";

const bossSystemPrompt =
  "You are Boss AI, an improvement adviser. Review only the cited negative finding and report. Suggest one measurable option and at most one short question. Never act, message, spend, approve, file GST, or decide employment. Cite only the supplied report ID. Return strict JSON with summary, questions, evidenceIds.";

function utf8ByteLength(value: string): number {
  return new TextEncoder().encode(value).length;
}

function truncateUtf8Bytes(value: string, maxBytes: number): string {
  let result = "";
  let usedBytes = 0;
  for (const character of value) {
    const characterBytes = utf8ByteLength(character);
    if (usedBytes + characterBytes > maxBytes) break;
    result += character;
    usedBytes += characterBytes;
  }
  return result;
}

function buildBossInput(
  finding: string,
  source: BusinessAgentSource | undefined,
): string {
  const evidenceId = source ? String(source.id) : "";
  const prefix = truncateUtf8Bytes(
    `Negative finding: ${finding} Evidence ${evidenceId}: `,
    MAX_AGENT_INPUT_TOKEN_BYTES,
  );
  const remainingBytes = MAX_AGENT_INPUT_TOKEN_BYTES - utf8ByteLength(prefix);
  return `${prefix}${truncateUtf8Bytes(source?.text ?? "", remainingBytes)}`;
}

function buildSupervisorInput(
  question: string,
  source: BusinessAgentSource | undefined,
): string {
  const questionPrefix = truncateUtf8Bytes(question, 20);
  const prefix = truncateUtf8Bytes(
    `Q:${questionPrefix} E${source?.id ?? ""}: `,
    MAX_AGENT_INPUT_TOKEN_BYTES,
  );
  const remainingBytes = MAX_AGENT_INPUT_TOKEN_BYTES - utf8ByteLength(prefix);
  return `${prefix}${truncateUtf8Bytes(source?.text ?? "", remainingBytes)}`;
}

function parseEvidenceIds(value: unknown, sources: BusinessAgentSource[]): number[] {
  if (!Array.isArray(value) || value.length > 5) {
    throw new BusinessAgentAIError("invalid_output", "The AI result did not pass evidence checks.");
  }
  const allowed = new Set(sources.map((source) => source.id));
  const ids = [...new Set(value)];
  if (
    ids.some((id) => !Number.isSafeInteger(id) || !allowed.has(id as number)) ||
    (sources.length > 0 && ids.length === 0)
  ) {
    throw new BusinessAgentAIError("invalid_output", "The AI result cited an unavailable report.");
  }
  return ids as number[];
}

function parseSupervisor(value: unknown, sources: BusinessAgentSource[]): SupervisorFinding {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new BusinessAgentAIError("invalid_output", "The Supervisor result was not valid JSON.");
  }
  const result = value as Record<string, unknown>;
  const keys = Object.keys(result);
  if (
    keys.some((key) => !["signal", "summary", "needsBossIntervention", "recommendations", "evidenceIds"].includes(key)) ||
    !["positive", "negative", "uncertain"].includes(String(result.signal)) ||
    typeof result.summary !== "string" ||
    result.summary.trim().length === 0 ||
    result.summary.length > 500 ||
    typeof result.needsBossIntervention !== "boolean" ||
    !Array.isArray(result.recommendations) ||
    result.recommendations.length > 1 ||
    result.recommendations.some((item) => typeof item !== "string" || !item.trim() || item.length > 300)
  ) {
    throw new BusinessAgentAIError("invalid_output", "The Supervisor result did not pass validation.");
  }
  const evidenceIds = parseEvidenceIds(result.evidenceIds, sources);
  if (
    (result.signal !== "negative" && result.needsBossIntervention) ||
    (result.signal === "negative" && evidenceIds.length === 0 && result.needsBossIntervention)
  ) {
    throw new BusinessAgentAIError("invalid_output", "Only a cited negative finding may involve Boss.");
  }
  const outputWords = countAgentWords(
    [result.summary, ...result.recommendations as string[]].join(" "),
  );
  if (outputWords > MAX_AGENT_OUTPUT_TOKENS) {
    throw new BusinessAgentAIError("too_many_words", "Supervisor output exceeded the 50-token response safeguard.");
  }
  return {
    signal: result.signal as SupervisorFinding["signal"],
    summary: result.summary.trim(),
    needsBossIntervention: result.needsBossIntervention,
    recommendations: (result.recommendations as string[]).map((item) => item.trim()),
    evidenceIds,
  };
}

function parseBoss(value: unknown, sources: BusinessAgentSource[]): BossFinding {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new BusinessAgentAIError("invalid_output", "The Boss result was not valid JSON.");
  }
  const result = value as Record<string, unknown>;
  if (
    Object.keys(result).some((key) => !["summary", "questions", "evidenceIds"].includes(key)) ||
    typeof result.summary !== "string" ||
    !result.summary.trim() ||
    result.summary.length > 1_200 ||
    !Array.isArray(result.questions) ||
    result.questions.length > 2 ||
    result.questions.some((item) => typeof item !== "string" || !item.trim() || item.length > 300)
  ) {
    throw new BusinessAgentAIError("invalid_output", "The Boss result did not pass validation.");
  }
  const evidenceIds = parseEvidenceIds(result.evidenceIds, sources);
  const outputWords = countAgentWords(
    [result.summary, ...result.questions as string[]].join(" "),
  );
  if (outputWords > MAX_AGENT_OUTPUT_TOKENS) {
    throw new BusinessAgentAIError("too_many_words", "Boss output exceeded the 50-token response safeguard.");
  }
  return {
    summary: result.summary.trim(),
    questions: (result.questions as string[]).map((item) => item.trim()),
    evidenceIds,
  };
}

async function singleChatRequest(
  apiKey: string,
  role: "supervisor" | "boss",
  payload: unknown,
  fetcher: typeof fetch,
): Promise<string> {
  const userContent = typeof payload === "string" ? payload : JSON.stringify(payload);
  if (utf8ByteLength(userContent) > MAX_AGENT_INPUT_TOKEN_BYTES) {
    throw new BusinessAgentAIError(
      "too_many_words",
      `${role === "boss" ? "Boss" : "Supervisor"} evidence context exceeded its conservative 50-token input bound.`,
    );
  }

  const controller = new AbortController();
  const primaryTimer = setTimeout(
    () => controller.abort(),
    BUSINESS_AGENT_TIMEOUT_MS,
  );
  let backupTimer: ReturnType<typeof setTimeout> | undefined;
  const backupStop = new Promise<never>((_, reject) => {
    backupTimer = setTimeout(
      () => reject(
        new BusinessAgentAIError(
          "timeout",
          "The SIE request reached its independent backup stop. No retry was made.",
        ),
      ),
      BUSINESS_AGENT_BACKUP_STOP_MS,
    );
    backupTimer.unref?.();
  });
  try {
    const response = await Promise.race([
      fetcher("https://api.superlinked.com/v1/chat/completions", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        redirect: "error",
        body: JSON.stringify({
          model: BUSINESS_AGENT_MODEL,
          messages: [
            { role: "system", content: role === "supervisor" ? supervisorSystemPrompt : bossSystemPrompt },
            { role: "user", content: userContent },
          ],
          max_completion_tokens: MAX_AGENT_OUTPUT_TOKENS,
          temperature: 0,
        }),
        signal: controller.signal,
      }),
      backupStop,
    ]);
    if (!response.ok) {
      throw new BusinessAgentAIError("provider", "SIE did not complete the request. No retry was made.");
    }
    const data = await response.json() as {
      choices?: Array<{ message?: { content?: unknown } }>;
    };
    const content = data.choices?.[0]?.message?.content;
    if (typeof content !== "string") {
      throw new BusinessAgentAIError("invalid_output", "SIE returned no usable text. No retry was made.");
    }
    return content;
  } catch (error) {
    if (error instanceof BusinessAgentAIError) throw error;
    if (controller.signal.aborted) {
      throw new BusinessAgentAIError("timeout", "The SIE request stopped at its timeout. No retry was made.");
    }
    throw new BusinessAgentAIError("provider", "The SIE request failed. No retry was made.");
  } finally {
    clearTimeout(primaryTimer);
    if (backupTimer) clearTimeout(backupTimer);
  }
}

function parseJson(content: string): unknown {
  try {
    return JSON.parse(content);
  } catch {
    throw new BusinessAgentAIError("invalid_output", "SIE returned invalid JSON. No retry was made.");
  }
}

export async function runSupervisorReview(input: {
  apiKey: string;
  question: string;
  sources: BusinessAgentSource[];
  workflowPolicy?: string;
  ownerQaGuidance?: string;
  fetcher?: typeof fetch;
  allowBoss?: () => Promise<boolean>;
}): Promise<{
  supervisor: SupervisorFinding;
  boss: BossFinding | null;
  bossStatus: "not_needed" | "completed" | "budget_blocked" | "failed";
  supervisorInputWords: number;
  supervisorOutputWords: number;
  bossInputWords: number;
  bossOutputWords: number;
}> {
  const fetcher = input.fetcher ?? fetch;
  const supervisorSources = input.sources.slice(0, 1);
  const supervisorPayload = buildSupervisorInput(
    input.question,
    supervisorSources[0],
  );
  const supervisorInputWords = countAgentWords(supervisorPayload);
  const rawSupervisor = await singleChatRequest(
    input.apiKey,
    "supervisor",
    supervisorPayload,
    fetcher,
  );
  const supervisor = parseSupervisor(parseJson(rawSupervisor), supervisorSources);
  const supervisorOutputWords = countAgentWords(
    [supervisor.summary, ...supervisor.recommendations].join(" "),
  );

  if (supervisor.signal !== "negative" || !supervisor.needsBossIntervention) {
    return {
      supervisor,
      boss: null,
      bossStatus: "not_needed",
      supervisorInputWords,
      supervisorOutputWords,
      bossInputWords: 0,
      bossOutputWords: 0,
    };
  }

  const citedSources = input.sources.filter((source) =>
    supervisor.evidenceIds.includes(source.id),
  );
  const bossSources = citedSources.slice(0, 1);
  const bossPayload = buildBossInput(supervisor.summary, bossSources[0]);
  const bossInputWords = countAgentWords(bossPayload);
  if (input.allowBoss) {
    try {
      if (!(await input.allowBoss())) {
        return {
          supervisor,
          boss: null,
          bossStatus: "budget_blocked",
          supervisorInputWords,
          supervisorOutputWords,
          bossInputWords,
          bossOutputWords: 0,
        };
      }
    } catch {
      return {
        supervisor,
        boss: null,
        bossStatus: "budget_blocked",
        supervisorInputWords,
        supervisorOutputWords,
        bossInputWords,
        bossOutputWords: 0,
      };
    }
  }
  let boss: BossFinding | null = null;
  let bossStatus: "completed" | "failed" = "completed";
  let bossOutputWords = 0;
  try {
    const rawBoss = await singleChatRequest(input.apiKey, "boss", bossPayload, fetcher);
    boss = parseBoss(parseJson(rawBoss), bossSources);
    bossOutputWords = countAgentWords([boss.summary, ...boss.questions].join(" "));
  } catch {
    bossStatus = "failed";
  }
  return {
    supervisor,
    boss,
    bossStatus,
    supervisorInputWords,
    supervisorOutputWords,
    bossInputWords,
    bossOutputWords,
  };
}

export function stableReviewFingerprint(reportIds: number[], question: string): string {
  return createHash("sha256")
    .update([...reportIds].sort((a, b) => a - b).join(","))
    .update("\n")
    .update(question.trim())
    .digest("hex");
}
