import { KeyRound, Lock, ShieldCheck } from 'lucide-react';
import { FraudGuardPreparation } from '@/staging/FraudGuardPreparation';

// STAGING: credential entry is disabled. This read-only page replaces the live API & keys screen.
export function OwnerApiSettingsPage() {
  const rows = [
    ['SIE / AI provider key', 'Entry disabled in staging'],
    ['AI PIN', 'Entry disabled in staging'],
    ['WhatsApp, Telegram, Meta, YouTube', 'Live connections blocked (423)'],
    ['Payments and outbound messages', 'Never sent from staging'],
  ];
  return <div className="page-enter" data-testid="page-staging-api-settings">
    <p className="font-mono-ui text-[10px] uppercase tracking-[.2em] text-[#d07156]">API & keys - staging</p>
    <h1 className="font-display mt-2 text-3xl font-extrabold tracking-[-.04em] md:text-[2.45rem]">Live services stay disconnected.</h1>
    <p className="mt-3 max-w-2xl text-sm leading-6 text-[#6f8076]">This staging copy uses its own synthetic test data. No keys or PINs can be entered in this browser page. Dedicated FraudGuard staging secrets may be checked for presence only; adding them does not enable any connection.</p>
    <div className="mt-7 max-w-2xl overflow-hidden rounded-2xl border border-[#e4dfd3] bg-[#fbfaf5]">
      {rows.map(([label, state]) => <div key={label} className="flex items-center justify-between gap-4 border-b border-[#eeeadf] px-5 py-4 last:border-0">
        <span className="flex items-center gap-3 text-sm font-semibold text-[#294a40]"><KeyRound size={15} className="text-[#839087]" />{label}</span>
        <span className="inline-flex items-center gap-1.5 rounded-full bg-[#f7e7d9] px-2.5 py-1 text-[10px] font-bold text-[#a35d40]"><Lock size={11} />{state}</span>
      </div>)}
    </div>
    <div className="mt-5 flex max-w-2xl items-start gap-3 rounded-xl border border-[#cfe0d2] bg-[#eef4ec] px-4 py-3 text-xs leading-5 text-[#3d7059]"><ShieldCheck size={16} className="mt-0.5 shrink-0" />Main credentials remain separate. Never paste a key into chat, test records, or source code.</div>
    <FraudGuardPreparation />
  </div>;
}
