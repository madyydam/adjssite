import React from 'react';
import { Download, Share, Smartphone, X } from 'lucide-react';
import type { BeforeInstallPromptEvent, InstallEnvironment } from '../pwa/installDetection';

interface InstallGuideModalProps {
  open: boolean;
  env: InstallEnvironment;
  deferredPrompt: BeforeInstallPromptEvent | null;
  onTriggerNativeInstall: () => Promise<void>;
  onClose: () => void;
}

export const InstallGuideModal: React.FC<InstallGuideModalProps> = ({
  open,
  env,
  deferredPrompt,
  onTriggerNativeInstall,
  onClose,
}) => {
  if (!open) return null;

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-panel" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h3 className="modal-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Smartphone size={20} color="#4c8c64" />
            Install ADJS Ledger on Phone
          </h3>
          <button type="button" className="btn btn-secondary btn-sm" onClick={onClose} aria-label="Close">
            <X size={16} />
          </button>
        </div>

        <p className="small muted" style={{ marginTop: 0 }}>
          No Play Store or App Store needed. Works on old &amp; new Android and iPhones.
        </p>

        {env.isStandalone && (
          <div className="alert alert-success">
            ADJS Ledger is already installed in full-screen standalone mode on this device!
          </div>
        )}

        <div className="card" style={{ marginBottom: 12 }}>
          <div style={{ fontWeight: 700, marginBottom: 6, display: 'flex', alignItems: 'center', gap: 6 }}>
            <Download size={16} color="#4c8c64" />
            Android (Chrome / Edge / Samsung Internet)
          </div>
          {deferredPrompt ? (
            <div>
              <p className="small muted" style={{ margin: '0 0 10px' }}>
                Your browser supports one-tap installation right now:
              </p>
              <button
                type="button"
                className="btn btn-primary"
                style={{ width: '100%' }}
                onClick={onTriggerNativeInstall}
              >
                <Download size={16} /> Install App Now
              </button>
            </div>
          ) : (
            <ol className="small" style={{ margin: 0, paddingLeft: 18, color: '#334155' }}>
              <li>Open this page in <strong>Google Chrome</strong> over HTTPS.</li>
              <li>Tap the <strong>3-dot menu (⋮)</strong> at the top-right corner.</li>
              <li>Tap <strong>&ldquo;Install app&rdquo;</strong> or <strong>&ldquo;Add to Home screen&rdquo;</strong>.</li>
              <li>Confirm <strong>Install</strong> — the ADJS Ledger icon appears on your home screen.</li>
            </ol>
          )}
        </div>

        <div className="card">
          <div style={{ fontWeight: 700, marginBottom: 6, display: 'flex', alignItems: 'center', gap: 6 }}>
            <Share size={16} color="#2d6a5a" />
            iPhone / iPad (iOS — Old &amp; New)
          </div>
          {env.isIos && !env.isIosSafari && (
            <div className="alert alert-info" style={{ marginBottom: 8 }}>
              You appear to be using a non-Safari browser on iPhone. For best compatibility on old &amp; new iOS, copy this link and open it in <strong>Safari</strong>.
            </div>
          )}
          <ol className="small" style={{ margin: 0, paddingLeft: 18, color: '#334155' }}>
            <li>Open this site in <strong>Apple Safari</strong> (must be HTTPS).</li>
            <li>Tap the <strong>Share icon (↑)</strong> at the bottom toolbar (or top-right on iPad).</li>
            <li>Scroll down and tap <strong>&ldquo;Add to Home Screen&rdquo;</strong>.</li>
            <li>Tap <strong>Add</strong> at the top-right. Launch from the home icon for full-screen app mode!</li>
          </ol>
        </div>
      </div>
    </div>
  );
};
