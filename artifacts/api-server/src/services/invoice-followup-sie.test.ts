import assert from "node:assert/strict";
import { after, test } from "node:test";
import { CreateInvoiceFollowupInvoiceBody } from "@workspace/api-zod";
import {
  extractInvoiceDocumentWithSIE,
  extractInvoiceTextWithSIE,
  transcribeInvoiceAudioWithSIE,
  INVOICE_OCR_BACKUP_STOP_MS,
  INVOICE_OCR_TIMEOUT_MS,
  INVOICE_VOICE_BACKUP_STOP_MS,
  INVOICE_VOICE_TIMEOUT_MS,
  InvoiceDocumentSIEError,
  type InvoiceSIEClient,
  type InvoiceSIEClientFactory,
} from "./invoice-followup-sie";
import { validateInvoiceDocumentUpload } from "./invoice-followup-validation";

const originalSIEKey = process.env.SIE_API_KEY;
delete process.env.SIE_API_KEY;
after(() => {
  if (originalSIEKey === undefined) {
    delete process.env.SIE_API_KEY;
  } else {
    process.env.SIE_API_KEY = originalSIEKey;
  }
});

type FakeResult = {
  entities?: Array<{ label: string; text: string; score: number }>;
  data?: Record<string, unknown>;
  error?: { message: string };
};

function stubSIE(...results: FakeResult[]): InvoiceSIEClientFactory {
  const queued = [...results];
  return () =>
    ({
      extract: async () => queued.shift(),
      close: async () => {},
    }) as unknown as InvoiceSIEClient;
}

test("maps common Indian invoice fields and handles grouped rupee amounts", async () => {
  const text = [
    "TAX INVOICE",
    "Invoice No: MH/2026/0042",
    "Invoice Date: 31/03/2026",
    "Due Date: 15 Apr 2026",
    "Bill To: Acme Stores",
    "Phone: +91 98765 43210",
    "Supplier GSTIN: 27AAPFU0939F1ZV",
    "Taxable Value: ₹1,00,000.00",
    "CGST: ₹9,000.00",
    "Grand Total: ₹1,18,000.00",
  ].join("\n");
  const fields = await extractInvoiceTextWithSIE(
    text,
    stubSIE({ entities: [] }),
  );

  assert.equal(fields.invoiceNumber, "MH/2026/0042");
  assert.equal(fields.invoiceDate?.toISOString(), "2026-03-31T00:00:00.000Z");
  assert.equal(fields.dueDate?.toISOString(), "2026-04-15T00:00:00.000Z");
  assert.equal(fields.customerName, "Acme Stores");
  assert.equal(fields.customerPhone, "+91 98765 43210");
  assert.equal(fields.supplierGstin, "27AAPFU0939F1ZV");
  assert.equal(fields.taxableAmount, 100000);
  assert.equal(fields.gstAmount, 9000);
  assert.equal(fields.totalAmount, 118000);
});

test("passes a selected language as extraction context without changing saved source text", async () => {
  let modelInputText = "";
  const clientFactory: InvoiceSIEClientFactory = () =>
    ({
      extract: async (_model: unknown, input: unknown) => {
        modelInputText = (input as { text: string }).text;
        return { entities: [] };
      },
      close: async () => {},
    }) as unknown as InvoiceSIEClient;
  const sourceText = "Invoice No: INV-7\nTotal: ₹1,250";

  const fields = await extractInvoiceTextWithSIE(
    sourceText,
    clientFactory,
    undefined,
    "mr",
  );

  assert.match(modelInputText, /Owner-selected language hint: Marathi/);
  assert.equal(fields.sourceText, sourceText);
  assert.equal(fields.invoiceNumber, "INV-7");
});

