// A single-purpose, single-request worker. No SDK retries, redirects, tools,
// telemetry, extra URLs or inherited application credentials.
import https from "node:https";
let request;
process.once("disconnect", () => { request?.destroy(); process.exit(0); });
process.once("message", input => {
  if (!input || typeof input.key !== "string" || typeof input.model !== "string"
    || !Array.isArray(input.messages) || !Number.isInteger(input.timeoutMs)
    || input.timeoutMs <= 0 || input.timeoutMs > 7000) { process.exit(1); return; }
  const body = JSON.stringify({ model: input.model, messages: input.messages,
    max_completion_tokens: input.mode === "royal" ? 768 : 384, temperature: 0 });
  request = https.request({
    hostname: "api.superlinked.com", port: 443, path: "/v1/chat/completions", method: "POST",
    headers: { Authorization: `Bearer ${input.key}`, "Content-Type": "application/json",
      "Content-Length": Buffer.byteLength(body) },
    timeout: input.timeoutMs,
  }, response => {
    let size = 0, parts = [];
    response.on("data", chunk => {
      size += chunk.length;
      if (size > 100000) { request.destroy(); process.send?.({ error: "response_too_large" }); process.exit(1); }
      parts.push(chunk);
    });
    response.on("end", () => {
      const status = response.statusCode || 0;
      if (status !== 200) { process.send?.({ error: status === 401 || status === 403 ? "credential_rejected" : `provider_http_${status}` }); process.exit(0); }
      try {
        const data = JSON.parse(Buffer.concat(parts).toString("utf8"));
        const answer = data.choices?.[0]?.message?.content;
        if (typeof answer !== "string" || !answer.trim() || data.choices?.[0]?.finish_reason !== "stop")
          throw new Error("invalid");
        process.send?.({ answer }); process.exit(0);
      } catch { process.send?.({ error: "invalid_model_response" }); process.exit(0); }
    });
  });
  request.once("timeout", () => { request.destroy(); process.send?.({ error: "provider_timeout" }); process.exit(0); });
  request.once("error", () => { process.send?.({ error: "provider_connection_failed" }); process.exit(0); });
  request.end(body);
});
// Independent child-process deadline, even if the parent fails to cancel at 7s.
setTimeout(() => { request?.destroy(); process.exit(1); }, 10000).unref();
