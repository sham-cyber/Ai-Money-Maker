import { useEffect, useMemo, useRef, useState, type ElementType, type ReactNode } from 'react';
import { ClerkProvider, Show, SignIn, SignUp, useClerk, useUser } from '@clerk/react';
import { publishableKeyFromHost } from '@clerk/react/internal';
import { shadcn } from '@clerk/themes';
import { QueryClient, QueryClientProvider, useQueryClient } from '@tanstack/react-query';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { useTheme } from 'next-themes';
import {
  useApproveInvoiceFollowupInvoice,
  useCancelInvoiceFollowupInvoice,
  useCancelInvoiceFollowupReminder,
  useCreateInvoiceFollowupInvoice,
  useExportInvoiceFollowupInvoicesCsv,
  useExtractInvoiceFollowupAudio,
  useExtractInvoiceFollowupDocument,
  useExtractInvoiceFollowupFields,
  useGetInvoiceFollowupInvoice,
  useGetInvoiceFollowupSIESetting,
  useGetInvoiceFollowupWhatsAppStatus,
  useGetInvoiceFollowupWhatsAppIntake,
  useCreateInvoiceFollowupWhatsAppPairingCode,
  useDisconnectInvoiceFollowupWhatsAppIntake,
  useListInvoiceFollowupInvoices,
  useMarkInvoiceFollowupPaid,
  useScheduleInvoiceFollowupReminder,
  useSimulateInvoiceFollowupWhatsAppStatus,
  useUpdateInvoiceFollowupInvoice,
  useUpdateInvoiceFollowupSIESetting,
  useListSocialInquiries,
  useCreateSocialInquiry,
  useAnalyzeSocialInquiry,
  useReviewSocialInquiry,
  useGetTelegramConnectionStatus,
  useConnectTelegramBot,
  useDisconnectTelegramBot,
  useGetMetaSocialConnectionStatus,
  useStartMetaSocialAuthorization,
  useDisconnectMetaSocialAccounts,
  useGetYouTubeConnectionStatus,
  useStartYouTubeAuthorization,
  useListYouTubeChannels,
  useSelectYouTubeChannel,
  useImportYouTubeComments,
  useDisconnectYouTube,
  getListSocialInquiriesQueryKey,
  getGetTelegramConnectionStatusQueryKey,
  getGetMetaSocialConnectionStatusQueryKey,
  getGetYouTubeConnectionStatusQueryKey,
  getListYouTubeChannelsQueryKey,
  getGetInvoiceFollowupDashboardQueryKey,
  getGetInvoiceFollowupInvoiceQueryKey,
  getGetInvoiceFollowupSIESettingQueryKey,
  getGetInvoiceFollowupWhatsAppStatusQueryKey,
  getGetInvoiceFollowupWhatsAppIntakeQueryKey,
  getListInvoiceFollowupInvoicesQueryKey,
  getExportInvoiceFollowupInvoicesCsvQueryKey,
  type Invoice,
  type InvoiceCreateInput,
  type InvoiceAudioUpload,
  type InvoiceDocumentUpload,
  type InvoiceExtractResult,
  type InvoiceLanguageCode,
  type InvoiceLanguageDetection,
  type InvoiceStatus,
  type InvoiceSourceChannel,
  type SocialInquiry,
  type SocialInquiryChannel,
  type SocialInquiryInput,
  type SocialInquiryReviewInput,
  type TelegramConnectionStatus,
  type MetaSocialConnectionStatus,
  type YouTubeConnectionStatus,
  type WhatsAppPairingCode,
} from '@workspace/api-client-react';
import {
  ArrowDownToLine, ArrowLeft, ArrowRight, Bell, CalendarDays, Check, CheckCircle2,
  CircleAlert, Clock3, FilePlus2, FileText, Filter, HandCoins, LayoutDashboard,
  Building2, LogOut, Menu, MessageCircle, MoreHorizontal, Phone, Plus, Search, Settings2, ShieldCheck,
  Sparkles, WalletCards, X, Moon, Sun,
  Instagram, Youtube, Send, MessageSquareText, ClipboardCheck, CircleCheck,
} from 'lucide-react';
import {
  Route, Switch, Link, Redirect, useLocation, Router as WouterRouter,
} from 'wouter';
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form';
import { PwaInstallButton } from '@/components/PwaInstallButton';
import { BusinessHub } from '@/components/BusinessHub';
import OwnerInbox from '@/components/OwnerInbox';
import { PublicAnalyticsPreview } from '@/components/PublicAnalyticsPreview';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import NotFound from '@/pages/not-found';
import CallSchedulePage from '@/pages/CallSchedulePage';
import WelcomeMessagesPage from '@/pages/WelcomeMessagesPage';
import CompanionPage from '@/pages/CompanionPage';
import BusinessPage from '@/pages/BusinessPage';
import BusinessBossPage from '@/pages/BusinessBossPage';
import { OwnerApiSettingsPage } from '@/pages/OwnerApiSettingsPage';
import { LanguageSelector, LocaleProvider, localeTag, translate, translateTemplate, useLocale } from '@/lib/locale';

const clerkPubKey = publishableKeyFromHost(window.location.hostname, import.meta.env.VITE_CLERK_PUBLISHABLE_KEY);
const clerkProxyUrl = import.meta.env.VITE_CLERK_PROXY_URL;
const basePath = import.meta.env.BASE_URL.replace(/\/$/, '');
const queryClient = new QueryClient();
const stripBase = (path: string) => basePath && path.startsWith(basePath) ? path.slice(basePath.length) || '/' : path;
if (!clerkPubKey) throw new Error('Missing VITE_CLERK_PUBLISHABLE_KEY in .env file');

const appearance = {
  theme: shadcn,
  cssLayerName: 'clerk',
  options: { logoPlacement: 'inside' as const, logoLinkUrl: basePath || '/', logoImageUrl: `${window.location.origin}${basePath}/logo.svg` },
  variables: {
    colorPrimary: 'hsl(var(--primary))', colorForeground: 'hsl(var(--foreground))', colorMutedForeground: 'hsl(var(--muted-foreground))',
    colorDanger: 'hsl(var(--destructive))', colorBackground: 'hsl(var(--background))', colorInput: 'hsl(var(--input))',
    colorInputForeground: 'hsl(var(--foreground))', colorNeutral: 'hsl(var(--foreground))', fontFamily: 'DM Sans',
    borderRadius: '0.85rem',
  },
  elements: {
    rootBox: 'w-full flex justify-center',
    cardBox: 'bg-background rounded-2xl w-[440px] max-w-full overflow-hidden shadow-xl',
    card: '!shadow-none !border-0 !bg-transparent !rounded-none',
    footer: '!shadow-none !border-0 !bg-transparent !rounded-none',
    headerTitle: 'text-foreground font-semibold', headerSubtitle: 'text-muted-foreground',
    socialButtonsBlockButtonText: 'text-foreground', formFieldLabel: 'text-foreground',
    footerActionLink: 'text-primary', footerActionText: 'text-muted-foreground',
    dividerText: 'text-muted-foreground', identityPreviewEditButton: 'text-primary',
    formFieldSuccessText: 'text-primary', alertText: 'text-destructive',
    logoBox: 'rounded-xl overflow-hidden', logoImage: 'w-10 h-10',
    socialButtonsBlockButton: 'border-border rounded-xl', formButtonPrimary: 'rounded-xl text-primary-foreground',
    formFieldInput: 'rounded-xl border-border', footerAction: 'text-muted-foreground',
    dividerLine: 'bg-border', alert: 'rounded-xl', otpCodeFieldInput: 'rounded-lg',
    formFieldRow: 'gap-2', main: 'gap-4',
  },
};

