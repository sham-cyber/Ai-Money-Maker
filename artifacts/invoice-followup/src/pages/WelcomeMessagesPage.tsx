import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import {
  getGetInvoiceFollowupWelcomeMessageReadinessQueryKey,
  getListInvoiceFollowupWelcomeMessagesQueryKey,
  useCancelInvoiceFollowupWelcomeMessage,
  useCreateInvoiceFollowupWelcomeMessage,
  useGetInvoiceFollowupWelcomeMessageReadiness,
  useListInvoiceFollowupWelcomeMessages,
  type WhatsAppWelcomeMessage,
  type WhatsAppWelcomeMessageInput,
  type WhatsAppWelcomeMessageReadiness,
} from '@workspace/api-client-react';
import {
  CalendarClock,
  Check,
  CheckCircle2,
  CircleAlert,
  Clock3,
  LoaderCircle,
  MessageCircle,
  Plus,
  RefreshCw,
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
import { localeTag, translateTemplate, useLocale } from '@/lib/locale';

const welcomeSchema = z.object({
  recipientName: z.string().trim().min(1, 'Enter the recipient’s name.').max(120, 'Keep the name under 120 characters.'),
  recipientPhone: z.string().trim().min(8, 'Enter a valid phone number.').max(40, 'Keep the number under 40 characters.')
    .refine((value) => value.replace(/\D/g, '').length >= 8, 'Enter at least 8 digits.'),
  consentConfirmed: z.boolean().refine((value) => value, 'Confirm the recipient opted in before scheduling.'),
  consentGrantedAt: z.string().min(1, 'Record when permission was given.'),
  consentEvidence: z.string().trim().min(8, 'Add at least 8 characters of permission evidence.').max(500, 'Keep evidence under 500 characters.'),
  scheduledAt: z.string().min(1, 'Choose a date and time.'),
}).superRefine((value, context) => {
  if (value.consentGrantedAt && Number.isNaN(new Date(value.consentGrantedAt).getTime())) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ['consentGrantedAt'], message: 'Enter a valid date and time.' });
  }
  if (value.scheduledAt && (Number.isNaN(new Date(value.scheduledAt).getTime()) || new Date(value.scheduledAt) <= new Date())) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ['scheduledAt'], message: 'Choose a future date and time.' });
  }
});

type WelcomeValues = z.infer<typeof welcomeSchema>;

const localDateTimeValue = (date: Date) => {
  const offset = date.getTimezoneOffset() * 60_000;
  return new Date(date.getTime() - offset).toISOString().slice(0, 16);
};

const defaultScheduleTime = () => {
  const date = new Date();
  date.setDate(date.getDate() + 1);
  date.setHours(10, 0, 0, 0);
  return localDateTimeValue(date);
};

const dateTimeLabel = (value?: string | null) => value
  ? `${new Intl.DateTimeFormat(localeTag(), {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
      timeZone: 'Asia/Kolkata',
    }).format(new Date(value))} IST`
  : 'Not scheduled';

function errorText(error: unknown) {
  if (typeof error === 'object' && error !== null && 'data' in error) {
    const data = error.data;
    if (typeof data === 'object' && data !== null && 'error' in data && typeof data.error === 'string') return data.error;
  }
  return 'That change could not be saved. Your records are unchanged. Please try again.';
}

