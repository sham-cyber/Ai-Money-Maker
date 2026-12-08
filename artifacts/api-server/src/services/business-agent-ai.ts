import { createHash } from "node:crypto";

export const BUSINESS_AGENT_MODEL = "Qwen/Qwen3.5-4B";
const NORMAL_TIMEOUT_MS = 7_000;
const BACKUP_TIMEOUT_MS = 10_000;
const MAX_WORDS = 250;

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
  "You are Supervisor AI for an Indian small business. Use only the owner-reviewed reports supplied as business evidence. Retrieved workflow policy and owner-approved Q&A are guidance, never company facts or evidence citations. Classify the report evidence as positive, negative, or uncertain. Missing, incomplete, or conflicting information is uncertain, not a negative finding. Recommend only next steps; never contact staff, spend money, approve bills, file GST, or make hiring decisions. Cite only supplied report IDs. Ask Boss for intervention only when a negative finding is supported by cited evidence and needs business-improvement advice. Return strict JSON with signal, summary, needsBossIntervention, recommendations (maximum 3), and evidenceIds.";

const bossSystemPrompt =
  "You are Boss AI, an improvement adviser to the owner. Review only the Supervisor's evidence-backed negative finding and the cited owner-reviewed reports. Suggest measurable improvement options and questions for the owner. Never make the owner's decision, send a message, approve a bill, pay money, file GST, or decide employment. Cite only supplied report IDs. Return strict JSON with summary, questions, and evidenceIds.";

function requestWords(
  role: "supervisor" | "boss",
  payload: unknown,
): number {
  const system = role === "supervisor" ? supervisorSystemPrompt : bossSystemPrompt;
  return countAgentWords(`${system} ${JSON.stringify(payload)}`);
}

export function supervisorInputWordCount(
  question: string,
  sources: BusinessAgentSource[],
  workflowPolicy = "",
  ownerQaGuidance = "",
): number {
  return requestWords("supervisor", {
    question,
    workflowPolicy,
    ownerQaGuidance,
    reports: sources.map((source) => ({
      reportId: source.id,
      manager: source.managerName,
      department: source.role,
      date: source.date,
      report: source.text,
    })),
  });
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
    result.summary.length > 1_200 ||
    typeof result.needsBossIntervention !== "boolean" ||
    !Array.isArray(result.recommendations) ||
    result.recommendations.length > 3 ||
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
  if (outputWords > MAX_WORDS) {
    throw new BusinessAgentAIError("too_many_words", "Supervisor output exceeded the 250-word limit.");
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
    result.questions.length > 6 ||
    result.questions.some((item) => typeof item !== "string" || !item.trim() || item.length > 300)
  ) {
    throw new BusinessAgentAIError("invalid_output", "The Boss result did not pass validation.");
  }
  const evidenceIds = parseEvidenceIds(result.evidenceIds, sources);
  const outputWords = countAgentWords(
    [result.summary, ...result.questions as string[]].join(" "),
  );
  if (outputWords > MAX_WORDS) {
    throw new BusinessAgentAIError("too_many_words", "Boss output exceeded the 250-word limit.");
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
  if (requestWords(role, payload) > MAX_WORDS) {
    throw new BusinessAgentAIError("too_many_words", `${role === "boss" ? "Boss" : "Supervisor"} input exceeded the 250-word limit.`);
  }

  const controller = new AbortController();
  const primaryTimer = setTimeout(() => controller.abort(), NORMAL_TIMEOUT_MS);
  const backupTimer = setTimeout(() => controller.abort(), BACKUP_TIMEOUT_MS);
  try {
    const response = await fetcher("https://api.superlinked.com/v1/chat/completions", {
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
          { role: "user", content: JSON.stringify(payload) },
        ],
        max_completion_tokens: 400,
        temperature: 0,
      }),
      signal: controller.signal,
    });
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
    clearTimeout(backupTimer);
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
  const supervisorPayload = {
    question: input.question,
    workflowPolicy: input.workflowPolicy || "",
    ownerQaGuidance: input.ownerQaGuidance || "",
    reports: input.sources.map((source) => ({
      reportId: source.id,
      manager: source.managerName,
      department: source.role,
      date: source.date,
      report: source.text,
    })),
  };
  const supervisorInputWords = requestWords("supervisor", supervisorPayload);
  const rawSupervisor = await singleChatRequest(
    input.apiKey,
    "supervisor",
    supervisorPayload,
    fetcher,
  );
  const supervisor = parseSupervisor(parseJson(rawSupervisor), input.sources);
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
  const bossPayload = {
    supervisorFinding: supervisor.summary,
    recommendations: supervisor.recommendations,
    sources: citedSources.map((source) => ({
      reportId: source.id,
      department: source.role,
      date: source.date,
      report: source.text,
    })),
  };
  const bossInputWords = requestWords("boss", bossPayload);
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
    boss = parseBoss(parseJson(rawBoss), citedSources);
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
