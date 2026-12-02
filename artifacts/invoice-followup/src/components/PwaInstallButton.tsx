import { useEffect, useState } from 'react';
import { Download } from 'lucide-react';

type InstallChoice = {
  outcome: 'accepted' | 'dismissed';
  platform: string;
};

type InstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<InstallChoice>;
};

function isInstalledDisplayMode() {
  if (typeof window === 'undefined') return false;
  const iosNavigator = navigator as Navigator & { standalone?: boolean };
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    iosNavigator.standalone === true
  );
}

export function PwaInstallButton() {
  const [installed, setInstalled] = useState(isInstalledDisplayMode);
  const [installPrompt, setInstallPrompt] = useState<InstallPromptEvent | null>(
    null,
  );
  const [showInstructions, setShowInstructions] = useState(false);

  useEffect(() => {
    const handleInstallPrompt = (event: Event) => {
      event.preventDefault();
      setInstallPrompt(event as InstallPromptEvent);
      setShowInstructions(false);
    };
    const handleInstalled = () => {
      setInstalled(true);
      setInstallPrompt(null);
    };
    const displayMode = window.matchMedia('(display-mode: standalone)');
    const handleDisplayModeChange = () => {
      if (displayMode.matches) handleInstalled();
    };

    window.addEventListener(
      'beforeinstallprompt',
      handleInstallPrompt as EventListener,
    );
    window.addEventListener('appinstalled', handleInstalled);
    displayMode.addEventListener('change', handleDisplayModeChange);

    return () => {
      window.removeEventListener(
        'beforeinstallprompt',
        handleInstallPrompt as EventListener,
      );
      window.removeEventListener('appinstalled', handleInstalled);
      displayMode.removeEventListener('change', handleDisplayModeChange);
    };
  }, []);

  const install = async () => {
    if (!installPrompt) {
      setShowInstructions(true);
      return;
    }

    try {
      await installPrompt.prompt();
      const choice = await installPrompt.userChoice;
      if (choice.outcome === 'accepted') setInstalled(true);
      else setShowInstructions(true);
    } catch (error) {
      console.error('Ai Money Maker installation prompt failed', error);
      setShowInstructions(true);
    } finally {
      setInstallPrompt(null);
    }
  };

  if (installed) return null;

  return (
    <>
      <button
        type="button"
        className="pwa-install-tab"
        onClick={install}
        aria-label="Install Ai Money Maker"
        title="Install Ai Money Maker"
        data-testid="button-install-app"
      >
        <Download size={16} strokeWidth={2.5} aria-hidden="true" />
        <span>Install</span>
      </button>
      {showInstructions && (
        <div className="pwa-install-hint" role="status">
          <p>Open your browser menu and choose “Install app” or “Add to Home Screen.”</p>
          <button
            type="button"
            onClick={() => setShowInstructions(false)}
            aria-label="Close install instructions"
          >
            ×
          </button>
        </div>
      )}
    </>
  );
}
