import assert from "node:assert/strict";
import test from "node:test";
import {
  BUSINESS_AGENT_BACKUP_STOP_MS,
  BUSINESS_AGENT_TIMEOUT_MS,
  MAX_AGENT_INPUT_TOKEN_BYTES,
  MAX_AGENT_OUTPUT_TOKENS,
  BusinessAgentAIError,
  runSupervisorReview,
  type BusinessAgentSource,
} from "./business-agent-ai";

const sources: BusinessAgentSource[] = [
  {
    id: 17,
    managerName: "Finance manager",
    role: "finance",
    date: "2026-12-07",
    text: "The reviewed daily report records lower confirmed orders than the owner-approved target.",
  },
];

function response(content: unknown): Response {
  return new Response(JSON.stringify({
    choices: [{ message: { content: JSON.stringify(content) } }],
  }), { status: 200, headers: { "Content-Type": "application/json" } });
}

test("positive Supervisor findings stop after one SIE request", async () => {
  let calls = 0;
  let supervisorRequestBody: Record<string, unknown> | undefined;
  const result = await runSupervisorReview({
    apiKey: "test-key-not-used-on-network",
    question: "Summarize the reviewed reports.",
    sources,
    fetcher: async (_url, init) => {
      calls += 1;
      supervisorRequestBody = JSON.parse(String(init?.body)) as Record<string, unknown>;
      return response({
        signal: "positive",
        summary: "The reviewed report shows the stated target was met.",
        needsBossIntervention: false,
        recommendations: ["Continue the current review cadence."],
        evidenceIds: [17],
      });
    },
  });
  assert.equal(calls, 1);
  assert.equal(result.supervisor.signal, "positive");
  assert.equal(result.bossStatus, "not_needed");
  assert.equal(result.boss, null);
  assert.equal(
    supervisorRequestBody?.max_completion_tokens,
    MAX_AGENT_OUTPUT_TOKENS,
  );
  const supervisorMessages =
    supervisorRequestBody?.messages as Array<{ content: string }>;
  assert.ok(
    new TextEncoder().encode(supervisorMessages[1]?.content ?? "").length <=
      MAX_AGENT_INPUT_TOKEN_BYTES,
  );
});

test("SIE requests reject redirects so the owner key cannot be forwarded", async () => {
  let redirectMode: string | undefined;
  await runSupervisorReview({
    apiKey: "test-key-not-used-on-network",
    question: "Summarize the reviewed reports.",
    sources,
    fetcher: async (_input, init) => {
      redirectMode = init?.redirect;
      return response({
        signal: "positive",
        summary: "The reviewed report shows the stated target was met.",
        needsBossIntervention: false,
        recommendations: [],
        evidenceIds: [17],
      });
    },
  });
  assert.equal(redirectMode, "error");
});

test("Boss runs only after a cited negative finding and separate budget approval", async () => {
  let calls = 0;
  let bossRequestBody: Record<string, unknown> | undefined;
  const result = await runSupervisorReview({
    apiKey: "test-key-not-used-on-network",
    question: "Review the confirmed sales gap.",
    sources,
    allowBoss: async () => true,
    fetcher: async (_url, init) => {
      calls += 1;
      if (calls === 2) {
        bossRequestBody = JSON.parse(String(init?.body)) as Record<string, unknown>;
      }
      return calls === 1
        ? response({
            signal: "negative",
            summary: "The reviewed report is below its same-day target.",
            needsBossIntervention: true,
            recommendations: ["Ask the manager for the confirmed order count."],
            evidenceIds: [17],
          })
        : response({
            summary: "Review the next confirmed sales checkpoint against the target.",
            questions: ["Which confirmed orders changed the result?"],
            evidenceIds: [17],
          });
    },
  });
  assert.equal(calls, 2);
  assert.equal(result.bossStatus, "completed");
  assert.equal(result.boss?.evidenceIds[0], 17);
  assert.equal(bossRequestBody?.max_completion_tokens, MAX_AGENT_OUTPUT_TOKENS);
  const bossMessages = bossRequestBody?.messages as Array<{ content: string }>;
  const bossContext = bossMessages[1]?.content ?? "";
  assert.ok(new TextEncoder().encode(bossContext).length <= MAX_AGENT_INPUT_TOKEN_BYTES);
});

