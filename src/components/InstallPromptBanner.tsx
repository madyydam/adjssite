import React from 'react';
import { Download, Share, X } from 'lucide-react';
import type { BeforeInstallPromptEvent, InstallEnvironment } from '../pwa/installDetection';

interface InstallPromptBannerProps {
  env: InstallEnvironment;
  deferredPrompt: BeforeInstallPromptEvent | null;
  dismissed: boolean;
  onDismiss: () => void;
  onTriggerNativeInstall: () => Promise<void>;
  onOpenGuide: () => void;
}

export const InstallPromptBanner: React.FC<InstallPromptBannerProps> = ({
  env,
  deferredPrompt,
  dismissed,
  onDismiss,
  onTriggerNativeInstall,
  onOpenGuide,
}) => {
  if (env.isStandalone || dismissed) {
    return null;
  }

  const shouldShow = Boolean(deferredPrompt) || env.isIos || env.isAndroid;
  if (!shouldShow) {
    return null;
  }

  return (
    <div className="install-banner">
      <div style={{ flex: '1 1 200px', minWidth: 0 }}>
        <div style={{ fontWeight: 700, fontSize: 14, color: '#1d3c2b' }}>
          {env.isIos ? 'Add ADJS Ledger to iPhone Home Screen' : 'Install ADJS Ledger App'}
        </div>
        <div className="small" style={{ color: '#2b543d', marginTop: 2 }}>
          {env.isIos
            ? env.isIosSafari
              ? 'Tap Safari Share (↑) → "Add to Home Screen" — no App Store needed.'
              : 'Open in Safari, then tap Share (↑) → "Add to Home Screen".'
            : deferredPrompt
            ? 'Install directly on your phone for instant full-screen offline access.'
            : 'Tap Chrome menu (⋮) → "Install app" or "Add to Home screen".'}
        </div>
      </div>

      <div className="btn-row">
        {deferredPrompt ? (
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={onTriggerNativeInstall}
          >
            <Download size={14} /> Install
          </button>
        ) : (
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={onOpenGuide}
          >
            {env.isIos ? <Share size={14} /> : <Download size={14} />} How to Install
          </button>
        )}
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={onDismiss}
          aria-label="Dismiss install banner"
        >
          <X size={14} />
        </button>
      </div>
    </div>
  );
};
