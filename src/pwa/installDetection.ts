export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

export interface InstallEnvironment {
  isStandalone: boolean;
  isIos: boolean;
  isIosSafari: boolean;
  isAndroid: boolean;
}

export function detectInstallEnvironment(): InstallEnvironment {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return {
      isStandalone: false,
      isIos: false,
      isIosSafari: false,
      isAndroid: false,
    };
  }

  const ua = navigator.userAgent || '';
  const isIos =
    /iPad|iPhone|iPod/.test(ua) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const isAndroid = /Android/i.test(ua);

  const navStandalone = Boolean((navigator as unknown as { standalone?: boolean }).standalone);
  const displayStandalone =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(display-mode: standalone)').matches;
  const isStandalone = navStandalone || displayStandalone;

  // On iOS, CriOS = Chrome, FxiOS = Firefox, EdgiOS = Edge, GSA = Google Search App
  const isIosThirdParty = /CriOS|FxiOS|EdgiOS|OPiOS|GSA|FBAN|FBAV|Instagram/i.test(ua);
  const isIosSafari = isIos && !isIosThirdParty;

  return {
    isStandalone,
    isIos,
    isIosSafari,
    isAndroid,
  };
}
