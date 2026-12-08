import React, { useState } from 'react';
import { Download, Lock, PhoneCall, ShieldCheck, Smartphone, User } from 'lucide-react';
import { UserRole } from '../types/jajali';
import { apiRequest, isNativeApp } from '../utils/api';
import { DEFAULT_API } from '../utils/constants';

interface LoginViewProps {
  isAdminPanel: boolean;
  onSwitchPanel: (admin: boolean) => void;
  onLoginSuccess: (data: {
    token: string;
    id: string;
    name: string;
    role: UserRole;
  }) => void;
  onOpenApkModal: () => void;
  onToast: (msg: string) => void;
  note?: string;
}

export const LoginView: React.FC<LoginViewProps> = ({
  isAdminPanel,
  onSwitchPanel,
  onLoginSuccess,
  onOpenApkModal,
  onToast,
  note,
}) => {
  const [staffId, setStaffId] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!staffId.trim() || !password) {
      onToast('Staff ID aur Password daalein');
      return;
    }
    setLoading(true);
    try {
      const data = await apiRequest<{
        token: string;
        id: string;
        name: string;
        role: UserRole;
      }>(
        '/login',
        'POST',
        {
          id: staffId.trim(),
          password,
          panel: isAdminPanel ? 'admin' : 'staff',
        },
        '',
        DEFAULT_API,
      );
      onLoginSuccess(data);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Login nahi ho paya');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-[calc(100vh-4rem)] flex items-center justify-center px-4 py-10">
      <div className="w-full max-w-4xl grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
        <div className="lg:col-span-7 bg-white dark:bg-[#171E1B] border border-[#E2E7E4] dark:border-[#26302B] rounded-2xl p-6 sm:p-8 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-4 mb-6">
              <div>
                <h1 className="text-2xl font-bold tracking-tight text-[#141A17] dark:text-[#ECF1EE]">
                  {isAdminPanel ? 'Admin Login' : 'Staff Login'}
                </h1>
                <p className="text-sm text-[#5C6B63] dark:text-[#96A59D] mt-1">
                  JAJALI Business {note ? `· ${note}` : ''}
                </p>
              </div>
              <div className="h-11 w-11 rounded-xl bg-[#0B7A4B]/10 dark:bg-[#2FB375]/15 flex items-center justify-center text-[#0B7A4B] dark:text-[#2FB375] shrink-0">
                {isAdminPanel ? <ShieldCheck className="w-5 h-5" /> : <PhoneCall className="w-5 h-5" />}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#F0F3F1] dark:bg-[#0F1412] mb-6">
              <button
                type="button"
                onClick={() => onSwitchPanel(false)}
                className={`min-h-[44px] rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                  !isAdminPanel
                    ? 'bg-white dark:bg-[#1F2924] text-[#141A17] dark:text-white shadow-xs'
                    : 'text-[#5C6B63] dark:text-[#96A59D] hover:text-[#141A17] dark:hover:text-white'
                }`}
              >
                Staff Panel
              </button>
              <button
                type="button"
                onClick={() => onSwitchPanel(true)}
                className={`min-h-[44px] rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                  isAdminPanel
                    ? 'bg-white dark:bg-[#1F2924] text-[#141A17] dark:text-white shadow-xs'
                    : 'text-[#5C6B63] dark:text-[#96A59D] hover:text-[#141A17] dark:hover:text-white'
                }`}
              >
                Admin Panel
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label
                  htmlFor="login-id"
                  className="block text-sm font-medium text-[#35403A] dark:text-[#C4D0C9] mb-1.5"
                >
                  Staff ID
                </label>
                <div className="relative">
                  <User className="w-4 h-4 text-[#6B7A72] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="login-id"
                    type="text"
                    autoCapitalize="off"
                    autoComplete="username"
                    value={staffId}
                    onChange={(e) => setStaffId(e.target.value)}
                    placeholder="Apni Staff ID daalein"
                    className="w-full min-h-[44px] pl-10 pr-3.5 py-2.5 rounded-xl bg-[#F6F8F7] dark:bg-[#0F1412] border border-[#DCE2DE] dark:border-[#2A352F] text-sm focus:outline-none focus:ring-2 focus:ring-[#0B7A4B] dark:focus:ring-[#2FB375]"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="login-pw"
                  className="block text-sm font-medium text-[#35403A] dark:text-[#C4D0C9] mb-1.5"
                >
                  Password
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-[#6B7A72] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="login-pw"
                    type="password"
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Password daalein"
                    className="w-full min-h-[44px] pl-10 pr-3.5 py-2.5 rounded-xl bg-[#F6F8F7] dark:bg-[#0F1412] border border-[#DCE2DE] dark:border-[#2A352F] text-sm focus:outline-none focus:ring-2 focus:ring-[#0B7A4B] dark:focus:ring-[#2FB375]"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full min-h-[46px] px-5 py-2.5 rounded-xl bg-[#0B7A4B] hover:bg-[#09663E] dark:bg-[#2FB375] dark:hover:bg-[#269A64] dark:text-[#08150E] text-white font-semibold text-sm transition-colors disabled:opacity-60 cursor-pointer"
              >
                {loading ? 'Login ho raha hai...' : 'Login karein'}
              </button>
            </form>
          </div>
        </div>

        <div className="lg:col-span-5 bg-white dark:bg-[#171E1B] border border-[#E2E7E4] dark:border-[#26302B] rounded-2xl p-6 sm:p-8 flex flex-col justify-between gap-6">
          <div className="space-y-4">
            <div className="flex items-center gap-3">
              <div className="h-10 w-10 rounded-xl bg-[#0B7A4B]/10 dark:bg-[#2FB375]/15 flex items-center justify-center text-[#0B7A4B] dark:text-[#2FB375] shrink-0">
                <Smartphone className="w-5 h-5" />
              </div>
              <h2 className="text-lg font-semibold text-[#141A17] dark:text-[#ECF1EE]">
                Web aur Android APK Calling
              </h2>
            </div>

            <div className="space-y-3 text-sm text-[#4F5D55] dark:text-[#A4B3AB] leading-relaxed">
              <p>
                <strong className="text-[#141A17] dark:text-white font-medium">
                  Android App (APK):
                </strong>{' '}
                Call dabane par seedhe in-app call lagti hai aur phone ka dialer nahi khulta. SIM 1 / SIM 2 selection, incoming Caller ID popup aur Spam block bhi chalta hai.
              </p>
              <p>
                <strong className="text-[#141A17] dark:text-white font-medium">
                  Website Browser:
                </strong>{' '}
                Browser seedhe call lagane ki permission nahi deta, isliye website par Call dabane se phone ka dialer khulta hai.
              </p>
              <p>
                <strong className="text-[#141A17] dark:text-white font-medium">
                  Staff Privacy:
                </strong>{' '}
                Staff ko customer ka mobile number nahi dikhta, sirf naam dikhta hai — lekin Call dabane par call lag jati hai.
              </p>
            </div>
          </div>

          {!isNativeApp() && (
            <button
              type="button"
              onClick={onOpenApkModal}
              className="w-full min-h-[44px] px-4 py-2.5 rounded-xl border border-[#0B7A4B]/30 dark:border-[#2FB375]/35 bg-[#0B7A4B]/5 dark:bg-[#2FB375]/10 text-[#0B7A4B] dark:text-[#2FB375] hover:bg-[#0B7A4B]/10 font-medium text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Download className="w-4 h-4 shrink-0" />
              <span>Android APK & Build Setup</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
