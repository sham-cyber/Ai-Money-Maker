import { useEffect, useMemo, useState } from 'react';
import { useUser } from '@clerk/react';
import { useQueryClient } from '@tanstack/react-query';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import {
  getGetAiCompanionCallReadinessQueryKey,
  getGetAiCompanionFinanceSummaryQueryKey,
  getGetAiCompanionSettingsQueryKey,
  getGetInvoiceFollowupSIESettingQueryKey,
  getListAiCompanionCallReviewsQueryKey,
  getListAiCompanionBankMessagesQueryKey,
  analyzeAiCompanionCallRecording,
  useDeleteAiCompanionCallReview,
  getListAiCompanionHealthEntriesQueryKey,
  getListAiCompanionSuggestionsQueryKey,
  useAnalyzeAiCompanionBankMessage,
  useCreateAiCompanionHealthEntry,
  useDeleteAiCompanionBankMessage,
  useDeleteAiCompanionData,
  useDeleteAiCompanionHealthEntry,
  useDeleteAiCompanionSuggestion,
  useGenerateAiCompanionSuggestion,
  useGetAiCompanionCallReadiness,
  useGetAiCompanionFinanceSummary,
  useGetAiCompanionSettings,
  useGetInvoiceFollowupSIESetting,
  useListAiCompanionBankMessages,
  useListAiCompanionCallReviews,
  type AiCompanionCallReview,
  useListAiCompanionHealthEntries,
  useListAiCompanionSuggestions,
  useReviewAiCompanionBankMessage,
  useUpdateAiCompanionHealthEntry,
  useUpdateAiCompanionSettings,
  type AiCompanionBankMessage,
  type AiCompanionHealthEntry,
  type AiCompanionHealthMetric,
  type AiCompanionSuggestionKind,
} from '@workspace/api-client-react';
import {
  Activity,
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  Check,
  CircleAlert,
  FileAudio,
  FileText,
  HeartPulse,
  Lightbulb,
  LockKeyhole,
  MessageSquareText,
  PhoneOff,
  Plus,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  Wallet,
  X,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form';
import { localeTag, translateTemplate, useLocale } from '@/lib/locale';

const healthMetrics: { key: AiCompanionHealthMetric; label: string; unit: string; hint: string; min: number; max: number }[] = [
  { key: 'weight_kg', label: 'Weight', unit: 'kg', hint: 'Body weight', min: 1, max: 1000 },
  { key: 'sleep_hours', label: 'Sleep', unit: 'hours', hint: 'Hours slept', min: 0, max: 24 },
  { key: 'activity_minutes', label: 'Activity', unit: 'minutes', hint: 'Movement minutes', min: 0, max: 1440 },
  { key: 'resting_heart_rate', label: 'Resting heart rate', unit: 'bpm', hint: 'Beats per minute', min: 20, max: 260 },
  { key: 'energy_rating', label: 'Energy', unit: 'out of 5', hint: 'Personal rating', min: 1, max: 5 },
];

const monthKeyNow = () => new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Kolkata',
  year: 'numeric',
  month: '2-digit',
}).format(new Date());
const formatDate = (value?: string | null) => value
  ? new Intl.DateTimeFormat(localeTag(), { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' }).format(new Date(value))
  : 'Date not recorded';
const rupees = (value?: number | null) => value == null ? '—' : new Intl.NumberFormat(localeTag(), {
  style: 'currency', currency: 'INR', maximumFractionDigits: 2,
}).format(value);
const titleCase = (value: string) => value.replaceAll('_', ' ').replace(/\b\w/g, (char) => char.toUpperCase());
const fieldClass = 'h-11 rounded-xl border-[#dedacf] bg-[#fffdf7] text-sm focus-visible:ring-[#6e9c7c]';
const labelClass = 'text-xs font-bold text-[#3b5d50]';
const mutedCopy = 'text-xs leading-5 text-[#78867d]';

const settingsSchema = z.object({
  suggestionsEnabled: z.boolean(),
  healthTrackingEnabled: z.boolean(),
  financeInsightsEnabled: z.boolean(),
  selectedHealthMetrics: z.array(z.enum(['weight_kg', 'sleep_hours', 'activity_minutes', 'resting_heart_rate', 'energy_rating'])),
  mealPreferences: z.string().max(1000),
  allergyNotes: z.string().max(1000),
  meetingPreferences: z.string().max(1000),
  entertainmentPreferences: z.string().max(1000),
});
const healthSchema = z.object({
  metric: z.enum(['weight_kg', 'sleep_hours', 'activity_minutes', 'resting_heart_rate', 'energy_rating']),
  value: z.coerce.number().min(0, 'Enter a value of zero or more.').max(1000000),
}).superRefine((values, ctx) => {
  const metric = healthMetrics.find((item) => item.key === values.metric);
  if (metric && (values.value < metric.min || values.value > metric.max)) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['value'], message: `Enter a value from ${metric.min} to ${metric.max} ${metric.unit}.` });
  }
});
const suggestionSchema = z.object({
  kind: z.enum(['meal', 'meeting', 'entertainment']),
  context: z.string().max(2000, 'Keep context under 2,000 characters.'),
});
const bankSchema = z.object({
  sourceText: z.string().trim().min(1, 'Paste a bank notification first.').max(5000),
});
const reviewSchema = z.object({
  transactionDate: z.string(),
  direction: z.enum(['inflow', 'outflow', 'unknown']),
  amount: z.coerce.number().nullable(),
  merchant: z.string().max(160),
  category: z.string().max(80),
});
type SettingsValues = z.infer<typeof settingsSchema>;
type HealthValues = z.infer<typeof healthSchema>;
type SuggestionValues = z.infer<typeof suggestionSchema>;
type BankValues = z.infer<typeof bankSchema>;
type ReviewValues = z.infer<typeof reviewSchema>;

function ErrorPanel({ retry, label }: { retry: () => void; label: string }) {
  return <div className="rounded-2xl border border-[#e5c9ba] bg-[#fcf3eb] p-5" role="alert" data-testid={`status-error-${label}`}>
    <div className="flex items-start gap-3"><CircleAlert size={18} className="mt-0.5 text-[#b65f48]" /><div className="flex-1"><p className="text-sm font-bold text-[#794d3f]">This section could not load</p><p className="mt-1 text-xs leading-5 text-[#88756b]">Your saved records have not been changed. Try again.</p></div><Button onClick={retry} variant="outline" data-testid={`button-retry-${label}`} className="h-9 rounded-xl border-[#dec9bc] text-xs"><RefreshCw size={13} />Retry</Button></div>
  </div>;
}

function requestErrorMessage(error: unknown): string {
  if (
    typeof error === 'object' &&
    error !== null &&
    'data' in error &&
    typeof error.data === 'object' &&
    error.data !== null &&
    'error' in error.data &&
    typeof error.data.error === 'string'
  ) {
    return error.data.error;
  }
  return 'That change could not be saved. Your records have not been changed. Please try again.';
}

const supportedAudioFormats = new Set(['wav', 'mp3', 'flac', 'm4a', 'ogg', 'webm', 'aac']);
const maxCallAudioBytes = 20 * 1024 * 1024;

function audioFormatFromFilename(fileName: string): string | null {
  const extension = fileName.split('.').pop()?.toLowerCase() ?? '';
  return supportedAudioFormats.has(extension) ? extension : null;
}

function durationLabel(durationMs: number | null): string {
  if (!durationMs || durationMs <= 0) return 'Duration not supplied';
  const seconds = Math.round(durationMs / 1000);
  const minutes = Math.floor(seconds / 60);
  return minutes ? `${minutes}m ${seconds % 60}s` : `${seconds}s`;
}

function Skeleton({ rows = 3 }: { rows?: number }) {
  return <div className="space-y-3" aria-label="Loading"><div className="h-8 w-40 animate-pulse rounded-lg bg-[#e9e5d9]" />{Array.from({ length: rows }, (_, i) => <div key={i} className="h-[76px] animate-pulse rounded-2xl bg-[#eeeadf]" />)}</div>;
}

function SectionTitle({ icon: Icon, eyebrow, title, detail }: { icon: typeof HeartPulse; eyebrow: string; title: string; detail: string }) {
  return <div className="flex items-start gap-3"><span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#e8eee5] text-[#4e7564]"><Icon size={18} /></span><div><p className="font-mono-ui text-[9px] uppercase tracking-[.18em] text-[#d07156]">{eyebrow}</p><h2 className="font-display mt-1 text-xl font-extrabold tracking-[-.025em] text-[#24473d]">{title}</h2><p className={`mt-1 ${mutedCopy}`}>{detail}</p></div></div>;
}

