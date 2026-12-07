// A single-purpose, single-request worker. No SDK retries, redirects, tools,
// telemetry, extra URLs or inherited application credentials.
import https from "node:https";
let request;
const number = value => {
  if (value === undefined || value === null || value === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
};
const deliver = data => process.send?.(data, () => process.exit(0));
process.once("disconnect", () => { request?.destroy(); process.exit(0); });
process.once("message", input => {
  if (!input || typeof input.key !== "string" || typeof input.model !== "string"
    || !Array.isArray(input.messages) || !Number.isInteger(input.timeoutMs)
    || input.timeoutMs <= 0 || input.timeoutMs > 7000) { process.exit(1); return; }
  const body = JSON.stringify({ model: input.model, messages: input.messages,
    max_completion_tokens: input.mode === "royal" ? 768 : 384, temperature: 0, stream: false });
  const networkStarted = performance.now();
  request = https.request({
    hostname: "api.superlinked.com", port: 443, path: "/v1/chat/completions", method: "POST",
    headers: { Authorization: `Bearer ${input.key}`, Accept: "application/json", "Content-Type": "application/json",
      "Content-Length": Buffer.byteLength(body) },
    timeout: input.timeoutMs,
  }, response => {
    const responseHeadersMs = Math.round(performance.now() - networkStarted);
    if (input.captureTiming === true)
      process.send?.({ phase: "response_headers", httpStatus: response.statusCode || null, responseHeadersMs });
    let size = 0, parts = [];
    response.on("data", chunk => {
      size += chunk.length;
      if (size > 100000) { request.destroy(); process.send?.({ error: "response_too_large" }); process.exit(1); }
      parts.push(chunk);
    });
    response.on("end", () => {
      const status = response.statusCode || 0;
      const id = response.headers["x-request-id"];
      const metadata = { httpStatus: status,
        responseHeadersMs, responseBodyMs: Math.round(performance.now() - networkStarted),
        requestId: typeof id === "string" && /^[a-zA-Z0-9_.:-]{1,160}$/.test(id) ? id : null,
        inputTokens: number(response.headers["x-sie-units-input-tokens"]),
        outputTokens: number(response.headers["x-sie-units-output-tokens"]),
        creditsCharged: number(response.headers["x-sie-credits-debited-decimal"] ?? response.headers["x-sie-credits-debited"]),
      };
      if (status !== 200) {
        let code = null;
        try {
          const value = JSON.parse(Buffer.concat(parts).toString("utf8")).error?.code;
          if (typeof value === "string" && /^[a-zA-Z0-9_.:-]{1,100}$/.test(value)) code = value;
        } catch { /* Raw errors, headers, prompts and credentials are never emitted. */ }
        deliver({ ...metadata, errorCode: code, error: status === 401 || status === 403 ? "credential_rejected" : `provider_http_${status}` }); return;
      }
      try {
        const data = JSON.parse(Buffer.concat(parts).toString("utf8"));
        metadata.inputTokens = number(data.usage?.prompt_tokens) ?? metadata.inputTokens;
        metadata.outputTokens = number(data.usage?.completion_tokens) ?? metadata.outputTokens;
        metadata.creditsCharged = number(data.usage?.credits_charged_decimal ?? data.usage?.credits_charged) ?? metadata.creditsCharged;
        const answer = data.choices?.[0]?.message?.content;
        if (typeof answer !== "string" || !answer.trim() || data.choices?.[0]?.finish_reason !== "stop")
          throw new Error("invalid");
        deliver({ answer, ...metadata });
      } catch { deliver({ error: "invalid_model_response", ...metadata }); }
    });
  });
  request.once("timeout", () => { request.destroy(); process.send?.({ error: "provider_timeout" }); process.exit(0); });
  request.once("error", () => { process.send?.({ error: "provider_connection_failed" }); process.exit(0); });
  request.end(body);
});
// Independent child-process deadline, even if the parent fails to cancel at 7s.
setTimeout(() => { request?.destroy(); process.exit(1); }, 10000).unref();