const money = (value?: number | null) => value == null ? '—' : new Intl.NumberFormat(localeTag(), {
  style: 'currency', currency: 'INR', maximumFractionDigits: 0,
}).format(value);
const dateLabel = (value?: string | null) => value ? new Intl.DateTimeFormat(localeTag(), { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' }).format(new Date(value)) : 'Not set';
const shortDate = (value?: string | null) => value ? new Intl.DateTimeFormat(localeTag(), { day: 'numeric', month: 'short', timeZone: 'Asia/Kolkata' }).format(new Date(value)) : '—';
const dateTimeLabel = (value?: string | null) => value ? `${new Intl.DateTimeFormat(localeTag(), { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata' }).format(new Date(value))} IST` : 'Not set';
const statusLabel = (status: string) => ({ draft: 'Draft', approved: 'Approved', reported_paid: 'Owner reported paid', cancelled: 'Cancelled' }[status] || status.replaceAll('_', ' '));
const reminderDeliveryLabel = (status: string, mock: boolean, reminderStatus: string) => {
  const label = ({
    sent: 'Sent · waiting for WhatsApp',
    delivered: 'Delivered',
    read: 'Read · blue ticks',
    failed: 'Delivery failed',
  } as Record<string, string>)[status] || (reminderStatus === 'sent' ? 'Sent · waiting for status' : '');
  return label ? `${mock ? 'Demo · ' : ''}${label}` : '';
};
async function fileToBase64(file: File): Promise<string> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  let binary = '';
  for (let offset = 0; offset < bytes.length; offset += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
  }
  return btoa(binary);
}
function apiErrorMessage(error: unknown): string | null {
  if (typeof error !== 'object' || error === null || !('data' in error)) return null;
  const data = error.data;
  if (typeof data !== 'object' || data === null || !('error' in data)) return null;
  return typeof data.error === 'string' ? data.error : null;
}
const sourceLabel = (source: string) => ({ manual: 'Manual entry', paper: 'Paper', whatsapp: 'WhatsApp', phone: 'Phone' }[source] || source);
const todayIso = () => {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const part = (type: string) => parts.find((item) => item.type === type)?.value ?? '';
  return `${part('year')}-${part('month')}-${part('day')}`;
};

function Mark({ small = false }: { small?: boolean }) {
  return <span className={`inline-flex shrink-0 items-center justify-center rounded-xl bg-[#ef876b] text-[#183e35] font-display font-extrabold ${small ? 'h-8 w-8 text-sm' : 'h-10 w-10 text-lg'}`} aria-hidden="true">Ai</span>;
}

function Brand({ light = false }: { light?: boolean }) {
  return <Link href="/" aria-label="Ai-Money-Maker" data-testid="link-brand" className={`flex items-center gap-3 font-display text-lg font-extrabold tracking-tight ${light ? 'text-[#f8f2e7]' : 'text-[#183e35]'}`}><Mark />Ai-Money-Maker</Link>;
}

function ButtonLink({ href, children, variant = 'primary', testId }: { href: string; children: ReactNode; variant?: 'primary' | 'outline'; testId: string }) {
  return <Link href={href} data-testid={testId} className={`inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition-transform hover:-translate-y-0.5 ${variant === 'primary' ? 'bg-[#286252] text-[#fbf7ec] hover:bg-[#1e5144]' : 'border border-[#d8d2c4] bg-[#fbfaf5] text-[#244d42] hover:bg-[#f0eee5]'}`}>{children}</Link>;
}

function Landing() {
  const { locale } = useLocale();
  const { resolvedTheme, setTheme } = useTheme();
  const isDark = resolvedTheme === 'dark';
  return <main className="min-h-[100dvh] bg-[#f7f4eb] text-[#193e35]">
    <header className="mx-auto flex max-w-7xl flex-col items-start gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between md:px-10">
      <Brand />
      <nav className="flex w-full items-center justify-between gap-2 sm:w-auto sm:justify-end sm:gap-3">
        <LanguageSelector compact />
        <button
          type="button"
          onClick={() => setTheme(isDark ? 'light' : 'dark')}
          aria-label={locale === 'hi' ? (isDark ? 'लाइट मोड में बदलें' : 'डार्क मोड में बदलें') : `Switch to ${isDark ? 'light' : 'dark'} mode`}
          title={locale === 'hi' ? (isDark ? 'लाइट मोड में बदलें' : 'डार्क मोड में बदलें') : `Switch to ${isDark ? 'light' : 'dark'} mode`}
          data-testid="button-theme-toggle"
          className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-[#d8d2c4] bg-[#fbfaf5] text-[#42675c] transition-colors hover:bg-[#f0eee5] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#286252] focus-visible:ring-offset-2"
        >
          {isDark ? <Sun size={17} aria-hidden="true" /> : <Moon size={17} aria-hidden="true" />}
        </button>
        <Link href="/sign-in" data-testid="link-sign-in" className="px-3 py-2 text-sm font-semibold text-[#43665c]">Sign in</Link><ButtonLink href="/sign-up" testId="link-get-started">Start <ArrowRight size={16} /></ButtonLink>
      </nav>
    </header>
    <section className="mx-auto max-w-7xl px-4 pb-8 pt-2 md:px-10 md:pb-10">
      <div className="page-enter">
        <BusinessHub publicMode />
      </div>
      <PublicAnalyticsPreview />
    </section>
    <footer className="border-t border-[#e2ddcf] bg-[#eeece1] px-5 py-5 text-xs text-[#78857c] md:px-10">
      <div className="mx-auto flex max-w-7xl flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <span className="font-semibold text-[#5b6d63]">Sponsors</span>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <a href="https://AshaRatnatech.com" target="_blank" rel="noreferrer" className="font-semibold text-[#42675c] hover:underline">AshaRatnatech.com</a>
          <span>Suanpower Industries</span>
          <a href="mailto:connect@asharatnatech.com" className="font-semibold text-[#42675c] hover:underline">Support: connect@asharatnatech.com</a>
        </div>
      </div>
    </footer>
  </main>;
}

function ClerkPage({ mode }: { mode: 'in' | 'up' }) {
  const requestedRedirect = new URLSearchParams(window.location.search).get('redirect_url');
  const redirectTarget = requestedRedirect?.startsWith('/') && !requestedRedirect.startsWith('//')
    ? `${basePath}${requestedRedirect}`
    : `${basePath}/dashboard`;
  return <div className="relative flex min-h-[100dvh] items-center justify-center overflow-hidden bg-[#e9eee5] px-4 py-12">
    <div className="absolute left-[-10%] top-[-20%] h-[55vw] w-[55vw] rounded-full bg-[#f2d9c5]/60 blur-3xl" />
    <div className="absolute bottom-[-30%] right-[-5%] h-[50vw] w-[50vw] rounded-full bg-[#cadbd0]/75 blur-3xl" />
    <div className="relative z-10 w-full max-w-[480px]"><div className="mb-7 flex justify-center"><Brand /></div>
      <div className="mb-5 text-center"><p className="font-mono-ui text-[10px] uppercase tracking-[.24em] text-[#c2694f]">A desk for your next step</p><h1 className="font-display mt-2 text-2xl font-extrabold tracking-tight">{mode === 'in' ? 'Welcome back to your desk.' : 'Make follow-up feel lighter.'}</h1></div>
      {mode === 'in' ? <SignIn routing="path" path={`${basePath}/sign-in`} signUpUrl={`${basePath}/sign-up`} forceRedirectUrl={redirectTarget} /> : <SignUp routing="path" path={`${basePath}/sign-up`} signInUrl={`${basePath}/sign-in`} forceRedirectUrl={`${basePath}/dashboard`} />}
      <Link href="/" data-testid="link-auth-home" className="mt-5 block text-center text-xs font-medium text-[#63766c]">Back to the overview</Link>
    </div>
  </div>;
}

function LoadingState() { return <div className="space-y-4" aria-label="Loading"><div className="h-10 w-56 animate-pulse rounded-xl bg-[#e8e4d9]" /><div className="grid gap-4 md:grid-cols-3"><div className="h-32 animate-pulse rounded-2xl bg-[#ece8dd]" /><div className="h-32 animate-pulse rounded-2xl bg-[#ece8dd]" /><div className="h-32 animate-pulse rounded-2xl bg-[#ece8dd]" /></div><div className="h-64 animate-pulse rounded-2xl bg-[#ece8dd]" /></div>; }
function QueryError({ retry }: { retry: () => void }) { return <div className="rounded-2xl border border-[#e5c9ba] bg-[#fcf3eb] p-8 text-center" data-testid="status-load-error"><CircleAlert className="mx-auto text-[#b65f48]" /><h2 className="mt-3 font-display text-lg font-bold">We couldn't load your desk</h2><p className="mt-1 text-sm text-[#7c766c]">Your records are safe. Try again in a moment.</p><button onClick={retry} data-testid="button-retry-load" className="mt-4 rounded-xl bg-[#286252] px-4 py-2 text-sm font-semibold text-[#fbf7ec]">Try again</button></div>; }

function useSafeSignOut() {
  const { signOut } = useClerk();
  const { user } = useUser();
  const queryClient = useQueryClient();
  const updateAISetting = useUpdateInvoiceFollowupSIESetting();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');

  const run = async () => {
    if (pending) return;
    setPending(true);
    setError('');
    try {
      const setting = await updateAISetting.mutateAsync({ data: { enabled: false } });
      queryClient.setQueryData(
        [...getGetInvoiceFollowupSIESettingQueryKey(), user?.id ?? 'signed-out'],
        setting,
      );
    } catch (cause) {
      setError(apiErrorMessage(cause) ?? 'Business AI could not be confirmed off. You remain signed in; try again.');
      setPending(false);
      return;
    }

    try {
      await signOut({ redirectUrl: basePath || '/' });
    } catch {
      setError('Business AI is off, but sign-out could not finish. Please try again.');
      setPending(false);
    }
  };

  return { run, pending, error };
}

function AppShell({ children, active }: { children: ReactNode; active: string }) {
  useLocale();
  const [menuOpen, setMenuOpen] = useState(false);
  const { user } = useUser();
  const safeSignOut = useSafeSignOut();
  const [location] = useLocation();
  const backTarget = location === '/dashboard'
    ? null
    : location.startsWith('/invoices/')
      ? { href: '/invoices', label: 'Invoices' }
      : location.startsWith('/business/') || location === '/department/scrap'
        ? { href: '/business', label: 'Business' }
        : { href: '/dashboard', label: 'Overview' };
  const aiSettingKey = [...getGetInvoiceFollowupSIESettingQueryKey(), user?.id ?? 'signed-out'];
  const aiSettingQuery = useGetInvoiceFollowupSIESetting({ query: { queryKey: aiSettingKey, refetchInterval: 1000 } });
  const nav = [
    { href: '/dashboard', label: 'Overview', icon: LayoutDashboard },
    { href: '/business', label: 'Business', icon: Building2 },
    { href: '/business/boss', label: 'Supervisor & Boss', icon: Sparkles },
    { href: '/invoices', label: 'Invoices', icon: FileText },
    { href: '/calls', label: 'Call schedule', icon: Phone },
    { href: '/welcome-messages', label: 'Welcome messages', icon: MessageCircle },
    { href: '/social-inquiries', label: 'Social inquiries', icon: MessageSquareText },
    { href: '/companion', label: 'AI Companion', icon: Sparkles },
    { href: '/owner/api-settings', label: 'API & keys', icon: ShieldCheck },
    { href: '/settings', label: 'Settings', icon: Settings2 },
  ];
  return <div className="min-h-[100dvh] bg-[#f7f5ee] text-[#193e35] md:flex">
    <aside className="hidden w-[252px] shrink-0 flex-col bg-[#183e35] px-5 py-6 text-[#f5f1e6] md:flex">
      <Brand light />
      <p className="mt-9 px-3 font-mono-ui text-[9px] uppercase tracking-[.2em] text-[#8ba69b]">Your workspace</p>
      <nav className="mt-3 space-y-1">{nav.map(item => { const Icon = item.icon; return <Link key={item.href} href={item.href} data-testid={`nav-${item.label.toLowerCase()}`} className={`flex items-center gap-3 rounded-xl px-3 py-3 text-sm font-medium transition-colors ${active === item.href ? 'bg-[#2b594c] text-[#fff8eb]' : 'text-[#b9c9c0] hover:bg-[#234b40] hover:text-white'}`}><Icon size={17} />{item.label}{active === item.href && <span className="ml-auto h-1.5 w-1.5 rounded-full bg-[#ed8d70]" />}</Link>; })}</nav>
      <div className="mt-auto rounded-2xl border border-[#34594e] bg-[#21483e] p-4"><div className="flex items-center gap-2 text-[#ed987b]"><MessageCircle size={15} /><span className="text-xs font-bold">WhatsApp, when ready</span></div><p className="mt-2 text-xs leading-5 text-[#b5c5bc]">Reminders wait for your schedule and approved setup.</p><Link href="/settings" data-testid="link-sidebar-whatsapp-settings" className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-[#f5d6bf]">View readiness <ArrowRight size={13} /></Link></div>
      <div className="mt-5 flex items-center gap-3 border-t border-[#34594e] pt-5"><div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#ed8d70] font-display text-xs font-extrabold text-[#193e35]">{user?.firstName?.slice(0, 1) || 'O'}</div><div className="min-w-0 flex-1"><p className="truncate text-xs font-semibold">{user?.fullName ? <span data-user-content="true">{user.fullName}</span> : 'Your account'}</p><p className="truncate text-[10px] text-[#9ab0a5]">{user?.primaryEmailAddress?.emailAddress ? <span data-user-content="true">{user.primaryEmailAddress.emailAddress}</span> : 'Owner workspace'}</p></div><button onClick={() => void safeSignOut.run()} disabled={safeSignOut.pending} data-testid="button-sign-out-sidebar" aria-label="Turn off AI and sign out" title={safeSignOut.pending ? 'Turning AI off…' : 'Turn off AI and sign out'} className="rounded-lg p-2 text-[#b9c9c0] hover:bg-[#34594e] disabled:opacity-50"><LogOut size={15} /></button></div>
      {safeSignOut.error && <p role="alert" data-testid="status-sign-out-error-sidebar" className="mt-2 text-[10px] leading-4 text-[#ffd2c3]">{safeSignOut.error}</p>}
    </aside>
    <div className="relative min-w-0 flex-1">
      <header className="sticky top-0 z-20 flex min-h-[66px] flex-wrap items-center justify-between gap-y-2 border-b border-[#e4dfd3] bg-[#f7f5ee]/95 px-4 py-2 backdrop-blur md:px-9">
        <div className="flex items-center gap-3 md:hidden"><button onClick={() => setMenuOpen(!menuOpen)} data-testid="button-mobile-menu" aria-label={menuOpen ? 'Close workspace menu' : 'Open workspace menu'} aria-expanded={menuOpen} aria-controls="mobile-workspace-menu" className="rounded-lg p-2 text-[#315b4f]"><Menu size={19} /></button><Brand /></div>
        <div className="hidden text-xs text-[#839087] md:block">Owner desk <span className="mx-2 text-[#c7c2b6]">/</span><span className="font-semibold text-[#49655c]">{nav.find(n => n.href === active)?.label || 'Invoices'}</span></div>
        <div className="ml-auto flex items-center gap-1.5 sm:gap-3">
          <LanguageSelector compact />
          <Link href="/dashboard" data-testid="link-global-ai-status" aria-label="Open Owner dashboard to manage business AI" className={`inline-flex items-center gap-1 rounded-full border bg-[#fbfaf5] px-2 py-1.5 text-[9px] font-bold sm:gap-1.5 sm:px-3 sm:py-2 sm:text-[10px] ${aiSettingQuery.data?.enabled ? "border-[#8ab592] text-[#33784a] shadow-[0_0_12px_rgba(68,150,87,.28)]" : "border-[#df9a90] text-[#ae4036]"}`}>
            <Sparkles size={13} className={aiSettingQuery.data?.enabled ? "text-[#2f9d4d] drop-shadow-[0_0_5px_rgba(47,157,77,.65)]" : "text-[#cc4035]"} />
            AI {aiSettingQuery.isLoading ? "…" : aiSettingQuery.isError ? "?" : aiSettingQuery.data?.enabled ? "ON" : "OFF"}
          </Link>
          <span className="hidden items-center gap-2 text-xs text-[#738278] lg:flex"><span className="h-2 w-2 rounded-full bg-[#6e9c7c]" /> Your workspace is private</span>
          <Link href="/invoices/new" data-testid="button-header-add-invoice" className="flex items-center gap-2 rounded-xl bg-[#286252] px-3.5 py-2.5 text-xs font-bold text-[#fbf7ec] hover:bg-[#1e5144]"><Plus size={15} /><span className="hidden sm:inline">Add invoice</span><span className="sm:hidden">Add</span></Link>
        </div>
      </header>
      {menuOpen && <div id="mobile-workspace-menu" className="absolute left-0 right-0 top-[66px] z-30 border-b border-[#ded8cb] bg-[#fbfaf5] p-3 shadow-lg md:hidden"><nav aria-label="Workspace navigation">{nav.map(i => <Link href={i.href} key={i.href} data-testid={`mobile-nav-${i.label.toLowerCase()}`} onClick={() => setMenuOpen(false)} className="block rounded-lg px-4 py-3 text-sm font-semibold">{i.label}</Link>)}</nav><div className="mt-2 border-t border-[#e7e1d5] pt-3">{safeSignOut.error && <p role="alert" data-testid="status-sign-out-error-mobile" className="mb-2 px-3 text-xs leading-5 text-[#a04c3b]">{safeSignOut.error}</p>}<button type="button" onClick={() => void safeSignOut.run()} disabled={safeSignOut.pending} data-testid="button-sign-out-mobile" className="flex min-h-11 w-full items-center gap-2 rounded-lg px-4 py-3 text-left text-sm font-bold text-[#8d443b] disabled:opacity-50"><LogOut size={16} />{safeSignOut.pending ? 'Turning AI off…' : 'Turn off AI and sign out'}</button></div></div>}
      <main className="mx-auto max-w-[1440px] px-4 py-7 md:px-9 md:py-9">{backTarget && <Link href={backTarget.href} data-testid="link-app-back" className="mb-5 inline-flex min-h-11 items-center gap-2 rounded-lg pr-3 text-xs font-semibold text-[#6f8076] hover:text-[#286252]"><ArrowLeft size={15} />Back to {backTarget.label}</Link>}{children}</main>
    </div>
  </div>;
}

function Protected({ children }: { children: ReactNode }) {
  return <><Show when="signed-in">{children}</Show><Show when="signed-out"><Redirect to="/" /></Show></>;
}

function PageHeading({ eyebrow, title, children }: { eyebrow: string; title: string; children?: ReactNode }) {
  return <div className="mb-7 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between"><div><p className="font-mono-ui text-[10px] uppercase tracking-[.2em] text-[#d07156]">{eyebrow}</p><h1 className="font-display mt-2 text-3xl font-extrabold tracking-[-.04em] md:text-[2.45rem]">{title}</h1></div>{children}</div>;
}

function Pill({ children, tone = 'neutral', testId }: { children: ReactNode; tone?: 'neutral' | 'green' | 'orange' | 'red'; testId?: string }) {
  const colors = { neutral: 'bg-[#ebe9df] text-[#65736a]', green: 'bg-[#e4efe5] text-[#3d7059]', orange: 'bg-[#f7e7d9] text-[#a35d40]', red: 'bg-[#f5e1dc] text-[#a44d42]' };
  return <span data-testid={testId} className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[10px] font-bold capitalize ${colors[tone]}`}>{children}</span>;
}

function ErrorNotice({ message }: { message: string }) { return <div className="mb-5 rounded-xl border border-[#e4c5b8] bg-[#fbede5] px-4 py-3 text-sm text-[#a04c3b]" role="alert">{message}</div>; }

function InvoiceRows({ invoices, compact = false }: { invoices?: Invoice[]; compact?: boolean }) {
  if (!invoices?.length) return <div className="px-5 py-12 text-center" data-testid="empty-recent-invoices"><div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#edf0e7] text-[#5f7e70]"><FilePlus2 size={21} /></div><h3 className="font-display mt-4 font-bold">A clean slate, for now.</h3><p className="mx-auto mt-1 max-w-xs text-sm leading-6 text-[#77857b]">Add your first invoice when one lands. Paper, a call, a message — all welcome.</p><ButtonLink href="/invoices/new" testId="empty-add-invoice" ><Plus size={14} /> Add an invoice</ButtonLink></div>;
  return <div className="divide-y divide-[#eeeadf]">{invoices.map(invoice => <Link href={`/invoices/${invoice.id}`} key={invoice.id} data-testid={`row-invoice-${invoice.id}`} className="group flex items-center justify-between gap-3 px-4 py-4 transition-colors hover:bg-[#f5f2e9] md:px-5"><div className="flex min-w-0 items-center gap-3"><div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl font-display text-xs font-extrabold ${invoice.status === 'reported_paid' ? 'bg-[#e6eee4] text-[#52735e]' : 'bg-[#f4e3d8] text-[#a45d42]'}`} data-user-content="true">{(invoice.customerName || 'IN').slice(0, 2).toUpperCase()}</div><div className="min-w-0"><p data-user-content="true" className="truncate text-sm font-semibold text-[#294a40]">{invoice.customerName}</p><p className="mt-0.5 truncate font-mono-ui text-[10px] text-[#839087]"><span data-user-content="true">{invoice.invoiceNumber || `Invoice ${invoice.id}`}</span> <span className="mx-1">·</span>{sourceLabel(invoice.sourceChannel)}</p></div></div><div className="flex shrink-0 items-center gap-4"><div className="hidden text-right sm:block"><p className="font-mono-ui text-xs font-medium text-[#395d50]">{money(invoice.totalAmount)}</p><p className="mt-1 text-[10px] text-[#859087]">{compact ? `Due ${shortDate(invoice.dueDate)}` : dateLabel(invoice.invoiceDate)}</p></div><Pill tone={invoice.status === 'reported_paid' ? 'green' : invoice.status === 'cancelled' ? 'neutral' : invoice.reminderStatus === 'scheduled' || invoice.reminderStatus === 'awaiting_setup' ? 'orange' : 'neutral'}>{invoice.reminderStatus === 'scheduled' ? 'Reminder set' : invoice.reminderStatus === 'awaiting_setup' ? 'Awaiting setup' : statusLabel(invoice.status)}</Pill><ArrowRight size={15} className="text-[#a6afa6] transition-transform group-hover:translate-x-1" /></div></Link>)}</div>;
}

function Dashboard() {
  useLocale();
  const { user } = useUser();
  const client = useQueryClient();
  const aiSettingKey = [...getGetInvoiceFollowupSIESettingQueryKey(), user?.id ?? 'signed-out'];
  const aiSettingQuery = useGetInvoiceFollowupSIESetting({ query: { queryKey: aiSettingKey, refetchInterval: 1000 } });
  const updateAISetting = useUpdateInvoiceFollowupSIESetting();
  const [aiSettingError, setAISettingError] = useState('');
  const [aiPinDialogOpen, setAiPinDialogOpen] = useState(false);
  const [aiPin, setAiPin] = useState('');
  const aiEnabled = aiSettingQuery.data?.enabled ?? false;
  const toggleAI = (enable: boolean) => {
    setAISettingError('');
    if (enable) {
      if (!aiSettingQuery.data?.apiKeyConfigured || !aiSettingQuery.data.pinConfigured) {
        setAISettingError('Save your SIE key and a separate AI PIN under API settings first.');
        return;
      }
      setAiPinDialogOpen(true);
      return;
    }
    updateAISetting.mutate(
      { data: { enabled: false } },
      {
        onSuccess: (setting) => client.setQueryData(aiSettingKey, setting),
        onError: (error) => setAISettingError(apiErrorMessage(error) ?? 'The business AI setting could not be saved.'),
      },
    );
  };
  const activateAI = () => {
    if (!/^\d{4,8}$/.test(aiPin)) {
      setAISettingError('Enter your 4–8 digit AI PIN.');
      return;
    }
    setAISettingError('');
    updateAISetting.mutate(
      { data: { enabled: true, pin: aiPin } },
      {
        onSuccess: (setting) => {
          client.setQueryData(aiSettingKey, setting);
          setAiPin('');
          setAiPinDialogOpen(false);
        },
        onError: (error) => setAISettingError(apiErrorMessage(error) ?? 'The AI PIN could not be verified.'),
      },
    );
  };
  return <>
  <AppShell active="/dashboard"><div className="page-enter">
    <BusinessHub
      active="owner"
      aiEnabled={aiEnabled}
      aiEnabledUntil={aiSettingQuery.data?.enabledUntil}
      aiTotalUsageSeconds={aiSettingQuery.data?.totalUsageSeconds}
      aiCallsRemainingToday={aiSettingQuery.data?.callsRemainingToday}
      aiCallsPerDayLimit={aiSettingQuery.data?.callsPerDayLimit}
      aiQuotaResetAt={aiSettingQuery.data?.quotaResetAt}
      aiHardStopCallsPerDayLimit={aiSettingQuery.data?.hardStopCallsPerDayLimit}
      aiModels={aiSettingQuery.data?.models}
      aiPending={aiSettingQuery.isLoading || aiSettingQuery.isError || updateAISetting.isPending}
      aiError={aiSettingError || (aiSettingQuery.isError ? 'AI status could not load. Refresh to try again.' : undefined)}
      onToggleAI={aiSettingQuery.isError ? undefined : toggleAI}
    />
    <OwnerInbox />
  </div></AppShell>
  <Dialog open={aiPinDialogOpen} onOpenChange={(open) => { if (!open) setAiPin(''); setAiPinDialogOpen(open); }}>
    <DialogContent className="border-[#ded8cc] bg-[#fbfaf5] text-[#193e35] sm:max-w-sm">
      <DialogHeader>
        <DialogTitle className="font-display">Enter your AI PIN</DialogTitle>
        <DialogDescription className="text-[#718077]">AI access lasts up to 2 minutes. A 3-minute hard stop is the backup cutoff. It turns off automatically.</DialogDescription>
      </DialogHeader>
      <input
        aria-label="AI activation PIN"
        data-testid="input-ai-activation-pin"
        type="password"
        inputMode="numeric"
        autoComplete="one-time-code"
        maxLength={8}
        value={aiPin}
        onChange={(event) => setAiPin(event.target.value.replace(/\D/g, "").slice(0, 8))}
        onKeyDown={(event) => { if (event.key === "Enter") activateAI(); }}
        className="rounded-xl border border-[#ded8cc] bg-white px-3 py-3 text-center font-mono-ui text-lg tracking-[.4em]"
        placeholder="••••"
      />
      {aiSettingError && <p role="alert" className="text-center text-xs text-[#a04c3b]">{aiSettingError}</p>}
      <DialogFooter>
        <button type="button" onClick={() => setAiPinDialogOpen(false)} className="rounded-xl border border-[#ded8cc] px-4 py-2.5 text-xs font-bold text-[#557268]">Cancel</button>
        <button type="button" onClick={activateAI} disabled={updateAISetting.isPending || aiPin.length < 4} data-testid="button-confirm-ai-pin" className="rounded-xl bg-[#286252] px-4 py-2.5 text-xs font-bold text-white disabled:opacity-50">{updateAISetting.isPending ? "Checking…" : "Turn AI on"}</button>
      </DialogFooter>
    </DialogContent>
  </Dialog>
  </>;
}

function InvoiceListPage() {
  useLocale();
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [exporting, setExporting] = useState(false);
  const params = useMemo(() => ({ ...(status ? { status: status as InvoiceStatus } : {}), ...(search.trim() ? { search: search.trim() } : {}), limit: 100 }), [status, search]);
  const query = useListInvoiceFollowupInvoices(params);
  const exportParams = useMemo(() => status ? { status: status as InvoiceStatus } : undefined, [status]);
  const exportQuery = useExportInvoiceFollowupInvoicesCsv(exportParams, { query: { enabled: exporting, queryKey: getExportInvoiceFollowupInvoicesCsvQueryKey(exportParams) } });
  useEffect(() => {
    if (exportQuery.data && exporting && exportQuery.isSuccess && !exportQuery.isFetching) {
      const blob = new Blob([exportQuery.data], { type: 'text/csv;charset=utf-8;' });
      const href = URL.createObjectURL(blob);
      const a = document.createElement('a'); a.href = href; a.download = 'invoice-followup.csv'; a.click(); URL.revokeObjectURL(href);
      setExporting(false);
    }
    if (exportQuery.isError) setExporting(false);
  }, [exportQuery.data, exportQuery.isError, exportQuery.isFetching, exportQuery.isSuccess, exporting]);
  const filters = [['', 'All'], ['draft', 'Draft'], ['approved', 'Approved'], ['reported_paid', 'Reported paid'], ['cancelled', 'Cancelled']];
  return <AppShell active="/invoices"><div className="page-enter">
    <PageHeading eyebrow="The paper trail, in one place" title="Invoices"><div className="flex gap-2"><button onClick={() => setExporting(true)} disabled={exporting} data-testid="button-export-invoices" className="inline-flex items-center gap-2 rounded-xl border border-[#d8d2c4] bg-[#fbfaf5] px-3.5 py-2.5 text-xs font-bold text-[#3c6357] disabled:opacity-50"><ArrowDownToLine size={15} />{exporting ? 'Preparing…' : 'Export CSV'}</button><ButtonLink href="/invoices/new" testId="button-create-invoice-list"><Plus size={15} /> Add invoice</ButtonLink></div></PageHeading>
    <div className="mb-4 flex flex-col gap-3 sm:flex-row"><label className="relative flex-1"><Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#8c978e]" /><input value={search} onChange={e => setSearch(e.target.value)} data-testid="input-search-invoices" placeholder="Search customer, invoice number…" className="h-11 w-full rounded-xl border border-[#e2ddd1] bg-[#fbfaf5] pl-10 pr-4 text-sm outline-none placeholder:text-[#9ba49b] focus:border-[#709487] focus:ring-2 focus:ring-[#286252]/10" /></label><div className="flex items-center gap-2 overflow-x-auto"><Filter size={15} className="shrink-0 text-[#829087]" />{filters.map(([value,label])=><button key={value} onClick={() => setStatus(value)} data-testid={`filter-invoice-${value || 'all'}`} className={`shrink-0 rounded-lg px-3 py-2 text-xs font-semibold ${status === value ? 'bg-[#286252] text-[#fbf7ec]' : 'bg-[#ebe9df] text-[#64756b] hover:bg-[#e2dfd4]'}`}>{label}</button>)}</div></div>
    {query.isLoading ? <LoadingState /> : query.isError ? <QueryError retry={() => query.refetch()} /> : <div className="overflow-hidden rounded-2xl border border-[#e4dfd3] bg-[#fbfaf5]"><div className="flex items-center justify-between border-b border-[#ece8de] px-5 py-3"><p className="text-xs font-semibold text-[#718077]" data-testid="text-invoice-count">{query.data?.total ?? 0} records</p><span className="font-mono-ui text-[9px] uppercase tracking-[.16em] text-[#9aa39a]">INR · India</span></div><InvoiceRows invoices={query.data?.items} compact /></div>}
    <p className="mt-4 text-[11px] text-[#8c968d]">Export a CSV to continue in your existing GST or accounting software.</p>
  </div></AppShell>;
}

const invoiceSchema = z.object({
  invoiceNumber: z.string().optional(), supplierGstin: z.string().optional(), customerName: z.string().min(1, 'Add the customer or business name.'),
  customerPhone: z.string().optional(), sourceChannel: z.enum(['manual','paper','whatsapp','phone']),
  invoiceDate: z.string().optional(), dueDate: z.string().optional(),
  taxableAmount: z.string().optional(), gstAmount: z.string().optional(), totalAmount: z.string().optional(),
  sourceText: z.string().optional(), whatsappOptIn: z.boolean(), whatsappMarketingOptIn: z.boolean(),
}).superRefine((values, context) => {
  if (values.whatsappMarketingOptIn && !values.customerPhone?.trim()) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['customerPhone'],
      message: 'Add the customer phone number to record WhatsApp updates consent.',
    });
  }
});
type InvoiceFormValues = z.infer<typeof invoiceSchema>;
const formDefaults: InvoiceFormValues = { invoiceNumber: '', supplierGstin: '', customerName: '', customerPhone: '', sourceChannel: 'manual', invoiceDate: todayIso(), dueDate: '', taxableAmount: '', gstAmount: '', totalAmount: '', sourceText: '', whatsappOptIn: false, whatsappMarketingOptIn: false };
const toNumber = (value?: string) => value?.trim() ? Number(value) : undefined;
const invoiceLanguageOptions: { value: InvoiceLanguageCode; label: string }[] = [
  { value: 'en', label: 'English' }, { value: 'as', label: 'Assamese' }, { value: 'bn', label: 'Bengali' },
  { value: 'brx', label: 'Bodo' }, { value: 'doi', label: 'Dogri' }, { value: 'gu', label: 'Gujarati' },
  { value: 'hi', label: 'Hindi' }, { value: 'kn', label: 'Kannada' }, { value: 'ks', label: 'Kashmiri' },
  { value: 'kok', label: 'Konkani' }, { value: 'mai', label: 'Maithili' }, { value: 'ml', label: 'Malayalam' },
  { value: 'mni', label: 'Manipuri' }, { value: 'mr', label: 'Marathi' }, { value: 'ne', label: 'Nepali' },
  { value: 'or', label: 'Odia' }, { value: 'pa', label: 'Punjabi' }, { value: 'sa', label: 'Sanskrit' },
  { value: 'sat', label: 'Santali' }, { value: 'sd', label: 'Sindhi' }, { value: 'ta', label: 'Tamil' },
  { value: 'te', label: 'Telugu' }, { value: 'ur', label: 'Urdu' },
];
const invoiceLanguageName = (code: string) =>
  translate(invoiceLanguageOptions.find(language => language.value === code)?.label ?? code);

