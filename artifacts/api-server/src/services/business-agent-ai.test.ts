import assert from "node:assert/strict";
import test from "node:test";
import {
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
  const result = await runSupervisorReview({
    apiKey: "test-key-not-used-on-network",
    question: "Summarize the reviewed reports.",
    sources,
    fetcher: async () => {
      calls += 1;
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
  const result = await runSupervisorReview({
    apiKey: "test-key-not-used-on-network",
    question: "Review the confirmed sales gap.",
    sources,
    allowBoss: async () => true,
    fetcher: async () => {
      calls += 1;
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

test("oversized input is rejected before any provider request", async () => {
  let calls = 0;
  await assert.rejects(
    runSupervisorReview({
      apiKey: "test-key-not-used-on-network",
      question: "too many words ".repeat(240),
      sources,
      fetcher: async () => {
        calls += 1;
        return response({});
      },
    }),
    BusinessAgentAIError,
  );
  assert.equal(calls, 0);
});
