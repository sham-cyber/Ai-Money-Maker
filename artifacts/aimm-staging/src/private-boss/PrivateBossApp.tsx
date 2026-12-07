import { useEffect, useRef, useState } from "react";
import { ClerkProvider, SignIn, SignUp, Show, useClerk } from "@clerk/react";
import { publishableKeyFromHost } from "@clerk/react/internal";
import { shadcn } from "@clerk/themes";
import { Switch, Route, Redirect, Link, useLocation, Router as WouterRouter } from "wouter";
import { QueryClient, QueryClientProvider, useQueryClient } from "@tanstack/react-query";
import { Workspace, StatusBanner } from "./Workspace";
import { btnGhost, btnPrimary } from "./ui";
import { getPrivateBossSession } from "./generated/api";
import { bossSessionSchema } from "@workspace/aimm-staging-contracts";

const clerkPubKey = publishableKeyFromHost(
  window.location.hostname,
  import.meta.env.VITE_CLERK_PUBLISHABLE_KEY,
);
const clerkProxyUrl = import.meta.env.VITE_CLERK_PROXY_URL;

const stagingBase = import.meta.env.BASE_URL.replace(/\/$/, "");
const basePath = `${stagingBase}/boss`;
const queryClient = new QueryClient({ defaultOptions: { queries: { retry: 1 } } });

function stripBase(path: string): string {
  return basePath && path.startsWith(basePath) ? path.slice(basePath.length) || "/" : path;
}

const clerkAppearance = {
  theme: shadcn,
  cssLayerName: "clerk",
  options: {
    logoPlacement: "inside" as const,
    logoLinkUrl: `${basePath}/`,
    logoImageUrl: `${window.location.origin}${stagingBase}/logo.svg`,
  },
  variables: {
    colorPrimary: "hsl(166 43% 29%)", colorForeground: "hsl(169 29% 15%)", colorMutedForeground: "hsl(165 10% 38%)",
    colorDanger: "hsl(3 61% 49%)", colorBackground: "hsl(42 45% 99%)", colorInput: "hsl(42 39% 97%)",
    colorInputForeground: "hsl(169 29% 15%)", colorNeutral: "hsl(169 29% 15%)", fontFamily: "'DM Sans', sans-serif", borderRadius: "0.75rem",
  },
  elements: {
    rootBox: "w-full flex justify-center",
    cardBox: "bg-[hsl(42_45%_99%)] rounded-2xl w-[440px] max-w-full overflow-hidden border border-[hsl(38_20%_85%)] shadow-xl",
    card: "!shadow-none !border-0 !bg-transparent !rounded-none",
    footer: "!shadow-none !border-0 !bg-transparent !rounded-none",
    headerTitle: "font-display text-[hsl(169_29%_15%)] font-extrabold",
    headerSubtitle: "text-[hsl(165_10%_38%)]",
    socialButtonsBlockButtonText: "text-[hsl(169_29%_15%)] font-semibold",
    formFieldLabel: "text-[hsl(169_29%_15%)] font-semibold",
    footerActionLink: "text-[hsl(166_43%_29%)] font-bold",
    footerActionText: "text-[hsl(165_10%_38%)]",
    dividerText: "text-[hsl(165_10%_38%)]",
    identityPreviewEditButton: "text-[hsl(166_43%_29%)]",
    formFieldSuccessText: "text-[hsl(166_43%_29%)]",
    alertText: "text-[hsl(3_61%_40%)]",
    logoBox: "justify-center", logoImage: "h-10",
    socialButtonsBlockButton: "border border-[hsl(38_20%_85%)] bg-[hsl(42_39%_97%)]",
    formButtonPrimary: "bg-[hsl(166_43%_29%)] text-[hsl(42_45%_98%)] font-bold",
    formFieldInput: "border border-[hsl(38_20%_85%)] bg-[hsl(42_39%_97%)] text-[hsl(169_29%_15%)]",
    footerAction: "justify-center", dividerLine: "bg-[hsl(38_20%_85%)]",
    alert: "border border-[hsl(3_61%_49%/.3)] bg-[hsl(3_61%_49%/.08)]",
    otpCodeFieldInput: "border border-[hsl(38_20%_85%)]", formFieldRow: "gap-2", main: "gap-4",
  },
};

