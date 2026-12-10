import { useEffect, useMemo, useRef, useState } from "react";
import { useUser } from "@clerk/react";
import {
  useCreateInvoiceFollowupInvoice,
  useExtractInvoiceFollowupDocument,
  useGetBusinessWorkspace,
  useGetInvoiceFollowupSIESetting,
  getGetBusinessWorkspaceQueryKey,
  getGetInvoiceFollowupSIESettingQueryKey,
  type BusinessDailyReport,
  type BusinessManager,
  type InvoiceCreateInput,
  type InvoiceDocumentUpload,
  type InvoiceExtractedFields,
} from "@workspace/api-client-react";
import {
  Archive,
  ArrowLeft,
  Building2,
  CircleAlert,
  File,
  FileImage,
  FilePlus2,
  LoaderCircle,
  MessageSquareText,
  Paperclip,
  Phone,
  ReceiptText,
  Search,
  Send,
  ShieldCheck,
  Sparkles,
  UserRound,
  X,
} from "lucide-react";
import { CallExperiencePanel } from "./CallExperiencePanel";
import { localeTag, translateTemplate, useLocale } from "@/lib/locale";

type ContactKey =
  | "owner"
  | "boss"
  | "supervisor"
  | `department:${"finance" | "sales" | "hr" | "production" | "marketing" | "calling" | "scrap"}`
  | `manager:${number}`;
type ContactItem = {
  key: ContactKey;
  name: string;
  subtitle: string;
  type: "owner" | "ai" | "department" | "manager";
  phone?: string;
};
type InboxAttachment = {
  objectPath: string;
  fileName: string;
  contentType: string;
  fileSizeBytes: number;
};
type InboxMessage = {
  id: number;
  contactKey: string;
  sender: "owner";
  body: string;
  attachment: InboxAttachment | null;
  deliveryState: "saved_in_app";
  createdAt: string;
};
type AgentReview = {
  id: number;
  reportDate: string;
  question: string;
  supervisorSignal: "positive" | "negative" | "uncertain";
  supervisorSummary: string;
  recommendations: string[];
  sourceReportIds: number[];
  bossStatus: "not_needed" | "completed" | "budget_blocked" | "failed";
  bossSummary: string;
  bossQuestions: string[];
  createdAt: string;
};
type UploadUrlResponse = { uploadURL: string; objectPath: string };

const departmentContacts: ContactItem[] = [
  { key: "department:finance", name: "Finance", subtitle: "Department report", type: "department" },
  { key: "department:sales", name: "Sales", subtitle: "Department report", type: "department" },
  { key: "department:hr", name: "HR", subtitle: "Department report", type: "department" },
  { key: "department:production", name: "Production", subtitle: "Department report", type: "department" },
  { key: "department:marketing", name: "Marketing", subtitle: "Department report", type: "department" },
  { key: "department:calling", name: "Calling", subtitle: "Department report", type: "department" },
  { key: "department:scrap", name: "Scrap", subtitle: "Department report", type: "department" },
];
const acceptedTypes = ["image/jpeg", "image/png", "image/webp", "application/pdf"];
const maxAttachmentBytes = 5 * 1024 * 1024;

function apiError(payload: unknown, fallback: string) {
  if (payload && typeof payload === "object" && "error" in payload && typeof payload.error === "string") return payload.error;
  return fallback;
}

async function readJson(response: Response) {
  return response.json().catch(() => ({})) as Promise<Record<string, unknown>>;
}

