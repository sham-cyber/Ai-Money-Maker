import { useCallback, useEffect, useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import {
  getGetInvoiceFollowupCallReadinessQueryKey,
  getListInvoiceFollowupCallsQueryKey,
  getListInvoiceFollowupInvoicesQueryKey,
  useApproveInvoiceFollowupCall,
  useCancelInvoiceFollowupCall,
  useCompleteInvoiceFollowupCall,
  useCreateInvoiceFollowupCall,
  useGetInvoiceFollowupCallReadiness,
  useListInvoiceFollowupCalls,
  useListInvoiceFollowupInvoices,
  type CallReadiness,
  type Invoice,
  type InvoiceFollowupCall,
} from '@workspace/api-client-react';
import {
  AlertCircle,
  ArrowUpRight,
  CalendarClock,
  Check,
  CheckCircle2,
  CircleAlert,
  Clock3,
  FileText,
  Headphones,
  LoaderCircle,
  Phone,
  Plus,
  ShieldCheck,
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { localeTag, translateTemplate, useLocale } from '@/lib/locale';

const invoiceLimit = { limit: 100 } as const;

const money = (amount?: number | null) =>
  amount == null
    ? 'Amount not recorded'
    : new Intl.NumberFormat(localeTag(), {
        style: 'currency',
        currency: 'INR',
        maximumFractionDigits: 0,
      }).format(amount);

const dateTime = (value?: string | null) =>
  value
    ? `${new Intl.DateTimeFormat(localeTag(), {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
        timeZone: 'Asia/Kolkata',
      }).format(new Date(value))} IST`
    : 'Not scheduled';

const localDateTimeValue = (date: Date) => {
  const offset = date.getTimezoneOffset() * 60_000;
  return new Date(date.getTime() - offset).toISOString().slice(0, 16);
};

const initialScheduleTime = () => {
  const date = new Date();
  date.setDate(date.getDate() + 1);
  date.setHours(10, 0, 0, 0);
  return localDateTimeValue(date);
};

const validPhone = (value?: string | null) => Boolean(value && value.replace(/\D/g, '').length >= 7);
const phoneHref = (value: string) => `tel:${value.replace(/[^\d+]/g, '')}`;

const scheduleSchema = z
  .object({
    invoiceId: z.string().min(1, 'Choose an approved invoice.'),
    mode: z.enum(['manual', 'ai_voice']),
    scheduledAt: z.string().min(1, 'Choose a date and time.'),
    callPermissionType: z.enum(['temporary', 'permanent']),
    callPermissionGrantedAt: z.string(),
    callPermissionEvidence: z.string(),
  })
  .superRefine((value, ctx) => {
    if (Number.isNaN(new Date(value.scheduledAt).getTime()) || new Date(value.scheduledAt) <= new Date()) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['scheduledAt'], message: 'Choose a future date and time.' });
    }
    if (value.mode === 'ai_voice') {
      if (!value.callPermissionGrantedAt || Number.isNaN(new Date(value.callPermissionGrantedAt).getTime())) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['callPermissionGrantedAt'], message: 'Record when the customer gave permission.' });
      }
      if (value.callPermissionEvidence.trim().length < 8 || value.callPermissionEvidence.trim().length > 500) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['callPermissionEvidence'], message: 'Add 8–500 characters describing the permission.' });
      }
    }
  });

const outcomeSchema = z.object({
  outcome: z.string().trim().min(1, 'Add a short outcome before saving.').max(1000, 'Keep the outcome under 1,000 characters.'),
});

type ScheduleValues = z.infer<typeof scheduleSchema>;
type OutcomeValues = z.infer<typeof outcomeSchema>;

function errorText(error: unknown) {
  if (typeof error === 'object' && error !== null && 'data' in error) {
    const data = error.data;
    if (typeof data === 'object' && data !== null && 'error' in data && typeof data.error === 'string') return data.error;
  }
  return 'That change could not be saved. Your records are unchanged. Please try again.';
}

const statusCopy: Record<InvoiceFollowupCall['status'], string> = {
  scheduled: 'Ready for your call',
  awaiting_owner_approval: 'Needs your approval',
  awaiting_setup: 'Paused · setup required',
  completed: 'Outcome recorded',
  cancelled: 'Cancelled',
};

const activeStatuses = new Set<InvoiceFollowupCall['status']>([
  'scheduled',
  'awaiting_owner_approval',
  'awaiting_setup',
]);

type WhatsAppCustomerCallTask = {
  id: number;
  contactId: number;
  businessPhoneNumberId: string;
  customerPhone: string;
  customerName: string | null;
  scheduledAt: string;
  status: 'scheduled' | 'completed' | 'cancelled';
  completedAt: string | null;
  outcome: string | null;
};

const callSetupGates = [
  { key: 'metaConfigured', label: 'Meta Calling' },
  { key: 'mediaConfigured', label: 'WhatsApp media' },
  { key: 'voiceConfigured', label: 'Voice agent' },
] as const;

function CallSetupGates({ readiness }: { readiness: CallReadiness }) {
  return (
    <ul className="mt-3 flex flex-wrap gap-2" data-testid="list-ai-call-setup-gates">
      {callSetupGates.map(({ key, label }) => {
        const configured = readiness[key];
        return (
          <li
            key={key}
            data-testid={`status-call-gate-${key}`}
            className={`rounded-lg border px-2.5 py-1.5 text-[10px] font-semibold ${configured ? 'border-[#719181] bg-[#2b6655] text-[#e1eee3]' : 'border-[#b67860] bg-[#684b3c] text-[#ffe2d2]'}`}
          >
            {label}: {configured ? 'Configured' : 'Not configured'}
          </li>
        );
      })}
    </ul>
  );
}