type Session = { configured: boolean; authenticated: boolean };
function useSessionStatus() {
  const [s, setS] = useState<Session | "error" | null>(null);
  useEffect(() => {
    let live = true;
    getPrivateBossSession({ credentials: "same-origin" })
      .then(value => bossSessionSchema.parse(value))
      .then((j: Session) => { if (live) setS({ configured: Boolean(j.configured), authenticated: Boolean(j.authenticated) }); })
      .catch(() => { if (live) setS("error"); });
    return () => { live = false; };
  }, []);
  return s;
}

function Shell({ children }: { children: React.ReactNode }) {
  return <div className="min-h-[100dvh] bg-background"><StatusBanner /><div className="page-enter mx-auto max-w-5xl px-4 py-8 sm:py-14">{children}</div></div>;
}
function BackLinks() {
  return (
    <div className="flex flex-wrap gap-2 text-sm">
      <a href="/" className={btnGhost} data-testid="link-main">Back to Ai Money Maker</a>
      <a href={`${stagingBase}/`} className={btnGhost} data-testid="link-test-desk">Old test desk (synthetic)</a>
    </div>
  );
}

function SetupHelp({ reason }: { reason: string }) {
  return (
    <Shell>
      <div className="max-w-xl rounded-2xl border border-destructive/30 bg-card p-6" data-testid="panel-setup-help">
        <p className="font-mono-ui text-[10px] font-bold uppercase tracking-[.18em] text-destructive">Closed</p>
        <h1 className="font-display mt-1 text-2xl font-extrabold">Private sign-in is not available</h1>
        <p className="mt-2 text-sm text-muted-foreground">{reason} The Boss workspace stays locked until real private authentication is configured. There is no demo or test login here.</p>
        <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-muted-foreground">
          <li>The workspace administrator must provision Clerk auth for this staging app.</li>
          <li>Then reload this page.</li>
        </ul>
        <div className="mt-5"><BackLinks /></div>
      </div>
    </Shell>
  );
}

function Landing() {
  return (
    <Shell>
      <p className="font-mono-ui text-[11px] font-bold uppercase tracking-[.2em] text-accent">Ai Money Maker · Boss</p>
      <h1 className="font-display mt-3 max-w-3xl text-4xl font-extrabold leading-[1.05] sm:text-5xl">Coordinate five departments from reviewed business evidence.</h1>
      <p className="mt-4 max-w-2xl text-base text-muted-foreground">Boss is the operating desk for a family-business owner. Finance, Sales, HR, Production and Marketing managers report in; you review figures, ask for explanations, approve plans and decide on losses. Every request cites a source, and every draft waits for you.</p>
      <div className="mt-6 flex flex-wrap gap-2">
        <Link href="/sign-in" className={btnPrimary} data-testid="link-sign-in">Sign in privately</Link>
        <Link href="/sign-up" className={btnGhost} data-testid="link-sign-up">Create owner account</Link>
      </div>
      <div className="mt-10 grid gap-3 sm:grid-cols-2 lg:grid-cols-[1.3fr_1fr_1fr]">
        {[
          ["Evidence first", "Only reviewed business records and manager reports can be cited. Policy and training files are never indexed."],
          ["Core or Royal", "Core keeps briefs short. Royal gives fuller ones. Same guards in both."],
          ["You send, you confirm", "Boss drafts. You approve, deliver it yourself, and record delivery. The app sends nothing."],
          ["Rupees to the paisa", "Daily profit or loss is stored exactly, tied to same-day sources. Loss briefs only on complete, reviewed costs."],
          ["Stop anytime", "One emergency stop cancels drafts, watches and the schedule. Signing out stops first."],
        ].map(([t, d], i) => (
          <div key={t} className={`rounded-2xl border border-card-border p-4 ${i === 0 ? "bg-sidebar text-sidebar-foreground sm:row-span-2" : "bg-card"}`}>
            <p className="font-display font-extrabold">{t}</p>
            <p className={`mt-1 text-sm ${i === 0 ? "opacity-80" : "text-muted-foreground"}`}>{d}</p>
          </div>
        ))}
      </div>
      <p className="mt-6 max-w-2xl text-xs text-muted-foreground">Staging: AI analysis is off unless the operator approves it and you turn it on with your PIN. Phone calling and FraudGuard are off. Search is plain keyword retrieval over your own records; no answer is generated.</p>
      <div className="mt-6"><BackLinks /></div>
    </Shell>
  );
}