test("parses buyer layouts, INR amounts, and Indian day/month dates", async () => {
  const text = [
    "Invoice: INV-88/25",
    "Date of Invoice: 03/04/2025",
    "Buyer Name: North Star Traders",
    "Mobile: 99887 76655",
    "Subtotal: INR 12,345.67",
    "IGST: 2,222.22",
    "Amount Due: ₹14,567.89",
  ].join("\n");
  const fields = await extractInvoiceTextWithSIE(
    text,
    stubSIE({ entities: [] }),
  );

  assert.equal(fields.invoiceNumber, "INV-88/25");
  assert.equal(fields.invoiceDate?.toISOString(), "2025-04-03T00:00:00.000Z");
  assert.equal(fields.customerName, "North Star Traders");
  assert.equal(fields.customerPhone, "99887 76655");
  assert.equal(fields.taxableAmount, 12345.67);
  assert.equal(fields.gstAmount, 2222.22);
  assert.equal(fields.totalAmount, 14567.89);
});

test("does not guess a generic date and keeps tax, taxable, and total amounts separate", async () => {
  const text = [
    "Invoice No: GENERIC-7",
    "Date: 04/05/2025",
    "Taxable Amount: ₹10,000.00",
    "Tax Amount: ₹1,800.00",
    "Total: ₹11,800.00",
  ].join("\n");
  const fields = await extractInvoiceTextWithSIE(
    text,
    stubSIE({ entities: [] }),
  );

  assert.equal(fields.invoiceDate, null);
  assert.equal(fields.taxableAmount, 10000);
  assert.equal(fields.gstAmount, 1800);
  assert.equal(fields.totalAmount, 11800);
});

test("discards invalid GSTIN candidates and invalid calendar dates", async () => {
  const text = [
    "Invoice No: A-100",
    "Invoice Date: 31/02/2025",
    "Supplier GSTIN: 27AAPFU0939F1Z1",
    "Total Amount: ₹500.00",
  ].join("\n");
  const fields = await extractInvoiceTextWithSIE(
    text,
    stubSIE({
      entities: [
        { label: "supplier GSTIN", text: "27AAPFU0939F1Z1", score: 0.99 },
      ],
    }),
  );

  assert.equal(fields.supplierGstin, null);
  assert.equal(fields.invoiceDate, null);
  assert.equal(fields.totalAmount, 500);
});

test("reports extraction failures instead of returning an all-empty invoice", async () => {
  await assert.rejects(
    extractInvoiceTextWithSIE("unreadable OCR text", stubSIE({ entities: [] })),
    (error: unknown) =>
      error instanceof InvoiceDocumentSIEError &&
      error.kind === "processing_failed",
  );
});

test("fails clearly when SIE is not configured without needing credentials", async () => {
  await assert.rejects(
    extractInvoiceTextWithSIE("Invoice No: A-1"),
    (error: unknown) =>
      error instanceof InvoiceDocumentSIEError &&
      error.kind === "not_configured",
  );
});

test("converts SIE processing errors into a stable extraction error", async () => {
  await assert.rejects(
    extractInvoiceTextWithSIE(
      "Invoice No: A-1",
      stubSIE({ error: { message: "simulated SIE failure" } }),
    ),
    (error: unknown) =>
      error instanceof InvoiceDocumentSIEError &&
      error.kind === "processing_failed",
  );
});

test("maps an unauthorized SIE response to the invalid-key error", async () => {
  const unauthorized = Object.assign(new Error("unauthorized"), {
    code: "UNAUTHORIZED",
  });
  const clientFactory: InvoiceSIEClientFactory = () =>
    ({
      extract: async () => {
        throw unauthorized;
      },
      close: async () => {},
    }) as unknown as InvoiceSIEClient;

  await assert.rejects(
    extractInvoiceTextWithSIE("Invoice No: A-1", clientFactory),
    (error: unknown) =>
      error instanceof InvoiceDocumentSIEError &&
      error.kind === "invalid_key",
  );
});

test("rejects empty document OCR output instead of suggesting blank fields", async () => {
  const pdf = Buffer.from("%PDF-1.7\n");
  await assert.rejects(
    extractInvoiceDocumentWithSIE(
      pdf,
      "application/pdf",
      "",
      stubSIE({ entities: [], data: { markdown: "  " } }),
    ),
    (error: unknown) =>
      error instanceof InvoiceDocumentSIEError &&
      error.kind === "processing_failed",
  );
});