function languageDetectionSummary(detection: InvoiceLanguageDetection) {
  if (detection.status === 'manual_override') {
    return `Manual language hint: ${invoiceLanguageName(detection.selectedLanguage ?? '')}.`;
  }
  if (detection.status === 'detected') {
    return `Likely ${invoiceLanguageName(detection.detectedLanguage ?? '')}, based on the ${detection.script} script.`;
  }
  if (detection.status === 'ambiguous') {
    return `${detection.script} script detected; the exact language is ambiguous.`;
  }
  if (detection.status === 'mixed') {
    return `${detection.script} detected. Choose a language if one should guide field extraction.`;
  }
  return 'There was too little readable text to detect a script. Choose a language if known.';
}

function CapturePage() {
  useLocale();
  const [, setLocation] = useLocation();
  const { user } = useUser();
  const [error, setError] = useState('');
  const [extractError, setExtractError] = useState('');
  const [documentError, setDocumentError] = useState('');
  const [documentFile, setDocumentFile] = useState<File | null>(null);
  const [languageHint, setLanguageHint] = useState<InvoiceLanguageCode | 'auto'>('auto');
  const [languageDetection, setLanguageDetection] = useState<InvoiceLanguageDetection | null>(null);
  const [lastExtractionLanguageHint, setLastExtractionLanguageHint] = useState<InvoiceLanguageCode | null>(null);
  const [audioFile, setAudioFile] = useState<File | null>(null);
  const [audioTranscript, setAudioTranscript] = useState('');
  const [audioError, setAudioError] = useState('');
  const form = useForm<InvoiceFormValues>({ resolver: zodResolver(invoiceSchema), defaultValues: formDefaults });
  const create = useCreateInvoiceFollowupInvoice();
  const extractAudio = useExtractInvoiceFollowupAudio();
  const extractDocument = useExtractInvoiceFollowupDocument();
  const extract = useExtractInvoiceFollowupFields();
  const sieSettingQueryKey = [...getGetInvoiceFollowupSIESettingQueryKey(), user?.id ?? 'signed-out'];
  const sieSetting = useGetInvoiceFollowupSIESetting({
    query: { queryKey: sieSettingQueryKey },
  });
  const qc = useQueryClient();
  const sieEnabled = sieSetting.data?.enabled ?? false;
  const sourceText = form.watch('sourceText');
  const sourceChannel = form.watch('sourceChannel');
  const selectedLanguageHint = languageHint === 'auto' ? undefined : languageHint;
  const needsLanguageReextract = Boolean(
    languageDetection &&
    sourceText?.trim() &&
    (selectedLanguageHint ?? null) !== lastExtractionLanguageHint,
  );
  const startValues = (fields: InvoiceExtractResult['fields']) => {
    if (fields.customerName) form.setValue('customerName', fields.customerName);
    if (fields.customerPhone) form.setValue('customerPhone', fields.customerPhone);
    form.setValue('invoiceNumber', fields.invoiceNumber || '');
    form.setValue('supplierGstin', fields.supplierGstin || '');
    form.setValue('invoiceDate', fields.invoiceDate?.slice(0, 10) || todayIso());
    form.setValue('dueDate', fields.dueDate?.slice(0, 10) || '');
    form.setValue('taxableAmount', fields.taxableAmount == null ? '' : String(fields.taxableAmount));
    form.setValue('gstAmount', fields.gstAmount == null ? '' : String(fields.gstAmount));
    form.setValue('totalAmount', fields.totalAmount == null ? '' : String(fields.totalAmount));
    if (fields.sourceText) form.setValue('sourceText', fields.sourceText);
  };
  const handleExtract = () => {
    setExtractError('');
    if (!sieEnabled) { setExtractError('Business AI is off. Turn it on from the Owner dashboard to use suggestions; manual entry is still available.'); return; }
    if (!sourceText?.trim()) { setExtractError('Paste a note first, or enter the invoice manually below.'); return; }
    extract.mutate({ data: { sourceText, sourceChannel, languageHint: selectedLanguageHint } }, {
      onSuccess: result => {
        startValues(result.fields);
        setLanguageDetection(result.languageDetection);
        setLastExtractionLanguageHint(selectedLanguageHint ?? null);
      },
      onError: error => setExtractError(apiErrorMessage(error) || 'SIE could not prepare suggestions. Your note is still here to review and enter manually.'),
    });
  };
  const handleLanguageReextract = () => {
    const text = sourceText?.trim();
    if (!text) return;
    setExtractError('');
    extract.mutate({
      data: { sourceText: text, sourceChannel, languageHint: selectedLanguageHint },
    }, {
      onSuccess: result => {
        startValues(result.fields);
        setLanguageDetection(result.languageDetection);
        setLastExtractionLanguageHint(selectedLanguageHint ?? null);
      },
      onError: error => setExtractError(apiErrorMessage(error) || 'SIE could not re-extract these fields. Your source text is still available to review.'),
    });
  };
  const handleDocumentExtract = async () => {
    setDocumentError('');
    if (!sieEnabled) { setDocumentError('Business AI is off. Turn it on from the Owner dashboard to read this file; manual entry is still available.'); return; }
    if (!documentFile) { setDocumentError('Choose an invoice image or PDF first.'); return; }
    if (documentFile.size > 5 * 1024 * 1024) { setDocumentError('Keep invoice files under 5 MB.'); return; }
    const supportedTypes: InvoiceDocumentUpload['contentType'][] = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];
    const extension = documentFile.name.toLowerCase().split('.').pop();
    const extensionType: Partial<Record<string, InvoiceDocumentUpload['contentType']>> = {
      jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', pdf: 'application/pdf',
    };
    const contentType = supportedTypes.includes(documentFile.type as InvoiceDocumentUpload['contentType'])
      ? documentFile.type as InvoiceDocumentUpload['contentType']
      : extensionType[extension || ''];
    if (!contentType) {
      setDocumentError('Use a JPEG, PNG, WebP, or PDF invoice file.');
      return;
    }
    try {
      const base64 = await fileToBase64(documentFile);
      extractDocument.mutate({
        data: { contentType, base64, languageHint: selectedLanguageHint },
      }, {
        onSuccess: result => {
          startValues(result.fields);
          setLanguageDetection(result.languageDetection);
          setLastExtractionLanguageHint(selectedLanguageHint ?? null);
          setDocumentError('');
        },
        onError: error => setDocumentError(apiErrorMessage(error) || 'SIE could not read this file. Try a clearer image or enter the details manually.'),
      });
    } catch {
      setDocumentError('This file could not be prepared for reading. Try another image or PDF.');
    }
  };
  const handleAudioExtract = async () => {
    setAudioError('');
    setAudioTranscript('');
    if (!sieEnabled) { setAudioError('Business AI is off. Turn it on from the Owner dashboard to transcribe audio; manual entry is still available.'); return; }
    if (!audioFile) { setAudioError('Choose a voice recording first.'); return; }
    if (audioFile.size > 5 * 1024 * 1024) { setAudioError('Keep audio recordings under 5 MB.'); return; }
    const supportedFormats = ['wav', 'mp3', 'ogg', 'flac', 'm4a', 'mp4', 'webm'] as const;
    const extension = audioFile.name.toLowerCase().split('.').pop() || '';
    const mimeFormat: Partial<Record<string, InvoiceAudioUpload['format']>> = {
      'audio/wav': 'wav', 'audio/x-wav': 'wav', 'audio/wave': 'wav',
      'audio/mpeg': 'mp3', 'audio/mp3': 'mp3', 'audio/ogg': 'ogg',
      'audio/flac': 'flac', 'audio/x-flac': 'flac', 'audio/mp4': 'm4a',
      'video/mp4': 'mp4', 'audio/webm': 'webm',
    };
    const format = supportedFormats.includes(extension as typeof supportedFormats[number])
      ? extension as InvoiceAudioUpload['format']
      : mimeFormat[audioFile.type];
    if (!format) {
      setAudioError('Use a WAV, MP3, OGG, FLAC, M4A, MP4, or WebM recording.');
      return;
    }
    try {
      const base64 = await fileToBase64(audioFile);
      extractAudio.mutate({ data: { format, base64, languageHint: selectedLanguageHint } }, {
        onSuccess: result => {
          startValues(result.fields);
          form.setValue('sourceText', result.transcript);
          form.setValue('sourceChannel', 'phone');
          setLanguageDetection(result.languageDetection);
          setLastExtractionLanguageHint(selectedLanguageHint ?? null);
          setAudioTranscript(result.transcript);
          setAudioError('');
        },
        onError: error => setAudioError(apiErrorMessage(error) || 'SIE could not transcribe this recording. Try another supported audio file or enter the details manually.'),
      });
    } catch {
      setAudioError('This recording could not be prepared for transcription. Try another audio file.');
    }
  };
  const submit = (values: InvoiceFormValues) => {
    setError('');
    const data: InvoiceCreateInput = {
      invoiceNumber: values.invoiceNumber || undefined, supplierGstin: values.supplierGstin || undefined,
      customerName: values.customerName, customerPhone: values.customerPhone || undefined,
      sourceChannel: values.sourceChannel as InvoiceSourceChannel, invoiceDate: values.invoiceDate || null,
      dueDate: values.dueDate || null, taxableAmount: toNumber(values.taxableAmount) ?? null,
      gstAmount: toNumber(values.gstAmount) ?? null, totalAmount: toNumber(values.totalAmount) ?? null,
      sourceText: values.sourceText || undefined, whatsappOptIn: values.whatsappOptIn,
      whatsappMarketingOptIn: values.whatsappMarketingOptIn,
    };
    create.mutate({ data }, { onSuccess: invoice => {
      qc.invalidateQueries({ queryKey: getGetInvoiceFollowupDashboardQueryKey() });
      qc.invalidateQueries({ queryKey: getListInvoiceFollowupInvoicesQueryKey() });
      setLocation(`/invoices/${invoice.id}`);
    }, onError: error => setError(apiErrorMessage(error) || 'We could not save this draft. Check the details and try again.') });
  };
  const Field = ({ name, label, type = 'text', placeholder, required = false }: { name: keyof InvoiceFormValues; label: string; type?: string; placeholder?: string; required?: boolean }) => <FormField control={form.control} name={name as never} render={({ field }) => <FormItem><FormLabel className="text-xs font-semibold text-[#50685d]">{label}{required && <span className="ml-1 text-[#ca7356]">*</span>}</FormLabel><FormControl><Input {...field} type={type} placeholder={placeholder} value={String(field.value ?? '')} data-testid={`input-${name}`} className="h-11 rounded-xl border-[#e0dbcf] bg-[#fffdf8] placeholder:text-[#a1a89e]" /></FormControl><FormMessage /></FormItem>} />;
  return <AppShell active="/invoices"><div className="page-enter mx-auto max-w-4xl">
    <PageHeading eyebrow="Capture, then review" title="A new invoice"><span className="rounded-full bg-[#e7eee5] px-3 py-1.5 text-[10px] font-bold text-[#4b725f]">Saved as a draft</span></PageHeading>
    {error && <ErrorNotice message={error} />}
    <div className="grid gap-5 lg:grid-cols-[1.15fr_.85fr]">
      <section className="order-2 rounded-2xl border border-[#e3ddd0] bg-[#fbfaf5] p-5 lg:order-2"><div className="flex items-start justify-between gap-3"><div className="flex items-start gap-3"><div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#f5e7dc] text-[#b36549]"><Sparkles size={17} /></div><div><h2 className="font-display text-sm font-bold">Business-wide AI</h2><p className="mt-1 text-xs leading-5 text-[#7b887e]">{sieEnabled ? 'AI is active. Each module still needs its own opt-in; SIE suggestions require owner review.' : 'AI is off. Manual invoice entry remains available.'}</p></div></div><span className={`flex shrink-0 items-center gap-1.5 text-[9px] font-bold uppercase ${sieEnabled ? 'text-[#347a4b]' : 'text-[#b54139]'}`}><span className={`h-2 w-2 rounded-full ${sieEnabled ? 'bg-[#39a858] shadow-[0_0_9px_rgba(57,168,88,.8)]' : 'bg-[#cf4a40]'}`} />{sieSetting.isLoading ? 'Loading' : sieSetting.isError ? 'Unavailable' : sieEnabled ? 'AI on' : 'AI off'}</span></div><Link href="/dashboard" data-testid="link-manage-ai-from-invoice" className="mt-3 inline-flex items-center gap-1 text-xs font-bold text-[#b15e43] underline underline-offset-2">Manage AI in Owner hub · PIN required to turn on <ArrowRight size={13} /></Link>
        {sieSetting.isError && <p className="mt-3 text-[10px] text-[#a04c3b]" role="alert" data-testid="status-sie-setting">Could not load the business AI setting. Manual entry is still available.</p>}
        <div className="mt-5 rounded-xl border border-[#e8e2d6] bg-[#f6f4ec] p-3">
          <label className="mb-2 block text-xs font-semibold text-[#50685d]" htmlFor="invoice-language">Invoice language</label>
          <select
            id="invoice-language"
            value={languageHint}
            onChange={event => setLanguageHint(event.target.value === 'auto' ? 'auto' : event.target.value as InvoiceLanguageCode)}
            data-testid="select-invoice-language"
            className="h-11 w-full rounded-xl border border-[#e0dbcf] bg-[#fffdf8] px-3 text-sm text-[#355a4f]"
          >
            <option value="auto">Auto-detect from recognized text</option>
            {invoiceLanguageOptions.map(language => <option key={language.value} value={language.value}>{language.label}</option>)}
          </select>
          <p className="mt-2 text-[10px] leading-4 text-[#849087]">Automatic detection checks the script in recognized text. A selected language guides field extraction; it does not change the OCR model or guarantee accuracy.</p>
          {languageDetection && <div className="mt-3 rounded-lg border border-[#dce5da] bg-[#fbfaf5] p-3" role="status" data-testid="status-invoice-language">
            <p className="text-xs font-semibold text-[#426d5d]">{languageDetectionSummary(languageDetection)}</p>
            {languageDetection.candidateLanguages.length > 1 && <p className="mt-1 text-[10px] leading-4 text-[#718077]">Possible languages: {languageDetection.candidateLanguages.map(invoiceLanguageName).join(', ')}.</p>}
            <p className="mt-1 text-[10px] leading-4 text-[#849087]">This is a script-based hint, not a language-accuracy benchmark. Review the source text and every extracted field.</p>
          </div>}
          {needsLanguageReextract && <button
            type="button"
            onClick={handleLanguageReextract}
            disabled={!sieEnabled || sieSetting.isLoading || sieSetting.isError || extract.isPending}
            data-testid="button-reextract-invoice-language"
            className="mt-3 inline-flex w-full items-center justify-center gap-2 rounded-xl border border-[#d7d0c3] px-4 py-2.5 text-xs font-bold text-[#426d5d] hover:bg-[#f2f0e8] disabled:opacity-50"
          >
            <Sparkles size={14} />
            {extract.isPending ? 'Re-extracting fields…' : `Re-extract fields using ${selectedLanguageHint ? invoiceLanguageName(selectedLanguageHint) : 'automatic detection'}`}
          </button>}
        </div>
        <div className="mt-5 rounded-xl border border-[#e8e2d6] bg-[#f6f4ec] p-3">
          <label className="mb-2 block text-xs font-semibold text-[#50685d]" htmlFor="invoice-document">Invoice photo or PDF</label>
          <Input id="invoice-document" type="file" accept="image/jpeg,image/png,image/webp,application/pdf" onChange={e => { setDocumentFile(e.target.files?.[0] || null); setDocumentError(''); setLanguageDetection(null); setLastExtractionLanguageHint(null); }} data-testid="input-invoice-document" className="h-auto min-h-11 rounded-xl border-[#e0dbcf] bg-[#fffdf8] py-2 text-xs file:mr-3 file:rounded-lg file:border-0 file:bg-[#e8eee6] file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-[#426d5d]" />
          {documentFile && <p className="mt-2 truncate text-[10px] text-[#68786f]" data-testid="text-selected-invoice-file">{documentFile.name}</p>}
          {documentError && <p className="mt-3 text-xs text-[#a04c3b]" role="alert" data-testid="status-document-extraction">{documentError}</p>}
          <button type="button" onClick={handleDocumentExtract} disabled={!sieEnabled || sieSetting.isLoading || sieSetting.isError || extractDocument.isPending || !documentFile} data-testid="button-read-invoice" className="mt-3 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#286252] px-4 py-2.5 text-xs font-bold text-[#fbf7ec] hover:bg-[#1e5144] disabled:opacity-50"><FileText size={14} />{extractDocument.isPending ? 'Reading with SIE…' : sieEnabled ? 'Read invoice with SIE' : 'Business AI is off'}</button>
          <p className="mt-3 text-[10px] leading-4 text-[#849087]">{sieEnabled ? 'The file is sent to SIE Serverless for reading and may use SIE credits. The original file is not saved here. Review every suggestion before saving.' : 'Turn business AI on from the Owner dashboard to read this file. Manual invoice entry stays available.'}</p>
        </div>
        <div className="mt-5 rounded-xl border border-[#e8e2d6] bg-[#f6f4ec] p-3">
          <label className="mb-2 block text-xs font-semibold text-[#50685d]" htmlFor="invoice-audio">Phone recording or voice note</label>
          <Input id="invoice-audio" type="file" accept="audio/wav,audio/x-wav,audio/mpeg,audio/ogg,audio/flac,audio/mp4,video/mp4,audio/webm,.wav,.mp3,.ogg,.flac,.m4a,.mp4,.webm" onChange={e => { const file = e.target.files?.[0] || null; setAudioFile(file); setAudioError(''); setAudioTranscript(''); setLanguageDetection(null); setLastExtractionLanguageHint(null); if (file) form.setValue('sourceChannel', 'phone'); }} data-testid="input-invoice-audio" className="h-auto min-h-11 rounded-xl border-[#e0dbcf] bg-[#fffdf8] py-2 text-xs file:mr-3 file:rounded-lg file:border-0 file:bg-[#e8eee6] file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-[#426d5d]" />
          {audioFile && <p className="mt-2 truncate text-[10px] text-[#68786f]" data-testid="text-selected-audio-file">{audioFile.name}</p>}
          {audioError && <p className="mt-3 text-xs text-[#a04c3b]" role="alert" data-testid="status-audio-extraction">{audioError}</p>}
          {audioTranscript && <div className="mt-3 rounded-lg border border-[#dce5da] bg-[#fbfaf5] p-3" data-testid="panel-audio-transcript"><p className="text-[10px] font-bold uppercase tracking-wide text-[#567360]">Transcript · review before saving</p><p className="mt-2 whitespace-pre-wrap text-xs leading-5 text-[#52675a]" data-testid="text-audio-transcript">{audioTranscript}</p></div>}
          <button type="button" onClick={handleAudioExtract} disabled={!sieEnabled || sieSetting.isLoading || sieSetting.isError || extractAudio.isPending || !audioFile} data-testid="button-transcribe-invoice-audio" className="mt-3 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#286252] px-4 py-2.5 text-xs font-bold text-[#fbf7ec] hover:bg-[#1e5144] disabled:opacity-50"><FileText size={14} />{extractAudio.isPending ? 'Transcribing and suggesting…' : sieEnabled ? 'Transcribe and suggest fields' : 'Business AI is off'}</button>
          <p className="mt-3 text-[10px] leading-4 text-[#849087]">{sieEnabled ? 'The recording is sent to SIE for transcription and field suggestions and is not saved. Only the transcript may be saved with your reviewed draft. This never places a call.' : 'Turn business AI on from the Owner dashboard to transcribe this recording. The audio is not saved, and manual entry remains available.'}</p>
        </div>
        {audioTranscript && <div className="mt-5"><label className="mb-2 block text-xs font-semibold text-[#50685d]" htmlFor="source-note">Transcript and invoice note</label><Textarea id="source-note" value={sourceText} onChange={e => { form.setValue('sourceText', e.target.value); setLanguageDetection(null); setLastExtractionLanguageHint(null); }} data-testid="input-source-note" placeholder={'Example: Mira Electricals, INV-2411, due 30 Jun, total ₹18,950'} className="min-h-36 resize-y rounded-xl border-[#e0dbcf] bg-[#fffdf8] text-sm leading-6 placeholder:text-[#a1a89e]" /></div>}
        {!audioTranscript && <div className="mt-5"><label className="mb-2 block text-xs font-semibold text-[#50685d]" htmlFor="source-note">Invoice note or message</label><Textarea id="source-note" value={sourceText} onChange={e => { form.setValue('sourceText', e.target.value); setLanguageDetection(null); setLastExtractionLanguageHint(null); }} data-testid="input-source-note" placeholder={'Example: Mira Electricals, INV-2411, due 30 Jun, total ₹18,950'} className="min-h-36 resize-y rounded-xl border-[#e0dbcf] bg-[#fffdf8] text-sm leading-6 placeholder:text-[#a1a89e]" /></div>}
        <div className="mt-4"><label className="mb-2 block text-xs font-semibold text-[#50685d]" htmlFor="source-channel">Where did it arrive?</label><select id="source-channel" value={sourceChannel} onChange={e => form.setValue('sourceChannel', e.target.value as InvoiceFormValues['sourceChannel'])} data-testid="select-source-channel" className="h-11 w-full rounded-xl border border-[#e0dbcf] bg-[#fffdf8] px-3 text-sm text-[#355a4f]"><option value="manual">Manual entry</option><option value="paper">Paper invoice</option><option value="whatsapp">WhatsApp</option><option value="phone">Phone call</option></select></div>
        {extractError && <p className="mt-3 text-xs text-[#a04c3b]" role="alert">{extractError}</p>}
        <button type="button" onClick={handleExtract} disabled={!sieEnabled || sieSetting.isLoading || sieSetting.isError || extract.isPending} data-testid="button-suggest-fields" className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-xl border border-[#d7d0c3] px-4 py-2.5 text-xs font-bold text-[#426d5d] hover:bg-[#f2f0e8] disabled:opacity-50"><Sparkles size={14} />{extract.isPending ? 'Reading your note…' : sieEnabled ? 'Suggest fields from note' : 'Business AI is off'}</button>
        <p className="mt-3 text-[10px] leading-4 text-[#92988f]">{sieEnabled ? 'Pasted notes are sent to SIE for extraction and may use credits. Suggestions can be incomplete or wrong; review and edit every field before saving.' : 'Turn business AI on from the Owner dashboard to extract suggestions. Manual entry remains available.'}</p>
      </section>
      <section className="order-1 rounded-2xl border border-[#e3ddd0] bg-[#fbfaf5] p-5 md:p-6 lg:order-1">
        <div className="mb-5"><h2 className="font-display text-base font-bold">Invoice details</h2><p className="mt-1 text-xs text-[#7b887e]">Start with the essentials. Everything can be corrected before approval.</p></div>
        <Form {...form}><form onSubmit={form.handleSubmit(submit)} className="space-y-5">
          <div className="grid gap-4 sm:grid-cols-2"><Field name="customerName" label="Customer or business" placeholder="e.g. Mira Electricals" required /><Field name="customerPhone" label="Customer phone" placeholder="+91 98765 43210" /></div>
          <div className="grid gap-4 sm:grid-cols-2"><Field name="invoiceNumber" label="Invoice number" placeholder="e.g. INV-2411" /><Field name="supplierGstin" label="Supplier GSTIN" placeholder="15-character GSTIN" /></div>
          <div className="grid gap-4 sm:grid-cols-2"><Field name="invoiceDate" label="Invoice date" type="date" /><Field name="dueDate" label="Due date" type="date" /></div>
          <div className="grid gap-4 sm:grid-cols-3"><Field name="taxableAmount" label="Taxable amount (₹)" type="number" placeholder="0.00" /><Field name="gstAmount" label="GST amount (₹)" type="number" placeholder="0.00" /><Field name="totalAmount" label="Invoice total (₹)" type="number" placeholder="0.00" /></div>
          <FormField control={form.control} name="whatsappOptIn" render={({ field }) => <FormItem className="flex items-start gap-3 rounded-xl border border-[#e8e2d6] bg-[#f6f4ec] p-3"><FormControl><Checkbox checked={field.value} onCheckedChange={field.onChange} data-testid="checkbox-whatsapp-opt-in" className="mt-0.5" /></FormControl><div className="space-y-1"><FormLabel className="text-xs font-semibold text-[#48665b]">Customer has opted in to WhatsApp reminders</FormLabel><p className="text-[10px] leading-4 text-[#849087]">Only schedule if the customer has explicitly agreed. Sends remain paused until setup is complete.</p></div></FormItem>} />
          <FormField control={form.control} name="whatsappMarketingOptIn" render={({ field }) => <FormItem className="flex items-start gap-3 rounded-xl border border-[#e8e2d6] bg-[#f6f4ec] p-3"><FormControl><Checkbox checked={field.value} onCheckedChange={field.onChange} data-testid="checkbox-whatsapp-marketing-opt-in" className="mt-0.5" /></FormControl><div className="space-y-1"><FormLabel className="text-xs font-semibold text-[#48665b]">I confirm the customer explicitly agreed to receive WhatsApp updates and offers at this phone number, separately from invoice reminders.</FormLabel><p className="text-[10px] leading-4 text-[#849087]">Optional. Leave unchecked unless you have explicit permission. No WhatsApp message or OTP is sent when saving.</p></div></FormItem>} />
          <div className="flex flex-col-reverse gap-2 border-t border-[#ece7dc] pt-5 sm:flex-row sm:justify-end"><Link href="/invoices" data-testid="button-cancel-capture" className="inline-flex items-center justify-center rounded-xl px-4 py-2.5 text-xs font-semibold text-[#718077] hover:bg-[#f1efe7]">Cancel</Link><Button type="submit" disabled={create.isPending} data-testid="button-save-draft" className="h-11 rounded-xl bg-[#286252] px-5 text-xs font-bold text-[#fbf7ec] hover:bg-[#1e5144]">{create.isPending ? 'Saving draft…' : 'Save draft and review'} <ArrowRight size={14} className="ml-2" /></Button></div>
        </form></Form>
      </section>
    </div>
  </div></AppShell>;
}

