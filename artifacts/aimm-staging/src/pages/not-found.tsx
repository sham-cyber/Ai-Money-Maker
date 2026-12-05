import { Card, CardContent } from '@/components/ui/card';
import { AlertCircle, ArrowLeft, LayoutDashboard } from 'lucide-react';
import { Link, useLocation } from 'wouter';
import { workspaceParent } from '@/lib/navigation';

export default function NotFound() {
  const [location] = useLocation();
  const parent = workspaceParent(location) ?? { href: '/dashboard', label: 'Overview' };
  return (
    <div className="flex min-h-[100dvh] w-full items-center justify-center bg-[#f7f5ee] p-4 text-[#193e35]">
      <Card className="mx-4 w-full max-w-lg rounded-2xl border-[#e4dfd3] bg-[#fbfaf5]">
        <CardContent className="p-6 sm:p-8">
          <div className="mb-4 flex items-center gap-3">
            <AlertCircle className="h-8 w-8 shrink-0 text-[#b65f48]" />
            <div>
              <p className="font-mono-ui text-[10px] font-bold uppercase tracking-[.2em] text-[#c2694f]">Page unavailable</p>
              <h1 className="mt-1 text-2xl font-bold text-[#193e35]">We couldn’t find this page</h1>
            </div>
          </div>
          <p className="mt-4 text-sm leading-6 text-[#64766c]">
            This address may be out of date, or the section may still be coming soon.
          </p>
          <div className="mt-6 flex flex-col gap-2 sm:flex-row">
            <Link
              href={parent.href}
              data-testid="button-not-found-back"
              className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-[#d8d2c4] px-4 py-2 text-sm font-semibold text-[#42675c] hover:bg-[#f0eee5]"
            >
              <ArrowLeft size={15} /> Back to {parent.label}
            </Link>
            <Link
              href="/"
              data-testid="link-not-found-overview"
              className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[#286252] px-4 py-2 text-sm font-semibold text-[#fbf7ec] hover:bg-[#1e5144]"
            >
              <LayoutDashboard size={15} /> Return to overview
            </Link>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
