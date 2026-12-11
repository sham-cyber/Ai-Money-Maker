import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Archive,
  AlertCircle,
  CalendarClock,
  Check,
  CheckCheck,
  Clock3,
  LoaderCircle,
  MessageCircle,
  MessageSquare,
  Phone,
  Plus,
  RefreshCw,
  Send,
  ShieldCheck,
  Trash2,
  UserRoundPlus,
} from "lucide-react";
import { useLocale } from "@/lib/locale";

type WhatsAppMessage = {
  id: number;
  businessPhoneNumberId: string;
  customerPhone: string;
  customerName: string | null;
  direction: "inbound" | "outbound";
  body: string;
  status: "received" | "sending" | "sent" | "delivered" | "read" | "failed" | "uncertain";
  createdAt: string;
  statusAt: string | null;
  errorCode: number | null;
  errorSubcode: number | null;
};

type Conversation = {
  contactId: number | null;
  businessPhoneNumberId: string;
  customerPhone: string;
  customerName: string | null;
  archivedAt: string | null;
  latestMessage: WhatsAppMessage | null;
  latestInboundAt: string | null;
  replyWindowExpiresAt: string | null;
  replyAllowed: boolean;
  optedOut: boolean;
};

type BusinessPhoneNumber = { id: string; label: string };

type WhatsAppConnectionStatus =
  | "checking"
  | "connected"
  | "not_configured"
  | "invalid_credentials"
  | "reauthorize"
  | "unavailable"
  | "unreachable";

