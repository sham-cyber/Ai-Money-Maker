import { FlaskConical, ExternalLink } from 'lucide-react';

export function StagingBanner() {
  return <div role="note" data-testid="banner-staging" className="relative z-[70] flex flex-wrap items-center justify-center gap-x-3 gap-y-1 border-b-2 border-[#b8621c] bg-[repeating-linear-gradient(135deg,#f6c46a_0_14px,#f1b552_14px_28px)] px-3 py-1.5 text-center text-[11px] font-bold text-[#3b2a10]">
    <span className="inline-flex items-center gap-1.5"><FlaskConical size={13} />STAGING COPY - TEST DATA ONLY</span>
    <span className="hidden font-medium sm:inline">Separate database. No live WhatsApp, payments, AI or social integrations.</span>
    <a href="/" data-testid="link-staging-to-main" className="inline-flex items-center gap-1 rounded-md bg-[#3b2a10] px-2 py-0.5 text-[#fbe9c4] hover:bg-[#21180a]">Open live Ai Money Maker <ExternalLink size={11} /></a>
    <a href={`${import.meta.env.BASE_URL}boss/`} className="rounded-md bg-[#1e5248] px-2 py-0.5 text-white">Private Boss workspace</a>
  </div>;
}