test("validates document bytes, size, and selected file type before SIE", () => {
  const validPdf = Buffer.from("%PDF-1.7\ninvoice");
  const accepted = validateInvoiceDocumentUpload(
    validPdf.toString("base64"),
    "application/pdf",
  );
  assert.equal(accepted.ok, true);

  const empty = validateInvoiceDocumentUpload("", "application/pdf");
  assert.equal(empty.ok, false);
  if (!empty.ok) {
    assert.equal(empty.status, 400);
  }

  const invalidBase64 = validateInvoiceDocumentUpload("%%%not-base64%%%", "image/png");
  assert.equal(invalidBase64.ok, false);
  if (!invalidBase64.ok) {
    assert.equal(invalidBase64.status, 400);
  }

  const wrongType = validateInvoiceDocumentUpload(
    validPdf.toString("base64"),
    "image/png",
  );
  assert.equal(wrongType.ok, false);
  if (!wrongType.ok) {
    assert.equal(wrongType.status, 415);
  }

  const tooLarge = validateInvoiceDocumentUpload(
    Buffer.alloc(5 * 1024 * 1024 + 1).toString("base64"),
    "application/pdf",
  );
  assert.equal(tooLarge.ok, false);
  if (!tooLarge.ok) {
    assert.equal(tooLarge.status, 413);
  }
});

test("does not allow partial suggestions to satisfy the invoice-save contract", async () => {
  const fields = await extractInvoiceTextWithSIE(
    "Invoice No: PARTIAL-1",
    stubSIE({ entities: [] }),
  );

  assert.equal(fields.invoiceNumber, "PARTIAL-1");
  assert.equal(fields.customerName, null);
  assert.equal(fields.totalAmount, null);
  const attemptedSave = CreateInvoiceFollowupInvoiceBody.safeParse({
    ...fields,
    customerName: fields.customerName ?? "",
    sourceChannel: "paper",
  });
  assert.equal(attemptedSave.success, false);
});

test("text OCR, document OCR, and audio stop at their configured backup deadlines", async (t) => {
  const scenarios = [
    {
      name: "invoice text extraction",
      timeoutMs: INVOICE_OCR_TIMEOUT_MS,
      backupStopMs: INVOICE_OCR_BACKUP_STOP_MS,
      run: (factory: InvoiceSIEClientFactory) =>
        extractInvoiceTextWithSIE("Invoice No: A-1", factory),
    },
    {
      name: "PDF OCR plus field extraction",
      timeoutMs: INVOICE_OCR_TIMEOUT_MS,
      backupStopMs: INVOICE_OCR_BACKUP_STOP_MS,
      run: (factory: InvoiceSIEClientFactory) =>
        extractInvoiceDocumentWithSIE(
          Buffer.from("%PDF-1.7"),
          "application/pdf",
          "",
          factory,
        ),
    },
    {
      name: "invoice audio transcription and extraction",
      timeoutMs: INVOICE_VOICE_TIMEOUT_MS,
      backupStopMs: INVOICE_VOICE_BACKUP_STOP_MS,
      run: (factory: InvoiceSIEClientFactory) =>
        transcribeInvoiceAudioWithSIE(Buffer.from("mock-audio"), "wav", factory),
    },
  ];

  for (const scenario of scenarios) {
    t.mock.timers.enable({ apis: ["setTimeout"] });
    let configuredTimeout: number | undefined;
    let closed = false;
    const factory: InvoiceSIEClientFactory = (timeoutMs) => {
      configuredTimeout = timeoutMs;
      return {
        extract: async () => new Promise<never>(() => {}),
        close: async () => { closed = true; },
      } as unknown as InvoiceSIEClient;
    };
    const pending = scenario.run(factory);
    t.mock.timers.tick(scenario.backupStopMs);
    await assert.rejects(
      pending,
      (error: unknown) =>
        error instanceof InvoiceDocumentSIEError &&
        error.kind === "processing_failed",
      scenario.name,
    );
    assert.equal(configuredTimeout, scenario.timeoutMs, scenario.name);
    assert.equal(closed, true, `${scenario.name} closes its SIE client`);
    t.mock.timers.reset();
  }
});