const copy = {
  en: {
    title: "WhatsApp customer inbox",
    subtitle: "Real customer messages received through your connected Meta webhook.",
    connectionStatus: {
      checking: "Checking WhatsApp connection",
      connected: "WhatsApp API verified",
      not_configured: "WhatsApp not configured",
      invalid_credentials: "Check WhatsApp credentials",
      reauthorize: "WhatsApp token needs attention",
      unavailable: "WhatsApp status unavailable",
      unreachable: "Meta API unreachable",
    },
    connectionHint: "Read-only credential and number check; message delivery is not tested.",
    emptyTitle: "No customer messages yet",
    emptyBody: "Connect your WhatsApp number in Meta settings and point its verified webhook at this app.",
    connectMeta: "Connect Meta account",
    settings: "Open API settings",
    conversations: "Conversations",
    choose: "Choose a conversation to view messages.",
    replyOpen: "Customer-initiated reply window is open until",
    replyClosed: "The 24-hour reply window is closed. Use an approved template flow instead.",
    optedOut: "This customer opted out. WhatsApp replies are blocked.",
    noInbound: "A customer must message first before this inbox can reply.",
    reply: "Reply",
    placeholder: "Write a reply (30 words maximum)",
    send: "Send",
    sending: "Sending…",
    wordCount: "words",
    textOnly: "Text replies only. No message is sent automatically.",
    footer: "This inbox is separate from private OwnerInbox notes. It only shows customer WhatsApp messages.",
    noMessages: "No messages in this conversation.",
    refresh: "Refresh",
    loadError: "Could not load WhatsApp conversations.",
    sendError: "The reply could not be confirmed. Check the conversation before retrying.",
    received: "Received",
    sendingStatus: "Sending",
    sent: "Sent",
    delivered: "Delivered",
    read: "Read",
    failed: "Failed",
    uncertain: "Unconfirmed",
    tooLong: "Keep replies to 30 words or fewer.",
    addContact: "Add number",
    saveContact: "Save contact",
    contactName: "Name (optional)",
    customerPhone: "Customer number",
    businessNumber: "WhatsApp business number",
    noBusinessNumbers: "Connect a WhatsApp business number before adding contacts.",
    showArchived: "Show archived",
    archive: "Archive",
    restore: "Restore",
    delete: "Delete",
    deleteConfirm: "Permanently delete this contact, its chat history, scheduled messages, and call tasks? An in-progress send cannot be recalled. The WhatsApp STOP block will remain.",
    messageAction: "Message",
    scheduleCall: "Schedule call",
    callTime: "Call date and time",
    saveCall: "Save call task",
    callSaved: "Manual call task scheduled. It will not place a call automatically.",
    contactSaved: "Contact saved.",
    contactError: "Could not save this contact.",
    callError: "Could not schedule the call task.",
    actionError: "That contact action could not be completed.",
    noSavedContact: "Save this number as a contact to schedule a call.",
    noMessageYet: "No messages yet. Message only becomes available after the customer starts a WhatsApp conversation.",
    saving: "Saving…",
    archivedBadge: "Archived",
    scheduleMessage: "Schedule message",
    consentMessage: "Confirm the customer opted in to this WhatsApp template.",
    consentAt: "When did they give permission?",
    consentEvidence: "Permission evidence",
    sendAt: "Send date and time",
    templateNotice: "This uses the configured Meta welcome template; its wording is managed in Meta. The app will not generate wording.",
    messageConsentError: "Confirm opt-in and record at least 8 characters of permission evidence.",
    messageScheduleError: "Check the consent date and choose a future send time.",
    templateMessageScheduled: "Approved template message scheduled. Manage it under Welcome messages.",
    templateMessagePaused: "Schedule saved, but sending is paused until WhatsApp setup is ready.",
  },
  hi: {
    title: "WhatsApp ग्राहक इनबॉक्स",
    subtitle: "आपके Meta webhook से मिले वास्तविक ग्राहक संदेश।",
    connectionStatus: {
      checking: "WhatsApp कनेक्शन जाँच रहे हैं",
      connected: "WhatsApp API सत्यापित",
      not_configured: "WhatsApp सेटअप नहीं है",
      invalid_credentials: "WhatsApp क्रेडेंशियल जाँचें",
      reauthorize: "WhatsApp टोकन जाँचें",
      unavailable: "WhatsApp स्थिति उपलब्ध नहीं",
      unreachable: "Meta API उपलब्ध नहीं",
    },
    connectionHint: "यह केवल क्रेडेंशियल और नंबर की जाँच है; संदेश भेजने की जाँच नहीं है।",
    emptyTitle: "अभी कोई ग्राहक संदेश नहीं",
    emptyBody: "Meta सेटिंग में WhatsApp नंबर जोड़ें और सत्यापित webhook को इस ऐप से जोड़ें।",
    connectMeta: "Meta खाता जोड़ें",
    settings: "API सेटिंग खोलें",
    conversations: "बातचीत",
    choose: "संदेश देखने के लिए बातचीत चुनें।",
    replyOpen: "ग्राहक द्वारा शुरू की गई जवाब विंडो यहाँ तक खुली है",
    replyClosed: "24 घंटे की जवाब विंडो बंद है। स्वीकृत टेम्पलेट का उपयोग करें।",
    optedOut: "इस ग्राहक ने संदेश बंद किए हैं। WhatsApp जवाब रोक दिए गए हैं।",
    noInbound: "इस इनबॉक्स से जवाब देने से पहले ग्राहक का संदेश आना ज़रूरी है।",
    reply: "जवाब",
    placeholder: "जवाब लिखें (अधिकतम 30 शब्द)",
    send: "भेजें",
    sending: "भेज रहे हैं…",
    wordCount: "शब्द",
    textOnly: "केवल टेक्स्ट जवाब। कोई संदेश अपने आप नहीं भेजा जाता।",
    footer: "यह इनबॉक्स निजी OwnerInbox नोट्स से अलग है और केवल ग्राहक WhatsApp संदेश दिखाता है।",
    noMessages: "इस बातचीत में कोई संदेश नहीं है।",
    refresh: "रीफ़्रेश",
    loadError: "WhatsApp बातचीत लोड नहीं हो सकी।",
    sendError: "जवाब की पुष्टि नहीं हुई। दोबारा भेजने से पहले बातचीत जाँचें।",
    received: "मिला",
    sendingStatus: "भेज रहे हैं",
    sent: "भेजा",
    delivered: "पहुंचा",
    read: "पढ़ा",
    failed: "विफल",
    uncertain: "पुष्टि नहीं",
    tooLong: "जवाब 30 शब्द या कम रखें।",
    addContact: "नंबर जोड़ें",
    saveContact: "संपर्क सहेजें",
    contactName: "नाम (वैकल्पिक)",
    customerPhone: "ग्राहक का नंबर",
    businessNumber: "WhatsApp व्यवसाय नंबर",
    noBusinessNumbers: "संपर्क जोड़ने से पहले WhatsApp व्यवसाय नंबर जोड़ें।",
    showArchived: "संग्रहीत दिखाएँ",
    archive: "संग्रहित करें",
    restore: "वापस लाएँ",
    delete: "हटाएँ",
    deleteConfirm: "क्या इस संपर्क, संदेश इतिहास, तय संदेश और कॉल कार्यों को स्थायी रूप से हटाएँ? भेजा जा रहा संदेश वापस नहीं लिया जा सकता। WhatsApp STOP रोक कायम रहेगी।",
    messageAction: "संदेश",
    scheduleCall: "कॉल तय करें",
    callTime: "कॉल की तारीख और समय",
    saveCall: "कॉल कार्य सहेजें",
    callSaved: "मैन्युअल कॉल कार्य तय हुआ। ऐप अपने आप कॉल नहीं करेगा।",
    contactSaved: "संपर्क सहेजा गया।",
    contactError: "संपर्क सहेजा नहीं जा सका।",
    callError: "कॉल कार्य तय नहीं हो सका।",
    actionError: "संपर्क कार्रवाई पूरी नहीं हो सकी।",
    noSavedContact: "कॉल तय करने के लिए पहले इस नंबर को संपर्क के रूप में सहेजें।",
    noMessageYet: "अभी संदेश नहीं हैं। ग्राहक के WhatsApp पर पहले संदेश भेजने के बाद ही जवाब भेजा जा सकता है।",
    saving: "सहेज रहे हैं…",
    archivedBadge: "संग्रहीत",
    scheduleMessage: "संदेश तय करें",
    consentMessage: "पुष्टि करें कि ग्राहक ने इस WhatsApp टेम्पलेट के लिए सहमति दी है।",
    consentAt: "सहमति कब मिली?",
    consentEvidence: "सहमति का प्रमाण",
    sendAt: "भेजने की तारीख और समय",
    templateNotice: "यह Meta के कॉन्फ़िगर किए गए welcome टेम्पलेट का उपयोग करेगा। ऐप संदेश का पाठ नहीं बनाएगा।",
    messageConsentError: "सहमति की पुष्टि करें और कम से कम 8 अक्षरों का प्रमाण दर्ज करें।",
    messageScheduleError: "सहमति की तारीख जाँचें और भविष्य का समय चुनें।",
    templateMessageScheduled: "स्वीकृत टेम्पलेट संदेश तय हुआ। इसे Welcome messages में देखें।",
    templateMessagePaused: "शेड्यूल सहेजा गया, लेकिन WhatsApp सेटअप तैयार होने तक भेजना रुका है।",
  },
} as const;

function conversationKey(conversation: Pick<Conversation, "businessPhoneNumberId" | "customerPhone">) {
  return `${conversation.businessPhoneNumberId}:${conversation.customerPhone}`;
}

