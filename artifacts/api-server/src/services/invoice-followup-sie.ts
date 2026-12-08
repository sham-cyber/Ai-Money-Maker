import { SIEClient } from "@superlinked/sie-sdk";
import type {
  InvoiceExtractedFields,
  InvoiceLanguageCode,
} from "@workspace/api-zod";
import { withFraudGuardModelCall } from "./fraudguard-telemetry";
import { invoiceLanguageName } from "./invoice-followup-language";

const IMAGE_OCR_MODEL = "zai-org/GLM-OCR";
const PDF_OCR_MODEL = "docling";
const FIELD_EXTRACTION_MODEL = "urchade/gliner_multi-v2.1";
const AUDIO_TRANSCRIPTION_MODEL =
  process.env.SIE_AUDIO_TRANSCRIPTION_MODEL ?? "nvidia/parakeet-tdt-0.6b-v3";
export const INVOICE_OCR_TIMEOUT_MS = 30_000;
export const INVOICE_OCR_BACKUP_STOP_MS = 40_000;
export const INVOICE_VOICE_TIMEOUT_MS = 20_000;
export const INVOICE_VOICE_BACKUP_STOP_MS = 35_000;
const MAX_SOURCE_TEXT_LENGTH = 12_000;

const FIELD_LABELS = [
  "customer name",
  "buyer name",
  "customer phone number",
  "invoice number",
  "supplier GSTIN",
  "invoice date",
  "due date",
  "taxable amount",
  "GST amount",
  "total amount",
];

export class InvoiceDocumentSIEError extends Error {
  constructor(
    readonly kind: "not_configured" | "invalid_key" | "processing_failed",
  ) {
    super(kind);
    this.name = "InvoiceDocumentSIEError";
  }
}

export type InvoiceSIEClient = Pick<SIEClient, "extract" | "close">;
export type InvoiceSIEClientFactory = (timeoutMs: number) => InvoiceSIEClient;

function createSIEClient(
  apiKey: string | undefined,
  timeoutMs: number,
): InvoiceSIEClient {
  if (!apiKey) {
    throw new InvoiceDocumentSIEError("not_configured");
  }
  return new SIEClient(undefined, {
    apiKey,
    timeoutMs,
  });
}

