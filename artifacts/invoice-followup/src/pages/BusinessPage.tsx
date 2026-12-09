import { useEffect, useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  BusinessVoiceRecordingKind,
  BusinessReportStatus,
  getGetBusinessVoiceRecordingAudioQueryKey,
  getGetBusinessWorkspaceQueryKey,
  useCloseBusinessDailyReport,
  useCreateBusinessManager,
  useCreateBusinessVoiceRecording,
  useDeleteBusinessVoiceRecording,
  useDeactivateBusinessManager,
  useGetBusinessVoiceRecordingAudio,
  useGetBusinessWorkspace,
  useRequestBusinessVoiceUploadUrl,
  useRecordBusinessReportCallOutcome,
  useSendBusinessReportFollowup,
  useUpdateBusinessManager,
  useUpdateBusinessSettings,
  type BusinessDailyReport,
  type BusinessManager,
  type BusinessManagerRole,
  type BusinessVoiceFeatures,
  type BusinessVoiceRecording,
  type BusinessVoiceUploadUrlInputContentType,
  type BusinessWorkspace,
} from '@workspace/api-client-react';
import {
  AlertTriangle, ArrowUpRight, AudioLines, Check, CheckCircle2, ChevronDown, CircleAlert,
  FileText, Headphones, LoaderCircle, MessageSquareText, Phone, Plus, RefreshCw,
  ShieldCheck, Sparkles, Trash2, Users, X,
} from 'lucide-react';
import { analyzeBusinessVoiceFile } from '../lib/business-voice-features';
import { localeTag, translateTemplate, useLocale } from '@/lib/locale';

const VOICE_TYPES: BusinessVoiceUploadUrlInputContentType[] = [
  'audio/wav', 'audio/mpeg', 'audio/mp4', 'audio/webm', 'audio/aac', 'audio/ogg',
];
const MAX_VOICE_FILE_BYTES = 20 * 1024 * 1024;

const roles: BusinessManagerRole[] = ['finance', 'sales', 'hr', 'production', 'marketing'];
const roleNames: Record<BusinessManagerRole, string> = {
  finance: 'Finance', sales: 'Sales', hr: 'HR', production: 'Production', marketing: 'Marketing',
};
const statusNames: Record<string, string> = {
  scheduled: 'Scheduled', awaiting_setup: 'Paused · WhatsApp setup', request_sent: 'Request sent',
  reminder_sent: 'Reminder sent', received: 'Report received', analyzing: 'Analysis in progress',
  analysis_unavailable: 'Analysis unavailable', needs_owner_review: 'Owner review', no_attention: 'No attention flagged',
  followup_sent: 'Question sent', followup_reply_received: 'Reply received', call_recommended: 'Call recommended',
  closed: 'Closed', missed: 'Missed today', failed: 'Could not send',
};
const statusTone: Record<string, string> = {
  received: 'bg-[#e7efe4] text-[#416c50]', no_attention: 'bg-[#e7efe4] text-[#416c50]',
  closed: 'bg-[#e9e8df] text-[#66746a]', needs_owner_review: 'bg-[#faead9] text-[#9b603e]',
  call_recommended: 'bg-[#f7e4dc] text-[#a24f3d]', failed: 'bg-[#f7e4dc] text-[#a24f3d]',
  missed: 'bg-[#f7e4dc] text-[#a24f3d]', awaiting_setup: 'bg-[#faead9] text-[#9b603e]',
  analysis_unavailable: 'bg-[#eeece3] text-[#76786d]',
};