function formatTime(value: string, locale: "en" | "hi") {
  return new Intl.DateTimeFormat(locale === "hi" ? "hi-IN" : "en-IN", {
    dateStyle: "short",
    timeStyle: "short",
  }).format(new Date(value));
}

function initialCallTime() {
  const date = new Date();
  date.setDate(date.getDate() + 1);
  date.setHours(10, 0, 0, 0);
  const offset = date.getTimezoneOffset() * 60_000;
  return new Date(date.getTime() - offset).toISOString().slice(0, 16);
}

function localDateTimeValue(date: Date) {
  const offset = date.getTimezoneOffset() * 60_000;
  return new Date(date.getTime() - offset).toISOString().slice(0, 16);
}

function statusLabel(
  status: WhatsAppMessage["status"],
  labels: (typeof copy)["en"] | (typeof copy)["hi"],
) {
  const labelsByStatus = {
    received: labels.received,
    sending: labels.sendingStatus,
    sent: labels.sent,
    delivered: labels.delivered,
    read: labels.read,
    failed: labels.failed,
    uncertain: labels.uncertain,
  };
  return labelsByStatus[status];
}

export function WhatsAppCustomerInboxPage() {
  const { locale } = useLocale();
  const language = locale === "hi" ? "hi" : "en";
  const text = copy[language];
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [selectedKey, setSelectedKey] = useState("");
  const [messages, setMessages] = useState<WhatsAppMessage[]>([]);
  const [businessPhoneNumbers, setBusinessPhoneNumbers] = useState<BusinessPhoneNumber[]>([]);
  const [whatsAppConnectionStatus, setWhatsAppConnectionStatus] =
    useState<WhatsAppConnectionStatus>("checking");
  const [draft, setDraft] = useState("");
  const [loading, setLoading] = useState(true);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [showArchived, setShowArchived] = useState(false);
  const [showAddContact, setShowAddContact] = useState(false);
  const [newContactName, setNewContactName] = useState("");
  const [newContactPhone, setNewContactPhone] = useState("");
  const [newContactBusinessPhoneId, setNewContactBusinessPhoneId] = useState("");
  const [savingContact, setSavingContact] = useState(false);
  const [callFormContactId, setCallFormContactId] = useState<number | null>(null);
  const [callScheduledAt, setCallScheduledAt] = useState(initialCallTime);
  const [savingCall, setSavingCall] = useState(false);
  const [messageFormContactId, setMessageFormContactId] = useState<number | null>(null);
  const [messageConsentConfirmed, setMessageConsentConfirmed] = useState(false);
  const [messageConsentGrantedAt, setMessageConsentGrantedAt] = useState(() =>
    localDateTimeValue(new Date()),
  );
  const [messageConsentEvidence, setMessageConsentEvidence] = useState("");
  const [messageScheduledAt, setMessageScheduledAt] = useState(initialCallTime);
  const [savingScheduledMessage, setSavingScheduledMessage] = useState(false);
  const [busyContactId, setBusyContactId] = useState<number | null>(null);

  const selectedConversation = useMemo(
    () => conversations.find((item) => conversationKey(item) === selectedKey) ?? null,
    [conversations, selectedKey],
  );
  const wordCount = draft.trim().split(/\s+/u).filter(Boolean).length;
  const connectionDotClass =
    whatsAppConnectionStatus === "connected"
      ? "bg-[#25D366] shadow-[0_0_0_4px_rgba(37,211,102,0.14)]"
      : whatsAppConnectionStatus === "checking"
        ? "animate-pulse bg-[#9ca8a0]"
        : whatsAppConnectionStatus === "reauthorize" ||
            whatsAppConnectionStatus === "invalid_credentials"
          ? "bg-[#d07156]"
          : "bg-[#d4a54a]";

  const loadConversations = useCallback(async () => {
    try {
      const archiveQuery = showArchived ? "?includeArchived=true" : "";
      const response = await fetch(`/api/whatsapp/customer-inbox/conversations${archiveQuery}`, {
        credentials: "include",
        headers: { Accept: "application/json" },
      });
      if (!response.ok) throw new Error("Could not load conversations");
      const payload = (await response.json()) as {
        conversations: Conversation[];
        businessPhoneNumbers: BusinessPhoneNumber[];
      };
      setConversations(payload.conversations);
      setBusinessPhoneNumbers(payload.businessPhoneNumbers);
      setNewContactBusinessPhoneId((current) => current || payload.businessPhoneNumbers[0]?.id || "");
      setSelectedKey((current) => {
        if (current && payload.conversations.some((item) => conversationKey(item) === current)) {
          return current;
        }
        return payload.conversations[0] ? conversationKey(payload.conversations[0]) : "";
      });
      setError("");
    } catch {
      setError(text.loadError);
    } finally {
      setLoading(false);
    }
  }, [showArchived, text.loadError]);

  const loadWhatsAppConnectionStatus = useCallback(async () => {
    setWhatsAppConnectionStatus("checking");
    try {
      const response = await fetch("/api/whatsapp/customer-inbox/status", {
        credentials: "include",
        headers: { Accept: "application/json" },
      });
      if (!response.ok) throw new Error("WhatsApp status check failed");
      const payload = (await response.json()) as {
        status?: Exclude<WhatsAppConnectionStatus, "checking">;
      };
      const allowedStatuses: WhatsAppConnectionStatus[] = [
        "connected",
        "not_configured",
        "invalid_credentials",
        "reauthorize",
        "unavailable",
        "unreachable",
      ];
      setWhatsAppConnectionStatus(
        payload.status && allowedStatuses.includes(payload.status)
          ? payload.status
          : "unavailable",
      );
    } catch {
      setWhatsAppConnectionStatus("unreachable");
    }
  }, []);

  const loadMessages = useCallback(async (conversation: Conversation) => {
    setLoadingMessages(true);
    try {
      const params = new URLSearchParams({
        businessPhoneNumberId: conversation.businessPhoneNumberId,
        customerPhone: conversation.customerPhone,
      });
      const response = await fetch(`/api/whatsapp/customer-inbox/messages?${params}`, {
        credentials: "include",
      });
      if (!response.ok) throw new Error("Could not load messages");
      const payload = (await response.json()) as { messages: WhatsAppMessage[] };
      setMessages(payload.messages);
    } catch {
      setError(text.loadError);
    } finally {
      setLoadingMessages(false);
    }
  }, [text.loadError]);

  useEffect(() => {
    void loadConversations();
    void loadWhatsAppConnectionStatus();
    const timer = window.setInterval(() => void loadConversations(), 15_000);
    return () => window.clearInterval(timer);
  }, [loadConversations, loadWhatsAppConnectionStatus]);

  useEffect(() => {
    setMessages([]);
    if (selectedConversation) void loadMessages(selectedConversation);
  }, [loadMessages, selectedConversation]);

  const sendReply = async () => {
    if (!selectedConversation || sending || !selectedConversation.replyAllowed) return;
    if (!draft.trim() || wordCount > 30) {
      setError(wordCount > 30 ? text.tooLong : "");
      return;
    }
    setSending(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/whatsapp/customer-inbox/messages", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          businessPhoneNumberId: selectedConversation.businessPhoneNumberId,
          customerPhone: selectedConversation.customerPhone,
          requestId: crypto.randomUUID(),
          body: draft,
        }),
      });
      const payload = (await response.json().catch(() => ({}))) as {
        error?: string;
      };
      if (!response.ok) throw new Error(payload.error || text.sendError);
      setDraft("");
      setNotice(text.sent);
      await Promise.all([loadMessages(selectedConversation), loadConversations()]);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : text.sendError);
      await loadMessages(selectedConversation);
    } finally {
      setSending(false);
    }
  };

  const saveContact = async (input: {
    businessPhoneNumberId: string;
    customerPhone: string;
    customerName?: string | null;
  }) => {
    setSavingContact(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/whatsapp/customer-inbox/contacts", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      });
      const payload = (await response.json().catch(() => ({}))) as {
        contact?: { businessPhoneNumberId: string; customerPhone: string };
        error?: string;
      };
      if (!response.ok || !payload.contact) {
        throw new Error(payload.error || text.contactError);
      }
      setShowAddContact(false);
      setNewContactName("");
      setNewContactPhone("");
      setSelectedKey(`${payload.contact.businessPhoneNumberId}:${payload.contact.customerPhone}`);
      setNotice(text.contactSaved);
      await loadConversations();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : text.contactError);
    } finally {
      setSavingContact(false);
    }
  };

  const submitNewContact = () => {
    if (!newContactBusinessPhoneId || !newContactPhone.trim()) {
      setError(text.contactError);
      return;
    }
    void saveContact({
      businessPhoneNumberId: newContactBusinessPhoneId,
      customerPhone: newContactPhone.trim(),
      customerName: newContactName.trim() || null,
    });
  };

  const saveConversationAsContact = (conversation: Conversation) => {
    void saveContact({
      businessPhoneNumberId: conversation.businessPhoneNumberId,
      customerPhone: conversation.customerPhone,
      customerName: conversation.customerName,
    });
  };

  const updateContactArchive = async (conversation: Conversation, archived: boolean) => {
    if (!conversation.contactId) return;
    setBusyContactId(conversation.contactId);
    setError("");
    setNotice("");
    try {
      const response = await fetch(
        `/api/whatsapp/customer-inbox/contacts/${conversation.contactId}`,
        {
          method: "PATCH",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ archived }),
        },
      );
      const payload = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) throw new Error(payload.error || text.actionError);
      await loadConversations();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : text.actionError);
    } finally {
      setBusyContactId(null);
    }
  };

  const deleteContact = async (conversation: Conversation) => {
    if (!conversation.contactId || !window.confirm(text.deleteConfirm)) return;
    setBusyContactId(conversation.contactId);
    setError("");
    setNotice("");
    try {
      const response = await fetch(
        `/api/whatsapp/customer-inbox/contacts/${conversation.contactId}`,
        { method: "DELETE", credentials: "include" },
      );
      const payload = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) throw new Error(payload.error || text.actionError);
      setNotice(text.delete);
      if (selectedKey === conversationKey(conversation)) setSelectedKey("");
      await loadConversations();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : text.actionError);
    } finally {
      setBusyContactId(null);
    }
  };

  const scheduleCall = async (conversation: Conversation) => {
    if (!conversation.contactId || savingCall) return;
    const scheduledAt = new Date(callScheduledAt);
    if (Number.isNaN(scheduledAt.getTime()) || scheduledAt.getTime() < Date.now() + 30_000) {
      setError(text.callError);
      return;
    }
    setSavingCall(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch(
        `/api/whatsapp/customer-inbox/contacts/${conversation.contactId}/call-tasks`,
        {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ scheduledAt: scheduledAt.toISOString() }),
        },
      );
      const payload = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) throw new Error(payload.error || text.callError);
      setCallFormContactId(null);
      setNotice(text.callSaved);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : text.callError);
    } finally {
      setSavingCall(false);
    }
  };

  const scheduleApprovedTemplate = async (conversation: Conversation) => {
    if (!messageConsentConfirmed || messageConsentEvidence.trim().length < 8) {
      setError(text.messageConsentError);
      return;
    }
    const consentAt = new Date(messageConsentGrantedAt);
    const scheduledAt = new Date(messageScheduledAt);
    if (
      Number.isNaN(consentAt.getTime()) ||
      consentAt.getTime() > Date.now() ||
      Number.isNaN(scheduledAt.getTime()) ||
      scheduledAt.getTime() < Date.now() + 30_000
    ) {
      setError(text.messageScheduleError);
      return;
    }
    setSavingScheduledMessage(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/invoice-followup/welcome-messages", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          recipientName: conversation.customerName || conversation.customerPhone,
          recipientPhone: conversation.customerPhone,
          consentConfirmed: true,
          consentGrantedAt: consentAt.toISOString(),
          consentEvidence: messageConsentEvidence.trim(),
          scheduledAt: scheduledAt.toISOString(),
        }),
      });
      const payload = (await response.json().catch(() => ({}))) as {
        error?: string;
        status?: string;
      };
      if (!response.ok) throw new Error(payload.error || text.messageScheduleError);
      setMessageFormContactId(null);
      setMessageConsentConfirmed(false);
      setMessageConsentEvidence("");
      setNotice(
        payload.status === "scheduled"
          ? text.templateMessageScheduled
          : text.templateMessagePaused,
      );
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : text.messageScheduleError,
      );
    } finally {
      setSavingScheduledMessage(false);
    }
  };

  return (
    <div className="page-enter mx-auto max-w-6xl">
      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="font-mono-ui text-[10px] uppercase tracking-[.2em] text-[#d07156]">
            WhatsApp · Meta
          </p>
          <h1 className="font-display mt-2 text-3xl font-extrabold tracking-[-.04em]">
            {text.title}
          </h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-[#78857c]">{text.subtitle}</p>
          <div
            className="mt-3 inline-flex items-center gap-2 rounded-full border border-[#e6e1d6] bg-[#fbfaf5] px-3 py-1.5 text-xs font-semibold text-[#52665a]"
            role="status"
            aria-live="polite"
            title={text.connectionHint}
            data-testid="status-whatsapp-api-connection"
          >
            <span
              className={`h-2.5 w-2.5 shrink-0 rounded-full ${connectionDotClass}`}
              aria-hidden="true"
              data-testid="status-whatsapp-api-dot"
            />
            <span>{text.connectionStatus[whatsAppConnectionStatus]}</span>
            <span className="sr-only">{text.connectionHint}</span>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setShowAddContact((current) => !current)}
            disabled={businessPhoneNumbers.length === 0}
            className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-[#286252] px-3 py-2 text-xs font-semibold text-white disabled:opacity-50"
          >
            <UserRoundPlus size={14} /> {text.addContact}
          </button>
          <button
            type="button"
            onClick={() => {
              void Promise.all([
                loadConversations(),
                loadWhatsAppConnectionStatus(),
              ]);
            }}
            className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-[#d8d2c4] bg-[#fbfaf5] px-3 py-2 text-xs font-semibold text-[#42675c]"
          >
            <RefreshCw size={14} /> {text.refresh}
          </button>
        </div>
      </div>

      {showAddContact && (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            submitNewContact();
          }}
          className="mb-4 grid gap-3 rounded-2xl border border-[#ddd8cc] bg-[#fbfaf5] p-4 sm:grid-cols-[1fr_1fr_1fr_auto]"
        >
          <input
            value={newContactName}
            onChange={(event) => setNewContactName(event.target.value)}
            maxLength={120}
            placeholder={text.contactName}
            aria-label={text.contactName}
            className="h-10 rounded-xl border border-[#ddd8cc] bg-white px-3 text-sm outline-none focus:border-[#5d8c72]"
          />
          <input
            value={newContactPhone}
            onChange={(event) => setNewContactPhone(event.target.value)}
            maxLength={32}
            inputMode="tel"
            autoComplete="tel"
            placeholder={text.customerPhone}
            aria-label={text.customerPhone}
            required
            className="h-10 rounded-xl border border-[#ddd8cc] bg-white px-3 text-sm outline-none focus:border-[#5d8c72]"
          />
          <select
            value={newContactBusinessPhoneId}
            onChange={(event) => setNewContactBusinessPhoneId(event.target.value)}
            aria-label={text.businessNumber}
            required
            className="h-10 rounded-xl border border-[#ddd8cc] bg-white px-3 text-sm outline-none focus:border-[#5d8c72]"
          >
            <option value="">{text.businessNumber}</option>
            {businessPhoneNumbers.map((number) => (
              <option key={number.id} value={number.id}>
                {number.label} · {number.id}
              </option>
            ))}
          </select>
          <button
            type="submit"
            disabled={savingContact || !newContactPhone.trim()}
            className="inline-flex min-h-10 items-center justify-center gap-2 rounded-xl bg-[#286252] px-4 text-xs font-bold text-white disabled:opacity-50"
          >
            {savingContact ? <LoaderCircle size={14} className="animate-spin" /> : <Plus size={14} />}
            {savingContact ? text.saving : text.saveContact}
          </button>
          {businessPhoneNumbers.length === 0 && (
            <p className="text-xs text-[#a04c3b] sm:col-span-4">{text.noBusinessNumbers}</p>
          )}
        </form>
      )}

      <div className="mb-4 flex items-start gap-3 rounded-2xl border border-[#d7e4d6] bg-[#eef5eb] p-4 text-xs leading-5 text-[#4d6b54]">
        <ShieldCheck size={17} className="mt-0.5 shrink-0" />
        <div>
          <p className="font-bold">{text.textOnly}</p>
          <p className="mt-1">{text.footer}</p>
        </div>
      </div>

      {error && (
        <div role="alert" className="mb-4 flex items-start gap-2 rounded-xl border border-[#e4c5b8] bg-[#fbede5] px-4 py-3 text-sm text-[#a04c3b]">
          <AlertCircle size={16} className="mt-0.5 shrink-0" /> {error}
        </div>
      )}

      {notice && <div role="status" className="mb-4 rounded-xl border border-[#c9dbca] bg-[#edf5eb] px-4 py-3 text-sm text-[#416e53]">{notice}</div>}

      {loading ? (
        <div className="rounded-2xl border border-[#e4dfd3] bg-[#fbfaf5] p-8 text-sm text-[#78857c]">
          {text.conversations}…
        </div>
      ) : conversations.length === 0 ? (
        <section className="rounded-2xl border border-[#e4dfd3] bg-[#fbfaf5] px-6 py-14 text-center">
          <MessageCircle size={28} className="mx-auto text-[#6f8b78]" />
          <h2 className="font-display mt-4 text-lg font-bold">{text.emptyTitle}</h2>
          <p className="mx-auto mt-2 max-w-lg text-sm leading-6 text-[#78857c]">{text.emptyBody}</p>
          <div className="mt-5 flex flex-wrap justify-center gap-2">
            <a href="/social-inquiries" className="inline-flex min-h-10 items-center rounded-xl border border-[#d8d2c4] bg-white px-4 py-2.5 text-xs font-bold text-[#42675c]">
              {text.connectMeta}
            </a>
            <a href="/owner/api-settings" className="inline-flex min-h-10 items-center rounded-xl bg-[#286252] px-4 py-2.5 text-xs font-bold text-white">
              {text.settings}
            </a>
          </div>
        </section>
      ) : (
        <section className="grid min-h-[600px] overflow-hidden rounded-2xl border border-[#ddd8cc] bg-[#fbfaf5] md:grid-cols-[300px_minmax(0,1fr)]">
          <aside className="border-b border-[#e6e1d6] md:border-b-0 md:border-r">
            <div className="border-b border-[#e6e1d6] px-4 py-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="font-display font-bold">{text.conversations}</h2>
                  <p className="mt-1 text-[10px] text-[#849087]">{conversations.length}</p>
                </div>
                <label className="flex items-center gap-1.5 text-[10px] font-semibold text-[#64786e]">
                  <input
                    type="checkbox"
                    checked={showArchived}
                    onChange={(event) => setShowArchived(event.target.checked)}
                    className="h-4 w-4 accent-[#286252]"
                  />
                  {text.showArchived}
                </label>
              </div>
            </div>
            <div className="max-h-[640px] overflow-y-auto">
              {conversations.map((conversation) => {
                const key = conversationKey(conversation);
                const active = selectedKey === key;
                return (
                  <article
                    key={key}
                    className={`border-b border-[#efebe2] px-3 py-3 ${active ? "bg-[#eaf1e8]" : "hover:bg-[#f5f2e9]"}`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedKey(key);
                        setError("");
                        setNotice("");
                      }}
                      className="flex w-full items-start gap-3 text-left"
                    >
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#286252] text-sm font-bold text-white">
                        {(conversation.customerName || conversation.customerPhone).slice(0, 1).toUpperCase()}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center justify-between gap-2">
                          <span className="truncate text-sm font-bold text-[#294a40]">
                            {conversation.customerName || `+${conversation.customerPhone}`}
                          </span>
                          {conversation.latestMessage && (
                            <span className="shrink-0 text-[9px] text-[#89938b]">
                              {formatTime(conversation.latestMessage.createdAt, language)}
                            </span>
                          )}
                        </span>
                        <span className="mt-1 block truncate text-[11px] text-[#7a887e]">
                          {conversation.latestMessage
                            ? `${conversation.latestMessage.direction === "outbound" ? "You: " : ""}${conversation.latestMessage.body}`
                            : text.noMessageYet}
                        </span>
                        {conversation.archivedAt && (
                          <span className="mt-1 inline-block text-[9px] font-bold text-[#816a51]">
                            {text.archivedBadge}
                          </span>
                        )}
                        {conversation.optedOut && (
                          <span className="mt-1 inline-block text-[9px] font-bold text-[#a04c3b]">
                            {text.optedOut}
                          </span>
                        )}
                      </span>
                    </button>

                    <div className="mt-3 flex flex-wrap items-center gap-2 pl-[52px]">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedKey(key);
                          setError("");
                          setNotice("");
                        }}
                        className="inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-[#d8d2c4] bg-white px-2.5 text-[10px] font-bold text-[#42675c]"
                      >
                        <MessageSquare size={12} /> {text.messageAction}
                      </button>
                      <label
                        className={`inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-[#d8d2c4] bg-white px-2.5 text-[10px] font-bold text-[#42675c] ${!conversation.contactId || conversation.archivedAt ? "opacity-50" : "cursor-pointer"}`}
                        title={!conversation.contactId ? text.noSavedContact : undefined}
                      >
                        <input
                          type="checkbox"
                          checked={conversation.contactId !== null && callFormContactId === conversation.contactId}
                          disabled={!conversation.contactId || Boolean(conversation.archivedAt)}
                          onChange={(event) => {
                            setCallFormContactId(event.target.checked ? conversation.contactId : null);
                            setCallScheduledAt(initialCallTime());
                          }}
                          className="h-3.5 w-3.5 accent-[#286252]"
                        />
                        <Phone size={12} /> {text.scheduleCall}
                      </label>
                      {conversation.contactId ? (
                        <>
                          <button
                            type="button"
                            disabled={busyContactId === conversation.contactId}
                            onClick={() => void updateContactArchive(conversation, !conversation.archivedAt)}
                            className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-[#d8d2c4] bg-white px-2 text-[10px] font-semibold text-[#64786e] disabled:opacity-50"
                          >
                            <Archive size={12} /> {conversation.archivedAt ? text.restore : text.archive}
                          </button>
                          <button
                            type="button"
                            disabled={busyContactId === conversation.contactId}
                            onClick={() => void deleteContact(conversation)}
                            aria-label={`${text.delete} ${conversation.customerName || conversation.customerPhone}`}
                            className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-[#e6c8ba] bg-white px-2 text-[10px] font-semibold text-[#a04c3b] disabled:opacity-50"
                          >
                            <Trash2 size={12} /> {text.delete}
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          disabled={savingContact}
                          onClick={() => saveConversationAsContact(conversation)}
                          className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-[#d8d2c4] bg-white px-2 text-[10px] font-semibold text-[#64786e] disabled:opacity-50"
                        >
                          <Plus size={12} /> {text.addContact}
                        </button>
                      )}
                    </div>

                    {conversation.contactId !== null && callFormContactId === conversation.contactId && (
                      <form
                        onSubmit={(event) => {
                          event.preventDefault();
                          void scheduleCall(conversation);
                        }}
                        className="mt-3 flex flex-wrap items-end gap-2 pl-[52px]"
                      >
                        <label className="min-w-0 flex-1 text-[10px] font-semibold text-[#64786e]">
                          {text.callTime}
                          <input
                            type="datetime-local"
                            required
                            value={callScheduledAt}
                            onChange={(event) => setCallScheduledAt(event.target.value)}
                            className="mt-1 h-9 w-full rounded-lg border border-[#d8d2c4] bg-white px-2 text-xs"
                          />
                        </label>
                        <button
                          type="submit"
                          disabled={savingCall}
                          className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#286252] px-3 text-[10px] font-bold text-white disabled:opacity-50"
                        >
                          {savingCall ? <LoaderCircle size={12} className="animate-spin" /> : <Clock3 size={12} />}
                          {savingCall ? text.saving : text.saveCall}
                        </button>
                      </form>
                    )}
                  </article>
                );
              })}
            </div>
          </aside>

          {selectedConversation ? (
            <div className="flex min-h-[600px] min-w-0 flex-col">
              <header className="flex flex-wrap items-center gap-3 border-b border-[#e6e1d6] bg-[#f7f5ee] px-4 py-3">
                <span className="flex h-10 w-10 items-center justify-center rounded-full bg-[#286252] text-sm font-bold text-white">
                  {(selectedConversation.customerName || selectedConversation.customerPhone).slice(0, 1).toUpperCase()}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-bold text-[#294a40]">
                    {selectedConversation.customerName || `+${selectedConversation.customerPhone}`}
                  </p>
                  <p className="font-mono-ui text-[10px] text-[#849087]">
                    +{selectedConversation.customerPhone}
                  </p>
                </div>
                {selectedConversation.contactId && (
                  <button
                    type="button"
                    disabled={Boolean(selectedConversation.archivedAt) || selectedConversation.optedOut || savingScheduledMessage}
                    onClick={() =>
                      setMessageFormContactId((current) =>
                        current === selectedConversation.contactId
                          ? null
                          : selectedConversation.contactId,
                      )
                    }
                    className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-[#d8d2c4] bg-white px-2.5 text-[10px] font-bold text-[#42675c] disabled:opacity-50"
                  >
                    <CalendarClock size={13} /> {text.scheduleMessage}
                  </button>
                )}
              </header>

              {selectedConversation.contactId !== null &&
                messageFormContactId === selectedConversation.contactId && (
                  <form
                    onSubmit={(event) => {
                      event.preventDefault();
                      void scheduleApprovedTemplate(selectedConversation);
                    }}
                    className="space-y-3 border-b border-[#e6e1d6] bg-[#fbfaf5] p-4"
                  >
                    <div className="rounded-xl border border-[#e8d5c4] bg-[#fbf1e8] p-3 text-[11px] leading-5 text-[#806a58]">
                      <p className="font-bold">{text.templateNotice}</p>
                      <p className="mt-1">
                        {text.consentMessage}
                      </p>
                    </div>
                    <label className="flex items-start gap-2 text-xs font-semibold leading-5 text-[#694e3d]">
                      <input
                        type="checkbox"
                        checked={messageConsentConfirmed}
                        onChange={(event) => setMessageConsentConfirmed(event.target.checked)}
                        className="mt-0.5 h-4 w-4 shrink-0 accent-[#286252]"
                      />
                      {text.consentMessage}
                    </label>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <label className="text-[10px] font-semibold text-[#64786e]">
                        {text.consentAt}
                        <input
                          type="datetime-local"
                          required
                          value={messageConsentGrantedAt}
                          onChange={(event) => setMessageConsentGrantedAt(event.target.value)}
                          className="mt-1 h-9 w-full rounded-lg border border-[#d8d2c4] bg-white px-2 text-xs"
                        />
                      </label>
                      <label className="text-[10px] font-semibold text-[#64786e]">
                        {text.sendAt}
                        <input
                          type="datetime-local"
                          required
                          value={messageScheduledAt}
                          onChange={(event) => setMessageScheduledAt(event.target.value)}
                          className="mt-1 h-9 w-full rounded-lg border border-[#d8d2c4] bg-white px-2 text-xs"
                        />
                      </label>
                    </div>
                    <label className="block text-[10px] font-semibold text-[#64786e]">
                      {text.consentEvidence}
                      <textarea
                        value={messageConsentEvidence}
                        onChange={(event) => setMessageConsentEvidence(event.target.value)}
                        maxLength={500}
                        minLength={8}
                        required
                        rows={2}
                        className="mt-1 w-full resize-y rounded-lg border border-[#d8d2c4] bg-white px-3 py-2 text-xs"
                      />
                    </label>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <a href="/welcome-messages" className="text-[10px] font-bold text-[#42675c] underline">
                        View scheduled messages
                      </a>
                      <button
                        type="submit"
                        disabled={
                          savingScheduledMessage ||
                          !messageConsentConfirmed ||
                          messageConsentEvidence.trim().length < 8
                        }
                        className="inline-flex min-h-9 items-center gap-2 rounded-lg bg-[#286252] px-3 text-[10px] font-bold text-white disabled:opacity-50"
                      >
                        {savingScheduledMessage ? <LoaderCircle size={13} className="animate-spin" /> : <CalendarClock size={13} />}
                        {savingScheduledMessage ? text.saving : text.scheduleMessage}
                      </button>
                    </div>
                  </form>
                )}

              <div className="flex-1 space-y-3 overflow-y-auto bg-[#f2efe6] p-4">
                {loadingMessages ? (
                  <p className="py-8 text-center text-xs text-[#849087]">Loading…</p>
                ) : messages.length ? (
                  messages.map((message) => {
                    const outbound = message.direction === "outbound";
                    return (
                      <div key={message.id} className={`flex ${outbound ? "justify-end" : "justify-start"}`}>
                        <div className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 shadow-sm ${outbound ? "rounded-br-md bg-[#d8edcf] text-[#294a40]" : "rounded-bl-md border border-[#e7e2d7] bg-white text-[#344f45]"}`}>
                          <p className="whitespace-pre-wrap break-words text-sm leading-5">{message.body}</p>
                          <div className="mt-1.5 flex items-center justify-end gap-1.5 text-[9px] text-[#7b887e]">
                            <span>{formatTime(message.createdAt, language)}</span>
                            {outbound && (
                              <span className="inline-flex items-center gap-1">
                                {message.status === "read" || message.status === "delivered"
                                  ? <CheckCheck size={13} className={message.status === "read" ? "text-[#2879bd]" : ""} />
                                  : message.status === "sent"
                                    ? <Check size={12} />
                                    : message.status === "sending"
                                      ? <Clock3 size={11} />
                                      : null}
                                {statusLabel(message.status, text)}
                              </span>
                            )}
                          </div>
                          {message.errorCode && (
                            <p className="mt-1 text-[9px] text-[#a04c3b]">
                              Meta error {message.errorCode}
                              {message.errorSubcode ? `/${message.errorSubcode}` : ""}
                            </p>
                          )}
                        </div>
                      </div>
                    );
                  })
                ) : (
                  <p className="py-8 text-center text-xs text-[#849087]">{text.noMessages}</p>
                )}
              </div>

              <div className="border-t border-[#e6e1d6] bg-[#fbfaf5] p-4">
                {selectedConversation.optedOut ? (
                  <p className="rounded-xl bg-[#fbede5] px-3 py-3 text-xs leading-5 text-[#a04c3b]">{text.optedOut}</p>
                ) : selectedConversation.replyAllowed ? (
                  <>
                    <p className="mb-2 text-[10px] leading-4 text-[#5a7866]">
                      {text.replyOpen}{" "}
                      {selectedConversation.replyWindowExpiresAt
                        ? formatTime(selectedConversation.replyWindowExpiresAt, language)
                        : ""}
                    </p>
                    <div className="flex items-end gap-2">
                      <textarea
                        aria-label={text.reply}
                        rows={2}
                        maxLength={2_000}
                        value={draft}
                        onChange={(event) => setDraft(event.target.value)}
                        onKeyDown={(event) => {
                          if (event.key === "Enter" && !event.shiftKey) {
                            event.preventDefault();
                            void sendReply();
                          }
                        }}
                        placeholder={text.placeholder}
                        className="min-h-12 flex-1 resize-y rounded-xl border border-[#ddd8cc] bg-white px-3 py-2.5 text-sm text-[#294a40] outline-none focus:border-[#5d8c72]"
                      />
                      <button
                        type="button"
                        onClick={() => void sendReply()}
                        disabled={sending || !draft.trim() || wordCount > 30}
                        className="inline-flex h-11 shrink-0 items-center gap-2 rounded-xl bg-[#286252] px-4 text-xs font-bold text-white disabled:opacity-50"
                      >
                        <Send size={14} /> {sending ? text.sending : text.send}
                      </button>
                    </div>
                    <div className="mt-1 flex justify-between text-[9px] text-[#849087]">
                      <span>{text.textOnly}</span>
                      <span className={wordCount > 30 ? "font-bold text-[#a04c3b]" : ""}>
                        {wordCount}/30 {text.wordCount}
                      </span>
                    </div>
                  </>
                ) : (
                  <p className="rounded-xl bg-[#f3eee3] px-3 py-3 text-xs leading-5 text-[#816a51]">
                    {selectedConversation.latestInboundAt ? text.replyClosed : text.noInbound}
                  </p>
                )}
              </div>
            </div>
          ) : (
            <div className="flex min-h-[400px] items-center justify-center p-8 text-center text-sm text-[#849087]">
              {text.choose}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
