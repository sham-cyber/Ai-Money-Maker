// Fail closed: only explicitly enumerated manual writes can reach copied routes.
// No general-purpose proxy, credential submission, extraction, sending or imports.
const manualWrites = [
  /^POST \/invoice-followup\/invoices$/,
  /^PATCH \/invoice-followup\/invoices\/\d+$/,
  /^POST \/invoice-followup\/invoices\/\d+\/(approve|cancel|mark-paid|schedule-reminder|cancel-reminder|simulate-whatsapp-status)$/,
  /^POST \/invoice-followup\/calls$/,
  /^POST \/invoice-followup\/calls\/\d+\/(approve|cancel|complete)$/,
  /^POST \/invoice-followup\/welcome-messages$/,
  /^POST \/invoice-followup\/welcome-messages\/\d+\/cancel$/,
  /^POST \/invoice-followup\/social-inquiries$/,
  /^PATCH \/invoice-followup\/social-inquiries\/\d+\/review$/,
  /^POST \/business\/managers$/,
  /^(PATCH|DELETE) \/business\/managers\/\d+$/,
  /^POST \/business\/reports\/\d+\/call-outcome$/,
  /^PATCH \/ai-companion\/settings$/,
  /^POST \/ai-companion\/health-entries$/,
  /^(PATCH|DELETE) \/ai-companion\/health-entries\/\d+$/,
  /^DELETE \/ai-companion\/(suggestions|bank-messages|call-reviews)\/\d+$/,
];
export function isManualRequest(method: string, pathname: string, body?: unknown) {
  // Signing out confirms AI is off. Turning it ON is never permitted.
  if (method === "PATCH" && pathname === "/invoice-followup/sie-setting") {
    return typeof body === "object" && body !== null &&
      (body as { enabled?: unknown }).enabled === false;
  }
  if (method === "GET") {
    return /^\/(invoice-followup|business|ai-companion)(\/|$)/.test(pathname);
  }
  return manualWrites.some(rule => rule.test(`${method} ${pathname}`));
}
