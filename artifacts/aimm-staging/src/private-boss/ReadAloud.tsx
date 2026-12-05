import { useEffect, useState } from "react";
import { Square, Volume2 } from "lucide-react";
import { btnGhost } from "./ui";

/** User-clicked browser read-aloud. Never autoplays; not a phone call. */
export function ReadAloud({ text, id }: { text: string; id: string }) {
  const supported = typeof window !== "undefined" && "speechSynthesis" in window;
  const [on, setOn] = useState(false);
  useEffect(() => () => { if (on) window.speechSynthesis.cancel(); }, [on]);
  if (!supported) return null;
  const start = () => {
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text.slice(0, 4000));
    u.lang = "en-IN"; u.onend = () => setOn(false); u.onerror = () => setOn(false);
    setOn(true); window.speechSynthesis.speak(u);
  };
  return (
    <button type="button" data-testid={`button-read-${id}`} title="Reads on this device only. Not a phone call." className={btnGhost}
      onClick={() => { if (on) { window.speechSynthesis.cancel(); setOn(false); } else start(); }}>
      {on ? <><Square className="h-3.5 w-3.5" />Stop reading</> : <><Volume2 className="h-3.5 w-3.5" />Read aloud here</>}
    </button>
  );
}
