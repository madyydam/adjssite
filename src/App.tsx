import React, { useEffect, useRef, useState } from 'react';
import {
  Building2,
  CalendarCheck,
  LayoutDashboard,
  ReceiptIndianRupee,
  Smartphone,
  UserCircle2,
  Users,
} from 'lucide-react';
import { AccountView } from './components/AccountView';
import { AttendanceView } from './components/AttendanceView';
import { DashboardView, type AppTab } from './components/DashboardView';
import { ExpensesView } from './components/ExpensesView';
import { InstallGuideModal } from './components/InstallGuideModal';
import { InstallPromptBanner } from './components/InstallPromptBanner';
import { LoginScreen } from './components/LoginScreen';
import { PeopleView } from './components/PeopleView';
import { SitesView } from './components/SitesView';
import { IndexedDbAdapter } from './db/storageAdapter';
import {
  detectInstallEnvironment,
  type BeforeInstallPromptEvent,
} from './pwa/installDetection';
import { registerServiceWorker } from './pwa/registerSw';
import { SiteManagerRepository } from './repositories/siteManagerRepo';
import type { Member, StoreData } from './types/models';

const SESSION_MEMBER_KEY = 'adjs_ledger_active_member_id';
const BANNER_DISMISSED_KEY = 'adjs_ledger_install_banner_dismissed';

