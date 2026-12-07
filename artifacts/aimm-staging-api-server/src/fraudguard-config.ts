export const STAGING_FRAUDGUARD_KEYS = [
  "STAGING_FRAUDGUARD_RECEIVER_URL",
  "STAGING_FRAUDGUARD_CLIENT_KEY",
  "STAGING_FRAUDGUARD_PROFILE_HMAC_KEY",
] as const;
export const HEALTH_PATH = "/api/v2/healthz";
export const ANOMALY_PATH = "/api/v2/anomalies";
export const APPROVED_HOST = "bifrost-fraud-detection-plugin.replit.app";

// Never return the original input: it may contain credentials or a query token.
export function inspectReceiverTarget(raw?: string) {
  if (!raw?.trim()) return { baseUrl: null, issue: "Staging receiver URL is missing." };
  try {
    const value = raw.trim();
    const url = new URL(value);
    if (url.protocol !== "https:" || url.hostname !== APPROVED_HOST || url.port ||
        url.username || url.password || url.search || url.hash ||
        /[%\\]/.test(value) || /\/\.{1,2}(\/|$)/.test(value) ||
        !["", "/", ANOMALY_PATH, `${ANOMALY_PATH}/`].includes(url.pathname)) {
      return { baseUrl: null, issue: "Target rejected: use the approved production HTTPS base URL or /api/v2/anomalies, with no credentials, query or fragment." };
    }
    return { baseUrl: `https://${APPROVED_HOST}`, issue: null };
  } catch {
    return { baseUrl: null, issue: "Staging receiver URL is invalid." };
  }
}

export function localReadiness(env: Record<string, string | undefined>) {
  const target = inspectReceiverTarget(env.STAGING_FRAUDGUARD_RECEIVER_URL);
  const credentials = STAGING_FRAUDGUARD_KEYS.map(name => ({
    name, present: Boolean(env[name]?.trim()), verified: false as const,
  }));
  return {
    mode: "preparation_only" as const, initialized: false as const,
    reason: "OPERATOR_ONLY_NOT_AUTHORIZED",
    receiverBaseUrl: target.baseUrl, healthPath: HEALTH_PATH, eventPath: ANOMALY_PATH,
    credentials,
    blockedReasons: [
      ...(target.issue ? [target.issue] : []),
      ...credentials.filter(c => !c.present).map(c => `${c.name} is not configured.`),
      "Receiver reachability has not been checked.",
      "Sender-key validity, receiver version, company identity and remaining capacity are unverified.",
      "No external permission exists. Web sending is disconnected; the separate operator tool requires explicit approval.",
    ],
    canContactReceiver: false as const, canSend: false as const,
  };
}
