import React, { useState } from 'react';
import {
  CloudOff,
  Download,
  LogOut,
  Phone,
  RefreshCw,
  RotateCcw,
  Server,
  Shield,
  Smartphone,
  Upload,
  User,
} from 'lucide-react';
import type { SiteManagerRepository } from '../repositories/siteManagerRepo';
import { HttpVpsSyncTransport, LocalOnlySyncTransport } from '../sync/syncTransport';
import type { Member, StoreData } from '../types/models';
import { toLocalDateString } from '../utils/date';
import { canManageSites, getVisibleSites } from '../utils/rbac';

interface AccountViewProps {
  currentUser: Member;
  data: StoreData;
  repo: SiteManagerRepository;
  storageKind: string;
  swRegistered: boolean;
  isStandalone: boolean;
  onDataChanged: () => void;
  onLogout: () => void;
  onOpenInstallGuide: () => void;
}

function readFileAsText(file: File): Promise<string> {
  if (typeof file.text === 'function') {
    return file.text();
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read backup file.'));
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.readAsText(file);
  });
}

export const AccountView: React.FC<AccountViewProps> = ({
  currentUser,
  data,
  repo,
  storageKind,
  swRegistered,
  isStandalone,
  onDataChanged,
  onLogout,
  onOpenInstallGuide,
}) => {
  const isOwner = canManageSites(currentUser);
  const assignedSites = getVisibleSites(currentUser, data.sites, data.site_assignments);

  const [vpsUrl, setVpsUrl] = useState(data.app_meta.vps_base_url || '');
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);

  const pendingOutbox = data.sync_outbox.filter((o) => o.status === 'pending');

  const handleSaveVpsUrl = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setStatusMessage(null);
    try {
      await repo.setVpsBaseUrl(currentUser, vpsUrl);
      setStatusMessage(
        vpsUrl.trim()
          ? 'Phase 2 VPS API URL saved. Ready when backend is live.'
          : 'Cleared VPS URL — running in Phase 1 Local Sync-Ready Mode.'
      );
      onDataChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleTestSync = async () => {
    setSyncing(true);
    setError(null);
    setStatusMessage(null);
    try {
      const transport = vpsUrl.trim()
        ? new HttpVpsSyncTransport(vpsUrl.trim())
        : new LocalOnlySyncTransport();
      const res = await transport.sync(data);
      setStatusMessage(res.message);
    } catch (err) {
      setError(
        (err instanceof Error ? err.message : String(err)) +
          ' — Local data remains safely stored in browser DB.'
      );
    } finally {
      setSyncing(false);
    }
  };

  const handleExportJson = () => {
    const json = repo.exportBackupJson();
    const blob = new Blob([json], { type: 'application/json;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `adjs-ledger-backup-${toLocalDateString()}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    setStatusMessage('Full JSON backup downloaded.');
  };

  const handleImportJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    setError(null);
    setStatusMessage(null);
    try {
      const text = await readFileAsText(file);
      await repo.importBackupJson(currentUser, text);
      setStatusMessage('Backup restored successfully.');
      onDataChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      e.target.value = '';
    }
  };

  const handleResetDemo = async () => {
    if (
      !window.confirm(
        'Reset all sites, Site Heads, workers, bills, and attendance back to the initial demo data?'
      )
    ) {
      return;
    }
    setError(null);
    try {
      await repo.resetToSeedData(currentUser);
      setStatusMessage('App data reset to initial demo dataset.');
      onDataChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h2 className="page-title">Account &amp; Sync</h2>
          <p className="page-subtitle">Profile, sign out, offline sync queue &amp; backups</p>
        </div>

        <button type="button" className="btn btn-danger btn-sm" onClick={onLogout}>
          <LogOut size={15} /> Log Out
        </button>
      </div>

      {statusMessage && <div className="alert alert-success">{statusMessage}</div>}
      {error && <div className="alert alert-error">{error}</div>}

      {/* Signed-in User Card */}
      <div className="card">
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'flex-start',
            gap: 10,
            flexWrap: 'wrap',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <div
              style={{
                width: 44,
                height: 44,
                borderRadius: 12,
                backgroundColor: isOwner ? '#e2f3e7' : '#dff2ec',
                color: isOwner ? '#2f7d4f' : '#2d6a5a',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              {isOwner ? <Shield size={22} /> : <User size={22} />}
            </div>
            <div>
              <div style={{ fontWeight: 700, fontSize: 16 }}>{currentUser.name}</div>
              <div className="small muted" style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                <Phone size={12} /> {currentUser.phone}
              </div>
            </div>
          </div>

          <span className={`badge ${isOwner ? 'badge-owner' : 'badge-engineer'}`}>
            {isOwner ? 'Owner (Full Access)' : 'Site Head'}
          </span>
        </div>

        <div style={{ marginTop: 12 }}>
          <div className="small muted" style={{ marginBottom: 4 }}>
            {isOwner ? 'Sites Accessible' : 'Assigned Sites'}
          </div>
          {isOwner ? (
            <div className="small" style={{ fontWeight: 600 }}>
              All Sites ({assignedSites.length} active/on-hold)
            </div>
          ) : assignedSites.length === 0 ? (
            <div className="small muted">No sites assigned yet. Contact Owner.</div>
          ) : (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {assignedSites.map((s) => (
                <span key={s.id} className="badge badge-orange">
                  {s.name}
                </span>
              ))}
            </div>
          )}
        </div>

        {!isStandalone && (
          <div style={{ marginTop: 12 }}>
            <button type="button" className="btn btn-secondary btn-sm" onClick={onOpenInstallGuide}>
              <Smartphone size={15} /> Phone Install Guide (Android &amp; iOS)
            </button>
          </div>
        )}
      </div>

      {/* Offline & Sync Readiness */}
      <div className="card">
        <div className="section-title">
          <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <CloudOff size={16} color="#4c8c64" />
            Sync &amp; Storage Status
          </span>
          <span className="badge badge-orange">
            {pendingOutbox.length > 0 ? `${pendingOutbox.length} Pending` : 'Ready'}
          </span>
        </div>

        <div className="list-grid two-col">
          <div style={{ backgroundColor: '#f8fafc', padding: 10, borderRadius: 8 }}>
            <div className="small muted">Local Database Engine</div>
            <div style={{ fontWeight: 700, textTransform: 'uppercase' }}>{storageKind}</div>
            <div className="small muted">
              Offline Cache (SW): {swRegistered ? 'Active' : 'HTTPS/Localhost required'}
            </div>
          </div>

          <div style={{ backgroundColor: '#f8fafc', padding: 10, borderRadius: 8 }}>
            <div className="small muted">Pending Outbox Queue</div>
            <div style={{ fontWeight: 700 }}>{pendingOutbox.length} change(s)</div>
            <div className="small muted">Device ID: {data.app_meta.device_id.slice(0, 8)}...</div>
          </div>
        </div>

        <div className="btn-row" style={{ marginTop: 12 }}>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={handleTestSync}
            disabled={syncing}
          >
            <RefreshCw size={14} /> {syncing ? 'Checking...' : 'Check Sync Queue'}
          </button>
          {isOwner && (
            <button type="button" className="btn btn-secondary btn-sm" onClick={handleExportJson}>
              <Download size={14} /> Export JSON Backup
            </button>
          )}
          {isOwner && (
            <label className="btn btn-secondary btn-sm" style={{ cursor: 'pointer' }}>
              <Upload size={14} /> Restore JSON Backup
              <input
                type="file"
                accept="application/json,.json"
                style={{ display: 'none' }}
                onChange={handleImportJson}
              />
            </label>
          )}
        </div>
      </div>

      {/* Phase 2 VPS Endpoint Configuration */}
      {isOwner && (
        <div className="card">
          <div className="section-title">
            <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <Server size={16} color="#2d6a5a" />
              Phase 2 Shared VPS Backend Connection
            </span>
          </div>
          <p className="small muted" style={{ marginTop: 0 }}>
            When your shared VPS backend is deployed, enter its HTTPS URL below. Queued changes are already formatted for <code>/api/v1/sync/push</code>.
          </p>
          <form onSubmit={handleSaveVpsUrl} className="btn-row">
            <input
              type="url"
              className="input"
              style={{ flex: '1 1 240px' }}
              placeholder="https://sites.yourcompany.com"
              value={vpsUrl}
              onChange={(e) => setVpsUrl(e.target.value)}
            />
            <button type="submit" className="btn btn-dark">
              Save VPS URL
            </button>
          </form>

          <hr className="divider" />

          <button type="button" className="btn btn-danger btn-sm" onClick={handleResetDemo}>
            <RotateCcw size={14} /> Reset to Initial Demo Data
          </button>
        </div>
      )}
    </div>
  );
};
