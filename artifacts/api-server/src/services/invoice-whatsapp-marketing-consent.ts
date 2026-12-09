import { normalizeWhatsAppPhoneNumber } from "./invoice-followup-reminders";

export const INVOICE_WHATSAPP_MARKETING_CONSENT_TEXT =
  "I confirm the customer explicitly agreed to receive WhatsApp updates and offers at this phone number, separately from invoice reminders.";

export const INVOICE_WHATSAPP_MARKETING_CONSENT_SOURCE =
  "owner_invoice_form";

export function isWhatsAppMarketingStopMessage(text: string): boolean {
  return text.trim().toUpperCase() === "STOP";
}

export type InvoiceWhatsAppMarketingConsentFields = {
  whatsappMarketingOptIn: boolean;
  whatsappMarketingOptInAt: Date | null;
  whatsappMarketingConsentPhone: string | null;
  whatsappMarketingConsentText: string | null;
  whatsappMarketingConsentSource: string | null;
  whatsappMarketingConsentIp: string | null;
};

type ConsentInput = {
  optedIn: boolean;
  customerPhone?: string;
  requestIp?: string | null;
  now: Date;
};

type ConsentResult =
  | { ok: true; fields: InvoiceWhatsAppMarketingConsentFields }
  | { ok: false; error: string };

export function buildInvoiceWhatsAppMarketingConsent(
  input: ConsentInput,
): ConsentResult {
  if (!input.optedIn) {
    return {
      ok: true,
      fields: {
        whatsappMarketingOptIn: false,
        whatsappMarketingOptInAt: null,
        whatsappMarketingConsentPhone: null,
        whatsappMarketingConsentText: null,
        whatsappMarketingConsentSource: null,
        whatsappMarketingConsentIp: null,
      },
    };
  }

  const phone = input.customerPhone
    ? normalizeWhatsAppPhoneNumber(input.customerPhone)
    : null;
  if (!phone) {
    return {
      ok: false,
      error:
        "A valid customer phone number is required to record WhatsApp updates and offers consent.",
    };
  }

  return {
    ok: true,
    fields: {
      whatsappMarketingOptIn: true,
      whatsappMarketingOptInAt: input.now,
      whatsappMarketingConsentPhone: phone,
      whatsappMarketingConsentText: INVOICE_WHATSAPP_MARKETING_CONSENT_TEXT,
      whatsappMarketingConsentSource:
        INVOICE_WHATSAPP_MARKETING_CONSENT_SOURCE,
      whatsappMarketingConsentIp: input.requestIp || null,
    },
  };
}