async function withBackupStop<T>(
  operation: Promise<T>,
  backupStopMs: number,
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const hardStop = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () => reject(new InvoiceDocumentSIEError("processing_failed")),
      backupStopMs,
    );
    timer.unref?.();
  });
  try {
    return await Promise.race([operation, hardStop]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function withSIEClient<T>(
  operation: (client: InvoiceSIEClient) => Promise<T>,
  clientFactory?: InvoiceSIEClientFactory,
  apiKey?: string,
  timeoutMs = INVOICE_OCR_TIMEOUT_MS,
  backupStopMs = INVOICE_OCR_BACKUP_STOP_MS,
): Promise<T> {
  const client = clientFactory
    ? clientFactory(timeoutMs)
    : createSIEClient(apiKey, timeoutMs);
  try {
    return await withBackupStop(operation(client), backupStopMs);
  } catch (error) {
    if (error instanceof InvoiceDocumentSIEError) {
      throw error;
    }
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === "UNAUTHORIZED"
    ) {
      throw new InvoiceDocumentSIEError("invalid_key");
    }
    throw new InvoiceDocumentSIEError("processing_failed");
  } finally {
    await client.close();
  }
}

function cleanText(value: string | undefined, maxLength = 200): string | null {
  const cleaned = value?.replace(/\s+/g, " ").trim().replace(/^[:#\s]+|[,;.\s]+$/g, "");
  return cleaned ? cleaned.slice(0, maxLength) : null;
}

function getEntityText(
  entities: Array<{ label: string; text: string; score: number }>,
  label: string,
): string | undefined {
  const expected = label.toLocaleLowerCase();
  return entities
    .filter(
      (entity) =>
        entity.label.toLocaleLowerCase() === expected &&
        entity.score >= 0.25 &&
        entity.text.trim(),
    )
    .sort((left, right) => right.score - left.score)[0]?.text;
}

function getFirstEntityText(
  entities: Array<{ label: string; text: string; score: number }>,
  labels: string[],
): string | undefined {
  for (const label of labels) {
    const text = getEntityText(entities, label);
    if (text) {
      return text;
    }
  }
  return undefined;
}

function isValidGstin(value: string | null | undefined): value is string {
  if (!value || !/^\d{2}[A-Z]{5}\d{4}[A-Z][A-Z0-9]Z[A-Z0-9]$/.test(value)) {
    return false;
  }
  const alphabet = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";
  let sum = 0;
  let factor = 2;
  for (let index = value.length - 2; index >= 0; index -= 1) {
    const product = alphabet.indexOf(value[index]!) * factor;
    sum += Math.floor(product / 36) + (product % 36);
    factor = factor === 2 ? 1 : 2;
  }
  return value[14] === alphabet[(36 - (sum % 36)) % 36];
}

function extractLabeledValue(
  sourceText: string,
  labels: string,
  valuePattern: string,
): string | undefined {
  return new RegExp(
    `\\b(?:${labels})\\b\\s*(?:number|no\\.?|date|amount|value)?\\s*[:#-]?\\s*(${valuePattern})`,
    "i",
  ).exec(sourceText)?.[1];
}

function parseAmount(value: string | undefined): number | null {
  const match = value?.replaceAll(",", "").match(/(?:₹|INR\s*)?(\d+(?:\.\d{1,2})?)/i);
  if (!match?.[1]) {
    return null;
  }
  const amount = Number(match[1]);
  return Number.isFinite(amount) && amount >= 0 ? amount : null;
}

function parseDate(value: string | undefined): Date | null {
  if (!value) {
    return null;
  }
  const dateText = value.match(
    /\b(?:\d{4}-\d{1,2}-\d{1,2}|\d{1,2}[/-]\d{1,2}[/-]\d{4}|\d{1,2}\s+[A-Za-z]{3,9}\s+\d{4}|[A-Za-z]{3,9}\s+\d{1,2},?\s+\d{4})\b/,
  )?.[0];
  if (!dateText) {
    return null;
  }

  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(dateText);
  let year: number;
  let month: number;
  let day: number;
  if (iso) {
    year = Number(iso[1]);
    month = Number(iso[2]);
    day = Number(iso[3]);
  } else {
    const numeric = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(dateText);
    if (numeric) {
      day = Number(numeric[1]);
      month = Number(numeric[2]);
      year = Number(numeric[3]);
    } else {
      const parsed = new Date(dateText);
      if (Number.isNaN(parsed.getTime())) {
        return null;
      }
      year = parsed.getUTCFullYear();
      month = parsed.getUTCMonth() + 1;
      day = parsed.getUTCDate();
    }
  }

  const candidate = new Date(Date.UTC(year, month - 1, day));
  if (
    candidate.getUTCFullYear() !== year ||
    candidate.getUTCMonth() + 1 !== month ||
    candidate.getUTCDate() !== day
  ) {
    return null;
  }
  return new Date(Date.UTC(year, month - 1, day));
}

function readOcrText(
  model: string,
  result: {
    entities: Array<{ text: string }>;
    data?: Record<string, unknown>;
    error?: { message: string };
  },
): string {
  if (result.error) {
    throw new InvoiceDocumentSIEError("processing_failed");
  }
  const markdown =
    model === PDF_OCR_MODEL
      ? result.data?.markdown ?? result.data?.text
      : result.entities[0]?.text;
  if (typeof markdown !== "string") {
    return "";
  }
  return markdown
    .replace(/^```(?:markdown)?\s*/i, "")
    .replace(/\s*```$/, "")
    .trim()
    .slice(0, MAX_SOURCE_TEXT_LENGTH);
}

async function extractFieldsWithClient(
  client: InvoiceSIEClient,
  sourceText: string,
  languageHint?: InvoiceLanguageCode,
  ownerId?: string,
): Promise<InvoiceExtractedFields> {
  const extractionText = languageHint
    ? `${sourceText}\n\n[Owner-selected language hint: ${invoiceLanguageName(languageHint)}. Preserve the source wording and script. Extract only values present in the source; do not translate or invent missing values.]`
    : sourceText;
  const fieldResult = await withFraudGuardModelCall(
    ownerId,
    FIELD_EXTRACTION_MODEL,
    () =>
      client.extract(
        FIELD_EXTRACTION_MODEL,
        { text: extractionText },
        { labels: FIELD_LABELS, threshold: 0.25 },
      ),
  );
  if (fieldResult.error) {
    throw new InvoiceDocumentSIEError("processing_failed");
  }

  const entities = fieldResult.entities;
  const entityGstin = cleanText(getEntityText(entities, "supplier GSTIN"), 15)?.toUpperCase();
  const gstinCandidates = [
    entityGstin,
    ...Array.from(
      sourceText.matchAll(/\b\d{2}[A-Z]{5}\d{4}[A-Z][A-Z0-9]Z[A-Z0-9]\b/gi),
      (match) => match[0].toUpperCase(),
    ),
  ];
  const supplierGstin = gstinCandidates.find(isValidGstin) ?? null;
  const amountPattern = "(?:₹|INR\\s*)?[0-9][0-9,]*(?:\\.[0-9]{1,2})?";
  const datePattern =
    "\\d{4}-\\d{1,2}-\\d{1,2}|\\d{1,2}[/-]\\d{1,2}[/-]\\d{4}|\\d{1,2}\\s+[A-Za-z]{3,9}\\s+\\d{4}|[A-Za-z]{3,9}\\s+\\d{1,2},?\\s+\\d{4}";
  const customerNameFromText = extractLabeledValue(
    sourceText,
    "bill\\s*to|buyer(?:\\s*name)?|customer(?:\\s*name)?",
    "([^\\r\\n]{2,120})",
  );
  const customerNameEntity = cleanText(
    getFirstEntityText(entities, ["customer name", "buyer name"]),
  );
  const customerNameFromTextCleaned = cleanText(
    customerNameFromText?.split(
      /\b(?:invoice\s*(?:date|no\.?|number)|due\s*date|GSTIN|phone|mobile|taxable\s*(?:amount|value)|GST\s*amount|total\s*(?:amount|payable))\b/i,
    )[0],
  );
  const customerName = customerNameFromTextCleaned ??
    (customerNameEntity && !/^(customer|buyer|client|name)$/i.test(customerNameEntity)
      ? customerNameEntity
      : null);
  const customerPhoneFromText = extractLabeledValue(
    sourceText,
    "phone|mobile|contact",
    "(\\+?[0-9][0-9 ()-]{8,18}[0-9])",
  );
  const invoiceNumberFromText =
    /\b(?:invoice|inv|bill)[ \t]*(?:number|no\.?|#)[ \t]*[:#-]?[ \t]*([A-Z0-9][A-Z0-9/-]{1,39})/i.exec(
      sourceText,
    )?.[1] ??
    /\b(?:invoice|inv)[ \t]*[:#-][ \t]*([A-Z0-9][A-Z0-9/-]{1,39})/i.exec(
      sourceText,
    )?.[1] ??
    /\b(?:invoice|inv)[ \t]+([A-Z0-9][A-Z0-9/-]{1,39})/i.exec(sourceText)?.[1];
  const invoiceDateFromText = extractLabeledValue(
    sourceText,
    "invoice\\s*date|date\\s*of\\s*invoice",
    `(${datePattern})`,
  );
  const dueDateFromText = extractLabeledValue(
    sourceText,
    "due\\s*date|payment\\s*due|pay\\s*by",
    `(${datePattern})`,
  );
  const taxableAmountFromText = extractLabeledValue(
    sourceText,
    "taxable\\s*(?:amount|value)?|subtotal",
    `(${amountPattern})`,
  );
  const gstAmountFromText = extractLabeledValue(
    sourceText,
    "GST(?:\\s*amount)?|CGST|SGST|IGST|tax\\s*amount",
    `(${amountPattern})`,
  );
  const totalAmountFromText = extractLabeledValue(
    sourceText,
    "grand\\s*total|total\\s*(?:amount|payable)?|amount\\s*due|invoice\\s*total",
    `(${amountPattern})`,
  );

  const fields: InvoiceExtractedFields = {
    customerName,
    customerPhone:
      cleanText(customerPhoneFromText, 40) ??
      cleanText(getEntityText(entities, "customer phone number"), 40),
    invoiceNumber:
      cleanText(invoiceNumberFromText, 80) ??
      cleanText(getEntityText(entities, "invoice number"), 80),
    supplierGstin,
    invoiceDate: parseDate(invoiceDateFromText) ?? parseDate(getEntityText(entities, "invoice date")),
    dueDate: parseDate(dueDateFromText) ?? parseDate(getEntityText(entities, "due date")),
    taxableAmount:
      parseAmount(taxableAmountFromText) ?? parseAmount(getEntityText(entities, "taxable amount")),
    gstAmount:
      parseAmount(gstAmountFromText) ?? parseAmount(getEntityText(entities, "GST amount")),
    totalAmount:
      parseAmount(totalAmountFromText) ?? parseAmount(getEntityText(entities, "total amount")),
    sourceText,
  };
  const hasInvoiceSignal = Object.entries(fields).some(
    ([key, value]) => key !== "sourceText" && value !== null,
  );
  if (!hasInvoiceSignal) {
    throw new InvoiceDocumentSIEError("processing_failed");
  }
  return fields;
}

export async function extractInvoiceTextWithSIE(
  text: string,
  clientFactory?: InvoiceSIEClientFactory,
  apiKey?: string,
  languageHint?: InvoiceLanguageCode,
  ownerId?: string,
): Promise<InvoiceExtractedFields> {
  const sourceText = text.trim().slice(0, MAX_SOURCE_TEXT_LENGTH);
  if (!sourceText) {
    throw new InvoiceDocumentSIEError("processing_failed");
  }
  return withSIEClient(
    (client) => extractFieldsWithClient(client, sourceText, languageHint, ownerId),
    clientFactory,
    apiKey,
  );
}

export async function transcribeInvoiceAudioWithSIE(
  file: Buffer,
  format: string,
  clientFactory?: InvoiceSIEClientFactory,
  apiKey?: string,
  languageHint?: InvoiceLanguageCode,
  ownerId?: string,
): Promise<{ transcript: string; fields: InvoiceExtractedFields }> {
  if (!file.length) {
    throw new InvoiceDocumentSIEError("processing_failed");
  }

  return withSIEClient(async (client) => {
    const transcription = await withFraudGuardModelCall(
      ownerId,
      AUDIO_TRANSCRIPTION_MODEL,
      () =>
        client.extract(AUDIO_TRANSCRIPTION_MODEL, {
          audio: { data: file, format },
        }),
    );
    const transcript = transcription.data?.text;
    if (transcription.error || typeof transcript !== "string" || !transcript.trim()) {
      throw new InvoiceDocumentSIEError("processing_failed");
    }

    const sourceText = transcript.trim().slice(0, MAX_SOURCE_TEXT_LENGTH);
    return {
      transcript: sourceText,
      fields: await extractFieldsWithClient(client, sourceText, languageHint, ownerId),
    };
  },
    clientFactory,
    apiKey,
    INVOICE_VOICE_TIMEOUT_MS,
    INVOICE_VOICE_BACKUP_STOP_MS,
  );
}

export async function extractInvoiceDocumentWithSIE(
  file: Buffer,
  contentType: "image/jpeg" | "image/png" | "image/webp" | "application/pdf",
  contextText = "",
  clientFactory?: InvoiceSIEClientFactory,
  apiKey?: string,
  languageHint?: InvoiceLanguageCode,
  ownerId?: string,
): Promise<InvoiceExtractedFields> {
  return withSIEClient(async (client) => {
    const ocrModel = contentType === "application/pdf" ? PDF_OCR_MODEL : IMAGE_OCR_MODEL;
    const ocrResult = await withFraudGuardModelCall(
      ownerId,
      ocrModel,
      () =>
        contentType === "application/pdf"
          ? client.extract(
            ocrModel,
            { document: { data: file, format: "pdf" } },
            { labels: [], adapterOptions: { profile: "ocr" } },
          )
          : client.extract(ocrModel, { images: [file] }, { labels: [] }),
    );

    const recognizedText = readOcrText(ocrModel, ocrResult);
    const sourceText = [contextText.trim(), recognizedText].filter(Boolean).join("\n\n");
    if (!recognizedText) {
      throw new InvoiceDocumentSIEError("processing_failed");
    }
    return extractFieldsWithClient(
      client,
      sourceText.slice(0, MAX_SOURCE_TEXT_LENGTH),
      languageHint,
      ownerId,
    );
  }, clientFactory, apiKey);
}
