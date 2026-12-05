Workflow: Index saved company evidence, inject the task prompt, request one brief and stop.
Input: Three public-source chunks; model requested Qwen/Qwen3-4B-Instruct-2507; no new website search.
Output: No validated SIE answer. GSTIN and financial condition remain unknown.
Proof: HTTP 404; outcome provider_http_404; one attempt, zero retries; stopped true.

# Step 2 — GST and company situation

**Provider error code: `model_not_found`.** The server did not recognize the
requested model. This is not a GST-not-found result or a financial conclusion.
No retry, model substitution or second request was made.

Date: 2026-12-05T17:53:41.070Z

SIE did not return a usable company brief. No model answer has been fabricated.

GSTIN: Unknown / not established.

Cost: unknown provider-reported credits; USD unknown, not verified zero.

Limits: 7-second parent cancellation, independent 10-second worker stop, no retry/search/fallback. See result.json for sanitized evidence.
