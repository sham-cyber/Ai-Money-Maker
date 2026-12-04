import assert from "node:assert/strict";
import { test } from "node:test";
import { FraudGuard } from "../dist/index.js";

function response(body = { accepted: true, scored: false }, status = 202) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

test("model wrapper preserves the result and sends one outcome event", async () => {
  const requests = [];
  const scores = [];
  const client = new FraudGuard({
    receiverUrl: "https://receiver.example",
    clientKey: "test-sender-secret",
    profileHmacKey: "12345678901234567890123456789012",
    fetcher: async (url, init) => {
      const body = JSON.parse(init.body);
      requests.push({ url: String(url), init, body });
      return response({
        accepted: true,
        scored: body.event_type === "completion",
        ...(body.event_type === "completion" && {
          score: {
            schema_version: "fraudguard.score.v1",
            event_id: "receiver-event",
            risk_score: 12,
            threshold: 60,
            alert: false,
            warmup: true,
            signals: [],
            enforcement: "observe_only",
          },
        }),
      });
    },
    onScore: (score) => scores.push(score),
  });

  const expected = { choices: [{ message: { content: "private model output" } }] };
  const result = await client.modelSummary(
    {
      profileRef: client.profileRefFromId("internal-user-123"),
      provider: "openai",
      model: "gpt-4o-mini",
      getUsage: () => ({
        inputTokens: 10,
        outputTokens: 4,
        source: "provider-reported",
      }),
    },
    async () => expected,
  );
  await client.flush();

  assert.equal(result, expected);
  assert.equal(requests.length, 1);
  assert.ok(requests.every(({ url }) => url === "https://receiver.example/api/v2/events"));
  assert.ok(
    requests.every(
      ({ init }) => init.headers.Authorization === "Bearer test-sender-secret",
    ),
  );
  const [completion] = requests.map(({ body }) => body);
  assert.equal(completion.event_type, "completion");
  assert.equal(completion.token_count_source, "provider-reported");
  assert.equal(completion.input_tokens, 10);
  assert.equal(completion.output_tokens, 4);
  assert.equal(completion.status, "completed");
  for (const { body } of requests) {
    assert.equal("prompt" in body, false);
    assert.equal("response" in body, false);
    assert.equal("email" in body, false);
    assert.equal("api_key" in body, false);
  }
  assert.equal(scores.length, 1);
  assert.equal(client.getMetrics().delivered, 1);
  await client.close();
});

test("one model wrapper supports Anthropic, Gemini, and other providers", async () => {
  const events = [];
  const client = new FraudGuard({
    receiverUrl: "https://receiver.example",
    clientKey: "test-key",
    fetcher: async (_url, init) => {
      events.push(JSON.parse(init.body));
      return response();
    },
  });
  const cases = [
    {
      provider: "anthropic",
      model: "claude-3-7-sonnet",
      result: { usage: { input_tokens: 8, output_tokens: 5 } },
      getUsage: (result) => ({
        inputTokens: result.usage.input_tokens,
        outputTokens: result.usage.output_tokens,
        source: "provider-reported",
      }),
      inputTokens: 8,
      outputTokens: 5,
    },
    {
      provider: "gemini",
      model: "gemini-2.0-flash",
      result: {
        usageMetadata: { promptTokenCount: 13, candidatesTokenCount: 7 },
      },
      getUsage: (result) => ({
        inputTokens: result.usageMetadata.promptTokenCount,
        outputTokens: result.usageMetadata.candidatesTokenCount,
        source: "provider-reported",
      }),
      inputTokens: 13,
      outputTokens: 7,
    },
    {
      provider: "custom-provider",
      model: "custom-model-v1",
      result: { answer: "result" },
      inputTokens: undefined,
      outputTokens: undefined,
    },
  ];

  for (const providerCase of cases) {
    await client.modelSummary(
      {
        profileRef: "profile-opaque-6",
        provider: providerCase.provider,
        model: providerCase.model,
        getUsage: providerCase.getUsage,
      },
      async () => providerCase.result,
    );
  }
  await client.flush();

  const completions = events.filter((event) => event.event_type === "completion");
  assert.equal(completions.length, 3);
  for (const [index, providerCase] of cases.entries()) {
    assert.equal(completions[index].provider, providerCase.provider);
    assert.equal(completions[index].model, providerCase.model);
    assert.equal(completions[index].input_tokens, providerCase.inputTokens);
    assert.equal(completions[index].output_tokens, providerCase.outputTokens);
    assert.equal(
      completions[index].token_count_source,
      providerCase.inputTokens === undefined ? "unavailable" : "provider-reported",
    );
  }
  await client.close();
});

