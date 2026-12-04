# FraudGuard Node.js / TypeScript SDK

## Ai Money Maker inference service

Ai Money Maker's inference service is **Superlinked SIE**. Its actual model names and workflow call sites are documented in [SIE_MODELS.md](../../SIE_MODELS.md). The generic provider examples below are SDK examples, not additional models used by Ai Money Maker, and do not prove live SIE execution.

This server-side SDK primarily wraps existing LLM calls—OpenAI, Anthropic,
Gemini, Ollama, and compatible providers—and sends metadata-only events to
FraudGuard's v2 receiver. An optional Tavily search hook is also available. The
SDK does not proxy AI traffic, inspect prompts, or change provider results.
Delivery is asynchronous, bounded, observe-only, and fail-open.

## Install from a checkout

Until this package is published, install it from a local checkout or copy this
directory into the sender project:

```sh
# From the workspace root:
pnpm --filter @workspace/fraudguard-sdk run build

# The API server uses this local workspace package:
pnpm --filter @workspace/api-server add @workspace/fraudguard-sdk@workspace:*
```

Requires Node.js 20 or later.

## Configure server-side secrets

Set these in the sender app's server-side secret manager:

```text
FRAUDGUARD_ENABLED=true
FRAUDGUARD_RECEIVER_URL=https://your-fraudguard-host
FRAUDGUARD_CLIENT_KEY=<sender key issued by FraudGuard>
FRAUDGUARD_PROFILE_HMAC_KEY=<at least 32 random bytes>
```

The host app must check its explicit master switch, owner consent/stop state,
and complete configuration **before importing or constructing this SDK**. If
any gate is off, call the provider directly without wrapping it; do not create
an event, queue entry, sender-limit check, or HTTP request. A configured sender
key is not proof that the receiver accepts it; this package does not validate a
key without making a request.

Never put these values in browser/mobile code, source control, event bodies, or
logs. OpenAI, Anthropic, Gemini, Ollama, and other provider credentials remain
in the sender app and are never sent to FraudGuard.

## Wrap a model call

```ts
import OpenAI from "openai";
import { FraudGuard } from "@workspace/fraudguard-sdk";

const openai = new OpenAI(); // reads OPENAI_API_KEY from this server's Secrets
const fraudGuard = new FraudGuard({
  receiverUrl: process.env.FRAUDGUARD_RECEIVER_URL!,
  clientKey: process.env.FRAUDGUARD_CLIENT_KEY!,
  profileHmacKey: process.env.FRAUDGUARD_PROFILE_HMAC_KEY!,
  onScore: ({ score }) => {
    if (score?.alert) {
      // Forward a safe alert to your app's existing monitoring/UI.
    }
  },
  onDeliveryError: (code) => {
    // Increment a metric; do not log credentials or raw requests.
  },
});

const profileRef = fraudGuard.profileRefFromId(internalUserId);
const completion = await fraudGuard.modelSummary(
  {
    profileRef,
    provider: "openai",
    model: "gpt-4o-mini",
    getUsage: (result) => {
      const usage = (result as OpenAI.Chat.Completions.ChatCompletion).usage;
      return usage
        ? {
            inputTokens: usage.prompt_tokens,
            outputTokens: usage.completion_tokens,
            source: "provider-reported",
          }
        : undefined;
    },
  },
  () =>
    openai.chat.completions.create({
      model: "gpt-4o-mini",
      messages: [{ role: "user", content: "Your existing prompt stays here." }],
    }),
);
```

Keep the existing AI call inside the wrapper. The SDK returns the exact result
or rethrows the exact provider error; the FraudGuard request runs separately in
the background. If delivery fails or the queue is full, the sender's response
is not delayed or changed. Check `fraudGuard.getMetrics()` for queued, delivered,
failed, and dropped event counts. Call `await fraudGuard.close()` during graceful
server shutdown to drain already-queued events.

## Provider token mappings

The SDK is provider-neutral: the app keeps using its existing client and passes
a small usage mapper. No OpenAI, Anthropic, Gemini, or Ollama SDK is required by
FraudGuard's package.

```ts
// Anthropic response
getUsage: (result) => {
  const usage = (result as { usage?: { input_tokens: number; output_tokens: number } }).usage;
  return usage && {
    inputTokens: usage.input_tokens,
    outputTokens: usage.output_tokens,
    source: "provider-reported",
  };
}

// Gemini response
getUsage: (result) => {
  const usage = (result as {
    usageMetadata?: { promptTokenCount: number; candidatesTokenCount: number };
  }).usageMetadata;
  return usage && {
    inputTokens: usage.promptTokenCount,
    outputTokens: usage.candidatesTokenCount,
    source: "provider-reported",
  };
}
```

For OpenAI, map `usage.prompt_tokens` and `usage.completion_tokens` as in the
full example above. For Ollama or another provider, map its usage fields when
available; otherwise return `undefined` and the SDK marks token counts as
unavailable. Set `source: "estimated"` only when the sender actually estimates
the counts. Provider and model labels are supplied by the sender; the receiver
does not need to know which client library was used.

## Optional: wrap a Tavily search call

```ts
const search = await fraudGuard.tavilySearch(
  {
    profileRef,
    getResultCount: (result) => result.results.length,
  },
  () => tavily.search({ query: searchQuery }), // query remains in the sender app
);
```

This secondary hook sends only the provider, elapsed time, and result count.
Queries, URLs, and source text are not included. The receiver currently
validates Tavily duration and result count but does not use them as scoring
signals.

## Guardrail result

If the sender performs a citation/guardrail check, report only its outcome:

```ts
fraudGuard.citationOutcome({
  profileRef,
  operation: "model_summary",
  provider: "openai",
  model: "gpt-4o-mini",
  outcome: "passed", // "failed" or "not_run" are also supported
});
```

The current receiver acknowledges this event without scoring or retaining it as
event history. It must not be presented as a scored alert.

## Operational limits

- The configured URL may be the receiver origin or the full
  `/api/v2/events` URL. HTTPS is required except for localhost development.
- The sender key is sent only as `Authorization: Bearer ...`.
- Profile references are HMAC-SHA256 values when derived with
  `profileRefFromId`; use the same secret consistently for the same sender.
- Each model attempt emits one terminal outcome event after the provider call
  completes or fails: completion, failure, or cancellation. No in-progress start
  event is sent, so one pacing slot represents the operation's result. The
  receiver currently scores terminal events; it does not persist citation events.
- The bounded queue defaults to 256 waiting events and 4 concurrent requests.
  Queue overflow is counted as dropped. Delivery is best-effort with no retries.
- The SDK is an explicit hook: adding secrets alone does not instrument an app.
  Wrap the app's existing server-side provider call once. Do not use this SDK in
  a browser or expose its secrets to clients.
- This package is local source and is not published to npm or connected to a
  live FraudGuard service by this change.

## Receiver contract assumptions

The SDK posts to `POST /api/v2/events` with a bearer sender key. Model events
use `operation: "model_summary"` and require `event_id`, `attempt_id`,
`profile_ref`, `event_type`, `timestamp`, `status`, `provider`, and `model`.
Terminal events also include `duration_ms` and token counts labeled
`provider-reported`, `estimated`, or `unavailable`. Events may be `start`,
`completion`, `failure`, `cancellation`, or `citation_guardrail`.

The optional Tavily hook uses `operation: "tavily_search"` and sends only event
metadata, duration, and result count. The receiver rejects unknown fields and
never accepts prompts, model responses, search queries, URLs, source text, or
provider credentials. Terminal events can return an observe-only score;
start and citation/guardrail events are acknowledged without a score.