test("a positive finding never invokes Boss, even if the model requests intervention", async () => {
  let calls = 0;
  await assert.rejects(
    runSupervisorReview({
      apiKey: "test-key-not-used-on-network",
      question: "Review the report.",
      sources,
      fetcher: async () => {
        calls += 1;
        return response({
          signal: "positive",
          summary: "The report is positive.",
          needsBossIntervention: true,
          recommendations: [],
          evidenceIds: [17],
        });
      },
    }),
    BusinessAgentAIError,
  );
  assert.equal(calls, 1);
});

test("provider failure is terminal and is never retried", async () => {
  let calls = 0;
  await assert.rejects(
    runSupervisorReview({
      apiKey: "test-key-not-used-on-network",
      question: "Review the report.",
      sources,
      fetcher: async () => {
        calls += 1;
        return new Response("unavailable", { status: 503 });
      },
    }),
    /No retry was made/,
  );
  assert.equal(calls, 1);
});

test("Supervisor primary timeout aborts its mocked provider request", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  try {
    let requestSignal: AbortSignal | undefined;
    const pending = runSupervisorReview({
      apiKey: "test-key-not-used-on-network",
      question: "Review the report.",
      sources,
      fetcher: async (_url, init) => new Promise<Response>((_resolve, reject) => {
        requestSignal = init?.signal as AbortSignal;
        requestSignal.addEventListener("abort", () => reject(new Error("mock request aborted")), { once: true });
      }),
    });

    t.mock.timers.tick(BUSINESS_AGENT_TIMEOUT_MS);
    await assert.rejects(pending, (error: unknown) =>
      error instanceof BusinessAgentAIError && error.kind === "timeout",
    );
    assert.equal(requestSignal?.aborted, true);
  } finally {
    t.mock.timers.reset();
  }
});

test("Supervisor backup stop returns when a mocked provider ignores abort", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  try {
    let settled = false;
    const pending = runSupervisorReview({
      apiKey: "test-key-not-used-on-network",
      question: "Review the report.",
      sources,
      fetcher: async () => new Promise<Response>(() => {}),
    });
    void pending.finally(() => { settled = true; }).catch(() => {});

    t.mock.timers.tick(BUSINESS_AGENT_TIMEOUT_MS);
    await Promise.resolve();
    assert.equal(settled, false, "the backup deadline should remain active after the primary abort");

    t.mock.timers.tick(BUSINESS_AGENT_BACKUP_STOP_MS - BUSINESS_AGENT_TIMEOUT_MS);
    await assert.rejects(pending, (error: unknown) =>
      error instanceof BusinessAgentAIError &&
      error.kind === "timeout" &&
      error.message.includes("backup stop"),
    );
    assert.equal(settled, true);
  } finally {
    t.mock.timers.reset();
  }
});

test("long Supervisor questions are reduced to the conservative 50-token context budget", async () => {
  let calls = 0;
  let capturedContext = "";
  const result = await runSupervisorReview({
    apiKey: "test-key-not-used-on-network",
    question: "too many words ".repeat(240),
    sources,
    fetcher: async (_url, init) => {
      calls += 1;
      const body = JSON.parse(String(init?.body)) as {
        messages: Array<{ content: string }>;
      };
      capturedContext = body.messages[1]?.content ?? "";
      return response({
        signal: "uncertain",
        summary: "The short excerpt does not establish a reliable finding.",
        needsBossIntervention: false,
        recommendations: [],
        evidenceIds: [17],
      });
    },
  });
  assert.equal(calls, 1);
  assert.equal(result.supervisor.signal, "uncertain");
  assert.ok(new TextEncoder().encode(capturedContext).length <= MAX_AGENT_INPUT_TOKEN_BYTES);
});
