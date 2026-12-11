import React, { useState } from 'react';
import { HardHat, KeyRound, Lock, Phone, Smartphone } from 'lucide-react';
import { DEMO_PASSWORDS } from '../db/seedData';
import type { Member } from '../types/models';
import { hashPassword } from '../utils/crypto';

interface LoginScreenProps {
  members: Member[];
  isStandalone: boolean;
  onLogin: (phone: string, password: string) => boolean;
  onOpenInstallGuide: () => void;
}

export const LoginScreen: React.FC<LoginScreenProps> = ({
  members,
  isStandalone,
  onLogin,
  onOpenInstallGuide,
}) => {
  const activeMembers = members.filter((m) => m.deleted_at === null && m.active);
  const demoMembers = activeMembers.filter(
    (m) =>
      Boolean(DEMO_PASSWORDS[m.phone]) &&
      m.password_hash === hashPassword(DEMO_PASSWORDS[m.phone])
  );

  const [phone, setPhone] = useState<string>('');
  const [password, setPassword] = useState<string>('');
  const [error, setError] = useState<string | null>(null);
  const [showDemoHelp, setShowDemoHelp] = useState(demoMembers.length > 0);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!phone.trim()) {
      setError('Please enter your phone number.');
      return;
    }
    if (!password.trim()) {
      setError('Please enter your password.');
      return;
    }
    const ok = onLogin(phone, password);
    if (!ok) {
      setError('Invalid phone number or password.');
      return;
    }
    setError(null);
  };

  const handleQuickFill = (member: Member) => {
    setPhone(member.phone);
    const demoPass = DEMO_PASSWORDS[member.phone] || '';
    setPassword(demoPass);
    setError(null);
  };

  return (
    <div className="login-page">
      <div className="login-card">
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 16 }}>
          <img
            src="/icons/logo.svg"
            alt="ADJS Ledger"
            style={{ width: 44, height: 44, borderRadius: 12, flexShrink: 0 }}
          />
          <div>
            <h1 style={{ margin: 0, fontSize: 20, fontWeight: 800 }}>ADJS Ledger</h1>
            <div className="small muted">Construction Site Management • Sign In</div>
          </div>
        </div>

        <form onSubmit={handleSubmit}>
          <div className="field" style={{ marginBottom: 12 }}>
            <label htmlFor="login-phone">
              <Phone size={13} style={{ verticalAlign: 'middle', marginRight: 4 }} />
              Phone Number
            </label>
            <input
              id="login-phone"
              type="tel"
              inputMode="tel"
              className="input"
              placeholder="Enter registered phone number"
              value={phone}
              onChange={(e) => {
                setPhone(e.target.value);
                setError(null);
              }}
              autoComplete="username"
            />
          </div>

          <div className="field" style={{ marginBottom: 14 }}>
            <label htmlFor="login-password">
              <KeyRound size={13} style={{ verticalAlign: 'middle', marginRight: 4 }} />
              Password
            </label>
            <input
              id="login-password"
              type="password"
              className="input"
              placeholder="Enter your password"
              value={password}
              onChange={(e) => {
                setPassword(e.target.value);
                setError(null);
              }}
              autoComplete="current-password"
            />
          </div>

          {error && <div className="alert alert-error">{error}</div>}

          <button type="submit" className="btn btn-primary" style={{ width: '100%' }}>
            <Lock size={16} /> Sign In
          </button>
        </form>

        <hr className="divider" />

        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 8,
            flexWrap: 'wrap',
          }}
        >
          {demoMembers.length > 0 ? (
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => setShowDemoHelp((v) => !v)}
            >
              <HardHat size={14} /> {showDemoHelp ? 'Hide Demo Logins' : 'Demo Logins'}
            </button>
          ) : (
            <span className="small muted">Use phone &amp; password from Owner</span>
          )}
          {!isStandalone && (
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={onOpenInstallGuide}
            >
              <Smartphone size={14} /> Install App
            </button>
          )}
        </div>

        {showDemoHelp && demoMembers.length > 0 && (
          <div className="alert alert-info" style={{ marginTop: 10, marginBottom: 0, fontSize: 12 }}>
            <div style={{ fontWeight: 700, marginBottom: 6 }}>
              Demo Accounts (tap to auto-fill phone &amp; password):
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {demoMembers.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  className="btn btn-secondary btn-sm"
                  style={{
                    justifyContent: 'space-between',
                    minHeight: 34,
                    fontSize: 12,
                    padding: '4px 10px',
                    width: '100%',
                  }}
                  onClick={() => handleQuickFill(m)}
                >
                  <span>
                    <strong>{m.name}</strong> ({m.role === 'owner' ? 'Owner' : 'Site Head'})
                  </span>
                  <span style={{ color: '#475569' }}>
                    {m.phone} / {DEMO_PASSWORDS[m.phone]}
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
