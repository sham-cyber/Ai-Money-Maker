import assert from "node:assert/strict";
import test from "node:test";
import { detectInvoiceLanguage } from "./invoice-followup-language";

test("detects a language when its invoice script maps to one language", () => {
  const result = detectInvoiceLanguage("தமிழ் விலைப்பட்டியல்");

  assert.equal(result.script, "Tamil");
  assert.equal(result.detectedLanguage, "ta");
  assert.equal(result.selectedLanguage, "ta");
  assert.equal(result.status, "detected");
});

test("recognizes the configured Indian script families without inventing ambiguity", () => {
  const cases = [
    { text: "বাংলা", script: "Bengali", language: null },
    { text: "ਪੰਜਾਬੀ", script: "Gurmukhi", language: "pa" },
    { text: "ગુજરાતી", script: "Gujarati", language: "gu" },
    { text: "ଓଡ଼ିଆ", script: "Odia", language: "or" },
    { text: "తెలుగు", script: "Telugu", language: "te" },
    { text: "ಕನ್ನಡ", script: "Kannada", language: "kn" },
    { text: "മലയാളം", script: "Malayalam", language: "ml" },
    { text: "اردو", script: "Arabic-derived", language: null },
    {
      text: String.fromCodePoint(0xabc0, 0xabc1),
      script: "Meitei Mayek",
      language: "mni",
    },
    {
      text: String.fromCodePoint(0x1c5a, 0x1c5b),
      script: "Ol Chiki",
      language: "sat",
    },
  ] as const;

  for (const sample of cases) {
    const result = detectInvoiceLanguage(sample.text);
    assert.equal(result.script, sample.script);
    assert.equal(result.detectedLanguage, sample.language);
    assert.equal(result.status, sample.language ? "detected" : "ambiguous");
  }
});

test("keeps Devanagari language ambiguous instead of guessing Hindi", () => {
  const result = detectInvoiceLanguage("कुल मूल्य");

  assert.equal(result.script, "Devanagari");
  assert.equal(result.detectedLanguage, null);
  assert.equal(result.status, "ambiguous");
  assert.ok(result.candidateLanguages.includes("hi"));
  assert.ok(result.candidateLanguages.includes("mr"));
});

test("uses common invoice labels as a cautious Latin-script English signal", () => {
  const result = detectInvoiceLanguage("Invoice date, GSTIN, total amount");

  assert.equal(result.script, "Latin");
  assert.equal(result.detectedLanguage, "en");
  assert.equal(result.status, "detected");
});

test("reports mixed scripts and combines candidate languages", () => {
  const result = detectInvoiceLanguage("Invoice कुल");

  assert.match(result.script ?? "", /^Mixed:/);
  assert.equal(result.detectedLanguage, null);
  assert.equal(result.status, "mixed");
  assert.ok(result.candidateLanguages.includes("en"));
  assert.ok(result.candidateLanguages.includes("hi"));
});

test("manual language selection takes precedence without hiding auto-detection", () => {
  const result = detectInvoiceLanguage("कुल मूल्य", "mr");

  assert.equal(result.selectedLanguage, "mr");
  assert.equal(result.detectedLanguage, null);
  assert.equal(result.status, "manual_override");
  assert.equal(result.method, "manual_override");
});

test("does not infer a language from numbers or too little text", () => {
  const result = detectInvoiceLanguage("₹ 1,250.00");

  assert.equal(result.selectedLanguage, null);
  assert.equal(result.script, null);
  assert.equal(result.status, "insufficient_text");
});