function dateTime(value?: string | null) {
  if (!value) return 'Not recorded';
  return `${new Intl.DateTimeFormat(localeTag(), {
    day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata',
  }).format(new Date(value))} IST`;
}
function friendlyError(error: unknown) {
  if (typeof error === 'object' && error && 'data' in error) {
    const data = error.data;
    if (typeof data === 'object' && data && 'error' in data && typeof data.error === 'string') return data.error;
  }
  return 'We couldn’t save that change. Your records are unchanged. Please try again.';
}
function todayLabel(value?: string) {
  const date = value ? new Date(`${value}T12:00:00`) : new Date();
  return new Intl.DateTimeFormat(localeTag(), { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Asia/Kolkata' }).format(date);
}
function Skeleton() {
  return <div aria-label="Loading business workspace" className="space-y-5" data-testid="business-loading">
    <div className="h-36 animate-pulse rounded-2xl bg-[#e9e6da]" />
    <div className="grid gap-4 sm:grid-cols-3">{[0, 1, 2].map((n) => <div key={n} className="h-28 animate-pulse rounded-2xl bg-[#e9e6da]" />)}</div>
    <div className="h-72 animate-pulse rounded-2xl bg-[#e9e6da]" />
  </div>;
}

function Readiness({ workspace }: { workspace: BusinessWorkspace }) {
  const { readiness } = workspace;
  const ready = readiness.dailyReady;
  return <section data-testid="business-readiness" className={`rounded-2xl border p-4 sm:p-5 ${ready ? 'border-[#d1ddcc] bg-[#edf3e9]' : 'border-[#e9d4c0] bg-[#fbf0e4]'}`}>
    <div className="flex items-start gap-3">
      <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${ready ? 'bg-[#dce9d8] text-[#477255]' : 'bg-[#f2dfc9] text-[#a26743]'}`}><ShieldCheck size={18} /></span>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2"><h2 className="font-display text-sm font-extrabold">Daily report delivery</h2>
          <span className={`rounded-full px-2.5 py-1 text-[10px] font-bold ${ready ? 'bg-[#dce9d8] text-[#477255]' : 'bg-[#f2dfc9] text-[#9b603e]'}`}>{ready ? 'Ready' : 'Paused'}</span>
          <span className="ml-auto text-[10px] text-[#819087]">Shared WhatsApp setup lives in Settings</span>
        </div>
        <p className="mt-1 text-xs leading-5 text-[#68776d]">{readiness.message}</p>
        {!ready && readiness.missing.length > 0 && <p className="mt-2 text-[11px] font-semibold text-[#986345]">Still needed: {readiness.missing.map((item) => item.replaceAll('_', ' ')).join(' · ')}</p>}
        <p className="mt-2 text-[11px] text-[#778279]">Requests run at 10:00 and reminders at 10:15 IST on the server. A queued or paused request is not a sent message.</p>
      </div>
    </div>
  </section>;
}

function ManagerForm({ manager, pending, onCancel, onSubmit, defaultRole }: {
  manager?: BusinessManager; pending: boolean; onCancel: () => void;
  defaultRole?: BusinessManagerRole;
  onSubmit: (values: { name: string; role: BusinessManagerRole; phone: string; consentGrantedAt: string; consentEvidence: string }) => void;
}) {
  const [name, setName] = useState(manager?.name ?? '');
  const [role, setRole] = useState<BusinessManagerRole>(manager?.role ?? defaultRole ?? 'finance');
  const [phone, setPhone] = useState(manager?.phone ?? '');
  const [consentAt, setConsentAt] = useState(manager?.consentGrantedAt ? manager.consentGrantedAt.slice(0, 16) : '');
  const [evidence, setEvidence] = useState(manager?.consentEvidence ?? '');
  const [confirmed, setConfirmed] = useState(manager?.whatsappConsentConfirmed ?? false);
  const [issue, setIssue] = useState('');
  return <form onSubmit={(event) => {
    event.preventDefault();
    if (!confirmed || !consentAt || evidence.trim().length < 8 || phone.replace(/\D/g, '').length < 8 || !name.trim()) {
      setIssue('Add the manager details and record their WhatsApp opt-in before saving.'); return;
    }
    setIssue('');
    onSubmit({ name: name.trim(), role, phone: phone.trim(), consentGrantedAt: new Date(consentAt).toISOString(), consentEvidence: evidence.trim() });
  }} className="space-y-4 rounded-2xl border border-[#dfdacd] bg-[#f8f6ee] p-4 sm:p-5" data-testid="form-business-manager">
    <div className="flex items-start justify-between gap-3"><div><h3 className="font-display text-sm font-extrabold">{manager ? 'Update manager' : 'Add a manager'}</h3><p className="mt-1 text-xs text-[#77847a]">Only register someone who agreed to receive these WhatsApp reports.</p></div>
      <button type="button" onClick={onCancel} aria-label="Close manager form" data-testid="button-close-manager-form" className="rounded-lg p-1.5 text-[#718077] hover:bg-[#ece9df]"><X size={16} /></button>
    </div>
    <div className="grid gap-3 sm:grid-cols-2">
      <label className="block text-xs font-bold text-[#496257]">Manager name<input required maxLength={120} value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" className="mt-1.5 h-10 w-full rounded-xl border border-[#dcd7ca] bg-[#fffdf7] px-3 text-sm font-normal outline-none focus:ring-2 focus:ring-[#7b9d86]" /></label>
      <label className="block text-xs font-bold text-[#496257]">Role<select value={role} onChange={(e) => setRole(e.target.value as BusinessManagerRole)} className="mt-1.5 h-10 w-full rounded-xl border border-[#dcd7ca] bg-[#fffdf7] px-3 text-sm font-normal outline-none focus:ring-2 focus:ring-[#7b9d86]">{roles.map((item) => <option key={item} value={item}>{roleNames[item]}</option>)}</select></label>
      <label className="block text-xs font-bold text-[#496257] sm:col-span-2">WhatsApp number<input required inputMode="tel" autoComplete="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+91 98xx xxx xxx" className="mt-1.5 h-10 w-full rounded-xl border border-[#dcd7ca] bg-[#fffdf7] px-3 font-mono-ui text-sm font-normal outline-none focus:ring-2 focus:ring-[#7b9d86]" /></label>
    </div>
    <div className="space-y-3 rounded-xl border border-[#eadac8] bg-[#fffaf2] p-3.5">
      <label className="flex items-start gap-2.5 text-xs font-semibold leading-5 text-[#6e5745]"><input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} className="mt-0.5 h-4 w-4 accent-[#286252]" />I confirm this manager explicitly opted in to receiving daily WhatsApp report requests.</label>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-[11px] font-bold text-[#765f4d]">When permission was given<input type="datetime-local" required value={consentAt} onChange={(e) => setConsentAt(e.target.value)} className="mt-1.5 h-10 w-full rounded-lg border border-[#e3d5c5] bg-[#fffdf8] px-2 text-xs font-normal" /></label>
        <label className="block text-[11px] font-bold text-[#765f4d]">Permission evidence<textarea required minLength={8} maxLength={500} value={evidence} onChange={(e) => setEvidence(e.target.value)} placeholder="For example: agreed in person on 12 June." className="mt-1.5 min-h-10 w-full rounded-lg border border-[#e3d5c5] bg-[#fffdf8] p-2 text-xs font-normal" /></label>
      </div>
    </div>
    {issue && <p role="alert" className="text-xs font-semibold text-[#a04c3b]">{issue}</p>}
    <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end"><button type="button" onClick={onCancel} className="h-10 rounded-xl border border-[#dedacf] px-4 text-xs font-bold text-[#65766c]">Cancel</button><button disabled={pending} className="inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-[#286252] px-4 text-xs font-bold text-[#fbf7ec] disabled:opacity-60">{pending && <LoaderCircle size={14} className="animate-spin" />}{pending ? 'Saving…' : manager ? 'Save manager' : 'Add manager'}</button></div>
  </form>;
}

function ManagerRow({ manager, busy, onEdit, onDeactivate }: {
  manager: BusinessManager; busy: boolean; onEdit: () => void; onDeactivate: () => void;
}) {
  return <article className={`flex flex-col gap-3 px-4 py-4 sm:flex-row sm:items-center sm:justify-between ${!manager.active ? 'opacity-60' : ''}`} data-testid={`manager-row-${manager.id}`}>
    <div className="flex min-w-0 items-center gap-3"><span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#e9eee4] font-display text-xs font-extrabold text-[#4a6b59]">{manager.name.split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase()}</span>
      <div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><h3 data-user-content="true" className="truncate text-sm font-bold">{manager.name}</h3><span className="rounded-full bg-[#eeece3] px-2 py-0.5 text-[10px] font-bold text-[#6c776e]">{roleNames[manager.role]}</span>{!manager.active && <span className="text-[10px] font-bold text-[#8a8175]">Inactive</span>}</div>
        <p className="mt-1 font-mono-ui text-[10px] text-[#7b877e]">{manager.phone} <span className="mx-1">·</span>{manager.whatsappConsentConfirmed ? 'Opt-in recorded' : 'No opt-in'}</p>
      </div>
    </div>
    {manager.active && <div className="flex gap-2 pl-[52px] sm:pl-0"><button onClick={onEdit} disabled={busy} data-testid={`button-edit-manager-${manager.id}`} className="rounded-lg border border-[#e2ded2] px-3 py-2 text-[11px] font-bold text-[#567164] hover:bg-[#f5f2e9]">Edit details</button><button onClick={onDeactivate} disabled={busy} data-testid={`button-deactivate-manager-${manager.id}`} className="rounded-lg px-3 py-2 text-[11px] font-bold text-[#9a6550] hover:bg-[#f8eae2]">{busy ? 'Updating…' : 'Deactivate'}</button></div>}
  </article>;
}

function ReportCard({ report, busy, onFollowup, onCall, onClose }: {
  report: BusinessDailyReport; busy: boolean; onFollowup: () => void; onCall: () => void; onClose: () => void;
}) {
  const status = report.status as string;
  const attention = report.financialSignal === 'needs_review' || status === BusinessReportStatus.needs_owner_review || status === BusinessReportStatus.call_recommended;
  const canFollowup = Boolean(report.draftQuestion) && !report.followupSentAt && ([BusinessReportStatus.needs_owner_review, BusinessReportStatus.analysis_unavailable, BusinessReportStatus.received] as string[]).includes(report.status);
  const canCall = status === BusinessReportStatus.call_recommended && Boolean(report.followupReplyReceivedAt) && report.followupAssessment !== 'addressed' && !report.manualCallCompletedAt;
  const canClose = status !== BusinessReportStatus.closed && Boolean(report.reportReceivedAt || report.followupReplyReceivedAt || report.manualCallCompletedAt);
  const phoneHref = `tel:${report.managerPhone.replace(/[^\d+]/g, '')}`;
  return <article data-testid={`report-card-${report.id}`} className="border-b border-[#eeeadf] px-4 py-5 last:border-0 sm:px-5">
    <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2"><h3 data-user-content="true" className="font-display text-base font-extrabold">{report.managerName}</h3><span className="text-[10px] font-semibold uppercase tracking-[.12em] text-[#819087]">{roleNames[report.managerRole]}</span>
          <span className={`rounded-full px-2.5 py-1 text-[10px] font-bold ${statusTone[status] || 'bg-[#eeece3] text-[#68766c]'}`} data-testid={`report-status-${report.id}`}>{statusNames[status] || status.replaceAll('_', ' ')}</span>
          {attention && <span className="inline-flex items-center gap-1 text-[10px] font-bold text-[#a45c3e]"><AlertTriangle size={12} />Human review</span>}
        </div>
        <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 font-mono-ui text-[10px] text-[#859087]"><span>{report.managerPhone}</span><span>Report · {dateTime(report.reportReceivedAt)}</span>{report.requestSentAt && <span>Request · {dateTime(report.requestSentAt)}</span>}</div>
        {report.lastError && <p role="status" className="mt-3 rounded-lg bg-[#fbede5] px-3 py-2 text-xs text-[#a04c3b]">{report.lastError}</p>}
        {report.reportText ? <div className="mt-4 rounded-xl border border-[#ebe7dc] bg-[#faf8f1] p-3.5"><div className="mb-1.5 flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[.12em] text-[#7e887e]"><FileText size={12} />Manager report</div><p className="whitespace-pre-wrap text-sm leading-6 text-[#425a4f]">{report.reportText}</p></div> : <p className="mt-3 text-xs text-[#8a9188]">No report text received yet.</p>}
        {report.summary && <div className="mt-3 rounded-xl bg-[#edf2e8] px-3.5 py-3"><p className="text-[10px] font-bold uppercase tracking-[.12em] text-[#66806f]">SIE reading · suggestion only</p><p data-user-content="true" className="mt-1 text-sm leading-5 text-[#455f51]">{report.summary}</p></div>}
        {report.financialSignal && <div className={`mt-3 rounded-xl border px-3.5 py-3 ${report.financialSignal === 'needs_review' ? 'border-[#ecd4bf] bg-[#fbf1e6]' : 'border-[#e7e4d8] bg-[#f7f5ed]'}`}>
          <p className="text-[10px] font-bold uppercase tracking-[.12em] text-[#86694e]">Finance signal · {report.financialSignal.replaceAll('_', ' ')}</p>
          {report.financialReason && <p data-user-content="true" className="mt-1 text-xs leading-5 text-[#6e6659]">{report.financialReason}</p>}
          {report.financialEvidenceRefs.length > 0 && <p className="mt-2 text-[10px] text-[#7f7769]">Evidence: {report.financialEvidenceRefs.join(', ')}</p>}
          <p className="mt-1.5 text-[10px] leading-4 text-[#8b8071]">Unverified suggestion from the manager’s report—not an account or verified comparison.</p>
        </div>}
        {report.ownerQuestion && <div className="mt-3 rounded-xl border border-[#dfe6d9] bg-[#f4f6ef] px-3.5 py-3"><p className="text-[10px] font-bold uppercase tracking-[.12em] text-[#708272]">Owner-approved question sent</p><p data-user-content="true" className="mt-1 text-sm leading-5">{report.ownerQuestion}</p><p className="mt-1.5 text-[10px] text-[#849087]">{dateTime(report.followupSentAt)}</p></div>}
        {report.followupReplyText && <div className="mt-3 rounded-xl border border-[#e7dfcf] bg-[#fbf7ed] px-3.5 py-3"><p className="text-[10px] font-bold uppercase tracking-[.12em] text-[#8a7457]">Manager’s reply · {dateTime(report.followupReplyReceivedAt)}</p><p data-user-content="true" className="mt-1 whitespace-pre-wrap text-sm leading-5">{report.followupReplyText}</p>{report.followupAssessmentNote && <p className="mt-2 border-t border-[#e9e1d2] pt-2 text-xs leading-5 text-[#756a59]">Assessment suggestion: <span data-user-content="true">{report.followupAssessmentNote}</span></p>}</div>}
        {report.manualCallCompletedAt && <p className="mt-3 rounded-xl bg-[#e8efe5] px-3.5 py-3 text-xs leading-5 text-[#4e6e57]">Manual call logged · {Math.floor((report.manualCallDurationSeconds ?? 0) / 60)}m {(report.manualCallDurationSeconds ?? 0) % 60}s · {dateTime(report.manualCallCompletedAt)}<br /><span data-user-content="true">{report.manualCallOutcome}</span></p>}
        {report.ownerNote && <p className="mt-2 text-xs leading-5 text-[#79847b]"><span>Owner note:</span> <span data-user-content="true">{report.ownerNote}</span></p>}
      </div>
      <div className="flex shrink-0 flex-wrap gap-2 lg:w-[190px] lg:flex-col">
        {canFollowup && <button onClick={onFollowup} disabled={busy} data-testid={`button-review-question-${report.id}`} className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#286252] px-3 py-2.5 text-xs font-bold text-[#fbf7ec] hover:bg-[#1e5144]"><MessageSquareText size={14} />Review question</button>}
        {canCall && <button onClick={onCall} disabled={busy} data-testid={`button-start-call-${report.id}`} className="inline-flex items-center justify-center gap-2 rounded-xl border border-[#e6d2c2] bg-[#fffaf3] px-3 py-2.5 text-xs font-bold text-[#9b5f41] hover:bg-[#fbf0e4]"><Phone size={14} />Log a manual call</button>}
        {canClose && <button onClick={onClose} disabled={busy} data-testid={`button-close-report-${report.id}`} className="inline-flex items-center justify-center gap-2 rounded-xl border border-[#e0ded2] px-3 py-2.5 text-xs font-bold text-[#68796e] hover:bg-[#f3f1e8]"><Check size={14} />Close report</button>}
        {status === BusinessReportStatus.awaiting_setup && <p className="text-[10px] leading-4 text-[#927057] lg:text-center">Paused until WhatsApp setup is ready.</p>}
      </div>
    </div>
  </article>;
}

function PrivateVoicePlayback({ recording }: { recording: BusinessVoiceRecording }) {
  const [open, setOpen] = useState(false);
  const [audioUrl, setAudioUrl] = useState('');
  const audioQuery = useGetBusinessVoiceRecordingAudio(recording.id, {
    query: { enabled: open, queryKey: getGetBusinessVoiceRecordingAudioQueryKey(recording.id) },
  });
  useEffect(() => {
    if (!open || !audioQuery.data) {
      setAudioUrl('');
      return;
    }
    const url = URL.createObjectURL(audioQuery.data);
    setAudioUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [open, audioQuery.data]);

  return <div className="mt-3">
    {!open ? <button type="button" onClick={() => setOpen(true)} data-testid={`button-playback-${recording.id}`} className="inline-flex items-center gap-2 rounded-lg border border-[#dfe2d7] bg-[#f8f9f3] px-3 py-2 text-[11px] font-bold text-[#4e6d5a] hover:bg-[#eef2e9]"><Headphones size={14} />Load private audio</button>
      : audioQuery.isLoading ? <div className="flex items-center gap-2 py-2 text-xs text-[#78857b]" role="status"><LoaderCircle size={14} className="animate-spin" />Loading private playback…</div>
      : audioQuery.isError ? <div className="flex flex-wrap items-center gap-2 text-xs text-[#a04c3b]" role="alert">Playback unavailable<button type="button" onClick={() => audioQuery.refetch()} className="font-bold underline">Try again</button><button type="button" onClick={() => setOpen(false)} className="font-bold underline">Close</button></div>
      : audioUrl ? <div className="flex flex-wrap items-center gap-2"><audio controls preload="none" src={audioUrl} aria-label={translateTemplate('Private audio recording: {fileName}', { fileName: recording.fileName })} className="h-10 w-full max-w-md" /><button type="button" onClick={() => setOpen(false)} className="text-[10px] font-bold text-[#718077] underline">Close player</button></div>
      : <div role="status" className="text-xs text-[#78857b]">Preparing private playback…</div>}
  </div>;
}

function VoiceFeatureGrid({ features }: { features: BusinessVoiceFeatures }) {
  const stats = [
    ['Speech rate', features.speechRateWpm == null ? 'Not available' : `${Math.round(features.speechRateWpm)} wpm`],
    ['Estimated silence', `${features.silencePercent}% · ${features.longPauseCount} long pauses`],
    ['Pitch median', features.medianPitchHz == null ? 'Not available' : `${features.medianPitchHz} Hz`],
    ['Pitch variation', features.pitchVariationPercent == null ? 'Not available' : `${features.pitchVariationPercent}%`],
  ];
  return <dl className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">{stats.map(([label, value]) => <div key={label} className="rounded-lg bg-[#f6f5ee] px-2.5 py-2"><dt className="text-[9px] font-bold uppercase tracking-[.1em] text-[#839087]">{label}</dt><dd className="mt-1 text-[11px] font-semibold text-[#4d6558]">{value}</dd></div>)}</dl>;
}

export default function BusinessPage({ departmentFilter }: { departmentFilter?: BusinessManagerRole }) {
  const { t } = useLocale();
  const queryClient = useQueryClient();
  const query = useGetBusinessWorkspace({ query: { queryKey: getGetBusinessWorkspaceQueryKey() } });
  const updateSettings = useUpdateBusinessSettings();
  const createManager = useCreateBusinessManager();
  const updateManager = useUpdateBusinessManager();
  const deactivateManager = useDeactivateBusinessManager();
  const sendFollowup = useSendBusinessReportFollowup();
  const recordCall = useRecordBusinessReportCallOutcome();
  const closeReport = useCloseBusinessDailyReport();
  const requestVoiceUpload = useRequestBusinessVoiceUploadUrl();
  const createVoiceRecording = useCreateBusinessVoiceRecording();
  const deleteVoiceRecording = useDeleteBusinessVoiceRecording();
  const [formManager, setFormManager] = useState<BusinessManager | null | undefined>(undefined);
  const [followupReport, setFollowupReport] = useState<BusinessDailyReport | null>(null);
  const [followupQuestion, setFollowupQuestion] = useState('');
  const [callReport, setCallReport] = useState<BusinessDailyReport | null>(null);
  const [callOutcome, setCallOutcome] = useState('');
  const [callStartedAt, setCallStartedAt] = useState<number | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const [ownerNoteReport, setOwnerNoteReport] = useState<BusinessDailyReport | null>(null);
  const [ownerNote, setOwnerNote] = useState('');
  const [mutationError, setMutationError] = useState('');
  const [success, setSuccess] = useState('');
  const [showInactive, setShowInactive] = useState(false);
  const [onlyAttention, setOnlyAttention] = useState(false);
  const [voiceKind, setVoiceKind] = useState<'baseline' | 'explanation'>(BusinessVoiceRecordingKind.baseline);
  const [voiceManagerId, setVoiceManagerId] = useState('');
  const [voiceReportId, setVoiceReportId] = useState('');
  const [voiceFile, setVoiceFile] = useState<File | null>(null);
  const [voiceConsent, setVoiceConsent] = useState(false);
  const [voiceError, setVoiceError] = useState('');
  const [voicePhase, setVoicePhase] = useState('');
  const workspace = query.data;
  const pending = updateSettings.isPending || createManager.isPending || updateManager.isPending || deactivateManager.isPending || sendFollowup.isPending || recordCall.isPending || closeReport.isPending;
  const departmentReports = (workspace?.reports ?? []).filter((report) =>
    !departmentFilter || report.managerRole === departmentFilter,
  );
  const departmentManagers = (workspace?.managers ?? []).filter((manager) =>
    !departmentFilter || manager.role === departmentFilter,
  );
  const reports = useMemo(() => departmentReports.filter((report) => !onlyAttention ||
    report.status === BusinessReportStatus.needs_owner_review || report.status === BusinessReportStatus.call_recommended || report.financialSignal === 'needs_review'
  ), [workspace?.reports, departmentFilter, onlyAttention]);
  const activeManagers = departmentManagers.filter((manager) => showInactive || manager.active);
  useEffect(() => {
    if (callStartedAt === null) return;
    const timer = window.setInterval(() => setElapsed(Math.floor((Date.now() - callStartedAt) / 1000)), 500);
    return () => window.clearInterval(timer);
  }, [callStartedAt]);
  const refresh = async () => queryClient.invalidateQueries({ queryKey: getGetBusinessWorkspaceQueryKey() });
  const runMutation = async (action: () => Promise<unknown>, message: string) => {
    setMutationError(''); setSuccess('');
    try { await action(); await refresh(); setSuccess(message); return true; }
    catch (error) { setMutationError(friendlyError(error)); return false; }
  };

  if (query.isLoading) return <div className="page-enter space-y-6"><header><p className="font-mono-ui text-[10px] uppercase tracking-[.2em] text-[#d07156]">Private operations desk</p><h1 className="font-display mt-2 text-3xl font-extrabold tracking-tight">Business pulse</h1></header><Skeleton /></div>;
  if (query.isError || !workspace) return <section role="alert" data-testid="business-load-error" className="mx-auto max-w-xl rounded-2xl border border-[#e5c9ba] bg-[#fcf3eb] p-8 text-center">
    <CircleAlert className="mx-auto text-[#b65f48]" size={22} /><h1 className="font-display mt-3 text-xl font-extrabold">Your business desk didn’t load</h1>
    <p className="mt-2 text-sm leading-6 text-[#7c766c]">Your owner-private reports are safe. Check your connection and try again.</p>
    <button onClick={() => query.refetch()} data-testid="button-retry-business" className="mt-5 inline-flex h-10 items-center gap-2 rounded-xl bg-[#286252] px-4 text-xs font-bold text-[#fbf7ec]"><RefreshCw size={14} />Try again</button>
  </section>;

  const beginFollowup = (report: BusinessDailyReport) => { setFollowupReport(report); setFollowupQuestion(report.draftQuestion ?? ''); setMutationError(''); };
  const submitFollowup = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!followupReport || followupQuestion.trim().length < 8) return;
    const ok = await runMutation(() => sendFollowup.mutateAsync({ reportId: followupReport.id, data: { question: followupQuestion.trim() } }), 'Owner-approved question sent to the manager.');
    if (ok) setFollowupReport(null);
  };
  const submitManager = async (values: { name: string; role: BusinessManagerRole; phone: string; consentGrantedAt: string; consentEvidence: string }) => {
    const editing = formManager;
    const ok = await runMutation(() => editing
      ? updateManager.mutateAsync({ managerId: editing.id, data: { ...values, whatsappConsentConfirmed: true } })
      : createManager.mutateAsync({ data: { ...values, whatsappConsentConfirmed: true, active: true } }),
    editing ? 'Manager details updated.' : 'Manager added with opt-in recorded.');
    if (ok) setFormManager(undefined);
  };
  const submitCall = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!callReport || !callOutcome.trim()) return;
    const durationSeconds = Math.min(600, Math.max(1, elapsed || 1));
    const ok = await runMutation(() => recordCall.mutateAsync({ reportId: callReport.id, data: { durationSeconds, outcome: callOutcome.trim() } }), 'Manual call outcome recorded.');
    if (ok) { setCallReport(null); setCallStartedAt(null); setCallOutcome(''); setElapsed(0); }
  };
  const submitClose = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!ownerNoteReport) return;
    const ok = await runMutation(() => closeReport.mutateAsync({ reportId: ownerNoteReport.id, data: ownerNote.trim() ? { ownerNote: ownerNote.trim() } : {} }), 'Report closed.');
    if (ok) { setOwnerNoteReport(null); setOwnerNote(''); }
  };
  const selectedVoiceReport = departmentReports.find((report) => String(report.id) === voiceReportId);
  const voiceManagerForUpload = voiceKind === BusinessVoiceRecordingKind.explanation
    ? selectedVoiceReport?.managerId
    : Number(voiceManagerId) || undefined;
  const submitVoiceUpload = async (event: React.FormEvent) => {
    event.preventDefault();
    setVoiceError('');
    if (!voiceFile || !voiceManagerForUpload) {
      setVoiceError(voiceKind === BusinessVoiceRecordingKind.explanation ? 'Choose the report this explanation belongs to.' : 'Choose a manager for this baseline.');
      return;
    }
    if (!voiceConsent) {
      setVoiceError('Confirm that every recorded speaker consented before continuing.');
      return;
    }
    if (!VOICE_TYPES.includes(voiceFile.type as BusinessVoiceUploadUrlInputContentType)) {
      setVoiceError('Choose a WAV, MP3, MP4, WebM, AAC, or OGG audio file.');
      return;
    }
    if (voiceFile.size > MAX_VOICE_FILE_BYTES) {
      setVoiceError('Choose an audio file no larger than 20 MB.');
      return;
    }
    if (voiceFile.name.length > 160) {
      setVoiceError('The file name must be 160 characters or fewer.');
      return;
    }
    try {
      setVoicePhase('Analyzing audio on this device…');
      const features = await analyzeBusinessVoiceFile(voiceFile);
      if (features.durationSeconds > 300) throw new Error('Voice checks support recordings up to five minutes.');
      setVoicePhase('Requesting private upload…');
      const upload = await requestVoiceUpload.mutateAsync({
        data: {
          managerId: voiceManagerForUpload,
          fileName: voiceFile.name,
          fileSizeBytes: voiceFile.size,
          contentType: voiceFile.type as BusinessVoiceUploadUrlInputContentType,
        },
      });
      setVoicePhase('Uploading original audio…');
      const response = await fetch(upload.uploadURL, {
        method: 'PUT',
        headers: { 'Content-Type': voiceFile.type },
        body: voiceFile,
      });
      if (!response.ok) throw new Error('Private audio upload failed. Please try again.');
      setVoicePhase('Saving recording…');
      await createVoiceRecording.mutateAsync({
        data: {
          managerId: voiceManagerForUpload,
          reportId: voiceKind === BusinessVoiceRecordingKind.explanation ? Number(voiceReportId) : null,
          kind: voiceKind,
          objectPath: upload.objectPath,
          fileName: voiceFile.name,
          fileSizeBytes: voiceFile.size,
          contentType: voiceFile.type as BusinessVoiceUploadUrlInputContentType,
          consentConfirmed: true,
          consentEvidence: 'Owner attestation: every recorded speaker consented to recording retention and analysis.',
          features,
        },
      });
      await refresh();
      setVoicePhase('');
      setVoiceFile(null);
      setVoiceConsent(false);
      const input = document.getElementById('business-voice-file') as HTMLInputElement | null;
      if (input) input.value = '';
      setSuccess('Voice recording saved privately. It remains here until you delete it.');
    } catch (error) {
      setVoicePhase('');
      setVoiceError(error instanceof Error ? error.message : friendlyError(error));
    }
  };
  const removeVoiceRecording = async (recording: BusinessVoiceRecording) => {
    const approved = window.confirm(translateTemplate(
      'Permanently delete “{fileName}” and its saved analysis? This cannot be undone.',
      { fileName: recording.fileName },
    ));
    if (!approved) return;
    setVoiceError('');
    try {
      await deleteVoiceRecording.mutateAsync({ recordingId: recording.id });
      await refresh();
      setSuccess('Recording and saved analysis permanently deleted.');
    } catch (error) {
      setVoiceError(friendlyError(error));
    }
  };

  return <div className="page-enter space-y-6 pb-10" data-testid="page-business">
    <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div><p className="font-mono-ui text-[10px] uppercase tracking-[.2em] text-[#d07156]">Owner-private operations desk</p>
        <h1 className="font-display mt-2 text-3xl font-extrabold tracking-[-.04em] md:text-[2.45rem]">{departmentFilter ? `${roleNames[departmentFilter]} operations` : 'Business pulse'}</h1>
        <p className="mt-2 text-sm text-[#718076]">{todayLabel(workspace.today)} <span className="mx-1.5 text-[#c5c0b4]">/</span>{departmentFilter ? translateTemplate('Showing {role} managers and their reports.', { role: t(roleNames[departmentFilter]) }) : 'Finance, sales, people, production and marketing—one clear view.'}</p>
      </div>
      <div className="flex items-center gap-2 rounded-xl border border-[#e3ded2] bg-[#fbfaf5] px-3 py-2 text-[11px] font-semibold text-[#60756a]"><ShieldCheck size={14} className="text-[#4b7b5d]" />Private to your owner account</div>
    </header>

    {success && <div role="status" data-testid="business-mutation-success" className="flex items-center gap-2 rounded-xl border border-[#d1ddcc] bg-[#edf3e9] px-4 py-3 text-xs font-semibold text-[#477255]"><CheckCircle2 size={16} />{success}<button onClick={() => setSuccess('')} aria-label="Dismiss success" className="ml-auto p-1"><X size={14} /></button></div>}
    {mutationError && <div role="alert" data-testid="business-mutation-error" className="flex items-center gap-2 rounded-xl border border-[#e5c9ba] bg-[#fcf3eb] px-4 py-3 text-xs font-semibold text-[#a04c3b]"><CircleAlert size={16} />{mutationError}<button onClick={() => setMutationError('')} aria-label="Dismiss error" className="ml-auto p-1"><X size={14} /></button></div>}

    <Readiness workspace={workspace} />
    <section className="grid gap-3 sm:grid-cols-3" aria-label="Today's report overview">
      <div className="rounded-2xl border border-[#e4dfd3] bg-[#fbfaf5] p-4"><div className="flex items-center justify-between"><p className="text-xs font-semibold text-[#77847a]">Active managers</p><Users size={16} className="text-[#658171]" /></div><p className="font-display mt-3 text-2xl font-extrabold">{departmentManagers.filter((item) => item.active).length}<span className="ml-1.5 text-xs font-semibold text-[#879187]">{departmentFilter ? roleNames[departmentFilter] : 'of 5 roles'}</span></p></div>
      <div className="rounded-2xl border border-[#e4dfd3] bg-[#fbfaf5] p-4"><div className="flex items-center justify-between"><p className="text-xs font-semibold text-[#77847a]">Reports received</p><CheckCircle2 size={16} className="text-[#658171]" /></div><p className="font-display mt-3 text-2xl font-extrabold">{departmentReports.filter((report) => report.reportReceivedAt).length}<span className="ml-1.5 text-xs font-semibold text-[#879187]">today</span></p></div>
      <div className="rounded-2xl border border-[#e4dfd3] bg-[#fbfaf5] p-4"><div className="flex items-center justify-between"><p className="text-xs font-semibold text-[#77847a]">Needs your decision</p><AlertTriangle size={16} className="text-[#b87550]" /></div><p className="font-display mt-3 text-2xl font-extrabold">{departmentReports.filter((report) => report.status === BusinessReportStatus.needs_owner_review || report.status === BusinessReportStatus.call_recommended || report.financialSignal === 'needs_review').length}<span className="ml-1.5 text-xs font-semibold text-[#879187]">items</span></p></div>
    </section>

    <section className="rounded-2xl border border-[#e4dfd3] bg-[#fbfaf5]" data-testid="section-business-managers">
      <header className="flex flex-col gap-3 border-b border-[#ece8de] px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-5">
        <div><div className="flex items-center gap-2"><h2 className="font-display text-base font-extrabold">Manager roster</h2><span className="rounded-full bg-[#eeece3] px-2 py-0.5 text-[10px] font-bold text-[#707b70]">{departmentManagers.filter((item) => item.active).length} active</span></div><p className="mt-1 text-xs text-[#849087]">Report requests go only to managers with recorded opt-in.</p></div>
        <div className="flex gap-2"><button onClick={() => setShowInactive((value) => !value)} aria-pressed={showInactive} className="inline-flex items-center gap-1.5 rounded-xl border border-[#e2ded2] px-3 py-2 text-[11px] font-bold text-[#66796e] hover:bg-[#f5f2e9]">{showInactive ? 'Hide inactive' : 'Show inactive'}<ChevronDown size={13} /></button><button onClick={() => { setFormManager(null); setMutationError(''); }} data-testid="button-add-manager" className="inline-flex items-center gap-2 rounded-xl bg-[#286252] px-3 py-2 text-[11px] font-bold text-[#fbf7ec] hover:bg-[#1e5144]"><Plus size={14} />Add manager</button></div>
      </header>
      {formManager !== undefined && <div className="border-b border-[#ece8de] p-4 sm:p-5"><ManagerForm manager={formManager ?? undefined} defaultRole={departmentFilter} pending={createManager.isPending || updateManager.isPending} onCancel={() => setFormManager(undefined)} onSubmit={submitManager} /></div>}
      {activeManagers.length ? <div className="divide-y divide-[#eeeadf]">{activeManagers.map((manager) => <ManagerRow key={manager.id} manager={manager} busy={deactivateManager.isPending || updateManager.isPending} onEdit={() => setFormManager(manager)} onDeactivate={() => {
        if (window.confirm(translateTemplate(
          'Deactivate {name}? They will no longer be part of future report requests.',
          { name: manager.name },
        ))) void runMutation(() => deactivateManager.mutateAsync({ managerId: manager.id }), translateTemplate('{name} deactivated.', { name: manager.name }));
      }} />)}</div> : <div className="px-5 py-10 text-center"><span className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl bg-[#edf0e7] text-[#5f7e70]"><Users size={19} /></span><h3 className="font-display mt-3 text-sm font-extrabold">Your roster starts here</h3><p className="mx-auto mt-1 max-w-sm text-xs leading-5 text-[#7b877f]">Add a manager and record their WhatsApp opt-in before they can be included in daily reporting.</p><button onClick={() => setFormManager(null)} className="mt-3 text-xs font-bold text-[#397061]">Add first manager</button></div>}
    </section>

    <section className="rounded-2xl border border-[#e4dfd3] bg-[#fbfaf5]" data-testid="section-daily-reports">
      <header className="flex flex-col gap-3 border-b border-[#ece8de] px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-5">
        <div><div className="flex items-center gap-2"><h2 className="font-display text-base font-extrabold">Today’s reports</h2><span className="font-mono-ui text-[10px] text-[#879187]">{departmentReports.length} total</span></div><p className="mt-1 text-xs text-[#849087]">Scheduling and reminders are server-run; this page does not trigger them.</p></div>
        <button type="button" aria-pressed={onlyAttention} onClick={() => setOnlyAttention((value) => !value)} className={`rounded-xl border px-3 py-2 text-[11px] font-bold transition-colors ${onlyAttention ? 'border-[#e8d0bc] bg-[#fbf0e5] text-[#9b603e]' : 'border-[#e2ded2] text-[#68796e] hover:bg-[#f5f2e9]'}`}>{onlyAttention ? 'Showing decisions' : 'Show decisions only'}</button>
      </header>
      {reports.length ? reports.map((report) => <ReportCard key={report.id} report={report} busy={pending} onFollowup={() => beginFollowup(report)} onCall={() => {
        setCallReport(report); setCallOutcome(''); setElapsed(0); setCallStartedAt(Date.now()); setMutationError('');
      }} onClose={() => { setOwnerNoteReport(report); setOwnerNote(report.ownerNote ?? ''); }} />) : <div className="px-5 py-12 text-center" data-testid="empty-business-reports">
        <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#edf0e7] text-[#5f7e70]"><MessageSquareText size={20} /></span>
        <h3 className="font-display mt-4 text-sm font-extrabold">{onlyAttention ? 'Nothing needs a decision right now.' : 'No daily reports yet.'}</h3>
        <p className="mx-auto mt-1 max-w-md text-xs leading-5 text-[#77857b]">{onlyAttention ? 'When a manager’s report raises a concern or needs clarification, it will appear here.' : 'Once managers are active and WhatsApp is ready, the server requests reports at 10:00 IST and sends a reminder at 10:15. Queued requests are never shown as sent.'}</p>
      </div>}
    </section>

    <section className="overflow-hidden rounded-2xl border border-[#e4dfd3] bg-[#fbfaf5]" data-testid="section-business-voice">
      <header className="flex items-start gap-3 border-b border-[#ece8de] px-4 py-4 sm:px-5">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#e8eee4] text-[#567564]"><AudioLines size={17} /></span>
        <div><h2 className="font-display text-base font-extrabold">Saved voice references</h2><p className="mt-1 max-w-3xl text-xs leading-5 text-[#78857b]">Owner-uploaded audio only. No phone capture or automatic recording. Audio stays private and is retained until you permanently delete it.</p></div>
      </header>
      <div className="grid gap-5 p-4 sm:p-5 xl:grid-cols-[.9fr_1.1fr]">
        <form onSubmit={submitVoiceUpload} className="space-y-4 rounded-2xl border border-[#e5e1d6] bg-[#f8f7f0] p-4" data-testid="form-business-voice-upload">
          <div><h3 className="font-display text-sm font-extrabold">Add a voice clip</h3><p className="mt-1 text-[11px] leading-5 text-[#7b877e]">Pitch and pause measurements run locally. SIE transcription runs only when both the business-wide AI switch and this module’s analysis opt-in are on, and may use credits.</p></div>
          <label className="block text-xs font-bold text-[#496257]">Recording type
            <select disabled={Boolean(voicePhase)} value={voiceKind} onChange={(event) => { setVoiceKind(event.target.value as 'baseline' | 'explanation'); setVoiceError(''); }} className="mt-1.5 h-10 w-full rounded-xl border border-[#dcd7ca] bg-[#fffdf7] px-3 text-sm font-normal disabled:opacity-60">
              <option value={BusinessVoiceRecordingKind.baseline}>Manager baseline</option>
              <option value={BusinessVoiceRecordingKind.explanation}>Explanation clip for a report</option>
            </select>
          </label>
          {voiceKind === BusinessVoiceRecordingKind.baseline && <p className="-mt-2 text-[10px] leading-4 text-[#849087]">Use a typical, manager-only clip. This becomes the reference for later comparisons.</p>}
          {voiceKind === BusinessVoiceRecordingKind.baseline ? <label className="block text-xs font-bold text-[#496257]">Manager
            <select required disabled={Boolean(voicePhase)} value={voiceManagerId} onChange={(event) => setVoiceManagerId(event.target.value)} className="mt-1.5 h-10 w-full rounded-xl border border-[#dcd7ca] bg-[#fffdf7] px-3 text-sm font-normal disabled:opacity-60">
              <option value="">Choose a manager</option>{departmentManagers.filter((manager) => manager.active).map((manager) => <option data-user-content="true" key={manager.id} value={manager.id}>{manager.name} · {t(roleNames[manager.role])}</option>)}
            </select>
          </label> : <label className="block text-xs font-bold text-[#496257]">Linked report
            <select required disabled={Boolean(voicePhase)} value={voiceReportId} onChange={(event) => setVoiceReportId(event.target.value)} className="mt-1.5 h-10 w-full rounded-xl border border-[#dcd7ca] bg-[#fffdf7] px-3 text-sm font-normal disabled:opacity-60">
              <option value="">Choose a manager report</option>{departmentReports.map((report) => <option data-user-content="true" key={report.id} value={report.id}>{report.managerName} · {t(roleNames[report.managerRole])} · {report.reportDate}</option>)}
            </select>
          </label>}
          <label className="block text-xs font-bold text-[#496257]">Audio file<input id="business-voice-file" disabled={Boolean(voicePhase)} type="file" accept="audio/wav,audio/mpeg,audio/mp4,audio/webm,audio/aac,audio/ogg" onChange={(event) => {
            const selected = event.target.files?.[0] ?? null;
            setVoiceError('');
            if (selected && !VOICE_TYPES.includes(selected.type as BusinessVoiceUploadUrlInputContentType)) {
              setVoiceFile(null); setVoiceError('Unsupported audio format. Choose WAV, MP3, MP4, WebM, AAC, or OGG.'); event.target.value = ''; return;
            }
            if (selected && selected.size > MAX_VOICE_FILE_BYTES) {
              setVoiceFile(null); setVoiceError('This file is over the 20 MB limit.'); event.target.value = ''; return;
            }
            setVoiceFile(selected);
          }} className="mt-1.5 block w-full cursor-pointer rounded-xl border border-[#dcd7ca] bg-[#fffdf7] p-2 text-xs file:mr-3 file:rounded-lg file:border-0 file:bg-[#e9eee4] file:px-3 file:py-2 file:text-[11px] file:font-bold file:text-[#4d6d59]" />
            <span className="mt-1 block text-[10px] font-normal text-[#879087]">WAV, MP3, MP4, WebM, AAC, OGG · up to 20 MB and 5 minutes.</span>
          </label>
          <div className="rounded-xl border border-[#e9d9c7] bg-[#fffaf2] p-3">
            <p className="text-[10px] font-bold uppercase tracking-[.1em] text-[#886e52]">Use a clean single-speaker clip</p>
            <p className="mt-1 text-[11px] leading-5 text-[#796d5d]">Mixed two-person call audio cannot be attributed to one person. For a comparison, upload a manager-only voice note or isolated segment—not a mixed call.</p>
          </div>
          <label className="flex items-start gap-2.5 rounded-xl border border-[#e9d9c7] bg-[#fffaf2] p-3 text-[11px] font-semibold leading-5 text-[#6c5744]">
            <input type="checkbox" disabled={Boolean(voicePhase)} checked={voiceConsent} onChange={(event) => setVoiceConsent(event.target.checked)} className="mt-0.5 h-4 w-4 shrink-0 accent-[#286252] disabled:opacity-60" />
            I confirm every person whose voice is recorded in this file consented to recording retention and analysis.
          </label>
          {voiceError && <p role="alert" data-testid="voice-upload-error" className="rounded-lg bg-[#fbede5] px-3 py-2 text-xs leading-5 text-[#a04c3b]">{voiceError}</p>}
          {voicePhase && <p role="status" aria-live="polite" data-testid="voice-upload-progress" className="flex items-center gap-2 text-xs font-semibold text-[#567564]"><LoaderCircle size={14} className="animate-spin" />{voicePhase}</p>}
          <button type="submit" disabled={Boolean(voicePhase) || !voiceFile || !voiceConsent || (voiceKind === BusinessVoiceRecordingKind.baseline ? !voiceManagerId : !voiceReportId)} data-testid="button-upload-business-voice" className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-[#286252] px-4 text-xs font-bold text-[#fbf7ec] hover:bg-[#1e5144] disabled:cursor-not-allowed disabled:opacity-50">
            {voicePhase ? <LoaderCircle size={14} className="animate-spin" /> : <Plus size={14} />}{voicePhase ? 'Working…' : 'Analyze locally & save clip'}
          </button>
          <p className="text-[10px] leading-4 text-[#879087]">The original file is uploaded directly to private storage using a short-lived signed URL. It is never sent to a public endpoint.</p>
        </form>

        <div className="min-w-0">
          <div className="flex items-center justify-between gap-3"><div><h3 className="font-display text-sm font-extrabold">Saved recordings</h3><p className="mt-1 text-[11px] text-[#849087]">{workspace.voiceRecordings.length} private {workspace.voiceRecordings.length === 1 ? 'clip' : 'clips'}</p></div><span className="rounded-full bg-[#e8eee4] px-2.5 py-1 text-[10px] font-bold text-[#567564]">Owner managed</span></div>
          {workspace.voiceRecordings.length ? <div className="mt-3 space-y-3">{workspace.voiceRecordings.map((recording) => <article key={recording.id} data-testid={`voice-recording-${recording.id}`} className="rounded-xl border border-[#e7e3d8] bg-[#fffdf7] p-3.5">
            <div className="flex items-start justify-between gap-3"><div className="flex min-w-0 items-start gap-2.5"><span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#eaf0e7] text-[#587763]"><Headphones size={15} /></span><div className="min-w-0"><div className="flex flex-wrap items-center gap-1.5"><h4 className="truncate text-xs font-bold text-[#365548]">{recording.managerName}</h4><span className="rounded-full bg-[#eeece3] px-2 py-0.5 text-[9px] font-bold text-[#6e796f]">{recording.kind === BusinessVoiceRecordingKind.baseline ? 'Baseline' : 'Explanation clip'}</span>{recording.isCurrentBaseline && <span className="rounded-full bg-[#e5efdf] px-2 py-0.5 text-[9px] font-bold text-[#4a7455]">Current baseline</span>}</div>
                <p className="mt-1 truncate text-[10px] text-[#859087]"><span data-user-content="true">{recording.fileName}</span> · {Math.floor(recording.features.durationSeconds / 60)}:{String(Math.floor(recording.features.durationSeconds % 60)).padStart(2, '0')} · {recording.analysisStatus.replaceAll('_', ' ')}{recording.reportId ? ` · Linked report ${workspace.reports.find((report) => report.id === recording.reportId)?.reportDate ?? `#${recording.reportId}`}` : ' · Manager baseline'}</p>
              </div></div>
              <button type="button" onClick={() => void removeVoiceRecording(recording)} disabled={deleteVoiceRecording.isPending} aria-label={translateTemplate('Permanently delete {fileName}', { fileName: recording.fileName })} data-testid={`button-delete-voice-${recording.id}`} className="rounded-lg p-2 text-[#9b6550] hover:bg-[#f8eae2] disabled:opacity-50"><Trash2 size={15} /></button>
            </div>
            <VoiceFeatureGrid features={recording.features} />
            {recording.voiceDifferencePercent != null && <div className="mt-3 rounded-lg border border-[#e8dfcf] bg-[#faf5eb] px-3 py-2.5"><p className="text-[10px] font-bold uppercase tracking-[.1em] text-[#8b704f]">Acoustic difference from baseline · {recording.voiceDifferencePercent}%</p>{recording.voiceDifferenceNote && <p className="mt-1 text-[10px] leading-4 text-[#7e735f]">{recording.voiceDifferenceNote}</p>}<p className="mt-1 text-[10px] leading-4 text-[#827768]">Not calibrated. This is not a stress, honesty, or deception score.</p></div>}
            {recording.voiceDifferencePercent == null && recording.kind === BusinessVoiceRecordingKind.explanation && <p className="mt-2 text-[10px] leading-4 text-[#827768]">{recording.voiceDifferenceNote || 'Acoustic difference from baseline is unavailable for this clip.'}</p>}
            <PrivateVoicePlayback recording={recording} />
            {recording.transcript ? <details className="mt-3 rounded-lg border border-[#e6e2d8] bg-[#f9f8f2] px-3 py-2"><summary className="cursor-pointer text-[10px] font-bold text-[#66786c]">SIE transcription</summary><p className="mt-2 whitespace-pre-wrap text-xs leading-5 text-[#506457]">{recording.transcript}</p></details>
              : <p className="mt-2 text-[10px] leading-4 text-[#879087]">SIE transcription only runs when report analysis is enabled, and may use SIE credits. {workspace.settings.aiAnalysisEnabled ? 'No transcript is available for this clip.' : 'Report analysis is currently off.'}</p>}
            <p className="mt-2 text-[9px] leading-4 text-[#92968d]">Saved on {dateTime(recording.createdAt)} · owner attestation recorded · audio remains private until deleted</p>
          </article>)}</div> : <div className="mt-4 rounded-xl border border-dashed border-[#dcded3] bg-[#f8f8f2] px-4 py-9 text-center">
            <span className="mx-auto flex h-10 w-10 items-center justify-center rounded-xl bg-[#e8eee4] text-[#587763]"><AudioLines size={17} /></span><h4 className="font-display mt-3 text-xs font-extrabold">No saved voice clips</h4><p className="mx-auto mt-1 max-w-xs text-[11px] leading-5 text-[#7e8a80]">A manager-only baseline can be used for comparison with an isolated explanation clip.</p>
          </div>}
        </div>
      </div>
    </section>

    <section className="rounded-2xl border border-[#d9dfd1] bg-[#edf1e8] p-4 sm:p-5" data-testid="section-business-ai-setting">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#dce7d7] text-[#52755c]"><Sparkles size={18} /></span>
        <div className="flex-1"><div className="flex flex-wrap items-center gap-2"><h2 className="font-display text-sm font-extrabold">Manager-report AI opt-in</h2><span className={`rounded-full px-2 py-1 text-[10px] font-bold ${workspace.settings.aiConfigured ? 'bg-[#dce9d8] text-[#477255]' : 'bg-[#f1e4d6] text-[#946644]'}`}>{workspace.settings.aiConfigured ? 'SIE configured' : 'SIE not configured'}</span></div>
          <p className="mt-1 max-w-2xl text-xs leading-5 text-[#6e7b70]">This module opt-in works only while business-wide AI is on in the Owner hub. SIE can summarize manager reports, flag financial concerns, and suggest a follow-up question. Review evidence before deciding.</p>
          <p className="mt-1 text-[10px] leading-4 text-[#7b877d]">If business-wide AI is off, manager reports are still saved, but no AI conclusion is generated.</p>
          <p className="mt-2 text-[11px] font-semibold text-[#795f47]">SIE credit usage applies when analysis runs. Enable only if you approve that use.</p>
          {!workspace.settings.aiConfigured && <p className="mt-1 text-[10px] text-[#8a7967]">This setting is unavailable until SIE is configured.</p>}
        </div>
        <label className={`flex shrink-0 items-center gap-2.5 rounded-xl border border-[#d8dfd3] bg-[#f9faf5] px-3 py-2.5 text-xs font-bold ${!workspace.settings.aiConfigured ? 'opacity-55' : ''}`}>
          <input type="checkbox" aria-label="Enable SIE analysis of manager reports and finance summaries" checked={workspace.settings.aiAnalysisEnabled} disabled={!workspace.settings.aiConfigured || updateSettings.isPending} onChange={(event) => void runMutation(() => updateSettings.mutateAsync({ data: { aiAnalysisEnabled: event.target.checked } }), event.target.checked ? 'SIE analysis enabled.' : 'SIE analysis disabled.')} className="h-4 w-4 accent-[#286252]" />
          {updateSettings.isPending ? 'Saving…' : workspace.settings.aiAnalysisEnabled ? 'Enabled' : 'Off'}
        </label>
      </div>
    </section>

    {followupReport && <div role="presentation" className="fixed inset-0 z-50 flex items-end justify-center bg-[#1b3028]/40 p-0 backdrop-blur-[2px] sm:items-center sm:p-4" onMouseDown={(e) => { if (e.target === e.currentTarget) setFollowupReport(null); }}>
      <form onSubmit={submitFollowup} role="dialog" aria-modal="true" aria-labelledby="followup-dialog-title" className="w-full max-w-lg rounded-t-2xl border border-[#e4dfd3] bg-[#fbfaf5] p-5 shadow-2xl sm:rounded-2xl sm:p-6">
        <div className="flex items-start justify-between"><div><p className="font-mono-ui text-[9px] uppercase tracking-[.18em] text-[#d07156]">Owner approval required</p><h2 id="followup-dialog-title" className="font-display mt-1 text-lg font-extrabold">Review the follow-up</h2><p className="mt-1 text-xs text-[#77847a]">For {followupReport.managerName}. Nothing is sent until you approve it.</p></div><button type="button" aria-label="Close follow-up dialog" onClick={() => setFollowupReport(null)} className="rounded-lg p-1.5 text-[#718077] hover:bg-[#eeece3]"><X size={17} /></button></div>
        <label className="mt-5 block text-xs font-bold text-[#496257]">Question to send<textarea required minLength={8} maxLength={600} value={followupQuestion} onChange={(e) => setFollowupQuestion(e.target.value)} className="mt-1.5 min-h-28 w-full rounded-xl border border-[#dcd7ca] bg-[#fffdf7] p-3 text-sm font-normal leading-6 outline-none focus:ring-2 focus:ring-[#7b9d86]" /></label>
        <p className="mt-2 text-[10px] leading-4 text-[#8a8175]">This is your wording, edited and approved by you. WhatsApp follow-up readiness: {workspace.readiness.followupReady ? 'ready' : 'not ready'}.</p>
        <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end"><button type="button" onClick={() => setFollowupReport(null)} className="h-10 rounded-xl border border-[#dedacf] px-4 text-xs font-bold text-[#65766c]">Cancel</button><button disabled={sendFollowup.isPending || !workspace.readiness.followupReady || followupQuestion.trim().length < 8} className="inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-[#286252] px-4 text-xs font-bold text-[#fbf7ec] disabled:opacity-50">{sendFollowup.isPending ? <LoaderCircle size={14} className="animate-spin" /> : <MessageSquareText size={14} />}{sendFollowup.isPending ? 'Sending…' : 'Approve & send'}</button></div>
      </form>
    </div>}

    {callReport && <div role="presentation" className="fixed inset-0 z-50 flex items-end justify-center bg-[#1b3028]/40 p-0 backdrop-blur-[2px] sm:items-center sm:p-4" onMouseDown={(e) => { if (e.target === e.currentTarget) { setCallReport(null); setCallStartedAt(null); } }}>
      <form onSubmit={submitCall} role="dialog" aria-modal="true" aria-labelledby="call-dialog-title" className="w-full max-w-lg rounded-t-2xl border border-[#e4dfd3] bg-[#fbfaf5] p-5 shadow-2xl sm:rounded-2xl sm:p-6">
        <div className="flex items-start justify-between"><div><p className="font-mono-ui text-[9px] uppercase tracking-[.18em] text-[#d07156]">Human follow-up</p><h2 id="call-dialog-title" className="font-display mt-1 text-lg font-extrabold">Two-minute explanation call</h2><p className="mt-1 text-xs text-[#77847a]">Call <span data-user-content="true">{callReport.managerName}</span> to hear their explanation. This is a manual call, not an AI voice call.</p></div><button type="button" aria-label="Close call log" onClick={() => { setCallReport(null); setCallStartedAt(null); }} className="rounded-lg p-1.5 text-[#718077] hover:bg-[#eeece3]"><X size={17} /></button></div>
        <div className="mt-5 flex items-center justify-between rounded-xl border border-[#e9e3d7] bg-[#f7f5ed] p-4"><div><p className="text-[10px] font-bold uppercase tracking-[.12em] text-[#7d887e]">Call timer</p><p aria-live="off" className="font-mono-ui mt-1 text-2xl font-medium text-[#315a4c]">{String(Math.floor(elapsed / 60)).padStart(2, '0')}:{String(elapsed % 60).padStart(2, '0')}</p></div><a href={`tel:${callReport.managerPhone.replace(/[^\d+]/g, '')}`} data-testid={`link-call-manager-${callReport.id}`} className="inline-flex items-center gap-2 rounded-xl bg-[#286252] px-4 py-3 text-xs font-bold text-[#fbf7ec]"><Phone size={14} /><span>Call </span><span data-user-content="true">{callReport.managerName}</span><ArrowUpRight size={13} /></a></div>
        <p className="mt-2 text-[10px] leading-4 text-[#8b8174]">The timer starts when this log opens. Keep the call to about two minutes and enter the actual duration if different.</p>
        <label className="mt-4 block text-xs font-bold text-[#496257]">Duration in seconds (max 600)<input type="number" min={1} max={600} value={elapsed || ''} onChange={(e) => { const seconds = Math.max(0, Number(e.target.value)); setElapsed(seconds); if (callStartedAt !== null) setCallStartedAt(Date.now() - seconds * 1000); }} placeholder="120" className="mt-1.5 h-10 w-full rounded-xl border border-[#dcd7ca] bg-[#fffdf7] px-3 font-mono-ui text-sm font-normal" /></label>
        <label className="mt-3 block text-xs font-bold text-[#496257]">Call outcome<textarea required maxLength={1200} value={callOutcome} onChange={(e) => setCallOutcome(e.target.value)} placeholder="What did they clarify? What still needs a decision?" className="mt-1.5 min-h-24 w-full rounded-xl border border-[#dcd7ca] bg-[#fffdf7] p-3 text-sm font-normal leading-5" /></label>
        <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end"><button type="button" onClick={() => { setCallReport(null); setCallStartedAt(null); }} className="h-10 rounded-xl border border-[#dedacf] px-4 text-xs font-bold text-[#65766c]">Cancel</button><button disabled={recordCall.isPending || !callOutcome.trim()} className="inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-[#286252] px-4 text-xs font-bold text-[#fbf7ec] disabled:opacity-50">{recordCall.isPending && <LoaderCircle size={14} className="animate-spin" />}{recordCall.isPending ? 'Saving…' : 'Save call outcome'}</button></div>
      </form>
    </div>}

    {ownerNoteReport && <div role="presentation" className="fixed inset-0 z-50 flex items-end justify-center bg-[#1b3028]/40 p-0 backdrop-blur-[2px] sm:items-center sm:p-4" onMouseDown={(e) => { if (e.target === e.currentTarget) setOwnerNoteReport(null); }}>
      <form onSubmit={submitClose} role="dialog" aria-modal="true" aria-labelledby="close-dialog-title" className="w-full max-w-md rounded-t-2xl border border-[#e4dfd3] bg-[#fbfaf5] p-5 shadow-2xl sm:rounded-2xl sm:p-6">
        <div className="flex items-start justify-between"><div><p className="font-mono-ui text-[9px] uppercase tracking-[.18em] text-[#d07156]">Owner decision</p><h2 id="close-dialog-title" className="font-display mt-1 text-lg font-extrabold">Close this report?</h2><p className="mt-1 text-xs text-[#77847a]"><span data-user-content="true">{ownerNoteReport.managerName}</span> · {roleNames[ownerNoteReport.managerRole]}</p></div><button type="button" aria-label="Close report form" onClick={() => setOwnerNoteReport(null)} className="rounded-lg p-1.5 text-[#718077] hover:bg-[#eeece3]"><X size={17} /></button></div>
        <label className="mt-4 block text-xs font-bold text-[#496257]">Owner note <span className="font-normal text-[#879087]">optional</span><textarea maxLength={1200} value={ownerNote} onChange={(e) => setOwnerNote(e.target.value)} placeholder="Record the decision or context you want to keep." className="mt-1.5 min-h-24 w-full rounded-xl border border-[#dcd7ca] bg-[#fffdf7] p-3 text-sm font-normal leading-5" /></label>
        <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end"><button type="button" onClick={() => setOwnerNoteReport(null)} className="h-10 rounded-xl border border-[#dedacf] px-4 text-xs font-bold text-[#65766c]">Cancel</button><button disabled={closeReport.isPending} className="inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-[#286252] px-4 text-xs font-bold text-[#fbf7ec] disabled:opacity-50">{closeReport.isPending && <LoaderCircle size={14} className="animate-spin" />}Close report</button></div>
      </form>
    </div>}
  </div>;
}
