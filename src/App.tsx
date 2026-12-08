import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Clock,
  Download,
  LogOut,
  Moon,
  Phone,
  RefreshCw,
  Search,
  Sun,
  Users,
  UserCog,
} from 'lucide-react';
import { ApkSetupModal } from './components/ApkSetupModal';
import { CustomersView } from './components/CustomersView';
import { LoginView } from './components/LoginView';
import { LookupView } from './components/LookupView';
import { ActiveDialTarget, PhoneDialerView } from './components/PhoneDialerView';
import { RecentsView } from './components/RecentsView';
import { StaffView } from './components/StaffView';
import {
  AppTab,
  BlockedNumber,
  CallHistoryItem,
  Customer,
  PermissionsAll,
  SessionState,
  StaffMember,
  UserRole,
} from './types/jajali';
import {
  apiRequest,
  isNativeApp,
  loadSession,
  saveSession,
  syncNativeCallerDb,
} from './utils/api';
import { DEFAULT_API } from './utils/constants';

export default function App() {
  const initialSession = loadSession();
  const [session, setSession] = useState<Partial<SessionState>>({
    ...initialSession,
    api: DEFAULT_API,
    sim: initialSession.sim === '1' ? '1' : '0',
  });

  const [isAdminPanel, setIsAdminPanel] = useState<boolean>(
    () => window.location.hash === '#admin',
  );
  const [activeTab, setActiveTab] = useState<AppTab>('c');
  const [selectedDialTarget, setSelectedDialTarget] =
    useState<ActiveDialTarget | null>(null);

  const [customers, setCustomers] = useState<Customer[]>([]);
  const [staff, setStaff] = useState<StaffMember[]>([]);
  const [permissions, setPermissions] = useState<string[]>([]);
  const [permissionsAll, setPermissionsAll] = useState<PermissionsAll>({
    default: [],
    staff: {},
  });
  const [history, setHistory] = useState<CallHistoryItem[]>([]);
  const [blockedNumbers, setBlockedNumbers] = useState<BlockedNumber[]>([]);

  const [loadingData, setLoadingData] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [toastMsg, setToastMsg] = useState('');
  const [loginNote, setLoginNote] = useState('');
  const [apkModalOpen, setApkModalOpen] = useState(false);
  const [lastCallEnded, setLastCallEnded] = useState<{
    num: string;
    dur: number;
  } | null>(null);

  const [darkMode, setDarkMode] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('jajali_theme');
      if (saved === 'dark') return true;
      if (saved === 'light') return false;
    } catch {
      // ignore
    }
    return (
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-color-scheme: dark)').matches
    );
  });

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
    try {
      localStorage.setItem('jajali_theme', darkMode ? 'dark' : 'light');
    } catch {
      // ignore
    }
  }, [darkMode]);

  const toastTimerRef = useRef<number | null>(null);
  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToastMsg(''), 2800);
  }, []);

  useEffect(() => {
    const onHash = () => setIsAdminPanel(window.location.hash === '#admin');
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  const isAuthenticated = Boolean(
    session.token &&
      (isAdminPanel ? session.role === 'admin' : session.role !== 'admin'),
  );

  const handleLogout = useCallback(
    (note = '') => {
      setSession((prev) => {
        const next: Partial<SessionState> = {
          ...prev,
          token: '',
          id: '',
          name: '',
        };
        saveSession(next);
        return next;
      });
      setCustomers([]);
      setStaff([]);
      setHistory([]);
      setSelectedDialTarget(null);
      setDirty(false);
      setLoginNote(note);
    },
    [],
  );

  const handleUnauthorized = useCallback(() => {
    handleLogout('Dobara login karein');
  }, [handleLogout]);

  const loadBlocked = useCallback(
    async (custList: Customer[], tok: string, role?: UserRole) => {
      if (role !== 'admin') return;
      try {
        const bl = await apiRequest<BlockedNumber[]>(
          '/blocked',
          'GET',
          undefined,
          tok,
          DEFAULT_API,
        );
        setBlockedNumbers(bl);
        syncNativeCallerDb(custList, bl);
      } catch {
        setBlockedNumbers([]);
      }
    },
    [],
  );

  const loadCustomersAndPerms = useCallback(
    async (tok: string, role?: UserRole) => {
      const [custList, permList] = await Promise.all([
        apiRequest<Customer[]>('/customers', 'GET', undefined, tok, DEFAULT_API),
        apiRequest<string[]>('/permissions', 'GET', undefined, tok, DEFAULT_API),
      ]);
      setCustomers(custList);
      setPermissions(permList);
      syncNativeCallerDb(custList, blockedNumbers);
      if (role === 'admin') {
        void loadBlocked(custList, tok, role);
      }
    },
    [blockedNumbers, loadBlocked],
  );

  const fetchTabData = useCallback(
    async (tab: AppTab, manual = false) => {
      if (!session.token) return;
      const tok = session.token;
      const role = session.role;
      const isAdm = role === 'admin';
      if (manual) setLoadingData(true);

      try {
        if (tab === 's' && isAdm) {
          const [staffList, permsAll] = await Promise.all([
            apiRequest<StaffMember[]>('/staff', 'GET', undefined, tok, DEFAULT_API),
            apiRequest<PermissionsAll>(
              '/permissions/all',
              'GET',
              undefined,
              tok,
              DEFAULT_API,
            ),
          ]);
          setStaff(staffList);
          setPermissionsAll(permsAll);
        } else if (tab === 'p') {
          await loadCustomersAndPerms(tok, role);
        } else if (tab === 'l' && isAdm) {
          await loadBlocked(customers, tok, role);
        } else if (tab === 'h' && isAdm) {
          const hist = await apiRequest<CallHistoryItem[]>(
            '/history',
            'GET',
            undefined,
            tok,
            DEFAULT_API,
          );
          setHistory(hist);
        } else {
          await loadCustomersAndPerms(tok, role);
        }
        setDirty(false);
        if (manual) showToast('Naya data aa gaya');
      } catch (err) {
        if (err instanceof Error && err.name === 'UnauthorizedError') {
          handleUnauthorized();
          return;
        }
        if (manual) {
          showToast(err instanceof Error ? err.message : 'Data load nahi hua');
        }
      } finally {
        if (manual) setLoadingData(false);
      }
    },
    [
      session.token,
      session.role,
      customers,
      loadCustomersAndPerms,
      loadBlocked,
      handleUnauthorized,
      showToast,
    ],
  );

  useEffect(() => {
    if (isAuthenticated) {
      void fetchTabData(activeTab);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAuthenticated, activeTab]);

  // Background refresh every 60s & on tab focus when idle
  useEffect(() => {
    if (!isAuthenticated) return;
    const interval = window.setInterval(() => {
      const activeEl = document.activeElement;
      const isTyping =
        activeEl && /INPUT|TEXTAREA|SELECT/.test(activeEl.tagName);
      if (
        document.hidden ||
        dirty ||
        isTyping ||
        activeTab === 'p' ||
        activeTab === 'l'
      ) {
        return;
      }
      void fetchTabData(activeTab, false);
    }, 60000);

    const onVisibility = () => {
      if (
        !document.hidden &&
        !dirty &&
        activeTab !== 'p' &&
        activeTab !== 'l'
      ) {
        void fetchTabData(activeTab, false);
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [isAuthenticated, dirty, activeTab, fetchTabData]);

  // Android Native onCallEnd bridge callback
  useEffect(() => {
    window.onCallEnd = (num: string, dur: number) => {
      if (session.token) {
        apiRequest(
          '/call/result',
          'POST',
          { duration: dur },
          session.token,
          DEFAULT_API,
        ).catch(() => {});
      }
      setLastCallEnded({ num, dur });
    };
    return () => {
      delete window.onCallEnd;
    };
  }, [session.token]);

  const handleLoginSuccess = (data: {
    token: string;
    id: string;
    name: string;
    role: UserRole;
  }) => {
    const next: Partial<SessionState> = {
      ...session,
      token: data.token,
      id: data.id,
      name: data.name,
      role: data.role,
      api: DEFAULT_API,
    };
    setSession(next);
    saveSession(next);
    setLoginNote('');
    setActiveTab('c');
  };

  const handleSwitchPanel = (admin: boolean) => {
    window.location.hash = admin ? '#admin' : '';
    setIsAdminPanel(admin);
  };

  const handleSelectTab = (tab: AppTab) => {
    if (tab !== 'p') setSelectedDialTarget(null);
    setActiveTab(tab);
  };

  const handleCallCustomer = (customer: Customer) => {
    setLastCallEnded(null);
    setSelectedDialTarget({ type: 'customer', customer });
    setActiveTab('p');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleCallStaff = (staffMember: StaffMember) => {
    setLastCallEnded(null);
    setSelectedDialTarget({ type: 'staff', staff: staffMember });
    setActiveTab('p');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const isAdmin = session.role === 'admin';
  const navTabs: Array<{ id: AppTab; label: string; icon: typeof Phone }> = [
    { id: 'p', label: 'Phone', icon: Phone },
    { id: 'c', label: 'Customers', icon: Users },
    ...(isAdmin
      ? [
          { id: 'h' as AppTab, label: 'Recents', icon: Clock },
          { id: 's' as AppTab, label: 'Staff', icon: UserCog },
          { id: 'l' as AppTab, label: 'Lookup', icon: Search },
        ]
      : []),
  ];

  return (
    <div className="min-h-screen flex flex-col bg-[#F6F8F7] dark:bg-[#0F1412] text-[#141A17] dark:text-[#ECF1EE]">
      {/* 3-zone Top Navigation Bar */}
      <header className="sticky top-0 z-30 h-14 bg-white/95 dark:bg-[#171E1B]/95 backdrop-blur-md border-b border-[#E2E7E4] dark:border-[#26302B]">
        <div className="max-w-6xl mx-auto h-full px-4 sm:px-6 flex items-center justify-between gap-8">
          {/* Zone 1: Single-line Brand Title */}
          <a
            href={isAdminPanel ? '#admin' : '#'}
            className="font-display text-lg font-bold tracking-tight text-[#141A17] dark:text-white whitespace-nowrap shrink-0"
          >
            JAJALI Business
          </a>

          {/* Zone 2: Desktop Single-line Navigation Links */}
          {isAuthenticated && (
            <nav className="hidden md:flex items-center gap-6">
              {navTabs.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => handleSelectTab(t.id)}
                  className={`py-1 text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer border-b-2 ${
                    activeTab === t.id
                      ? 'border-[#0B7A4B] dark:border-[#2FB375] text-[#0B7A4B] dark:text-[#2FB375]'
                      : 'border-transparent text-[#5C6B63] dark:text-[#96A59D] hover:text-[#141A17] dark:hover:text-white'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </nav>
          )}

          {/* Zone 3: Single Primary Action */}
          <div className="flex items-center shrink-0">
            {isAuthenticated ? (
              <button
                type="button"
                onClick={() => handleLogout()}
                className="min-h-[38px] px-4 py-1.5 rounded-lg border border-[#DCE2DE] dark:border-[#2A352F] text-xs font-medium text-[#141A17] dark:text-[#ECF1EE] hover:bg-[#F0F3F1] dark:hover:bg-[#222B27] flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Logout</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setDarkMode((d) => !d)}
                className="min-h-[38px] px-3.5 py-1.5 rounded-lg border border-[#DCE2DE] dark:border-[#2A352F] text-xs font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                {darkMode ? (
                  <>
                    <Sun className="w-3.5 h-3.5" />
                    <span>Light</span>
                  </>
                ) : (
                  <>
                    <Moon className="w-3.5 h-3.5" />
                    <span>Dark</span>
                  </>
                )}
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 py-5 pb-24 md:pb-10">
        {!isAuthenticated ? (
          <LoginView
            isAdminPanel={isAdminPanel}
            onSwitchPanel={handleSwitchPanel}
            onLoginSuccess={handleLoginSuccess}
            onOpenApkModal={() => setApkModalOpen(true)}
            onToast={showToast}
            note={loginNote}
          />
        ) : (
          <div className="space-y-5">
            {/* Workspace Toolbar */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h1 className="text-lg sm:text-xl font-bold text-[#141A17] dark:text-[#ECF1EE]">
                  {session.name || session.id}
                </h1>
                <p className="text-xs text-[#5C6B63] dark:text-[#96A59D] font-mono tabular-nums">
                  {session.role === 'admin' ? 'Admin' : 'Staff'} · ID: {session.id}{' '}
                  · {isNativeApp() ? 'Android App (Direct Call)' : 'Web Mode'}
                </p>
              </div>

              <div className="flex items-center gap-2">
                {!isNativeApp() && (
                  <button
                    type="button"
                    onClick={() => setApkModalOpen(true)}
                    className="min-h-[40px] px-3.5 py-1.5 rounded-xl border border-[#0B7A4B]/30 dark:border-[#2FB375]/35 bg-[#0B7A4B]/5 dark:bg-[#2FB375]/10 text-[#0B7A4B] dark:text-[#2FB375] text-xs font-medium flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Android APK</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setDarkMode((d) => !d)}
                  className="min-h-[40px] min-w-[40px] px-3 py-1.5 rounded-xl bg-white dark:bg-[#171E1B] border border-[#E2E7E4] dark:border-[#26302B] flex items-center justify-center cursor-pointer"
                  aria-label="Theme badlein"
                >
                  {darkMode ? (
                    <Sun className="w-4 h-4" />
                  ) : (
                    <Moon className="w-4 h-4" />
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => void fetchTabData(activeTab, true)}
                  disabled={loadingData}
                  className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-white dark:bg-[#171E1B] border border-[#E2E7E4] dark:border-[#26302B] text-xs font-medium flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 ${loadingData ? 'animate-spin' : ''}`}
                  />
                  <span>Refresh</span>
                </button>
              </div>
            </div>

            {/* Active Tab View */}
            {activeTab === 'p' && (
              <PhoneDialerView
                role={session.role || 'staff'}
                token={session.token || ''}
                customers={customers}
                blockedNumbers={blockedNumbers}
                permissions={permissions}
                simIndex={session.sim === '1' ? 1 : 0}
                onChangeSim={(sim) => {
                  const nextSim: '0' | '1' = sim === 1 ? '1' : '0';
                  setSession((prev) => {
                    const updated = { ...prev, sim: nextSim };
                    saveSession(updated);
                    return updated;
                  });
                }}
                selectedTarget={selectedDialTarget}
                onSelectTarget={setSelectedDialTarget}
                lastCallEnded={lastCallEnded}
                onClearLastCall={() => setLastCallEnded(null)}
                onReloadCustomers={() =>
                  loadCustomersAndPerms(session.token || '', session.role)
                }
                onReloadBlocked={() =>
                  loadBlocked(customers, session.token || '', session.role)
                }
                onToast={showToast}
                onUnauthorized={handleUnauthorized}
              />
            )}

            {activeTab === 'c' && (
              <CustomersView
                customers={customers}
                permissions={permissions}
                role={session.role || 'staff'}
                token={session.token || ''}
                onCallCustomer={handleCallCustomer}
                onReload={() =>
                  loadCustomersAndPerms(session.token || '', session.role)
                }
                onDirtyChange={setDirty}
                onToast={showToast}
                onUnauthorized={handleUnauthorized}
              />
            )}

            {activeTab === 'h' && isAdmin && (
              <RecentsView history={history} role={session.role || 'staff'} />
            )}

            {activeTab === 's' && isAdmin && (
              <StaffView
                currentUserId={session.id || ''}
                staff={staff}
                permissionsAll={permissionsAll}
                token={session.token || ''}
                onCallStaff={handleCallStaff}
                onReload={() => fetchTabData('s', false)}
                onDirtyChange={setDirty}
                onToast={showToast}
                onUnauthorized={handleUnauthorized}
              />
            )}

            {activeTab === 'l' && isAdmin && (
              <LookupView
                token={session.token || ''}
                blockedNumbers={blockedNumbers}
                onReloadBlocked={() =>
                  loadBlocked(customers, session.token || '', session.role)
                }
                onToast={showToast}
                onUnauthorized={handleUnauthorized}
              />
            )}
          </div>
        )}
      </main>

      {/* Mobile Thumb-Zone Bottom Tab Bar (< 15% aggregate sticky height) */}
      {isAuthenticated && (
        <nav className="md:hidden fixed bottom-0 left-0 right-0 z-30 bg-white/95 dark:bg-[#171E1B]/95 backdrop-blur-md border-t border-[#E2E7E4] dark:border-[#26302B]">
          <div
            className="grid h-16 items-center"
            style={{
              gridTemplateColumns: `repeat(${navTabs.length}, minmax(0, 1fr))`,
            }}
          >
            {navTabs.map((t) => {
              const Icon = t.icon;
              const active = activeTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => handleSelectTab(t.id)}
                  className={`min-h-[48px] flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium cursor-pointer transition-colors ${
                    active
                      ? 'text-[#0B7A4B] dark:text-[#2FB375]'
                      : 'text-[#5C6B63] dark:text-[#96A59D]'
                  }`}
                >
                  <Icon className="w-5 h-5" />
                  <span className="truncate max-w-full px-1">{t.label}</span>
                </button>
              );
            })}
          </div>
        </nav>
      )}

      {/* Toast Message */}
      {toastMsg && (
        <div
          role="status"
          className="fixed left-4 right-4 sm:left-1/2 sm:-translate-x-1/2 sm:max-w-md bottom-20 md:bottom-6 z-50 bg-[#141A17] dark:bg-[#ECF1EE] text-white dark:text-[#141A17] text-sm font-medium px-4 py-3 rounded-xl shadow-lg text-center"
        >
          {toastMsg}
        </div>
      )}

      <ApkSetupModal open={apkModalOpen} onClose={() => setApkModalOpen(false)} />
    </div>
  );
}
