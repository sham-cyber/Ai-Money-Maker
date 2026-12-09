import assert from "node:assert/strict";
import test from "node:test";
import {
  buildInvoiceWhatsAppMarketingConsent,
  INVOICE_WHATSAPP_MARKETING_CONSENT_SOURCE,
  INVOICE_WHATSAPP_MARKETING_CONSENT_TEXT,
  isWhatsAppMarketingStopMessage,
} from "./invoice-whatsapp-marketing-consent";

test("unchecked marketing consent stores no consent evidence", () => {
  const result = buildInvoiceWhatsAppMarketingConsent({
    optedIn: false,
    customerPhone: "9876543210",
    requestIp: "192.0.2.10",
    now: new Date("2026-12-09T10:00:00.000Z"),
  });

  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(result.fields.whatsappMarketingOptIn, false);
  assert.equal(result.fields.whatsappMarketingOptInAt, null);
  assert.equal(result.fields.whatsappMarketingConsentPhone, null);
  assert.equal(result.fields.whatsappMarketingConsentText, null);
  assert.equal(result.fields.whatsappMarketingConsentSource, null);
  assert.equal(result.fields.whatsappMarketingConsentIp, null);
});

test("checked consent snapshots the phone, copy, source, time, and request IP", () => {
  const now = new Date("2026-12-09T10:00:00.000Z");
  const result = buildInvoiceWhatsAppMarketingConsent({
    optedIn: true,
    customerPhone: "+91 98765 43210",
    requestIp: "192.0.2.10",
    now,
  });

  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(result.fields.whatsappMarketingOptIn, true);
  assert.equal(result.fields.whatsappMarketingOptInAt, now);
  assert.equal(result.fields.whatsappMarketingConsentPhone, "919876543210");
  assert.equal(
    result.fields.whatsappMarketingConsentText,
    INVOICE_WHATSAPP_MARKETING_CONSENT_TEXT,
  );
  assert.equal(
    result.fields.whatsappMarketingConsentSource,
    INVOICE_WHATSAPP_MARKETING_CONSENT_SOURCE,
  );
  assert.equal(result.fields.whatsappMarketingConsentIp, "192.0.2.10");
});

test("checked consent rejects a missing or invalid customer phone", () => {
  for (const customerPhone of [undefined, "not a phone"]) {
    const result = buildInvoiceWhatsAppMarketingConsent({
      optedIn: true,
      customerPhone,
      now: new Date("2026-12-09T10:00:00.000Z"),
    });

    assert.equal(result.ok, false);
    if (result.ok) continue;
    assert.match(result.error, /valid customer phone number/i);
  }
});

test("STOP keyword matching ignores case and surrounding spaces only", () => {
  assert.equal(isWhatsAppMarketingStopMessage("STOP"), true);
  assert.equal(isWhatsAppMarketingStopMessage(" stop "), true);
  assert.equal(isWhatsAppMarketingStopMessage("Please STOP"), false);
  assert.equal(isWhatsAppMarketingStopMessage("STOP!"), false);
});