function SignInPage() {
  return <div className="flex min-h-[100dvh] items-center justify-center bg-background px-4"><SignIn routing="path" path={`${basePath}/sign-in`} signUpUrl={`${basePath}/sign-up`} /></div>;
}
function SignUpPage() {
  return <div className="flex min-h-[100dvh] items-center justify-center bg-background px-4"><SignUp routing="path" path={`${basePath}/sign-up`} signInUrl={`${basePath}/sign-in`} /></div>;
}

function HomeRedirect() {
  return (<><Show when="signed-in"><Redirect to="/workspace" /></Show><Show when="signed-out"><Landing /></Show></>);
}
function WorkspaceRoute() {
  return (<><Show when="signed-in"><Workspace basePath={basePath} /></Show><Show when="signed-out"><Redirect to="/" /></Show></>);
}
function NotFound() {
  return <Shell><h1 className="font-display text-2xl font-extrabold">Page not found</h1><div className="mt-4"><Link href="/" className={btnPrimary}>Boss home</Link></div></Shell>;
}

function ClerkQueryClientCacheInvalidator() {
  const { addListener } = useClerk();
  const qc = useQueryClient();
  const prevUserIdRef = useRef<string | null | undefined>(undefined);
  useEffect(() => {
    const unsubscribe = addListener(({ user }) => {
      const userId = user?.id ?? null;
      if (prevUserIdRef.current !== undefined && prevUserIdRef.current !== userId) qc.clear();
      prevUserIdRef.current = userId;
    });
    return unsubscribe;
  }, [addListener, qc]);
  return null;
}

function ClerkProviderWithRoutes() {
  const [, setLocation] = useLocation();
  return (
    <ClerkProvider
      publishableKey={clerkPubKey}
      proxyUrl={clerkProxyUrl}
      appearance={clerkAppearance}
      signInUrl={`${basePath}/sign-in`}
      signUpUrl={`${basePath}/sign-up`}
      localization={{
        signIn: { start: { title: "Owner sign-in", subtitle: "Private Boss workspace for your business" } },
        signUp: { start: { title: "Create owner account", subtitle: "Separate from the synthetic test desk" } },
      }}
      routerPush={(to) => setLocation(stripBase(to))}
      routerReplace={(to) => setLocation(stripBase(to), { replace: true })}
    >
      <QueryClientProvider client={queryClient}>
        <ClerkQueryClientCacheInvalidator />
        <Switch>
          <Route path="/" component={HomeRedirect} />
          <Route path="/sign-in/*?" component={SignInPage} />
          <Route path="/sign-up/*?" component={SignUpPage} />
          <Route path="/workspace" component={WorkspaceRoute} />
          <Route component={NotFound} />
        </Switch>
      </QueryClientProvider>
    </ClerkProvider>
  );
}

function Gate() {
  const s = useSessionStatus();
  if (!clerkPubKey) return <SetupHelp reason="No Clerk publishable key is configured for this host." />;
  if (s === null) return <Shell><div className="h-40 animate-pulse rounded-2xl bg-muted" /></Shell>;
  if (s === "error") return <SetupHelp reason="The private session check could not be reached." />;
  if (!s.configured) return <SetupHelp reason="Server-side private authentication is not configured." />;
  return <ClerkProviderWithRoutes />;
}

function PrivateBossApp() {
  return (
    <WouterRouter base={basePath}>
      <Gate />
    </WouterRouter>
  );
}

export default PrivateBossApp;
