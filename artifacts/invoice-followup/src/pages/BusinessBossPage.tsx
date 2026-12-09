import { useEffect, useMemo, useState } from "react";
import { useUser } from "@clerk/react";
import { useGetBusinessWorkspace, useGetInvoiceFollowupSIESetting } from "@workspace/api-client-react";
import BusinessProductsPanel from "@/components/BusinessProductsPanel";
import {
  AlertCircle,
  CheckCheck,
  Headphones,
  MessageCircle,
  Mic,
  Phone,
  Send,
  ShieldCheck,
  Sparkles,
  Trash2,
  Users,
  WalletCards,
} from "lucide-react";
import {
  getGetBusinessWorkspaceQueryKey,
  getGetInvoiceFollowupSIESettingQueryKey,
} from "@workspace/api-client-react";
import { localeTag, translateTemplate, useLocale } from "@/lib/locale";

type AgentReview = {
  id: number;
  reportDate: string;
  question: string;
  supervisorSignal: "positive" | "negative" | "uncertain";
  supervisorSummary: string;
  recommendations: string[];
  sourceReportIds: number[];
  policyChunkIds: string[];
  qaChunkIds: number[];
  bossStatus: "not_needed" | "completed" | "budget_blocked" | "failed";
  bossSummary: string;
  bossQuestions: string[];
  model: string;
  sieRequestCount: number;
  supervisorInputWords: number;
  supervisorOutputWords: number;
  bossInputWords: number;
  bossOutputWords: number;
  createdAt: string;
};

type OwnerQaChunk = {
  id: number;
  question: string;
  answer: string;
  createdAt: string;
};

type KnowledgeAnswer = {
  answer: string | null;
  answerCode: number | null;
  encodedOutput: boolean;
  mode: "fixed" | "saving";
  answerId: number | null;
  saved: boolean;
  fallback: boolean;
  feedbackStatus: "ok" | "not_ok" | null;
  workflowChunkIds: string[];
  qaChunkIds: number[];
  productIds: number[];
  embeddingModel: string;
  rerankerModel: string;
  model: string;
  sieRequestCount: number;
  sieReservedCallCount: number;
  inputWords: number;
  outputWords: number;
  cosineCandidateCount: number;
};

type AnswerDictionaryEntry = {
  id: number;
  question: string;
  answer: string;
  feedbackStatus: "ok" | "not_ok" | null;
  createdAt: string;
};

type AnswerDictionaryMetrics = {
  savedAnswerCount: number;
  codeReuseCount: number;
  answerBytesSaved: number;
  estimatedOutputTokensSaved: number;
  sieRequestsSkipped: number;
};

type KnowledgeMatches = {
  workflowChunks: Array<{ chunkId: string; page: string; flow: string; sourceRefs: string[] }>;
  ownerQaChunks: Array<{ id: number; question: string; answer: string }>;
  productMatches: Array<{
    productId: number;
    name: string;
    category: string;
    spec: string;
    material: string;
    price: string;
    notes: string;
    vectorReady: boolean;
  }>;
};

type Contact = "supervisor" | "boss" | "finance" | "sales" | "hr" | "production" | "marketing";

const contacts: { id: Contact; label: string; kind: "ai" | "department" }[] = [
  { id: "supervisor", label: "Supervisor AI", kind: "ai" },
  { id: "boss", label: "Boss AI", kind: "ai" },
  { id: "finance", label: "Finance", kind: "department" },
  { id: "sales", label: "Sales", kind: "department" },
  { id: "hr", label: "HR", kind: "department" },
  { id: "production", label: "Production", kind: "department" },
  { id: "marketing", label: "Marketing", kind: "department" },
];

function todayInIndia() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
}

function responseMessage(payload: unknown) {
  if (
    payload &&
    typeof payload === "object" &&
    "error" in payload &&
    typeof payload.error === "string"
  ) return payload.error;
  return "The review could not be completed. No message was sent.";
}

function roleLabel(role: string) {
  return role.charAt(0).toUpperCase() + role.slice(1);
}

