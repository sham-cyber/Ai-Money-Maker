import { useEffect, useState } from "react";
import { getGetInvoiceFollowupCallReadinessQueryKey, useGetInvoiceFollowupCallReadiness } from "@workspace/api-client-react";
import { Camera, CameraOff, Mic, MicOff, Phone, PhoneOff, Radio, Volume2, VolumeX } from "lucide-react";
import { useLocale } from "@/lib/locale";

type CallMode = "voice" | "video";
type CallState = "idle" | "connected" | "ended";

type CallExperiencePanelProps = {
  contactName: string;
  phone?: string;
};

export function CallExperiencePanel({ contactName, phone }: CallExperiencePanelProps) {
  useLocale();
  const [mode, setMode] = useState<CallMode>("voice");
  const [callState, setCallState] = useState<CallState>("idle");
  const [number, setNumber] = useState(phone ?? "");
  const [muted, setMuted] = useState(false);
  const [speaker, setSpeaker] = useState(false);
  const [cameraOn, setCameraOn] = useState(true);
  const readinessQuery = useGetInvoiceFollowupCallReadiness({
    query: { queryKey: getGetInvoiceFollowupCallReadinessQueryKey() },
  });
  const readiness = readinessQuery.data;
  const realCallReady = Boolean(readiness?.metaConfigured && readiness.mediaConfigured && readiness.voiceConfigured);

  useEffect(() => {
    setNumber(phone ?? "");
    setCallState("idle");
    setMuted(false);
    setSpeaker(false);
    setCameraOn(true);
  }, [contactName, phone]);

  const startDemo = () => {
    if (!number.trim()) return;
    setCallState("connected");
  };

  const endDemo = () => setCallState("ended");

  return (
    <section className="oi-call-panel" aria-label="Call demo">
      <style>{`
        .oi-view-switch{display:inline-flex;align-items:center;gap:3px;border:1px solid #39473e;border-radius:11px;background:#111814;padding:3px}
        .oi-view-switch button{display:inline-flex;min-height:30px;align-items:center;gap:6px;border:0;border-radius:8px;background:transparent;padding:0 9px;color:#9eaca2;font:inherit;font-size:10px;font-weight:750;cursor:pointer}
        .oi-view-switch button[aria-selected=true]{background:#2b3d31;color:#a7e8b7;box-shadow:inset 0 0 0 1px #46694d}
        .oi-view-switch button:focus-visible,.oi-call-panel button:focus-visible,.oi-call-panel input:focus-visible{outline:2px solid #75d99a;outline-offset:2px}
        .oi-call-panel{min-height:0;flex:1;overflow:auto;padding:clamp(16px,3vw,30px);background:radial-gradient(ellipse at 80% 0%,#27352b 0%,transparent 42%),#111814}
        .oi-call-demo-banner{position:sticky;top:0;z-index:2;display:flex;align-items:center;gap:9px;border:1px solid #796246;border-radius:11px;background:#362e22;padding:10px 13px;color:#f0d59d;font-size:10px;font-weight:760;box-shadow:0 8px 20px #0b110d55}
        .oi-call-demo-banner svg{flex:none}.oi-call-heading{display:flex;align-items:flex-start;justify-content:space-between;gap:15px;margin:24px 0 20px}
        .oi-call-eyebrow{margin:0;color:#86c99a;font-size:9px;font-weight:800;letter-spacing:.14em;text-transform:uppercase}
        .oi-call-heading h2{margin:6px 0 5px;font-size:22px;letter-spacing:-.04em}.oi-call-heading p:last-child{margin:0;color:#9aa99f;font-size:11px;line-height:1.5}
        .oi-call-status{display:inline-flex;flex:none;align-items:center;gap:7px;border:1px solid #424d45;border-radius:999px;background:#202923;padding:7px 10px;color:#b5c2b8;font-size:9px;font-weight:750}
        .oi-call-status span{width:7px;height:7px;border-radius:50%;background:#929e94}.oi-call-status.is-active{border-color:#3b7450;background:#1d3a28;color:#a8e6b4}.oi-call-status.is-active span{background:#55d47c}
        .oi-call-grid{display:grid;grid-template-columns:minmax(220px,.85fr) minmax(0,1.15fr);gap:15px}
        .oi-call-stage,.oi-call-controls{border:1px solid #354139;border-radius:16px;background:#19221d;padding:20px}
        .oi-call-stage{display:flex;min-height:340px;flex-direction:column;align-items:center;justify-content:center;text-align:center;background:radial-gradient(circle at 50% 42%,#283a2e,transparent 53%),#18211d}
        .oi-call-orbit{position:relative;display:grid;width:132px;height:132px;place-items:center;margin-bottom:20px;border:1px solid #41634a;border-radius:50%;background:#202f25}
        .oi-call-orbit-ring{position:absolute;inset:-10px;border:1px solid #395541;border-radius:50%;opacity:.7}.oi-call-orbit.is-video{border-color:#607a65;background:#29352c}
        .oi-call-initials{display:grid;width:80px;height:80px;place-items:center;border:1px solid #66856a;border-radius:28px;background:#34503a;color:#dcf3df;font-size:24px;font-weight:800;letter-spacing:-.04em}
        .oi-call-stage strong{font-size:15px}.oi-call-stage-caption,.oi-call-number{margin-top:5px;color:#a5b3a8;font-size:10px}
        .oi-call-number{color:#d4ded6;font-family:var(--app-font-mono);font-size:10px}.oi-call-connected{margin-top:14px;border-radius:999px;background:#1d3a28;padding:6px 9px;color:#a3e2b0;font-size:9px;font-weight:700}
        .oi-call-controls{display:flex;flex-direction:column;align-items:stretch}.oi-call-mode-label,.oi-call-input-label{margin-bottom:8px;color:#c6d1c8;font-size:10px;font-weight:750}
        .oi-call-mode-switch{display:grid;grid-template-columns:1fr 1fr;gap:5px;border:1px solid #334038;border-radius:11px;background:#131a16;padding:4px}
        .oi-call-mode-switch button,.oi-call-quick-controls button{display:inline-flex;min-height:38px;align-items:center;justify-content:center;gap:7px;border:1px solid transparent;border-radius:8px;background:transparent;padding:0 8px;color:#a9b6ac;font:inherit;font-size:10px;font-weight:700;cursor:pointer}
        .oi-call-mode-switch button[aria-pressed=true]{border-color:#46694d;background:#2a3d30;color:#c1edc9}
        .oi-call-input-label{margin-top:19px}.oi-call-number-input{display:flex;gap:7px}
        .oi-call-number-input input{min-width:0;min-height:40px;flex:1;border:1px solid #3a473f;border-radius:10px;background:#111814;padding:0 11px;color:#edf4ef;font:inherit;font-size:11px}
        .oi-call-number-input button{border:1px solid #4a5a4e;border-radius:9px;background:#222d26;padding:0 10px;color:#c9d8cc;font:inherit;font-size:9px;font-weight:700;cursor:pointer}
        .oi-call-number-input button:disabled{opacity:.5;cursor:default}.oi-call-help{margin:6px 0 16px;color:#829187;font-size:9px;line-height:1.45}
        .oi-call-start,.oi-call-end{display:flex;min-height:43px;align-items:center;justify-content:center;gap:8px;border:1px solid #388454;border-radius:11px;background:#216b40;color:#effbf1;font:inherit;font-size:11px;font-weight:800;cursor:pointer}
        .oi-call-start:hover{background:#2a8050}.oi-call-start:disabled{opacity:.45;cursor:not-allowed}.oi-call-end{border-color:#894c4a;background:#853f3b}.oi-call-end:hover{background:#9b4b46}
        .oi-call-quick-controls{display:flex;flex-wrap:wrap;justify-content:center;gap:5px;margin-bottom:12px}
        .oi-call-quick-controls button{border-color:#3b4940;background:#222d26}.oi-call-quick-controls button[aria-pressed=true]{border-color:#7c6b47;background:#3a3324;color:#f0d59d}
        .oi-call-readiness{display:flex;align-items:flex-start;gap:10px;margin-top:18px;border:1px solid #5e4d3b;border-radius:11px;background:#2d281f;padding:11px}
        .oi-call-readiness-dot{width:8px;height:8px;flex:none;margin-top:3px;border-radius:50%;background:#e0b96c}
        .oi-call-readiness div{display:grid;gap:4px}.oi-call-readiness strong{color:#e9d5a6;font-size:10px}.oi-call-readiness span:last-child{color:#b8aa8e;font-size:9px;line-height:1.5}
        @media(max-width:680px){.oi-call-grid{grid-template-columns:1fr}.oi-call-stage{min-height:220px;padding:16px}.oi-call-orbit{width:105px;height:105px}.oi-call-initials{width:66px;height:66px;border-radius:23px}.oi-call-heading{flex-direction:column}.oi-call-panel{padding:14px}.oi-call-number-input{flex-direction:column}.oi-call-number-input button{min-height:36px}}
      `}</style>
      <div className="oi-call-demo-banner" role="note">
        <Radio size={14} aria-hidden="true" />
        <span>Demo simulation — no call or video is connected</span>
      </div>

      <div className="oi-call-heading">
        <div>
          <p className="oi-call-eyebrow">Twilio call demo · SaaS preview</p>
          <h2>Call {contactName}</h2>
          <p>Try the controls in a local-only demo. No device or network access is used.</p>
        </div>
        <span className={`oi-call-status ${callState === "connected" ? "is-active" : ""}`} aria-live="polite">
          <span aria-hidden="true" />
          {callState === "connected" ? "Demo active" : callState === "ended" ? "Demo ended" : "Ready for demo"}
        </span>
      </div>

      <div className="oi-call-grid">
        <div className="oi-call-stage">
          <div className={`oi-call-orbit ${mode === "video" ? "is-video" : ""}`}>
            <span className="oi-call-orbit-ring" />
            <span className="oi-call-initials" aria-hidden="true">{contactName.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join("").toUpperCase()}</span>
          </div>
          <strong>{contactName}</strong>
          <span className="oi-call-stage-caption">
            {mode === "video" ? cameraOn ? "Browser video demo" : "Camera paused in demo" : "Phone audio demo"}
          </span>
          <span className="oi-call-number">{number.trim() || "Add a number to begin"}</span>
          {callState === "connected" && <span className="oi-call-connected" role="status">Local demo session active</span>}
        </div>

        <div className="oi-call-controls">
          <div className="oi-call-mode-label">Choose a demo</div>
          <div className="oi-call-mode-switch" role="group" aria-label="Call demo type">
            <button type="button" aria-pressed={mode === "voice"} onClick={() => setMode("voice")} data-testid="button-call-mode-voice">
              <Phone size={15} /> Twilio Voice
            </button>
            <button type="button" aria-pressed={mode === "video"} onClick={() => setMode("video")} data-testid="button-call-mode-video">
              <Camera size={15} /> Twilio Video
            </button>
          </div>

          <label className="oi-call-input-label" htmlFor="oi-call-number">Demo number</label>
          <div className="oi-call-number-input">
            <input id="oi-call-number" type="tel" inputMode="tel" autoComplete="tel" value={number} onChange={(event) => setNumber(event.target.value)} placeholder="Enter a phone number" aria-describedby="oi-call-number-help" data-testid="input-demo-call-number" />
            {phone && <button type="button" onClick={() => setNumber(phone)} disabled={number === phone}>Use manager number</button>}
          </div>
          <p id="oi-call-number-help" className="oi-call-help">This number is displayed for the demo only. No dialing occurs.</p>

          {callState === "connected" ? (
            <>
              <div className="oi-call-quick-controls" role="group" aria-label="Local demo controls">
                <button type="button" aria-pressed={muted} onClick={() => setMuted((value) => !value)} data-testid="button-demo-mute">
                  {muted ? <MicOff size={16} /> : <Mic size={16} />}{muted ? "Muted" : "Mute"}
                </button>
                <button type="button" aria-pressed={speaker} onClick={() => setSpeaker((value) => !value)} data-testid="button-demo-speaker">
                  {speaker ? <Volume2 size={16} /> : <VolumeX size={16} />}{speaker ? "Speaker on" : "Speaker off"}
                </button>
                {mode === "video" && <button type="button" aria-pressed={!cameraOn} onClick={() => setCameraOn((value) => !value)} data-testid="button-demo-camera">
                  {cameraOn ? <Camera size={16} /> : <CameraOff size={16} />}{cameraOn ? "Camera on" : "Camera off"}
                </button>}
              </div>
              <button type="button" className="oi-call-end" onClick={endDemo} data-testid="button-end-demo-call"><PhoneOff size={16} />End demo</button>
            </>
          ) : (
            <button type="button" className="oi-call-start" onClick={startDemo} disabled={!number.trim()} data-testid="button-start-demo-call">
              {mode === "voice" ? <Phone size={16} /> : <Camera size={16} />}
              {callState === "ended" ? "Start demo again" : `Start ${mode === "voice" ? "phone" : "video"} demo`}
            </button>
          )}
          <div className="oi-call-readiness" data-testid="status-real-call-readiness">
            <span className="oi-call-readiness-dot" />
            <div>
               <strong>Live Twilio calls unavailable</strong>
               <span>{readinessQuery.isLoading ? "Checking provider readiness…" : readinessQuery.isError ? "Provider readiness could not be checked." : realCallReady ? "Provider gates report ready, but live Twilio calling is not connected in this inbox." : "Each SaaS customer can configure a provider later. These demos never contact Twilio."}</span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

export default CallExperiencePanel;