function ToggleRow({ title, detail, checked, disabled, onChange, testId }: {
  title: string; detail: string; checked: boolean; disabled?: boolean; onChange: (value: boolean) => void; testId: string;
}) {
  return <div className={`flex items-center justify-between gap-4 rounded-xl border border-[#e8e3d8] bg-[#fffdf7] px-4 py-3 ${disabled ? 'opacity-75' : ''}`}>
    <div><p className="text-sm font-bold text-[#35564a]">{title}</p><p className="mt-0.5 text-[11px] leading-5 text-[#849087]">{detail}</p></div>
    <button type="button" role="switch" aria-checked={checked} disabled={disabled} onClick={() => onChange(!checked)} data-testid={testId} className={`relative h-6 w-11 shrink-0 rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6e9c7c] focus-visible:ring-offset-2 ${checked ? 'bg-[#286252]' : 'bg-[#cbc9bd]'} disabled:cursor-not-allowed`}>
      <span className={`absolute top-1 h-4 w-4 rounded-full bg-[#fffdf7] shadow-sm transition-transform ${checked ? 'translate-x-6' : 'translate-x-1'}`} />
    </button>
  </div>;
}

function HealthEditForm({ entry, busy, onCancel, onSave }: {
  entry: AiCompanionHealthEntry; busy: boolean; onCancel: () => void; onSave: (id: number, values: { value: number }) => void;
}) {
  const form = useForm<{ value: number }>({
    resolver: zodResolver(z.object({ value: z.coerce.number().min(healthMetrics.find((item) => item.key === entry.metric)?.min ?? 0).max(healthMetrics.find((item) => item.key === entry.metric)?.max ?? 1000000) })),
    defaultValues: { value: entry.value },
  });
  return <Form {...form}><form onSubmit={form.handleSubmit((values) => onSave(entry.id, { value: Number(values.value) }))} className="mt-3 grid gap-2 sm:grid-cols-[1fr_auto_auto]">
    <FormField control={form.control} name="value" render={({ field }) => <FormItem><FormLabel className="sr-only">Corrected value</FormLabel><FormControl><Input {...field} type="number" step="any" data-testid={`input-health-edit-value-${entry.id}`} className={fieldClass} /></FormControl><FormMessage /></FormItem>} />
    <Button type="submit" disabled={busy} data-testid={`button-save-health-edit-${entry.id}`} className="h-11 rounded-xl bg-[#286252] text-[#fbf7ec]"><Check size={15} />Save</Button>
    <Button type="button" variant="outline" onClick={onCancel} data-testid={`button-cancel-health-edit-${entry.id}`} className="h-11 rounded-xl border-[#dedacf]"><X size={15} /><span className="sr-only">Cancel</span></Button>
  </form></Form>;
}

function BankReviewForm({ message, busy, onCancel, onReview }: {
  message: AiCompanionBankMessage; busy: boolean; onCancel: () => void; onReview: (id: number, values: ReviewValues, status: 'confirmed' | 'rejected') => void;
}) {
  const form = useForm<ReviewValues>({
    resolver: zodResolver(reviewSchema),
    defaultValues: {
      transactionDate: message.transactionDate?.slice(0, 10) || '',
      direction: message.direction,
      amount: message.amount,
      merchant: message.merchant || '',
      category: message.category || '',
    },
  });
  const values = form.watch();
  const canConfirm = Boolean(values.transactionDate && Number(values.amount) > 0 && values.direction !== 'unknown');
  const submit = (status: 'confirmed' | 'rejected') => form.handleSubmit((data) => onReview(message.id, data, status))();
  return <Form {...form}><div className="mt-4 rounded-xl border border-[#e8e3d8] bg-[#fbfaf5] p-4">
    <p className="mb-3 text-xs font-bold text-[#4d665b]">Check the extracted fields</p>
    <div className="grid gap-3 sm:grid-cols-2">
      <FormField control={form.control} name="transactionDate" render={({ field }) => <FormItem><FormLabel className={labelClass}>Transaction date</FormLabel><FormControl><Input {...field} type="date" data-testid={`input-bank-date-${message.id}`} className={fieldClass} /></FormControl><FormMessage /></FormItem>} />
      <FormField control={form.control} name="amount" render={({ field }) => <FormItem><FormLabel className={labelClass}>Amount (₹)</FormLabel><FormControl><Input ref={field.ref} name={field.name} onBlur={field.onBlur} value={field.value ?? ''} onChange={(event) => field.onChange(event.target.value === '' ? null : Number(event.target.value))} type="number" min="0" step="0.01" data-testid={`input-bank-amount-${message.id}`} className={fieldClass} /></FormControl><FormMessage /></FormItem>} />
      <FormField control={form.control} name="direction" render={({ field }) => <FormItem><FormLabel className={labelClass}>Direction</FormLabel><FormControl><select {...field} data-testid={`select-bank-direction-${message.id}`} className="h-11 w-full rounded-xl border border-[#dedacf] bg-[#fffdf7] px-3 text-sm"><option value="unknown">Choose direction</option><option value="inflow">Money in</option><option value="outflow">Money out</option></select></FormControl><FormMessage /></FormItem>} />
      <FormField control={form.control} name="merchant" render={({ field }) => <FormItem><FormLabel className={labelClass}>Merchant or sender</FormLabel><FormControl><Input {...field} data-testid={`input-bank-merchant-${message.id}`} className={fieldClass} /></FormControl><FormMessage /></FormItem>} />
      <FormField control={form.control} name="category" render={({ field }) => <FormItem className="sm:col-span-2"><FormLabel className={labelClass}>Category</FormLabel><FormControl><Input {...field} data-testid={`input-bank-category-${message.id}`} className={fieldClass} /></FormControl><FormMessage /></FormItem>} />
    </div>
    <p className="mt-3 text-[11px] leading-5 text-[#839087]">Confirm is available only when a date, positive amount, and direction are present.</p>
    <div className="mt-3 flex flex-wrap gap-2">
      <Button type="button" onClick={() => submit('confirmed')} disabled={busy || !canConfirm} data-testid={`button-confirm-bank-${message.id}`} className="h-9 rounded-xl bg-[#286252] text-xs text-[#fbf7ec] disabled:opacity-50"><Check size={14} />Confirm this entry</Button>
      <Button type="button" onClick={() => submit('rejected')} disabled={busy} data-testid={`button-reject-bank-${message.id}`} variant="outline" className="h-9 rounded-xl border-[#dedacf] text-xs">Reject</Button>
      <Button type="button" onClick={onCancel} data-testid={`button-cancel-bank-review-${message.id}`} variant="ghost" className="h-9 rounded-xl text-xs text-[#75847b]">Cancel</Button>
    </div>
  </div></Form>;
}

