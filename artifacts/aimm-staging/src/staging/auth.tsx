// STAGING ONLY: local test-session shim that mimics the subset of the Clerk API
// used by the copied Ai Money Maker UI. It never contacts any auth service,
// never collects credentials, and never produces tokens usable against Main.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { FlaskConical, ShieldAlert } from 'lucide-react';

const STORAGE_KEY = 'aimm-staging::test-session::v1';
const basePath = import.meta.env.BASE_URL.replace(/\/$/, '');

export type StagingUser = {
  id: string;
  firstName: string;
  lastName: string;
  fullName: string;
  primaryEmailAddress: { emailAddress: string };
};

export const STAGING_OWNER: StagingUser = {
  id: 'staging-owner',
  firstName: 'Staging',
  lastName: 'Owner',
  fullName: 'Staging Owner (test data)',
  primaryEmailAddress: { emailAddress: 'staging-owner@test.invalid' },
};

type Listener = (state: { user: StagingUser | null }) => void;
type Ctx = {
  signedIn: boolean;
  enter: () => void;
  signOut: (opts?: { redirectUrl?: string }) => Promise<void>;
  addListener: (listener: Listener) => () => void;
  navigate: (to: string) => void;
};

const SessionContext = createContext<Ctx | null>(null);

const readSession = () => {
  try { return sessionStorage.getItem(STORAGE_KEY) === 'signed-in'; } catch { return false; }
};

export function ClerkProvider({ children, routerPush }: { children: ReactNode; routerPush?: (to: string) => void; [key: string]: unknown }) {
  const [signedIn, setSignedIn] = useState(readSession);
  const listeners = useRef(new Set<Listener>());
  const pushRef = useRef(routerPush);
  pushRef.current = routerPush;

  useEffect(() => {
    const user = signedIn ? STAGING_OWNER : null;
    listeners.current.forEach((l) => l({ user }));
  }, [signedIn]);

  const navigate = useCallback((to: string) => {
    if (pushRef.current) pushRef.current(to);
    else window.history.pushState(null, '', to);
  }, []);

  const enter = useCallback(() => {
    try { sessionStorage.setItem(STORAGE_KEY, 'signed-in'); } catch { /* ignore */ }
    setSignedIn(true);
  }, []);

  const signOut = useCallback(async (opts?: { redirectUrl?: string }) => {
    try { sessionStorage.removeItem(STORAGE_KEY); } catch { /* ignore */ }
    setSignedIn(false);
    navigate(opts?.redirectUrl || `${basePath}/`);
  }, [navigate]);

  const addListener = useCallback((listener: Listener) => {
    listeners.current.add(listener);
    listener({ user: readSession() ? STAGING_OWNER : null });
    return () => { listeners.current.delete(listener); };
  }, []);

  const value = useMemo(() => ({ signedIn, enter, signOut, addListener, navigate }), [signedIn, enter, signOut, addListener, navigate]);
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

function useSession() {
  const ctx = useContext(SessionContext);
  if (!ctx) throw new Error('Staging session shim used outside ClerkProvider');
  return ctx;
}

export function Show({ when, children }: { when: 'signed-in' | 'signed-out'; children: ReactNode }) {
  const { signedIn } = useSession();
  return (when === 'signed-in') === signedIn ? <>{children}</> : null;
}

export function useUser() {
  const { signedIn } = useSession();
  return { isLoaded: true, isSignedIn: signedIn, user: signedIn ? STAGING_OWNER : null };
}

export function useClerk() {
  const { signOut, addListener } = useSession();
  return { signOut, addListener };
}

function StagingSessionCard({ mode, forceRedirectUrl }: { mode: 'in' | 'up'; forceRedirectUrl?: string }) {
  const { enter, navigate } = useSession();
  const go = () => {
    enter();
    navigate(forceRedirectUrl || `${basePath}/dashboard`);
  };
  return <div className="w-[440px] max-w-full overflow-hidden rounded-2xl border-2 border-dashed border-[#d9863a] bg-[#fbfaf5] p-7 shadow-xl" data-testid={`card-staging-session-${mode}`}>
    <div className="flex items-center gap-2 text-[#b2621f]"><FlaskConical size={18} /><span className="font-mono-ui text-[10px] font-bold uppercase tracking-[.2em]">Staging test session</span></div>
    <h2 className="font-display mt-3 text-xl font-extrabold text-[#213d36]">Enter as the synthetic staging owner</h2>
    <p className="mt-2 text-sm leading-6 text-[#697a73]">This is not a real sign-in. No email, password or code is collected, and no auth service is contacted. You will act as <span className="font-mono-ui text-xs font-semibold text-[#213d36]">staging-owner</span> against test data only.</p>
    <div className="mt-4 flex items-start gap-2 rounded-xl bg-[#fbeedd] px-3 py-2.5 text-xs leading-5 text-[#8a4f1c]"><ShieldAlert size={15} className="mt-0.5 shrink-0" />This session lives only in this browser tab and grants no access to the live Ai Money Maker.</div>
    <button type="button" onClick={go} data-testid="button-enter-staging-session" className="mt-5 w-full rounded-xl bg-[#286252] px-4 py-3 text-sm font-bold text-[#fbf7ec] hover:bg-[#1e5144]">Enter staging test session</button>
  </div>;
}

export function SignIn(props: { forceRedirectUrl?: string; [key: string]: unknown }) {
  return <StagingSessionCard mode="in" forceRedirectUrl={props.forceRedirectUrl} />;
}

export function SignUp(props: { forceRedirectUrl?: string; [key: string]: unknown }) {
  return <StagingSessionCard mode="up" forceRedirectUrl={props.forceRedirectUrl} />;
}
