import { useEffect, useState } from "react";
import { Link } from "wouter";
import {
  ArrowLeft,
  BadgeCheck,
  Bot,
  Building2,
  KeyRound,
  LockKeyhole,
  MessageCircle,
  Plane,
  Power,
  Send,
  ShieldCheck,
  WalletCards,
} from "lucide-react";
import { translate, useLocale } from "@/lib/locale";

type OwnerApiSettings = {
  passwordConfigured: boolean;
  pinConfigured: boolean;
  unlocked: boolean;
  credentials: { sie: boolean; whatsapp: boolean; telegram: boolean };
  fraudGuard: {
    sdkInstalled: boolean;
    enabled: boolean;
    masterSwitchEnabled: boolean;
    anomalyOnly: boolean;
    remoteDeliveryStatus: "paused_contract";
    senderKeyStatus: "missing" | "configured_unverified" | "rejected";
    missingSettings: string[];
    invalidSettings: string[];
    ownerEventsStopped: boolean;
  } | null;
};

type TelegramStatus = {
  connected: boolean;
  botUsername: string | null;
  setupPending: boolean;
  cleanupPending: boolean;
};

const comingSoon = [
  { title: "GST / e-invoice", icon: WalletCards, note: "Provider selection and GST workflow are not connected yet." },
  { title: "Airline / travel", icon: Plane, note: "Flight provider and booking permissions are not connected yet." },
  { title: "Twilio calling", icon: MessageCircle, status: "Demo only", note: "Phone and video simulations are available in Owner inbox. Live calls require customer-owned Twilio setup; demo controls do not contact a provider." },
  { title: "Income tax", icon: Building2, note: "No Income Tax API provider has been selected." },
];

