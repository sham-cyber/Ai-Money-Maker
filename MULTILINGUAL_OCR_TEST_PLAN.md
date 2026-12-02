# Multilingual Invoice OCR Test Plan

## Current status

The invoice service selects OCR by file type: `GLM-OCR` for images, `Docling` for PDFs, then `GLiNER` for field extraction. The existing invoice-service tests stub the SIE client; they check mapping and validation behavior, not real OCR quality by language. No language-specific benchmark has been run, so this project currently makes **no verified language-coverage claim**.

The current app applies a deterministic Unicode-script heuristic after OCR or transcription. It maps scripts to likely language candidates, reports mixed or ambiguous scripts instead of guessing, and exposes an owner-selected language hint for field extraction across English and the 22 scheduled Indian languages. The owner can rerun field extraction from the recognized source text without uploading the document again. The selected hint does not change the OCR model. This is not an ML language classifier, and it does not establish OCR accuracy for any language.

## Coverage status

“Not evaluated” means there is no language-specific OCR benchmark in the repository. It does not mean the OCR model definitely fails or succeeds for that language. Record the actual script for each sample; a language can appear in more than one script, and one script can represent multiple languages.

| Language | Current status | Evaluated documents | Latest benchmark |
| --- | --- | ---: | --- |
| English (baseline) | Not evaluated | 0 | — |
| Assamese | Not evaluated | 0 | — |
| Bengali | Not evaluated | 0 | — |
| Bodo | Not evaluated | 0 | — |
| Dogri | Not evaluated | 0 | — |
| Gujarati | Not evaluated | 0 | — |
| Hindi | Not evaluated | 0 | — |
| Kannada | Not evaluated | 0 | — |
| Kashmiri | Not evaluated | 0 | — |
| Konkani | Not evaluated | 0 | — |
| Maithili | Not evaluated | 0 | — |
| Malayalam | Not evaluated | 0 | — |
| Manipuri (Meitei) | Not evaluated | 0 | — |
| Marathi | Not evaluated | 0 | — |
| Nepali | Not evaluated | 0 | — |
| Odia | Not evaluated | 0 | — |
| Punjabi | Not evaluated | 0 | — |
| Sanskrit | Not evaluated | 0 | — |
| Santali | Not evaluated | 0 | — |
| Sindhi | Not evaluated | 0 | — |
| Tamil | Not evaluated | 0 | — |
| Telugu | Not evaluated | 0 | — |
| Urdu | Not evaluated | 0 | — |

## Evaluation procedure

1. Use synthetic, redacted, or explicitly consented documents. Do not commit invoice images, names, phone numbers, GSTINs, bank details, or other customer data to this public repository.
2. Build a human-checked ground-truth transcription and field record for each sample. Record language, script, document type, image quality, and whether the document mixes English with another language.
3. Keep a held-out test set separate from prompt/model tuning. Record the exact OCR and extraction model identifiers, date, and configuration used.
4. Run image and PDF paths separately. Include printed receipts, photographed invoices, scans, and text-based PDFs; include skew, blur, glare, low contrast, cropped edges, Indian digit forms, rupee symbols, lakh/crore grouping, ambiguous dates, and CGST/SGST/IGST examples.
5. Compare OCR text with the verified transcription, then compare extracted fields with ground truth. Report per-language and per-document-type denominators; never hide a weak field in an overall average.
6. Publish only aggregate metrics and anonymized failure categories. Keep original documents private and preserve owner review for every extracted invoice.

## Metrics and release labels

Report script/language identification accuracy and abstentions; OCR character error rate; exact-match rates for invoice number, GSTIN, date, taxable value, tax amounts, and total; normalized amount/date accuracy; arithmetic-validation catch rate; and owner corrections per document. Score each critical field separately.

- **Not evaluated:** no language-specific test set has been run. This is the default status in the table above.
- **Pilot:** an initial labeled set has been run and its sample count and per-field results are published. Pilot is not a broad support claim.
- **Supported for owner-reviewed drafts:** only after at least 50 held-out documents per language across at least three document types, a predeclared acceptance threshold is met for every critical field, and limitations are published. This label never means automatic approval or filing.
- **Limited:** publish the specific script, document types, or quality conditions that were tested; route other cases to review.

A detected value must not be treated as correct merely because the model returned it. If language/script detection is uncertain, preserve the source and ask the owner to choose or correct the language before retrying; if extraction remains uncertain, leave the field for manual review. Do not silently translate or transliterate source values.

## Per-run report template

For each benchmark, add a dated row or report containing:

| Language | Script | Model/version | Samples and formats | Script-ID accuracy | OCR CER | Invoice no. exact | GSTIN exact | Date exact | Tax/total exact | Corrections | Status and limitations |
| --- | --- | --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |

The current status matrix remains “Not evaluated” until real, language-labeled OCR results are recorded. The mock route and API tests in [TEST_REPORT.md](TEST_REPORT.md) are not an OCR-language benchmark and did not call SIE.