export default function CompanionPage() {
  useLocale();
  const queryClient = useQueryClient();
  const { isLoaded: userLoaded, user } = useUser();
  const ownerId = user?.id ?? null;
  const ownerQueryOptions = (baseKey: readonly unknown[]) => ({
    enabled: userLoaded && Boolean(ownerId),
    queryKey: [...baseKey, ownerId ?? 'signed-out'],
  });
  const aiMasterQuery = useGetInvoiceFollowupSIESetting({
    query: ownerQueryOptions(getGetInvoiceFollowupSIESettingQueryKey()),
  });
  const settingsQuery = useGetAiCompanionSettings({ query: ownerQueryOptions(getGetAiCompanionSettingsQueryKey()) });
  const healthQuery = useListAiCompanionHealthEntries({ query: ownerQueryOptions(getListAiCompanionHealthEntriesQueryKey()) });
  const suggestionsQuery = useListAiCompanionSuggestions({ query: ownerQueryOptions(getListAiCompanionSuggestionsQueryKey()) });
  const bankQuery = useListAiCompanionBankMessages({ query: ownerQueryOptions(getListAiCompanionBankMessagesQueryKey()) });
  const financeQuery = useGetAiCompanionFinanceSummary({ query: ownerQueryOptions(getGetAiCompanionFinanceSummaryQueryKey()) });
  const readinessQuery = useGetAiCompanionCallReadiness({ query: ownerQueryOptions(getGetAiCompanionCallReadinessQueryKey()) });
  const callReviewsQuery = useListAiCompanionCallReviews({ query: ownerQueryOptions(getListAiCompanionCallReviewsQueryKey()) });

  const updateSettings = useUpdateAiCompanionSettings();
  const createHealth = useCreateAiCompanionHealthEntry();
  const updateHealth = useUpdateAiCompanionHealthEntry();
  const deleteHealth = useDeleteAiCompanionHealthEntry();
  const generateSuggestion = useGenerateAiCompanionSuggestion();
  const deleteSuggestion = useDeleteAiCompanionSuggestion();
  const analyzeBank = useAnalyzeAiCompanionBankMessage();
  const reviewBank = useReviewAiCompanionBankMessage();
  const deleteBank = useDeleteAiCompanionBankMessage();
  const deleteAll = useDeleteAiCompanionData();
  const deleteCallReview = useDeleteAiCompanionCallReview();

  const [settingsInitialized, setSettingsInitialized] = useState(false);
  const [editingHealth, setEditingHealth] = useState<number | null>(null);
  const [reviewingBank, setReviewingBank] = useState<number | null>(null);
  const [confirmDeleteAll, setConfirmDeleteAll] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState('');
  const [callFile, setCallFile] = useState<File | null>(null);
  const [callLabel, setCallLabel] = useState('');
  const [callConsent, setCallConsent] = useState(false);
  const [callUploadError, setCallUploadError] = useState('');
  const [callUploadBusy, setCallUploadBusy] = useState(false);

  const settingsForm = useForm<SettingsValues>({
    resolver: zodResolver(settingsSchema),
    defaultValues: {
      suggestionsEnabled: false,
      healthTrackingEnabled: false,
      financeInsightsEnabled: false,
      selectedHealthMetrics: [],
      mealPreferences: '',
      allergyNotes: '',
      meetingPreferences: '',
      entertainmentPreferences: '',
    },
  });
  const healthForm = useForm<HealthValues>({
    resolver: zodResolver(healthSchema),
    defaultValues: { metric: 'weight_kg', value: 0 },
  });
  const suggestionForm = useForm<SuggestionValues>({
    resolver: zodResolver(suggestionSchema),
    defaultValues: { kind: 'meal', context: '' },
  });
  const bankForm = useForm<BankValues>({
    resolver: zodResolver(bankSchema),
    defaultValues: { sourceText: '' },
  });
  const selectedMetrics = settingsForm.watch('selectedHealthMetrics');
  const healthMetric = healthForm.watch('metric');
  const currentMonth = monthKeyNow();
  const defaultSettings: SettingsValues = {
    suggestionsEnabled: false,
    healthTrackingEnabled: false,
    financeInsightsEnabled: false,
    selectedHealthMetrics: [],
    mealPreferences: '',
    allergyNotes: '',
    meetingPreferences: '',
    entertainmentPreferences: '',
  };

  const healthEntries = healthQuery.data?.items ?? [];
  const suggestions = suggestionsQuery.data?.items ?? [];
  const bankMessages = bankQuery.data?.items ?? [];
  const callReviews = callReviewsQuery.data?.items ?? [];
  const summary = financeQuery.data?.items ?? [];
  const sortedSummary = useMemo(
    () => [...summary].sort((a, b) => b.month.localeCompare(a.month)),
    [summary],
  );
  const latestSummary = sortedSummary[0];
  const previousSummary = sortedSummary[1];
  const monthHealthEntries = useMemo(
    () => healthEntries.filter((entry) => entry.monthKey === currentMonth),
    [healthEntries, currentMonth],
  );
  const eligibleHealthMetrics = useMemo(
    () =>
      healthMetrics.filter(
        (metric) =>
          selectedMetrics.includes(metric.key) &&
          !monthHealthEntries.some((entry) => entry.metric === metric.key),
      ),
    [selectedMetrics, monthHealthEntries],
  );
  const healthTrends = useMemo(
    () =>
      healthMetrics
        .map((metric) => ({
          metric,
          entries: healthEntries
            .filter((entry) => entry.metric === metric.key)
            .sort((a, b) => a.monthKey.localeCompare(b.monthKey))
            .slice(-6),
        }))
        .filter((trend) => trend.entries.length > 1),
    [healthEntries],
  );
  const metricMeta = (metric: AiCompanionHealthMetric) =>
    healthMetrics.find((item) => item.key === metric) || healthMetrics[0];

  useEffect(() => {
    setSettingsInitialized(false);
    setEditingHealth(null);
    setReviewingBank(null);
    setCallFile(null);
    setCallLabel('');
    setCallConsent(false);
    setCallUploadError('');
    settingsForm.reset(defaultSettings);
  }, [ownerId, settingsForm]);

  useEffect(() => {
    if (settingsQuery.data && !settingsInitialized) {
      const settings = settingsQuery.data;
      settingsForm.reset({
        suggestionsEnabled: settings.suggestionsEnabled,
        healthTrackingEnabled: settings.healthTrackingEnabled,
        financeInsightsEnabled: settings.financeInsightsEnabled,
        selectedHealthMetrics: settings.selectedHealthMetrics,
        mealPreferences: settings.mealPreferences || '',
        allergyNotes: settings.allergyNotes || '',
        meetingPreferences: settings.meetingPreferences || '',
        entertainmentPreferences: settings.entertainmentPreferences || '',
      });
      setSettingsInitialized(true);
    }
  }, [settingsQuery.data, settingsInitialized, settingsForm]);

  useEffect(() => {
    if (
      eligibleHealthMetrics.length > 0 &&
      !eligibleHealthMetrics.some((metric) => metric.key === healthMetric)
    ) {
      healthForm.setValue('metric', eligibleHealthMetrics[0].key);
    }
  }, [eligibleHealthMetrics, healthMetric, healthForm]);

  const refresh = async (keys: 'all' | 'settings' | 'health' | 'suggestions' | 'bank' | 'finance' | 'calls' = 'all') => {
    const work = [];
    if (keys === 'all' || keys === 'settings') work.push(queryClient.invalidateQueries({ queryKey: getGetAiCompanionSettingsQueryKey() }));
    if (keys === 'all' || keys === 'health') work.push(queryClient.invalidateQueries({ queryKey: getListAiCompanionHealthEntriesQueryKey() }));
    if (keys === 'all' || keys === 'suggestions') work.push(queryClient.invalidateQueries({ queryKey: getListAiCompanionSuggestionsQueryKey() }));
    if (keys === 'all' || keys === 'bank') work.push(queryClient.invalidateQueries({ queryKey: getListAiCompanionBankMessagesQueryKey() }));
    if (keys === 'all' || keys === 'calls') work.push(queryClient.invalidateQueries({ queryKey: getListAiCompanionCallReviewsQueryKey() }));
    if (keys === 'all' || keys === 'finance' || keys === 'bank') work.push(queryClient.invalidateQueries({ queryKey: getGetAiCompanionFinanceSummaryQueryKey() }));
    if (keys === 'all') work.push(queryClient.invalidateQueries({ queryKey: getGetAiCompanionCallReadinessQueryKey() }));
    await Promise.all(work);
  };
  const perform = async (action: () => Promise<unknown>, success: string, keys: 'all' | 'settings' | 'health' | 'suggestions' | 'bank' | 'finance' | 'calls' = 'all') => {
    setError('');
    setFeedback('');
    try {
      await action();
      await refresh(keys);
      setFeedback(success);
      return true;
    } catch (caught) {
      setError(requestErrorMessage(caught));
      return false;
    }
  };

  const saveSettings = async (values: SettingsValues) => {
    await perform(() => updateSettings.mutateAsync({ data: {
      suggestionsEnabled: values.suggestionsEnabled,
      healthTrackingEnabled: values.healthTrackingEnabled,
      financeInsightsEnabled: values.financeInsightsEnabled,
      callInsightsEnabled: false,
      selectedHealthMetrics: values.selectedHealthMetrics,
      mealPreferences: values.mealPreferences.trim() || null,
      allergyNotes: values.allergyNotes.trim() || null,
      meetingPreferences: values.meetingPreferences.trim() || null,
      entertainmentPreferences: values.entertainmentPreferences.trim() || null,
    } }), 'Your companion preferences are saved.', 'settings');
  };
  const saveHealth = async (values: HealthValues) => {
    const meta = metricMeta(values.metric);
    const saved = await perform(() => createHealth.mutateAsync({ data: { metric: values.metric, value: Number(values.value), unit: meta.unit } }), 'Monthly self-reported value saved.', 'health');
    if (saved) healthForm.reset({ metric: values.metric, value: 0 });
  };
  const editHealth = async (id: number, values: { value: number; unit: string }) => {
    await perform(() => updateHealth.mutateAsync({ entryId: id, data: values }), 'Your correction is saved.', 'health');
    setEditingHealth(null);
  };
  const submitSuggestion = async (values: SuggestionValues) => {
    if (aiMasterQuery.data?.enabled !== true) {
      setError('Business AI is off or unavailable. Turn it on from the Owner dashboard before generating suggestions.');
      return;
    }
    const saved = await perform(() => generateSuggestion.mutateAsync({ data: { kind: values.kind, context: values.context.trim() } }), 'Suggestion saved to your list.', 'suggestions');
    if (saved) suggestionForm.reset({ kind: values.kind, context: '' });
  };
  const submitBank = async (values: BankValues) => {
    if (aiMasterQuery.data?.enabled !== true) {
      setError('Business AI is off or unavailable. Turn it on from the Owner dashboard before analyzing a bank message.');
      return;
    }
    const saved = await perform(() => analyzeBank.mutateAsync({ data: { sourceText: values.sourceText.trim() } }), 'Notification analyzed. Review the proposed fields before confirming.', 'bank');
    if (saved) bankForm.reset({ sourceText: '' });
  };
  const submitCallRecording = async () => {
    setCallUploadError('');
    if (aiMasterQuery.data?.enabled !== true) {
      setCallUploadError('Business AI is off or unavailable. Turn it on from the Owner dashboard before analyzing a call recording.');
      return;
    }
    if (!callFile) {
      setCallUploadError('Choose an audio recording first.');
      return;
    }
    const format = audioFormatFromFilename(callFile.name);
    if (!format) {
      setCallUploadError('Choose a WAV, MP3, FLAC, M4A, OGG, WebM, or AAC file.');
      return;
    }
    if (callFile.size > maxCallAudioBytes) {
      setCallUploadError('This recording is larger than the 20 MB limit.');
      return;
    }
    if (!callConsent) {
      setCallUploadError('Confirm that everyone in the recording agreed to its analysis.');
      return;
    }

    setCallUploadBusy(true);
    try {
      await analyzeAiCompanionCallRecording(callFile, {
        headers: {
          'x-audio-format': format,
          'x-call-consent': 'confirmed',
          ...(callLabel.trim() ? { 'x-call-label': encodeURIComponent(callLabel.trim().slice(0, 120)) } : {}),
        },
      });
      await refresh('calls');
      setFeedback('Transcript and AI review saved. The uploaded audio was not retained.');
      setCallFile(null);
      setCallLabel('');
      setCallConsent(false);
      const input = document.getElementById('call-recording-file') as HTMLInputElement | null;
      if (input) input.value = '';
    } catch (caught) {
      setCallUploadError(requestErrorMessage(caught));
    } finally {
      setCallUploadBusy(false);
    }
  };
  const submitReview = async (id: number, values: ReviewValues, status: 'confirmed' | 'rejected') => {
    await perform(() => reviewBank.mutateAsync({ messageId: id, data: {
      transactionDate: values.transactionDate || null,
      direction: values.direction,
      amount: values.amount == null || Number.isNaN(Number(values.amount)) ? null : Number(values.amount),
      merchant: values.merchant.trim() || null,
      category: values.category.trim() || null,
      status,
    } }), status === 'confirmed' ? 'Entry confirmed by you. It is not bank-verified.' : 'Proposal rejected.', 'bank');
    setReviewingBank(null);
  };
  const anyLoading = settingsQuery.isLoading || healthQuery.isLoading || suggestionsQuery.isLoading || bankQuery.isLoading || financeQuery.isLoading || readinessQuery.isLoading || callReviewsQuery.isLoading;
  const anyError = settingsQuery.isError || healthQuery.isError || suggestionsQuery.isError || bankQuery.isError || financeQuery.isError || readinessQuery.isError;

  return <div className="page-enter mx-auto max-w-[1180px] space-y-7 pb-10" data-testid="page-companion">
    <header className="relative overflow-hidden rounded-[1.65rem] border border-[#ded8c9] bg-[#edf1e8] px-5 py-6 sm:px-8 sm:py-8">
      <div className="pointer-events-none absolute -right-10 -top-16 h-64 w-64 rounded-full border-[1px] border-[#d5dfd3] opacity-70" />
      <div className="pointer-events-none absolute right-12 top-8 h-28 w-28 rounded-full bg-[#e2c8ab]/35" />
      <div className="relative grid gap-6 md:grid-cols-[1fr_auto] md:items-end">
        <div><p className="font-mono-ui text-[10px] uppercase tracking-[.2em] text-[#d07156]">A private owner workbench</p><h1 className="font-display mt-2 max-w-2xl text-3xl font-extrabold tracking-[-.045em] text-[#193e35] md:text-[2.6rem]">A little support, on your terms.</h1><p className="mt-3 max-w-2xl text-sm leading-6 text-[#68786f]">Keep personal preferences, monthly self-reports, useful suggestions and reviewed finance notes in one quiet place. You decide what to save.</p></div>
        <div className="flex items-center gap-2 rounded-xl border border-[#d9e0d5] bg-[#f8f8f1]/80 px-3 py-2.5 text-xs font-semibold text-[#557366]"><LockKeyhole size={15} />Private to your workspace</div>
      </div>
      <div className="relative mt-6 flex flex-wrap gap-2 text-[10px] font-semibold text-[#6e7e73]"><span className="rounded-full bg-[#f9f7ef] px-3 py-1.5">Daily suggestions</span><span className="rounded-full bg-[#f9f7ef] px-3 py-1.5">Self-reported tracking</span><span className="rounded-full bg-[#f9f7ef] px-3 py-1.5">Owner-reviewed finance</span></div>
    </header>

    {feedback && <div role="status" data-testid="status-companion-success" className="flex items-center gap-2 rounded-xl border border-[#cdddcf] bg-[#edf4eb] px-4 py-3 text-sm text-[#416b54]"><Check size={16} />{feedback}<button onClick={() => setFeedback('')} data-testid="button-dismiss-companion-success" className="ml-auto rounded p-1 hover:bg-[#e1ecdf]" aria-label="Dismiss success"><X size={14} /></button></div>}
    {error && <div role="alert" data-testid="status-companion-error" className="flex items-center gap-2 rounded-xl border border-[#e6c8ba] bg-[#fbede5] px-4 py-3 text-sm text-[#a04c3b]"><CircleAlert size={16} />{error}<button onClick={() => setError('')} data-testid="button-dismiss-companion-error" className="ml-auto rounded p-1" aria-label="Dismiss error"><X size={14} /></button></div>}
    {aiMasterQuery.data?.enabled === false && <div role="status" data-testid="notice-companion-ai-master-off" className="rounded-xl border border-[#ead9c6] bg-[#fbf3e8] px-4 py-3 text-xs leading-5 text-[#806d5d]">Business AI is off. Manual health entries and saved records remain available; AI suggestions, bank extraction, and call review are paused. Turn AI on from the Owner dashboard.</div>}
    {aiMasterQuery.isError && <div role="alert" className="rounded-xl border border-[#e6c8ba] bg-[#fbede5] px-4 py-3 text-xs text-[#a04c3b]">Business AI status could not be checked. AI actions are disabled until it can be loaded.</div>}
    {anyLoading && <section className="rounded-2xl border border-[#e5e0d5] bg-[#fbfaf5] p-5" data-testid="status-companion-loading"><Skeleton rows={2} /></section>}
    {anyError && <section className="grid gap-3 md:grid-cols-2" data-testid="status-companion-query-errors">
      {settingsQuery.isError && <ErrorPanel label="settings" retry={() => settingsQuery.refetch()} />}
      {healthQuery.isError && <ErrorPanel label="health" retry={() => healthQuery.refetch()} />}
      {suggestionsQuery.isError && <ErrorPanel label="suggestions" retry={() => suggestionsQuery.refetch()} />}
      {bankQuery.isError && <ErrorPanel label="bank" retry={() => bankQuery.refetch()} />}
      {financeQuery.isError && <ErrorPanel label="finance" retry={() => financeQuery.refetch()} />}
      {readinessQuery.isError && <ErrorPanel label="calls" retry={() => readinessQuery.refetch()} />}
      {callReviewsQuery.isError && <ErrorPanel label="call-reviews" retry={() => callReviewsQuery.refetch()} />}
    </section>}

    <section className="grid gap-6 lg:grid-cols-[1.05fr_.95fr]" aria-label="Companion preferences and health tracking">
      <article className="rounded-[1.5rem] border border-[#e2ddd1] bg-[#fbfaf5] p-5 sm:p-6" data-testid="section-companion-preferences">
        <SectionTitle icon={ShieldCheck} eyebrow="01 / Preferences" title="What feels useful?" detail="Turn each area on or off, and keep context in your own words." />
        {settingsQuery.isLoading ? <div className="mt-6"><Skeleton rows={3} /></div> : settingsQuery.isError ? <div className="mt-5"><ErrorPanel label="settings-inline" retry={() => settingsQuery.refetch()} /></div> : <Form {...settingsForm}>
          <form onSubmit={settingsForm.handleSubmit(saveSettings)} className="mt-5 space-y-4">
            <div className="space-y-2">
               <FormField control={settingsForm.control} name="suggestionsEnabled" render={({ field }) => <FormItem><ToggleRow title="Daily suggestions" detail="Meal, meeting and entertainment ideas; requested context and saved preferences go to SIE only when you generate one." checked={field.value} onChange={field.onChange} testId="switch-suggestions-enabled" /></FormItem>} />
               <FormField control={settingsForm.control} name="healthTrackingEnabled" render={({ field }) => <FormItem><ToggleRow title="Health tracking" detail="Monthly values you report yourself. They are not sent to SIE or used for diagnosis." checked={field.value} onChange={field.onChange} testId="switch-health-enabled" /></FormItem>} />
               <FormField control={settingsForm.control} name="financeInsightsEnabled" render={({ field }) => <FormItem><ToggleRow title="Finance insights" detail="Submitted bank text is sent to SIE for extraction; summaries use only what you confirm." checked={field.value} onChange={field.onChange} testId="switch-finance-enabled" /></FormItem>} />
               <ToggleRow title="Automatic call recording" detail="Unavailable in this web app. Upload a recording you made below for analysis." checked={false} disabled onChange={() => undefined} testId="switch-call-insights-disabled" />
            </div>
            <p className="text-[10px] leading-4 text-[#89938a]" data-testid="notice-companion-opt-out">Turning a feature off stops new requests; saved records remain until you delete them below.</p>
            <div className="rounded-xl border border-[#e8e3d8] bg-[#f7f5ee] p-4">
              <p className="text-xs font-bold text-[#456256]">Track these monthly measures</p>
              <div className="mt-3 flex flex-wrap gap-2">{healthMetrics.map((metric) => {
                const active = selectedMetrics.includes(metric.key);
                return <button type="button" key={metric.key} aria-pressed={active} onClick={() => settingsForm.setValue('selectedHealthMetrics', active ? selectedMetrics.filter((item) => item !== metric.key) : [...selectedMetrics, metric.key], { shouldDirty: true })} data-testid={`button-select-metric-${metric.key}`} className={`rounded-full border px-3 py-2 text-[11px] font-semibold transition-colors ${active ? 'border-[#9ab8a2] bg-[#e6efe4] text-[#3e6c58]' : 'border-[#dedacf] bg-[#fffdf7] text-[#78867d] hover:bg-[#f0eee5]'}`}>{metric.label}</button>;
              })}</div>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <FormField control={settingsForm.control} name="mealPreferences" render={({ field }) => <FormItem><FormLabel className={labelClass}>Meal preferences</FormLabel><FormControl><Textarea {...field} maxLength={1000} data-testid="input-meal-preferences" placeholder="Food preferences or routines" className="min-h-[82px] rounded-xl border-[#dedacf] bg-[#fffdf7] text-sm" /></FormControl><FormMessage /></FormItem>} />
              <FormField control={settingsForm.control} name="allergyNotes" render={({ field }) => <FormItem><FormLabel className={labelClass}>Allergy notes</FormLabel><FormControl><Textarea {...field} maxLength={1000} data-testid="input-allergy-notes" placeholder="Anything suggestions should avoid" className="min-h-[82px] rounded-xl border-[#dedacf] bg-[#fffdf7] text-sm" /></FormControl><FormMessage /></FormItem>} />
              <FormField control={settingsForm.control} name="meetingPreferences" render={({ field }) => <FormItem><FormLabel className={labelClass}>Meeting preferences</FormLabel><FormControl><Textarea {...field} maxLength={1000} data-testid="input-meeting-preferences" placeholder="Your usual meeting rhythm" className="min-h-[82px] rounded-xl border-[#dedacf] bg-[#fffdf7] text-sm" /></FormControl><FormMessage /></FormItem>} />
              <FormField control={settingsForm.control} name="entertainmentPreferences" render={({ field }) => <FormItem><FormLabel className={labelClass}>Entertainment preferences</FormLabel><FormControl><Textarea {...field} maxLength={1000} data-testid="input-entertainment-preferences" placeholder="What helps you switch off" className="min-h-[82px] rounded-xl border-[#dedacf] bg-[#fffdf7] text-sm" /></FormControl><FormMessage /></FormItem>} />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#ebe6da] pt-4"><p className="text-[10px] text-[#89938a]">Call insights remain off and cannot be enabled here.</p><Button type="submit" disabled={updateSettings.isPending} data-testid="button-save-companion-settings" className="h-10 rounded-xl bg-[#286252] px-4 text-xs font-bold text-[#fbf7ec] hover:bg-[#1e5144]">{updateSettings.isPending ? 'Saving preferences…' : 'Save preferences'}</Button></div>
          </form>
        </Form>}
      </article>

      <article className="rounded-[1.5rem] border border-[#e2ddd1] bg-[#fbfaf5] p-5 sm:p-6" data-testid="section-health-tracking">
        <SectionTitle icon={HeartPulse} eyebrow="02 / Self-reported" title="Monthly check-in" detail={`Your own numbers for ${new Intl.DateTimeFormat(localeTag(), { month: 'long', year: 'numeric', timeZone: 'Asia/Kolkata' }).format(new Date())}.`} />
        <div className="mt-4 flex items-start gap-2 rounded-xl border border-[#e4dfd3] bg-[#f7f5ee] px-3 py-2.5 text-[11px] leading-5 text-[#7c8174]" data-testid="notice-health-disclaimer"><Activity size={14} className="mt-0.5 shrink-0 text-[#738d79]" />This is self-reported tracking for your own reference, not medical advice or a clinical record.</div>
        {healthQuery.isLoading ? <div className="mt-5"><Skeleton rows={2} /></div> : healthQuery.isError ? <div className="mt-5"><ErrorPanel label="health-inline" retry={() => healthQuery.refetch()} /></div> : <>
          <Form {...healthForm}><form onSubmit={healthForm.handleSubmit(saveHealth)} className="mt-5 grid gap-3 sm:grid-cols-[1.2fr_.8fr_auto] sm:items-end">
            <FormField control={healthForm.control} name="metric" render={({ field }) => <FormItem><FormLabel className={labelClass}>Measure</FormLabel><FormControl><select {...field} disabled={!eligibleHealthMetrics.length} data-testid="select-health-metric" className={fieldClass}><option value="" disabled>Choose a measure</option>{eligibleHealthMetrics.map((metric) => <option key={metric.key} value={metric.key}>{metric.label}</option>)}</select></FormControl><FormMessage /></FormItem>} />
            <FormField control={healthForm.control} name="value" render={({ field }) => <FormItem><FormLabel className={labelClass}>Value <span className="font-normal text-[#8a958d]">({metricMeta(healthMetric).unit})</span></FormLabel><FormControl><Input {...field} disabled={!eligibleHealthMetrics.length} type="number" min={metricMeta(healthMetric).min} max={metricMeta(healthMetric).max} step="any" data-testid="input-health-value" className={fieldClass} /></FormControl><FormMessage /></FormItem>} />
            <Button type="submit" disabled={createHealth.isPending || !eligibleHealthMetrics.length || !settingsQuery.data?.healthTrackingEnabled} data-testid="button-add-health-entry" className="h-11 rounded-xl bg-[#286252] text-[#fbf7ec] disabled:opacity-50"><Plus size={15} />Add</Button>
          </form></Form>
          {!settingsQuery.data?.healthTrackingEnabled && <p className="mt-2 text-[11px] text-[#9a6a51]" data-testid="status-health-opt-in-required">Turn on health tracking in preferences before adding values.</p>}
          {settingsQuery.data?.healthTrackingEnabled && !selectedMetrics.length && <p className="mt-2 text-[11px] text-[#9a6a51]" data-testid="status-health-metric-required">Choose and save at least one measure in preferences first.</p>}
          {settingsQuery.data?.healthTrackingEnabled && selectedMetrics.length > 0 && !eligibleHealthMetrics.length && <p className="mt-2 text-[11px] text-[#78867d]" data-testid="status-health-month-complete">You have entered each selected measure for this month. You can correct or delete a value below.</p>}
          <div className="mt-5 border-t border-[#ebe6da] pt-4">
            <div className="mb-3 flex items-center justify-between"><p className="text-xs font-bold text-[#536b5e]">This month</p><span className="font-mono-ui text-[10px] text-[#8a948c]" data-testid="text-health-month">{currentMonth}</span></div>
            {!monthHealthEntries.length ? <div className="rounded-xl border border-dashed border-[#dcd7ca] bg-[#f8f6ef] px-4 py-5 text-center" data-testid="empty-health-entries"><p className="text-xs font-semibold text-[#697c70]">No check-ins for this month yet.</p><p className="mt-1 text-[11px] text-[#89938a]">Add only what you want to keep track of.</p></div> : <div className="space-y-2">{monthHealthEntries.map((entry) => {
              const meta = metricMeta(entry.metric);
              return <div key={entry.id} data-testid={`row-health-entry-${entry.id}`} className="rounded-xl border border-[#e8e3d8] bg-[#fffdf7] px-3.5 py-3">
                <div className="flex flex-wrap items-center justify-between gap-3"><div><p className="text-xs font-bold text-[#3d5b4d]">{meta.label}</p><p data-testid={`text-health-value-${entry.id}`} className="mt-1 font-display text-lg font-extrabold text-[#294a40]">{entry.value} <span className="font-sans text-xs font-medium text-[#7d8a80]">{entry.unit}</span></p><p className="mt-1 text-[10px] text-[#919a91]">Updated {formatDate(entry.updatedAt)}</p></div><div className="flex gap-1.5"><Button type="button" variant="outline" onClick={() => setEditingHealth(editingHealth === entry.id ? null : entry.id)} data-testid={`button-edit-health-${entry.id}`} className="h-8 rounded-lg border-[#dedacf] px-2.5 text-[10px]">Correct</Button><Button type="button" variant="ghost" disabled={deleteHealth.isPending} onClick={() => { if (window.confirm(translateTemplate('Delete this self-reported monthly value?', {}))) void perform(() => deleteHealth.mutateAsync({ entryId: entry.id }), 'Monthly value deleted.', 'health'); }} data-testid={`button-delete-health-${entry.id}`} className="h-8 rounded-lg px-2.5 text-[10px] text-[#9c5a4b]"><Trash2 size={13} />Delete</Button></div></div>
                {editingHealth === entry.id && <HealthEditForm entry={entry} busy={updateHealth.isPending} onCancel={() => setEditingHealth(null)} onSave={editHealth} />}
              </div>;
            })}</div>}
          </div>
          {healthTrends.length > 0 && <div className="mt-5 border-t border-[#ebe6da] pt-4" data-testid="section-health-trends">
            <p className="mb-3 text-xs font-bold text-[#536b5e]">Recent self-reported history</p>
            <div className="space-y-2">{healthTrends.map(({ metric, entries }) => <div key={metric.key} data-testid={`row-health-trend-${metric.key}`} className="rounded-xl border border-[#e8e3d8] bg-[#fffdf7] px-3.5 py-3">
              <p className="text-xs font-bold text-[#3d5b4d]">{metric.label}</p>
              <div className="mt-2 flex flex-wrap gap-2">{entries.map((entry) => <span key={entry.id} data-testid={`text-health-trend-${entry.id}`} className="rounded-lg bg-[#f3f1e8] px-2.5 py-1.5 text-[10px] text-[#63776c]">{entry.monthKey.slice(0, 7)} · <strong>{entry.value} {entry.unit}</strong></span>)}</div>
            </div>)}</div>
            <p className="mt-2 text-[10px] leading-4 text-[#919a91]">Values are shown as recorded; an increase or decrease is not a medical interpretation.</p>
          </div>}
        </>}
      </article>
    </section>

    <section className="grid gap-6 lg:grid-cols-[.9fr_1.1fr]" aria-label="Suggestions and finance insights">
      <article className="rounded-[1.5rem] border border-[#e2ddd1] bg-[#fbfaf5] p-5 sm:p-6" data-testid="section-suggestions">
        <SectionTitle icon={Sparkles} eyebrow="03 / A useful nudge" title="Suggestions to keep" detail="Ideas use the context you provide. Save only what fits." />
        {suggestionsQuery.isLoading ? <div className="mt-5"><Skeleton rows={2} /></div> : suggestionsQuery.isError ? <div className="mt-5"><ErrorPanel label="suggestions-inline" retry={() => suggestionsQuery.refetch()} /></div> : <>
          <Form {...suggestionForm}><form onSubmit={suggestionForm.handleSubmit(submitSuggestion)} className="mt-5 space-y-3">
            <div className="grid gap-3 sm:grid-cols-[.65fr_1fr]">
              <FormField control={suggestionForm.control} name="kind" render={({ field }) => <FormItem><FormLabel className={labelClass}>Suggestion type</FormLabel><FormControl><select {...field} data-testid="select-suggestion-kind" className="h-11 w-full rounded-xl border border-[#dedacf] bg-[#fffdf7] px-3 text-sm"><option value="meal">Meal</option><option value="meeting">Meeting</option><option value="entertainment">Entertainment</option></select></FormControl><FormMessage /></FormItem>} />
              <FormField control={suggestionForm.control} name="context" render={({ field }) => <FormItem><FormLabel className={labelClass}>Your context <span className="font-normal text-[#89938a]">(optional)</span></FormLabel><FormControl><Input {...field} maxLength={2000} data-testid="input-suggestion-context" placeholder="A busy day, what is already in the kitchen…" className={fieldClass} /></FormControl><FormMessage /></FormItem>} />
            </div>
            <div className="flex items-center justify-between gap-3"><p className="max-w-[250px] text-[10px] leading-4 text-[#89938a]">SIE creates practical starting points, not professional advice. Your context is sent only when you press this button.</p><Button type="submit" disabled={generateSuggestion.isPending || !settingsQuery.data?.suggestionsEnabled || aiMasterQuery.data?.enabled !== true} data-testid="button-generate-suggestion" className="h-10 shrink-0 rounded-xl bg-[#286252] px-3.5 text-xs text-[#fbf7ec] disabled:opacity-50">{generateSuggestion.isPending ? 'Preparing…' : <><Lightbulb size={14} />Make a suggestion</>}</Button></div>
          </form></Form>
          {!settingsQuery.data?.suggestionsEnabled && <p className="mt-2 text-[11px] text-[#9a6a51]" data-testid="status-suggestions-opt-in-required">Turn on daily suggestions in preferences to create one.</p>}
          <div className="mt-5 space-y-2 border-t border-[#ebe6da] pt-4">
            {!suggestions.length ? <div className="rounded-xl border border-dashed border-[#dcd7ca] bg-[#f8f6ef] px-4 py-6 text-center" data-testid="empty-suggestions"><p className="text-xs font-semibold text-[#697c70]">Nothing saved yet.</p><p className="mt-1 text-[11px] text-[#89938a]">Your saved suggestions will appear here with their caveats.</p></div> : suggestions.map((item) => <article key={item.id} data-testid={`card-suggestion-${item.id}`} className="rounded-xl border border-[#e8e3d8] bg-[#fffdf7] p-4">
              <div className="flex items-start justify-between gap-3"><div className="min-w-0"><p className="font-mono-ui text-[9px] uppercase tracking-[.15em] text-[#cb7559]">{titleCase(item.kind)}</p><h3 data-user-content="true" data-testid={`text-suggestion-title-${item.id}`} className="mt-1 text-sm font-bold text-[#36564a]">{item.title}</h3></div><Button type="button" variant="ghost" disabled={deleteSuggestion.isPending} onClick={() => { if (window.confirm(translateTemplate('Delete this saved suggestion?', {}))) void perform(() => deleteSuggestion.mutateAsync({ suggestionId: item.id }), 'Suggestion deleted.', 'suggestions'); }} data-testid={`button-delete-suggestion-${item.id}`} aria-label={translateTemplate('Delete saved suggestion: {name}', { name: item.title })} className="h-8 w-8 shrink-0 rounded-lg p-0 text-[#9c5a4b]"><Trash2 size={14} /></Button></div>
              <p data-user-content="true" data-testid={`text-suggestion-content-${item.id}`} className="mt-2 whitespace-pre-wrap text-xs leading-5 text-[#63776c]">{item.content}</p>
              {item.caveat && <p data-user-content="true" data-testid={`text-suggestion-caveat-${item.id}`} className="mt-3 rounded-lg bg-[#f6f0e5] px-3 py-2 text-[10px] leading-4 text-[#866b54]"><span className="font-bold">Keep in mind: </span>{item.caveat}</p>}
              <p data-testid={`text-suggestion-date-${item.id}`} className="mt-3 text-[10px] text-[#919a91]">{formatDate(item.createdAt)}</p>
            </article>)}
          </div>
        </>}
      </article>

      <article className="rounded-[1.5rem] border border-[#e2ddd1] bg-[#fbfaf5] p-5 sm:p-6" data-testid="section-finance-insights">
        <SectionTitle icon={Wallet} eyebrow="04 / Owner-reviewed" title="Bank notification notes" detail="Paste a notification. Check every proposed field before it counts." />
        <div className="mt-4 rounded-xl border border-[#e4dfd3] bg-[#f7f5ee] px-3 py-2.5 text-[11px] leading-5 text-[#7c8174]" data-testid="notice-finance-disclaimer"><ShieldCheck size={14} className="mr-1 inline text-[#738d79]" />Only confirmed messages appear in the summary. Confirmed entries are owner-confirmed, not verified by a bank. No investment advice.</div>
        {financeQuery.isLoading || bankQuery.isLoading ? <div className="mt-5"><Skeleton rows={2} /></div> : financeQuery.isError || bankQuery.isError ? <div className="mt-5 space-y-3">{financeQuery.isError && <ErrorPanel label="finance-inline" retry={() => financeQuery.refetch()} />}{bankQuery.isError && <ErrorPanel label="bank-inline" retry={() => bankQuery.refetch()} />}</div> : <>
          {latestSummary && <div className="mt-4 grid grid-cols-3 gap-2" data-testid="card-finance-summary">
            <div className="rounded-xl bg-[#edf2e9] p-3"><p className="text-[9px] font-bold uppercase tracking-wide text-[#6b8273]">Inflow</p><p data-testid="text-finance-inflow" className="mt-1 font-display text-sm font-extrabold text-[#335c49]">{rupees(latestSummary.inflow)}</p></div>
            <div className="rounded-xl bg-[#f5e9df] p-3"><p className="text-[9px] font-bold uppercase tracking-wide text-[#947460]">Outflow</p><p data-testid="text-finance-outflow" className="mt-1 font-display text-sm font-extrabold text-[#795c4a]">{rupees(latestSummary.outflow)}</p></div>
            <div className="rounded-xl bg-[#e9ede7] p-3"><p className="text-[9px] font-bold uppercase tracking-wide text-[#6b8273]">Net</p><p data-testid="text-finance-net" className="mt-1 font-display text-sm font-extrabold text-[#335c49]">{rupees(latestSummary.net)}</p></div>
            <p data-testid="text-finance-month" className="col-span-3 px-1 text-[10px] text-[#89938a]">Confirmed messages only · {latestSummary.month}</p>
            {previousSummary && <p data-testid="text-finance-net-change" className="col-span-3 rounded-lg bg-[#f8f6ef] px-3 py-2 text-[10px] leading-4 text-[#75847b]">Net cash flow is {latestSummary.net >= previousSummary.net ? 'higher' : 'lower'} by {rupees(Math.abs(latestSummary.net - previousSummary.net))} than {previousSummary.month}. This describes confirmed messages only; it is not financial advice.</p>}
          </div>}
          {!latestSummary && <div className="mt-4 rounded-xl border border-dashed border-[#dcd7ca] bg-[#f8f6ef] px-4 py-5 text-center" data-testid="empty-finance-summary"><p className="text-xs font-semibold text-[#697c70]">No confirmed transactions yet.</p><p className="mt-1 text-[11px] text-[#89938a]">Review and confirm a proposal to see monthly inflows and outflows.</p></div>}
          {sortedSummary.length > 1 && <div className="mt-4 space-y-2" data-testid="section-finance-history">
            <p className="text-xs font-bold text-[#536b5e]">Recent confirmed months</p>
            {sortedSummary.slice(0, 6).map((month) => <div key={month.month} data-testid={`row-finance-month-${month.month}`} className="grid grid-cols-4 gap-2 rounded-lg bg-[#f8f6ef] px-3 py-2 text-[9px] text-[#75847b]">
              <span className="font-bold text-[#566d61]">{month.month}</span><span>In {rupees(month.inflow)}</span><span>Out {rupees(month.outflow)}</span><span>Net {rupees(month.net)}</span>
            </div>)}
          </div>}
          <Form {...bankForm}><form onSubmit={bankForm.handleSubmit(submitBank)} className="mt-4 space-y-3">
            <FormField control={bankForm.control} name="sourceText" render={({ field }) => <FormItem><FormLabel className={labelClass}>Paste bank notification</FormLabel><FormControl><Textarea {...field} maxLength={5000} data-testid="input-bank-source" placeholder="Paste the message exactly as received. Review before confirming; avoid sharing secrets not needed for a transaction record." className="min-h-[92px] rounded-xl border-[#dedacf] bg-[#fffdf7] text-sm" /></FormControl><FormMessage /></FormItem>} />
            <div className="flex flex-wrap items-center justify-between gap-2"><p className="max-w-md text-[10px] leading-4 text-[#89938a]">Text is sent to SIE when analyzed and stored in your owner-only records until deleted. Remove account details that are not needed.</p><Button type="submit" disabled={analyzeBank.isPending || !settingsQuery.data?.financeInsightsEnabled || aiMasterQuery.data?.enabled !== true} data-testid="button-analyze-bank-message" className="h-10 rounded-xl bg-[#286252] px-3.5 text-xs text-[#fbf7ec] disabled:opacity-50">{analyzeBank.isPending ? 'Reading notification…' : <><MessageSquareText size={14} />Analyze with SIE</>}</Button></div>
          </form></Form>
          {!settingsQuery.data?.financeInsightsEnabled && <p className="mt-2 text-[11px] text-[#9a6a51]" data-testid="status-finance-opt-in-required">Turn on finance insights in preferences before submitting notifications.</p>}
          <div className="mt-5 space-y-2 border-t border-[#ebe6da] pt-4">
            {!bankMessages.length ? <div className="rounded-xl border border-dashed border-[#dcd7ca] bg-[#f8f6ef] px-4 py-6 text-center" data-testid="empty-bank-messages"><p className="text-xs font-semibold text-[#697c70]">No notifications saved yet.</p><p className="mt-1 text-[11px] text-[#89938a]">Submitted messages and their review state will appear here.</p></div> : bankMessages.map((message) => {
              const statusTone = message.status === 'confirmed' ? 'bg-[#e4efe5] text-[#3d7059]' : message.status === 'rejected' ? 'bg-[#ebe9df] text-[#65736a]' : 'bg-[#f7e7d9] text-[#a35d40]';
              return <article key={message.id} data-testid={`card-bank-message-${message.id}`} className="rounded-xl border border-[#e8e3d8] bg-[#fffdf7] p-4">
                <div className="flex flex-wrap items-start justify-between gap-3"><div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-2"><span data-testid={`status-bank-message-${message.id}`} className={`rounded-full px-2.5 py-1 text-[9px] font-bold ${statusTone}`}>{titleCase(message.status)}</span>{message.merchant && <span data-user-content="true" data-testid={`text-bank-merchant-${message.id}`} className="text-xs font-bold text-[#456256]">{message.merchant}</span>}</div><p data-user-content="true" data-testid={`text-bank-source-${message.id}`} className="mt-2 line-clamp-3 whitespace-pre-wrap break-words text-[11px] leading-5 text-[#77847b]">{message.sourceText}</p></div><Button type="button" variant="ghost" disabled={deleteBank.isPending} onClick={() => { if (window.confirm(translateTemplate('Delete this bank notification and its proposal?', {}))) void perform(() => deleteBank.mutateAsync({ messageId: message.id }), 'Bank notification deleted.', 'bank'); }} data-testid={`button-delete-bank-${message.id}`} aria-label="Delete bank notification" className="h-8 w-8 shrink-0 rounded-lg p-0 text-[#9c5a4b]"><Trash2 size={14} /></Button></div>
                <div className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 rounded-lg bg-[#f8f6ef] px-3 py-2.5 text-[10px] sm:grid-cols-4">
                  <div><p className="text-[#939b92]">Date</p><p data-testid={`text-bank-date-${message.id}`} className="mt-0.5 font-semibold text-[#566d61]">{formatDate(message.transactionDate)}</p></div>
                  <div><p className="text-[#939b92]">Direction</p><p data-testid={`text-bank-direction-${message.id}`} className="mt-0.5 flex items-center gap-1 font-semibold text-[#566d61]">{message.direction === 'inflow' ? <ArrowDownLeft size={12} /> : message.direction === 'outflow' ? <ArrowUpRight size={12} /> : null}{titleCase(message.direction)}</p></div>
                  <div><p className="text-[#939b92]">Amount</p><p data-testid={`text-bank-amount-${message.id}`} className="mt-0.5 font-semibold text-[#566d61]">{rupees(message.amount)}</p></div>
                  <div><p className="text-[#939b92]">Category</p><p data-testid={`text-bank-category-${message.id}`} className="mt-0.5 font-semibold text-[#566d61]">{message.category || 'Not set'}</p></div>
                </div>
                <p data-testid={`text-bank-ai-note-${message.id}`} className="mt-3 text-[10px] leading-5 text-[#7f887e]"><span className="font-bold text-[#62796c]">Analysis note: </span>{message.aiNote}</p>
                {message.status === 'confirmed' && <p data-testid={`notice-bank-owner-confirmed-${message.id}`} className="mt-2 flex items-center gap-1.5 text-[10px] font-semibold text-[#557660]"><ShieldCheck size={13} />Confirmed by you · not verified by a bank</p>}
                {message.status === 'pending' && <>
                  {reviewingBank === message.id ? <BankReviewForm message={message} busy={reviewBank.isPending} onCancel={() => setReviewingBank(null)} onReview={submitReview} /> : <Button type="button" onClick={() => setReviewingBank(message.id)} data-testid={`button-review-bank-${message.id}`} className="mt-3 h-9 rounded-xl bg-[#e8eee5] px-3 text-xs font-bold text-[#416b57] hover:bg-[#dfe9dc]"><Check size={14} />Review proposal</Button>}
                </>}
              </article>;
            })}
          </div>
        </>}
      </article>
    </section>

    <section className="grid gap-6 lg:grid-cols-[1.1fr_.9fr]" aria-label="Call recording uploads and data controls">
      <article className="rounded-[1.5rem] border border-[#e2ddd1] bg-[#f4f1e8] p-5 sm:p-6" data-testid="section-call-readiness">
        <SectionTitle icon={FileAudio} eyebrow="05 / Call review" title="Upload a recording you made" detail="The app analyzes an existing file; it does not start recording when a call rings." />
        <div className="mt-5 rounded-xl border border-[#e3ddd0] bg-[#fbfaf5] p-4">
          {readinessQuery.isLoading ? <Skeleton rows={1} /> : readinessQuery.isError ? <ErrorPanel label="calls-inline" retry={() => readinessQuery.refetch()} /> : <p data-testid="text-call-readiness-reason" className="flex items-start gap-2 text-[11px] leading-5 text-[#6f7c72]"><PhoneOff size={14} className="mt-0.5 shrink-0" />{readinessQuery.data?.reason || 'Automatic call capture is unavailable; upload a recording you made.'}</p>}
          <div className="mt-4 space-y-3">
            <div>
              <label htmlFor="call-recording-label" className={labelClass}>Contact label (optional)</label>
              <Input id="call-recording-label" value={callLabel} onChange={(event) => setCallLabel(event.target.value.slice(0, 120))} maxLength={120} data-testid="input-call-recording-label" placeholder="For example, a customer or meeting" className={`mt-1 ${fieldClass}`} />
            </div>
            <div>
              <label htmlFor="call-recording-file" className={labelClass}>Audio file</label>
              <input id="call-recording-file" type="file" accept=".wav,.mp3,.flac,.m4a,.ogg,.webm,.aac,audio/*" disabled={callUploadBusy} onChange={(event) => { setCallUploadError(''); setCallFile(event.target.files?.[0] ?? null); }} data-testid="input-call-recording-file" className="mt-1 block w-full rounded-xl border border-[#dedacf] bg-[#fffdf7] px-3 py-2.5 text-xs text-[#566d61] file:mr-3 file:rounded-lg file:border-0 file:bg-[#e8eee5] file:px-3 file:py-2 file:text-xs file:font-bold file:text-[#416b57]" />
              <p className="mt-1 text-[10px] text-[#89938a]">WAV, MP3, FLAC, M4A, OGG, WebM, or AAC · 20 MB maximum</p>
              {callFile && <p className="mt-1 flex items-center gap-1.5 text-[10px] text-[#587060]" data-testid="text-call-recording-selected"><FileText size={12} />{callFile.name} · {(callFile.size / (1024 * 1024)).toFixed(1)} MB</p>}
            </div>
            <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-[#e4ddd0] bg-[#f8f6ef] p-3 text-[10px] leading-4 text-[#69786f]">
              <input type="checkbox" checked={callConsent} onChange={(event) => setCallConsent(event.target.checked)} data-testid="checkbox-call-consent" className="mt-0.5 accent-[#286252]" />
              <span>I confirm everyone in this recording was informed and agreed to this analysis.</span>
            </label>
            {callUploadError && <p role="alert" data-testid="error-call-recording-upload" className="rounded-lg border border-[#ead0c5] bg-[#fff6f1] px-3 py-2 text-[11px] text-[#a24e3e]">{callUploadError}</p>}
            <Button type="button" onClick={() => void submitCallRecording()} disabled={callUploadBusy || !callFile || !callConsent || aiMasterQuery.data?.enabled !== true} data-testid="button-analyze-call-recording" className="h-10 w-full rounded-xl bg-[#286252] text-xs text-[#fbf7ec] disabled:opacity-50">
              {callUploadBusy ? 'Transcribing and reviewing…' : <><Upload size={14} />Analyze with SIE</>}
            </Button>
          </div>
          <p className="mt-4 border-t border-[#eee9de] pt-3 text-[10px] leading-5 text-[#92988f]">The audio is sent to SIE for transcription and processed in memory; the app does not save the audio file. Your transcript and review are saved to your account until you delete them. No automatic phone or WhatsApp recording is available.</p>
          <p className="mt-2 text-[10px] leading-5 text-[#92988f]">SIE audio processing uses your SIE credits; longer recordings use more.</p>
          <p className="mt-2 text-[10px] leading-5 text-[#92988f]">The repetitive/off-topic share is an AI estimate based on the transcript. This transcription model does not provide calibrated voice-confidence or voice-vibration measurements, so those scores are not shown.</p>
        </div>
        {callReviewsQuery.isLoading ? <div className="mt-4"><Skeleton rows={2} /></div> : callReviewsQuery.isError ? <div className="mt-4"><ErrorPanel label="call-reviews-inline" retry={() => callReviewsQuery.refetch()} /></div> : <div className="mt-4 space-y-3">
          {!callReviews.length ? <div className="rounded-xl border border-dashed border-[#dcd7ca] bg-[#fbfaf5] px-4 py-6 text-center" data-testid="empty-call-reviews"><p className="text-xs font-semibold text-[#697c70]">No call reviews saved.</p><p className="mt-1 text-[11px] text-[#89938a]">Upload a recording you are allowed to share to create a transcript and review.</p></div> : callReviews.map((review: AiCompanionCallReview) => <article key={review.id} data-testid={`card-call-review-${review.id}`} className="rounded-xl border border-[#e8e3d8] bg-[#fffdf7] p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2"><h3 data-testid={`text-call-review-label-${review.id}`} className="text-xs font-bold text-[#456256]">{review.contactLabel}</h3><span className="rounded-full bg-[#e8eee5] px-2.5 py-1 text-[9px] font-bold text-[#416b57]">{review.staleTalkPercent}% estimated</span></div>
                <p className="mt-1 text-[10px] text-[#919a91]">{formatDate(review.createdAt)} · {durationLabel(review.durationMs)} · {review.sourceFormat.toUpperCase()}</p>
              </div>
              <Button type="button" variant="ghost" disabled={deleteCallReview.isPending} onClick={() => { if (window.confirm(translateTemplate('Delete this call transcript and review?', {}))) void perform(() => deleteCallReview.mutateAsync({ reviewId: review.id }), 'Call review deleted. The uploaded audio was not stored.', 'calls'); }} data-testid={`button-delete-call-review-${review.id}`} aria-label="Delete call review" className="h-8 w-8 shrink-0 rounded-lg p-0 text-[#9c5a4b]"><Trash2 size={14} /></Button>
            </div>
            <p data-testid={`text-call-review-summary-${review.id}`} className="mt-3 text-xs leading-5 text-[#6f7c72]">{review.summary}</p>
            <p data-testid={`text-call-review-estimate-${review.id}`} className="mt-2 text-[10px] leading-5 text-[#7f887e]">{review.staleTalkExplanation}</p>
            {review.staleTalkExamples.length > 0 && <div className="mt-3 space-y-1.5" data-testid={`list-call-review-examples-${review.id}`}><p className="text-[9px] font-bold uppercase tracking-wide text-[#89938a]">Transcript passages flagged</p>{review.staleTalkExamples.map((example, index) => <blockquote key={`${review.id}-${index}`} className="rounded-lg bg-[#f8f6ef] px-3 py-2 text-[10px] leading-4 text-[#6f7c72]">“{example}”</blockquote>)}</div>}
            <details className="mt-3 border-t border-[#eee9de] pt-3">
              <summary data-testid={`button-open-call-transcript-${review.id}`} className="cursor-pointer text-[10px] font-bold text-[#456256]">Read transcript</summary>
              <p data-testid={`text-call-transcript-${review.id}`} className="mt-2 max-h-64 overflow-y-auto whitespace-pre-wrap break-words text-[10px] leading-5 text-[#727d74]">{review.transcript}</p>
              <p className="mt-2 text-[9px] text-[#999f96]">Transcript generated by SIE; check it against the audio before relying on it.</p>
            </details>
          </article>)}
        </div>}
      </article>
      <article className="rounded-[1.5rem] border border-[#e5c9ba] bg-[#fcf5ee] p-5 sm:p-6" data-testid="section-delete-companion-data">
        <div className="flex items-start gap-3"><span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#f4e2d7] text-[#a75f49]"><AlertTriangle size={18} /></span><div><p className="font-mono-ui text-[9px] uppercase tracking-[.18em] text-[#b46e53]">Sensitive records</p><h2 className="font-display mt-1 text-xl font-extrabold tracking-[-.025em] text-[#62473d]">Clear companion data</h2><p className="mt-1 text-xs leading-5 text-[#897367]">Remove saved health entries, suggestions, bank messages, call transcripts, and preferences from this workspace.</p></div></div>
        {!confirmDeleteAll ? <Button type="button" variant="outline" onClick={() => setConfirmDeleteAll(true)} data-testid="button-open-delete-companion-confirmation" className="mt-5 h-10 rounded-xl border-[#ddbcaa] bg-[#fffaf4] text-xs font-bold text-[#97523f] hover:bg-[#f8e9df]"><Trash2 size={14} />Delete all companion data</Button> : <div className="mt-5 rounded-xl border border-[#d9b39f] bg-[#fffaf4] p-4" data-testid="dialog-delete-companion-data">
          <p className="text-sm font-bold text-[#754b3e]">This cannot be undone.</p><p className="mt-1 text-xs leading-5 text-[#8a7064]">All companion entries, transcripts, reviews, and preferences will be permanently deleted. Your invoices and other workspace records are not included.</p>
          <div className="mt-4 flex flex-wrap gap-2"><Button type="button" disabled={deleteAll.isPending} onClick={() => void perform(async () => { await deleteAll.mutateAsync(); setConfirmDeleteAll(false); settingsForm.reset(); setSettingsInitialized(false); }, 'All companion data has been deleted.', 'all')} data-testid="button-confirm-delete-companion-data" className="h-10 rounded-xl bg-[#a64f40] text-xs text-white hover:bg-[#934536]">{deleteAll.isPending ? 'Deleting records…' : 'Yes, delete all companion data'}</Button><Button type="button" variant="outline" onClick={() => setConfirmDeleteAll(false)} disabled={deleteAll.isPending} data-testid="button-cancel-delete-companion-data" className="h-10 rounded-xl border-[#dedacf] text-xs">Keep my data</Button></div>
        </div>}
        <p className="mt-4 flex items-start gap-2 text-[10px] leading-5 text-[#9a877c]"><LockKeyhole size={13} className="mt-0.5 shrink-0" />This action is separate from your invoices and other workbench records.</p>
      </article>
    </section>
  </div>;
}