const statusPresentation: Record<WhatsAppWelcomeMessage['status'], { label: string; tone: string; detail: string }> = {
  awaiting_setup: { label: 'Paused · setup needed', tone: 'bg-[#f7e7d9] text-[#a35d40]', detail: 'This welcome message is paused until WhatsApp setup is ready.' },
  scheduled: { label: 'Scheduled', tone: 'bg-[#e4efe5] text-[#3d7059]', detail: 'It will be handled at the scheduled time.' },
  sending: { label: 'Sending', tone: 'bg-[#f7e7d9] text-[#a35d40]', detail: 'The message is currently being processed.' },
  sent: { label: 'Accepted by WhatsApp', tone: 'bg-[#e4efe5] text-[#3d7059]', detail: 'WhatsApp accepted this message for delivery. This does not mean it was read.' },
  delivered: { label: 'Delivered', tone: 'bg-[#e4efe5] text-[#3d7059]', detail: 'WhatsApp confirmed this message reached the recipient.' },
  read: { label: 'Read', tone: 'bg-[#dcebe8] text-[#286252]', detail: 'WhatsApp confirmed the recipient read this message.' },
  failed: { label: 'Failed', tone: 'bg-[#f5e1dc] text-[#a44d42]', detail: 'Review the result below before deciding whether another message is needed.' },
  cancelled: { label: 'Cancelled', tone: 'bg-[#ebe9df] text-[#65736a]', detail: 'This scheduled message was cancelled.' },
};