function formatTime(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat(localeTag(), { hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" }).format(date);
}

function formatDate(value: string) {
  const date = new Date(`${value}T12:00:00`);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat(localeTag(), { day: "numeric", month: "short", timeZone: "Asia/Kolkata" }).format(date);
}

function roleKey(role: string) {
  return `department:${role}` as ContactKey;
}

function countWords(value: string) {
  return value.trim() ? value.trim().split(/\s+/u).length : 0;
}

function initials(name: string) {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join("").toUpperCase();
}

function Avatar({ contact, small = false }: { contact: ContactItem; small?: boolean }) {
  const icon = contact.type === "owner" ? <UserRound /> : contact.type === "department" ? <Building2 /> : <Sparkles />;
  return (
    <span className={`oi-avatar ${small ? "oi-avatar-small" : ""} oi-avatar-${contact.type}`} aria-hidden="true">
      {contact.type === "manager" ? initials(contact.name) : icon}
    </span>
  );
}

function StatusTag({ children, tone = "green" }: { children: React.ReactNode; tone?: "green" | "pink" | "muted" | "amber" }) {
  return <span className={`oi-tag oi-tag-${tone}`}>{children}</span>;
}

export default function OwnerInbox() {
  useLocale();
  const { user } = useUser();
  const aiSettingKey = [...getGetInvoiceFollowupSIESettingQueryKey(), user?.id ?? "signed-out"];
  const workspaceQuery = useGetBusinessWorkspace({ query: { queryKey: getGetBusinessWorkspaceQueryKey() } });
  const aiQuery = useGetInvoiceFollowupSIESetting({
    query: { queryKey: aiSettingKey },
  });
  const extractDocument = useExtractInvoiceFollowupDocument();
  const createInvoice = useCreateInvoiceFollowupInvoice();
  const workspace = workspaceQuery.data;
  const reports = workspace?.reports ?? [];
  const [activeKey, setActiveKey] = useState<ContactKey>("owner");
  const [messages, setMessages] = useState<InboxMessage[]>([]);
  const [messagesLoading, setMessagesLoading] = useState(true);
  const [messageError, setMessageError] = useState("");
  const [search, setSearch] = useState("");
  const [draft, setDraft] = useState("");
  const [mobileChatOpen, setMobileChatOpen] = useState(false);
  const [inboxView, setInboxView] = useState<"chat" | "calls">("chat");
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState("");
  const [attachment, setAttachment] = useState<File | null>(null);
  const [reviews, setReviews] = useState<AgentReview[]>([]);
  const [reviewsError, setReviewsError] = useState("");
  const [reviewQuestion, setReviewQuestion] = useState("Review this report");
  const [selectedReport, setSelectedReport] = useState<BusinessDailyReport | null>(null);
  const [reviewConfirm, setReviewConfirm] = useState(false);
  const [reviewBusy, setReviewBusy] = useState(false);
  const [reviewStatus, setReviewStatus] = useState("");
  const [reviewError, setReviewError] = useState("");
  const [scanFile, setScanFile] = useState<File | null>(null);
  const [extracted, setExtracted] = useState<InvoiceExtractedFields | null>(null);
  const [scanError, setScanError] = useState("");
  const [manualOpen, setManualOpen] = useState(false);
  const [invoiceBusy, setInvoiceBusy] = useState(false);
  const [invoiceStatus, setInvoiceStatus] = useState("");
  const [invoiceError, setInvoiceError] = useState("");
  const [invoiceFields, setInvoiceFields] = useState({
    customerName: "",
    customerPhone: "",
    invoiceNumber: "",
    invoiceDate: "",
    dueDate: "",
    taxableAmount: "",
    gstAmount: "",
    totalAmount: "",
    sourceText: "",
  });
  const attachInput = useRef<HTMLInputElement>(null);
  const scanInput = useRef<HTMLInputElement>(null);
  const scrollEnd = useRef<HTMLDivElement>(null);

  const contacts = useMemo<ContactItem[]>(() => {
    const owner: ContactItem = { key: "owner", name: "Owner", subtitle: "Private business desk", type: "owner" };
    const ai: ContactItem[] = [
      { key: "supervisor", name: "Supervisor AI", subtitle: "Gated report reviews", type: "ai" },
      { key: "boss", name: "Boss AI", subtitle: "Saved review escalations", type: "ai" },
    ];
    const managers = (workspace?.managers ?? []).filter((manager: BusinessManager) => manager.active).map((manager) => ({
      key: `manager:${manager.id}` as ContactKey,
      name: manager.name,
      subtitle: manager.phone ? `Manager · ${manager.phone}` : "Manager",
      type: "manager" as const,
      phone: manager.phone || undefined,
    }));
    return [owner, ...ai, ...departmentContacts, ...managers];
  }, [workspace?.managers]);
  const activeContact = contacts.find((item) => item.key === activeKey) ?? contacts[0];
  const aiSetting = aiQuery.data;
  const aiAvailable = Boolean(
    aiSetting?.enabled &&
    workspace?.settings.aiAnalysisEnabled &&
    aiSetting.apiKeyConfigured &&
    aiSetting.pinConfigured &&
    (aiSetting.callsRemainingToday ?? 0) > 0,
  );
  const today = workspace?.today ?? new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
  const currentReports = useMemo(
    () => reports.filter((report) => report.reportReceivedAt && report.reportText.trim()),
    [reports],
  );
  const draftWordCount = countWords(draft);
  const visibleContacts = useMemo(() => {
    const term = search.trim().toLowerCase();
    return contacts.filter((contact) => !term || `${contact.name} ${contact.subtitle}`.toLowerCase().includes(term));
  }, [contacts, search]);
  const contactReports = useMemo(() => {
    if (activeKey.startsWith("department:")) return currentReports.filter((report) => roleKey(report.managerRole) === activeKey);
    if (activeKey.startsWith("manager:")) return currentReports.filter((report) => report.managerId === Number(activeKey.split(":")[1]));
    return [];
  }, [activeKey, currentReports]);

  async function fetchConversation(contactKey: ContactKey) {
    setMessagesLoading(true);
    setMessageError("");
    try {
      const response = await fetch(`/api/business/inbox/messages?contactKey=${encodeURIComponent(contactKey)}`, {
        credentials: "same-origin",
      });
      const payload = await readJson(response);
      if (!response.ok) throw new Error(apiError(payload, "This conversation could not be loaded."));
      setMessages(Array.isArray(payload) ? payload as unknown as InboxMessage[] : []);
    } catch (error) {
      setMessages([]);
      setMessageError(error instanceof Error ? error.message : "This conversation could not be loaded.");
    } finally {
      setMessagesLoading(false);
    }
  }

  useEffect(() => {
    void fetchConversation(activeKey);
    // Conversation refresh is intentionally tied only to the selected contact.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeKey]);

  useEffect(() => {
    if (activeKey !== "supervisor" && activeKey !== "boss") return;
    const controller = new AbortController();
    setReviewsError("");
    setReviews([]);
    const reviewDate = selectedReport?.reportDate ?? today;
    void (async () => {
      try {
        const response = await fetch(`/api/business/supervisor-reviews?date=${encodeURIComponent(reviewDate)}`, {
          credentials: "same-origin",
          signal: controller.signal,
        });
        const payload = await readJson(response);
        if (!response.ok) throw new Error(apiError(payload, "Saved review history is unavailable."));
        if (!controller.signal.aborted) setReviews(Array.isArray(payload) ? payload as unknown as AgentReview[] : []);
      } catch (error) {
        if (!controller.signal.aborted) setReviewsError(error instanceof Error ? error.message : "Saved review history is unavailable.");
      }
    })();
    return () => controller.abort();
  }, [activeKey, selectedReport?.reportDate, today]);

  useEffect(() => {
    scrollEnd.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, messagesLoading, activeKey]);

  async function sendMessage(event: React.FormEvent) {
    event.preventDefault();
    if (sending || (!draft.trim() && !attachment)) return;
    setSending(true);
    setSendError("");
    try {
      let uploadedAttachment: InboxAttachment | undefined;
      if (attachment) {
        const response = await fetch("/api/business/inbox/attachments/request-url", {
          method: "POST",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            fileName: attachment.name,
            contentType: attachment.type,
            fileSizeBytes: attachment.size,
          }),
        });
        const uploadPayload = await readJson(response);
        if (!response.ok) throw new Error(apiError(uploadPayload, "A private upload link could not be created."));
        const upload = uploadPayload as unknown as UploadUrlResponse;
        const putResponse = await fetch(upload.uploadURL, {
          method: "PUT",
          headers: { "Content-Type": attachment.type },
          body: attachment,
        });
        if (!putResponse.ok) throw new Error("The attachment upload did not complete.");
        uploadedAttachment = {
          objectPath: upload.objectPath,
          fileName: attachment.name,
          contentType: attachment.type,
          fileSizeBytes: attachment.size,
        };
      }
      const response = await fetch("/api/business/inbox/messages", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contactKey: activeKey,
          body: draft.trim(),
          ...(uploadedAttachment ? { attachment: uploadedAttachment } : {}),
        }),
      });
      const payload = await readJson(response);
      if (!response.ok) throw new Error(apiError(payload, "Your in-app note could not be saved."));
      setDraft("");
      setAttachment(null);
      if (attachInput.current) attachInput.current.value = "";
      await fetchConversation(activeKey);
    } catch (error) {
      setSendError(error instanceof Error ? error.message : "Your in-app note could not be saved.");
    } finally {
      setSending(false);
    }
  }

  function validateFile(file: File) {
    if (!acceptedTypes.includes(file.type)) return "Choose a JPEG, PNG, WebP, or PDF file.";
    if (file.size < 1 || file.size > maxAttachmentBytes) return "Attachments must be 5 MB or smaller.";
    return "";
  }

  async function scanReceipt() {
    if (!scanFile) return;
    const invalid = validateFile(scanFile);
    if (invalid) {
      setScanError(invalid);
      return;
    }
    if (!aiAvailable) {
      setScanError("Invoice reading is unavailable while AI is off or not configured. You can enter the invoice manually.");
      return;
    }
    setScanError("");
    setInvoiceStatus("");
    try {
      const base64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onerror = () => reject(new Error("This file could not be read."));
        reader.onload = () => {
          const result = String(reader.result ?? "");
          resolve(result.includes(",") ? result.slice(result.indexOf(",") + 1) : result);
        };
        reader.readAsDataURL(scanFile);
      });
      const result = await extractDocument.mutateAsync({
        data: { contentType: scanFile.type as InvoiceDocumentUpload["contentType"], base64 },
      });
      setExtracted(result.fields);
      setInvoiceFields({
        customerName: result.fields.customerName ?? "",
        customerPhone: result.fields.customerPhone ?? "",
        invoiceNumber: result.fields.invoiceNumber ?? "",
        invoiceDate: result.fields.invoiceDate ?? "",
        dueDate: result.fields.dueDate ?? "",
        taxableAmount: result.fields.taxableAmount == null ? "" : String(result.fields.taxableAmount),
        gstAmount: result.fields.gstAmount == null ? "" : String(result.fields.gstAmount),
        totalAmount: result.fields.totalAmount == null ? "" : String(result.fields.totalAmount),
        sourceText: result.fields.sourceText ?? "",
      });
      setManualOpen(true);
      setInvoiceStatus("Review every extracted field. Nothing is saved until you confirm.");
    } catch (error) {
      setScanError(error instanceof Error ? error.message : "Receipt reading failed. You can enter the invoice manually.");
    }
  }

  async function saveInvoice(event: React.FormEvent) {
    event.preventDefault();
    if (!invoiceFields.customerName.trim()) {
      setInvoiceError("Enter a customer name before saving the draft.");
      return;
    }
    setInvoiceBusy(true);
    setInvoiceError("");
    setInvoiceStatus("");
    try {
      const input: InvoiceCreateInput = {
        customerName: invoiceFields.customerName.trim(),
        sourceChannel: extracted ? "paper" : "manual",
        ...(invoiceFields.customerPhone.trim() ? { customerPhone: invoiceFields.customerPhone.trim() } : {}),
        ...(invoiceFields.invoiceNumber.trim() ? { invoiceNumber: invoiceFields.invoiceNumber.trim() } : {}),
        ...(invoiceFields.invoiceDate ? { invoiceDate: invoiceFields.invoiceDate } : {}),
        ...(invoiceFields.dueDate ? { dueDate: invoiceFields.dueDate } : {}),
        ...(invoiceFields.taxableAmount !== "" ? { taxableAmount: Number(invoiceFields.taxableAmount) } : {}),
        ...(invoiceFields.gstAmount !== "" ? { gstAmount: Number(invoiceFields.gstAmount) } : {}),
        ...(invoiceFields.totalAmount !== "" ? { totalAmount: Number(invoiceFields.totalAmount) } : {}),
        ...(invoiceFields.sourceText.trim() ? { sourceText: invoiceFields.sourceText.trim() } : {}),
      };
      await createInvoice.mutateAsync({ data: input });
      setManualOpen(false);
      setExtracted(null);
      setScanFile(null);
      if (scanInput.current) scanInput.current.value = "";
      setInvoiceStatus("Draft saved for owner review.");
    } catch (error) {
      setInvoiceError(error instanceof Error ? error.message : "The invoice draft could not be saved.");
    } finally {
      setInvoiceBusy(false);
    }
  }

  async function runReview(event: React.FormEvent) {
    event.preventDefault();
    if (!selectedReport || !reviewConfirm || reviewBusy) return;
    setReviewBusy(true);
    setReviewError("");
    setReviewStatus("");
    try {
      const response = await fetch("/api/business/supervisor-review", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          reportDate: selectedReport.reportDate,
          question: reviewQuestion.trim() || "Review report",
          reportIds: [selectedReport.id],
          confirmReviewed: true,
        }),
      });
      const payload = await readJson(response);
      if (!response.ok) throw new Error(apiError(payload, "The gated report review could not be completed."));
      setReviews((existing) => [payload as unknown as AgentReview, ...existing.filter((review) => review.id !== (payload as AgentReview).id)]);
      setReviewConfirm(false);
      setSelectedReport(null);
      setReviewStatus("Review completed and saved. No external message was sent.");
    } catch (error) {
      setReviewError(error instanceof Error ? error.message : "The gated report review could not be completed.");
    } finally {
      setReviewBusy(false);
    }
  }

  const departmentContact = activeContact.type === "department" || activeContact.type === "manager";
  const showReviewPanel = activeKey === "supervisor" || activeKey === "boss";
  const reportsForReview = currentReports;
  const reviewHistory = activeKey === "boss"
    ? reviews.filter((review) => review.bossStatus !== "not_needed")
    : reviews;

  return (
    <main className={`owner-inbox ${mobileChatOpen ? "oi-show-chat" : ""}`} data-testid="owner-inbox">
      <style>{`
        .owner-inbox{--oi-bg:#101613;--oi-panel:#18211d;--oi-raised:#202a25;--oi-border:#334039;--oi-text:#edf4ef;--oi-muted:#9aa9a0;--oi-green:#36ca7b;--oi-green-deep:#173d2b;--oi-pink:#f2a9c6;--oi-pink-bg:#462c39;--oi-amber:#e5bd75;display:grid;grid-template-columns:330px minmax(0,1fr);height:min(820px,calc(100dvh - 260px));min-height:520px;overflow:hidden;border:1px solid #344039;border-radius:22px;background:var(--oi-bg);color:var(--oi-text);font-family:ui-sans-serif,system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;box-shadow:0 24px 70px #07100b66}
        .owner-inbox *{box-sizing:border-box}.oi-sidebar{display:flex;min-width:0;flex-direction:column;border-right:1px solid var(--oi-border);background:#151c18}.oi-sidebar-head{padding:23px 20px 15px}.oi-brand-row{display:flex;align-items:center;gap:12px}.oi-mark{display:grid;width:42px;height:42px;place-items:center;border-radius:14px;background:#174a32;color:#65df98}.oi-brand{font-size:16px;font-weight:780;letter-spacing:-.04em}.oi-kicker{margin-top:3px;color:#8fa096;font-size:10px;letter-spacing:.11em;text-transform:uppercase}.oi-search{position:relative;margin-top:18px}.oi-search svg{position:absolute;left:12px;top:11px;color:#809087}.oi-search input{width:100%;height:39px;border:1px solid #344039;border-radius:12px;background:#202823;padding:0 12px 0 37px;color:var(--oi-text);font:inherit;font-size:12px;outline:none}.oi-search input:focus,.oi-compose textarea:focus,.oi-review-form textarea:focus,.oi-field input:focus{border-color:#55ba7d;box-shadow:0 0 0 3px #39c97925}.oi-label{padding:13px 20px 7px;color:#7f9085;font-size:9px;font-weight:750;letter-spacing:.15em;text-transform:uppercase}.oi-contact-list{overflow:auto;padding:0 9px 14px}.oi-contact{display:flex;width:100%;align-items:center;gap:11px;border:0;border-radius:13px;background:transparent;padding:11px;text-align:left;color:inherit;cursor:pointer}.oi-contact:hover{background:#222c26}.oi-contact[aria-current=true]{background:#26362d;box-shadow:inset 3px 0 #39ca7b}.oi-avatar{display:grid;width:42px;height:42px;flex:none;place-items:center;border:1px solid #425046;border-radius:15px;background:#242e28;color:#bac8be;font-size:12px;font-weight:800}.oi-avatar svg{width:18px;height:18px}.oi-avatar-small{width:38px;height:38px;border-radius:14px}.oi-avatar-owner{background:#16482f;border-color:#2c7850;color:#75e29d}.oi-avatar-ai{background:#44303c;border-color:#75495d;color:#f4bed1}.oi-avatar-department{background:#27332d;color:#a6c4ae}.oi-avatar-manager{background:#29383a;color:#b9d8d0}.oi-contact-meta{min-width:0;flex:1}.oi-contact-name{overflow:hidden;color:#e8eee9;font-size:12px;font-weight:720;text-overflow:ellipsis;white-space:nowrap}.oi-contact-sub{overflow:hidden;margin-top:4px;color:#90a096;font-size:10px;text-overflow:ellipsis;white-space:nowrap}.oi-contact-right{display:flex;flex-direction:column;align-items:flex-end;gap:6px}.oi-unread{width:7px;height:7px;border-radius:50%;background:var(--oi-pink);box-shadow:0 0 0 3px #f2a9c615}.oi-side-foot{margin-top:auto;border-top:1px solid #2c3730;padding:13px 17px;color:#9ca99f;font-size:10px;line-height:1.5}.oi-lock{display:flex;align-items:center;gap:7px;color:#b6c5bb}.oi-lock svg{color:#70d993}
        .oi-main{display:flex;min-width:0;flex-direction:column;background:radial-gradient(ellipse at 85% 0%,#253229 0%,transparent 45%),#111814}.oi-chat-head{display:flex;min-height:72px;align-items:center;gap:12px;border-bottom:1px solid #303c34;background:#17201b;padding:12px 20px}.oi-chat-info{min-width:0;flex:1}.oi-chat-title{font-size:14px;font-weight:760;letter-spacing:-.02em}.oi-chat-sub{margin-top:4px;color:#91a197;font-size:10px}.oi-head-actions{display:flex;align-items:center;gap:8px}.oi-quiet-btn,.oi-back{display:grid;width:36px;height:36px;place-items:center;border:1px solid #354139;border-radius:12px;background:#202923;color:#b7c6bc;cursor:pointer}.oi-quiet-btn:hover,.oi-back:hover{background:#2a362e;color:#eaf4ed}.oi-quiet-btn svg,.oi-back svg{width:16px;height:16px}.oi-head-btn{display:inline-flex;min-height:36px;align-items:center;gap:7px;border:1px solid #376246;border-radius:11px;background:#183b29;padding:0 12px;color:#8be4aa;font-size:10px;font-weight:750;cursor:pointer}.oi-head-btn:hover{background:#204c34}.oi-back{display:none}.oi-chat-scroll{display:flex;min-height:0;flex:1;flex-direction:column;overflow:auto;padding:19px clamp(14px,4vw,34px)}.oi-day{align-self:center;margin:2px 0 17px;border:1px solid #354139;border-radius:999px;background:#202923;padding:6px 11px;color:#9ba99f;font-size:9px;letter-spacing:.04em}.oi-message{max-width:min(630px,90%);margin:0 0 11px;border:1px solid #354139;border-radius:5px 15px 15px 15px;background:#202923;padding:11px 13px;color:#e2ebe4;font-size:12px;line-height:1.55;white-space:pre-wrap;overflow-wrap:anywhere}.oi-message-owner{align-self:flex-end;border-color:#285b3b;border-radius:15px 5px 15px 15px;background:#183b28}.oi-message-time{display:flex;justify-content:flex-end;margin-top:5px;color:#91a197;font-size:9px}.oi-attachment{display:inline-flex;align-items:center;gap:8px;margin-top:7px;border:1px solid #45534a;border-radius:9px;padding:8px;color:#c5d5ca;font-size:10px;text-decoration:none}.oi-attachment svg{width:15px}.oi-saved-note{display:flex;align-items:center;gap:7px;margin:2px auto 15px;border:1px solid #624357;border-radius:10px;background:#2e2029;padding:8px 12px;color:#e7aec5;font-size:9px;line-height:1.45;text-align:center}.oi-report-card{width:min(680px,100%);margin:0 0 13px;border:1px solid #405044;border-radius:15px;background:#1b2620;padding:14px}.oi-report-top{display:flex;align-items:flex-start;justify-content:space-between;gap:12px}.oi-report-title{font-size:12px;font-weight:750}.oi-report-meta{margin-top:4px;color:#9caaa0;font-size:10px}.oi-report-body{margin:12px 0 0;color:#d5e0d8;font-size:12px;line-height:1.65;white-space:pre-wrap;overflow-wrap:anywhere}.oi-report-actions{display:flex;flex-wrap:wrap;gap:8px;margin-top:13px}.oi-small-action{display:inline-flex;min-height:32px;align-items:center;gap:6px;border:1px solid #496050;border-radius:9px;background:#24332a;padding:0 10px;color:#b9eac8;font-size:10px;font-weight:700;cursor:pointer}.oi-small-action:hover{background:#2a4333}.oi-review-card{width:min(680px,100%);margin:0 0 12px;border:1px solid #584553;border-radius:14px;background:#292129;padding:13px}.oi-review-heading{display:flex;align-items:center;gap:8px;color:#f0c0d2;font-size:11px;font-weight:750}.oi-review-text{margin-top:9px;color:#e7dfe4;font-size:11px;line-height:1.55;white-space:pre-wrap}.oi-review-rec{margin:8px 0 0;padding-left:17px;color:#c4b9c1;font-size:10px;line-height:1.6}.oi-empty{display:grid;flex:1;align-content:center;justify-items:center;padding:28px;text-align:center}.oi-empty-icon{display:grid;width:53px;height:53px;place-items:center;border:1px solid #3c4b41;border-radius:18px;background:#202a24;color:#75d696}.oi-empty-icon svg{width:22px}.oi-empty h3{margin:14px 0 6px;font-size:14px}.oi-empty p{max-width:330px;margin:0;color:#91a096;font-size:11px;line-height:1.6}.oi-loading{display:flex;flex:1;flex-direction:column;justify-content:center;gap:12px}.oi-skeleton{height:51px;border-radius:12px;background:linear-gradient(90deg,#202923,#2b352e,#202923);background-size:200% 100%;animation:oi-shimmer 1.3s ease-in-out infinite}@keyframes oi-shimmer{to{background-position:-200% 0}}.oi-error{margin:12px;border:1px solid #754a53;border-radius:12px;background:#38232a;padding:11px;color:#f0bdc7;font-size:11px}.oi-error button{margin-left:8px;border:0;background:transparent;color:#ffd6df;text-decoration:underline;cursor:pointer}.oi-compose-wrap{border-top:1px solid #303c34;background:#17201b;padding:11px 17px 12px}.oi-compose-hint{display:flex;align-items:center;gap:6px;margin:0 0 8px;color:#e2a9c2;font-size:9px}.oi-compose{display:flex;align-items:flex-end;gap:9px}.oi-compose textarea{min-height:42px;max-height:120px;flex:1;resize:vertical;border:1px solid #37443c;border-radius:13px;background:#202923;padding:11px 13px;color:var(--oi-text);font:inherit;font-size:12px;outline:none}.oi-send{display:grid;width:43px;height:43px;flex:none;place-items:center;border:0;border-radius:13px;background:#1c854d;color:white;cursor:pointer}.oi-send:hover{background:#27a560}.oi-send:disabled{opacity:.42;cursor:not-allowed}.oi-send svg{width:17px}.oi-compose-tools{display:flex;align-items:center;gap:8px;padding:8px 0 0 2px}.oi-tool{display:inline-flex;align-items:center;gap:5px;border:0;background:transparent;padding:3px;color:#aab9ae;font-size:9px;cursor:pointer}.oi-tool:hover{color:#fff}.oi-tool svg{width:14px;height:14px}.oi-file-chip{display:inline-flex;align-items:center;gap:6px;border-radius:999px;background:#2a3830;padding:5px 8px;color:#d4e0d7;font-size:9px}.oi-file-chip button{display:grid;width:15px;height:15px;place-items:center;border:0;background:transparent;color:#f0bad0;cursor:pointer}.oi-inline-status{margin:7px 0 0;color:#90dca6;font-size:10px}.oi-panel-intro{display:flex;max-width:680px;align-items:flex-start;gap:10px;margin:1px 0 16px;border:1px solid #624357;border-radius:13px;background:#2b2028;padding:12px;color:#d8b9c7;font-size:10px;line-height:1.5}.oi-panel-intro svg{flex:none;color:#efa9c4}.oi-review-form{width:min(680px,100%);margin-top:auto;border:1px solid #3a4740;border-radius:14px;background:#18221c;padding:13px}.oi-review-form label{display:block;color:#c3d0c6;font-size:10px;font-weight:700}.oi-review-form textarea{width:100%;min-height:61px;margin-top:7px;resize:vertical;border:1px solid #39463e;border-radius:10px;background:#202923;padding:9px 10px;color:#edf4ef;font:inherit;font-size:11px;outline:none}.oi-checkline{display:flex!important;align-items:flex-start;gap:8px;margin-top:10px;font-weight:500!important;line-height:1.45}.oi-checkline input{accent-color:#39c979}.oi-review-form .oi-small-action{margin-top:10px}.oi-tag{display:inline-flex;align-items:center;gap:5px;border:1px solid;border-radius:999px;padding:4px 8px;font-size:9px;font-weight:750;white-space:nowrap}.oi-tag-green{border-color:#356848;background:#183b29;color:#8ce3a7}.oi-tag-pink{border-color:#6d475a;background:#3a2632;color:#f1b4cc}.oi-tag-muted{border-color:#414b44;background:#252d28;color:#aeb9b1}.oi-tag-amber{border-color:#63553d;background:#342e21;color:#eacb8d}.oi-modal-backdrop{position:fixed;z-index:1000;inset:0;display:grid;place-items:center;background:#080d0bd9;padding:16px}.oi-modal{width:min(650px,100%);max-height:min(90dvh,850px);overflow:auto;border:1px solid #445148;border-radius:20px;background:#18211d;padding:18px;box-shadow:0 25px 90px #0009}.oi-modal-head{display:flex;align-items:flex-start;justify-content:space-between;gap:15px}.oi-modal-title{font-size:16px;font-weight:780}.oi-modal-sub{margin-top:5px;color:#9baaa0;font-size:10px;line-height:1.5}.oi-fields{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:11px;margin-top:17px}.oi-field{display:grid;gap:6px;color:#b8c5bc;font-size:10px;font-weight:700}.oi-field input{height:39px;min-width:0;border:1px solid #39463e;border-radius:10px;background:#202923;padding:0 10px;color:#f0f5f1;font:inherit;font-size:11px;outline:none}.oi-field-wide{grid-column:1/-1}.oi-modal-actions{display:flex;justify-content:flex-end;gap:8px;margin-top:17px;border-top:1px solid #354139;padding-top:13px}.oi-primary,.oi-secondary{min-height:38px;border-radius:10px;padding:0 13px;font-size:10px;font-weight:750;cursor:pointer}.oi-primary{border:1px solid #368653;background:#217346;color:#effff3}.oi-primary:hover{background:#2a8c55}.oi-secondary{border:1px solid #465148;background:#242d27;color:#cfdbd1}.oi-primary:disabled{opacity:.45;cursor:not-allowed}.oi-modal-note{margin-top:12px;border:1px solid #4c5b4e;border-radius:10px;background:#202b23;padding:9px;color:#b7d6bf;font-size:10px}.oi-mobile-backdrop{display:none}
        @media(max-width:720px){.owner-inbox{position:relative;display:block;height:min(760px,calc(100dvh - 230px));min-height:500px;border-radius:18px}.oi-sidebar{height:100%;border-right:0}.oi-main{position:absolute;inset:0;display:none}.owner-inbox.oi-show-chat .oi-sidebar{display:none}.owner-inbox.oi-show-chat .oi-main{display:flex}.oi-chat-head{min-height:66px;padding:10px 13px}.oi-back{display:grid}.oi-chat-scroll{padding:14px 12px}.oi-compose-wrap{padding:10px 11px calc(11px + env(safe-area-inset-bottom))}.oi-sidebar-head{padding:18px 15px 12px}.oi-label{padding-left:16px}.oi-contact-list{padding:0 7px 12px}.oi-head-btn .oi-head-label{display:none}.oi-fields{grid-template-columns:1fr}.oi-field-wide{grid-column:auto}.oi-modal{padding:15px}.oi-side-foot{padding-bottom:calc(13px + env(safe-area-inset-bottom))}}
        @media(prefers-reduced-motion:reduce){.oi-skeleton{animation:none}}
      `}</style>
      <style>{`
        .oi-view-switch{display:inline-flex;align-items:center;gap:3px;border:1px solid #39473e;border-radius:11px;background:#111814;padding:3px}
        .oi-view-switch button{display:inline-flex;min-height:30px;align-items:center;gap:6px;border:0;border-radius:8px;background:transparent;padding:0 9px;color:#9eaca2;font:inherit;font-size:10px;font-weight:750;cursor:pointer}
        .oi-view-switch button[aria-pressed=true]{background:#2b3d31;color:#a7e8b7;box-shadow:inset 0 0 0 1px #46694d}
        .oi-view-switch button:focus-visible{outline:2px solid #75d99a;outline-offset:2px}
        @media(max-width:720px){.oi-view-switch button{padding-inline:7px}.oi-head-actions{gap:5px}.oi-chat-head{gap:8px;padding-inline:9px}}
      `}</style>

      <aside className="oi-sidebar" aria-label="Inbox conversations">
        <div className="oi-sidebar-head">
          <div className="oi-brand-row">
            <span className="oi-mark"><MessageSquareText size={19} /></span>
            <div><div className="oi-brand">Ai-Money-Maker</div><div className="oi-kicker">Owner business desk</div></div>
          </div>
          <label className="oi-search">
            <Search size={15} aria-hidden="true" />
            <input aria-label="Search inbox contacts" placeholder="Search contacts" value={search} onChange={(event) => setSearch(event.target.value)} data-testid="input-inbox-search" />
          </label>
        </div>
        <div className="oi-label">Your workspace</div>
        <nav className="oi-contact-list" aria-label="Contacts">
          {workspaceQuery.isLoading ? (
            <div className="oi-loading" aria-label="Loading contacts"><div className="oi-skeleton" /><div className="oi-skeleton" /><div className="oi-skeleton" /></div>
          ) : workspaceQuery.isError ? (
            <div className="oi-error" role="alert">Workspace contacts could not be loaded.<button type="button" onClick={() => void workspaceQuery.refetch()}>Retry</button></div>
          ) : visibleContacts.map((contact) => {
            const relatedReports = contact.key.startsWith("department:")
              ? currentReports.filter((report) => roleKey(report.managerRole) === contact.key)
              : contact.key.startsWith("manager:")
                ? currentReports.filter((report) => report.managerId === Number(contact.key.split(":")[1]))
                : [];
            const needsReview = relatedReports.some((report) =>
              report.financialSignal === "needs_review" ||
              report.financialSignal === "insufficient_data" ||
              !report.summary,
            );
            const clearReport = relatedReports.length > 0 &&
              !needsReview &&
              relatedReports.every((report) => report.financialSignal === "clear");
            const lastMessage = contact.key === activeKey ? messages[messages.length - 1] : undefined;
            return (
              <button key={contact.key} type="button" className="oi-contact" aria-current={activeKey === contact.key} onClick={() => { setActiveKey(contact.key); setMobileChatOpen(true); }} data-testid={`inbox-contact-${contact.key.replace(/[:]/g, "-")}`}>
                <Avatar contact={contact} />
                <span className="oi-contact-meta">
                  <span className="oi-contact-name">{contact.name}</span>
                  <span className="oi-contact-sub">{lastMessage?.body || contact.subtitle}</span>
                </span>
                <span className="oi-contact-right">
                  {needsReview && <StatusTag tone="pink">Review</StatusTag>}
                  {clearReport && <StatusTag tone="green">Clear</StatusTag>}
                </span>
              </button>
            );
          })}
          {!workspaceQuery.isLoading && !workspaceQuery.isError && visibleContacts.length === 0 && <div className="oi-empty"><div className="oi-empty-icon"><Search /></div><h3>No matches</h3><p>Try another contact name or department.</p></div>}
        </nav>
        <div className="oi-side-foot"><div className="oi-lock"><ShieldCheck size={13} />Private owner inbox</div><div style={{ marginTop: 5 }}>Notes stay in this app. They do not notify employees.</div></div>
      </aside>

      <section className="oi-main" aria-label={translateTemplate('Inbox for {name}', { name: activeContact.name })}>
        <header className="oi-chat-head">
          <button type="button" className="oi-back" aria-label="Back to conversations" onClick={() => setMobileChatOpen(false)}><ArrowLeft /></button>
          <Avatar contact={activeContact} small />
          <div className="oi-chat-info">
            <div className="oi-chat-title">{activeContact.name}</div>
            <div className="oi-chat-sub">
              {activeContact.phone ? `Stored manager number · ${activeContact.phone}` : activeContact.subtitle}
              {activeContact.type === "ai" && " · gated, owner-triggered only"}
            </div>
          </div>
          <div className="oi-head-actions">
            <div className="oi-view-switch" role="group" aria-label="Inbox view">
              <button type="button" aria-pressed={inboxView === "chat"} onClick={() => setInboxView("chat")} data-testid="tab-inbox-chat"><MessageSquareText size={14} />Chat</button>
              <button type="button" aria-pressed={inboxView === "calls"} onClick={() => setInboxView("calls")} data-testid="tab-inbox-calls"><Phone size={14} />Calls</button>
            </div>
            {activeKey === "owner" && (
              <>
                <button type="button" className="oi-head-btn" onClick={() => { setExtracted(null); setScanError(""); scanInput.current?.click(); }} data-testid="button-scan-receipt">
                  <ReceiptText size={14} /><span className="oi-head-label">Scan receipt</span>
                </button>
                <button type="button" className="oi-quiet-btn" aria-label="Create a manual invoice draft" title="Manual invoice draft" onClick={() => { setInvoiceFields({ customerName: "", customerPhone: "", invoiceNumber: "", invoiceDate: "", dueDate: "", taxableAmount: "", gstAmount: "", totalAmount: "", sourceText: "" }); setExtracted(null); setManualOpen(true); setInvoiceError(""); }} data-testid="button-manual-invoice"><FilePlus2 /></button>
              </>
            )}
            {activeKey !== "owner" && <span className="oi-tag oi-tag-muted"><Archive size={11} />In-app only</span>}
          </div>
        </header>

        {inboxView === "calls" ? (
          <CallExperiencePanel key={`${activeKey}-${activeContact.phone ?? ""}`} contactName={activeContact.name} phone={activeContact.phone} />
        ) : (
        <>
        <div className="oi-chat-scroll" key={activeKey} data-testid="inbox-conversation">
          <div className="oi-day">{activeKey === "owner" ? "PRIVATE OWNER DESK" : formatDate(today)}</div>
          {messageError && <div className="oi-error" role="alert">{messageError}<button type="button" onClick={() => void fetchConversation(activeKey)}>Retry</button></div>}
          {messagesLoading ? <div className="oi-loading" aria-label="Loading conversation"><div className="oi-skeleton" /><div className="oi-skeleton" /><div className="oi-skeleton" /></div> : (
            <>
              {messages.map((message) => (
                <article className="oi-message oi-message-owner" key={message.id} data-testid={`inbox-message-${message.id}`}>
                  {message.body && <div data-user-content="true">{message.body}</div>}
                  {message.attachment && <a className="oi-attachment" href={`/api/business/inbox/attachments/${message.id}`} target="_blank" rel="noreferrer" data-testid={`inbox-attachment-${message.id}`}>
                    {message.attachment.contentType === "application/pdf" ? <File /> : <FileImage />}
                    <span>{message.attachment.fileName}</span><span>Open saved file</span>
                  </a>}
                  <span className="oi-message-time">{formatTime(message.createdAt)} · {message.deliveryState === "saved_in_app" ? "Saved in app" : "Status unavailable"}</span>
                </article>
              ))}
            </>
          )}

          {departmentContact && (
            <>
              <div className="oi-saved-note"><ShieldCheck size={13} />Owner notes are saved in this app only. No employee is notified.</div>
              {contactReports.map((report) => (
                <article className="oi-report-card" key={`${report.id}-${report.updatedAt}`} data-testid={`department-report-${report.id}`}>
                  <div className="oi-report-top">
                    <div><div className="oi-report-title">Received department report</div><div className="oi-report-meta">{report.managerName} · {report.managerPhone || "No stored phone"} · received {report.reportReceivedAt ? formatTime(report.reportReceivedAt) : ""}</div></div>
                    <StatusTag tone={report.financialSignal === "clear" ? "green" : report.financialSignal === "needs_review" ? "pink" : report.financialSignal === "insufficient_data" ? "amber" : "muted"}>
                      {report.financialSignal === "clear" ? "Clear" : report.financialSignal === "needs_review" ? "Needs review" : report.financialSignal === "insufficient_data" ? "Not enough data" : report.summary ? "Analyzed" : "Received"}
                    </StatusTag>
                  </div>
                  <div data-user-content="true" className="oi-report-body">{report.reportText}</div>
                  {(report.summary || report.ownerNote) && <div className="oi-report-meta" style={{ marginTop: 10 }}>
                    {report.summary && <div><strong>Saved report summary:</strong> <span data-user-content="true">{report.summary}</span></div>}
                    {report.ownerNote && <div style={{ marginTop: 5 }}><strong>Owner note:</strong> <span data-user-content="true">{report.ownerNote}</span></div>}
                  </div>}
                  {report.financialReason && <div className="oi-report-meta" style={{ marginTop: 8 }}><strong>Signal reason:</strong> <span data-user-content="true">{report.financialReason}</span></div>}
                  {report.financialSignal && <div className="oi-report-meta" style={{ marginTop: 8 }}>Report signal: <StatusTag tone={report.financialSignal === "needs_review" ? "pink" : report.financialSignal === "insufficient_data" ? "amber" : "muted"}>{report.financialSignal.replaceAll("_", " ")}</StatusTag></div>}
                </article>
              ))}
              {contactReports.length === 0 && <div className="oi-empty"><div className="oi-empty-icon"><Building2 /></div><h3>No received reports</h3><p>When a real report is received from this department, it will appear here with its report date and source.</p></div>}
            </>
          )}

          {showReviewPanel && (
            <>
              <div className="oi-panel-intro"><ShieldCheck size={15} /><span>Only saved review results appear here. A new AI review runs only after you select a received report and explicitly submit the gated review form below.</span></div>
              {reviewsError && <div className="oi-error" role="alert">{reviewsError}</div>}
              {reviewStatus && <p className="oi-inline-status" role="status">{reviewStatus}</p>}
              {reviewHistory.map((review) => (
                <article className="oi-review-card" key={review.id} data-testid={`saved-review-${review.id}`}>
                  <div className="oi-review-heading"><Sparkles size={14} />Saved {activeKey === "boss" ? "Boss" : "Supervisor"} review <StatusTag tone={activeKey === "boss"
                    ? review.bossStatus === "failed" || review.bossStatus === "budget_blocked" ? "pink" : "green"
                    : review.supervisorSignal === "negative" ? "pink" : review.supervisorSignal === "uncertain" ? "amber" : "green"}>
                    {activeKey === "boss"
                      ? review.bossStatus === "failed" || review.bossStatus === "budget_blocked" ? "Attention" : "Reviewed"
                      : review.supervisorSignal === "negative" ? "Attention" : review.supervisorSignal === "uncertain" ? "Uncertain" : "Reviewed"}
                  </StatusTag></div>
                  <div className="oi-review-text"><strong>Question:</strong> <span data-user-content="true">{review.question}</span><br /><span data-user-content="true">{activeKey === "boss" ? review.bossSummary || (review.bossStatus === "budget_blocked" ? "Boss review was blocked by available quota." : "No Boss summary was saved.") : review.supervisorSummary}</span></div>
                  {review.recommendations?.length > 0 && activeKey === "supervisor" && <ul className="oi-review-rec" data-user-content="true">{review.recommendations.map((item, index) => <li key={`${review.id}-${index}`}>{item}</li>)}</ul>}
                  {review.bossQuestions?.length > 0 && activeKey === "boss" && <ul className="oi-review-rec" data-user-content="true">{review.bossQuestions.map((item, index) => <li key={`${review.id}-boss-${index}`}>{item}</li>)}</ul>}
                  <div className="oi-report-meta" style={{ marginTop: 9 }}>Saved {formatTime(review.createdAt)} · source report {review.sourceReportIds.join(", ") || "not recorded"}</div>
                </article>
              ))}
              {!reviewsError && reviewHistory.length === 0 && <div className="oi-empty" style={{ flex: "0 0 auto", padding: "18px 10px" }}><div className="oi-empty-icon"><Sparkles /></div><h3>No saved reviews for today</h3><p>Nothing is generated on inbox load. Choose a received report below to start a review.</p></div>}
              <form className="oi-review-form" onSubmit={(event) => void runReview(event)} data-testid="form-supervisor-review">
                <label>Choose a received report
                  <select value={selectedReport?.id ?? ""} onChange={(event) => { const selected = reportsForReview.find((report) => report.id === Number(event.target.value)) ?? null; setSelectedReport(selected); setReviewConfirm(false); setReviewError(""); }} data-testid="select-review-report">
                    <option value="">Select a real received report</option>
                    {reportsForReview.map((report) => <option key={report.id} value={report.id}>{report.managerName} · {report.reportDate} · report {report.id}</option>)}
                  </select>
                </label>
                {selectedReport && <article className="oi-report-card" style={{ width: "100%", marginTop: 10 }} data-testid="selected-review-report">
                  <div className="oi-report-title">Selected report · {selectedReport.managerName} · {selectedReport.reportDate}</div>
                  <div className="oi-report-body">{selectedReport.reportText}</div>
                </article>}
                <label style={{ display: "block", marginTop: 10 }}>Review question
                  <textarea value={reviewQuestion} maxLength={20} onChange={(event) => setReviewQuestion(event.target.value)} data-testid="input-review-question" />
                </label>
                {selectedReport && <label className="oi-checkline"><input type="checkbox" checked={reviewConfirm} onChange={(event) => setReviewConfirm(event.target.checked)} />I have read the selected report and want to submit this gated review.</label>}
                {!aiAvailable && <div className="oi-report-meta" style={{ marginTop: 8 }}>AI is {aiQuery.isLoading ? "checking" : aiQuery.isError ? "unavailable" : "off or not ready"}. Review submission is disabled; saved history remains visible.</div>}
                {reviewError && <p className="oi-error" role="alert">{reviewError}</p>}
                <button type="submit" disabled={!selectedReport || !reviewConfirm || reviewBusy || !aiAvailable} className="oi-small-action" data-testid="button-submit-supervisor-review">
                  {reviewBusy ? <LoaderCircle size={13} /> : <Sparkles size={13} />}{reviewBusy ? "Reviewing…" : "Submit gated review"}
                </button>
              </form>
            </>
          )}

      {activeKey === "owner" && messages.length === 0 && !messagesLoading && !messageError && (
            <div className="oi-empty"><div className="oi-empty-icon"><MessageSquareText /></div><h3>Your private business desk</h3><p>Keep owner-authored notes here, or use the receipt tools to create an invoice draft for your review. Notes are saved in this app only.</p></div>
          )}
          <div ref={scrollEnd} />
        </div>

        <div className="oi-compose-wrap">
          {activeContact.type === "department" && <p className="oi-compose-hint"><CircleAlert size={12} />Saved in this app only. No employee is notified.</p>}
          {activeContact.type === "manager" && <p className="oi-compose-hint"><CircleAlert size={12} />Private owner note for this manager record; not delivered to their stored phone.</p>}
          {activeContact.type === "ai" && <p className="oi-compose-hint"><CircleAlert size={12} />This is not a live chat. No automatic AI answer or external message is sent.</p>}
          <form className="oi-compose" onSubmit={(event) => void sendMessage(event)}>
            <textarea aria-label={translateTemplate('Write a private note for {name}', { name: activeContact.name })} value={draft} onChange={(event) => setDraft(event.target.value)} maxLength={2000} placeholder={activeContact.type === "department" || activeContact.type === "manager" ? "Add a private owner note…" : activeContact.type === "ai" ? "Save an owner note in this app…" : "Write a private note…"} data-testid="input-inbox-message" />
            <button type="submit" className="oi-send" aria-label="Save in-app note" disabled={sending || draftWordCount > 30 || (!draft.trim() && !attachment)} data-testid="button-send-inbox-message">{sending ? <LoaderCircle /> : <Send />}</button>
          </form>
          <p className="oi-compose-hint" aria-live="polite" data-testid="inbox-word-count">
            {draftWordCount}/30 words · {draftWordCount > 30 ? "Shorten this note to save it." : "Private note; not delivered externally."}
          </p>
          <div className="oi-compose-tools">
            <button type="button" className="oi-tool" onClick={() => attachInput.current?.click()} data-testid="button-attach-inbox"><Paperclip />Attach file</button>
            <input ref={attachInput} type="file" accept={acceptedTypes.join(",")} hidden onChange={(event) => {
              const file = event.currentTarget.files?.[0] ?? null;
              if (!file) return;
              const invalid = validateFile(file);
              if (invalid) { setSendError(invalid); setAttachment(null); event.currentTarget.value = ""; } else { setSendError(""); setAttachment(file); }
            }} data-testid="input-inbox-attachment" />
            {activeKey === "owner" && <button type="button" className="oi-tool" onClick={() => { setExtracted(null); setScanError(""); scanInput.current?.click(); }} data-testid="button-scan-receipt-toolbar"><ReceiptText />Scan receipt</button>}
            {attachment && <span className="oi-file-chip"><File size={12} />{attachment.name}<button type="button" aria-label="Remove attachment" onClick={() => { setAttachment(null); if (attachInput.current) attachInput.current.value = ""; }}><X size={12} /></button></span>}
          </div>
          {sendError && <p className="oi-error" role="alert">{sendError}</p>}
          {invoiceStatus && !manualOpen && <p className="oi-inline-status" role="status" data-testid="status-invoice-draft">{invoiceStatus}</p>}
          {scanError && <p className="oi-error" role="alert" data-testid="status-scan-error">{scanError}</p>}
          <input ref={scanInput} type="file" accept={acceptedTypes.join(",")} hidden onChange={(event) => { setScanFile(event.currentTarget.files?.[0] ?? null); setScanError(""); }} data-testid="input-scan-receipt" />
          {scanFile && !manualOpen && <div className="oi-file-chip" style={{ marginTop: 8 }}>{scanFile.name}<button type="button" onClick={() => { setScanFile(null); if (scanInput.current) scanInput.current.value = ""; }} aria-label="Remove receipt"><X size={12} /></button><button type="button" className="oi-small-action" disabled={extractDocument.isPending || !aiAvailable} onClick={() => void scanReceipt()} data-testid="button-read-receipt">{extractDocument.isPending ? "Reading…" : aiAvailable ? "Read receipt" : "AI unavailable"}</button></div>}
          {activeKey === "owner" && (aiQuery.isError || (aiQuery.data && !aiAvailable)) && <div className="oi-report-meta" style={{ marginTop: 7 }} data-testid="status-ai-availability">{aiQuery.isError ? "AI status unavailable. Manual invoice entry remains available." : "AI is off or not ready. Manual invoice entry remains available."}</div>}
        </div>
        </>
        )}
      </section>

      {manualOpen && (
        <div className="oi-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !invoiceBusy) setManualOpen(false); }}>
          <section className="oi-modal" role="dialog" aria-modal="true" aria-labelledby="oi-invoice-modal-title" data-testid="dialog-invoice-review">
            <div className="oi-modal-head"><div><div id="oi-invoice-modal-title" className="oi-modal-title">{extracted ? "Review scanned receipt" : "Manual invoice entry"}</div><div className="oi-modal-sub">Owner review is required. Saving creates a draft only; it does not approve, notify, or schedule anything.</div></div><button type="button" className="oi-quiet-btn" aria-label="Close invoice entry" onClick={() => !invoiceBusy && setManualOpen(false)}><X /></button></div>
            {invoiceStatus && <div className="oi-modal-note" role="status">{invoiceStatus}</div>}
            {invoiceError && <p className="oi-error" role="alert">{invoiceError}</p>}
            <form onSubmit={(event) => void saveInvoice(event)}>
              <div className="oi-fields">
                <label className="oi-field">Customer name *<input required maxLength={200} value={invoiceFields.customerName} onChange={(event) => setInvoiceFields({ ...invoiceFields, customerName: event.target.value })} data-testid="input-invoice-customer" /></label>
                <label className="oi-field">Customer phone<input maxLength={40} value={invoiceFields.customerPhone} onChange={(event) => setInvoiceFields({ ...invoiceFields, customerPhone: event.target.value })} data-testid="input-invoice-phone" /></label>
                <label className="oi-field">Invoice number<input maxLength={80} value={invoiceFields.invoiceNumber} onChange={(event) => setInvoiceFields({ ...invoiceFields, invoiceNumber: event.target.value })} data-testid="input-invoice-number" /></label>
                <label className="oi-field">Invoice date<input type="date" value={invoiceFields.invoiceDate} onChange={(event) => setInvoiceFields({ ...invoiceFields, invoiceDate: event.target.value })} data-testid="input-invoice-date" /></label>
                <label className="oi-field">Due date<input type="date" value={invoiceFields.dueDate} onChange={(event) => setInvoiceFields({ ...invoiceFields, dueDate: event.target.value })} data-testid="input-invoice-due-date" /></label>
                <label className="oi-field">Taxable amount<input type="number" min="0" step="0.01" value={invoiceFields.taxableAmount} onChange={(event) => setInvoiceFields({ ...invoiceFields, taxableAmount: event.target.value })} data-testid="input-invoice-taxable" /></label>
                <label className="oi-field">GST amount<input type="number" min="0" step="0.01" value={invoiceFields.gstAmount} onChange={(event) => setInvoiceFields({ ...invoiceFields, gstAmount: event.target.value })} data-testid="input-invoice-gst" /></label>
                <label className="oi-field">Total amount<input type="number" min="0" step="0.01" value={invoiceFields.totalAmount} onChange={(event) => setInvoiceFields({ ...invoiceFields, totalAmount: event.target.value })} data-testid="input-invoice-total" /></label>
                {extracted && <label className="oi-field oi-field-wide">Extracted source text<textarea value={invoiceFields.sourceText} onChange={(event) => setInvoiceFields({ ...invoiceFields, sourceText: event.target.value })} maxLength={12000} style={{ minHeight: 86, border: "1px solid #39463e", borderRadius: 10, background: "#202923", color: "#f0f5f1", padding: 10, font: "inherit", fontSize: 11 }} data-testid="input-invoice-source-text" /></label>}
              </div>
              <div className="oi-modal-actions"><button type="button" className="oi-secondary" onClick={() => setManualOpen(false)} disabled={invoiceBusy} data-testid="button-cancel-invoice">Cancel</button><button type="submit" className="oi-primary" disabled={invoiceBusy} data-testid="button-confirm-invoice-draft">{invoiceBusy ? "Saving draft…" : "Confirm and save draft"}</button></div>
            </form>
          </section>
        </div>
      )}
    </main>
  );
}