test("Tavily wrapper sends result count but not query or result content", async () => {
  const events = [];
  const client = new FraudGuard({
    receiverUrl: "https://receiver.example/api/v2/events",
    clientKey: "test-key",
    fetcher: async (_url, init) => {
      events.push(JSON.parse(init.body));
      return response();
    },
  });
  const searchResult = {
    query: "private query",
    results: [{ url: "https://private.example", content: "private source" }],
  };

  assert.equal(
    await client.tavilySearch(
      {
        profileRef: "profile-opaque-1",
        getResultCount: (result) => result.results.length,
      },
      async () => searchResult,
    ),
    searchResult,
  );
  await client.flush();

  const completion = events.find((event) => event.event_type === "completion");
  assert.equal(completion.provider, "tavily");
  assert.equal(completion.result_count, 1);
  assert.equal(completion.duration_ms >= 0, true);
  assert.equal("query" in completion, false);
  assert.equal("url" in completion, false);
  assert.equal("content" in completion, false);
  await client.close();
});

test("receiver failure never changes a successful model result", async () => {
  const errors = [];
  const deliveries = [];
  const client = new FraudGuard({
    receiverUrl: "https://receiver.example",
    clientKey: "test-key",
    fetcher: async () =>
      new Response(
        JSON.stringify({
          error: "sender key rejected",
          code: "invalid_sender",
          token: "never-store-this-token",
        }),
        {
          status: 403,
          headers: {
            "content-type": "application/json",
            "x-request-id": "req-safe-123",
          },
        },
      ),
    onDeliveryError: (code, details) => errors.push({ code, details }),
    onDeliveryResult: (result) => deliveries.push(result),
  });

  const result = await client.modelSummary(
    { profileRef: "profile-opaque-2", provider: "ollama", model: "qwen3:0.6b" },
    async () => "unchanged result",
  );
  await client.flush();

  assert.equal(result, "unchanged result");
  assert.equal(client.getMetrics().failed, 1);
  assert.deepEqual(errors, [
    { code: "http_error", details: { httpStatus: 403 } },
  ]);
  assert.equal(deliveries.length, 1);
  assert.ok(deliveries.every((entry) => entry.targetHost === "receiver.example"));
  assert.ok(deliveries.every((entry) => entry.targetPath === "/api/v2/events"));
  assert.ok(deliveries.every((entry) => entry.outcome === "failed"));
  assert.ok(deliveries.every((entry) => entry.httpStatus === 403));
  assert.ok(deliveries.every((entry) => entry.requestId === "req-safe-123"));
  assert.ok(
    deliveries.every((entry) => entry.responseSummary.includes("sender key rejected")),
  );
  assert.ok(
    deliveries.every(
      (entry) => !entry.responseSummary.includes("never-store-this-token"),
    ),
  );
  await client.close();
});

test("owner hard stop drops metadata events without changing the model result", async () => {
  let fetchCalls = 0;
  const deliveries = [];
  const client = new FraudGuard({
    receiverUrl: "https://receiver.example",
    clientKey: "test-key",
    fetcher: async () => {
      fetchCalls += 1;
      return response();
    },
    onDeliveryResult: (result) => deliveries.push(result),
  });

  const result = await client.modelSummary(
    {
      profileRef: "profile-opaque-owner-stop",
      provider: "sie-serverless",
      model: "BAAI/bge-m3",
      isDeliveryAllowed: async () => false,
    },
    async () => "unchanged SIE result",
  );
  await client.flush();

  assert.equal(result, "unchanged SIE result");
  assert.equal(fetchCalls, 0);
  assert.deepEqual(client.getMetrics(), {
    queued: 1,
    delivered: 0,
    failed: 0,
    dropped: 1,
    pending: 0,
    inFlight: 0,
  });
  assert.equal(deliveries.length, 1);
  assert.ok(deliveries.every((entry) => entry.outcome === "dropped"));
  assert.ok(deliveries.every((entry) => entry.errorCode === "owner_hard_stopped"));
  await client.close();
});

test("provider error is rethrown unchanged while one failure event is attempted", async () => {
  const originalError = Object.assign(new Error("provider unavailable"), {
    code: "UPSTREAM_DOWN",
  });
  const events = [];
  const client = new FraudGuard({
    receiverUrl: "https://receiver.example",
    clientKey: "test-key",
    fetcher: async (_url, init) => {
      events.push(JSON.parse(init.body));
      return response();
    },
  });

  await assert.rejects(
    client.modelSummary(
      { profileRef: "profile-opaque-3", provider: "openai", model: "gpt-4o" },
      async () => {
        throw originalError;
      },
    ),
    (error) => error === originalError,
  );
  await client.flush();
  assert.equal(events.length, 1);
  assert.equal(events.some((event) => event.event_type === "failure"), true);
  assert.equal(events[0].status, "failed");
  assert.equal(
    events.find((event) => event.event_type === "failure").token_count_source,
    "unavailable",
  );
  await client.close();
});