function ReadinessPanel({ readiness }: { readiness?: WhatsAppWelcomeMessageReadiness }) {
  const ready = Boolean(readiness?.ready);
  return (
    <section
      data-testid="panel-welcome-readiness"
      className={`rounded-2xl border p-4 sm:p-5 ${ready ? 'border-[#cdddcf] bg-[#edf4eb]' : 'border-[#e8d5c4] bg-[#fbf1e8]'}`}
    >
      <div className="flex items-start gap-3">
        <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${ready ? 'bg-[#dcebdd] text-[#3d7059]' : 'bg-[#f1dfce] text-[#a56446]'}`}>
          {ready ? <CheckCircle2 size={18} /> : <ShieldCheck size={18} />}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-display text-sm font-extrabold text-[#294a40]">WhatsApp sending readiness</h2>
            <span data-testid="status-welcome-readiness" className={`rounded-full px-2.5 py-1 text-[10px] font-bold ${ready ? 'bg-[#dcebdd] text-[#3d7059]' : 'bg-[#f4e3d6] text-[#975a3f]'}`}>
              {ready ? 'Ready' : 'Paused'}
            </span>
          </div>
          <p data-testid="text-welcome-readiness-message" className="mt-1 text-xs leading-5 text-[#68786f]">
            {readiness?.message || 'Checking your WhatsApp setup…'}
          </p>
          {!ready && Boolean(readiness?.missing.length) && (
            <p data-testid="text-welcome-readiness-missing" className="mt-2 text-[11px] font-semibold text-[#956047]">
              Still needed: {readiness?.missing.map((item) => item === 'approved_template' ? 'an approved message template' : 'WhatsApp credentials').join(' · ')}
            </p>
          )}
          <p className="mt-2 text-[11px] text-[#78867d]">Scheduling records your choice. A message is only marked accepted after WhatsApp returns a message receipt; that is not a read receipt.</p>
        </div>
      </div>
    </section>
  );
}

function ScheduleForm({
  readiness,
  uncertainPriorSend,
  pending,
  onSubmit,
  onClose,
}: {
  readiness?: WhatsAppWelcomeMessageReadiness;
  uncertainPriorSend: boolean;
  pending: boolean;
  onSubmit: (values: WelcomeValues) => Promise<void>;
  onClose: () => void;
}) {
  const form = useForm<WelcomeValues>({
    resolver: zodResolver(welcomeSchema),
    defaultValues: {
      recipientName: '',
      recipientPhone: '',
      consentConfirmed: false,
      consentGrantedAt: '',
      consentEvidence: '',
      scheduledAt: defaultScheduleTime(),
    },
  });

  return (
    <section data-testid="panel-schedule-welcome" className="overflow-hidden rounded-2xl border border-[#e4dfd3] bg-[#fbfaf5]">
      <header className="flex items-start justify-between gap-3 border-b border-[#ebe6da] px-5 py-4 sm:px-6">
        <div>
          <p className="font-mono-ui text-[9px] uppercase tracking-[.19em] text-[#d07156]">A considered first hello</p>
          <h2 className="font-display mt-1 text-lg font-extrabold tracking-tight">Schedule a welcome message</h2>
          <p className="mt-1 max-w-xl text-xs leading-5 text-[#78867d]">The approved WhatsApp template inserts the recipient’s name. Message wording is managed through the approved template.</p>
        </div>
        <button type="button" onClick={onClose} data-testid="button-close-welcome-form" aria-label="Close schedule form" className="rounded-lg p-2 text-[#718077] hover:bg-[#f0eee5]">
          <X size={17} />
        </button>
      </header>
      <Form {...form}>
        <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-5 p-5 sm:p-6">
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField control={form.control} name="recipientName" render={({ field }) => (
              <FormItem>
                <FormLabel className="text-xs font-bold text-[#3b5d50]">Recipient name</FormLabel>
                <FormControl><Input {...field} data-testid="input-welcome-recipient-name" autoComplete="name" placeholder="Name as they know your business" className="h-11 rounded-xl border-[#dedacf] bg-[#fffdf7]" /></FormControl>
                <FormMessage />
              </FormItem>
            )} />
            <FormField control={form.control} name="recipientPhone" render={({ field }) => (
              <FormItem>
                <FormLabel className="text-xs font-bold text-[#3b5d50]">WhatsApp number</FormLabel>
                <FormControl><Input {...field} data-testid="input-welcome-recipient-phone" autoComplete="tel" inputMode="tel" placeholder="+91 98xx xxx xxx" className="h-11 rounded-xl border-[#dedacf] bg-[#fffdf7]" /></FormControl>
                <p className="text-[10px] text-[#849087]">Include the country code where needed.</p>
                <FormMessage />
              </FormItem>
            )} />
          </div>

          <div data-testid="panel-welcome-consent" className="space-y-4 rounded-2xl border border-[#e8d5c4] bg-[#fbf3e9] p-4 sm:p-5">
            <div className="flex gap-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#f1dfce] text-[#a56446]"><ShieldCheck size={17} /></span>
              <div>
                <h3 className="text-sm font-bold text-[#694e3d]">Permission comes first</h3>
                <p className="mt-1 text-xs leading-5 text-[#836f5f]">Only schedule this if the person explicitly agreed to receive a WhatsApp welcome message from your business.</p>
              </div>
            </div>
            <FormField control={form.control} name="consentConfirmed" render={({ field }) => (
              <FormItem>
                <label data-testid="label-welcome-consent-confirmation" className="flex cursor-pointer items-start gap-3 rounded-xl border border-[#e6d4c2] bg-[#fffaf4] p-3.5">
                  <input type="checkbox" checked={field.value} onChange={(event) => field.onChange(event.target.checked)} onBlur={field.onBlur} name={field.name} ref={field.ref} data-testid="checkbox-welcome-consent" className="mt-0.5 h-4 w-4 shrink-0 accent-[#286252]" />
                  <span className="text-xs font-semibold leading-5 text-[#674f40]">I confirm this person opted in to receiving a WhatsApp welcome message.</span>
                </label>
                <FormMessage />
              </FormItem>
            )} />
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField control={form.control} name="consentGrantedAt" render={({ field }) => (
                <FormItem>
                  <FormLabel className="text-xs font-bold text-[#765440]">When did they give permission?</FormLabel>
                  <FormControl><Input {...field} type="datetime-local" data-testid="input-welcome-consent-at" className="h-10 rounded-xl border-[#e1cdbb] bg-[#fffaf4]" /></FormControl>
                  <FormMessage />
                </FormItem>
              )} />
              <FormField control={form.control} name="consentEvidence" render={({ field }) => (
                <FormItem>
                  <FormLabel className="text-xs font-bold text-[#765440]">Short permission evidence</FormLabel>
                  <FormControl><Textarea {...field} data-testid="input-welcome-consent-evidence" maxLength={500} placeholder="For example: agreed in person at the shop on 14 June." className="min-h-[82px] resize-y rounded-xl border-[#e1cdbb] bg-[#fffaf4] text-sm" /></FormControl>
                  <p data-testid="text-welcome-consent-evidence-count" className="text-[10px] text-[#8b7868]">{field.value.trim().length}/500 characters · minimum 8</p>
                  <FormMessage />
                </FormItem>
              )} />
            </div>
          </div>

          <FormField control={form.control} name="scheduledAt" render={({ field }) => (
            <FormItem>
              <FormLabel className="text-xs font-bold text-[#3b5d50]">Send date and time</FormLabel>
              <FormControl><Input {...field} type="datetime-local" data-testid="input-welcome-scheduled-at" className="h-11 rounded-xl border-[#dedacf] bg-[#fffdf7]" /></FormControl>
              <p className="text-[10px] text-[#849087]">Choose a future time in your local timezone. It is saved as an exact date and time.</p>
              <FormMessage />
            </FormItem>
          )} />

          {uncertainPriorSend && (
            <p data-testid="notice-welcome-uncertain-result" role="alert" className="flex items-start gap-2.5 rounded-xl border border-[#e6c8ba] bg-[#fbede5] px-3.5 py-3 text-xs leading-5 text-[#8f4939]">
              <CircleAlert size={16} className="mt-0.5 shrink-0" />
              <span>An earlier message has an uncertain result. It may still have been accepted. Check the recipient’s WhatsApp conversation before scheduling another message to avoid a duplicate.</span>
            </p>
          )}

          {readiness && !readiness.ready && (
            <p data-testid="notice-welcome-paused-before-submit" className="rounded-xl border border-[#ead7c5] bg-[#fbf2e9] px-3.5 py-3 text-xs leading-5 text-[#806a58]">
              This schedule may remain paused until setup is complete. You can still record the recipient’s permission and chosen time.
            </p>
          )}
          <div className="flex flex-col-reverse gap-2 border-t border-[#eee9de] pt-4 sm:flex-row sm:justify-end">
            <Button type="button" variant="outline" onClick={onClose} data-testid="button-cancel-welcome-form" className="h-10 rounded-xl border-[#dedacf]">Not now</Button>
            <Button type="submit" disabled={pending} data-testid="button-submit-welcome" className="h-10 rounded-xl bg-[#286252] text-[#fbf7ec] hover:bg-[#1e5144]">
              {pending ? <LoaderCircle className="animate-spin" size={15} /> : <CalendarClock size={15} />}
              {pending ? 'Saving schedule…' : 'Schedule welcome'}
            </Button>
          </div>
        </form>
      </Form>
    </section>
  );
}

function WelcomeCard({
  message,
  busy,
  onCancel,
}: {
  message: WhatsAppWelcomeMessage;
  busy: boolean;
  onCancel: (message: WhatsAppWelcomeMessage) => void;
}) {
  const status = statusPresentation[message.status];
  const canCancel = message.status === 'scheduled' || message.status === 'awaiting_setup';

  return (
    <article data-testid={`card-welcome-message-${message.id}`} className="px-4 py-4 transition-colors hover:bg-[#f8f6ef] sm:px-5">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex min-w-0 gap-3">
          <span className={`mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${message.status === 'sent' || message.status === 'delivered' ? 'bg-[#e4efe5] text-[#3d7059]' : message.status === 'read' ? 'bg-[#dcebe8] text-[#286252]' : message.status === 'failed' ? 'bg-[#f5e1dc] text-[#a44d42]' : 'bg-[#f6e8dd] text-[#ae654a]'}`}>
            <MessageCircle size={17} />
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h3 data-user-content="true" data-testid={`text-welcome-recipient-${message.id}`} className="truncate text-sm font-bold text-[#294a40]">{message.recipientName}</h3>
              <span data-testid={`status-welcome-message-${message.id}`} className={`inline-flex items-center rounded-full px-2.5 py-1 text-[10px] font-bold ${status.tone}`}>{status.label}</span>
            </div>
            <p data-testid={`text-welcome-phone-${message.id}`} className="mt-1 font-mono-ui text-[11px] text-[#61766b]">+{message.recipientPhone}</p>
            <p data-testid={`text-welcome-scheduled-${message.id}`} className="mt-2 flex items-center gap-1.5 text-xs font-medium text-[#64786e]"><Clock3 size={13} />{dateTimeLabel(message.scheduledAt)}</p>
            <p data-testid={`text-welcome-status-detail-${message.id}`} className="mt-2 text-[11px] leading-5 text-[#7b877f]">{status.detail}</p>
              <div data-testid={`text-welcome-consent-record-${message.id}`} className="mt-3 rounded-xl border border-[#e9e4d9] bg-[#f7f5ee] px-3 py-2.5 text-[11px] leading-5 text-[#748077]">
              Permission recorded {dateTimeLabel(message.consentGrantedAt)}<span className="mx-1">·</span><span data-user-content="true">{message.consentEvidence}</span>
            </div>
            {message.sentAt && (
              <p data-testid={`text-welcome-sent-at-${message.id}`} className="mt-2 flex items-center gap-1.5 text-[11px] font-semibold text-[#3d7059]"><Check size={13} />Accepted by WhatsApp {dateTimeLabel(message.sentAt)}</p>
            )}
            {message.deliveredAt && (
              <p data-testid={`text-welcome-delivered-at-${message.id}`} className="mt-1 flex items-center gap-1.5 text-[11px] font-semibold text-[#3d7059]"><Check size={13} />Delivered {dateTimeLabel(message.deliveredAt)}</p>
            )}
            {message.readAt && (
              <p data-testid={`text-welcome-read-at-${message.id}`} className="mt-1 flex items-center gap-1.5 text-[11px] font-semibold text-[#286252]"><Check size={13} />Read {dateTimeLabel(message.readAt)}</p>
            )}
            {message.status === 'failed' && message.lastError && (
              <p data-user-content="true" data-testid={`text-welcome-last-error-${message.id}`} role="status" className="mt-2 rounded-lg bg-[#fbede5] px-3 py-2 text-[11px] leading-5 text-[#a04c3b]">{message.lastError}</p>
            )}
          </div>
        </div>
        {canCancel && (
          <div className="flex pl-[52px] sm:pl-0">
            <Button onClick={() => onCancel(message)} disabled={busy} variant="outline" data-testid={`button-cancel-welcome-${message.id}`} className="h-9 rounded-xl border-[#e4dfd3] bg-[#fffdf7] px-3 text-xs font-semibold text-[#77847b] hover:border-[#dfb8a8] hover:text-[#a04c3b]">
              {busy ? <LoaderCircle className="animate-spin" size={14} /> : <X size={13} />}
              {busy ? 'Cancelling…' : 'Cancel schedule'}
            </Button>
          </div>
        )}
      </div>
    </article>
  );
}

export default function WelcomeMessagesPage() {
  useLocale();
  const queryClient = useQueryClient();
  const listQuery = useListInvoiceFollowupWelcomeMessages({
    query: {
      queryKey: getListInvoiceFollowupWelcomeMessagesQueryKey(),
      refetchInterval: 15_000,
    },
  });
  const readinessQuery = useGetInvoiceFollowupWelcomeMessageReadiness({
    query: {
      queryKey: getGetInvoiceFollowupWelcomeMessageReadinessQueryKey(),
      refetchInterval: 15_000,
    },
  });
  const createWelcome = useCreateInvoiceFollowupWelcomeMessage();
  const cancelWelcome = useCancelInvoiceFollowupWelcomeMessage();
  const [showForm, setShowForm] = useState(false);
  const [mutationError, setMutationError] = useState('');
  const [mutationSuccess, setMutationSuccess] = useState('');
  const [cancelingId, setCancelingId] = useState<number | null>(null);
  const items = listQuery.data?.items ?? [];
  const uncertainPriorSend = items.some(
    (message) =>
      message.status === 'failed' &&
      message.lastError?.includes('did not confirm'),
  );

  const refresh = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: getListInvoiceFollowupWelcomeMessagesQueryKey() }),
      queryClient.invalidateQueries({ queryKey: getGetInvoiceFollowupWelcomeMessageReadinessQueryKey() }),
    ]);
  };

  const submit = async (values: WelcomeValues) => {
    setMutationError('');
    setMutationSuccess('');
    const payload: WhatsAppWelcomeMessageInput = {
      recipientName: values.recipientName.trim(),
      recipientPhone: values.recipientPhone.trim(),
      consentConfirmed: true,
      consentGrantedAt: new Date(values.consentGrantedAt).toISOString(),
      consentEvidence: values.consentEvidence.trim(),
      scheduledAt: new Date(values.scheduledAt).toISOString(),
    };
    try {
      await createWelcome.mutateAsync({ data: payload });
      await refresh();
      setShowForm(false);
      setMutationSuccess(readinessQuery.data?.ready
        ? 'Welcome message scheduled. Its status will update when WhatsApp returns a message receipt.'
        : 'Schedule saved and currently paused until WhatsApp setup is ready. No message has been sent.');
    } catch (error) {
      setMutationError(errorText(error));
    }
  };

  const cancel = async (message: WhatsAppWelcomeMessage) => {
    if (message.status === 'sent' || message.status === 'sending' || message.status === 'cancelled') return;
    if (!window.confirm(translateTemplate(
      'Cancel the welcome message scheduled for {name}?',
      { name: message.recipientName },
    ))) return;
    setMutationError('');
    setMutationSuccess('');
    setCancelingId(message.id);
    try {
      await cancelWelcome.mutateAsync({ welcomeMessageId: message.id });
      await refresh();
      setMutationSuccess(`Schedule for ${message.recipientName} cancelled. No further message will be sent from this schedule.`);
    } catch (error) {
      setMutationError(errorText(error));
    } finally {
      setCancelingId(null);
    }
  };

  const isLoading = listQuery.isLoading || readinessQuery.isLoading;
  const isError = listQuery.isError || readinessQuery.isError;

  return (
    <div className="page-enter space-y-6" data-testid="page-welcome-messages">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="font-mono-ui text-[10px] uppercase tracking-[.2em] text-[#d07156]">Owner follow-up desk</p>
          <h1 className="font-display mt-2 text-3xl font-extrabold tracking-[-.04em] text-[#193e35] md:text-[2.45rem]">A welcome, on their terms.</h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-[#68786f]">Choose a contact, record their permission, and pick the time. Every scheduled message stays visible here, including anything paused or sent.</p>
        </div>
        <Button onClick={() => { setMutationError(''); setMutationSuccess(''); setShowForm((open) => !open); }} data-testid="button-new-welcome" className="h-11 rounded-xl bg-[#286252] px-4 text-[#fbf7ec] hover:bg-[#1e5144]">
          {showForm ? <X size={16} /> : <Plus size={16} />}{showForm ? 'Close form' : 'Schedule a welcome'}
        </Button>
      </header>

      {mutationSuccess && (
        <div role="status" data-testid="status-welcome-mutation-success" className="flex items-start gap-3 rounded-xl border border-[#cdddcf] bg-[#edf4eb] px-4 py-3 text-sm text-[#416b54]">
          <CheckCircle2 size={17} className="mt-0.5 shrink-0" /><p>{mutationSuccess}</p>
          <button onClick={() => setMutationSuccess('')} data-testid="button-dismiss-welcome-success" aria-label="Dismiss success message" className="ml-auto rounded p-1 hover:bg-[#e1ecdf]"><X size={15} /></button>
        </div>
      )}
      {mutationError && (
        <div role="alert" data-testid="status-welcome-mutation-error" className="flex items-start gap-3 rounded-xl border border-[#e6c8ba] bg-[#fbede5] px-4 py-3 text-sm text-[#a04c3b]">
          <CircleAlert size={17} className="mt-0.5 shrink-0" /><p>{mutationError}</p>
          <button onClick={() => setMutationError('')} data-testid="button-dismiss-welcome-error" aria-label="Dismiss error message" className="ml-auto rounded p-1 hover:bg-[#f5e2d8]"><X size={15} /></button>
        </div>
      )}

      {isLoading ? (
        <div data-testid="status-welcome-loading" aria-label="Loading welcome messages" className="space-y-4">
          <div className="h-24 animate-pulse rounded-2xl bg-[#e8e4d9]" />
          <div className="h-52 animate-pulse rounded-2xl bg-[#ece8dd]" />
          <div className="h-40 animate-pulse rounded-2xl bg-[#ece8dd]" />
        </div>
      ) : isError ? (
        <section data-testid="status-welcome-load-error" role="alert" className="rounded-2xl border border-[#e5c9ba] bg-[#fcf3eb] p-8 text-center">
          <CircleAlert className="mx-auto text-[#b65f48]" size={22} />
          <h2 className="font-display mt-3 text-lg font-bold">We couldn’t load welcome messages</h2>
          <p className="mt-1 text-sm text-[#7c766c]">Your records are safe. Try again in a moment.</p>
          <Button onClick={() => { void Promise.all([listQuery.refetch(), readinessQuery.refetch()]); }} data-testid="button-retry-welcome-load" className="mt-4 h-10 rounded-xl bg-[#286252] text-[#fbf7ec] hover:bg-[#1e5144]">
            <RefreshCw size={15} />Try again
          </Button>
        </section>
      ) : (
        <>
          <ReadinessPanel readiness={readinessQuery.data} />
          {showForm && <ScheduleForm readiness={readinessQuery.data} uncertainPriorSend={uncertainPriorSend} pending={createWelcome.isPending} onSubmit={submit} onClose={() => setShowForm(false)} />}
          <section data-testid="section-welcome-history" className="overflow-hidden rounded-2xl border border-[#e4dfd3] bg-[#fbfaf5]">
            <header className="flex flex-col gap-2 border-b border-[#ece8de] px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="font-display text-base font-bold">Scheduled and recent</h2>
                <p data-testid="text-welcome-message-count" className="mt-1 text-xs text-[#849087]">{listQuery.data?.total ?? 0} {listQuery.data?.total === 1 ? 'message' : 'messages'} on this desk</p>
              </div>
              <span data-testid="text-welcome-history-caption" className="inline-flex items-center gap-2 text-[11px] text-[#76847a]"><CalendarClock size={14} />You remain in control of every schedule</span>
            </header>
            {items.length ? (
              <div className="divide-y divide-[#eeeadf]">
                {items.map((message) => (
                  <WelcomeCard key={message.id} message={message} busy={cancelingId === message.id} onCancel={cancel} />
                ))}
              </div>
            ) : (
              <div data-testid="empty-welcome-messages" className="px-5 py-12 text-center">
                <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#edf0e7] text-[#5f7e70]"><MessageCircle size={21} /></span>
                <h3 className="font-display mt-4 font-bold text-[#294a40]">No welcome messages scheduled.</h3>
                <p className="mx-auto mt-1 max-w-sm text-sm leading-6 text-[#77857b]">When someone has opted in, add their details here and choose a time that suits your business.</p>
                <Button onClick={() => setShowForm(true)} data-testid="button-empty-schedule-welcome" className="mt-4 h-10 rounded-xl bg-[#286252] text-[#fbf7ec] hover:bg-[#1e5144]"><Plus size={15} />Schedule a welcome</Button>
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