export const App: React.FC = () => {
  const repoRef = useRef<SiteManagerRepository | null>(null);
  if (!repoRef.current) {
    repoRef.current = new SiteManagerRepository(new IndexedDbAdapter());
  }
  const repo = repoRef.current;

  const [data, setData] = useState<StoreData | null>(null);
  const [initError, setInitError] = useState<string | null>(null);
  const [activeMemberId, setActiveMemberId] = useState<string | null>(() => {
    try {
      return window.localStorage.getItem(SESSION_MEMBER_KEY);
    } catch {
      return null;
    }
  });
  const [tab, setTab] = useState<AppTab>('dashboard');
  const [billsInitialSite, setBillsInitialSite] = useState<string | undefined>(undefined);
  const [billsOpenAdd, setBillsOpenAdd] = useState<boolean>(false);

  // PWA install & SW state
  const [swRegistered, setSwRegistered] = useState(false);
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [installModalOpen, setInstallModalOpen] = useState(false);
  const [bannerDismissed, setBannerDismissed] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem(BANNER_DISMISSED_KEY) === '1';
    } catch {
      return false;
    }
  });
  const installEnv = detectInstallEnvironment();

  useEffect(() => {
    let mounted = true;
    repo
      .init()
      .then((snapshot) => {
        if (mounted) setData(snapshot);
      })
      .catch((err) => {
        if (mounted) setInitError(err instanceof Error ? err.message : String(err));
      });

    registerServiceWorker().then((res) => {
      if (mounted) setSwRegistered(res.registered);
    });

    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };
    window.addEventListener('beforeinstallprompt', onBeforeInstall);

    return () => {
      mounted = false;
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
    };
  }, [repo]);

  const refreshData = () => {
    setData(repo.getSnapshot());
  };

  const handleLogin = (phone: string, password: string): boolean => {
    const member = repo.authenticateByPhonePassword(phone, password);
    if (!member) return false;
    setActiveMemberId(member.id);
    setTab('dashboard');
    try {
      window.localStorage.setItem(SESSION_MEMBER_KEY, member.id);
    } catch {
      // ignore
    }
    return true;
  };

  const handleLogout = () => {
    setActiveMemberId(null);
    try {
      window.localStorage.removeItem(SESSION_MEMBER_KEY);
    } catch {
      // ignore
    }
  };

  const handleTriggerNativeInstall = async () => {
    if (!deferredPrompt) return;
    await deferredPrompt.prompt();
    await deferredPrompt.userChoice;
    setDeferredPrompt(null);
    setInstallModalOpen(false);
  };

  const handleDismissBanner = () => {
    setBannerDismissed(true);
    try {
      window.localStorage.setItem(BANNER_DISMISSED_KEY, '1');
    } catch {
      // ignore
    }
  };

  const handleNavigate = (
    nextTab: AppTab,
    opts?: { openAddBill?: boolean; siteId?: string }
  ) => {
    if (nextTab === 'bills') {
      setBillsInitialSite(opts?.siteId);
      setBillsOpenAdd(Boolean(opts?.openAddBill));
    }
    setTab(nextTab);
  };

  if (initError) {
    return (
      <div className="login-page">
        <div className="login-card">
          <h2 style={{ marginTop: 0 }}>Storage Error</h2>
          <div className="alert alert-error">{initError}</div>
        </div>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="login-page">
        <div className="login-card" style={{ textAlign: 'center' }}>
          <div style={{ fontWeight: 700, fontSize: 17 }}>Loading ADJS Ledger...</div>
          <div className="small muted" style={{ marginTop: 6 }}>
            Initializing local sync-ready database
          </div>
        </div>
      </div>
    );
  }

  const currentUser: Member | null = activeMemberId
    ? data.members.find(
        (m) => m.id === activeMemberId && m.deleted_at === null && m.active
      ) || null
    : null;

  if (!currentUser) {
    return (
      <>
        <LoginScreen
          members={data.members}
          isStandalone={installEnv.isStandalone}
          onLogin={handleLogin}
          onOpenInstallGuide={() => setInstallModalOpen(true)}
        />
        <InstallGuideModal
          open={installModalOpen}
          env={installEnv}
          deferredPrompt={deferredPrompt}
          onTriggerNativeInstall={handleTriggerNativeInstall}
          onClose={() => setInstallModalOpen(false)}
        />
      </>
    );
  }

  return (
    <div className="app-shell">
      {/* Minimal Header: Logo + ADJS Ledger on left; Install (web only) + Account button on right */}
      <header className="app-header">
        <div className="app-header-inner">
          <div
            className="brand-group"
            style={{ cursor: 'pointer' }}
            onClick={() => setTab('dashboard')}
          >
            <img
              src="/icons/logo.svg"
              alt="ADJS Ledger"
              className="brand-logo"
            />
            <div className="brand-title">ADJS Ledger</div>
          </div>

          <div className="header-actions">
            {!installEnv.isStandalone && (
              <button
                type="button"
                className="sync-pill"
                onClick={() => setInstallModalOpen(true)}
                title="Install on Android / iPhone"
              >
                <Smartphone size={14} />
                <span>Install</span>
              </button>
            )}

            <button
              type="button"
              className={`sync-pill ${tab === 'account' ? 'active-pill' : ''}`}
              onClick={() => setTab('account')}
              title="Account, Logout & Sync"
              aria-label="Account"
            >
              <UserCircle2 size={15} />
              <span>Account</span>
            </button>
          </div>
        </div>
      </header>

      <div className="app-body">
        {/* Desktop Sidebar */}
        <aside className="desktop-nav" aria-label="Main navigation">
          <button
            type="button"
            className={`desktop-nav-btn ${tab === 'dashboard' ? 'active' : ''}`}
            onClick={() => setTab('dashboard')}
          >
            <LayoutDashboard size={18} /> Dashboard
          </button>
          <button
            type="button"
            className={`desktop-nav-btn ${tab === 'sites' ? 'active' : ''}`}
            onClick={() => setTab('sites')}
          >
            <Building2 size={18} /> {currentUser.role === 'owner' ? 'Sites & Heads' : 'Sites'}
          </button>
          <button
            type="button"
            className={`desktop-nav-btn ${tab === 'bills' ? 'active' : ''}`}
            onClick={() => setTab('bills')}
          >
            <ReceiptIndianRupee size={18} /> Bills &amp; Expenses
          </button>
          <button
            type="button"
            className={`desktop-nav-btn ${tab === 'people' ? 'active' : ''}`}
            onClick={() => setTab('people')}
          >
            <Users size={18} /> People
          </button>
          <button
            type="button"
            className={`desktop-nav-btn ${tab === 'attendance' ? 'active' : ''}`}
            onClick={() => setTab('attendance')}
          >
            <CalendarCheck size={18} /> Attendance
          </button>
        </aside>

        {/* Main Content */}
        <main className="main-content">
          <InstallPromptBanner
            env={installEnv}
            deferredPrompt={deferredPrompt}
            dismissed={bannerDismissed}
            onDismiss={handleDismissBanner}
            onTriggerNativeInstall={handleTriggerNativeInstall}
            onOpenGuide={() => setInstallModalOpen(true)}
          />

          {tab === 'dashboard' && (
            <DashboardView
              currentUser={currentUser}
              data={data}
              onNavigate={handleNavigate}
            />
          )}

          {tab === 'sites' && (
            <SitesView
              currentUser={currentUser}
              data={data}
              repo={repo}
              onDataChanged={refreshData}
              onViewSiteBills={(siteId) => handleNavigate('bills', { siteId })}
            />
          )}

          {tab === 'bills' && (
            <ExpensesView
              currentUser={currentUser}
              data={data}
              repo={repo}
              initialSiteFilter={billsInitialSite}
              initialOpenAdd={billsOpenAdd}
              onConsumeInitialFlags={() => {
                setBillsInitialSite(undefined);
                setBillsOpenAdd(false);
              }}
              onDataChanged={refreshData}
            />
          )}

          {tab === 'people' && (
            <PeopleView
              currentUser={currentUser}
              data={data}
              repo={repo}
              onDataChanged={refreshData}
            />
          )}

          {tab === 'attendance' && (
            <AttendanceView
              currentUser={currentUser}
              data={data}
              repo={repo}
              onDataChanged={refreshData}
            />
          )}

          {tab === 'account' && (
            <AccountView
              currentUser={currentUser}
              data={data}
              repo={repo}
              storageKind={repo.getStorageKind()}
              swRegistered={swRegistered}
              isStandalone={installEnv.isStandalone}
              onDataChanged={refreshData}
              onLogout={handleLogout}
              onOpenInstallGuide={() => setInstallModalOpen(true)}
            />
          )}
        </main>
      </div>

      {/* Mobile Bottom Navigation */}
      <nav className="mobile-nav" aria-label="Mobile navigation">
        <button
          type="button"
          className={`mobile-nav-btn ${tab === 'dashboard' ? 'active' : ''}`}
          onClick={() => setTab('dashboard')}
        >
          <LayoutDashboard size={20} />
          <span>Home</span>
        </button>
        <button
          type="button"
          className={`mobile-nav-btn ${tab === 'sites' ? 'active' : ''}`}
          onClick={() => setTab('sites')}
        >
          <Building2 size={20} />
          <span>Sites</span>
        </button>
        <button
          type="button"
          className={`mobile-nav-btn ${tab === 'bills' ? 'active' : ''}`}
          onClick={() => setTab('bills')}
        >
          <ReceiptIndianRupee size={20} />
          <span>Bills</span>
        </button>
        <button
          type="button"
          className={`mobile-nav-btn ${tab === 'people' ? 'active' : ''}`}
          onClick={() => setTab('people')}
        >
          <Users size={20} />
          <span>People</span>
        </button>
        <button
          type="button"
          className={`mobile-nav-btn ${tab === 'attendance' ? 'active' : ''}`}
          onClick={() => setTab('attendance')}
        >
          <CalendarCheck size={20} />
          <span>Attend</span>
        </button>
      </nav>

      <InstallGuideModal
        open={installModalOpen}
        env={installEnv}
        deferredPrompt={deferredPrompt}
        onTriggerNativeInstall={handleTriggerNativeInstall}
        onClose={() => setInstallModalOpen(false)}
      />
    </div>
  );
};

export default App;
