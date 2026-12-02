import type {
  InvoiceLanguageCode,
  InvoiceLanguageDetection,
} from "@workspace/api-zod";

const LANGUAGE_NAMES: Record<InvoiceLanguageCode, string> = {
  en: "English",
  as: "Assamese",
  bn: "Bengali",
  brx: "Bodo",
  doi: "Dogri",
  gu: "Gujarati",
  hi: "Hindi",
  kn: "Kannada",
  ks: "Kashmiri",
  kok: "Konkani",
  mai: "Maithili",
  ml: "Malayalam",
  mni: "Manipuri",
  mr: "Marathi",
  ne: "Nepali",
  or: "Odia",
  pa: "Punjabi",
  sa: "Sanskrit",
  sat: "Santali",
  sd: "Sindhi",
  ta: "Tamil",
  te: "Telugu",
  ur: "Urdu",
};

type ScriptRule = {
  name: string;
  pattern: RegExp;
  candidates: InvoiceLanguageCode[];
};

const SCRIPT_RULES: ScriptRule[] = [
  {
    name: "Devanagari",
    pattern: /[\u0900-\u097f]/u,
    candidates: ["hi", "mr", "ne", "sa", "doi", "mai", "brx", "kok"],
  },
  {
    name: "Bengali",
    pattern: /[\u0980-\u09ff]/u,
    candidates: ["as", "bn"],
  },
  {
    name: "Gurmukhi",
    pattern: /[\u0a00-\u0a7f]/u,
    candidates: ["pa"],
  },
  {
    name: "Gujarati",
    pattern: /[\u0a80-\u0aff]/u,
    candidates: ["gu"],
  },
  {
    name: "Odia",
    pattern: /[\u0b00-\u0b7f]/u,
    candidates: ["or"],
  },
  {
    name: "Tamil",
    pattern: /[\u0b80-\u0bff]/u,
    candidates: ["ta"],
  },
  {
    name: "Telugu",
    pattern: /[\u0c00-\u0c7f]/u,
    candidates: ["te"],
  },
  {
    name: "Kannada",
    pattern: /[\u0c80-\u0cff]/u,
    candidates: ["kn"],
  },
  {
    name: "Malayalam",
    pattern: /[\u0d00-\u0d7f]/u,
    candidates: ["ml"],
  },
  {
    name: "Arabic-derived",
    pattern: /[\u0600-\u06ff\u0750-\u077f\u08a0-\u08ff]/u,
    candidates: ["ks", "sd", "ur"],
  },
  {
    name: "Meitei Mayek",
    pattern: /[\uabc0-\uabff]/u,
    candidates: ["mni"],
  },
  {
    name: "Ol Chiki",
    pattern: /[\u1c50-\u1c7f]/u,
    candidates: ["sat"],
  },
  {
    name: "Latin",
    pattern: /[A-Za-z]/u,
    candidates: ["en", "kok"],
  },
];

const ENGLISH_INVOICE_CUES =
  /\b(?:invoice|bill|date|total|customer|supplier|tax|gstin|amount|quantity|price|subtotal)\b/gi;

export function invoiceLanguageName(code: InvoiceLanguageCode): string {
  return LANGUAGE_NAMES[code];
}

function emptyDetection(
  languageHint?: InvoiceLanguageCode,
): InvoiceLanguageDetection {
  if (languageHint) {
    return {
      selectedLanguage: languageHint,
      detectedLanguage: null,
      script: null,
      candidateLanguages: [],
      status: "manual_override",
      method: "manual_override",
    };
  }
  return {
    selectedLanguage: null,
    detectedLanguage: null,
    script: null,
    candidateLanguages: [],
    status: "insufficient_text",
    method: "none",
  };
}

export function detectInvoiceLanguage(
  text: string,
  languageHint?: InvoiceLanguageCode,
): InvoiceLanguageDetection {
  const letters = [...text].filter((character) => /\p{L}/u.test(character));
  if (letters.length < 2) {
    return emptyDetection(languageHint);
  }

  const scriptCounts = SCRIPT_RULES.map((rule) => ({
    rule,
    count: letters.filter((character) => rule.pattern.test(character)).length,
  }))
    .filter(({ count }) => count > 0)
    .sort((left, right) => right.count - left.count);

  if (!scriptCounts.length) {
    return emptyDetection(languageHint);
  }

  const totalLetters = letters.length;
  const primary = scriptCounts[0]!;
  const secondary = scriptCounts[1];
  const primaryShare = primary.count / totalLetters;
  const secondaryShare = secondary ? secondary.count / totalLetters : 0;
  const isMixed =
    Boolean(secondary) && primaryShare < 0.8 && secondaryShare >= 0.15;

  let script: string;
  let candidateLanguages: InvoiceLanguageCode[];
  let status: InvoiceLanguageDetection["status"];
  let detectedLanguage: InvoiceLanguageCode | null;

  if (isMixed) {
    const includedScripts = scriptCounts.filter(
      ({ count }) => count / totalLetters >= 0.15,
    );
    script = `Mixed: ${includedScripts.map(({ rule }) => rule.name).join(" + ")}`;
    candidateLanguages = [
      ...new Set(includedScripts.flatMap(({ rule }) => rule.candidates)),
    ];
    status = "mixed";
    detectedLanguage = null;
  } else {
    script = primary.rule.name;
    candidateLanguages = [...primary.rule.candidates];
    if (script === "Latin" && (text.match(ENGLISH_INVOICE_CUES)?.length ?? 0) >= 2) {
      candidateLanguages = ["en"];
    }
    detectedLanguage =
      candidateLanguages.length === 1 ? candidateLanguages[0]! : null;
    status = detectedLanguage ? "detected" : "ambiguous";
  }

  const autoSelectedLanguage = detectedLanguage;
  if (languageHint) {
    return {
      selectedLanguage: languageHint,
      detectedLanguage: autoSelectedLanguage,
      script,
      candidateLanguages,
      status: "manual_override",
      method: "manual_override",
    };
  }

  return {
    selectedLanguage: autoSelectedLanguage,
    detectedLanguage: autoSelectedLanguage,
    script,
    candidateLanguages,
    status,
    method: "script_heuristic",
  };
}
