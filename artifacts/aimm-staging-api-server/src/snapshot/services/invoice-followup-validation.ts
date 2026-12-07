export type InvoiceDocumentContentType =
  | "image/jpeg"
  | "image/png"
  | "image/webp"
  | "application/pdf";

export type InvoiceDocumentUploadValidation =
  | { ok: true; file: Buffer }
  | { ok: false; status: 400 | 413 | 415; error: string };

const MAX_INVOICE_DOCUMENT_BYTES = 5 * 1024 * 1024;
const MAX_INVOICE_DOCUMENT_BASE64_LENGTH =
  4 * Math.ceil(MAX_INVOICE_DOCUMENT_BYTES / 3);
const BASE64_PATTERN = /^[A-Za-z0-9+/]*={0,2}$/;

function hasValidDocumentSignature(
  file: Buffer,
  contentType: InvoiceDocumentContentType,
): boolean {
  if (contentType === "application/pdf") {
    return file.subarray(0, 5).toString("ascii") === "%PDF-";
  }
  if (contentType === "image/jpeg") {
    return file[0] === 0xff && file[1] === 0xd8 && file[2] === 0xff;
  }
  if (contentType === "image/png") {
    return file.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  }
  return (
    file.subarray(0, 4).toString("ascii") === "RIFF" &&
    file.subarray(8, 12).toString("ascii") === "WEBP"
  );
}

export function validateInvoiceDocumentUpload(
  base64: string,
  contentType: InvoiceDocumentContentType,
): InvoiceDocumentUploadValidation {
  if (base64.length > MAX_INVOICE_DOCUMENT_BASE64_LENGTH) {
    return {
      ok: false,
      status: 413,
      error: "Keep invoice files under 5 MB.",
    };
  }
  if (base64.length % 4 !== 0 || !BASE64_PATTERN.test(base64)) {
    return {
      ok: false,
      status: 400,
      error: "The uploaded document data is invalid.",
    };
  }

  const file = Buffer.from(base64, "base64");
  if (!file.length) {
    return {
      ok: false,
      status: 400,
      error: "Choose a non-empty invoice file.",
    };
  }
  if (file.length > MAX_INVOICE_DOCUMENT_BYTES) {
    return {
      ok: false,
      status: 413,
      error: "Keep invoice files under 5 MB.",
    };
  }
  if (
    file.toString("base64") !== base64 ||
    !hasValidDocumentSignature(file, contentType)
  ) {
    return {
      ok: false,
      status: 415,
      error: "The file contents do not match the selected image or PDF type.",
    };
  }

  return { ok: true, file };
}
