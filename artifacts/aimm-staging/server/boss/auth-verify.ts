import { verifyJwt } from "@clerk/backend/jwt";

export type PublicAuth = { issuer: string; keys: { kid: string; pem: string }[]; refreshedAt: number };
export async function verifyOfflineBossToken(token: string, origin: string, doc: PublicAuth) {
  if (!token || token.length > 16000 || !doc.issuer || !Array.isArray(doc.keys)
    || !Number.isFinite(doc.refreshedAt) || Date.now() - doc.refreshedAt >= 86400000) return null;
  try {
    const header = JSON.parse(Buffer.from(token.split(".")[0] || "", "base64url").toString("utf8"));
    if (header.alg !== "RS256" || (header.cat !== undefined && header.cat !== "cl_B7d4PD111AAA")) return null;
    const key = doc.keys.find(k => k.kid === header.kid);
    if (!key) return null;
    // Public-key-only verification also accepts existing legacy session headers;
    // newer non-session categories are explicitly excluded above.
    const payload = await verifyJwt(token, { key: key.pem, authorizedParties: [origin], issuer: doc.issuer });
    if (payload.iss !== doc.issuer || !payload.sub || typeof payload.sub !== "string"
      || payload.azp !== origin || !payload.sid) return null;
    return payload.sub;
  } catch { return null; }
}
