import { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Download, RefreshCw, WifiOff, X } from 'lucide-react';
import { useRegisterSW } from 'virtual:pwa-register/react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

const INSTALLED_KEY = 'restaurantos_pwa_installed';

function isStandalonePwa(): boolean {
  if (typeof window === 'undefined') return false;
  const nav = window.navigator as Navigator & { standalone?: boolean };
  return (
    window.matchMedia?.('(display-mode: standalone)')?.matches === true ||
    nav.standalone === true
  );
}

function hasPersistedInstall(): boolean {
  if (isStandalonePwa()) return true;
  try {
    return localStorage.getItem(INSTALLED_KEY) === 'true';
  } catch {
    return false;
  }
}

function isIosBrowser(): boolean {
  if (typeof window === 'undefined') return false;
  return /iphone|ipad|ipod/i.test(window.navigator.userAgent);
}

export function PwaStatusBanner() {
  const queryClient = useQueryClient();
  const [browserOffline, setBrowserOffline] = useState(!navigator.onLine);
  const [serverUnreachable, setServerUnreachable] = useState(false);
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [installSnoozed, setInstallSnoozed] = useState(false);
  const [isInstalled, setIsInstalled] = useState<boolean>(() => hasPersistedInstall());

  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW();

  useEffect(() => {
    const handleOnline = () => {
      setBrowserOffline(false);
      setServerUnreachable(false);
      void queryClient.invalidateQueries();
    };
    const handleOffline = () => {
      setBrowserOffline(true);
    };
    const handleNetworkStatus = (e: Event) => {
      const detail = (e as CustomEvent<{ reachable: boolean }>).detail;
      if (detail) {
        setServerUnreachable(!detail.reachable);
      }
    };
    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
    };
    const handleAppInstalled = () => {
      setIsInstalled(true);
      setInstallPrompt(null);
      try {
        localStorage.setItem(INSTALLED_KEY, 'true');
      } catch {
        // Ignore storage errors
      }
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    window.addEventListener('restaurantos:network-status', handleNetworkStatus);
    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('restaurantos:network-status', handleNetworkStatus);
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, [queryClient]);

  useEffect(() => {
    if (!installSnoozed || isInstalled) return;
    const timer = window.setTimeout(() => {
      setInstallSnoozed(false);
    }, 15_000);
    return () => window.clearTimeout(timer);
  }, [installSnoozed, isInstalled]);

  const dismissInstall = () => {
    // Only snooze temporarily so the prompt keeps reminding until the PWA is installed
    setInstallSnoozed(true);
  };

  const handleInstallClick = async () => {
    if (!installPrompt) return;
    await installPrompt.prompt();
    const choice = await installPrompt.userChoice;
    if (choice.outcome === 'accepted') {
      setIsInstalled(true);
      setInstallPrompt(null);
      try {
        localStorage.setItem(INSTALLED_KEY, 'true');
      } catch {
        // Ignore storage errors
      }
    } else {
      dismissInstall();
    }
  };

  const isDisconnected = browserOffline || serverUnreachable;
  const showIosHint = !isInstalled && !installSnoozed && !installPrompt && isIosBrowser();
  const showInstallBanner = !isInstalled && !installSnoozed && (Boolean(installPrompt) || showIosHint);

  if (!isDisconnected && !needRefresh && !showInstallBanner) {
    return null;
  }

  return (
    <div className="no-print pointer-events-none fixed bottom-20 left-3 right-3 z-50 flex flex-col gap-2 sm:left-auto sm:right-4 sm:max-w-md lg:bottom-4">
      {isDisconnected && (
        <div
          role="alert"
          className="pointer-events-auto flex items-start gap-3 rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-900 shadow-lg"
        >
          <WifiOff className="mt-0.5 h-4 w-4 shrink-0 text-red-700" />
          <div className="flex-1">
            <p className="font-semibold">
              {browserOffline ? 'You are offline' : 'Server unreachable'}
            </p>
            <p className="mt-0.5 text-xs text-red-800">
              Connection to RestaurantOS server is lost. Transactions cannot be saved until you are back online.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setServerUnreachable(false);
              void queryClient.invalidateQueries();
            }}
            className="rounded-lg border border-red-300 bg-white px-2.5 py-1 text-xs font-semibold text-red-800 hover:bg-red-100"
          >
            Retry
          </button>
        </div>
      )}

      {showInstallBanner && (
        <div
          role="dialog"
          aria-label="Install RestaurantOS App"
          className="pointer-events-auto flex items-center gap-3 rounded-2xl border border-[#D49A53]/50 bg-[#FFFFFF] px-4 py-3 text-sm text-[#29211E] shadow-lg"
        >
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#0B5226]/10 text-[#0B5226]">
            <Download className="h-4 w-4" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="font-semibold text-[#29211E]">Install RestaurantOS</p>
            <p className="text-xs text-[#756B66]">
              {showIosHint
                ? 'Tap Share → Add to Home Screen for quick mobile access.'
                : 'Add Sri Murugabhavan to your home screen for faster access.'}
            </p>
          </div>
          {installPrompt && (
            <button
              type="button"
              onClick={() => void handleInstallClick()}
              className="btn-sm-primary shrink-0"
            >
              Install
            </button>
          )}
          <button
            type="button"
            onClick={dismissInstall}
            aria-label="Dismiss install prompt"
            className="rounded-lg p-1 text-[#756B66] hover:bg-[#FAF7F2] hover:text-[#29211E]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {needRefresh && (
        <div
          role="status"
          className="pointer-events-auto flex items-center gap-3 rounded-xl border border-ember-border bg-ember-card px-4 py-3 text-sm text-ember-text shadow-lg"
        >
          <RefreshCw className="h-4 w-4 shrink-0 text-ember-primary" />
          <div className="flex-1">
            <p className="font-semibold">Update available</p>
            <p className="text-xs text-ember-muted">
              A newer version of RestaurantOS is ready.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void updateServiceWorker(true)}
            className="btn-sm-primary"
          >
            Update
          </button>
          <button
            type="button"
            onClick={() => setNeedRefresh(false)}
            aria-label="Dismiss update notification"
            className="rounded-lg p-1 text-ember-muted hover:bg-ember-cream/40 hover:text-ember-text"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}
    </div>
  );
}