test("cancelled model calls emit one cancellation outcome", async () => {
  const cancelled = Object.assign(new Error("request aborted"), {
    name: "AbortError",
  });
  const events = [];
  const client = new FraudGuard({
    receiverUrl: "https://receiver.example",
    clientKey: "test-key",
    fetcher: async (_url, init) => {
      events.push(JSON.parse(init.body));
      return response();
    },
  });

  await assert.rejects(
    client.modelSummary(
      {
        profileRef: "profile-opaque-cancel",
        provider: "sie-serverless",
        model: "test-model",
      },
      async () => {
        throw cancelled;
      },
    ),
    (error) => error === cancelled,
  );
  await client.flush();

  assert.equal(events.length, 1);
  assert.equal(events[0].event_type, "cancellation");
  assert.equal(events[0].status, "cancelled");
  await client.close();
});

test("citation result sends only its categorical outcome", async () => {
  let sent;
  const client = new FraudGuard({
    receiverUrl: "https://receiver.example",
    clientKey: "test-key",
    fetcher: async (_url, init) => {
      sent = JSON.parse(init.body);
      return response();
    },
  });

  client.citationOutcome({
    profileRef: "profile-opaque-4",
    operation: "model_summary",
    provider: "openai",
    model: "gpt-4o-mini",
    outcome: "failed",
  });
  await client.flush();

  assert.equal(sent.event_type, "citation_guardrail");
  assert.equal(sent.status, "failed");
  assert.equal(sent.validation_outcome, "failed");
  assert.equal("citation_text" in sent, false);
  await client.close();
});

test("queue overflow is counted without changing host results", async () => {
  const client = new FraudGuard({
    receiverUrl: "https://receiver.example",
    clientKey: "test-key",
    maxPending: 2,
    maxConcurrent: 1,
    fetcher: async () => response(),
  });
  const results = await Promise.all(
    Array.from({ length: 12 }, (_, index) =>
      client.modelSummary(
        {
          profileRef: "profile-opaque-5",
          provider: "ollama",
          model: "qwen3:0.6b",
        },
        async () => `result-${index}`,
      ),
    ),
  );
  await client.flush();

  assert.deepEqual(results, Array.from({ length: 12 }, (_, index) => `result-${index}`));
  assert.equal(client.getMetrics().dropped > 0, true);
  assert.equal(client.getMetrics().pending, 0);
  assert.equal(client.getMetrics().inFlight, 0);
  await client.close();
});

test("profile references are stable HMACs and never reveal the source ID", () => {
  const client = new FraudGuard({
    receiverUrl: "https://receiver.example",
    clientKey: "test-key",
    profileHmacKey: "12345678901234567890123456789012",
  });
  const profileRef = client.profileRefFromId("person@example.test");

  assert.match(profileRef, /^[a-f0-9]{64}$/);
  assert.equal(profileRef, client.profileRefFromId("person@example.test"));
  assert.equal(profileRef.includes("person"), false);
});

test("a durable send gate can block telemetry without changing the host result", async () => {
  const errors = [];
  const requests = [];
  const expected = { result: "host response remains unchanged" };
  const client = new FraudGuard({
    receiverUrl: "https://receiver.example",
    clientKey: "test-key",
    beforeSend: async () => ({ allowed: false, reason: "daily_limit" }),
    fetcher: async (_url, init) => {
      requests.push(init);
      return response();
    },
    onDeliveryError: (code) => errors.push(code),
  });

  const result = await client.modelSummary(
    {
      profileRef: "profile-opaque",
      provider: "test-provider",
      model: "test-model",
    },
    async () => expected,
  );
  await client.flush();

  assert.equal(result, expected);
  assert.equal(requests.length, 0);
  assert.equal(client.getMetrics().dropped, 1);
  assert.deepEqual(errors, ["rate_limited"]);
  await client.close();
});

test("a send-gate failure drops telemetry instead of failing the host call", async () => {
  const errors = [];
  const client = new FraudGuard({
    receiverUrl: "https://receiver.example",
    clientKey: "test-key",
    beforeSend: async () => {
      throw new Error("database unavailable");
    },
    onDeliveryError: (code) => errors.push(code),
  });

  const expected = { result: "host response remains unchanged" };
  const result = await client.modelSummary(
    {
      profileRef: "profile-opaque",
      provider: "test-provider",
      model: "test-model",
    },
    async () => expected,
  );
  await client.flush();

  assert.equal(result, expected);
  assert.equal(client.getMetrics().dropped, 1);
  assert.deepEqual(errors, ["delivery_gate_error"]);
  await client.close();
});