function InvoiceDetail({ invoiceId }: { invoiceId: number }) {
  useLocale();
  const query = useGetInvoiceFollowupInvoice(invoiceId);
  const invoice = query.data;
  const qc = useQueryClient();
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [showSchedule, setShowSchedule] = useState(false);
  const [showPaid, setShowPaid] = useState(false);
  const [showEdit, setShowEdit] = useState(false);
  const [scheduleDate, setScheduleDate] = useState('');
  const [scheduleTime, setScheduleTime] = useState('10:00');
  const [paymentNote, setPaymentNote] = useState('');
  const [editFields, setEditFields] = useState({ invoiceNumber: '', supplierGstin: '', customerName: '', customerPhone: '', invoiceDate: '', dueDate: '', taxableAmount: '', gstAmount: '', totalAmount: '', whatsappOptIn: false });
  const approve = useApproveInvoiceFollowupInvoice();
  const update = useUpdateInvoiceFollowupInvoice();
  const schedule = useScheduleInvoiceFollowupReminder();
  const simulateStatus = useSimulateInvoiceFollowupWhatsAppStatus();
  const cancelReminder = useCancelInvoiceFollowupReminder();
  const paid = useMarkInvoiceFollowupPaid();
  const cancel = useCancelInvoiceFollowupInvoice();
  const { data: setup } = useGetInvoiceFollowupWhatsAppStatus({ query: { queryKey: getGetInvoiceFollowupWhatsAppStatusQueryKey() } });
  const invalidate = () => {
    qc.invalidateQueries({ queryKey: getGetInvoiceFollowupInvoiceQueryKey(invoiceId) });
    qc.invalidateQueries({ queryKey: getGetInvoiceFollowupDashboardQueryKey() });
    qc.invalidateQueries({ queryKey: getListInvoiceFollowupInvoicesQueryKey() });
  };
  const run = (fn: (options: { onSuccess: () => void; onError: () => void }) => void, done: string) => {
    setError(''); setSuccess('');
    fn({ onSuccess: () => { invalidate(); setSuccess(done); }, onError: () => setError('That change could not be saved. Please try again.') });
  };
  const isBusy = approve.isPending || update.isPending || schedule.isPending || simulateStatus.isPending || cancelReminder.isPending || paid.isPending || cancel.isPending;
  if (query.isLoading) return <AppShell active="/invoices"><LoadingState /></AppShell>;
  if (query.isError || !invoice) return <AppShell active="/invoices"><QueryError retry={() => query.refetch()} /></AppShell>;
  const draftUpdate = (data: Parameters<typeof update.mutate>[0]['data']) => update.mutate({ invoiceId, data }, { onSuccess: () => { invalidate(); setSuccess('Invoice details updated.'); }, onError: () => setError('Could not save the updated details.') });
  const openEdit = () => {
    setEditFields({
      invoiceNumber: invoice.invoiceNumber || '', supplierGstin: invoice.supplierGstin || '',
      customerName: invoice.customerName || '', customerPhone: invoice.customerPhone || '',
      invoiceDate: invoice.invoiceDate || '', dueDate: invoice.dueDate || '',
      taxableAmount: invoice.taxableAmount == null ? '' : String(invoice.taxableAmount),
      gstAmount: invoice.gstAmount == null ? '' : String(invoice.gstAmount),
      totalAmount: invoice.totalAmount == null ? '' : String(invoice.totalAmount),
      whatsappOptIn: invoice.whatsappOptIn,
    });
    setShowEdit(true);
  };
  const saveEdits = () => {
    if (!editFields.customerName.trim()) { setError('Customer name cannot be empty.'); return; }
    draftUpdate({
      invoiceNumber: editFields.invoiceNumber || null, supplierGstin: editFields.supplierGstin || null,
      customerName: editFields.customerName.trim(), customerPhone: editFields.customerPhone || null,
      invoiceDate: editFields.invoiceDate || null, dueDate: editFields.dueDate || null,
      taxableAmount: toNumber(editFields.taxableAmount) ?? null, gstAmount: toNumber(editFields.gstAmount) ?? null,
      totalAmount: toNumber(editFields.totalAmount) ?? null, whatsappOptIn: editFields.whatsappOptIn,
    });
    setShowEdit(false);
  };
  const handleSchedule = () => {
    if (!invoice.whatsappOptIn) { setError('Scheduling requires the customer’s explicit WhatsApp opt-in.'); return; }
    if (!scheduleDate) { setError('Choose a date and time for this reminder.'); return; }
    run(({ onSuccess, onError }) => schedule.mutate({ invoiceId, data: { scheduledAt: new Date(`${scheduleDate}T${scheduleTime}:00+05:30`).toISOString() } }, { onSuccess: () => onSuccess(), onError }), 'Reminder scheduled. It will remain paused until WhatsApp setup is ready.');
    setShowSchedule(false);
  };
  const summary = [
    ['Invoice date', dateLabel(invoice.invoiceDate)], ['Due date', dateLabel(invoice.dueDate)],
    ['Taxable amount', money(invoice.taxableAmount)], ['GST amount', money(invoice.gstAmount)],
    ['Customer phone', invoice.customerPhone || 'Not added'], ['Source', sourceLabel(invoice.sourceChannel)],
    ['WhatsApp opt-in', invoice.whatsappOptIn ? `Yes${invoice.whatsappOptInAt ? ` · ${dateLabel(invoice.whatsappOptInAt)}` : ''}` : 'Not recorded'],
    ['WhatsApp updates/offers consent', invoice.whatsappMarketingOptOutAt ? `Opted out · ${dateLabel(invoice.whatsappMarketingOptOutAt)}` : invoice.whatsappMarketingOptIn ? `Yes · ${invoice.whatsappMarketingOptInAt ? dateLabel(invoice.whatsappMarketingOptInAt) : 'time unavailable'} · ${invoice.whatsappMarketingConsentSource || 'Source unavailable'}` : 'Not recorded'],
  ];
  return <AppShell active="/invoices"><div className="page-enter mx-auto max-w-5xl">
    {error && <ErrorNotice message={error} />}{success && <div data-testid="status-invoice-action-success" className="mb-5 flex items-center gap-2 rounded-xl border border-[#c9dbca] bg-[#edf5eb] px-4 py-3 text-sm text-[#416e53]"><CheckCircle2 size={16} />{success}</div>}
    <div className="mb-6 flex flex-col justify-between gap-4 sm:flex-row sm:items-start"><div><div className="flex flex-wrap items-center gap-2"><Pill tone={invoice.status === 'reported_paid' ? 'green' : 'neutral'}>{statusLabel(invoice.status)}</Pill>{invoice.reminderStatus !== 'not_scheduled' && <Pill tone={invoice.reminderStatus === 'scheduled' || invoice.reminderStatus === 'awaiting_setup' ? 'orange' : 'neutral'}>{invoice.reminderStatus.replaceAll('_',' ')}</Pill>}{reminderDeliveryLabel(invoice.reminderDeliveryStatus, invoice.reminderDeliveryMock, invoice.reminderStatus) && <Pill tone={invoice.reminderDeliveryStatus === 'read' || invoice.reminderDeliveryStatus === 'delivered' ? 'green' : invoice.reminderDeliveryStatus === 'failed' ? 'red' : 'orange'} testId="status-whatsapp-delivery">{reminderDeliveryLabel(invoice.reminderDeliveryStatus, invoice.reminderDeliveryMock, invoice.reminderStatus)}</Pill>}</div><h1 className="font-display mt-3 text-3xl font-extrabold tracking-[-.04em]" data-testid={`text-invoice-customer-${invoice.id}`}>{invoice.customerName}</h1><p className="mt-1 font-mono-ui text-xs text-[#859087]">{invoice.invoiceNumber || `Invoice ${invoice.id}`} <span className="mx-1">·</span>Added {dateLabel(invoice.createdAt)}</p></div><div className="sm:text-right"><p className="font-mono-ui text-2xl font-medium tracking-tight" data-testid={`text-invoice-total-${invoice.id}`}>{money(invoice.totalAmount)}</p><p className="mt-1 text-xs text-[#819087]">Invoice total</p></div></div>
    <div className="grid gap-5 lg:grid-cols-[1.25fr_.75fr]">
      <div className="space-y-5">
        <section className="rounded-2xl border border-[#e4dfd3] bg-[#fbfaf5] p-5 md:p-6"><div className="flex items-center justify-between"><div><h2 className="font-display text-base font-bold">Invoice details</h2><p className="mt-1 text-xs text-[#859087]">Make corrections here before approval.</p></div><Pill>{sourceLabel(invoice.sourceChannel)}</Pill></div>
          <div className="mt-5 grid gap-x-8 gap-y-5 sm:grid-cols-2">{summary.map(([label,value])=><div key={label}><p className="text-[10px] font-semibold uppercase tracking-[.11em] text-[#879188]">{label}</p><p className="mt-1.5 text-sm font-medium text-[#35584c]" data-testid={`detail-${label.toLowerCase().replaceAll(' ','-')}`}>{value}</p></div>)}</div>
          {invoice.whatsappMarketingConsentText && <details className="mt-5 rounded-xl bg-[#f4f1e8] p-4" data-testid="details-whatsapp-marketing-consent"><summary className="cursor-pointer text-xs font-bold text-[#587166]">Recorded consent statement</summary><p data-user-content="true" className="mt-3 text-xs leading-5 text-[#718077]">{invoice.whatsappMarketingConsentText}</p><p className="mt-2 text-[10px] text-[#849087]">Phone snapshot: <span data-user-content="true">{invoice.whatsappMarketingConsentPhone || 'Not available'}</span>{invoice.whatsappMarketingOptOutAt ? <> · Opt-out source: <span data-user-content="true">{invoice.whatsappMarketingOptOutSource || 'WhatsApp STOP'}</span></> : ''}</p></details>}
          {invoice.sourceText && <details className="mt-6 rounded-xl bg-[#f4f1e8] p-4"><summary className="cursor-pointer text-xs font-bold text-[#587166]">Original note</summary><p className="mt-3 whitespace-pre-wrap text-xs leading-5 text-[#718077]">{invoice.sourceText}</p></details>}
          {(invoice.reminderStatus === 'sent' || invoice.reminderDeliveryMock) && <div className="mt-5 rounded-xl border border-[#dce5da] bg-[#f0f4eb] p-4" data-testid="panel-whatsapp-delivery"><div className="flex flex-wrap items-center justify-between gap-3"><div><p className="text-xs font-bold text-[#426653]">WhatsApp delivery status</p><p className="mt-1 text-[10px] leading-4 text-[#738276]">{invoice.reminderDeliveryMock ? 'Demo status only — no WhatsApp message was sent.' : 'Status updates come from Meta. The recipient controls whether read receipts are available.'}</p></div><button type="button" onClick={() => query.refetch()} disabled={query.isFetching} data-testid="button-refresh-whatsapp-status" className="rounded-lg border border-[#cbd9c8] bg-[#fbfaf5] px-3 py-2 text-[10px] font-bold text-[#4d6e59] disabled:opacity-50">{query.isFetching ? 'Refreshing…' : 'Refresh status'}</button></div><p className="mt-3 text-xs font-semibold text-[#355d49]" data-testid="text-whatsapp-delivery-status">{reminderDeliveryLabel(invoice.reminderDeliveryStatus, invoice.reminderDeliveryMock, invoice.reminderStatus) || 'Waiting for WhatsApp status'}</p></div>}
          {import.meta.env.DEV && invoice.status === 'approved' && invoice.whatsappOptIn && <div className="mt-5 rounded-xl border border-dashed border-[#ddc6a8] bg-[#fcf5e8] p-4" data-testid="panel-whatsapp-status-mock"><p className="text-xs font-bold text-[#80603e]">Development status mock</p><p className="mt-1 text-[10px] leading-4 text-[#8c7357]">Test the grey delivered state and blue read tick without sending a WhatsApp message.</p><div className="mt-3 flex flex-wrap gap-2"><button type="button" onClick={() => simulateStatus.mutate({ invoiceId, data: { status: 'delivered' } }, { onSuccess: () => { invalidate(); setSuccess('Demo delivered status saved. No WhatsApp message was sent.'); }, onError: error => setError(apiErrorMessage(error) || 'Could not save the demo status.') })} disabled={isBusy || (invoice.reminderDeliveryMock && ['delivered','read'].includes(invoice.reminderDeliveryStatus)) || (!invoice.reminderDeliveryMock && invoice.reminderDeliveryStatus !== 'unknown')} data-testid="button-mock-delivered" className="rounded-lg border border-[#d9c6ae] bg-[#fffdf8] px-3 py-2 text-[10px] font-bold text-[#6f624f] disabled:opacity-50">Simulate delivered</button><button type="button" onClick={() => simulateStatus.mutate({ invoiceId, data: { status: 'read' } }, { onSuccess: () => { invalidate(); setSuccess('Demo read receipt saved. No WhatsApp message was sent.'); }, onError: error => setError(apiErrorMessage(error) || 'Could not save the demo status.') })} disabled={isBusy || (invoice.reminderDeliveryMock && invoice.reminderDeliveryStatus === 'read') || (!invoice.reminderDeliveryMock && invoice.reminderDeliveryStatus !== 'unknown')} data-testid="button-mock-read" className="rounded-lg bg-[#286252] px-3 py-2 text-[10px] font-bold text-white disabled:opacity-50">Simulate read · blue ticks</button></div></div>}
          {invoice.paymentReportedAt && <div className="mt-5 rounded-xl border border-[#d9e4d6] bg-[#edf3ea] p-4" data-testid="status-owner-reported-paid"><p className="flex items-center gap-2 text-xs font-bold text-[#4d7658]"><CheckCircle2 size={15} /> Owner reported paid · {dateLabel(invoice.paymentReportedAt)}</p><p className="mt-1 text-[10px] text-[#718575]">This is your report, not a payment verification.</p>{invoice.paymentNote && <p className="mt-2 text-xs text-[#5c7563]">{invoice.paymentNote}</p>}</div>}
        </section>
        {showSchedule && <section className="rounded-2xl border border-[#e3cbb9] bg-[#fbf4ec] p-5"><div className="flex items-start justify-between"><div><h2 className="font-display font-bold">Choose the reminder moment</h2><p className="mt-1 max-w-md text-xs leading-5 text-[#846e5d]">Schedule only for a date and time you choose. If setup is pending, the reminder is saved but sends stay paused.</p></div><button onClick={() => setShowSchedule(false)} data-testid="button-close-schedule" className="rounded-lg p-1 text-[#806b5d]"><X size={17} /></button></div>
          <div className="mt-4 grid gap-3 sm:grid-cols-2"><label className="text-xs font-semibold text-[#586e62]">Date<input type="date" value={scheduleDate} min={todayIso()} onChange={e => setScheduleDate(e.target.value)} data-testid="input-reminder-date" className="mt-2 h-11 w-full rounded-xl border border-[#dfd4c4] bg-[#fffdf8] px-3 text-sm" /></label><label className="text-xs font-semibold text-[#586e62]">Time (IST)<input type="time" value={scheduleTime} onChange={e => setScheduleTime(e.target.value)} data-testid="input-reminder-time" className="mt-2 h-11 w-full rounded-xl border border-[#dfd4c4] bg-[#fffdf8] px-3 text-sm" /></label></div>
          <div className="mt-3 rounded-xl border border-[#eadbca] bg-[#fffaf3] p-3"><p className="text-[10px] font-bold text-[#765c4c]">Approved Meta template required</p><p className="mt-1 text-[10px] leading-4 text-[#8c7666]">Its body variables must appear in this order: customer name, invoice number, total amount, due date. The template controls the message; no custom message is sent.</p></div>
          <div className="mt-4 flex items-center justify-between gap-3"><p className="max-w-sm text-[10px] leading-4 text-[#8c7666]">{!setup?.ready ? 'Setup pending: this reminder will not be sent until server credentials and the approved Meta template are configured.' : 'Only the scheduled template reminder is sent at your selected date and time.'}</p><button onClick={handleSchedule} disabled={schedule.isPending} data-testid="button-confirm-schedule" className="shrink-0 rounded-xl bg-[#286252] px-4 py-2.5 text-xs font-bold text-[#fbf7ec] disabled:opacity-50">Save schedule</button></div>
        </section>}
      </div>
      <aside className="space-y-5">
        <section className="rounded-2xl border border-[#e4dfd3] bg-[#fbfaf5] p-5"><h2 className="font-display text-base font-bold">Next step</h2><p className="mt-1 text-xs leading-5 text-[#849087]">You decide when this invoice is ready for follow-up.</p><div className="mt-4 space-y-2">
          {invoice.status === 'draft' && <button disabled={isBusy} onClick={() => run(({onSuccess,onError}) => approve.mutate({invoiceId},{onSuccess,onError}), 'Invoice approved.')} data-testid="button-approve-invoice" className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#286252] px-4 py-3 text-xs font-bold text-[#fbf7ec] disabled:opacity-50"><Check size={15} />{approve.isPending ? 'Approving…' : 'Approve invoice'}</button>}
          {invoice.status === 'draft' && <p className="text-center text-[10px] leading-4 text-[#89938a]">Review details before approving. Approval does not schedule a reminder.</p>}
          {invoice.status === 'approved' && invoice.reminderStatus !== 'scheduled' && invoice.reminderStatus !== 'awaiting_setup' && <button onClick={() => { setError(''); if (!invoice.whatsappOptIn) setError('Scheduling requires the customer’s explicit WhatsApp opt-in. Update the invoice to record consent first.'); else setShowSchedule(true); }} data-testid="button-open-schedule" className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#286252] px-4 py-3 text-xs font-bold text-[#fbf7ec]"><Bell size={15} />Schedule reminder</button>}
          {invoice.reminderStatus === 'scheduled' || invoice.reminderStatus === 'awaiting_setup' ? <div className="rounded-xl bg-[#f6eee4] p-3"><p className="flex items-center gap-2 text-xs font-bold text-[#9b6246]"><CalendarDays size={14} /> Scheduled · {dateTimeLabel(invoice.reminderScheduledAt)}</p><p className="mt-1 text-[10px] text-[#8b7869]">{invoice.reminderStatus === 'awaiting_setup' || !setup?.ready ? 'Sending paused until WhatsApp setup is ready.' : 'Only sends at the date and time you selected.'}</p><button onClick={() => run(({onSuccess,onError}) => cancelReminder.mutate({invoiceId},{onSuccess,onError}), 'Reminder cancelled.')} disabled={isBusy} data-testid="button-cancel-reminder" className="mt-3 text-[10px] font-bold text-[#a35c44] underline underline-offset-2">Cancel scheduled reminder</button></div> : null}
          {invoice.status === 'approved' && <button onClick={() => setShowPaid(!showPaid)} data-testid="button-open-mark-paid" className="flex w-full items-center justify-center gap-2 rounded-xl border border-[#d9d3c6] px-4 py-2.5 text-xs font-bold text-[#496b5c] hover:bg-[#f5f2e9]"><HandCoins size={15} />Mark owner-reported paid</button>}
          {showPaid && <div className="rounded-xl bg-[#edf2e9] p-3"><p className="text-[10px] leading-4 text-[#627966]">Record what you know. This does not verify a payment.</p><textarea value={paymentNote} onChange={e => setPaymentNote(e.target.value)} maxLength={500} data-testid="input-payment-note" placeholder="Optional note" className="mt-2 min-h-16 w-full rounded-lg border border-[#d8dfd2] bg-[#fffdf8] p-2 text-xs" /><button disabled={paid.isPending} onClick={() => { run(({onSuccess,onError}) => paid.mutate({invoiceId,data:{note:paymentNote || undefined}},{onSuccess,onError}), 'Payment marked as owner-reported.'); setShowPaid(false); }} data-testid="button-confirm-mark-paid" className="mt-2 w-full rounded-lg bg-[#4e765c] px-3 py-2 text-xs font-bold text-white">Confirm report</button></div>}
          {invoice.status === 'draft' && <button onClick={openEdit} data-testid="button-edit-invoice" className="flex w-full items-center justify-center gap-2 rounded-xl border border-[#d9d3c6] px-4 py-2.5 text-xs font-bold text-[#496b5c] hover:bg-[#f5f2e9]"><MoreHorizontal size={15} />Edit invoice details</button>}
          {invoice.status !== 'cancelled' && invoice.status !== 'reported_paid' && <button disabled={isBusy} onClick={() => { if (window.confirm(translateTemplate('Cancel this invoice? This cannot be undone.', {}))) run(({onSuccess,onError}) => cancel.mutate({invoiceId},{onSuccess,onError}), 'Invoice cancelled.'); }} data-testid="button-cancel-invoice" className="mt-1 w-full rounded-xl px-4 py-2.5 text-xs font-semibold text-[#a05d4c] hover:bg-[#f8ebe5]">Cancel invoice</button>}
        </div></section>
        {showEdit && <section className="rounded-2xl border border-[#d9d3c6] bg-[#fbfaf5] p-5"><div className="flex items-center justify-between"><h2 className="font-display font-bold">Edit this draft</h2><button onClick={() => setShowEdit(false)} data-testid="button-close-edit" className="rounded-lg p-1 text-[#806b5d]"><X size={17} /></button></div><div className="mt-4 grid gap-3 sm:grid-cols-2">{([
          ['customerName','Customer name','text'],['customerPhone','Customer phone','tel'],
          ['invoiceNumber','Invoice number','text'],['supplierGstin','Supplier GSTIN','text'],
          ['invoiceDate','Invoice date','date'],['dueDate','Due date','date'],
          ['taxableAmount','Taxable amount (₹)','number'],['gstAmount','GST amount (₹)','number'],['totalAmount','Invoice total (₹)','number'],
        ] as const).map(([key,label,type]) => <label key={key} className="text-[10px] font-semibold text-[#65776c]">{label}<input type={type} value={editFields[key]} onChange={e => setEditFields(old => ({...old,[key]:e.target.value}))} data-testid={`edit-${key}`} className="mt-1.5 h-10 w-full rounded-lg border border-[#e0dbcf] bg-[#fffdf8] px-3 text-xs" /></label>)}</div><label className="mt-4 flex items-start gap-2 rounded-lg bg-[#f4f1e8] p-3 text-[10px] leading-4 text-[#62776b]"><input type="checkbox" checked={editFields.whatsappOptIn} onChange={e => setEditFields(old => ({...old,whatsappOptIn:e.target.checked}))} data-testid="edit-whatsapp-opt-in" className="mt-0.5 accent-[#286252]" /><span>Customer has explicitly opted in to WhatsApp reminders. Keep unchecked unless they have agreed.</span></label><div className="mt-4 flex justify-end gap-2"><button onClick={() => setShowEdit(false)} data-testid="button-discard-edit" className="rounded-lg px-3 py-2 text-xs font-semibold text-[#718077]">Keep original</button><button onClick={saveEdits} disabled={update.isPending} data-testid="button-save-edit" className="rounded-lg bg-[#286252] px-4 py-2 text-xs font-bold text-[#fbf7ec] disabled:opacity-50">{update.isPending ? 'Saving…' : 'Save changes'}</button></div></section>}
        <section className="rounded-2xl border border-[#e4dfd3] bg-[#edf1e8] p-4"><div className="flex gap-3"><ShieldCheck size={17} className="mt-0.5 shrink-0 text-[#5b7e69]" /><p className="text-[10px] leading-5 text-[#6e8172]">WhatsApp sends require explicit customer opt-in, server-side credentials, and an approved Meta template. No credentials are collected here.</p></div></section>
      </aside>
    </div>
  </div></AppShell>;
}

function SettingsPage() {
  useLocale();
  const [pairingCode, setPairingCode] = useState<WhatsAppPairingCode | null>(null);
  const query = useGetInvoiceFollowupWhatsAppStatus({ query: { queryKey: getGetInvoiceFollowupWhatsAppStatusQueryKey() } });
  const intake = useGetInvoiceFollowupWhatsAppIntake({
    query: {
      queryKey: getGetInvoiceFollowupWhatsAppIntakeQueryKey(),
      refetchInterval: pairingCode ? 3000 : false,
    },
  });
  const queryClient = useQueryClient();
  const createPairing = useCreateInvoiceFollowupWhatsAppPairingCode({
    mutation: { onSuccess: code => setPairingCode(code) },
  });
  const disconnect = useDisconnectInvoiceFollowupWhatsAppIntake({
    mutation: {
      onSuccess: () => {
        setPairingCode(null);
        void queryClient.invalidateQueries({ queryKey: getGetInvoiceFollowupWhatsAppIntakeQueryKey() });
      },
    },
  });
  useEffect(() => {
    if (intake.data?.connected) setPairingCode(null);
  }, [intake.data?.connected]);
  const { user } = useUser();
  const safeSignOut = useSafeSignOut();
  return <AppShell active="/settings"><div className="page-enter mx-auto max-w-4xl">
    <PageHeading eyebrow="Your workspace, your rules" title="Settings" />
    {query.isLoading ? <LoadingState /> : query.isError ? <QueryError retry={() => query.refetch()} /> : <div className="space-y-5">
       <section className="overflow-hidden rounded-2xl border border-[#e4dfd3] bg-[#fbfaf5]"><div className="border-b border-[#ece8de] px-5 py-5"><div className="flex items-center gap-3"><div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#f4e4d9] text-[#a95f45]"><MessageCircle size={18} /></div><div><h2 className="font-display font-bold">WhatsApp readiness</h2><p className="mt-1 text-xs text-[#839087]">Reminders send automatically at the date and time you schedule, once setup is complete.</p></div></div></div>
        <div className="p-5"><div className={`rounded-xl border p-4 ${query.data?.ready ? 'border-[#cddfce] bg-[#edf4eb]' : 'border-[#e6d3bd] bg-[#faf1e5]'}`}><div className="flex items-center gap-2">{query.data?.ready ? <CheckCircle2 size={17} className="text-[#4f7b5a]" /> : <Clock3 size={17} className="text-[#aa7145]" />}<p className={`text-sm font-bold ${query.data?.ready ? 'text-[#4f7255]' : 'text-[#966442]'}`} data-testid="status-whatsapp-readiness">{query.data?.ready ? 'Ready for scheduled reminders' : 'Setup pending — sends are paused'}</p></div><p className="mt-2 text-xs leading-5 text-[#7c8072]" data-testid="text-whatsapp-status-message">{query.data?.message}</p></div>
          <div className="mt-5 grid gap-3 sm:grid-cols-2">{[['Server-side WhatsApp credentials', (query.data?.missing || []).includes('credentials')],['Approved Meta message template',(query.data?.missing || []).includes('approved_template')]].map(([label,missing])=><div key={String(label)} className="flex items-center gap-3 rounded-xl bg-[#f5f2e9] p-3"><span className={`flex h-8 w-8 items-center justify-center rounded-lg ${missing ? 'bg-[#f2e1d2] text-[#a76547]' : 'bg-[#e4efe4] text-[#4d795c]'}`}>{missing ? <Clock3 size={15} /> : <Check size={15} />}</span><div><p className="text-xs font-semibold text-[#4b6358]">{label}</p><p className="mt-1 text-[10px] text-[#899188]">{missing ? 'Not configured yet' : 'Configured'}</p></div></div>)}</div>
          <div className="mt-3 rounded-xl border border-[#e6dfd2] bg-[#f7f4ec] p-4" data-testid="text-meta-template-variables"><p className="text-xs font-bold text-[#53695e]">Approved template body variables</p><ol className="mt-2 grid gap-2 text-[10px] leading-4 text-[#77847a] sm:grid-cols-2"><li><span className="font-mono-ui text-[#c36f53]">01</span> Customer name</li><li><span className="font-mono-ui text-[#c36f53]">02</span> Invoice number</li><li><span className="font-mono-ui text-[#c36f53]">03</span> Total amount</li><li><span className="font-mono-ui text-[#c36f53]">04</span> Due date</li></ol></div>
          <p className="mt-4 text-[11px] leading-5 text-[#858b80]">You can still schedule while setup is pending. A scheduled reminder will not be sent until both requirements are configured. Never share API credentials in this browser.</p>
        </div></section>
      <section className="rounded-2xl border border-[#e4dfd3] bg-[#fbfaf5] p-5" data-testid="section-whatsapp-status-webhook"><div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="font-display font-bold">Delivery and read receipts</h2><p className="mt-1 text-xs leading-5 text-[#839087]">Meta sends status updates for sent, delivered, and read messages.</p></div><Pill tone={query.data?.webhookReady ? 'green' : 'orange'} testId="status-whatsapp-webhook">{query.data?.webhookReady ? 'Live status enabled' : 'Mock only · setup pending'}</Pill></div><div className="mt-4 rounded-xl bg-[#f5f2e9] p-4"><p className="text-xs font-semibold text-[#4b6358]">Meta callback path</p><code className="mt-1 block text-[11px] text-[#426d5d]" data-testid="text-whatsapp-webhook-path">{query.data?.webhookPath}</code>{!query.data?.webhookReady && <><p className="mt-3 text-[10px] leading-4 text-[#826e5b]">To enable real receipts, add these values under Replit Secrets and subscribe the Meta app to the messages webhook:</p><div className="mt-2 flex flex-wrap gap-2">{(query.data?.webhookMissing || []).map(key => <span key={key} className="rounded-full bg-[#f1e2d5] px-2.5 py-1 font-mono-ui text-[9px] text-[#946646]" data-testid={`missing-whatsapp-webhook-${key}`}>{key}</span>)}</div></>}<p className="mt-3 text-[10px] leading-4 text-[#849087]">Development mock buttons on an invoice let you test delivery and blue-read status without sending a message.</p></div></section>
      <section className="overflow-hidden rounded-2xl border border-[#e4dfd3] bg-[#fbfaf5]">
        <div className="border-b border-[#ece8de] px-5 py-5">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#e8eee5] text-[#527667]"><MessageCircle size={18} /></div>
            <div><h2 className="font-display font-bold">Bring invoices in from WhatsApp</h2><p className="mt-1 text-xs text-[#839087]">Pair your own number, then send invoice notes or photos to your connected business WhatsApp number.</p></div>
          </div>
        </div>
        <div className="space-y-4 p-5">
          {intake.isLoading ? <p className="text-xs text-[#7c887f]">Checking your connection…</p> : intake.isError ? <QueryError retry={() => intake.refetch()} /> : <>
            <div className={`rounded-xl border p-4 ${intake.data?.connected ? 'border-[#cddfce] bg-[#edf4eb]' : 'border-[#e6d3bd] bg-[#faf1e5]'}`}>
              <p className={`text-sm font-bold ${intake.data?.connected ? 'text-[#4f7255]' : 'text-[#966442]'}`} data-testid="status-whatsapp-intake">{intake.data?.connected ? `Connected: ${intake.data.phoneNumber}` : 'Not connected'}</p>
              <p className="mt-1 text-xs leading-5 text-[#7c8072]">{intake.data?.message}</p>
            </div>
            {!intake.data?.connected && <div className="rounded-xl border border-[#e6dfd2] bg-[#f7f4ec] p-4">
              <p className="text-xs leading-5 text-[#68786f]">Generate a one-time code, then send that exact code from your WhatsApp number to the business number shown below. The code expires after 10 minutes. Only messages from the paired number are used to create drafts.</p>
              {pairingCode && <div className="mt-3 rounded-lg border border-[#ded8cc] bg-[#fffdf8] p-3">
                <p className="text-[10px] font-bold uppercase tracking-wide text-[#75837b]">Send this code in WhatsApp</p>
                <p className="mt-1 font-mono-ui text-lg font-bold tracking-widest text-[#286252]" data-testid="text-whatsapp-pairing-code">{pairingCode.code}</p>
                <p className="mt-1 text-[10px] text-[#849087]">To: {pairingCode.businessNumber || 'your configured business WhatsApp number'} · Expires {dateTimeLabel(pairingCode.expiresAt)}</p>
              </div>}
              {createPairing.isError && <p className="mt-3 text-xs text-[#a04c3b]" role="alert">{apiErrorMessage(createPairing.error) || 'Could not create a pairing code. Try again.'}</p>}
              <button onClick={() => createPairing.mutate(undefined, { onSuccess: () => void queryClient.invalidateQueries({ queryKey: getGetInvoiceFollowupWhatsAppIntakeQueryKey() }) })} disabled={!intake.data?.webhookReady || createPairing.isPending} data-testid="button-create-whatsapp-pairing" className="mt-3 rounded-xl bg-[#286252] px-4 py-2.5 text-xs font-bold text-[#fbf7ec] disabled:opacity-50">
                {createPairing.isPending ? 'Preparing code…' : pairingCode ? 'Create a new code' : 'Connect my WhatsApp'}
              </button>
              {!intake.data?.webhookReady && <p className="mt-2 text-[10px] leading-4 text-[#9b6847]">The server-side Meta webhook settings are not complete yet.</p>}
            </div>}
            {intake.data?.connected && <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs leading-5 text-[#7c887f]">Invoice notes and supported files become editable drafts. WhatsApp reminder consent stays off until you record it yourself.</p>
              <button onClick={() => disconnect.mutate()} disabled={disconnect.isPending} data-testid="button-disconnect-whatsapp-intake" className="rounded-xl border border-[#ded8cc] px-4 py-2 text-xs font-bold text-[#597064] disabled:opacity-50">{disconnect.isPending ? 'Disconnecting…' : 'Disconnect number'}</button>
            </div>}
          </>}
        </div>
      </section>
      <section className="rounded-2xl border border-[#e4dfd3] bg-[#fbfaf5] p-5"><h2 className="font-display font-bold">Account</h2><div className="mt-4 flex flex-col justify-between gap-4 sm:flex-row sm:items-center"><div className="flex items-center gap-3"><div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#e9eee5] font-display font-bold text-[#547464]">{user?.firstName?.slice(0,1) || 'O'}</div><div><p className="text-sm font-semibold">{user?.fullName || 'Workspace owner'}</p><p className="mt-1 text-xs text-[#849087]">{user?.primaryEmailAddress?.emailAddress || 'Signed-in account'}</p></div></div><button onClick={() => void safeSignOut.run()} disabled={safeSignOut.pending} data-testid="button-sign-out-settings" className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-[#ded8cc] px-4 py-2.5 text-xs font-bold text-[#597064] hover:bg-[#f3f0e7] disabled:opacity-50"><LogOut size={14} />{safeSignOut.pending ? 'Turning AI off…' : 'Turn off AI and sign out'}</button></div>{safeSignOut.error && <p role="alert" data-testid="status-sign-out-error-settings" className="mt-3 text-xs leading-5 text-[#a04c3b]">{safeSignOut.error}</p>}</section>
      <section className="rounded-2xl border border-[#e4dfd3] bg-[#f0eee5] p-5"><h2 className="font-display text-sm font-bold">Keep your existing books</h2><p className="mt-2 max-w-2xl text-xs leading-5 text-[#748078]">Export invoice records as CSV and bring them into your current GST or accounting software. This workspace does not file GST, verify payments, detect payment fraud, or place phone calls.</p><Link href="/invoices" data-testid="link-settings-export" className="mt-3 inline-flex items-center gap-1 text-xs font-bold text-[#397061]">Go to invoices <ArrowRight size={13} /></Link></section>
    </div>}
  </div></AppShell>;
}

const socialCaptureSchema = z.object({
  channel: z.enum(['whatsapp', 'instagram', 'telegram', 'youtube']),
  senderLabel: z.string().max(200).optional(),
  sourceUrl: z.string().max(2048).optional(),
  externalEventId: z.string().max(200).optional(),
  messageText: z.string().min(1, 'Add the message before saving.').max(12000),
});
type SocialCaptureValues = z.infer<typeof socialCaptureSchema>;

const telegramConnectSchema = z.object({
  botToken: z.string().min(20, 'Enter the Telegram bot token.').max(512),
  confirmWebhookReplacement: z.boolean().refine(
    value => value,
    'Confirm the bot will switch to this app’s webhook.',
  ),
});
type TelegramConnectValues = z.infer<typeof telegramConnectSchema>;
const telegramDisconnectSchema = z.object({
  botToken: z.string().max(512).optional(),
});
type TelegramDisconnectValues = z.infer<typeof telegramDisconnectSchema>;

const socialChannelLabel: Record<SocialInquiryChannel, string> = {
  whatsapp: 'WhatsApp', instagram: 'Instagram', telegram: 'Telegram', youtube: 'YouTube',
};
const socialIntentLabel: Record<string, string> = {
  invoice_or_payment: 'Invoice or payment', product_or_quote: 'Product or quote',
  support: 'Support', other: 'Other',
};
const socialStatusLabel: Record<string, string> = {
  awaiting_review: 'Awaiting review', reviewed: 'Reviewed', dismissed: 'Dismissed',
};
const channelIcon: Record<SocialInquiryChannel, ElementType> = {
  whatsapp: MessageCircle, instagram: Instagram, telegram: Send, youtube: Youtube,
};

function SocialInquiriesPage() {
  useLocale();
  const queryClient = useQueryClient();
  const { user } = useUser();
  const aiSettingKey = [...getGetInvoiceFollowupSIESettingQueryKey(), user?.id ?? 'signed-out'];
  const aiSettingQuery = useGetInvoiceFollowupSIESetting({ query: { queryKey: aiSettingKey } });
  const aiEnabled = aiSettingQuery.data?.enabled ?? false;
  const listQuery = useListSocialInquiries({ query: { queryKey: getListSocialInquiriesQueryKey(), refetchInterval: 15000 } });
  const createInquiry = useCreateSocialInquiry();
  const analyzeInquiry = useAnalyzeSocialInquiry();
  const reviewInquiry = useReviewSocialInquiry();
  const telegramStatusQuery = useGetTelegramConnectionStatus({
    query: { queryKey: getGetTelegramConnectionStatusQueryKey() },
  });
  const metaStatusQuery = useGetMetaSocialConnectionStatus({
    query: { queryKey: getGetMetaSocialConnectionStatusQueryKey() },
  });
  const connectTelegram = useConnectTelegramBot();
  const disconnectTelegram = useDisconnectTelegramBot();
  const startMetaAuthorization = useStartMetaSocialAuthorization();
  const disconnectMetaAccounts = useDisconnectMetaSocialAccounts();
  const youtubeStatusQuery = useGetYouTubeConnectionStatus({
    query: { queryKey: getGetYouTubeConnectionStatusQueryKey() },
  });
  const youtubeChannelsQuery = useListYouTubeChannels({
    query: {
      queryKey: getListYouTubeChannelsQueryKey(),
      enabled: youtubeStatusQuery.data?.authorized ?? false,
    },
  });
  const startYouTubeAuthorization = useStartYouTubeAuthorization();
  const selectYouTubeChannel = useSelectYouTubeChannel();
  const importYouTubeComments = useImportYouTubeComments();
  const disconnectYouTube = useDisconnectYouTube();
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [captureOpen, setCaptureOpen] = useState(false);
  const [captureMode, setCaptureMode] = useState<'manual' | 'demo'>('manual');
  const [filter, setFilter] = useState<'all' | 'awaiting_review' | 'reviewed' | 'dismissed'>('all');
  const [consent, setConsent] = useState(false);
  const [consentEvidence, setConsentEvidence] = useState('');
  const [actionError, setActionError] = useState('');
  const [telegramError, setTelegramError] = useState('');
  const [metaError, setMetaError] = useState('');
  const [metaNotice, setMetaNotice] = useState('');
  const [youtubeChannelId, setYoutubeChannelId] = useState('');
  const [youtubeError, setYoutubeError] = useState('');
  const [youtubeNotice, setYoutubeNotice] = useState('');
  const telegramForm = useForm<TelegramConnectValues>({
    resolver: zodResolver(telegramConnectSchema),
    defaultValues: { botToken: '', confirmWebhookReplacement: false },
  });
  const telegramDisconnectForm = useForm<TelegramDisconnectValues>({
    resolver: zodResolver(telegramDisconnectSchema),
    defaultValues: { botToken: '' },
  });
  const telegramStatus = telegramStatusQuery.data;
  const metaStatus = metaStatusQuery.data;
  const youtubeStatus = youtubeStatusQuery.data;
  const form = useForm<SocialCaptureValues>({
    resolver: zodResolver(socialCaptureSchema),
    defaultValues: { channel: 'whatsapp', senderLabel: '', sourceUrl: '', externalEventId: '', messageText: '' },
  });
  const items = listQuery.data?.items ?? [];
  const visibleItems = filter === 'all' ? items : items.filter(item => item.reviewStatus === filter);
  const selected = items.find(item => item.id === selectedId) ?? visibleItems[0] ?? null;
  const awaitingCount = items.filter(item => item.reviewStatus === 'awaiting_review').length;
  const refresh = () => queryClient.invalidateQueries({ queryKey: getListSocialInquiriesQueryKey() });
  const refreshTelegramStatus = (status?: TelegramConnectionStatus) => {
    if (status) {
      queryClient.setQueryData(getGetTelegramConnectionStatusQueryKey(), status);
    }
    queryClient.invalidateQueries({ queryKey: getGetTelegramConnectionStatusQueryKey() });
  };
  const refreshMetaStatus = (status?: MetaSocialConnectionStatus) => {
    if (status) {
      queryClient.setQueryData(getGetMetaSocialConnectionStatusQueryKey(), status);
    }
    queryClient.invalidateQueries({ queryKey: getGetMetaSocialConnectionStatusQueryKey() });
  };
  const refreshYouTubeStatus = (status?: YouTubeConnectionStatus) => {
    if (status) {
      queryClient.setQueryData(getGetYouTubeConnectionStatusQueryKey(), status);
    }
    queryClient.invalidateQueries({ queryKey: getGetYouTubeConnectionStatusQueryKey() });
    queryClient.invalidateQueries({ queryKey: getListYouTubeChannelsQueryKey() });
  };
  const connectYouTube = () => {
    setYoutubeError('');
    startYouTubeAuthorization.mutate(undefined, {
      onSuccess: result => window.location.assign(result.authorizationUrl),
      onError: () => setYoutubeError('YouTube could not start authorization. Check the app setup and try again.'),
    });
  };
  const selectYouTube = () => {
    setYoutubeError('');
    selectYouTubeChannel.mutate({ data: { channelId: youtubeChannelId } }, {
      onSuccess: result => {
        queryClient.setQueryData(getGetYouTubeConnectionStatusQueryKey(), (current: YouTubeConnectionStatus | undefined) => current ? {
          ...current,
          selectedChannel: result.selectedChannel,
        } : current);
        setYoutubeNotice(`Selected ${result.selectedChannel.channelTitle}.`);
      },
      onError: () => setYoutubeError('That channel could not be selected. Refresh the channel list and try again.'),
    });
  };
  const importYouTube = () => {
    setYoutubeError('');
    setYoutubeNotice('');
    importYouTubeComments.mutate(undefined, {
      onSuccess: result => {
        refresh();
        setYoutubeNotice(
          result.imported
            ? `Imported ${result.imported} comment${result.imported === 1 ? '' : 's'}; ${result.alreadyImported} were already in the queue.`
            : `No new comments to add. ${result.alreadyImported} were already in the queue.`,
        );
      },
      onError: () => setYoutubeError('YouTube comments could not be imported. Check the connection and try again.'),
    });
  };
  const disconnectYouTubeAccount = () => {
    if (!window.confirm(translateTemplate('Disconnect YouTube and remove the saved authorization?', {}))) return;
    setYoutubeError('');
    disconnectYouTube.mutate(undefined, {
      onSuccess: () => {
        setYoutubeChannelId('');
        setYoutubeNotice('YouTube was disconnected. Existing review items were kept.');
        refreshYouTubeStatus({
          configured: youtubeStatus?.configured ?? false,
          authorized: false,
          selectedChannel: null,
        });
      },
      onError: () => setYoutubeError('YouTube could not be disconnected. Try again.'),
    });
  };
  const connectMetaAccounts = () => {
    setMetaError('');
    startMetaAuthorization.mutate(undefined, {
      onSuccess: result => window.location.assign(result.authorizationUrl),
      onError: () => setMetaError('Meta could not start account linking. Check the app setup and try again.'),
    });
  };
  const disconnectMeta = () => {
    if (!window.confirm(translateTemplate('Stop capturing messages from all connected Instagram and WhatsApp business accounts?', {}))) return;
    setMetaError('');
    disconnectMetaAccounts.mutate(undefined, {
      onSuccess: status => refreshMetaStatus(status),
      onError: () => setMetaError('Meta accounts could not be disconnected. Try again.'),
    });
  };
  useEffect(() => {
    const result = new URLSearchParams(window.location.search).get('meta');
    if (result === 'connected') setMetaNotice('Meta business accounts are connected. New messages will appear here for your review.');
    if (result === 'no-assets') setMetaNotice('No eligible Instagram professional accounts or WhatsApp business numbers were found.');
    if (result === 'failed') setMetaNotice('Meta account linking did not finish. Check the setup and try again.');
    if (result) {
      const url = new URL(window.location.href);
      url.searchParams.delete('meta');
      window.history.replaceState({}, '', url);
    }
  }, []);
  useEffect(() => {
    const result = new URLSearchParams(window.location.search).get('youtube');
    if (result === 'authorized') {
      setYoutubeNotice('YouTube is connected. Choose the channel you want to import.');
      refreshYouTubeStatus();
    }
    if (result === 'failed') setYoutubeError('YouTube authorization did not finish. Check the setup and try again.');
    if (result) {
      const url = new URL(window.location.href);
      url.searchParams.delete('youtube');
      window.history.replaceState({}, '', url);
    }
  }, []);
  useEffect(() => {
    if (youtubeStatus?.selectedChannel && !youtubeChannelId) {
      setYoutubeChannelId(youtubeStatus.selectedChannel.channelId);
    }
  }, [youtubeStatus?.selectedChannel?.channelId]);
  const submitTelegramConnection = (values: TelegramConnectValues) => {
    setTelegramError('');
    connectTelegram.mutate({
      data: {
        botToken: values.botToken.trim(),
        confirmWebhookReplacement: values.confirmWebhookReplacement,
      },
    }, {
      onSuccess: status => {
        refreshTelegramStatus(status);
        telegramForm.reset({ botToken: '', confirmWebhookReplacement: false });
      },
      onError: () => setTelegramError('Telegram could not connect. Check the token and server setup, then try again.'),
      onSettled: () => telegramForm.setValue('botToken', ''),
    });
  };
  const disconnectTelegramBot = (botToken?: string) => {
    setTelegramError('');
    disconnectTelegram.mutate({ data: botToken?.trim() ? { botToken: botToken.trim() } : {} }, {
      onSuccess: status => {
        refreshTelegramStatus(status);
        telegramDisconnectForm.reset({ botToken: '' });
      },
      onError: () => {
        telegramStatusQuery.refetch().then(result => {
          setTelegramError(result.data?.cleanupPending
            ? 'Intake is stopped here, but Telegram could not confirm webhook removal. Retry disconnect.'
            : 'The bot remains connected. Check the token and try disconnecting again.');
        });
      },
      onSettled: () => {
        telegramDisconnectForm.setValue('botToken', '');
        telegramForm.setValue('botToken', '');
      },
    });
  };
  const submitCapture = (values: SocialCaptureValues) => {
    setActionError('');
    const payload: SocialInquiryInput = {
      channel: values.channel,
      sourceMode: captureMode,
      ...(values.senderLabel?.trim() ? { senderLabel: values.senderLabel.trim() } : {}),
      ...(values.sourceUrl?.trim() ? { sourceUrl: values.sourceUrl.trim() } : {}),
      ...(values.externalEventId?.trim() ? { externalEventId: values.externalEventId.trim() } : {}),
      messageText: values.messageText.trim(),
    };
    createInquiry.mutate({ data: payload }, {
      onSuccess: inquiry => {
        refresh();
        setSelectedId(inquiry.id);
        setCaptureOpen(false);
        setCaptureMode('manual');
        form.reset({ channel: 'whatsapp', senderLabel: '', sourceUrl: '', externalEventId: '', messageText: '' });
      },
      onError: () => setActionError('This message could not be saved. Please try again.'),
    });
  };
  const analyze = (inquiry: SocialInquiry) => {
    setActionError('');
    analyzeInquiry.mutate({ inquiryId: inquiry.id }, {
      onSuccess: () => refresh(),
      onError: () => setActionError('The suggestion could not be prepared. Try again.'),
    });
  };
  const review = (inquiry: SocialInquiry, status: 'reviewed' | 'dismissed') => {
    if (status === 'reviewed' && consent && !consentEvidence.trim()) {
      setActionError('Add consent evidence before recording WhatsApp opt-in.');
      return;
    }
    setActionError('');
    const data: SocialInquiryReviewInput = {
      reviewStatus: status,
      ...(status === 'reviewed' ? {
        whatsappOptIn: consent,
        ...(consent ? { consentEvidence: consentEvidence.trim() } : {}),
      } : {}),
    };
    reviewInquiry.mutate({ inquiryId: inquiry.id, data }, {
      onSuccess: () => { refresh(); setConsent(false); setConsentEvidence(''); },
      onError: () => setActionError('Your review could not be saved. Please try again.'),
    });
  };
  const loadDemo = () => {
    setCaptureMode('demo');
    setCaptureOpen(true);
    form.reset({
      channel: 'instagram',
      senderLabel: 'Aarav Mehta · demo',
      sourceUrl: '',
      externalEventId: 'DEV-IG-042',
      messageText: 'Hi, can you share the price for 25 custom gift boxes? Also, do you send an invoice?',
    });
  };

  return <AppShell active="/social-inquiries">
    <div className="page-enter">
      <PageHeading eyebrow="Marketing · customer message review" title="Social inquiries">
        <div className="flex flex-wrap gap-2">
          <Link href="/welcome-messages" data-testid="link-marketing-welcome-messages" className="inline-flex items-center justify-center gap-2 rounded-xl border border-[#d8d2c4] bg-[#fbfaf5] px-4 py-2.5 text-xs font-bold text-[#42675c]">
            Welcome messages <ArrowRight size={14} />
          </Link>
          <button onClick={() => { setCaptureMode('manual'); setCaptureOpen(value => !value); }} data-testid="button-capture-inquiry" className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#286252] px-4 py-2.5 text-sm font-bold text-[#fbf7ec] hover:bg-[#1e5144]">
            <Plus size={16} /> Capture a message
          </button>
        </div>
      </PageHeading>
      {!aiSettingQuery.isLoading && aiSettingQuery.data?.enabled === false && <div role="status" className="mb-5 rounded-xl border border-[#ead9c6] bg-[#fbf3e8] px-4 py-3 text-xs leading-5 text-[#806d5d]">Business AI is off. Message capture and owner review still work; SIE suggestions are paused. Turn AI on from the Owner dashboard.</div>}
      <div className="mb-6 grid gap-3 md:grid-cols-[1.3fr_.7fr]">
        <section className="flex items-start gap-3 rounded-2xl border border-[#d9e0d5] bg-[#edf2e9] p-4" data-testid="notice-social-connection-status">
          <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#dce8dc] text-[#477260]"><ShieldCheck size={17} /></span>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-bold text-[#31594c]">Telegram bot intake</p>
            <p className="mt-1 text-xs leading-5 text-[#66796d]" data-testid="status-telegram-connection">
              {telegramStatusQuery.isLoading ? 'Checking Telegram setup…' :
                telegramStatusQuery.isError ? 'Telegram setup status could not be loaded.' :
                  telegramStatus?.connected ? `Connected to @${telegramStatus.botUsername}. New private messages enter this owner’s review queue.` :
                    telegramStatus?.cleanupPending ? 'Telegram intake is stopped here; provider webhook removal still needs retry.' :
                      telegramStatus?.setupPending ? 'Telegram setup is pending. Retry with the same bot token or disconnect.' :
                        'No Telegram bot is connected. Connect a bot you own to capture incoming messages.'}
            </p>
          </div>
          {telegramStatus?.connected && telegramStatus.botUrl && <a href={telegramStatus.botUrl} target="_blank" rel="noreferrer" data-testid="link-telegram-bot" className="shrink-0 self-center rounded-lg border border-[#cfdbce] bg-[#f8faf5] px-3 py-2 text-xs font-bold text-[#3c6958]">Open bot</a>}
          {telegramStatusQuery.isError && <button onClick={() => telegramStatusQuery.refetch()} data-testid="button-retry-telegram-status" className="shrink-0 self-center rounded-lg border border-[#cfdbce] px-3 py-2 text-xs font-bold text-[#3c6958]">Retry</button>}
        </section>
        <section className="flex items-center justify-between rounded-2xl border border-[#e4dfd3] bg-[#fbfaf5] px-5 py-4" data-testid="metric-social-awaiting">
          <div><p className="text-xs font-semibold text-[#7b887e]">Waiting for your review</p><p className="font-display mt-1 text-2xl font-extrabold text-[#284c40]">{awaitingCount}</p></div>
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#f6e8dd] text-[#a86146]"><ClipboardCheck size={19} /></span>
        </section>
      </div>

      <section className="mb-6 rounded-2xl border border-[#e4dfd3] bg-[#fbfaf5] p-5" data-testid="panel-youtube-connection">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-[240px] flex-1">
            <p className="font-mono-ui text-[9px] uppercase tracking-[.18em] text-[#d07156]">YouTube · read only</p>
            <h2 className="font-display mt-1 text-lg font-bold">Import comments for owner review</h2>
            <p className="mt-1 max-w-3xl text-xs leading-5 text-[#7b887e]" data-testid="status-youtube-connection">
              {youtubeStatusQuery.isLoading ? 'Checking YouTube setup…' :
                youtubeStatusQuery.isError ? 'YouTube setup status could not be loaded.' :
                  !youtubeStatus?.configured ? 'YouTube authorization is not configured on the server yet.' :
                    youtubeStatus.authorized ? youtubeStatus.selectedChannel
                      ? `Connected to ${youtubeStatus.selectedChannel.channelTitle}. Imports appear in the owner review queue.`
                      : 'YouTube is authorized. Select one of your channels before importing.' :
                      'Authorize read-only access to choose a channel you manage. Only public comments are imported; no replies are sent.'}
            </p>
            {!youtubeStatusQuery.isLoading && !youtubeStatusQuery.isError && !youtubeStatus?.configured &&
              <p className="mt-3 text-[10px] leading-4 text-[#8c7666]">Required server settings: YOUTUBE_CLIENT_ID, YOUTUBE_CLIENT_SECRET, and YOUTUBE_OAUTH_REDIRECT_URI ending in /api/integrations/youtube/callback.</p>}
            {youtubeStatus?.authorized && youtubeChannelsQuery.data?.items && <>
              <label htmlFor="youtube-channel-select" className="mt-4 block text-xs font-semibold text-[#607268]">Channel to import</label>
              <div className="mt-2 flex flex-wrap gap-2">
                <select id="youtube-channel-select" value={youtubeChannelId} onChange={event => setYoutubeChannelId(event.target.value)} data-testid="select-youtube-channel" className="h-10 min-w-[220px] flex-1 rounded-xl border border-[#ded8cc] bg-[#fffdf7] px-3 text-sm text-[#294a40] focus:outline-none focus:ring-2 focus:ring-[#6c9c88]">
                  <option value="">Choose a channel</option>
                  {youtubeChannelsQuery.data.items.map(channel => <option key={channel.id} value={channel.id}>{channel.title}</option>)}
                </select>
                <button onClick={selectYouTube} disabled={!youtubeChannelId || selectYouTubeChannel.isPending || youtubeChannelsQuery.isFetching} data-testid="button-select-youtube-channel" className="rounded-xl border border-[#ded8cc] px-4 py-2.5 text-xs font-bold text-[#597064] disabled:opacity-50">{selectYouTubeChannel.isPending ? 'Saving…' : 'Select channel'}</button>
              </div>
            </>}
            {youtubeStatus?.authorized && youtubeChannelsQuery.isError && <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-[#a04c3b]"><span>Channel list could not be loaded.</span><button onClick={() => youtubeChannelsQuery.refetch()} data-testid="button-retry-youtube-channels" className="rounded-lg border border-[#ded8cc] px-3 py-1.5 font-bold text-[#597064]">Retry</button></div>}
            {youtubeStatus?.authorized && !youtubeChannelsQuery.isLoading && !youtubeChannelsQuery.isError && youtubeChannelsQuery.data?.items.length === 0 && <p className="mt-3 text-xs text-[#8c7666]">No channels are available in this Google account.</p>}
            {youtubeNotice && <p className="mt-3 text-xs text-[#53745f]" role="status" data-testid="status-youtube-notice">{youtubeNotice}</p>}
            {youtubeError && <p className="mt-3 text-xs text-[#a04c3b]" role="alert" data-testid="status-youtube-error">{youtubeError}</p>}
          </div>
          <div className="flex shrink-0 gap-2">
            {youtubeStatusQuery.isError && <button onClick={() => youtubeStatusQuery.refetch()} data-testid="button-retry-youtube-status" className="rounded-xl border border-[#ded8cc] px-4 py-2.5 text-xs font-bold text-[#597064]">Retry</button>}
            {youtubeStatus?.configured && <button onClick={connectYouTube} disabled={startYouTubeAuthorization.isPending} data-testid="button-connect-youtube" className="rounded-xl bg-[#286252] px-4 py-2.5 text-xs font-bold text-[#fbf7ec] disabled:opacity-50">{startYouTubeAuthorization.isPending ? 'Opening Google…' : youtubeStatus.authorized ? 'Reconnect Google' : 'Connect YouTube'}</button>}
            {youtubeStatus?.authorized && youtubeStatus.selectedChannel && <button onClick={importYouTube} disabled={importYouTubeComments.isPending} data-testid="button-import-youtube-comments" className="rounded-xl bg-[#286252] px-4 py-2.5 text-xs font-bold text-[#fbf7ec] disabled:opacity-50">{importYouTubeComments.isPending ? 'Importing…' : 'Import comments'}</button>}
            {youtubeStatus?.authorized && <button onClick={disconnectYouTubeAccount} disabled={disconnectYouTube.isPending} data-testid="button-disconnect-youtube" className="rounded-xl border border-[#ded8cc] px-4 py-2.5 text-xs font-bold text-[#597064] disabled:opacity-50">{disconnectYouTube.isPending ? 'Disconnecting…' : 'Disconnect'}</button>}
          </div>
        </div>
        <p className="mt-4 border-t border-[#ece8de] pt-3 text-[10px] leading-4 text-[#89938a]">Only public top-level comments are imported. YouTube comments are not WhatsApp consent. Imported comments remain unreviewed with follow-up turned off; this app does not reply to comments or send messages automatically.</p>
      </section>

      <section className="mb-6 rounded-2xl border border-[#e4dfd3] bg-[#fbfaf5] p-5" data-testid="panel-meta-social-connection">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-[240px] flex-1">
            <p className="font-mono-ui text-[9px] uppercase tracking-[.18em] text-[#d07156]">Instagram and WhatsApp</p>
            <h2 className="font-display mt-1 text-lg font-bold">Connect business accounts for message review</h2>
            <p className="mt-1 max-w-3xl text-xs leading-5 text-[#7b887e]" data-testid="status-meta-social-connection">
              {metaStatusQuery.isLoading ? 'Checking Meta setup…' :
                metaStatusQuery.isError ? 'Meta connection status could not be loaded.' :
                  !metaStatus?.configured ? 'Meta app details and the signed webhook settings are not configured on the server yet.' :
                    metaStatus.connected ? `Connected business accounts: ${metaStatus.accounts.length}. New messages enter this review queue.` :
                      'Connect Instagram professional accounts linked to your Facebook Pages and WhatsApp business numbers that you manage. Only signed Meta events are accepted.'}
            </p>
            {!metaStatusQuery.isLoading && !metaStatusQuery.isError && metaStatus?.configured && metaStatus.connected &&
              <ul className="mt-3 flex flex-wrap gap-2" data-testid="list-meta-social-accounts">
                {metaStatus.accounts.map(account => <li key={`${account.channel}:${account.providerAccountId}`} className="rounded-full bg-[#edf2e9] px-3 py-1 text-[10px] font-semibold text-[#47695a]">
                  {account.channel === 'instagram' ? 'Instagram' : 'WhatsApp'} · <span data-user-content="true">{account.displayName}</span>
                </li>)}
              </ul>}
            {metaNotice && <p className="mt-3 text-xs text-[#53745f]" role="status" data-testid="status-meta-social-notice">{metaNotice}</p>}
            {metaError && <p className="mt-3 text-xs text-[#a04c3b]" role="alert" data-testid="status-meta-social-error">{metaError}</p>}
            {!metaStatusQuery.isLoading && !metaStatusQuery.isError && !metaStatus?.configured &&
              <p className="mt-3 text-[10px] leading-4 text-[#8c7666]">Required server settings: META_APP_ID, META_APP_SECRET, META_WEBHOOK_VERIFY_TOKEN (or WHATSAPP_WEBHOOK_VERIFY_TOKEN), and META_OAUTH_REDIRECT_URI. The callback must be an HTTPS URL ending in /api/integrations/meta/callback.</p>}
          </div>
          <div className="flex shrink-0 gap-2">
            {metaStatusQuery.isError && <button onClick={() => metaStatusQuery.refetch()} data-testid="button-retry-meta-status" className="rounded-xl border border-[#ded8cc] px-4 py-2.5 text-xs font-bold text-[#597064]">Retry</button>}
            {!metaStatus?.connected && <button onClick={connectMetaAccounts} disabled={!metaStatus?.configured || startMetaAuthorization.isPending || metaStatusQuery.isLoading} data-testid="button-connect-meta-accounts" className="rounded-xl bg-[#286252] px-4 py-2.5 text-xs font-bold text-[#fbf7ec] disabled:opacity-50">{startMetaAuthorization.isPending ? 'Opening Meta…' : 'Connect Meta accounts'}</button>}
            {metaStatus?.connected && <button onClick={disconnectMeta} disabled={disconnectMetaAccounts.isPending} data-testid="button-disconnect-meta-accounts" className="rounded-xl border border-[#ded8cc] px-4 py-2.5 text-xs font-bold text-[#6e776e] disabled:opacity-50">{disconnectMetaAccounts.isPending ? 'Disconnecting…' : 'Disconnect accounts'}</button>}
          </div>
        </div>
        <p className="mt-4 text-[10px] leading-4 text-[#89938a]">Meta webhook callback: <code className="text-[#426d5d]">/api/webhooks/whatsapp</code>. Subscribe the app to WhatsApp messages and Instagram messages/comments. The app checks Meta’s signature before processing events.</p>
        <p className="mt-4 border-t border-[#ece8de] pt-3 text-[10px] leading-4 text-[#89938a]">Messages are saved for owner review only. This app does not reply or send messages automatically.</p>
      </section>

      {!telegramStatusQuery.isLoading && !telegramStatusQuery.isError && telegramStatus?.cleanupPending ?
        <section className="mb-6 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#ead9c6] bg-[#fbf3e8] p-4" data-testid="panel-telegram-cleanup">
          <div className="min-w-[240px] flex-1"><h2 className="text-sm font-bold text-[#895b3d]">Telegram webhook cleanup pending</h2><p className="mt-1 text-xs leading-5 text-[#806d5d]">Message intake is disabled in this app. Retry removing the webhook; the app uses the encrypted saved token, or you can enter it again.</p>{telegramError && <p role="alert" data-testid="status-telegram-error" className="mt-2 text-xs text-[#a04c3b]">{telegramError}</p>}</div>
          <Form {...telegramDisconnectForm}><form onSubmit={telegramDisconnectForm.handleSubmit(values => disconnectTelegramBot(values.botToken))} className="flex flex-wrap items-start gap-2">
            <FormField control={telegramDisconnectForm.control} name="botToken" render={({ field }) => <FormItem><FormControl><Input {...field} type="password" autoComplete="new-password" data-testid="input-telegram-disconnect-token" placeholder="Bot token" className="min-w-[220px] bg-[#fffaf2]" /></FormControl><FormMessage /></FormItem>} />
            <button type="submit" disabled={disconnectTelegram.isPending} data-testid="button-retry-telegram-disconnect" className="rounded-xl border border-[#e0c7ae] bg-[#fffaf2] px-4 py-2.5 text-xs font-bold text-[#895b3d] disabled:opacity-60">{disconnectTelegram.isPending ? 'Retrying…' : 'Retry disconnect'}</button>
          </form></Form>
        </section> :
        !telegramStatusQuery.isLoading && !telegramStatusQuery.isError && !telegramStatus?.connected &&
        <section className="mb-6 rounded-2xl border border-[#e4dfd3] bg-[#fbfaf5] p-5" data-testid="panel-telegram-connect">
          <div className="mb-4">
            <p className="font-mono-ui text-[9px] uppercase tracking-[.18em] text-[#d07156]">{telegramStatus?.setupPending ? 'Retry setup' : 'Connect your bot'}</p>
            <h2 className="font-display mt-1 text-lg font-bold">Bring Telegram messages into review</h2>
            <p className="mt-1 max-w-3xl text-xs leading-5 text-[#7b887e]">Enter a bot token created through Telegram’s BotFather. After verification it is encrypted in your private API settings so this app can remove the webhook safely later. Connecting replaces this bot’s current webhook and stops any existing polling process from receiving updates. Only private messages are captured; unsupported attachments appear as review notes, and the app does not reply to customers.</p>
          </div>
          <Form {...telegramForm}>
            <form onSubmit={telegramForm.handleSubmit(submitTelegramConnection)} className="grid gap-4 md:grid-cols-[minmax(0,1fr)_minmax(260px,.8fr)]">
              <FormField control={telegramForm.control} name="botToken" render={({ field }) => <FormItem className="md:col-span-2"><FormLabel>Telegram bot token</FormLabel><FormControl><Input {...field} type="password" autoComplete="new-password" data-testid="input-telegram-bot-token" placeholder="Paste your BotFather token" /></FormControl><FormMessage /></FormItem>} />
              <FormField control={telegramForm.control} name="confirmWebhookReplacement" render={({ field }) => <FormItem className="flex items-start gap-3 rounded-xl border border-[#ead9c6] bg-[#fbf3e8] p-3 md:col-span-2"><FormControl><Checkbox checked={field.value} onCheckedChange={field.onChange} data-testid="checkbox-telegram-webhook-replacement" /></FormControl><div><FormLabel className="cursor-pointer text-xs font-bold text-[#895b3d]">I understand this replaces the bot’s current webhook</FormLabel><p className="mt-1 text-[10px] leading-4 text-[#806d5d]">If the bot is currently polling or connected to another webhook, that service will stop receiving updates.</p><FormMessage /></div></FormItem>} />
              {telegramError && <p role="alert" data-testid="status-telegram-error" className="text-sm text-[#a04c3b] md:col-span-2">{telegramError}</p>}
              <div className="flex flex-wrap items-center justify-between gap-3 md:col-span-2"><p className="text-[10px] leading-4 text-[#89938a]">Each owner connects a separate bot. Incoming messages stay scoped to this signed-in account. The bot token is encrypted at rest and never shown back to the browser.</p><div className="flex gap-2">{telegramStatus?.setupPending && <button type="button" onClick={() => {
                const token = telegramForm.getValues('botToken').trim();
                if (token.length < 20) { telegramForm.setError('botToken', { message: 'Enter the bot token to remove the pending setup.' }); return; }
                disconnectTelegramBot(token);
              }} disabled={disconnectTelegram.isPending} data-testid="button-remove-pending-telegram" className="rounded-xl border border-[#ded8cc] px-4 py-2.5 text-xs font-bold text-[#6e776e] disabled:opacity-60">{disconnectTelegram.isPending ? 'Removing…' : 'Remove pending setup'}</button>}<button type="submit" disabled={connectTelegram.isPending} data-testid="button-connect-telegram" className="rounded-xl bg-[#286252] px-4 py-2.5 text-xs font-bold text-[#fbf7ec] disabled:opacity-60">{connectTelegram.isPending ? 'Connecting…' : telegramStatus?.setupPending ? 'Retry connection' : 'Connect Telegram bot'}</button></div></div>
            </form>
          </Form>
        </section>}
      {telegramStatus?.connected && <section className="mb-6 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#d9e0d5] bg-[#edf2e9] p-4" data-testid="panel-telegram-connected">
        <div className="min-w-[240px] flex-1"><p className="text-sm font-bold text-[#31594c]">Connected bot: @{telegramStatus.botUsername}</p><p className="mt-1 text-xs leading-5 text-[#66796d]">Incoming private messages will be saved as unreviewed Telegram inquiries. No message is sent automatically. Disconnect uses the encrypted saved token.</p></div>
        <Form {...telegramDisconnectForm}><form onSubmit={telegramDisconnectForm.handleSubmit(values => disconnectTelegramBot(values.botToken))} className="flex flex-wrap items-start gap-2">
          <FormField control={telegramDisconnectForm.control} name="botToken" render={({ field }) => <FormItem><FormControl><Input {...field} type="password" autoComplete="new-password" data-testid="input-telegram-disconnect-token" placeholder="Optional: re-enter token" className="min-w-[220px] bg-[#f8faf5]" /></FormControl><FormMessage /></FormItem>} />
          <button type="submit" disabled={disconnectTelegram.isPending} data-testid="button-disconnect-telegram" className="rounded-xl border border-[#c7d8c8] bg-[#f8faf5] px-4 py-2.5 text-xs font-bold text-[#3c6958] disabled:opacity-60">{disconnectTelegram.isPending ? 'Disconnecting…' : 'Disconnect bot'}</button>
        </form></Form>
      </section>}

      {captureOpen && <section className="mb-6 rounded-2xl border border-[#dcd7c9] bg-[#fbfaf5] p-5 shadow-[0_16px_40px_-30px_rgba(35,68,55,.4)]" data-testid="form-social-capture">
        <div className="mb-5 flex flex-wrap items-start justify-between gap-3 border-b border-[#ece8de] pb-4">
          <div><p className="font-mono-ui text-[9px] uppercase tracking-[.18em] text-[#d07156]">{captureMode === 'demo' ? 'Development-only demo entry' : 'Manual capture'}</p><h2 className="font-display mt-1 text-lg font-bold">Save a customer message</h2><p className="mt-1 text-xs text-[#7b887e]">Keep the original wording. Suggestions can be checked afterwards.</p></div>
          {import.meta.env.DEV && <button onClick={loadDemo} data-testid="button-load-demo-inquiry" className="rounded-xl border border-[#e5d0bd] bg-[#faf1e6] px-3 py-2 text-xs font-bold text-[#966141]">Load development demo</button>}
        </div>
        <Form {...form}>
          <form onSubmit={form.handleSubmit(submitCapture)} className="grid gap-4 md:grid-cols-2">
            <FormField control={form.control} name="channel" render={({ field }) => <FormItem><FormLabel>Channel</FormLabel><FormControl><select {...field} data-testid="select-social-channel" className="h-10 w-full rounded-xl border border-[#ded8cc] bg-[#fffdf7] px-3 text-sm text-[#294a40] focus:outline-none focus:ring-2 focus:ring-[#6c9c88]">{Object.entries(socialChannelLabel).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></FormControl><FormMessage /></FormItem>} />
            <FormField control={form.control} name="senderLabel" render={({ field }) => <FormItem><FormLabel>Sender name or handle <span className="font-normal text-[#899188]">· optional</span></FormLabel><FormControl><Input {...field} data-testid="input-social-sender" placeholder="For example, @customer" /></FormControl><FormMessage /></FormItem>} />
            <FormField control={form.control} name="sourceUrl" render={({ field }) => <FormItem><FormLabel>Message or post link <span className="font-normal text-[#899188]">· optional</span></FormLabel><FormControl><Input {...field} data-testid="input-social-source-url" placeholder="https://" /></FormControl><FormMessage /></FormItem>} />
            <FormField control={form.control} name="externalEventId" render={({ field }) => <FormItem><FormLabel>Reference ID <span className="font-normal text-[#899188]">· optional</span></FormLabel><FormControl><Input {...field} data-testid="input-social-reference" placeholder="Your own reference" /></FormControl><FormMessage /></FormItem>} />
            <FormField control={form.control} name="messageText" render={({ field }) => <FormItem className="md:col-span-2"><FormLabel>Customer message</FormLabel><FormControl><Textarea {...field} data-testid="input-social-message" rows={4} placeholder="Paste or type the message as received…" className="resize-y" /></FormControl><FormMessage /></FormItem>} />
            {actionError && <p role="alert" data-testid="status-social-capture-error" className="text-sm text-[#a04c3b] md:col-span-2">{actionError}</p>}
            <div className="flex flex-wrap items-center justify-between gap-3 md:col-span-2"><p className="text-[11px] text-[#849087]">Entry mode: <span data-testid="text-social-source-mode" className="font-semibold capitalize">{captureMode}</span></p><div className="flex gap-2"><button type="button" onClick={() => setCaptureOpen(false)} data-testid="button-cancel-capture" className="rounded-xl border border-[#ded8cc] px-4 py-2 text-xs font-bold text-[#597064]">Cancel</button><button type="submit" disabled={createInquiry.isPending} data-testid="button-save-inquiry" className="rounded-xl bg-[#286252] px-4 py-2 text-xs font-bold text-[#fbf7ec] disabled:opacity-60">{createInquiry.isPending ? 'Saving…' : 'Save message'}</button></div></div>
          </form>
        </Form>
      </section>}

      {listQuery.isLoading ? <LoadingState /> : listQuery.isError ? <QueryError retry={() => listQuery.refetch()} /> : <div className="grid min-h-[500px] gap-5 xl:grid-cols-[minmax(300px,.78fr)_minmax(0,1.22fr)]">
        <section className="overflow-hidden rounded-2xl border border-[#e4dfd3] bg-[#fbfaf5]" aria-label="Social inquiry list">
          <div className="border-b border-[#ece8de] p-4"><div className="flex items-center justify-between"><div><h2 className="font-display font-bold">Message queue</h2><p className="mt-1 text-xs text-[#849087]" data-testid="text-social-total">{listQuery.data?.total ?? 0} captured</p></div><span className="font-mono-ui text-[10px] text-[#9aa198]">PRIVATE</span></div>
            <div className="mt-4 flex flex-wrap gap-1.5" role="tablist" aria-label="Filter inquiries">{(['all', 'awaiting_review', 'reviewed', 'dismissed'] as const).map(value => <button key={value} role="tab" aria-selected={filter === value} onClick={() => setFilter(value)} data-testid={`tab-social-${value}`} className={`rounded-lg px-2.5 py-1.5 text-[10px] font-bold capitalize ${filter === value ? 'bg-[#285e50] text-[#fff8eb]' : 'bg-[#f0eee5] text-[#69796f] hover:bg-[#e9e6db]'}`}>{value === 'all' ? 'All messages' : socialStatusLabel[value]}</button>)}</div>
          </div>
          {!visibleItems.length ? <div className="px-5 py-14 text-center" data-testid="empty-social-inquiries"><span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#edf0e7] text-[#5f7e70]"><MessageSquareText size={20} /></span><h3 className="font-display mt-4 font-bold">{items.length ? 'Nothing in this view.' : 'Your message queue is clear.'}</h3><p className="mx-auto mt-2 max-w-xs text-xs leading-5 text-[#77857b]">{items.length ? 'Choose another review status to see captured messages.' : 'Capture a customer message to make the next step easier to see.'}</p></div> :
            <div className="divide-y divide-[#eeeadf]">{visibleItems.map(item => { const Icon = channelIcon[item.channel]; return <button key={item.id} onClick={() => { setSelectedId(item.id); setConsent(item.whatsappOptIn); setConsentEvidence(item.consentEvidence || ''); setActionError(''); }} data-testid={`row-social-inquiry-${item.id}`} aria-current={selected?.id === item.id ? 'true' : undefined} className={`block w-full px-4 py-4 text-left transition-colors hover:bg-[#f5f2e9] ${selected?.id === item.id ? 'bg-[#f0f2e9]' : ''}`}><div className="flex items-start gap-3"><span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#e7eee5] text-[#527464]"><Icon size={16} /></span><div className="min-w-0 flex-1"><div className="flex items-center justify-between gap-2"><p data-user-content="true" className="truncate text-sm font-bold text-[#294a40]">{item.senderLabel || socialChannelLabel[item.channel]}</p><span className="shrink-0 text-[10px] text-[#879187]">{shortDate(item.createdAt)}</span></div><p data-user-content="true" className="mt-1 line-clamp-2 text-xs leading-5 text-[#718077]">{item.messageText}</p><div className="mt-2 flex flex-wrap gap-1.5"><Pill tone={item.reviewStatus === 'reviewed' ? 'green' : item.reviewStatus === 'awaiting_review' ? 'orange' : 'neutral'}>{socialStatusLabel[item.reviewStatus]}</Pill><Pill>{item.sourceMode === 'demo' ? 'Development demo' : socialChannelLabel[item.channel]}</Pill></div></div></div></button>; })}</div>}
        </section>

        <section className="overflow-hidden rounded-2xl border border-[#e4dfd3] bg-[#fbfaf5]" data-testid="panel-social-inquiry-detail">
          {selected ? <><div className="border-b border-[#ece8de] px-5 py-4"><div className="flex flex-wrap items-center justify-between gap-3"><div><p className="font-mono-ui text-[9px] uppercase tracking-[.18em] text-[#d07156]">Inquiry / {selected.id}</p><h2 data-user-content="true" className="font-display mt-1 text-lg font-bold">{selected.senderLabel || socialChannelLabel[selected.channel]}</h2></div><Pill tone={selected.reviewStatus === 'reviewed' ? 'green' : selected.reviewStatus === 'awaiting_review' ? 'orange' : 'neutral'} testId={`status-social-review-${selected.id}`}>{socialStatusLabel[selected.reviewStatus]}</Pill></div></div>
            <div className="space-y-5 p-5">
              <div className="flex flex-wrap gap-x-5 gap-y-2 text-[11px] text-[#7d8a80]"><span data-testid={`text-social-channel-${selected.id}`}>Channel: <b className="text-[#49675a]">{socialChannelLabel[selected.channel]}</b></span><span>Captured {dateTimeLabel(selected.createdAt)}</span><span>Source: {selected.sourceMode === 'demo' ? 'Development demo' : selected.sourceMode === 'telegram' ? 'Telegram webhook' : selected.sourceMode === 'meta' ? 'Meta webhook' : selected.sourceMode === 'youtube' ? 'YouTube import' : 'Manual'}</span></div>
              <div className="rounded-xl border border-[#e7e2d7] bg-[#f7f5ee] p-4"><p className="font-mono-ui text-[9px] uppercase tracking-[.16em] text-[#8a958c]">Original message</p><p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-[#39584c]" data-user-content="true" data-testid={`text-social-message-${selected.id}`}>{selected.messageText}</p>{selected.sourceUrl && <a href={selected.sourceUrl} target="_blank" rel="noreferrer" data-testid={`link-social-source-${selected.id}`} className="mt-3 inline-flex text-xs font-bold text-[#397061] underline underline-offset-2">Open source reference</a>}</div>
              <div className="rounded-xl border border-[#ead9c6] bg-[#fbf3e8] p-4" data-testid={`panel-social-suggestion-${selected.id}`}><div className="flex flex-wrap items-start justify-between gap-3"><div><p className="font-mono-ui text-[9px] uppercase tracking-[.16em] text-[#a56749]">SIE suggestion</p><p className="mt-1 text-xs leading-5 text-[#806d5d]">AI-generated details are suggestions only. Verify against the original message before deciding.</p>{selected.channel === 'telegram' && selected.reviewStatus !== 'reviewed' && <p className="mt-2 text-xs leading-5 text-[#895b3d]">Review this Telegram message before preparing a suggestion.</p>}</div><button disabled={!aiEnabled || aiSettingQuery.isLoading || aiSettingQuery.isError || analyzeInquiry.isPending || (selected.channel === 'telegram' && selected.reviewStatus !== 'reviewed')} onClick={() => analyze(selected)} data-testid={`button-analyze-social-${selected.id}`} className="inline-flex shrink-0 items-center gap-2 rounded-xl border border-[#e0c7ae] bg-[#fffaf2] px-3 py-2 text-xs font-bold text-[#895b3d] disabled:opacity-60"><Sparkles size={14} />{analyzeInquiry.isPending ? 'Preparing…' : !aiEnabled ? 'AI is off' : selected.analyzedAt ? 'Refresh suggestion' : 'Prepare suggestion'}</button></div>
                {selected.summary || selected.intent || selected.keyDetails.length ? <div className="mt-4 border-t border-[#eadfce] pt-4" data-testid={`content-social-suggestion-${selected.id}`}>{selected.summary && <p className="text-sm leading-6 text-[#4f6255]" data-user-content="true" data-testid={`text-social-summary-${selected.id}`}>{selected.summary}</p>}<div className="mt-3 flex flex-wrap items-center gap-2"><span className="text-[10px] font-bold uppercase tracking-wide text-[#8b8d7c]">Possible intent</span><Pill tone="orange" testId={`text-social-intent-${selected.id}`}>{selected.intent ? socialIntentLabel[selected.intent] || selected.intent : 'Not classified'}</Pill></div>{selected.keyDetails.length > 0 && <ul className="mt-3 space-y-1.5">{selected.keyDetails.map((detail, index) => <li key={`${index}-${detail}`} data-user-content="true" data-testid={`text-social-detail-${selected.id}-${index}`} className="flex gap-2 text-xs leading-5 text-[#657569]"><span className="text-[#bd795c]">—</span>{detail}</li>)}</ul>}<p className="mt-3 text-[10px] text-[#9a8d7b]">Prepared {dateTimeLabel(selected.analyzedAt)}</p></div> : <p className="mt-4 border-t border-[#eadfce] pt-3 text-xs text-[#8b8273]" data-testid={`text-social-not-analyzed-${selected.id}`}>No suggestion prepared yet.</p>}
              </div>
              {selected.reviewStatus === 'awaiting_review' && <div className="rounded-xl border border-[#e4dfd3] p-4" data-testid={`section-owner-review-${selected.id}`}><div className="flex items-start gap-3"><Checkbox id={`social-opt-in-${selected.id}`} checked={consent} onCheckedChange={value => { setConsent(value === true); setActionError(''); }} data-testid={`checkbox-social-opt-in-${selected.id}`} /><div><label htmlFor={`social-opt-in-${selected.id}`} className="cursor-pointer text-xs font-bold text-[#496357]">Owner recorded WhatsApp opt-in</label><p className="mt-1 text-[10px] leading-4 text-[#879087]">Only select this when the customer has explicitly agreed. This does not send a message.</p></div></div>
                {consent && <div className="mt-3"><label htmlFor={`social-consent-evidence-${selected.id}`} className="mb-1.5 block text-xs font-semibold text-[#607268]">Consent evidence <span className="text-[#ae5e48]">required</span></label><Textarea id={`social-consent-evidence-${selected.id}`} value={consentEvidence} onChange={event => { setConsentEvidence(event.target.value); setActionError(''); }} maxLength={500} rows={2} data-testid={`input-social-consent-evidence-${selected.id}`} placeholder="Note how and when the customer agreed" /><p className="mt-1 text-[10px] text-[#92998f]">Record the source of consent, not an assumption.</p></div>}
                {actionError && <p role="alert" data-testid={`status-social-review-error-${selected.id}`} className="mt-3 text-xs text-[#a04c3b]">{actionError}</p>}
                <div className="mt-4 flex flex-wrap justify-end gap-2"><button onClick={() => review(selected, 'dismissed')} disabled={reviewInquiry.isPending} data-testid={`button-dismiss-social-${selected.id}`} className="rounded-xl border border-[#ded8cc] px-3.5 py-2 text-xs font-bold text-[#6e776e] disabled:opacity-60">Dismiss</button><button onClick={() => review(selected, 'reviewed')} disabled={reviewInquiry.isPending} data-testid={`button-review-social-${selected.id}`} className="inline-flex items-center gap-2 rounded-xl bg-[#286252] px-3.5 py-2 text-xs font-bold text-[#fbf7ec] disabled:opacity-60"><CircleCheck size={14} />Mark reviewed</button></div>
              </div>}
              {selected.reviewStatus !== 'awaiting_review' && <div className="flex items-center gap-2 rounded-xl bg-[#edf2e9] p-3 text-xs text-[#557362]" data-testid={`text-social-review-complete-${selected.id}`}><CheckCircle2 size={15} />This inquiry has been {selected.reviewStatus}.</div>}
              {selected.reviewStatus === 'reviewed' && selected.whatsappOptIn && <section className="rounded-xl border border-[#e4dfd3] bg-[#f7f5ee] p-4" data-testid={`section-social-consent-${selected.id}`}>
                <p className="text-xs font-bold text-[#496357]">WhatsApp follow-up consent recorded</p>
                <p className="mt-1 text-[11px] leading-5 text-[#7b887e]">Withdrawing consent disables any future WhatsApp follow-up. No message is sent.</p>
                {selected.consentEvidence && <p className="mt-2 text-[10px] text-[#8a958c]" data-testid={`text-social-consent-evidence-${selected.id}`}>Evidence: {selected.consentEvidence}</p>}
                <button onClick={() => {
                  setActionError('');
                  reviewInquiry.mutate({ inquiryId: selected.id, data: { whatsappOptIn: false } }, {
                    onSuccess: () => refresh(),
                    onError: () => setActionError('Consent withdrawal could not be saved. Please try again.'),
                  });
                }} disabled={reviewInquiry.isPending} data-testid={`button-withdraw-social-consent-${selected.id}`} className="mt-3 rounded-xl border border-[#d8c8b9] bg-[#fffaf2] px-3.5 py-2 text-xs font-bold text-[#895b3d] disabled:opacity-60">{reviewInquiry.isPending ? 'Saving…' : 'Withdraw WhatsApp consent'}</button>
              </section>}
              {actionError && selected.reviewStatus !== 'awaiting_review' && <p role="alert" data-testid={`status-social-review-error-${selected.id}`} className="text-xs text-[#a04c3b]">{actionError}</p>}
            </div>
          </> : <div className="flex min-h-[500px] flex-col items-center justify-center px-6 text-center" data-testid="empty-social-detail"><span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#edf0e7] text-[#5f7e70]"><MessageSquareText size={20} /></span><h2 className="font-display mt-4 font-bold">Choose a message to review</h2><p className="mt-2 max-w-xs text-xs leading-5 text-[#77857b]">Your original message and any SIE suggestion will appear here, side by side.</p></div>}
        </section>
      </div>}
      <p className="mt-5 text-[10px] leading-5 text-[#89938a]" data-testid="text-social-provider-note">Telegram imports private messages sent to each owner’s connected bot. YouTube imports public comments from one owner-selected channel. Public comments do not count as WhatsApp consent. No automatic replies or follow-ups are sent.</p>
    </div>
  </AppShell>;
}

function HomeRedirect() {
  return <><Show when="signed-in"><Redirect to="/dashboard" /></Show><Show when="signed-out"><Landing /></Show></>;
}
function SignedInDashboard() { return <Protected><Dashboard /></Protected>; }
function SignedInInvoices() { return <Protected><InvoiceListPage /></Protected>; }
function SignedInCapture() { return <Protected><CapturePage /></Protected>; }
function SignedInSettings() { return <Protected><SettingsPage /></Protected>; }
function SignedInOwnerApiSettings() { return <Protected><AppShell active="/owner/api-settings"><OwnerApiSettingsPage /></AppShell></Protected>; }
function SignedInSocialInquiries() { return <Protected><SocialInquiriesPage /></Protected>; }
function SignedInCalls() { return <Protected><AppShell active="/calls"><CallSchedulePage /></AppShell></Protected>; }
function SignedInWelcomeMessages() { return <Protected><AppShell active="/welcome-messages"><WelcomeMessagesPage /></AppShell></Protected>; }
function SignedInCompanion() { return <Protected><AppShell active="/companion"><CompanionPage /></AppShell></Protected>; }
function SignedInBusiness() { return <Protected><AppShell active="/business"><BusinessPage /></AppShell></Protected>; }
function SignedInBusinessBoss() { return <Protected><AppShell active="/business/boss"><BusinessBossPage /></AppShell></Protected>; }
function SignedInManagerDepartment({ department }: { department: 'hr' | 'production' | 'sales' }) {
  return <Protected><AppShell active="/business"><BusinessPage departmentFilter={department} /></AppShell></Protected>;
}
function ScrapDepartmentPage() {
  return <Protected><AppShell active="/business"><div className="page-enter mx-auto max-w-3xl space-y-5" data-testid="page-scrap-coming-soon">
    <PageHeading eyebrow="Scrap department" title="Scrap tools are planned here." />
    <section className="rounded-2xl border border-[#e4dfd3] bg-[#fbfaf5] p-6 sm:p-8">
      <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#edf0e7] text-[#507261]"><Building2 size={22} /></div>
      <h2 className="font-display mt-4 text-lg font-extrabold">This tab is ready for future work.</h2>
      <p className="mt-2 text-sm leading-6 text-[#718076]">There is no scrap inventory or valuation tool in the app yet. No records are being created or estimated here.</p>
    </section>
  </div></AppShell></Protected>;
}
function InvoiceRoute() {
  const params = (window.location.pathname.split('/').filter(Boolean).pop() || '').trim();
  const id = Number(params);
  if (!Number.isFinite(id) || id < 1) return <NotFound />;
  return <Protected><InvoiceDetail invoiceId={id} /></Protected>;
}

function ClerkQueryClientCacheInvalidator() {
  const { addListener } = useClerk();
  const client = useQueryClient();
  const prevUserIdRef = useRef<string | null | undefined>(undefined);
  useEffect(() => {
    const unsubscribe = addListener(({ user }) => {
      const userId = user?.id ?? null;
      if (prevUserIdRef.current !== undefined && prevUserIdRef.current !== userId) client.clear();
      prevUserIdRef.current = userId;
    });
    return unsubscribe;
  }, [addListener, client]);
  return null;
}

function ClerkProviderWithRoutes() {
  const { locale } = useLocale();
  const [, setLocation] = useLocation();
  const localization = locale === 'hi'
    ? {
        locale: 'hi-IN',
        socialButtonsBlockButton: '{{provider|titleize}} से जारी रखें',
        formFieldLabel__emailAddress: 'ईमेल पता',
        formFieldLabel__password: 'पासवर्ड',
        formFieldLabel__firstName: 'पहला नाम',
        formFieldLabel__lastName: 'उपनाम',
        formFieldInputPlaceholder__emailAddress: 'अपना ईमेल पता दर्ज करें',
        formFieldInputPlaceholder__password: 'पासवर्ड दर्ज करें',
        formFieldInputPlaceholder__signUpPassword: 'पासवर्ड बनाएँ',
        formFieldAction__forgotPassword: 'पासवर्ड भूल गए?',
        formFieldInput__emailAddress_format: 'मान्य ईमेल पता दर्ज करें',
        formButtonPrimary: 'जारी रखें',
        dividerText: 'या',
        signIn: {
          start: { title: 'वापसी पर स्वागत है', subtitle: 'आपका इनवॉइस डेस्क वहीं है जहाँ आपने छोड़ा था।', actionText: 'खाता नहीं है?', actionLink: 'साइन अप करें' },
          password: { title: 'अपना पासवर्ड दर्ज करें', subtitle: 'अपने खाते में जारी रखें' },
          emailCode: { title: 'अपना ईमेल देखें', subtitle: 'सत्यापन कोड आपके ईमेल पर भेजा गया है।' },
          forgotPassword: { title: 'पासवर्ड भूल गए?', subtitle: 'पासवर्ड रीसेट करने के लिए ईमेल दर्ज करें।' },
          formFieldLabel__emailAddress: 'ईमेल पता',
          formFieldLabel__password: 'पासवर्ड',
          formFieldAction__forgotPassword: 'पासवर्ड भूल गए?',
          formButtonPrimary: 'जारी रखें',
          dividerText: 'या',
          socialButtonsBlockButton: '{{provider}} से जारी रखें',
          footerActionText: 'खाता नहीं है?',
          footerActionLink__signUp: 'साइन अप करें',
        },
        signUp: {
          start: { title: 'मालिक का डेस्क सेट करें', subtitle: 'बकाया चीज़ों पर नज़र रखने का सरल तरीका।', actionText: 'पहले से खाता है?', actionLink: 'साइन इन करें' },
          continue: { title: 'अपने ईमेल की पुष्टि करें', subtitle: 'आपके ईमेल पर एक सत्यापन कोड भेजा गया है।' },
          formFieldLabel__emailAddress: 'ईमेल पता',
          formFieldLabel__password: 'पासवर्ड',
          formFieldLabel__firstName: 'पहला नाम',
          formFieldLabel__lastName: 'उपनाम',
          formButtonPrimary: 'खाता बनाएँ',
          dividerText: 'या',
          socialButtonsBlockButton: '{{provider}} से जारी रखें',
          footerActionText: 'पहले से खाता है?',
          footerActionLink__signIn: 'साइन इन करें',
        },
      }
    : {
        signIn: {
          start: { title: 'Welcome back', subtitle: 'Your invoice desk is right where you left it.' },
        },
        signUp: {
          start: { title: 'Set up your owner desk', subtitle: 'A simpler way to stay on top of what is due.' },
        },
      };
  return <ClerkProvider publishableKey={clerkPubKey} proxyUrl={clerkProxyUrl} appearance={appearance} signInUrl={`${basePath}/sign-in`} signUpUrl={`${basePath}/sign-up`} localization={localization} routerPush={to => setLocation(stripBase(to))} routerReplace={to => setLocation(stripBase(to), { replace: true })}>
      <QueryClientProvider client={queryClient}>
        <ClerkQueryClientCacheInvalidator />
        <Switch>
          <Route path="/" component={HomeRedirect} />
          <Route path="/sign-in/*?" component={() => <ClerkPage mode="in" />} />
          <Route path="/sign-up/*?" component={() => <ClerkPage mode="up" />} />
          <Route path="/dashboard" component={SignedInDashboard} />
          <Route path="/business/hr" component={() => <SignedInManagerDepartment department="hr" />} />
          <Route path="/business/production" component={() => <SignedInManagerDepartment department="production" />} />
          <Route path="/business/sales" component={() => <SignedInManagerDepartment department="sales" />} />
          <Route path="/department/scrap" component={ScrapDepartmentPage} />
          <Route path="/business" component={SignedInBusiness} />
          <Route path="/business/boss" component={SignedInBusinessBoss} />
          <Route path="/invoices" component={SignedInInvoices} />
          <Route path="/invoices/new" component={SignedInCapture} />
          <Route path="/invoices/:invoiceId" component={InvoiceRoute} />
          <Route path="/calls" component={SignedInCalls} />
          <Route path="/welcome-messages" component={SignedInWelcomeMessages} />
          <Route path="/settings" component={SignedInSettings} />
          <Route path="/owner/api-settings" component={SignedInOwnerApiSettings} />
          <Route path="/social-inquiries" component={SignedInSocialInquiries} />
          <Route path="/companion" component={SignedInCompanion} />
          <Route component={NotFound} />
        </Switch>
      </QueryClientProvider>
  </ClerkProvider>;
}

function App() {
  return <LocaleProvider><WouterRouter base={basePath}><><ClerkProviderWithRoutes /><PwaInstallButton /></></WouterRouter></LocaleProvider>;
}

export default App;
