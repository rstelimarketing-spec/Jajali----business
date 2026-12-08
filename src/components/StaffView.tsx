import React, { useState } from 'react';
import { KeyRound, Phone, Shield, UserPlus } from 'lucide-react';
import { PermissionsAll, StaffMember } from '../types/jajali';
import { apiRequest } from '../utils/api';
import { DEFAULT_API, PERMISSION_FIELDS } from '../utils/constants';
import { normalizePhone } from '../utils/importer';

interface StaffViewProps {
  currentUserId: string;
  staff: StaffMember[];
  permissionsAll: PermissionsAll;
  token: string;
  onCallStaff: (staffMember: StaffMember) => void;
  onReload: () => Promise<void>;
  onDirtyChange: (dirty: boolean) => void;
  onToast: (msg: string) => void;
  onUnauthorized: () => void;
}

export const StaffView: React.FC<StaffViewProps> = ({
  currentUserId,
  staff,
  permissionsAll,
  token,
  onCallStaff,
  onReload,
  onDirtyChange,
  onToast,
  onUnauthorized,
}) => {
  const [newName, setNewName] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [newRole, setNewRole] = useState<'staff' | 'admin'>('staff');
  const [creating, setCreating] = useState(false);

  const [credCard, setCredCard] = useState<{
    id: string;
    password: string;
    name: string;
    phone: string;
  } | null>(null);

  const [openPermStaffId, setOpenPermStaffId] = useState<string>('');
  const [defaultPerms, setDefaultPerms] = useState<string[]>(permissionsAll.default);
  const [staffPerms, setStaffPerms] = useState<Record<string, string[]>>(
    permissionsAll.staff,
  );

  const togglePerm = (sid: string, field: string) => {
    onDirtyChange(true);
    if (!sid) {
      setDefaultPerms((prev) =>
        prev.includes(field) ? prev.filter((x) => x !== field) : [...prev, field],
      );
      return;
    }
    const current = staffPerms[sid] || defaultPerms;
    const next = current.includes(field)
      ? current.filter((x) => x !== field)
      : [...current, field];
    setStaffPerms((prev) => ({ ...prev, [sid]: next }));
  };

  const handleSavePermissions = async (sid: string) => {
    const fields = sid ? staffPerms[sid] || defaultPerms : defaultPerms;
    try {
      await apiRequest<{ fields: string[] }>(
        '/permissions',
        'POST',
        sid ? { staff_id: sid, fields } : { fields },
        token,
        DEFAULT_API,
      );
      onDirtyChange(false);
      onToast('Permission save ho gayi');
      await onReload();
    } catch (err) {
      if (err instanceof Error && err.name === 'UnauthorizedError') {
        onUnauthorized();
        return;
      }
      onToast(err instanceof Error ? err.message : 'Save nahi ho paya');
    }
  };

  const handleResetStaffPerm = async (sid: string) => {
    try {
      await apiRequest(
        '/permissions',
        'POST',
        { staff_id: sid, reset: true },
        token,
        DEFAULT_API,
      );
      onDirtyChange(false);
      setStaffPerms((prev) => {
        const next = { ...prev };
        delete next[sid];
        return next;
      });
      onToast('Default permission par wapas');
      await onReload();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Reset nahi ho paya');
    }
  };

  const handleAddStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = newName.trim();
    if (!cleanName || !newPhone.trim()) {
      onToast('Staff ka naam aur mobile number daalein');
      return;
    }
    setCreating(true);
    try {
      const res = await apiRequest<{ id: string; password: string }>(
        '/staff',
        'POST',
        { name: cleanName, phone: newPhone.trim(), role: newRole },
        token,
        DEFAULT_API,
      );
      setCredCard({
        id: res.id,
        password: res.password,
        name: cleanName,
        phone: newPhone.trim(),
      });
      setNewName('');
      setNewPhone('');
      await onReload();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      if (err instanceof Error && err.name === 'UnauthorizedError') {
        onUnauthorized();
        return;
      }
      onToast(err instanceof Error ? err.message : 'Staff add nahi ho paya');
    } finally {
      setCreating(false);
    }
  };

  const handleSetStatus = async (id: string, status: string) => {
    try {
      await apiRequest(
        `/staff/${encodeURIComponent(id)}/status`,
        'POST',
        { status },
        token,
        DEFAULT_API,
      );
      onToast('Status update ho gaya');
      await onReload();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Error');
    }
  };

  const handleChangePhone = async (id: string) => {
    const val = window.prompt('Naya mobile number (10 digit)');
    if (val === null) return;
    const phone = normalizePhone(val);
    if (!phone) {
      onToast('Sahi 10 digit number daalein');
      return;
    }
    try {
      await apiRequest(
        `/staff/${encodeURIComponent(id)}/phone`,
        'POST',
        { phone },
        token,
        DEFAULT_API,
      );
      onToast('Number badal gaya');
      await onReload();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Error');
    }
  };

  const handleResetPassword = async (
    s: StaffMember,
    changeId: boolean,
  ) => {
    const confirmed = window.confirm(
      `${s.name}${
        changeId
          ? ' ka naya ID aur password banayein?'
          : ' ka naya password banayein?'
      } Purana login band ho jayega.`,
    );
    if (!confirmed) return;
    try {
      const res = await apiRequest<{ id: string; password: string }>(
        `/staff/${encodeURIComponent(s.id)}/password`,
        'POST',
        { changeId },
        token,
        DEFAULT_API,
      );
      setCredCard({
        id: res.id,
        password: res.password,
        name: s.name,
        phone: s.phone,
      });
      await onReload();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Error');
    }
  };

  const waUrl = credCard
    ? `https://wa.me/91${credCard.phone.replace(/\D/g, '').slice(-10)}?text=${encodeURIComponent(
        `Namaste ${credCard.name}, JAJALI Business app ka login:\nApp: ${
          window.location.href.split('#')[0]
        }\nUser ID: ${credCard.id}\nPassword: ${credCard.password}`,
      )}`
    : '';

  return (
    <div className="space-y-5">
      {credCard && (
        <div className="bg-white dark:bg-[#171E1B] border border-[#0B7A4B]/40 dark:border-[#2FB375]/40 rounded-2xl p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-base font-semibold text-[#141A17] dark:text-[#ECF1EE]">
              {credCard.name} ka Login
            </h3>
            <button
              type="button"
              onClick={() => setCredCard(null)}
              className="text-xs text-[#5C6B63] hover:underline cursor-pointer"
            >
              Band karein
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm font-mono tabular-nums">
            <div className="p-3 rounded-xl bg-[#F6F8F7] dark:bg-[#0F1412]">
              <span className="text-xs text-[#5C6B63] dark:text-[#96A59D] block">
                User ID
              </span>
              <span className="font-semibold text-base">{credCard.id}</span>
            </div>
            <div className="p-3 rounded-xl bg-[#F6F8F7] dark:bg-[#0F1412]">
              <span className="text-xs text-[#5C6B63] dark:text-[#96A59D] block">
                Password
              </span>
              <span className="font-semibold text-base">{credCard.password}</span>
            </div>
          </div>
          <p className="text-xs text-[#5C6B63] dark:text-[#96A59D]">
            Ye password dobara nahi dikhega. Abhi staff ko bhej dein.
          </p>
          <a
            href={waUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-[44px] px-5 py-2.5 rounded-xl bg-[#0B7A4B] hover:bg-[#09663E] dark:bg-[#2FB375] dark:text-[#08150E] text-white text-sm font-semibold items-center justify-center"
          >
            WhatsApp par bhejein
          </a>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Add Staff */}
        <form
          onSubmit={handleAddStaff}
          className="lg:col-span-5 bg-white dark:bg-[#171E1B] border border-[#E2E7E4] dark:border-[#26302B] rounded-2xl p-5 space-y-3.5"
        >
          <h2 className="text-base font-semibold flex items-center gap-2">
            <UserPlus className="w-4 h-4 text-[#0B7A4B] dark:text-[#2FB375]" />
            <span>Naya Staff</span>
          </h2>
          <input
            type="text"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="Staff ka naam"
            className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-[#F6F8F7] dark:bg-[#0F1412] border border-[#DCE2DE] dark:border-[#2A352F] text-sm"
          />
          <input
            type="tel"
            inputMode="tel"
            value={newPhone}
            onChange={(e) => setNewPhone(e.target.value)}
            placeholder="Staff ka mobile number (10 digit)"
            className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-[#F6F8F7] dark:bg-[#0F1412] border border-[#DCE2DE] dark:border-[#2A352F] text-sm font-mono tabular-nums"
          />
          <select
            value={newRole}
            onChange={(e) =>
              setNewRole(e.target.value === 'admin' ? 'admin' : 'staff')
            }
            className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-[#F6F8F7] dark:bg-[#0F1412] border border-[#DCE2DE] dark:border-[#2A352F] text-sm"
          >
            <option value="staff">Staff</option>
            <option value="admin">Admin</option>
          </select>
          <button
            type="submit"
            disabled={creating}
            className="w-full min-h-[44px] px-5 py-2 rounded-xl bg-[#0B7A4B] hover:bg-[#09663E] dark:bg-[#2FB375] dark:text-[#08150E] text-white text-sm font-semibold cursor-pointer disabled:opacity-60"
          >
            {creating ? 'Ban raha hai...' : 'ID aur Password banayein'}
          </button>
        </form>

        {/* Default Permissions */}
        <div className="lg:col-span-7 bg-white dark:bg-[#171E1B] border border-[#E2E7E4] dark:border-[#26302B] rounded-2xl p-5 space-y-3.5">
          <div>
            <h2 className="text-base font-semibold flex items-center gap-2">
              <Shield className="w-4 h-4 text-[#0B7A4B] dark:text-[#2FB375]" />
              <span>Default Permission</span>
            </h2>
            <p className="text-xs text-[#5C6B63] dark:text-[#96A59D] mt-1">
              Jin staff ke liye alag permission set nahi hai, unke liye ye lagu hoti hai. Phone number aur staff assign staff kabhi nahi badal sakta.
            </p>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {PERMISSION_FIELDS.map(([key, label]) => (
              <label
                key={key}
                className="flex items-center gap-2 text-xs sm:text-sm py-1.5 cursor-pointer"
              >
                <input
                  type="checkbox"
                  checked={defaultPerms.includes(key)}
                  onChange={() => togglePerm('', key)}
                  className="w-4 h-4 accent-[#0B7A4B]"
                />
                <span>{label}</span>
              </label>
            ))}
          </div>
          <button
            type="button"
            onClick={() => handleSavePermissions('')}
            className="min-h-[44px] px-5 py-2 rounded-xl bg-[#0B7A4B] hover:bg-[#09663E] dark:bg-[#2FB375] dark:text-[#08150E] text-white text-sm font-semibold cursor-pointer"
          >
            Default save karein
          </button>
        </div>
      </div>

      {/* Staff List */}
      <div className="space-y-3">
        {staff.map((s) => {
          const hasCustom = Boolean(staffPerms[s.id]);
          const activeList = staffPerms[s.id] || defaultPerms;
          const isOpen = openPermStaffId === s.id;

          return (
            <div
              key={s.id}
              className="bg-white dark:bg-[#171E1B] border border-[#E2E7E4] dark:border-[#26302B] rounded-2xl p-5 space-y-4"
            >
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div className="min-w-0">
                  <div className="text-base font-semibold text-[#141A17] dark:text-[#ECF1EE]">
                    {s.name}
                  </div>
                  <div className="text-xs text-[#5C6B63] dark:text-[#96A59D] font-mono tabular-nums mt-0.5 flex flex-wrap items-center gap-x-1.5">
                    <span>{s.id}</span>
                    <span aria-hidden="true">·</span>
                    <span>{s.phone}</span>
                    <span aria-hidden="true">·</span>
                    <span>{s.role}</span>
                    <span aria-hidden="true">·</span>
                    <span
                      className={
                        s.status === 'blocked'
                          ? 'text-[#DC2626] dark:text-[#F87171] font-semibold'
                          : 'text-[#16A34A] dark:text-[#4ADE80]'
                      }
                    >
                      {s.status}
                    </span>
                    {s.role !== 'admin' && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>
                          {hasCustom ? 'alag permission' : 'default permission'}
                        </span>
                      </>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => onCallStaff(s)}
                    className="min-h-[42px] px-4 py-2 rounded-xl bg-[#0B7A4B] hover:bg-[#09663E] dark:bg-[#2FB375] dark:text-[#08150E] text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                  >
                    <Phone className="w-3.5 h-3.5" />
                    <span>Call</span>
                  </button>

                  {s.id !== currentUserId && s.role !== 'admin' && (
                    <>
                      {s.status === 'blocked' ? (
                        <button
                          type="button"
                          onClick={() => handleSetStatus(s.id, 'active')}
                          className="min-h-[42px] px-3.5 py-2 rounded-xl bg-[#0B7A4B] text-white text-xs font-medium cursor-pointer"
                        >
                          Unblock
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleSetStatus(s.id, 'blocked')}
                          className="min-h-[42px] px-3.5 py-2 rounded-xl bg-[#DC2626] text-white text-xs font-medium cursor-pointer"
                        >
                          Block
                        </button>
                      )}
                    </>
                  )}

                  {s.status === 'pending' && (
                    <button
                      type="button"
                      onClick={() => handleSetStatus(s.id, 'active')}
                      className="min-h-[42px] px-3.5 py-2 rounded-xl bg-[#0B7A4B] text-white text-xs font-medium cursor-pointer"
                    >
                      Approve
                    </button>
                  )}

                  {s.role !== 'admin' && (
                    <button
                      type="button"
                      onClick={() =>
                        setOpenPermStaffId((prev) => (prev === s.id ? '' : s.id))
                      }
                      className="min-h-[42px] px-3.5 py-2 rounded-xl border border-[#DCE2DE] dark:border-[#2A352F] text-xs font-medium cursor-pointer"
                    >
                      Permission
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => handleChangePhone(s.id)}
                    className="min-h-[42px] px-3.5 py-2 rounded-xl border border-[#DCE2DE] dark:border-[#2A352F] text-xs font-medium cursor-pointer"
                  >
                    Phone badlein
                  </button>

                  <button
                    type="button"
                    onClick={() => handleResetPassword(s, false)}
                    className="min-h-[42px] px-3.5 py-2 rounded-xl border border-[#DCE2DE] dark:border-[#2A352F] text-xs font-medium flex items-center gap-1 cursor-pointer"
                  >
                    <KeyRound className="w-3.5 h-3.5" />
                    <span>Naya Password</span>
                  </button>

                  {s.id !== currentUserId && (
                    <button
                      type="button"
                      onClick={() => handleResetPassword(s, true)}
                      className="min-h-[42px] px-3.5 py-2 rounded-xl border border-[#DCE2DE] dark:border-[#2A352F] text-xs font-medium cursor-pointer"
                    >
                      Naya ID + Password
                    </button>
                  )}
                </div>
              </div>

              {isOpen && s.role !== 'admin' && (
                <div className="pt-4 border-t border-[#E8ECEA] dark:border-[#242D28] space-y-3">
                  <div className="text-xs text-[#5C6B63] dark:text-[#96A59D]">
                    <strong className="text-[#141A17] dark:text-[#ECF1EE]">
                      {s.name}
                    </strong>{' '}
                    order mein kya badal sakta hai ({hasCustom ? 'alag permission' : 'default permission'}):
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {PERMISSION_FIELDS.map(([key, label]) => (
                      <label
                        key={key}
                        className="flex items-center gap-2 text-xs py-1 cursor-pointer"
                      >
                        <input
                          type="checkbox"
                          checked={activeList.includes(key)}
                          onChange={() => togglePerm(s.id, key)}
                          className="w-4 h-4 accent-[#0B7A4B]"
                        />
                        <span>{label}</span>
                      </label>
                    ))}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => handleSavePermissions(s.id)}
                      className="min-h-[40px] px-4 py-1.5 rounded-xl bg-[#0B7A4B] text-white text-xs font-semibold cursor-pointer"
                    >
                      Permission save
                    </button>
                    {hasCustom && (
                      <button
                        type="button"
                        onClick={() => handleResetStaffPerm(s.id)}
                        className="min-h-[40px] px-4 py-1.5 rounded-xl border border-[#DCE2DE] dark:border-[#2A352F] text-xs font-medium cursor-pointer"
                      >
                        Default par wapas
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};