function StatusPill({ call }: { call: InvoiceFollowupCall }) {
  const tone =
    call.status === 'completed'
      ? 'bg-[#e4efe5] text-[#3d7059]'
      : call.status === 'cancelled'
        ? 'bg-[#ebe9df] text-[#65736a]'
        : call.status === 'awaiting_owner_approval' || call.status === 'awaiting_setup'
          ? 'bg-[#f7e7d9] text-[#a35d40]'
          : 'bg-[#e6eee7] text-[#416c59]';
  return (
    <span
      data-testid={`status-call-${call.id}`}
      className={`inline-flex items-center rounded-full px-2.5 py-1 text-[10px] font-bold ${tone}`}
    >
      {statusCopy[call.status]}
    </span>
  );
}

function ScheduleDialog({
  invoices,
  readiness,
  onClose,
  onSubmit,
  isPending,
}: {
  invoices: Invoice[];
  readiness?: CallReadiness;
  onClose: () => void;
  onSubmit: (values: ScheduleValues) => Promise<void>;
  isPending: boolean;
}) {
  const form = useForm<ScheduleValues>({
    resolver: zodResolver(scheduleSchema),
    defaultValues: {
      invoiceId: '',
      mode: 'manual',
      scheduledAt: initialScheduleTime(),
      callPermissionType: 'temporary',
      callPermissionGrantedAt: '',
      callPermissionEvidence: '',
    },
  });
  const mode = form.watch('mode');

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-[#193e35]/45 p-0 backdrop-blur-[2px] sm:items-center sm:p-5" data-testid="dialog-schedule-call">
      <section className="page-enter max-h-[94dvh] w-full max-w-[620px] overflow-y-auto rounded-t-[1.6rem] border border-[#e4dfd3] bg-[#fbfaf5] shadow-[0_28px_90px_-35px_rgba(20,48,39,.45)] sm:rounded-[1.6rem]">
        <div className="sticky top-0 z-10 flex items-start justify-between border-b border-[#ebe6da] bg-[#fbfaf5]/95 px-5 py-5 backdrop-blur sm:px-7">
          <div>
            <p className="font-mono-ui text-[10px] uppercase tracking-[.19em] text-[#d07156]">Next step</p>
            <h2 className="font-display mt-1 text-xl font-extrabold tracking-tight">Schedule a follow-up call</h2>
            <p className="mt-1 text-xs text-[#78867d]">A task for you or your approved AI calling setup. Nothing calls automatically.</p>
          </div>
          <button onClick={onClose} type="button" data-testid="button-close-schedule" aria-label="Close schedule form" className="rounded-lg p-2 text-[#718077] hover:bg-[#f0eee5]"><X size={18} /></button>
        </div>

        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-5 px-5 py-5 sm:px-7 sm:py-6">
            <FormField
              control={form.control}
              name="invoiceId"
              render={({ field }) => (
                <FormItem>
                  <FormLabel className="text-xs font-bold text-[#3b5d50]">Approved invoice and contact</FormLabel>
                  <Select value={field.value} onValueChange={field.onChange}>
                    <FormControl>
                      <SelectTrigger data-testid="select-call-invoice" className="h-11 rounded-xl border-[#dedacf] bg-[#fffdf7] text-sm">
                        <SelectValue placeholder="Choose an invoice" />
                      </SelectTrigger>
                    </FormControl>
                    <SelectContent>
                      {invoices.map((invoice) => (
                        <SelectItem key={invoice.id} value={String(invoice.id)} data-testid={`option-call-invoice-${invoice.id}`}>
                          <span data-user-content="true">{invoice.customerName}</span> · {invoice.invoiceNumber || `Invoice ${invoice.id}`} · <span data-user-content="true">{invoice.customerPhone}</span>
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <FormMessage />
                  {!invoices.length && <p data-testid="empty-call-invoices" className="text-xs text-[#9b5b45]">No approved invoices with a usable phone number are available yet.</p>}
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="mode"
              render={({ field }) => (
                <FormItem>
                  <FormLabel className="text-xs font-bold text-[#3b5d50]">Who will make the call?</FormLabel>
                  <div className="grid gap-2 sm:grid-cols-2">
                    <button type="button" data-testid="button-mode-manual" aria-pressed={field.value === 'manual'} onClick={() => field.onChange('manual')} className={`rounded-xl border p-3 text-left transition-colors ${field.value === 'manual' ? 'border-[#2b695a] bg-[#edf2e9]' : 'border-[#e4dfd3] bg-[#fffdf7] hover:bg-[#f5f2e9]'}`}>
                      <span className="flex items-center gap-2 text-sm font-bold text-[#2e5549]"><Phone size={15} /> I’ll call</span>
                      <span className="mt-1 block text-[11px] leading-5 text-[#78867d]">A reminder for you to use the contact’s phone number.</span>
                    </button>
                    <button type="button" data-testid="button-mode-ai" aria-pressed={field.value === 'ai_voice'} onClick={() => field.onChange('ai_voice')} className={`rounded-xl border p-3 text-left transition-colors ${field.value === 'ai_voice' ? 'border-[#d49a75] bg-[#fbefe5]' : 'border-[#e4dfd3] bg-[#fffdf7] hover:bg-[#f5f2e9]'}`}>
                      <span className="flex items-center gap-2 text-sm font-bold text-[#765440]"><Headphones size={15} /> AI voice call</span>
                      <span className="mt-1 block text-[11px] leading-5 text-[#88796c]">Paused; requires recorded permission and your approval.</span>
                    </button>
                  </div>
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="scheduledAt"
              render={({ field }) => (
                <FormItem>
                  <FormLabel className="text-xs font-bold text-[#3b5d50]">Follow-up date and time</FormLabel>
                  <FormControl><Input {...field} type="datetime-local" data-testid="input-call-scheduled-at" className="h-11 rounded-xl border-[#dedacf] bg-[#fffdf7]" /></FormControl>
                  <p className="text-[11px] text-[#849087]">Shown in your local time; saved as an exact date and time.</p>
                  <FormMessage />
                </FormItem>
              )}
            />

            {mode === 'ai_voice' && (
              <div className="space-y-4 rounded-2xl border border-[#e8d5c4] bg-[#fbf1e8] p-4 sm:p-5" data-testid="panel-ai-permission">
                <div className="flex gap-3">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#f1dfce] text-[#a56446]"><ShieldCheck size={17} /></span>
                  <div>
                    <p className="text-sm font-bold text-[#694e3d]">Customer permission is required</p>
                    <p data-testid="text-ai-call-setup-dialog" className="mt-1 text-xs leading-5 text-[#836f5f]">{readiness?.aiVoiceCallsMessage || 'Live AI calling is paused until every call adapter is configured.'} Scheduling records a task only; it does not contact anyone.</p>
                    {readiness && <CallSetupGates readiness={readiness} />}
                  </div>
                </div>
                <FormField
                  control={form.control}
                  name="callPermissionType"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel className="text-xs font-bold text-[#765440]">Permission duration</FormLabel>
                      <Select value={field.value} onValueChange={field.onChange}>
                        <FormControl><SelectTrigger data-testid="select-permission-type" className="h-10 rounded-xl border-[#e1cdbb] bg-[#fffaf4]"><SelectValue /></SelectTrigger></FormControl>
                        <SelectContent>
                          <SelectItem value="temporary" data-testid="option-permission-temporary">Temporary · valid for 7 days</SelectItem>
                          <SelectItem value="permanent" data-testid="option-permission-permanent">Permanent until withdrawn</SelectItem>
                        </SelectContent>
                      </Select>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name="callPermissionGrantedAt"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel className="text-xs font-bold text-[#765440]">When was permission given?</FormLabel>
                      <FormControl><Input {...field} type="datetime-local" data-testid="input-permission-date" className="h-10 rounded-xl border-[#e1cdbb] bg-[#fffaf4]" /></FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name="callPermissionEvidence"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel className="text-xs font-bold text-[#765440]">Permission evidence</FormLabel>
                      <FormControl><Textarea {...field} data-testid="input-permission-evidence" maxLength={500} placeholder="For example: customer agreed during the call on 12 June to an AI voice follow-up about invoice INV-104." className="min-h-[92px] rounded-xl border-[#e1cdbb] bg-[#fffaf4] text-sm" /></FormControl>
                      <p className="text-[10px] text-[#8b7868]">{field.value.trim().length}/500 characters · minimum 8</p>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </div>
            )}

            <div className="flex flex-col-reverse gap-2 border-t border-[#eee9de] pt-4 sm:flex-row sm:justify-end">
              <Button type="button" variant="outline" onClick={onClose} data-testid="button-cancel-schedule" className="h-10 rounded-xl border-[#dedacf]">Not now</Button>
              <Button type="submit" disabled={isPending || !invoices.length} data-testid="button-submit-schedule" className="h-10 rounded-xl bg-[#286252] text-[#fbf7ec] hover:bg-[#1e5144]">
                {isPending ? <LoaderCircle className="animate-spin" size={15} /> : <CalendarClock size={15} />}
                {isPending ? 'Saving task…' : mode === 'manual' ? 'Schedule my call' : 'Save AI call request'}
              </Button>
            </div>
          </form>
        </Form>
      </section>
    </div>
  );
}

function OutcomeDialog({
  call,
  onClose,
  onSubmit,
  isPending,
}: {
  call: InvoiceFollowupCall;
  onClose: () => void;
  onSubmit: (values: OutcomeValues) => Promise<void>;
  isPending: boolean;
}) {
  const form = useForm<OutcomeValues>({
    resolver: zodResolver(outcomeSchema),
    defaultValues: { outcome: '' },
  });
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-[#193e35]/45 p-0 backdrop-blur-[2px] sm:items-center sm:p-5" data-testid={`dialog-outcome-${call.id}`}>
      <section className="page-enter w-full max-w-[520px] rounded-t-[1.6rem] border border-[#e4dfd3] bg-[#fbfaf5] shadow-[0_28px_90px_-35px_rgba(20,48,39,.45)] sm:rounded-[1.6rem]">
        <div className="flex items-start justify-between border-b border-[#ebe6da] px-5 py-5 sm:px-7">
          <div><p className="font-mono-ui text-[10px] uppercase tracking-[.19em] text-[#d07156]">Close the loop</p><h2 className="font-display mt-1 text-xl font-extrabold">Record the call outcome</h2><p className="mt-1 text-xs text-[#78867d]"><span data-user-content="true">{call.contactName}</span> · <span data-user-content="true">{call.contactPhone}</span></p></div>
          <button onClick={onClose} type="button" data-testid="button-close-outcome" aria-label="Close outcome form" className="rounded-lg p-2 text-[#718077] hover:bg-[#f0eee5]"><X size={18} /></button>
        </div>
        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-5 px-5 py-5 sm:px-7 sm:py-6">
            <FormField control={form.control} name="outcome" render={({ field }) => (
              <FormItem>
                <FormLabel className="text-xs font-bold text-[#3b5d50]">What happened?</FormLabel>
                <FormControl><Textarea {...field} data-testid="input-call-outcome" maxLength={1000} placeholder="For example: Spoke with the customer; they expect to pay by Friday." className="min-h-[130px] rounded-xl border-[#dedacf] bg-[#fffdf7] text-sm" /></FormControl>
                <p className="text-[10px] text-[#849087]">{field.value.length}/1,000 characters</p><FormMessage />
              </FormItem>
            )} />
            <div className="flex flex-col-reverse gap-2 border-t border-[#eee9de] pt-4 sm:flex-row sm:justify-end">
              <Button type="button" variant="outline" onClick={onClose} data-testid="button-cancel-outcome" className="h-10 rounded-xl border-[#dedacf]">Cancel</Button>
              <Button type="submit" disabled={isPending} data-testid="button-submit-outcome" className="h-10 rounded-xl bg-[#286252] text-[#fbf7ec] hover:bg-[#1e5144]">{isPending ? <LoaderCircle className="animate-spin" size={15} /> : <Check size={15} />}{isPending ? 'Saving outcome…' : 'Save outcome'}</Button>
            </div>
          </form>
        </Form>
      </section>
    </div>
  );
}

function CallRow({
  call,
  invoice,
  busy,
  onApprove,
  onCancel,
  onOutcome,
}: {
  call: InvoiceFollowupCall;
  invoice?: Invoice;
  busy: boolean;
  onApprove: (call: InvoiceFollowupCall) => void;
  onCancel: (call: InvoiceFollowupCall) => void;
  onOutcome: (call: InvoiceFollowupCall) => void;
}) {
  const canCancel = activeStatuses.has(call.status);
  return (
    <article data-testid={`card-call-${call.id}`} className="group px-4 py-4 transition-colors hover:bg-[#f8f6ef] sm:px-5">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex min-w-0 gap-3">
          <div className={`mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${call.mode === 'manual' ? 'bg-[#e8eee5] text-[#547564]' : 'bg-[#f5e6d9] text-[#a16247]'}`}>
            {call.mode === 'manual' ? <Phone size={17} /> : <Headphones size={17} />}
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h3 data-user-content="true" data-testid={`text-call-contact-${call.id}`} className="truncate text-sm font-bold text-[#294a40]">{call.contactName}</h3>
              <StatusPill call={call} />
            </div>
            <p className="mt-1 font-mono-ui text-[11px] text-[#61766b]">{call.contactPhone}</p>
            <p className="mt-1 text-xs text-[#859087]">{invoice?.invoiceNumber || `Invoice ${call.invoiceId}`} <span className="mx-1">·</span>{money(invoice?.totalAmount)}</p>
            <p data-testid={`text-call-scheduled-${call.id}`} className="mt-2 flex items-center gap-1.5 text-xs font-medium text-[#64786e]"><Clock3 size={13} />{dateTime(call.scheduledAt)}</p>
            {call.mode === 'ai_voice' && (
              <div className="mt-3 rounded-xl border border-[#ead7c5] bg-[#fbf2e9] px-3 py-2.5 text-[11px] leading-5 text-[#806a58]" data-testid={`notice-ai-call-${call.id}`}>
                AI voice calls are paused while calling media setup is unavailable. No contact has been called.
                {call.callPermissionType && <span className="block">Permission: {call.callPermissionType === 'temporary' ? 'temporary (7 days)' : 'permanent'}{call.callPermissionGrantedAt ? ` · recorded ${dateTime(call.callPermissionGrantedAt)}` : ''}</span>}
                {call.callPermissionEvidence && <span data-user-content="true" className="mt-1 block text-[#6f5d4e]">“{call.callPermissionEvidence}”</span>}
                {call.ownerApprovedAt && <span className="mt-1 block">Owner approved {dateTime(call.ownerApprovedAt)}. Approval did not place a call.</span>}
              </div>
            )}
            {call.status === 'completed' && call.outcome && <p data-user-content="true" data-testid={`text-call-outcome-${call.id}`} className="mt-3 rounded-xl bg-[#edf2e9] px-3 py-2.5 text-xs leading-5 text-[#506d5e]">{call.outcome}</p>}
            {call.status === 'cancelled' && <p className="mt-2 text-[11px] text-[#849087]">This task was cancelled.</p>}
          </div>
        </div>
        <div className="flex flex-wrap gap-2 pl-[52px] sm:max-w-[260px] sm:justify-end sm:pl-0">
          {call.mode === 'manual' && call.status === 'scheduled' && (
            <>
              <a href={phoneHref(call.contactPhone)} data-testid={`link-dial-contact-${call.id}`} className="inline-flex h-9 items-center gap-2 rounded-xl bg-[#286252] px-3 text-xs font-bold text-[#fbf7ec] transition-colors hover:bg-[#1e5144]"><Phone size={14} />Call contact <ArrowUpRight size={12} /></a>
              <button onClick={() => onOutcome(call)} disabled={busy} data-testid={`button-record-outcome-${call.id}`} className="inline-flex h-9 items-center gap-2 rounded-xl border border-[#dcd7ca] bg-[#fffdf7] px-3 text-xs font-bold text-[#42675c] hover:bg-[#f0eee5] disabled:opacity-50"><CheckCircle2 size={14} />Record outcome</button>
            </>
          )}
          {call.mode === 'ai_voice' && call.status === 'awaiting_owner_approval' && (
            <button onClick={() => onApprove(call)} disabled={busy} data-testid={`button-approve-ai-call-${call.id}`} className="inline-flex h-9 items-center gap-2 rounded-xl border border-[#e5c9b3] bg-[#fbf0e6] px-3 text-xs font-bold text-[#87593f] hover:bg-[#f5e5d6] disabled:opacity-50">{busy ? <LoaderCircle className="animate-spin" size={14} /> : <ShieldCheck size={14} />}Approve request</button>
          )}
          {canCancel && (
            <button onClick={() => onCancel(call)} disabled={busy} data-testid={`button-cancel-call-${call.id}`} className="inline-flex h-9 items-center gap-2 rounded-xl border border-[#e4dfd3] bg-[#fffdf7] px-3 text-xs font-semibold text-[#77847b] hover:border-[#dfb8a8] hover:text-[#a04c3b] disabled:opacity-50"><X size={13} />Cancel task</button>
          )}
        </div>
      </div>
    </article>
  );
}

export default function CallSchedulePage() {
  const { locale } = useLocale();
  const text = (english: string, hindi: string) =>
    locale === "hi" ? hindi : english;
  const queryClient = useQueryClient();
  const [whatsAppCallTasks, setWhatsAppCallTasks] = useState<WhatsAppCustomerCallTask[]>([]);
  const [whatsAppTasksLoading, setWhatsAppTasksLoading] = useState(true);
  const [whatsAppTasksError, setWhatsAppTasksError] = useState('');
  const [busyWhatsAppTaskId, setBusyWhatsAppTaskId] = useState<number | null>(null);
  const loadWhatsAppCallTasks = useCallback(async () => {
    try {
      const response = await fetch('/api/whatsapp/customer-inbox/call-tasks', {
        credentials: 'include',
      });
      if (!response.ok) throw new Error(text('Could not load customer call tasks.', 'ग्राहक कॉल कार्य लोड नहीं हो सके।'));
      const payload = (await response.json()) as { items: WhatsAppCustomerCallTask[] };
      setWhatsAppCallTasks(payload.items);
      setWhatsAppTasksError('');
    } catch {
      setWhatsAppTasksError(text('Customer call tasks could not be loaded.', 'ग्राहक कॉल कार्य लोड नहीं हो सके।'));
    } finally {
      setWhatsAppTasksLoading(false);
    }
  }, [locale]);
  useEffect(() => {
    void loadWhatsAppCallTasks();
  }, [loadWhatsAppCallTasks]);
  const callsQuery = useListInvoiceFollowupCalls({
    query: { queryKey: getListInvoiceFollowupCallsQueryKey() },
  });
  const invoicesQuery = useListInvoiceFollowupInvoices(invoiceLimit, {
    query: { queryKey: getListInvoiceFollowupInvoicesQueryKey(invoiceLimit) },
  });
  const readinessQuery = useGetInvoiceFollowupCallReadiness({
    query: { queryKey: getGetInvoiceFollowupCallReadinessQueryKey() },
  });
  const createCall = useCreateInvoiceFollowupCall();
  const approveCall = useApproveInvoiceFollowupCall();
  const cancelCall = useCancelInvoiceFollowupCall();
  const completeCall = useCompleteInvoiceFollowupCall();
  const [showSchedule, setShowSchedule] = useState(false);
  const [outcomeCall, setOutcomeCall] = useState<InvoiceFollowupCall | null>(null);
  const [confirmApproval, setConfirmApproval] = useState<InvoiceFollowupCall | null>(null);
  const [mutationError, setMutationError] = useState('');
  const [mutationSuccess, setMutationSuccess] = useState('');
  const [filter, setFilter] = useState<'all' | 'open' | 'completed'>('all');
  const [cancelingCallId, setCancelingCallId] = useState<number | null>(null);

  const calls = callsQuery.data?.items ?? [];
  const invoices = invoicesQuery.data?.items ?? [];
  const invoiceById = useMemo(() => new Map(invoices.map((invoice) => [invoice.id, invoice])), [invoices]);
  const eligibleInvoices = useMemo(
    () => invoices.filter((invoice) => invoice.status === 'approved' && validPhone(invoice.customerPhone)),
    [invoices],
  );
  const filteredCalls = calls.filter((call) => {
    if (filter === 'open') return activeStatuses.has(call.status);
    if (filter === 'completed') return call.status === 'completed';
    return true;
  });
  const activeCount = calls.filter((call) => activeStatuses.has(call.status)).length;
  const busyCallId = approveCall.isPending ? confirmApproval?.id : cancelingCallId;

  const refreshAfterMutation = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: getListInvoiceFollowupCallsQueryKey() }),
      queryClient.invalidateQueries({ queryKey: getListInvoiceFollowupInvoicesQueryKey(invoiceLimit) }),
      queryClient.invalidateQueries({ queryKey: getGetInvoiceFollowupCallReadinessQueryKey() }),
    ]);
  };

  const performMutation = async (action: () => Promise<unknown>, success: string) => {
    setMutationError('');
    setMutationSuccess('');
    try {
      await action();
      await refreshAfterMutation();
      setMutationSuccess(success);
      return true;
    } catch (error) {
      setMutationError(errorText(error));
      return false;
    }
  };

  const submitSchedule = async (values: ScheduleValues) => {
    const invoice = eligibleInvoices.find((item) => item.id === Number(values.invoiceId));
    if (!invoice) {
      setMutationError('That invoice is no longer eligible. Refresh the list and choose an approved invoice with a valid phone number.');
      return;
    }
    if (values.mode === 'manual' && (!invoice.customerPhone || !validPhone(invoice.customerPhone))) {
      setMutationError('A valid customer phone number is required for a manual call.');
      return;
    }
    const permissionGrantedAt = values.callPermissionGrantedAt
      ? new Date(values.callPermissionGrantedAt).toISOString()
      : undefined;
    const payload = {
      invoiceId: invoice.id,
      mode: values.mode,
      scheduledAt: new Date(values.scheduledAt).toISOString(),
      ...(values.mode === 'ai_voice'
        ? {
            callPermissionType: values.callPermissionType,
            callPermissionGrantedAt: permissionGrantedAt,
            callPermissionEvidence: values.callPermissionEvidence.trim(),
          }
        : {}),
    };
    const ok = await performMutation(
      () => createCall.mutateAsync({ data: payload }),
      values.mode === 'manual'
        ? 'Manual call task scheduled. You choose when to open the phone dialer.'
        : 'AI call request saved. No contact was called; live calling is paused pending setup and your approval.',
    );
    if (ok) setShowSchedule(false);
  };

  const doCancel = async (call: InvoiceFollowupCall) => {
    if (!window.confirm(translateTemplate(
      'Cancel the follow-up task for {name}?',
      { name: call.contactName },
    ))) return;
    setCancelingCallId(call.id);
    try {
      await performMutation(() => cancelCall.mutateAsync({ callId: call.id }), 'Follow-up task cancelled.');
    } finally {
      setCancelingCallId(null);
    }
  };

  const doApprove = async () => {
    if (!confirmApproval) return;
    const call = confirmApproval;
    const ok = await performMutation(
      () => approveCall.mutateAsync({ callId: call.id }),
      'Owner approval recorded. No contact was called; this request remains paused until calling setup is available.',
    );
    if (ok) setConfirmApproval(null);
  };

  const submitOutcome = async (values: OutcomeValues) => {
    if (!outcomeCall) return;
    const ok = await performMutation(
      () => completeCall.mutateAsync({ callId: outcomeCall.id, data: { outcome: values.outcome.trim() } }),
      'Call outcome saved.',
    );
    if (ok) setOutcomeCall(null);
  };

  const updateWhatsAppCallTask = async (
    task: WhatsAppCustomerCallTask,
    action: 'cancel' | 'complete',
  ) => {
    if (
      action === 'cancel' &&
      !window.confirm(
        locale === "hi"
          ? `${task.customerName || task.customerPhone} का मैन्युअल कॉल कार्य रद्द करें?`
          : `Cancel the manual call task for ${task.customerName || task.customerPhone}?`,
      )
    ) {
      return;
    }
    const outcome =
      action === 'complete'
        ? window.prompt(text('Record the call outcome to mark this task complete:', 'कार्य पूरा करने के लिए कॉल का परिणाम लिखें:'))?.trim()
        : undefined;
    if (action === 'complete' && !outcome) return;
    setBusyWhatsAppTaskId(task.id);
    setMutationError('');
    setMutationSuccess('');
    try {
      const response = await fetch(
        `/api/whatsapp/customer-inbox/call-tasks/${task.id}/${action}`,
        {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          ...(action === 'complete' ? { body: JSON.stringify({ outcome }) } : {}),
        },
      );
      const payload = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) throw new Error(payload.error || text('The customer call task could not be updated.', 'ग्राहक कॉल कार्य अपडेट नहीं हो सका।'));
      await loadWhatsAppCallTasks();
      setMutationSuccess(
        action === 'cancel'
          ? text('Customer call task cancelled.', 'ग्राहक कॉल कार्य रद्द किया गया।')
          : text('Customer call outcome saved.', 'ग्राहक कॉल का परिणाम सहेजा गया।'),
      );
    } catch (error) {
      setMutationError(error instanceof Error ? error.message : text('The customer call task could not be updated.', 'ग्राहक कॉल कार्य अपडेट नहीं हो सका।'));
    } finally {
      setBusyWhatsAppTaskId(null);
    }
  };

  const isLoading = callsQuery.isLoading || invoicesQuery.isLoading || readinessQuery.isLoading;
  const isFailed = callsQuery.isError || invoicesQuery.isError || readinessQuery.isError;
  const ready = readinessQuery.data;

  return (
    <div className="page-enter space-y-6" data-testid="page-calls">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="font-mono-ui text-[10px] uppercase tracking-[.2em] text-[#d07156]">Owner follow-up desk</p>
          <h1 className="font-display mt-2 text-3xl font-extrabold tracking-[-.04em] text-[#193e35] md:text-[2.45rem]">Calls, on your terms.</h1>
          <p className="mt-2 max-w-xl text-sm leading-6 text-[#68786f]">Keep the next conversation tied to its invoice. You decide when to call and what gets recorded.</p>
        </div>
        <Button onClick={() => { setMutationError(''); setMutationSuccess(''); setShowSchedule(true); }} data-testid="button-new-call" className="h-11 rounded-xl bg-[#286252] px-4 text-[#fbf7ec] hover:bg-[#1e5144]"><Plus size={16} />Schedule a call</Button>
      </header>

      {mutationSuccess && (
        <div role="status" data-testid="status-mutation-success" className="flex items-start gap-3 rounded-xl border border-[#cdddcf] bg-[#edf4eb] px-4 py-3 text-sm text-[#416b54]">
          <CheckCircle2 size={17} className="mt-0.5 shrink-0" /><p>{mutationSuccess}</p>
          <button onClick={() => setMutationSuccess('')} data-testid="button-dismiss-success" aria-label="Dismiss success message" className="ml-auto rounded p-1 hover:bg-[#e1ecdf]"><X size={15} /></button>
        </div>
      )}
      {mutationError && (
        <div role="alert" data-testid="status-mutation-error" className="flex items-start gap-3 rounded-xl border border-[#e6c8ba] bg-[#fbede5] px-4 py-3 text-sm text-[#a04c3b]">
          <AlertCircle size={17} className="mt-0.5 shrink-0" /><p>{mutationError}</p>
          <button onClick={() => setMutationError('')} data-testid="button-dismiss-error" aria-label="Dismiss error message" className="ml-auto rounded p-1 hover:bg-[#f7e1d6]"><X size={15} /></button>
        </div>
      )}

      {isLoading ? (
        <div data-testid="status-calls-loading" aria-label="Loading calls" className="space-y-4">
          <div className="h-[108px] animate-pulse rounded-2xl bg-[#ece8dd]" />
          <div className="h-12 animate-pulse rounded-2xl bg-[#ece8dd]" />
          <div className="space-y-px overflow-hidden rounded-2xl border border-[#e4dfd3] bg-[#fbfaf5]">{[0, 1, 2].map((item) => <div key={item} className="h-[112px] animate-pulse bg-[#f2efe6]" />)}</div>
        </div>
      ) : isFailed ? (
        <div data-testid="status-calls-load-error" className="rounded-2xl border border-[#e5c9ba] bg-[#fcf3eb] p-8 text-center">
          <CircleAlert size={23} className="mx-auto text-[#b65f48]" />
          <h2 className="font-display mt-3 text-lg font-bold text-[#294a40]">Your call desk didn’t load</h2>
          <p className="mt-1 text-sm text-[#7c766c]">Your records are safe. Check your connection and try again.</p>
          <Button onClick={() => { void callsQuery.refetch(); void invoicesQuery.refetch(); void readinessQuery.refetch(); }} data-testid="button-retry-calls" className="mt-4 rounded-xl bg-[#286252] text-[#fbf7ec] hover:bg-[#1e5144]">Try again</Button>
        </div>
      ) : (
        <>
          <section className="grid gap-4 xl:grid-cols-[1.3fr_.9fr]">
            <div className="flex flex-col justify-between gap-5 overflow-hidden rounded-2xl border border-[#285e50] bg-[#24594b] p-5 text-[#f8f3e7] sm:flex-row sm:items-center sm:p-6" data-testid="card-call-readiness">
              <div className="max-w-lg">
                <div className="flex items-center gap-2 text-[#f0a184]"><ShieldCheck size={16} /><p className="font-mono-ui text-[9px] uppercase tracking-[.2em]">Calling readiness</p></div>
                <h2 className="font-display mt-2 text-lg font-extrabold">{ready?.aiVoiceCallsEnabled ? 'AI voice calling is ready' : 'AI voice calls are paused'}</h2>
                <p data-testid="text-ai-readiness-message" className="mt-1.5 text-xs leading-5 text-[#c6d6ca]">{ready?.aiVoiceCallsMessage || 'Live calling is paused until every call adapter is configured.'}</p>
                {ready && <CallSetupGates readiness={ready} />}
              </div>
              <div className="flex shrink-0 gap-2">
                <div data-testid="status-manual-calls" className="rounded-xl border border-[#51786a] bg-[#2b6655] px-3 py-2.5">
                  <p className="text-[9px] font-bold uppercase tracking-[.12em] text-[#bbd1c4]">Manual</p><p className="mt-1 text-xs font-bold">{ready?.manualCallsEnabled ? 'Available' : 'Unavailable'}</p>
                </div>
                <div data-testid="status-ai-calls" className="rounded-xl border border-[#51786a] bg-[#2b6655] px-3 py-2.5">
                  <p className="text-[9px] font-bold uppercase tracking-[.12em] text-[#bbd1c4]">AI voice</p><p className="mt-1 text-xs font-bold">{ready?.aiVoiceCallsEnabled ? 'Available' : 'Setup required'}</p>
                </div>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div data-testid="metric-open-calls" className="rounded-2xl border border-[#e4dfd3] bg-[#fbfaf5] p-4 sm:p-5">
                <p className="text-xs font-semibold text-[#75837a]">Open follow-ups</p><p className="font-display mt-3 text-3xl font-extrabold tracking-tight text-[#294a40]">{activeCount}</p><p className="mt-1 text-[11px] text-[#8a958c]">Tasks still needing a next step</p>
              </div>
              <div data-testid="metric-call-total" className="rounded-2xl border border-[#e4dfd3] bg-[#fbfaf5] p-4 sm:p-5">
                <p className="text-xs font-semibold text-[#75837a]">All call tasks</p><p className="font-display mt-3 text-3xl font-extrabold tracking-tight text-[#294a40]">{callsQuery.data?.total ?? calls.length}</p><p className="mt-1 text-[11px] text-[#8a958c]">Scheduled and past</p>
              </div>
            </div>
          </section>

          <section className="overflow-hidden rounded-2xl border border-[#e4dfd3] bg-[#fbfaf5]">
            <div className="flex flex-col gap-4 border-b border-[#ece8de] px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-5">
              <div><div className="flex items-center gap-2"><h2 className="font-display text-base font-bold text-[#294a40]">Your call list</h2><span className="rounded-full bg-[#f0eee5] px-2 py-0.5 font-mono-ui text-[10px] text-[#718077]">{filteredCalls.length}</span></div><p className="mt-1 text-xs text-[#849087]">Manual calls open the contact’s dialer. AI requests never call without available setup.</p></div>
              <div className="flex flex-wrap gap-1 rounded-xl bg-[#f1efe7] p-1" role="group" aria-label="Filter calls">
                {(['all', 'open', 'completed'] as const).map((value) => (
                  <button key={value} onClick={() => setFilter(value)} data-testid={`filter-calls-${value}`} aria-pressed={filter === value} className={`rounded-lg px-3 py-2 text-[11px] font-bold capitalize transition-colors ${filter === value ? 'bg-[#fbfaf5] text-[#315b4f] shadow-sm' : 'text-[#829087] hover:text-[#42675c]'}`}>{value === 'all' ? 'All' : value === 'open' ? 'Open' : 'Completed'}</button>
                ))}
              </div>
            </div>

            {!filteredCalls.length ? (
              <div data-testid="empty-call-list" className="px-5 py-14 text-center">
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#edf0e7] text-[#5f7e70]"><FileText size={20} /></div>
                <h3 className="font-display mt-4 font-bold text-[#294a40]">{calls.length ? 'Nothing in this view.' : 'No calls on the list.'}</h3>
                <p className="mx-auto mt-1 max-w-sm text-sm leading-6 text-[#77857b]">{calls.length ? 'Try another filter to see more follow-ups.' : 'When an approved invoice needs a conversation, put a clear next step here.'}</p>
                {!calls.length && <Button onClick={() => setShowSchedule(true)} data-testid="button-empty-schedule-call" className="mt-4 rounded-xl bg-[#286252] text-[#fbf7ec] hover:bg-[#1e5144]"><Plus size={15} />Schedule the first call</Button>}
              </div>
            ) : (
              <div className="divide-y divide-[#eeeadf]">{filteredCalls.map((call) => (
                <CallRow
                  key={call.id}
                  call={call}
                  invoice={invoiceById.get(call.invoiceId)}
                  busy={busyCallId === call.id}
                  onApprove={setConfirmApproval}
                  onCancel={(target) => { void doCancel(target); }}
                  onOutcome={setOutcomeCall}
                />
              ))}</div>
            )}
          </section>

          <section className="overflow-hidden rounded-2xl border border-[#e4dfd3] bg-[#fbfaf5]" data-testid="section-whatsapp-customer-call-tasks">
            <div className="border-b border-[#ece8de] px-4 py-4 sm:px-5">
              <div className="flex items-center justify-between gap-3">
                <h2 className="font-display text-base font-bold text-[#294a40]">{text('WhatsApp customer call tasks', 'WhatsApp ग्राहक कॉल कार्य')}</h2>
                <span className="rounded-full bg-[#f0eee5] px-2 py-0.5 font-mono-ui text-[10px] text-[#718077]">{whatsAppCallTasks.length}</span>
              </div>
              <p className="mt-1 text-xs text-[#849087]">{text('These tasks came from the customer inbox. Calls open your device dialer only when you choose.', 'ये कार्य ग्राहक इनबॉक्स से आए हैं। कॉल तभी शुरू होगा जब आप डायलर खोलेंगे।')}</p>
            </div>
            {whatsAppTasksLoading ? (
              <p className="px-5 py-8 text-center text-xs text-[#849087]">{text('Loading customer call tasks…', 'ग्राहक कॉल कार्य लोड हो रहे हैं…')}</p>
            ) : whatsAppTasksError ? (
              <div className="flex items-center justify-between gap-3 px-5 py-6 text-xs text-[#a04c3b]">
                <span>{whatsAppTasksError}</span>
                <Button variant="outline" onClick={() => void loadWhatsAppCallTasks()} className="h-8 rounded-lg text-[10px]">{text('Retry', 'फिर कोशिश करें')}</Button>
              </div>
            ) : !whatsAppCallTasks.length ? (
              <p className="px-5 py-8 text-center text-xs text-[#849087]">{text('No customer call tasks scheduled.', 'कोई ग्राहक कॉल कार्य तय नहीं है।')}</p>
            ) : (
              <div className="divide-y divide-[#eeeadf]">
                {whatsAppCallTasks.map((task) => (
                  <article key={task.id} data-testid={`card-whatsapp-call-task-${task.id}`} className="flex flex-col gap-3 px-4 py-4 sm:flex-row sm:items-start sm:justify-between sm:px-5">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-sm font-bold text-[#294a40]">{task.customerName || `+${task.customerPhone}`}</h3>
                        <span className={`rounded-full px-2.5 py-1 text-[10px] font-bold ${task.status === 'scheduled' ? 'bg-[#e4efe5] text-[#3d7059]' : task.status === 'completed' ? 'bg-[#dcebe8] text-[#286252]' : 'bg-[#ebe9df] text-[#65736a]'}`}>
                          {task.status === 'scheduled' ? text('Scheduled', 'तय') : task.status === 'completed' ? text('Completed', 'पूरा हुआ') : text('Cancelled', 'रद्द')}
                        </span>
                      </div>
                      <p className="mt-1 font-mono-ui text-[11px] text-[#61766b]">+{task.customerPhone}</p>
                      <p className="mt-2 flex items-center gap-1.5 text-xs font-medium text-[#64786e]"><Clock3 size={13} />{dateTime(task.scheduledAt)}</p>
                      {task.outcome && <p className="mt-2 rounded-lg bg-[#edf2e9] px-3 py-2 text-xs leading-5 text-[#506d5e]">{task.outcome}</p>}
                    </div>
                    {task.status === 'scheduled' && (
                      <div className="flex flex-wrap gap-2">
                        <a href={phoneHref(task.customerPhone)} className="inline-flex h-9 items-center gap-2 rounded-xl bg-[#286252] px-3 text-xs font-bold text-[#fbf7ec]"><Phone size={14} />{text('Call contact', 'संपर्क को कॉल करें')}</a>
                        <Button
                          variant="outline"
                          disabled={busyWhatsAppTaskId === task.id}
                          onClick={() => void updateWhatsAppCallTask(task, 'complete')}
                          className="h-9 rounded-xl text-xs"
                        >
                          <CheckCircle2 size={14} />{text('Mark complete', 'पूरा चिह्नित करें')}
                        </Button>
                        <Button
                          variant="outline"
                          disabled={busyWhatsAppTaskId === task.id}
                          onClick={() => void updateWhatsAppCallTask(task, 'cancel')}
                          className="h-9 rounded-xl text-xs"
                        >
                          <X size={13} />{text('Cancel', 'रद्द करें')}
                        </Button>
                      </div>
                    )}
                  </article>
                ))}
              </div>
            )}
          </section>

          <div className="flex items-start gap-3 rounded-2xl border border-[#e5dfd2] bg-[#f1efe7] px-4 py-4 text-xs leading-5 text-[#6e7d73]" data-testid="notice-call-safety">
            <ShieldCheck size={16} className="mt-0.5 shrink-0 text-[#547564]" />
            <p><span className="font-bold text-[#49675a]">Your number, your decision.</span> Manual call links use the invoice contact’s phone number and open your device dialer. They do not start a WhatsApp voice call. AI calling stays paused until Meta Calling, WhatsApp media, and the voice agent are all configured; approval only records your decision and does not call the customer.</p>
          </div>
        </>
      )}

      {showSchedule && <ScheduleDialog invoices={eligibleInvoices} readiness={ready} onClose={() => setShowSchedule(false)} onSubmit={submitSchedule} isPending={createCall.isPending} />}
      {outcomeCall && <OutcomeDialog call={outcomeCall} onClose={() => setOutcomeCall(null)} onSubmit={submitOutcome} isPending={completeCall.isPending} />}
      {confirmApproval && (
        <div className="fixed inset-0 z-[60] flex items-end justify-center bg-[#193e35]/45 p-0 backdrop-blur-[2px] sm:items-center sm:p-5" data-testid="dialog-approve-ai-call">
          <section className="page-enter w-full max-w-[460px] rounded-t-[1.6rem] border border-[#e4dfd3] bg-[#fbfaf5] p-5 shadow-[0_28px_90px_-35px_rgba(20,48,39,.45)] sm:rounded-[1.6rem] sm:p-6">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#f5e6d9] text-[#a16247]"><ShieldCheck size={19} /></div>
            <p className="font-mono-ui mt-4 text-[10px] uppercase tracking-[.19em] text-[#d07156]">Owner approval</p>
            <h2 className="font-display mt-1 text-xl font-extrabold text-[#294a40]">Approve this AI call request?</h2>
            <p className="mt-2 text-sm leading-6 text-[#718077]">This records your approval for {confirmApproval.contactName}. <strong className="font-bold text-[#865c43]">No contact will be called.</strong> {ready?.aiVoiceCallsMessage || 'AI voice calling remains paused until every call adapter is configured.'}</p>
            <div className="mt-4 rounded-xl bg-[#f4f0e7] px-3 py-3 text-xs leading-5 text-[#718077]"><span className="font-bold text-[#49675a]">Permission recorded:</span> {confirmApproval.callPermissionType === 'temporary' ? 'Temporary, valid for 7 days' : 'Permanent'}<br />{confirmApproval.callPermissionEvidence || 'Permission evidence saved on this task.'}</div>
            <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button variant="outline" onClick={() => setConfirmApproval(null)} data-testid="button-cancel-ai-approval" className="rounded-xl border-[#dedacf]">Keep pending</Button>
              <Button onClick={() => { void doApprove(); }} disabled={approveCall.isPending} data-testid="button-confirm-ai-approval" className="rounded-xl bg-[#286252] text-[#fbf7ec] hover:bg-[#1e5144]">{approveCall.isPending ? <LoaderCircle className="animate-spin" size={15} /> : <Check size={15} />}{approveCall.isPending ? 'Recording…' : 'Approve request only'}</Button>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