export default function BusinessBossPage() {
  useLocale();
  const { user } = useUser();
  const workspaceQuery = useGetBusinessWorkspace({
    query: { queryKey: getGetBusinessWorkspaceQueryKey() },
  });
  const aiQuery = useGetInvoiceFollowupSIESetting({
    query: {
      queryKey: [...getGetInvoiceFollowupSIESettingQueryKey(), user?.id ?? "signed-out"],
      refetchInterval: 1000,
    },
  });
  const workspace = workspaceQuery.data;
  const aiSetting = aiQuery.data;
  const [date, setDate] = useState(todayInIndia);
  const [contact, setContact] = useState<Contact>("supervisor");
  const [selectedReports, setSelectedReports] = useState<number[]>([]);
  const [question, setQuestion] = useState("Review report");
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [review, setReview] = useState<AgentReview | null>(null);
  const [qaChunks, setQaChunks] = useState<OwnerQaChunk[]>([]);
  const [qaQuestion, setQaQuestion] = useState("");
  const [qaAnswer, setQaAnswer] = useState("");
  const [qaApproved, setQaApproved] = useState(false);
  const [qaBusy, setQaBusy] = useState(false);
  const [qaError, setQaError] = useState("");
  const [qaSavedMessage, setQaSavedMessage] = useState("");
  const [knowledgeQuestion, setKnowledgeQuestion] = useState("");
  const [knowledgeMatches, setKnowledgeMatches] = useState<KnowledgeMatches | null>(null);
  const [knowledgeMatchesFor, setKnowledgeMatchesFor] = useState("");
  const [knowledgeMatchBusy, setKnowledgeMatchBusy] = useState(false);
  const [knowledgeMatchError, setKnowledgeMatchError] = useState("");
  const [knowledgeConfirmed, setKnowledgeConfirmed] = useState(false);
  const [knowledgeBusy, setKnowledgeBusy] = useState(false);
  const [knowledgeError, setKnowledgeError] = useState("");
  const [knowledgeAnswer, setKnowledgeAnswer] = useState<KnowledgeAnswer | null>(null);
  const [knowledgeMode, setKnowledgeMode] = useState<"fixed" | "saving">("fixed");
  const [answerDictionary, setAnswerDictionary] = useState<AnswerDictionaryEntry[]>([]);
  const [answerDictionaryOwnerId, setAnswerDictionaryOwnerId] = useState<string | null>(null);
  const [answerDictionaryError, setAnswerDictionaryError] = useState("");
  const [answerDictionaryMetrics, setAnswerDictionaryMetrics] = useState<AnswerDictionaryMetrics>({
    savedAnswerCount: 0,
    codeReuseCount: 0,
    answerBytesSaved: 0,
    estimatedOutputTokensSaved: 0,
    sieRequestsSkipped: 0,
  });
  const [answerDictionaryMetricsError, setAnswerDictionaryMetricsError] = useState("");
  const [knowledgeFeedbackBusy, setKnowledgeFeedbackBusy] = useState(false);
  const [knowledgeFeedbackError, setKnowledgeFeedbackError] = useState("");

  const qaTextLength = `Q: ${qaQuestion.trim()} A: ${qaAnswer.trim()}`.length;

  useEffect(() => {
    const controller = new AbortController();
    void (async () => {
      try {
        const response = await fetch(
          `/api/business/supervisor-reviews?date=${encodeURIComponent(date)}`,
          { credentials: "same-origin", signal: controller.signal },
        );
        const payload = await response.json() as AgentReview[] | Record<string, unknown>;
        if (!response.ok) throw new Error(responseMessage(payload));
        if (!controller.signal.aborted && Array.isArray(payload)) {
          setReview(payload[0] ?? null);
        }
      } catch (cause) {
        if (!controller.signal.aborted) {
          setError(cause instanceof Error ? cause.message : "Saved review history could not be loaded.");
        }
      }
    })();
    return () => controller.abort();
  }, [date]);

  useEffect(() => {
    const controller = new AbortController();
    void (async () => {
      try {
        const response = await fetch("/api/business/qa-chunks", {
          credentials: "same-origin",
          signal: controller.signal,
        });
        const payload = await response.json() as OwnerQaChunk[] | Record<string, unknown>;
        if (!response.ok) throw new Error(responseMessage(payload));
        if (!controller.signal.aborted && Array.isArray(payload)) {
          setQaChunks(payload);
        }
      } catch (cause) {
        if (!controller.signal.aborted) {
          setQaError(cause instanceof Error ? cause.message : "Your Q&A set could not be loaded.");
        }
      }
    })();
    return () => controller.abort();
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    setAnswerDictionaryMetricsError("");
    if (!user?.id) {
      setAnswerDictionaryMetrics({
        savedAnswerCount: 0,
        codeReuseCount: 0,
        answerBytesSaved: 0,
        estimatedOutputTokensSaved: 0,
        sieRequestsSkipped: 0,
      });
      return () => controller.abort();
    }
    void (async () => {
      try {
        const response = await fetch("/api/business/answer-dictionary/metrics", {
          credentials: "same-origin",
          signal: controller.signal,
        });
        const payload = await response.json() as AnswerDictionaryMetrics | Record<string, unknown>;
        if (!response.ok) throw new Error(responseMessage(payload));
        if (!controller.signal.aborted) {
          setAnswerDictionaryMetrics(payload as AnswerDictionaryMetrics);
        }
      } catch (cause) {
        if (!controller.signal.aborted) {
          setAnswerDictionaryMetricsError(
            cause instanceof Error ? cause.message : "Saving totals could not be loaded.",
          );
        }
      }
    })();
    return () => controller.abort();
  }, [user?.id]);

  useEffect(() => {
    const controller = new AbortController();
    setAnswerDictionary([]);
    setAnswerDictionaryOwnerId(null);
    setAnswerDictionaryError("");
    if (!user?.id) return () => controller.abort();
    void (async () => {
      try {
        const response = await fetch("/api/business/answer-dictionary", {
          credentials: "same-origin",
          signal: controller.signal,
        });
        const payload = await response.json() as AnswerDictionaryEntry[] | Record<string, unknown>;
        if (!response.ok) throw new Error(responseMessage(payload));
        if (!controller.signal.aborted && Array.isArray(payload)) {
          setAnswerDictionary(payload);
          setAnswerDictionaryOwnerId(user.id);
          setAnswerDictionaryError("");
        }
      } catch (cause) {
        if (!controller.signal.aborted) {
          setAnswerDictionaryError(
            cause instanceof Error ? cause.message : "The private Fixed/Saving table could not be loaded.",
          );
        }
      }
    })();
    return () => controller.abort();
  }, [user?.id]);

  const receivedReports = useMemo(
    () => (workspace?.reports ?? []).filter(
      (report) => report.reportDate === date && report.reportReceivedAt && report.reportText.trim(),
    ),
    [workspace?.reports, date],
  );
  const filteredReports = contact === "supervisor" || contact === "boss"
    ? receivedReports
    : receivedReports.filter((report) => report.managerRole === contact);
  const aiReady = Boolean(
    aiSetting?.enabled &&
    workspace?.settings.aiAnalysisEnabled &&
    aiSetting.apiKeyConfigured &&
    (aiSetting.callsRemainingToday ?? 0) >= 1,
  );
  const requestRemaining = aiSetting?.callsRemainingToday ?? 0;
  const ownerQuestionUsage = aiSetting?.categoryUsage.find(
    (usage) => usage.category === "owner_question",
  );
  const ownerQuestionRemaining = ownerQuestionUsage
    ? Math.max(0, ownerQuestionUsage.dailyLimit - ownerQuestionUsage.callsUsedToday)
    : 9;
  const quotaResetLabel = aiSetting?.quotaResetAt
     ? new Intl.DateTimeFormat(localeTag(), {
        timeZone: "Asia/Kolkata",
        hour: "numeric",
        minute: "2-digit",
      }).format(new Date(aiSetting.quotaResetAt))
    : "midnight IST";
  const quotaDateLabel = aiSetting?.quotaDate
     ? new Intl.DateTimeFormat(localeTag(), {
        timeZone: "Asia/Kolkata",
        year: "numeric",
        month: "short",
        day: "numeric",
      }).format(new Date(aiSetting.quotaDate))
    : date;
  const knowledgeReady =
    aiReady && requestRemaining >= 3 && ownerQuestionRemaining >= 3;
  const awaitingAnswerFeedback = Boolean(
    knowledgeAnswer?.mode === "saving" &&
    knowledgeAnswer.saved &&
    knowledgeAnswer.answerId !== null,
  );

  function toggleReport(id: number) {
    setSelectedReports((current) =>
      current.includes(id) ? [] : [id],
    );
    setConfirmed(false);
    setError("");
  }

  function say(text: string) {
    if (!("speechSynthesis" in window)) {
      setError("Read aloud is not available in this browser.");
      return;
    }
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(new SpeechSynthesisUtterance(text));
  }

  async function sendForReview(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!aiReady) {
      setError("Turn on Business AI with your owner PIN, then enable SIE report analysis.");
      return;
    }
    if (!confirmed) {
      setError("Confirm that you reviewed the report. Supervisor uses one SIE request; Boss may use one more.");
      return;
    }
    if (selectedReports.length !== 1) {
      setError("Select one received report for this short review.");
      return;
    }
    setBusy(true);
    setError("");
    setReview(null);
    try {
      const response = await fetch("/api/business/supervisor-review", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          reportDate: date,
          question: question.trim(),
          reportIds: selectedReports,
          confirmReviewed: true,
        }),
      });
      const payload = await response.json() as AgentReview | Record<string, unknown>;
      if (!response.ok) throw new Error(responseMessage(payload));
      setReview(payload as AgentReview);
      setConfirmed(false);
      void workspaceQuery.refetch();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The review could not be completed. No message was sent.");
    } finally {
      setBusy(false);
    }
  }

  async function previewKnowledge(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setKnowledgeMatchBusy(true);
    setKnowledgeMatchError("");
    setKnowledgeError("");
    setKnowledgeAnswer(null);
    setKnowledgeMatches(null);
    try {
      const response = await fetch("/api/business/knowledge-retrieve", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          question: knowledgeQuestion.trim(),
        }),
      });
      const payload = await response.json() as KnowledgeMatches | Record<string, unknown>;
      if (!response.ok) throw new Error(responseMessage(payload));
      setKnowledgeMatches(payload as KnowledgeMatches);
      setKnowledgeMatchesFor(knowledgeQuestion.trim());
    } catch (cause) {
      setKnowledgeMatchError(cause instanceof Error ? cause.message : "Local retrieval could not be completed.");
    } finally {
      setKnowledgeMatchBusy(false);
    }
  }

  async function askKnowledge() {
    if (!knowledgeMatches || knowledgeMatchesFor !== knowledgeQuestion.trim()) {
      setKnowledgeError("Find local guidance for this exact question before continuing.");
      return;
    }
    setKnowledgeBusy(true);
    setKnowledgeError("");
    setKnowledgeAnswer(null);
    try {
      const response = await fetch("/api/business/knowledge-answer", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          question: knowledgeQuestion.trim(),
          mode: knowledgeMode,
          ...(knowledgeMode === "saving" && knowledgeConfirmed ? { confirmOwnerRequest: true } : {}),
        }),
      });
      const payload = await response.json() as KnowledgeAnswer | Record<string, unknown>;
      if (!response.ok) throw new Error(responseMessage(payload));
      const result = payload as KnowledgeAnswer;
      if (result.saved) {
        void refreshAnswerDictionaryMetrics();
      }
      let displayAnswer = result.answer;
      if (result.encodedOutput && result.answerCode !== null) {
        let mapping = answerDictionaryOwnerId === user?.id
          ? answerDictionary.find((entry) => entry.id === result.answerCode)
          : undefined;
        if (!mapping) {
          const mappingResponse = await fetch(`/api/business/answer-dictionary/${result.answerCode}`, {
            credentials: "same-origin",
          });
          const mappingPayload = await mappingResponse.json() as AnswerDictionaryEntry | Record<string, unknown>;
          if (!mappingResponse.ok) throw new Error(responseMessage(mappingPayload));
          mapping = mappingPayload as AnswerDictionaryEntry;
        }
        if (mapping.id !== result.answerCode) {
          throw new Error("The DP code did not match its saved answer. No text was guessed.");
        }
        displayAnswer = mapping.answer;
        result.feedbackStatus = mapping.feedbackStatus;
      }
      if (displayAnswer === null) {
        throw new Error("This answer has no saved DP mapping. No text was guessed.");
      }
      setKnowledgeAnswer({ ...result, answer: displayAnswer });
      setKnowledgeConfirmed(false);
      if ((payload as KnowledgeAnswer).saved) {
        const dictionaryResponse = await fetch("/api/business/answer-dictionary", {
          credentials: "same-origin",
        });
        const dictionaryPayload = await dictionaryResponse.json() as AnswerDictionaryEntry[] | Record<string, unknown>;
        if (dictionaryResponse.ok && Array.isArray(dictionaryPayload)) {
          setAnswerDictionary(dictionaryPayload);
          setAnswerDictionaryOwnerId(user?.id ?? null);
          setAnswerDictionaryError("");
        }
      }
    } catch (cause) {
      setKnowledgeError(cause instanceof Error ? cause.message : "The local knowledge answer could not be completed.");
    } finally {
      setKnowledgeBusy(false);
    }
  }

  async function refreshAnswerDictionaryMetrics() {
    try {
      const response = await fetch("/api/business/answer-dictionary/metrics", {
        credentials: "same-origin",
      });
      const payload = await response.json() as AnswerDictionaryMetrics | Record<string, unknown>;
      if (!response.ok) throw new Error(responseMessage(payload));
      setAnswerDictionaryMetrics(payload as AnswerDictionaryMetrics);
      setAnswerDictionaryMetricsError("");
    } catch (cause) {
      setAnswerDictionaryMetricsError(
        cause instanceof Error ? cause.message : "Saving totals could not be refreshed.",
      );
    }
  }

  async function rateKnowledgeAnswer(feedback: "ok" | "not_ok") {
    const answerId = knowledgeAnswer?.answerId;
    if (!answerId || knowledgeAnswer?.mode !== "saving" || !knowledgeAnswer.saved) return;
    setKnowledgeFeedbackBusy(true);
    setKnowledgeFeedbackError("");
    try {
      const response = await fetch(`/api/business/answer-dictionary/${answerId}/feedback`, {
        method: "PATCH",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ feedback }),
      });
      const payload = await response.json() as { id?: number; feedbackStatus?: "ok" | "not_ok" } | Record<string, unknown>;
      if (!response.ok) throw new Error(responseMessage(payload));
      setAnswerDictionary((current) => current.map((entry) =>
        entry.id === answerId ? { ...entry, feedbackStatus: feedback } : entry,
      ));
      setKnowledgeAnswer(null);
    } catch (cause) {
      setKnowledgeFeedbackError(
        cause instanceof Error ? cause.message : "Your answer review could not be saved.",
      );
    } finally {
      setKnowledgeFeedbackBusy(false);
    }
  }

  async function saveOwnerQa(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!qaApproved || qaTextLength > 100) return;
    setQaBusy(true);
    setQaError("");
    setQaSavedMessage("");
    try {
      const response = await fetch("/api/business/qa-chunks", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          question: qaQuestion.trim(),
          answer: qaAnswer.trim(),
          confirmApproved: true,
        }),
      });
      const payload = await response.json() as OwnerQaChunk | Record<string, unknown>;
      if (!response.ok) throw new Error(responseMessage(payload));
      setQaChunks((current) => [payload as OwnerQaChunk, ...current]);
      setQaQuestion("");
      setQaAnswer("");
      setQaApproved(false);
      setQaSavedMessage("Saved to your private Q&A set. No SIE request was made.");
    } catch (cause) {
      setQaError(cause instanceof Error ? cause.message : "The approved Q&A could not be saved.");
    } finally {
      setQaBusy(false);
    }
  }

  async function deleteOwnerQa(id: number) {
    setQaBusy(true);
    setQaError("");
    setQaSavedMessage("");
    try {
      const response = await fetch(`/api/business/qa-chunks/${id}`, {
        method: "DELETE",
        credentials: "same-origin",
      });
      if (!response.ok) {
        const payload = await response.json() as Record<string, unknown>;
        throw new Error(responseMessage(payload));
      }
      setQaChunks((current) => current.filter((chunk) => chunk.id !== id));
      setQaSavedMessage("Removed from your private Q&A set.");
    } catch (cause) {
      setQaError(cause instanceof Error ? cause.message : "The Q&A entry could not be removed.");
    } finally {
      setQaBusy(false);
    }
  }

  const selectedContact = contacts.find((item) => item.id === contact)!;
  const reportsMissing = workspace?.managers.some((manager) =>
    manager.active && !receivedReports.some((report) => report.managerId === manager.id),
  ) ?? true;
  const readiness = reportsMissing || receivedReports.length === 0 ? "needs_input" : "ready";

  return (
    <div className="page-enter mx-auto max-w-6xl space-y-5" data-testid="page-business-boss">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="font-mono-ui text-[10px] uppercase tracking-[.2em] text-[#d07156]">Business · reviewed guidance</p>
          <h1 className="font-display mt-2 text-3xl font-extrabold tracking-[-.04em] md:text-[2.45rem]">Supervisor and Boss</h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-[#718076]">Supervisor reviews reports first. Boss is called only for a cited negative finding that needs intervention. The owner makes every decision.</p>
        </div>
        <label className="text-xs font-bold text-[#526b5e]">Report date in India
          <input type="date" value={date} onChange={(event) => {
            setDate(event.target.value);
            setSelectedReports([]);
            setReview(null);
            setConfirmed(false);
          }} className="mt-1.5 block h-10 rounded-xl border border-[#ded9cd] bg-[#fbfaf5] px-3 text-sm" data-testid="input-boss-report-date" />
        </label>
      </div>

      <div className={`flex items-start gap-3 rounded-2xl border p-4 ${readiness === "ready" ? "border-[#cfe0d0] bg-[#edf6ed]" : "border-[#e7c8c3] bg-[#fff0ef]"}`} data-testid="boss-readiness">
        {readiness === "ready" ? <ShieldCheck className="mt-0.5 shrink-0 text-[#3d8058]" size={19} /> : <AlertCircle className="mt-0.5 shrink-0 text-[#b94f52]" size={19} />}
        <div>
          <p className={`text-sm font-extrabold ${readiness === "ready" ? "text-[#356a49]" : "text-[#913e43]"}`}>
            {readiness === "ready" ? "Reports are available for owner review" : "Needs owner input · reports are missing or not received"}
          </p>
          <p className="mt-1 text-xs leading-5 text-[#6e7b70]">
            {receivedReports.length} received report{receivedReports.length === 1 ? "" : "s"} for {date}; AI master switch {aiSetting?.enabled ? "on" : "off"}; Business SIE analysis {workspace?.settings.aiAnalysisEnabled ? "on" : "off"}.
            {" "}SIE usage: {aiSetting?.callsUsedToday ?? 0}/{aiSetting?.callsPerDayLimit ?? 220} requests used today (IST); {requestRemaining} remain until {quotaResetLabel}. The absolute backup stop is {aiSetting?.hardStopCallsPerDayLimit ?? 250}. Each knowledge answer reserves Encode + Score + Generate (3 requests); Supervisor uses one, and Boss may use one more.
          </p>
        </div>
      </div>

      <section className="rounded-2xl border border-[#e4dfd3] bg-[#fbfaf5] p-4 shadow-sm sm:p-5" aria-label="Daily SIE model and category usage">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 className="font-display text-lg font-extrabold text-[#294a40]">SIE requests today</h2>
            <p className="mt-1 text-xs leading-5 text-[#718076]">
              The app reserves quota before sending a request. Failed attempts and reserved steps count. Every model shares the 220 normal / 250 absolute IST-day cap. Supervisor and Boss each allow three SIE calls per day; a fourth is blocked.
            </p>
          </div>
          <span className="rounded-full border border-[#ded9cd] bg-white px-3 py-1 text-[11px] font-bold text-[#526b5e]">
            {quotaDateLabel} · IST
          </span>
        </div>
        <div className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
          {(aiSetting?.categoryUsage ?? [])
            .filter((usage) => ["supervisor", "boss", "owner_question", "ocr", "voice"].includes(usage.category))
            .map((usage) => (
              <div key={usage.category} className="rounded-xl border border-[#e4dfd3] bg-white p-3">
                <p className="text-[10px] font-bold uppercase tracking-[.12em] text-[#718076]">
                  {usage.category === "supervisor"
                    ? "Supervisor reviews"
                    : usage.category === "boss"
                      ? "Boss reviews"
                      : usage.category === "owner_question"
                        ? "Owner question pipeline"
                        : usage.category}
                </p>
                <p className="mt-1 text-sm font-extrabold text-[#294a40]">
                  {usage.callsUsedToday}/{usage.dailyLimit} SIE calls
                </p>
                <p className="mt-1 text-[10px] text-[#718076]">
                  {usage.category === "owner_question" ? "Three calls per question · " : ""}
                  Backup stop {usage.backupStop}
                </p>
              </div>
            ))}
        </div>
        <div className="mt-4 overflow-x-auto rounded-xl border border-[#e4dfd3] bg-white">
          <table className="w-full min-w-[420px] text-left text-xs">
            <thead className="bg-[#f5f2e9] text-[10px] uppercase tracking-[.12em] text-[#718076]">
              <tr><th className="px-3 py-2">SIE model</th><th className="px-3 py-2">Reserved calls today</th></tr>
            </thead>
            <tbody>
              {(aiSetting?.modelUsage ?? []).length > 0 ? aiSetting?.modelUsage.map((usage) => (
                <tr key={usage.modelId} className="border-t border-[#eee9de]">
                  <td className="px-3 py-2 font-mono-ui text-[#526b5e]">{usage.modelId}</td>
                  <td className="px-3 py-2 font-bold text-[#294a40]">{usage.callsUsedToday}</td>
                </tr>
              )) : (
                <tr><td colSpan={2} className="px-3 py-3 text-[#718076]">No SIE request slots used on this IST date.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      {workspaceQuery.isError && <div role="alert" className="rounded-xl border border-[#e4c5b8] bg-[#fbede5] p-3 text-sm text-[#a04c3b]">Business reports could not be loaded. Try again before starting a review.</div>}
      {aiQuery.isError && <div role="alert" className="rounded-xl border border-[#e4c5b8] bg-[#fbede5] p-3 text-sm text-[#a04c3b]">Owner AI status could not be verified. No AI request can be started.</div>}

      <section className="rounded-2xl border border-[#e4dfd3] bg-[#fbfaf5] p-4 shadow-sm sm:p-5" aria-label="Ask local business guidance">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <p className="font-mono-ui text-[10px] uppercase tracking-[.16em] text-[#d07156]">Local retrieval · owner-triggered answer</p>
            <h2 className="mt-1 font-display text-lg font-extrabold text-[#294a40]">Ask about your business workflow</h2>
          </div>
          <div className="inline-flex w-fit rounded-xl border border-[#d8ded3] bg-white p-1" role="group" aria-label={translateTemplate("Fixed / Saving answer mode", {})}>
            <button type="button" aria-pressed={knowledgeMode === "fixed"} disabled={awaitingAnswerFeedback || knowledgeFeedbackBusy} onClick={() => {
              setKnowledgeMode("fixed");
              setKnowledgeConfirmed(false);
              setKnowledgeAnswer(null);
              setKnowledgeError("");
            }} className={`min-h-9 rounded-lg px-3 text-xs font-bold disabled:cursor-not-allowed disabled:opacity-50 ${knowledgeMode === "fixed" ? "bg-[#286252] text-white" : "text-[#526b5e] hover:bg-[#f2f4ee]"}`} data-testid="button-answer-mode-fixed">{translateTemplate("Fixed", {})}</button>
            <button type="button" aria-pressed={knowledgeMode === "saving"} disabled={awaitingAnswerFeedback || knowledgeFeedbackBusy} onClick={() => {
              setKnowledgeMode("saving");
              setKnowledgeConfirmed(false);
              setKnowledgeAnswer(null);
              setKnowledgeError("");
            }} className={`min-h-9 rounded-lg px-3 text-xs font-bold disabled:cursor-not-allowed disabled:opacity-50 ${knowledgeMode === "saving" ? "bg-[#286252] text-white" : "text-[#526b5e] hover:bg-[#f2f4ee]"}`} data-testid="button-answer-mode-saving">{translateTemplate("Saving mode", {})}</button>
          </div>
        </div>
        <aside
          role="status"
          aria-live="polite"
          data-testid="saving-token-savings"
          className={`mt-3 rounded-xl border p-3 ${knowledgeMode === "saving" ? "border-[#9cc5a4] bg-[#edf7ee] text-[#28633b]" : "border-[#e2b0a8] bg-[#fff0ee] text-[#a4483c]"}`}
        >
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <p className="text-[10px] font-extrabold uppercase tracking-[.12em]">
                {translateTemplate("Cumulative DP savings vs Fixed", {})}
              </p>
              <p className="mt-1 text-sm font-extrabold">
                {translateTemplate("Approx. output-token equivalent", {})}: {answerDictionaryMetrics.estimatedOutputTokensSaved.toLocaleString()}
              </p>
            </div>
            <span className="rounded-full bg-white/80 px-2 py-1 text-[10px] font-extrabold">
              {knowledgeMode === "saving" ? translateTemplate("SAVING ON", {}) : translateTemplate("FIXED · SAVING OFF", {})}
            </span>
          </div>
          <div className="mt-2 grid grid-cols-2 gap-2 text-[10px] sm:grid-cols-4">
            <p><strong>{answerDictionaryMetrics.answerBytesSaved.toLocaleString()}</strong> {translateTemplate("answer bytes saved", {})}</p>
            <p><strong>{answerDictionaryMetrics.codeReuseCount.toLocaleString()}</strong> {translateTemplate("DP code reuses", {})}</p>
            <p><strong>{answerDictionaryMetrics.sieRequestsSkipped.toLocaleString()}</strong> {translateTemplate("SIE requests skipped", {})}</p>
            <p><strong>{answerDictionaryMetrics.savedAnswerCount.toLocaleString()}</strong> {translateTemplate("answers auto-saved to DP", {})}</p>
          </div>
          <p className="mt-2 text-[9px] leading-4 opacity-80">
            {translateTemplate("Bytes compare each reused numeric code with its exact Fixed sentence. Token equivalent is an estimate (bytes ÷ 4), not provider-reported billing. First-time seeds are not counted.", {})}
          </p>
          {answerDictionaryMetricsError && <p className="mt-1 text-[10px] font-bold">{answerDictionaryMetricsError}</p>}
        </aside>
        <p className="mt-2 max-w-3xl text-xs leading-5 text-[#718076]">{translateTemplate("Fixed returns an exact saved sentence for this owner and unchanged guidance, or a ready fallback—no SIE call and no guessing. Saving checks the owner's DP first. A match returns its number code and the app decodes the exact sentence locally. On a miss, an approved three-request SIE run seeds one answer, saves it under a number, and returns that code for DP decoding. OK answers can be reused; Not OK answers cannot. Saved entries do not expire.", {})}</p>
        <form onSubmit={(event) => void previewKnowledge(event)} className="mt-4 space-y-3">
          <label className="block text-xs font-bold text-[#526b5e]">Your question
            <textarea value={knowledgeQuestion} disabled={awaitingAnswerFeedback || knowledgeFeedbackBusy} onChange={(event) => {
              setKnowledgeQuestion(event.target.value);
              setKnowledgeMatches(null);
              setKnowledgeMatchesFor("");
              setKnowledgeConfirmed(false);
              setKnowledgeAnswer(null);
            }} maxLength={500} required rows={2} className="mt-1.5 w-full resize-y rounded-xl border border-[#ded9cd] bg-white px-3 py-2 text-sm font-normal outline-none focus:ring-2 focus:ring-[#a8c1ae]" placeholder="Ask about an indexed workflow or your approved Q&A entries." data-testid="input-business-knowledge-question" />
          </label>
          <div className="flex flex-wrap items-center gap-3">
            <button type="submit" disabled={knowledgeMatchBusy || awaitingAnswerFeedback || knowledgeFeedbackBusy || !knowledgeQuestion.trim()} className="inline-flex min-h-9 items-center justify-center gap-2 rounded-xl border border-[#bfcfc2] bg-white px-3.5 text-xs font-bold text-[#355d4d] disabled:cursor-not-allowed disabled:opacity-50" data-testid="button-preview-local-knowledge">
              {knowledgeMatchBusy ? "Searching locally…" : "Find local guidance"}
            </button>
            <span className="text-[10px] text-[#7d897f]">No SIE call or credit for local search.</span>
          </div>
        </form>
        {knowledgeMatchError && <p role="alert" className="mt-3 text-xs text-[#a04c3b]">{knowledgeMatchError}</p>}
        {knowledgeMatches && <div className="mt-4 space-y-2" data-testid="business-local-knowledge-matches">
          {knowledgeMatches.workflowChunks.map((chunk) => (
            <article key={chunk.chunkId} className="rounded-xl border border-[#e5e0d5] bg-white p-3">
              <p className="text-[10px] font-bold uppercase tracking-[.08em] text-[#698071]">{chunk.page} · {chunk.chunkId}</p>
              <p data-user-content="true" className="mt-1 text-xs leading-5 text-[#526b5e]">{chunk.flow}</p>
              <p className="mt-1 text-[10px] text-[#8a938b]">Sources: {chunk.sourceRefs.join(", ")}</p>
            </article>
          ))}
          {knowledgeMatches.ownerQaChunks.map((chunk) => (
            <article key={chunk.id} className="rounded-xl border border-[#e5e0d5] bg-white p-3">
              <p className="text-[10px] font-bold uppercase tracking-[.08em] text-[#698071]">Your private approved Q&A</p>
              <p className="mt-1 text-xs font-bold text-[#526b5e]">Q: <span data-user-content="true">{chunk.question}</span></p>
              <p className="mt-1 text-xs leading-5 text-[#718076]">A: <span data-user-content="true">{chunk.answer}</span></p>
            </article>
          ))}
          {knowledgeMatches.productMatches.map((product) => (
            <article key={product.productId} className="rounded-xl border border-[#e5e0d5] bg-white p-3">
              <p className="text-[10px] font-bold uppercase tracking-[.08em] text-[#698071]">
                Your product · <span data-user-content="true">{product.name}</span> · {product.vectorReady ? "indexed" : "not indexed"}
              </p>
              <p className="mt-1 text-xs leading-5 text-[#526b5e]">
                <span data-user-content="true">{[product.category, product.spec, product.material, product.price, product.notes].filter(Boolean).join(" · ")}</span>
              </p>
              {!product.vectorReady && <p className="mt-1 text-[10px] text-[#8a6a45]">Use the product panel below and explicitly approve indexing before SIE can retrieve this product.</p>}
            </article>
          ))}
          {knowledgeMatches.workflowChunks.length === 0 && knowledgeMatches.ownerQaChunks.length === 0 && knowledgeMatches.productMatches.length === 0 && <p className="rounded-xl border border-[#e9d2ca] bg-[#fff5f1] p-3 text-xs text-[#8e5146]">No local keyword matches. SIE can search indexed guidance and this owner&apos;s indexed products after approval.</p>}
          <div className="flex flex-col gap-3 rounded-xl border border-[#e4dfd3] bg-[#fffdf7] p-3 sm:flex-row sm:items-center sm:justify-between">
            {knowledgeMode === "saving" ? (
              <label className="flex max-w-2xl items-start gap-2 text-[10px] leading-4 text-[#68776d]">
                <input type="checkbox" checked={knowledgeConfirmed} onChange={(event) => {
                  setKnowledgeConfirmed(event.target.checked);
                  setKnowledgeError("");
                }} className="mt-0.5 accent-[#286252]" />
                {translateTemplate("I approve three SIE requests only if no exact reusable DP code exists. A new answer is generated once in words, saved privately under a number, and returned as that code for local DP decoding. Exact saved repeats return the number without SIE. My question and private Q&A vectors are not stored. No manager reports are sent.", {})}
              </label>
            ) : (
              <p className="max-w-2xl text-[10px] leading-4 text-[#68776d]">{translateTemplate("Fixed checks only this owner's saved table for an exact question and unchanged source set. A miss returns the ready fallback without calling SIE.", {})}</p>
            )}
            <button type="button" onClick={() => void askKnowledge()} disabled={knowledgeBusy || awaitingAnswerFeedback || knowledgeFeedbackBusy || knowledgeMatchesFor !== knowledgeQuestion.trim() || !knowledgeMatches} className="inline-flex min-h-10 shrink-0 items-center justify-center gap-2 rounded-xl bg-[#286252] px-4 text-xs font-bold text-[#fbf7ec] disabled:cursor-not-allowed disabled:opacity-50" data-testid="button-ask-business-knowledge">
              <Sparkles size={14} />{knowledgeBusy ? (knowledgeMode === "saving" ? translateTemplate("Checking DP / SIE…", {}) : translateTemplate("Checking saved answers…", {})) : knowledgeMode === "saving" ? translateTemplate("Check DP / seed if approved", {}) : translateTemplate("Use Fixed answer", {})}
            </button>
          </div>
          {knowledgeMode === "saving" && !knowledgeReady && <p className="text-[10px] text-[#9a5a45]">{translateTemplate("An exact DP code can still work without SIE. A new answer needs three available SIE requests and both owner AI switches enabled.", {})}</p>}
        </div>}
        {knowledgeError && <p role="alert" className="mt-3 text-xs text-[#a04c3b]">{knowledgeError}</p>}
        {knowledgeAnswer && <div role="status" className="mt-4 rounded-xl border border-[#d9e2d7] bg-[#f2f7ef] p-3">
          <p className="mb-1 text-[10px] font-bold uppercase tracking-[.1em] text-[#718076]">
            {knowledgeAnswer.answerCode !== null
              ? translateTemplate("DP code #{id} · {status}", { id: String(knowledgeAnswer.answerCode), status: knowledgeAnswer.feedbackStatus ?? "needs review" })
              : knowledgeAnswer.answerId
              ? translateTemplate("Answer #{id} · {status}", { id: String(knowledgeAnswer.answerId), status: knowledgeAnswer.saved ? translateTemplate("saved", {}) : translateTemplate("fixed lookup", {}) })
              : knowledgeAnswer.fallback ? translateTemplate("Ready fallback · not saved", {}) : translateTemplate("Answer", {})}
          </p>
          <p className="whitespace-pre-wrap text-sm leading-6 text-[#39594d]">{knowledgeAnswer.answer}</p>
          <p className="mt-2 text-[10px] text-[#718076]">
            {knowledgeAnswer.mode === "fixed"
              ? translateTemplate("Fixed {status} · no SIE request", { status: knowledgeAnswer.saved ? translateTemplate("table match", {}) : translateTemplate("fallback", {}) })
              : knowledgeAnswer.fallback
                ? `Saving did not produce a stored answer; ready fallback shown · ${knowledgeAnswer.sieRequestCount} SIE request${knowledgeAnswer.sieRequestCount === 1 ? "" : "s"} sent / ${knowledgeAnswer.sieReservedCallCount} quota slots reserved`
                : knowledgeAnswer.encodedOutput
                  ? `DP code #${knowledgeAnswer.answerCode} decoded from this owner's table · ${knowledgeAnswer.sieRequestCount === 0 ? "0 SIE requests; exact saved match" : `first seed used ${knowledgeAnswer.sieRequestCount} SIE requests and ${knowledgeAnswer.outputWords} generated words`}`
                : knowledgeAnswer.sieRequestCount === 1
              ? `${knowledgeAnswer.embeddingModel} encode → cosine similarity below 0.35 → safe fallback · ${knowledgeAnswer.sieRequestCount} SIE request sent / ${knowledgeAnswer.sieReservedCallCount} quota slots reserved`
              : `${knowledgeAnswer.embeddingModel} encode → cosine top ${knowledgeAnswer.cosineCandidateCount} → ${knowledgeAnswer.rerankerModel} score → ${knowledgeAnswer.model} generate · ${knowledgeAnswer.sieRequestCount} SIE requests sent / ${knowledgeAnswer.sieReservedCallCount} quota slots reserved · ${knowledgeAnswer.inputWords} input / ${knowledgeAnswer.outputWords} output words`}
            {knowledgeAnswer.workflowChunkIds.length > 0 && ` · workflow ${knowledgeAnswer.workflowChunkIds.join(", ")}`}
            {knowledgeAnswer.qaChunkIds.length > 0 && ` · private Q&A ${knowledgeAnswer.qaChunkIds.join(", ")}`}
            {knowledgeAnswer.productIds.length > 0 && ` · owner products ${knowledgeAnswer.productIds.join(", ")}`}
          </p>
          {knowledgeAnswer.mode === "saving" && knowledgeAnswer.saved && knowledgeAnswer.answerId !== null && (
            <div className="mt-3 border-t border-[#d9e2d7] pt-3">
              <p className="text-xs font-bold text-[#526b5e]">{translateTemplate("Was this answer OK?", {})}</p>
              {knowledgeAnswer.feedbackStatus && <p className="mt-1 text-[10px] text-[#718076]">
                {translateTemplate("Previously marked {status}. Choose again to close this answer.", { status: knowledgeAnswer.feedbackStatus === "ok" ? "OK" : "Not OK" })}
              </p>}
              <div className="mt-2 flex gap-2">
                <button type="button" onClick={() => void rateKnowledgeAnswer("ok")} disabled={knowledgeFeedbackBusy} className="min-h-9 rounded-lg border border-[#8bb398] bg-white px-4 text-xs font-bold text-[#356a49] hover:bg-[#edf6ed] disabled:opacity-50" data-testid="button-rate-answer-ok">
                  {knowledgeFeedbackBusy ? translateTemplate("Saving review…", {}) : "OK"}
                </button>
                <button type="button" onClick={() => void rateKnowledgeAnswer("not_ok")} disabled={knowledgeFeedbackBusy} className="min-h-9 rounded-lg border border-[#e2b2a8] bg-white px-4 text-xs font-bold text-[#a04c3b] hover:bg-[#fff0ef] disabled:opacity-50" data-testid="button-rate-answer-not-ok">
                  {knowledgeFeedbackBusy ? translateTemplate("Saving review…", {}) : "Not OK"}
                </button>
              </div>
              {knowledgeFeedbackError && <p role="alert" className="mt-2 text-xs text-[#a04c3b]">{knowledgeFeedbackError}</p>}
              <p className="mt-2 text-[10px] leading-4 text-[#718076]">{translateTemplate("Choose OK or Not OK to close this answer. Until then, the answer and its review buttons stay here.", {})}</p>
            </div>
          )}
        </div>}
        {knowledgeFeedbackError && !(knowledgeAnswer?.mode === "saving" && knowledgeAnswer.saved) && <p role="alert" className="mt-3 text-xs text-[#a04c3b]">{knowledgeFeedbackError}</p>}
        <section className="mt-4 overflow-hidden rounded-xl border border-[#e4dfd3] bg-white" aria-label="Fixed and Saving study table">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#ece8dd] bg-[#f5f2e9] px-3 py-2">
            <div>
              <h3 className="text-xs font-extrabold text-[#294a40]">{translateTemplate("Fixed / Saving study table", {})}</h3>
              <p className="text-[10px] text-[#718076]">{translateTemplate("Private to this owner · {count} recent entries shown · numbered sentences are stored exactly", { count: String(answerDictionary.length) })}</p>
            </div>
          </div>
          {answerDictionaryError ? (
            <p role="alert" className="p-3 text-xs text-[#a04c3b]">{answerDictionaryError}</p>
          ) : answerDictionary.length === 0 ? (
            <p className="p-3 text-xs text-[#718076]">{translateTemplate("No answers have been saved yet. Choose Saving and approve an SIE request to create the first entry.", {})}</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[520px] text-left text-xs">
                <thead className="text-[10px] uppercase tracking-[.1em] text-[#718076]">
                  <tr><th className="px-3 py-2">{translateTemplate("Number", {})}</th><th className="px-3 py-2">{translateTemplate("Your question", {})}</th><th className="px-3 py-2">{translateTemplate("Exact saved sentence", {})}</th><th className="px-3 py-2">{translateTemplate("Review", {})}</th><th className="px-3 py-2">{translateTemplate("Saved", {})}</th></tr>
                </thead>
                <tbody>
                  {answerDictionary.map((entry) => (
                    <tr key={entry.id} className="border-t border-[#eee9de] align-top">
                      <td className="whitespace-nowrap px-3 py-2 font-mono-ui font-bold text-[#355d4d]">#{entry.id}</td>
                      <td data-user-content="true" className="max-w-[180px] px-3 py-2 text-[#526b5e]">{entry.question}</td>
                      <td data-user-content="true" className="max-w-[360px] whitespace-pre-wrap px-3 py-2 text-[#526b5e]">{entry.answer}</td>
                      <td className="whitespace-nowrap px-3 py-2 text-[10px] text-[#718076]">{entry.feedbackStatus === "ok" ? "OK" : entry.feedbackStatus === "not_ok" ? "Not OK" : translateTemplate("Needs review", {})}</td>
                      <td className="whitespace-nowrap px-3 py-2 text-[10px] text-[#718076]">{new Intl.DateTimeFormat(localeTag(), { dateStyle: "medium", timeStyle: "short" }).format(new Date(entry.createdAt))}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </section>

      <BusinessProductsPanel />

      <section className="overflow-hidden rounded-2xl border border-[#e4dfd3] bg-[#fbfaf5] shadow-sm" aria-label="Local Supervisor and Boss chat preview">
        <div className="grid min-h-[650px] md:grid-cols-[230px_1fr]">
          <aside className="border-b border-[#e4dfd3] bg-[#f1efe6] p-3 md:border-b-0 md:border-r">
            <div className="mb-3 flex items-center gap-2 px-2 py-2 text-xs font-extrabold text-[#45665a]"><MessageCircle size={15} />Business contacts</div>
            <div className="space-y-1">
              {contacts.map((item) => (
                <button key={item.id} type="button" onClick={() => {
                  setContact(item.id);
                  setSelectedReports([]);
                  setConfirmed(false);
                  setReview(null);
                  setError("");
                }} className={`flex min-h-12 w-full items-center gap-3 rounded-xl px-3 text-left ${contact === item.id ? "bg-[#dce9df] text-[#234d40]" : "text-[#66756c] hover:bg-[#e9e7de]"}`} data-testid={`boss-contact-${item.id}`}>
                  <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${item.kind === "ai" ? "bg-[#286252] text-white" : "bg-[#e5d7c7] text-[#7e6048]"}`}>
                    {item.kind === "ai" ? <Sparkles size={15} /> : item.id === "finance" ? <WalletCards size={15} /> : <Users size={15} />}
                  </span>
                  <span className="min-w-0 flex-1 truncate text-xs font-bold">{item.label}</span>
                  <span className="text-[9px] text-[#849087]">{item.kind === "ai" ? "AI" : "Dept"}</span>
                </button>
              ))}
            </div>
            <p className="mt-4 rounded-xl bg-[#fffaf2] p-3 text-[10px] leading-4 text-[#7d6e5d]">This is a local owner workspace view. It does not send WhatsApp messages or place calls.</p>
          </aside>

          <div className="flex min-w-0 flex-col">
            <header className="flex items-center gap-3 border-b border-[#e9e4d9] px-4 py-3">
              <span className="flex h-10 w-10 items-center justify-center rounded-full bg-[#286252] text-white">{selectedContact.kind === "ai" ? <Sparkles size={18} /> : <Users size={18} />}</span>
              <div className="min-w-0 flex-1">
                <h2 className="truncate text-sm font-extrabold">{selectedContact.label}</h2>
                <p className="text-[10px] text-[#819087]">{contact === "boss" ? "Only reviews a cited negative Supervisor finding" : selectedContact.kind === "ai" ? "Owner-triggered · reviewed reports only" : "Report contact · no external message"}</p>
              </div>
              <button type="button" disabled title="Calling is not connected" aria-label="Calling is not connected" className="rounded-full p-2 text-[#9aa49b] disabled:cursor-not-allowed"><Phone size={17} /></button>
              <button type="button" disabled title="Microphone input is not connected" aria-label="Microphone input is not connected" className="rounded-full p-2 text-[#9aa49b] disabled:cursor-not-allowed"><Mic size={17} /></button>
            </header>

            <div className="flex-1 space-y-4 bg-[#f7f5ee] px-4 py-5">
              <div className="mx-auto max-w-xl rounded-xl border border-[#e6dfd0] bg-[#fffaf0] px-3 py-2 text-center text-[10px] leading-4 text-[#7d786c]">
                Local preview only. No WhatsApp delivery, incoming messages, phone call, or live GST lookup.
              </div>

              <div className={`max-w-xl rounded-2xl border p-3 ${readiness === "ready" ? "border-[#d5e2d5] bg-[#edf6ed]" : "border-[#edcfca] bg-[#fff0ef]"}`}>
                <p className={`text-xs font-bold ${readiness === "ready" ? "text-[#356a49]" : "text-[#913e43]"}`}>
                  {readiness === "ready" ? "Ready for your review" : "Owner attention needed"}
                </p>
                <p className="mt-1 text-xs leading-5 text-[#6e7b70]">
                  {readiness === "ready" ? "Choose the reports to review and confirm before using SIE." : "A missing report is not proof of a problem. Ask for evidence or wait for the report."}
                </p>
              </div>

              {filteredReports.length > 0 && (
                <section className="max-w-xl rounded-2xl border border-[#e4dfd3] bg-[#fbfaf5] p-3" aria-label="Select reviewed reports">
                  <p className="mb-2 text-[10px] font-bold uppercase tracking-[.1em] text-[#7d897f]">Select one report for Supervisor</p>
                  <p className="mb-2 text-[10px] leading-4 text-[#8a7964]">Supervisor and Boss each receive at most a 50-byte evidence excerpt (a conservative upper bound of 50 input tokens) and can generate at most 50 tokens. Longer reports are not fully included, so incomplete evidence should be marked uncertain.</p>
                  <div className="space-y-2">
                    {filteredReports.map((report) => (
                      <label key={report.id} className="flex cursor-pointer items-start gap-2 rounded-xl border border-[#ebe7dc] bg-white/70 p-2.5">
                        <input type="radio" name="supervisor-report" checked={selectedReports.includes(report.id)} onChange={() => toggleReport(report.id)} className="mt-0.5 accent-[#286252]" />
                        <span className="min-w-0">
                          <span className="block text-xs font-bold">{report.managerName} · {roleLabel(report.managerRole)}</span>
                          <span data-user-content="true" className="mt-1 block line-clamp-2 text-[11px] leading-4 text-[#718076]">{report.reportText}</span>
                        </span>
                      </label>
                    ))}
                  </div>
                </section>
              )}

              {selectedReports.length > 0 && (
                <div className="ml-auto max-w-xl rounded-2xl rounded-br-sm bg-[#d9f2d4] px-3.5 py-3 text-sm text-[#315448]" data-testid="chat-owner-message">
                  {question || "Review the selected reports."}
                  <span className="ml-2 inline-flex align-middle text-[#5b8d6f]" aria-label="Submitted to this preview only"><CheckCheck size={14} /></span>
                </div>
              )}

              {review && (
                <div className="max-w-xl space-y-3 rounded-2xl rounded-bl-sm border border-[#dfe3d8] bg-white px-3.5 py-3" data-testid="boss-review-result">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-xs font-extrabold text-[#294a40]">Supervisor AI</p>
                    <span className={`rounded-full px-2 py-0.5 text-[9px] font-bold ${review.supervisorSignal === "negative" ? "bg-[#fae4df] text-[#a04c3b]" : review.supervisorSignal === "positive" ? "bg-[#e3efe5] text-[#3d7059]" : "bg-[#eeeae0] text-[#726c60]"}`}>{review.supervisorSignal}</span>
                  </div>
                  <p data-user-content="true" className="text-sm leading-5 text-[#435b50]">{review.supervisorSummary}</p>
                  {review.recommendations.length > 0 && <ul data-user-content="true" className="list-disc space-y-1 pl-4 text-xs leading-5 text-[#66756b]">{review.recommendations.map((item, index) => <li key={`${index}-${item}`}>{item}</li>)}</ul>}
                  {review.bossStatus === "completed" && review.bossSummary && <div className="rounded-xl bg-[#eef2e9] p-3">
                    <p className="text-xs font-extrabold text-[#315c4c]">Boss AI · improvement options</p>
                    <p data-user-content="true" className="mt-1 text-sm leading-5 text-[#435b50]">{review.bossSummary}</p>
                    {review.bossQuestions.length > 0 && <ul className="mt-2 list-disc space-y-1 pl-4 text-xs text-[#66756b]">{review.bossQuestions.map((item, index) => <li key={`${index}-${item}`}>{item}</li>)}</ul>}
                  </div>}
                  {review.bossStatus === "budget_blocked" && <p className="rounded-lg bg-[#fff2e8] p-2 text-xs text-[#8c6042]">Supervisor found a negative item, but the remaining SIE quota did not permit the separate Boss review. The finding remains for owner review.</p>}
                  {review.bossStatus === "failed" && <p className="rounded-lg bg-[#fff2e8] p-2 text-xs text-[#8c6042]">Supervisor found a negative item, but Boss could not complete its second request. No retry was made; please review the evidence manually.</p>}
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-[#eeeadf] pt-2 text-[9px] text-[#839087]">
                    <span>One report excerpt · 50-byte context cap</span>
                    <span>Review · {review.model}</span>
                    <span>{review.sieRequestCount} SIE request{review.sieRequestCount === 1 ? "" : "s"}</span>
                    <span>{review.supervisorInputWords}/{review.supervisorOutputWords} Supervisor words</span>
                    {review.bossStatus === "completed" && <span>{review.bossInputWords}/{review.bossOutputWords} Boss words</span>}
                    {review.policyChunkIds.length > 0 && <span>Workflow chunks: {review.policyChunkIds.join(", ")}</span>}
                    {review.qaChunkIds?.length > 0 && <span>Private Q&A entries: {review.qaChunkIds.join(", ")}</span>}
                  </div>
                  <button type="button" onClick={() => say([review.supervisorSummary, review.bossSummary].filter(Boolean).join(". "))} className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[10px] font-bold text-[#527365] hover:bg-[#f1f2eb]"><Headphones size={13} />Read aloud</button>
                </div>
              )}
            </div>

            <form onSubmit={(event) => void sendForReview(event)} className="border-t border-[#e7e2d7] bg-[#fbfaf5] p-3">
              <textarea value={question} onChange={(event) => { setQuestion(event.target.value); setConfirmed(false); }} maxLength={20} rows={2} className="w-full resize-y rounded-xl border border-[#ded9cd] bg-white px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-[#a8c1ae]" placeholder="Short question · max 20 characters" data-testid="input-supervisor-question" />
              <div className="mt-2 flex flex-col gap-2 sm:flex-row sm:items-center">
                <label className="flex flex-1 items-start gap-2 text-[10px] leading-4 text-[#68776d]">
                  <input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} className="mt-0.5 accent-[#286252]" />
                  I reviewed this report. One short context excerpt (at most 50 bytes) and up to 50 generated tokens are used for each AI stage; fixed safety instructions are additional. The excerpt may omit report details, so an incomplete result must be treated as uncertain. Supervisor uses one SIE request; a cited negative may add one Boss request. SIE credits may be used.
                </label>
                <button type="submit" disabled={busy || !aiReady || workspaceQuery.isLoading || aiQuery.isLoading} className="inline-flex min-h-10 shrink-0 items-center justify-center gap-2 rounded-xl bg-[#286252] px-4 text-xs font-bold text-[#fbf7ec] disabled:cursor-not-allowed disabled:opacity-50" data-testid="button-supervisor-review">
                  <Send size={14} />{busy ? "Reviewing…" : "Review with Supervisor"}
                </button>
              </div>
              {!aiReady && <p className="mt-2 text-[10px] leading-4 text-[#8d6345]">AI stays off until you configure your own SIE key and PIN, turn on the AI master switch, and enable Business SIE analysis.</p>}
              {error && <p role="alert" className="mt-2 text-xs text-[#a04c3b]" data-testid="status-supervisor-review-error">{error}</p>}
              <p className="mt-2 text-[9px] leading-4 text-[#92998f]">Suggestions only. An SIE request already received by the provider cannot be recalled; turning AI off blocks new requests. This page does not send WhatsApp messages or calls, approve bills, make payments, or file GST.</p>
            </form>
          </div>
        </div>
      </section>

      <section className="rounded-2xl border border-[#e4dfd3] bg-[#fbfaf5] p-4 shadow-sm sm:p-5" aria-label="Owner private Q&A set">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="font-mono-ui text-[10px] uppercase tracking-[.16em] text-[#d07156]">Local retrieval · owner private</p>
            <h2 className="mt-1 font-display text-lg font-extrabold text-[#294a40]">Approved Q&A chunks</h2>
            <p className="mt-1 max-w-2xl text-xs leading-5 text-[#718076]">Write a short answer you have checked. It is saved only to your account and may guide later reviews; it is not evidence about a report. Saving uses no SIE request.</p>
          </div>
          <span className="text-[10px] font-semibold text-[#7d897f]">{qaChunks.length}/100 saved · 100 characters per Q&A</span>
        </div>
        <form onSubmit={(event) => void saveOwnerQa(event)} className="mt-4 space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="text-xs font-bold text-[#526b5e]">Question
              <input value={qaQuestion} onChange={(event) => { setQaQuestion(event.target.value); setQaApproved(false); }} maxLength={100} required className="mt-1.5 h-10 w-full rounded-xl border border-[#ded9cd] bg-white px-3 text-sm font-normal outline-none focus:ring-2 focus:ring-[#a8c1ae]" placeholder="Example: What is Supervisor AI's role?" />
            </label>
            <label className="text-xs font-bold text-[#526b5e]">Your checked answer
              <input value={qaAnswer} onChange={(event) => { setQaAnswer(event.target.value); setQaApproved(false); }} maxLength={100} required className="mt-1.5 h-10 w-full rounded-xl border border-[#ded9cd] bg-white px-3 text-sm font-normal outline-none focus:ring-2 focus:ring-[#a8c1ae]" placeholder="Short answer, up to the shared limit" />
            </label>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <label className="flex items-start gap-2 text-[10px] leading-4 text-[#68776d]">
              <input type="checkbox" checked={qaApproved} onChange={(event) => setQaApproved(event.target.checked)} className="mt-0.5 accent-[#286252]" />
              I wrote or checked this answer and approve saving it privately to my account.
            </label>
            <div className="flex items-center justify-between gap-3 sm:justify-end">
              <span className={`text-[10px] ${qaTextLength > 100 ? "font-bold text-[#a04c3b]" : "text-[#839087]"}`}>{qaTextLength}/100 characters</span>
              <button type="submit" disabled={qaBusy || !qaApproved || !qaQuestion.trim() || !qaAnswer.trim() || qaTextLength > 100 || qaChunks.length >= 100} className="inline-flex min-h-9 items-center justify-center gap-2 rounded-xl bg-[#286252] px-3.5 text-xs font-bold text-[#fbf7ec] disabled:cursor-not-allowed disabled:opacity-50" data-testid="button-save-owner-qa">
                <ShieldCheck size={14} />{qaBusy ? "Saving…" : "Approve and save"}
              </button>
            </div>
          </div>
        </form>
        {qaError && <p role="alert" className="mt-3 text-xs text-[#a04c3b]">{qaError}</p>}
        {qaSavedMessage && <p role="status" className="mt-3 text-xs text-[#3d7059]">{qaSavedMessage}</p>}
        {qaChunks.length > 0 && <ul className="mt-4 divide-y divide-[#ece8dd] rounded-xl border border-[#e8e3d8]">
          {qaChunks.map((chunk) => (
            <li key={chunk.id} className="flex items-start gap-3 p-3">
              <div className="min-w-0 flex-1">
                <p data-user-content="true" className="text-xs font-bold text-[#38594d]">{chunk.question}</p>
                <p data-user-content="true" className="mt-1 text-xs leading-5 text-[#718076]">{chunk.answer}</p>
              </div>
              <button type="button" onClick={() => void deleteOwnerQa(chunk.id)} disabled={qaBusy} aria-label={translateTemplate('Remove saved question: {question}', { question: chunk.question })} className="rounded-lg p-2 text-[#9a6550] hover:bg-[#f8eae2] disabled:opacity-50">
                <Trash2 size={14} />
              </button>
            </li>
          ))}
        </ul>}
      </section>
    </div>
  );
}