async function requestJson<T>(path: string, method = "GET", body?: unknown): Promise<T> {
  const response = await fetch(path, {
    method,
    credentials: "same-origin",
    headers: body === undefined ? undefined : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const result = (await response.json().catch(() => ({}))) as T & { error?: string };
  if (!response.ok) throw new Error(result.error || "The request could not be completed.");
  return result;
}

export function OwnerApiSettingsPage() {
  useLocale();
  const [settings, setSettings] = useState<OwnerApiSettings | null>(null);
  const [telegram, setTelegram] = useState<TelegramStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [password, setPassword] = useState("");
  const [passwordConfirm, setPasswordConfirm] = useState("");
  const [currentPassword, setCurrentPassword] = useState("");
  const [pin, setPin] = useState("");
  const [pinConfirm, setPinConfirm] = useState("");
  const [sieKey, setSieKey] = useState("");
  const [whatsappToken, setWhatsappToken] = useState("");
  const [phoneNumberId, setPhoneNumberId] = useState("");
  const [telegramToken, setTelegramToken] = useState("");
  const [confirmTelegramWebhook, setConfirmTelegramWebhook] = useState(false);

  const refresh = async () => {
    const [ownerSettings, telegramStatus] = await Promise.all([
      requestJson<OwnerApiSettings>("/api/owner/api-settings"),
      requestJson<TelegramStatus>("/api/invoice-followup/telegram/connection"),
    ]);
    setSettings(ownerSettings);
    setTelegram(telegramStatus);
  };

  useEffect(() => {
    let mounted = true;
    void Promise.all([
      requestJson<OwnerApiSettings>("/api/owner/api-settings"),
      requestJson<TelegramStatus>("/api/invoice-followup/telegram/connection"),
    ]).then(([ownerSettings, telegramStatus]) => {
      if (!mounted) return;
      setSettings(ownerSettings);
      setTelegram(telegramStatus);
      setLoading(false);
    }).catch((caught: unknown) => {
      if (!mounted) return;
      setError(caught instanceof Error ? caught.message : "Settings could not be loaded.");
      setLoading(false);
    });
    return () => { mounted = false; };
  }, []);

  const run = async (action: () => Promise<void>, successMessage: string) => {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await action();
      setNotice(successMessage);
      await refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "The request could not be completed.");
    } finally {
      setBusy(false);
    }
  };

  const submitPassword = () => {
    if (password !== passwordConfirm) {
      setError("The new passwords do not match.");
      return;
    }
    void run(async () => {
      await requestJson("/api/owner/api-settings/password", "POST", {
        ...(settings?.passwordConfigured ? { currentPassword } : {}),
        newPassword: password,
      });
      setPassword("");
      setPasswordConfirm("");
      setCurrentPassword("");
      await refresh();
    }, settings?.passwordConfigured ? "API settings password updated." : "API settings password created.");
  };

  const unlock = () => void run(async () => {
    await requestJson("/api/owner/api-settings/unlock", "POST", { password });
    setPassword("");
  }, "Private API settings unlocked for 15 minutes.");

  const savePin = () => {
    if (pin !== pinConfirm) {
      setError("The PIN entries do not match.");
      return;
    }
    void run(async () => {
      await requestJson("/api/owner/api-settings/ai-pin", "PUT", { pin });
      setPin("");
      setPinConfirm("");
    }, "AI activation PIN saved.");
  };

  const saveSIE = () => void run(async () => {
    await requestJson("/api/owner/api-settings/credentials/sie", "PUT", { secret: sieKey });
    setSieKey("");
  }, "Your SIE key was encrypted and saved for this account.");

  const removeCredential = (provider: "sie" | "whatsapp") => {
    const prompt = provider === "sie"
      ? "Emergency shutdown: permanently delete this account's saved SIE key and turn Business AI off now? The app cannot recover the key; you must enter it again and use your AI PIN to turn AI back on."
      : "Remove the saved WhatsApp credentials from this account? Scheduled sends will remain paused until you save credentials again.";
    if (!window.confirm(translate(prompt))) return;
    void run(async () => {
      await requestJson(`/api/owner/api-settings/credentials/${provider}`, "DELETE");
    }, provider === "sie"
      ? "Emergency shutdown complete. The SIE key was deleted and Business AI is off."
      : "WhatsApp credentials removed.");
  };

  const saveWhatsApp = () => void run(async () => {
    await requestJson("/api/owner/api-settings/credentials/whatsapp", "PUT", {
      secret: JSON.stringify({ accessToken: whatsappToken, phoneNumberId }),
    });
    setWhatsappToken("");
    setPhoneNumberId("");
  }, "WhatsApp credentials were encrypted and saved for this account.");

  const connectTelegram = () => void run(async () => {
    await requestJson("/api/invoice-followup/telegram/connection", "PUT", {
      botToken: telegramToken,
      confirmWebhookReplacement: confirmTelegramWebhook,
    });
    setTelegramToken("");
    setConfirmTelegramWebhook(false);
  }, "Telegram bot connected to this app.");

  const lock = () => void run(async () => {
    await requestJson("/api/owner/api-settings/lock", "POST", {});
  }, "Private API settings locked.");

  const setFraudGuardStopped = (stopped: boolean) => {
    void run(async () => {
      await requestJson("/api/owner/api-settings/fraudguard-stop", "PUT", { stopped });
    }, stopped
      ? "Local anomaly monitoring was stopped for this account. SIE AI remains available."
      : "Local anomaly monitoring was resumed for this account.");
  };

  if (loading) {
    return <div className="mx-auto max-w-4xl p-6 text-sm text-[#718077]">Loading private API settings…</div>;
  }

  const fraudGuardAvailable = settings?.fraudGuard?.enabled === true;
  const fraudGuardOn =
    fraudGuardAvailable &&
    settings?.fraudGuard?.masterSwitchEnabled === true &&
    settings?.fraudGuard?.ownerEventsStopped !== true;

  return (
    <div className="page-enter mx-auto max-w-4xl">
      <Link href="/dashboard" className="mb-5 inline-flex items-center gap-2 text-xs font-bold text-[#557268]">
        <ArrowLeft size={14} /> Back to Owner
      </Link>
      <div className="mb-7">
        <p className="font-mono-ui text-[10px] uppercase tracking-[.2em] text-[#d07156]">Owner · private connections</p>
        <h1 className="font-display mt-2 text-3xl font-extrabold tracking-[-.04em]">API settings</h1>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-[#75837a]">Your account’s supported keys are encrypted on the server. Saved values are never sent back to the browser, and this page locks again after 15 minutes.</p>
      </div>
      {error && <div role="alert" className="mb-4 rounded-xl border border-[#e4c5b8] bg-[#fbede5] px-4 py-3 text-sm text-[#a04c3b]">{error}</div>}
      {notice && <div role="status" className="mb-4 rounded-xl border border-[#cddfce] bg-[#edf4eb] px-4 py-3 text-sm text-[#4f7255]">{notice}</div>}

      {!settings?.passwordConfigured ? (
        <section className="rounded-2xl border border-[#e4dfd3] bg-[#fbfaf5] p-5">
          <h2 className="font-display flex items-center gap-2 font-bold"><LockKeyhole size={17} /> Set a separate API settings password</h2>
          <p className="mt-2 text-xs leading-5 text-[#7d897f]">Use at least 12 characters. This is different from your sign-in password and your AI PIN.</p>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <input aria-label="New API settings password" type="password" autoComplete="new-password" minLength={12} value={password} onChange={(event) => setPassword(event.target.value)} placeholder="New password" className="rounded-xl border border-[#ded8cc] bg-white px-3 py-2.5 text-sm" />
            <input aria-label="Confirm API settings password" type="password" autoComplete="new-password" minLength={12} value={passwordConfirm} onChange={(event) => setPasswordConfirm(event.target.value)} placeholder="Confirm password" className="rounded-xl border border-[#ded8cc] bg-white px-3 py-2.5 text-sm" />
          </div>
          <button disabled={busy || password.length < 12 || !passwordConfirm} onClick={submitPassword} className="mt-4 rounded-xl bg-[#286252] px-4 py-2.5 text-xs font-bold text-[#fbf7ec] disabled:opacity-50">{busy ? "Saving…" : "Create API password"}</button>
        </section>
      ) : !settings.unlocked ? (
        <section className="rounded-2xl border border-[#e4dfd3] bg-[#fbfaf5] p-5">
          <h2 className="font-display flex items-center gap-2 font-bold"><LockKeyhole size={17} /> Unlock private API settings</h2>
          <p className="mt-2 text-xs leading-5 text-[#7d897f]">Enter the separate API settings password. Five incorrect attempts temporarily lock access.</p>
          <div className="mt-4 flex flex-col gap-3 sm:flex-row">
            <input aria-label="API settings password" type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") unlock(); }} placeholder="API settings password" className="min-w-0 flex-1 rounded-xl border border-[#ded8cc] bg-white px-3 py-2.5 text-sm" />
            <button disabled={busy || !password} onClick={unlock} className="rounded-xl bg-[#286252] px-4 py-2.5 text-xs font-bold text-[#fbf7ec] disabled:opacity-50">{busy ? "Checking…" : "Unlock"}</button>
          </div>
          <form onSubmit={(event) => { event.preventDefault(); submitPassword(); }} className="mt-5 border-t border-[#ebe7dc] pt-4">
            <p className="text-xs font-bold text-[#53695e]">Change API settings password</p>
            <div className="mt-3 grid gap-3 sm:grid-cols-3">
              <input aria-label="Current API settings password" type="password" autoComplete="current-password" value={currentPassword} onChange={(event) => setCurrentPassword(event.target.value)} placeholder="Current password" className="rounded-xl border border-[#ded8cc] bg-white px-3 py-2.5 text-sm" />
              <input aria-label="New API settings password" type="password" autoComplete="new-password" minLength={12} value={password} onChange={(event) => setPassword(event.target.value)} placeholder="New password" className="rounded-xl border border-[#ded8cc] bg-white px-3 py-2.5 text-sm" />
              <input aria-label="Confirm API settings password" type="password" autoComplete="new-password" minLength={12} value={passwordConfirm} onChange={(event) => setPasswordConfirm(event.target.value)} placeholder="Confirm new password" className="rounded-xl border border-[#ded8cc] bg-white px-3 py-2.5 text-sm" />
            </div>
            <button type="submit" disabled={busy || !currentPassword || password.length < 12 || !passwordConfirm} className="mt-3 rounded-xl border border-[#ded8cc] px-4 py-2.5 text-xs font-bold text-[#557268] disabled:opacity-50">Update password</button>
          </form>
        </section>
      ) : (
        <div className="space-y-5">
          <section className="rounded-2xl border border-[#cddfce] bg-[#edf4eb] p-4">
            <div className="flex flex-wrap items-center justify-between gap-3"><div className="flex items-center gap-2 text-sm font-bold text-[#4f7255]"><ShieldCheck size={18} /> Settings unlocked</div><button onClick={lock} disabled={busy} className="rounded-lg border border-[#c7d7c9] px-3 py-1.5 text-xs font-bold text-[#557268]">Lock now</button></div>
            <p className="mt-2 text-xs leading-5 text-[#6e806f]">Saved values remain encrypted and are shown only as connected/not connected.</p>
          </section>

          <section className="rounded-2xl border border-[#e4dfd3] bg-[#fbfaf5] p-5">
            <div className="flex items-start gap-3"><div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#f5e7dc] text-[#b36549]"><LockKeyhole size={17} /></div><div><h2 className="font-display font-bold">Separate AI activation PIN</h2><p className="mt-1 text-xs leading-5 text-[#839087]">This is not your sign-in or API settings password. You’ll enter it whenever turning AI on.</p></div></div>
            <p className="mt-3 text-xs font-semibold text-[#4b6358]">{settings.pinConfigured ? "AI PIN is set" : "AI PIN is not set"}</p>
            <div className="mt-3 grid gap-3 sm:grid-cols-2"><input aria-label="New AI activation PIN" type="password" inputMode="numeric" autoComplete="new-password" maxLength={8} value={pin} onChange={(event) => setPin(event.target.value.replace(/\D/g, "").slice(0, 8))} placeholder="4–8 digit PIN" className="rounded-xl border border-[#ded8cc] bg-white px-3 py-2.5 text-sm" /><input aria-label="Confirm AI activation PIN" type="password" inputMode="numeric" autoComplete="new-password" maxLength={8} value={pinConfirm} onChange={(event) => setPinConfirm(event.target.value.replace(/\D/g, "").slice(0, 8))} placeholder="Confirm PIN" className="rounded-xl border border-[#ded8cc] bg-white px-3 py-2.5 text-sm" /></div>
            <button onClick={savePin} disabled={busy || pin.length < 4 || pin !== pinConfirm} className="mt-3 rounded-xl bg-[#286252] px-4 py-2.5 text-xs font-bold text-white disabled:opacity-50">Save AI PIN</button>
          </section>

          <section className="rounded-2xl border border-[#e4dfd3] bg-[#fbfaf5] p-5">
            <div className="flex items-start gap-3"><div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#e8eee5] text-[#527667]"><Bot size={17} /></div><div><h2 className="font-display font-bold">Your SIE AI key</h2><p className="mt-1 text-xs leading-5 text-[#839087]">This account uses its own SIE key; the workspace-wide key is not used for your model requests.</p></div></div>
            <p className="mt-3 flex items-center gap-2 text-xs font-semibold text-[#4b6358]">{settings.credentials.sie ? <><BadgeCheck size={15} className="text-[#4f7b5a]" /> Key saved privately</> : "No SIE key saved"}</p>
            <p className="mt-2 text-[11px] leading-5 text-[#7b887e]">Business AI can run only while this account has its SIE key. If the key is missing, the server shuts AI off and blocks AI requests.</p>
            <div className="mt-3 flex flex-col gap-2 sm:flex-row"><input aria-label="SIE API key" type="password" autoComplete="new-password" value={sieKey} onChange={(event) => setSieKey(event.target.value)} placeholder="Enter your SIE API key" className="min-w-0 flex-1 rounded-xl border border-[#ded8cc] bg-white px-3 py-2.5 text-sm" /><button onClick={saveSIE} disabled={busy || sieKey.length < 8} className="rounded-xl bg-[#286252] px-4 py-2.5 text-xs font-bold text-white disabled:opacity-50">Save SIE key</button></div>
            {settings.credentials.sie && <div className="mt-4 rounded-xl border border-[#e4c5b8] bg-[#fbede5] p-4"><div className="flex items-start gap-2"><Power size={16} className="mt-0.5 shrink-0 text-[#a04c3b]" /><p className="text-xs leading-5 text-[#845446]"><strong>Emergency AI shutdown:</strong> delete the SIE key to immediately turn off this account’s AI. The key cannot be recovered from the app; add it again to restore AI access.</p></div><button onClick={() => removeCredential("sie")} disabled={busy} data-testid="button-emergency-delete-sie-key" className="mt-3 inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[#a84339] px-4 py-2.5 text-xs font-bold text-white hover:bg-[#8f352e] disabled:opacity-50">{busy ? "Working…" : "Delete SIE key and shut AI off"}</button></div>}
          </section>

          <section className="rounded-2xl border border-[#e4dfd3] bg-[#fbfaf5] p-5">
            <div className="flex items-start gap-3"><div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#f5e7dc] text-[#b36549]"><MessageCircle size={17} /></div><div><h2 className="font-display font-bold">WhatsApp Cloud API</h2><p className="mt-1 text-xs leading-5 text-[#839087]">Save your Meta access token and phone-number ID. The webhook signature and verification token still require the app owner’s Meta setup.</p></div></div>
            <p className="mt-3 text-xs font-semibold text-[#4b6358]">{settings.credentials.whatsapp ? "Credentials saved privately" : "Not configured"}</p>
            <div className="mt-3 grid gap-3 sm:grid-cols-2"><input aria-label="WhatsApp access token" type="password" autoComplete="new-password" value={whatsappToken} onChange={(event) => setWhatsappToken(event.target.value)} placeholder="Meta access token" className="rounded-xl border border-[#ded8cc] bg-white px-3 py-2.5 text-sm" /><input aria-label="WhatsApp phone number ID" value={phoneNumberId} onChange={(event) => setPhoneNumberId(event.target.value)} placeholder="Phone number ID" className="rounded-xl border border-[#ded8cc] bg-white px-3 py-2.5 text-sm" /></div>
            <button onClick={saveWhatsApp} disabled={busy || whatsappToken.length < 8 || !phoneNumberId.trim()} className="mt-3 rounded-xl bg-[#286252] px-4 py-2.5 text-xs font-bold text-white disabled:opacity-50">Save WhatsApp credentials</button>
            {settings.credentials.whatsapp && <button onClick={() => removeCredential("whatsapp")} disabled={busy} className="ml-4 mt-3 text-xs font-bold text-[#ae4036] underline underline-offset-2">Remove WhatsApp credentials</button>}
          </section>

          <section className="rounded-2xl border border-[#e4dfd3] bg-[#fbfaf5] p-5">
            <div className="flex items-start gap-3"><div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#e8eee5] text-[#527667]"><Send size={17} /></div><div><h2 className="font-display font-bold">Telegram bot</h2><p className="mt-1 text-xs leading-5 text-[#839087]">Connect a bot you control. Connecting replaces its current webhook with this app’s webhook.</p></div></div>
            <p className="mt-3 text-xs font-semibold text-[#4b6358]">{telegram?.connected ? `Connected${telegram.botUsername ? ` · @${telegram.botUsername}` : ""}` : telegram?.setupPending ? "Setup pending" : telegram?.cleanupPending ? "Removal needs retry" : "Not connected"}</p>
            {!telegram?.connected && <><input aria-label="Telegram bot token" type="password" autoComplete="new-password" value={telegramToken} onChange={(event) => setTelegramToken(event.target.value)} placeholder="Paste Telegram bot token" className="mt-3 w-full rounded-xl border border-[#ded8cc] bg-white px-3 py-2.5 text-sm" /><label className="mt-3 flex items-start gap-2 text-xs leading-5 text-[#66776c]"><input type="checkbox" checked={confirmTelegramWebhook} onChange={(event) => setConfirmTelegramWebhook(event.target.checked)} className="mt-1" />I understand this replaces the bot’s current webhook.</label><button onClick={connectTelegram} disabled={busy || telegramToken.length < 20 || !confirmTelegramWebhook} className="mt-3 rounded-xl bg-[#286252] px-4 py-2.5 text-xs font-bold text-white disabled:opacity-50">Verify and connect bot</button></>}
            {telegram?.connected && <p className="mt-3 text-xs text-[#839087]">Disconnect from Marketing → Social inquiries. The bot token is encrypted for owner-approved webhook cleanup.</p>}
          </section>

          <section data-testid="bifrost-setup-panel" className="rounded-2xl border border-[#e4dfd3] bg-[#fbfaf5] p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#f5e7dc] text-[#b36549]"><KeyRound size={17} /></div>
                <div>
                  <h2 className="font-display font-bold">Bifrost model gateway</h2>
                  <p className="mt-1 text-xs leading-5 text-[#839087]">The uploaded package is the FraudGuard telemetry SDK, not a Bifrost model-provider SDK. Bifrost is still separate and not connected to this app.</p>
                </div>
              </div>
              <span className="rounded-full bg-[#f4e3d8] px-2.5 py-1 text-[9px] font-bold uppercase tracking-wide text-[#a45d42]">Separate setup needed</span>
            </div>
            <div className="mt-4 rounded-xl border border-[#e4dfd3] bg-white p-4">
              <h3 className="text-xs font-bold text-[#53695e]">Safe setup path</h3>
              <ol className="mt-2 list-decimal space-y-1 pl-4 text-[11px] leading-5 text-[#75837a]">
                <li>Use Bifrost’s own SDK/package and official configuration names; do not reuse the FraudGuard event SDK for model calls.</li>
                <li>Install and call the SDK only from the API server, never from browser code.</li>
                <li>Enter any shared Bifrost credential directly in Replit Secrets once. This page should show readiness only, never store or reveal the saved value.</li>
              </ol>
              <p className="mt-3 text-[11px] leading-5 text-[#845446]">The app’s existing owner-key vault is for each business’s own credentials. A shared server key belongs in Replit Secrets, not in that per-owner vault. Do not paste keys into chat or send them to me.</p>
            </div>
          </section>

          <section data-testid="fraudguard-setup-panel" className="rounded-2xl border border-[#e4dfd3] bg-[#fbfaf5] p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#e8eee5] text-[#527667]"><ShieldCheck size={17} /></div>
                <div>
                  <h2 className="font-display font-bold">FraudGuard anomaly monitoring</h2>
                  <p className="mt-1 text-xs leading-5 text-[#839087]">When both switches are on, the app stores per-owner five-minute call and provider-reported token totals. It does not store prompts, responses, or individual call payloads.</p>
                </div>
              </div>
              <span className={`rounded-full px-2.5 py-1 text-[9px] font-bold uppercase tracking-wide ${settings.fraudGuard?.enabled ? "bg-[#e2efe2] text-[#4f7255]" : "bg-[#f4e3d8] text-[#a45d42]"}`}>
                {settings.fraudGuard?.enabled ? "Local only · key unverified" : "Disconnected"}
              </span>
            </div>

            <div className="mt-4 rounded-xl border border-[#e4c5b8] bg-[#fbede5] p-4">
              <p className="text-xs font-bold text-[#845446]">Server configuration status</p>
              {!settings.fraudGuard?.masterSwitchEnabled && (
                <p className="mt-1 text-xs leading-5 text-[#845446]">The global switch is off. SIE runs directly with no FraudGuard database lookup, event construction, SDK import, rate-limit check, or HTTP request. Keep it off until the receiver supports anomaly summaries and its multi-business setup is confirmed.</p>
              )}
              {settings.fraudGuard?.senderKeyStatus === "rejected" && (
                <p className="mt-1 text-xs leading-5 text-[#845446]">The receiver rejected the sender authorization with HTTP 401/403. FraudGuard has been paused for this server process. Correct the sender key before restarting; this page does not send a test event.</p>
              )}
              {settings.fraudGuard?.enabled && (
                <p className="mt-1 text-xs leading-5 text-[#845446]">The required settings are present; the sender key is configured but unverified. The current pushed receiver accepts the Ai-Money-Maker source label, but its event handler has no aggregate-anomaly fields. Therefore remote delivery is paused and this app sends no FraudGuard event.</p>
              )}
              {settings.fraudGuard?.invalidSettings.length ? (
                <p className="mt-1 text-xs leading-5 text-[#845446]">Check these server settings in Replit Secrets: {settings.fraudGuard.invalidSettings.join(", ")}. Values are never shown here.</p>
              ) : settings.fraudGuard?.missingSettings.length ? (
                <p className="mt-1 text-xs leading-5 text-[#845446]">Add the missing settings in Replit Secrets: {settings.fraudGuard.missingSettings.join(", ")}. Values are never shown here.</p>
              ) : null}
            </div>

            <div className={`mt-4 rounded-xl border p-4 ${fraudGuardOn ? "border-[#cddfce] bg-[#edf4eb]" : "border-[#e4c5b8] bg-[#fbede5]"}`}>
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="text-xs font-bold text-[#53695e]">
                    {fraudGuardOn ? "Local anomaly monitoring is on" : "Local anomaly monitoring is off"}
                  </p>
                  <p className="mt-1 max-w-xl text-[11px] leading-5 text-[#75837a]">
                    SIE always runs directly. When monitoring is enabled, aggregation happens asynchronously after the SIE result; owner-stop changes, database errors, and monitoring failures cannot change or delay that result. No remote event is sent while the receiver contract is missing anomaly-summary fields.
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  onClick={() => setFraudGuardStopped(fraudGuardOn)}
                  disabled={busy || !fraudGuardAvailable}
                  aria-checked={fraudGuardOn}
                  aria-label="Local anomaly monitoring for this account"
                  data-testid="button-fraudguard-owner-hard-stop"
                  className={`inline-flex min-h-11 shrink-0 items-center gap-2 rounded-full px-4 py-2.5 text-xs font-bold text-white disabled:cursor-not-allowed disabled:opacity-50 ${fraudGuardOn ? "bg-[#286252] hover:bg-[#1f4e43]" : "bg-[#a84339] hover:bg-[#8f352e]"}`}
                >
                  <span className={`h-2.5 w-2.5 rounded-full ${fraudGuardOn ? "bg-[#a8e2ae]" : "bg-[#ffd0c7]"}`} />
                  {busy ? "Working…" : fraudGuardOn ? "On · turn off" : "Off"}
                </button>
              </div>
            </div>

            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <div className="rounded-xl border border-[#e5e0d4] bg-white p-4">
                <h3 className="text-xs font-bold text-[#53695e]">What is already in the app</h3>
                <ol className="mt-2 list-decimal space-y-1 pl-4 text-[11px] leading-5 text-[#75837a]">
                  <li>Only five-minute owner-level aggregates are stored: call count and SIE-reported input/output token totals. No prompts, responses, or per-call rows are stored.</li>
                  <li>A call-volume signal needs at least 5 calls in 5 minutes and at least 3× the median of the owner’s prior active windows from the last 7 days.</li>
                  <li>A token-volume signal needs at least 10,000 reported tokens in 5 minutes and at least 3× that owner’s prior active-window median. Missing usage is not estimated.</li>
                  <li>Only anomaly windows are marked as alerts, with repeat alerts suppressed for 15 minutes. The baseline window data expires after 30 days.</li>
                  <li>The global gate, required secrets, owner stop, and sender rejection are checked before aggregation. When the global gate is off, SIE bypasses the monitor entirely.</li>
                  <li>The telemetry SDK remains installed but is not loaded or called by the SIE path. No remote anomaly event is sent until the receiver accepts an explicit aggregate-summary contract.</li>
                  <li>This app has no Tavily call path; the SDK's optional Tavily hook is not active.</li>
                  <li>The future sender still needs the existing 2-second guard, 3-second timeout, 10-event IST-day cap, and 15-attempt hard stop. Those delivery limits are currently dormant because no events are sent.</li>
                </ol>
              </div>
              <div className="rounded-xl border border-[#e5e0d4] bg-white p-4">
                <h3 className="text-xs font-bold text-[#53695e]">Replit Secrets needed</h3>
                <ul className="mt-2 space-y-1 text-[11px] leading-5 text-[#75837a]">
                  <li><code className="break-all rounded bg-[#f3f1e8] px-1">FRAUDGUARD_ENABLED</code> — must be exactly <code>true</code> to permit local anomaly aggregation; unset or any other value bypasses monitoring entirely. It does not enable remote delivery.</li>
                  <li><code className="break-all rounded bg-[#f3f1e8] px-1">FRAUDGUARD_RECEIVER_URL</code> — HTTPS receiver URL; origin or <code>/api/v2/events</code> or <code>/api/events</code>.</li>
                  <li><code className="break-all rounded bg-[#f3f1e8] px-1">FRAUDGUARD_CLIENT_KEY</code> — sender key from FraudGuard Sender setup, not its admin token; presence does not prove validity.</li>
                  <li><code className="break-all rounded bg-[#f3f1e8] px-1">FRAUDGUARD_PROFILE_HMAC_KEY</code> — separate random secret of at least 32 bytes.</li>
                </ul>
              </div>
            </div>

            <div className="mt-4 rounded-xl border border-[#e4dfd3] bg-[#f3f1e8] p-4">
              <p className="text-xs font-bold text-[#53695e]">Multi-business safety check</p>
              <p className="mt-1 text-[11px] leading-5 text-[#75837a]">The supplied setup guide says the receiver currently issues one trial sender key and is not set up for multiple companies. Confirm this receiver is permitted to analyze metadata across your app's business accounts before setting the shared sender key. Add the three shared FraudGuard settings through Replit Secrets, not these owner-specific fields. Keep each owner's SIE key in its field above; never send provider keys to FraudGuard.</p>
            </div>
          </section>

            <section className="rounded-2xl border border-dashed border-[#d9d3c6] bg-[#f3f1e8] p-5"><h2 className="font-display font-bold">Other provider APIs</h2><p className="mt-1 text-xs leading-5 text-[#839087]">These live provider connections are not active yet. Demo controls do not contact providers.</p><div className="mt-4 grid gap-3 sm:grid-cols-2">{comingSoon.map(({ title, icon: Icon, note, status }) => <div key={title} className="rounded-xl border border-[#e5e0d4] bg-[#fbfaf5] p-4"><div className="flex items-center justify-between gap-2"><span className="flex items-center gap-2 text-xs font-bold text-[#53695e]"><Icon size={15} />{title}</span><span className="rounded-full bg-[#f4e3d8] px-2.5 py-1 text-[9px] font-bold uppercase tracking-wide text-[#a45d42]">{status ?? "Coming soon"}</span></div><p className="mt-2 text-[10px] leading-4 text-[#849087]">{note}</p></div>)}</div></section>
        </div>
      )}
    </div>
  );
}
