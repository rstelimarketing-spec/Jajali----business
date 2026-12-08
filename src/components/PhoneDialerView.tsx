import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Ban,
  Delete,
  MessageSquare,
  Phone,
  PhoneCall,
  Search,
  ShieldAlert,
  Smartphone,
} from 'lucide-react';
import {
  BlockedNumber,
  Customer,
  StaffMember,
  UserRole,
} from '../types/jajali';
import {
  apiRequest,
  dialPhoneNumber,
  getNativeCallLog,
  getNativeSimNames,
  isNativeApp,
  last10Digits,
} from '../utils/api';
import { CALL_STATUS_OPTIONS, DEFAULT_API } from '../utils/constants';

export interface ActiveDialTarget {
  type: 'customer' | 'staff';
  customer?: Customer;
  staff?: StaffMember;
}

interface PhoneDialerViewProps {
  role: UserRole;
  token: string;
  customers: Customer[];
  blockedNumbers: BlockedNumber[];
  permissions: string[];
  simIndex: 0 | 1;
  onChangeSim: (sim: 0 | 1) => void;
  selectedTarget: ActiveDialTarget | null;
  onSelectTarget: (target: ActiveDialTarget | null) => void;
  lastCallEnded: { num: string; dur: number } | null;
  onClearLastCall: () => void;
  onReloadCustomers: () => Promise<void>;
  onReloadBlocked: () => Promise<void>;
  onToast: (msg: string) => void;
  onUnauthorized: () => void;
}

const KEYPAD_KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '*', '0', '#'];

const CALL_TYPE_LABELS: Record<number, string> = {
  1: 'Incoming',
  2: 'Outgoing',
  3: 'Missed',
  5: 'Rejected',
};

export const PhoneDialerView: React.FC<PhoneDialerViewProps> = ({
  role,
  token,
  customers,
  blockedNumbers,
  permissions,
  simIndex,
  onChangeSim,
  selectedTarget,
  onSelectTarget,
  lastCallEnded,
  onClearLastCall,
  onReloadCustomers,
  onReloadBlocked,
  onToast,
  onUnauthorized,
}) => {
  const isAdmin = role === 'admin';
  const native = isNativeApp();
  const simNames = useMemo(() => getNativeSimNames(), []);
  const nativeLogs = useMemo(() => (native ? getNativeCallLog(40) : []), [native]);

  const [dialInput, setDialInput] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [calling, setCalling] = useState(false);

  // Post-call note state
  const [noteStatus, setNoteStatus] = useState('Interested');
  const [noteText, setNoteText] = useState('');
  const [savingNote, setSavingNote] = useState(false);

  const dialMatch = useMemo(() => {
    const p = last10Digits(dialInput);
    if (p.length < 10) return null;
    const customer = customers.find((c) => last10Digits(c.phone) === p);
    const spam = blockedNumbers.find((b) => last10Digits(b.number) === p);
    return { customer, spam };
  }, [dialInput, customers, blockedNumbers]);

  const filteredCustomers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return customers;
    return customers.filter((c) => {
      const hay = `${c.name || ''} ${c.id || ''} ${c.order_id || ''} ${
        isAdmin ? c.phone || '' : ''
      }`.toLowerCase();
      return hay.includes(q);
    });
  }, [customers, searchQuery, isAdmin]);

  const handleDialTargetCall = async () => {
    if (!selectedTarget) {
      onToast('Pehle customer ya staff chunein');
      return;
    }

    setCalling(true);
    try {
      let tel = '';
      if (selectedTarget.type === 'customer' && selectedTarget.customer) {
        const res = await apiRequest<{ tel: string }>(
          '/call',
          'POST',
          { customer_id: selectedTarget.customer.id },
          token,
          DEFAULT_API,
        );
        tel = res.tel;
      } else if (selectedTarget.type === 'staff' && selectedTarget.staff) {
        tel = selectedTarget.staff.phone;
      }

      const outcome = dialPhoneNumber(tel, simIndex);
      if (outcome.error) {
        onToast(outcome.error);
      } else if (outcome.mode === 'native') {
        onToast('Seedhe app se call lag rahi hai...');
      } else {
        onToast('Website par phone ka dialer khul raha hai...');
      }
    } catch (err) {
      if (err instanceof Error && err.name === 'UnauthorizedError') {
        onUnauthorized();
        return;
      }
      onToast(err instanceof Error ? err.message : 'Call nahi lag payi');
    } finally {
      setCalling(false);
    }
  };

  const handleKeypadCall = () => {
    if (!dialInput.trim()) {
      onToast('Number daalein');
      return;
    }
    const p = last10Digits(dialInput);
    const isSpam = blockedNumbers.some((b) => last10Digits(b.number) === p);
    if (isSpam) {
      onToast('Yeh number SPAM list mein hai — Lookup tab se check karein');
      return;
    }
    const outcome = dialPhoneNumber(dialInput, simIndex);
    if (outcome.error) onToast(outcome.error);
  };

  const handleMarkSpam = async (num: string) => {
    const reason = window.prompt('Spam reason', 'spam');
    if (reason === null) return;
    try {
      await apiRequest(
        '/blocked',
        'POST',
        { number: num, reason },
        token,
        DEFAULT_API,
      );
      await onReloadBlocked();
      onToast('Spam list mein add ho gaya');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Add nahi ho paya');
    }
  };

  const handleSavePostCallNote = async () => {
    if (!lastCallEnded) return;
    setSavingNote(true);
    try {
      let targetCustomer =
        selectedTarget?.type === 'customer' ? selectedTarget.customer : undefined;
      if (!targetCustomer && isAdmin && lastCallEnded.num) {
        const res = await apiRequest<{ customer?: Customer }>(
          `/lookup?number=${encodeURIComponent(lastCallEnded.num)}`,
          'GET',
          undefined,
          token,
          DEFAULT_API,
        );
        targetCustomer = res.customer;
      }
      if (!targetCustomer) {
        onToast('Customer nahi mila');
        return;
      }
      const oldNotes = targetCustomer.notes ? `${targetCustomer.notes}\n` : '';
      await apiRequest(
        `/customer/${encodeURIComponent(targetCustomer.id)}`,
        'PUT',
        {
          status: noteStatus,
          notes: `${oldNotes}${noteText}`.trim(),
        },
        token,
        DEFAULT_API,
      );
      setNoteText('');
      onClearLastCall();
      onToast('Call notes save ho gaye');
      await onReloadCustomers();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Save nahi ho paya');
    } finally {
      setSavingNote(false);
    }
  };

  const simSelectorBox = (
    <div className="p-3.5 rounded-xl bg-[#F6F8F7] dark:bg-[#0F1412] border border-[#DCE2DE] dark:border-[#2A352F] space-y-2.5">
      {native ? (
        <>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <label className="text-xs font-medium text-[#35403A] dark:text-[#C4D0C9]">
              Call kaun si SIM se lagayein?
            </label>
            <select
              value={String(simIndex)}
              onChange={(e) => onChangeSim(e.target.value === '1' ? 1 : 0)}
              className="min-h-[40px] px-3 py-1.5 rounded-lg bg-white dark:bg-[#171E1B] border border-[#DCE2DE] dark:border-[#2A352F] text-sm"
            >
              <option value="0">{simNames[0] || 'SIM 1'}</option>
              <option value="1">{simNames[1] || 'SIM 2'}</option>
            </select>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => window.Native?.enableCallerId?.()}
              className="min-h-[40px] px-3 py-1.5 rounded-lg border border-[#DCE2DE] dark:border-[#2A352F] bg-white dark:bg-[#171E1B] text-xs font-medium cursor-pointer"
            >
              Caller ID + Spam block ON karein
            </button>
            <button
              type="button"
              onClick={() => {
                if (window.Native?.enableOverlay?.()) {
                  onToast('Popup permission pehle se ON hai');
                }
              }}
              className="min-h-[40px] px-3 py-1.5 rounded-lg border border-[#DCE2DE] dark:border-[#2A352F] bg-white dark:bg-[#171E1B] text-xs font-medium cursor-pointer"
            >
              Caller ID Popup permission
            </button>
          </div>
        </>
      ) : (
        <div className="flex items-start gap-2.5 text-xs text-[#5C6B63] dark:text-[#96A59D] leading-relaxed">
          <Smartphone className="w-4 h-4 text-[#0B7A4B] dark:text-[#2FB375] shrink-0 mt-0.5" />
          <span>
            Website par Call dabane se phone ka dialer khulega (browser seedhe call nahi lagane deta). Seedhe in-app calling, SIM selection, Caller ID popup aur call log sirf Android APK mein chalte hain.
          </span>
        </div>
      )}
    </div>
  );

  // Selected Customer or Staff Call View
  if (selectedTarget) {
    const isCust = selectedTarget.type === 'customer' && selectedTarget.customer;
    const cust = selectedTarget.customer;
    const stf = selectedTarget.staff;
    const title = isCust
      ? cust!.name || cust!.id
      : stf?.name || stf?.id || 'Staff';
    const canWriteNotes =
      isAdmin || permissions.includes('notes') || permissions.includes('status');

    return (
      <div className="max-w-2xl mx-auto space-y-4">
        <div className="bg-white dark:bg-[#171E1B] border border-[#E2E7E4] dark:border-[#26302B] rounded-2xl p-6 space-y-5">
          <div className="flex items-start justify-between gap-4">
            <div>
              <div className="text-xs font-medium text-[#0B7A4B] dark:text-[#2FB375] mb-1">
                {isCust ? 'Selected Customer' : 'Selected Staff Member'}
              </div>
              <h2 className="text-xl font-bold text-[#141A17] dark:text-[#ECF1EE]">
                {title}
              </h2>
              <div className="text-xs text-[#5C6B63] dark:text-[#96A59D] font-mono tabular-nums mt-1 flex flex-wrap items-center gap-x-1.5">
                {isCust ? (
                  <>
                    <span>Order: {cust!.order_id || '-'}</span>
                    <span aria-hidden="true">·</span>
                    <span>ID: {cust!.id}</span>
                    {isAdmin && cust!.phone && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>{cust!.phone}</span>
                      </>
                    )}
                  </>
                ) : (
                  <>
                    <span>Staff ID: {stf?.id}</span>
                    {isAdmin && stf?.phone && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>{stf.phone}</span>
                      </>
                    )}
                  </>
                )}
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                onClearLastCall();
                onSelectTarget(null);
              }}
              className="min-h-[44px] px-3.5 py-2 rounded-xl border border-[#DCE2DE] dark:border-[#2A352F] text-sm font-medium flex items-center gap-1.5 cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Wapas</span>
            </button>
          </div>

          {!isAdmin && isCust && (
            <div className="text-xs text-[#5C6B63] dark:text-[#96A59D] p-3 rounded-xl bg-[#F6F8F7] dark:bg-[#0F1412] border border-[#E2E7E4] dark:border-[#26302B]">
              Privacy mode: Staff ko customer ka number nahi dikhta, sirf naam dikhta hai. Call dabane par call apne aap lag jayegi.
            </div>
          )}

          {isCust && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
              <div className="p-3 rounded-xl bg-[#F6F8F7] dark:bg-[#0F1412]">
                <div className="text-xs text-[#5C6B63] dark:text-[#96A59D]">Status</div>
                <div className="font-medium mt-0.5">{cust!.status || '-'}</div>
              </div>
              <div className="p-3 rounded-xl bg-[#F6F8F7] dark:bg-[#0F1412]">
                <div className="text-xs text-[#5C6B63] dark:text-[#96A59D]">Follow-up</div>
                <div className="font-medium font-mono tabular-nums mt-0.5">
                  {cust!.followup || '-'}
                </div>
              </div>
              {cust!.notes && (
                <div className="sm:col-span-2 p-3 rounded-xl bg-[#F6F8F7] dark:bg-[#0F1412]">
                  <div className="text-xs text-[#5C6B63] dark:text-[#96A59D]">Notes</div>
                  <div className="text-sm whitespace-pre-wrap mt-0.5">{cust!.notes}</div>
                </div>
              )}
            </div>
          )}

          {simSelectorBox}

          <button
            type="button"
            onClick={handleDialTargetCall}
            disabled={calling}
            className="w-full min-h-[52px] px-6 py-3 rounded-xl bg-[#0B7A4B] hover:bg-[#09663E] dark:bg-[#2FB375] dark:hover:bg-[#269A64] dark:text-[#08150E] text-white font-semibold text-base flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-60"
          >
            <PhoneCall className="w-5 h-5" />
            <span>
              {calling
                ? 'Call lag rahi hai...'
                : native
                ? `Call ${title} (In-App Direct)`
                : `Call ${title}`}
            </span>
          </button>

          {/* Post-call disposition box triggered by Native onCallEnd */}
          {lastCallEnded && isCust && (
            <div className="p-4 rounded-xl bg-[#F6F8F7] dark:bg-[#0F1412] border border-[#0B7A4B]/30 dark:border-[#2FB375]/35 space-y-3">
              <div className="flex items-center justify-between text-sm font-semibold">
                <span>
                  Call khatam: {isAdmin ? lastCallEnded.num : title} (
                  <span className="font-mono tabular-nums">{lastCallEnded.dur}s</span>)
                </span>
                <button
                  type="button"
                  onClick={onClearLastCall}
                  className="text-xs text-[#5C6B63] hover:underline cursor-pointer"
                >
                  Band karein
                </button>
              </div>
              {canWriteNotes && (
                <>
                  <select
                    value={noteStatus}
                    onChange={(e) => setNoteStatus(e.target.value)}
                    className="w-full min-h-[42px] px-3 py-2 rounded-lg bg-white dark:bg-[#171E1B] border border-[#DCE2DE] dark:border-[#2A352F] text-sm"
                  >
                    {CALL_STATUS_OPTIONS.filter(Boolean).map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                  <textarea
                    rows={2}
                    value={noteText}
                    onChange={(e) => setNoteText(e.target.value)}
                    placeholder="Call notes likhein..."
                    className="w-full px-3 py-2 rounded-lg bg-white dark:bg-[#171E1B] border border-[#DCE2DE] dark:border-[#2A352F] text-sm"
                  />
                  <button
                    type="button"
                    onClick={handleSavePostCallNote}
                    disabled={savingNote}
                    className="min-h-[42px] px-4 py-2 rounded-lg bg-[#0B7A4B] text-white text-sm font-medium cursor-pointer"
                  >
                    {savingNote ? 'Saving...' : 'Notes save karein'}
                  </button>
                </>
              )}
            </div>
          )}
        </div>
      </div>
    );
  }

  // Default Phone Tab: Admin Keypad + Customer Quick-Call List
  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {isAdmin && (
        <div className="lg:col-span-5 space-y-4">
          <div className="bg-white dark:bg-[#171E1B] border border-[#E2E7E4] dark:border-[#26302B] rounded-2xl p-5 space-y-4">
            <div className="text-center space-y-1 min-h-[58px] flex flex-col justify-center">
              <div className="text-2xl font-mono font-semibold tabular-nums tracking-wide text-[#141A17] dark:text-[#ECF1EE] min-h-[32px]">
                {dialInput || '\u00A0'}
              </div>
              <div className="text-xs min-h-[18px]">
                {dialMatch ? (
                  <span className="inline-flex items-center gap-1.5">
                    <span className="text-[#16A34A] dark:text-[#4ADE80] font-medium">
                      {dialMatch.customer
                        ? `Matched: ${dialMatch.customer.name}`
                        : 'Unknown number'}
                    </span>
                    {dialMatch.spam && (
                      <span className="text-[#DC2626] dark:text-[#F87171] font-semibold inline-flex items-center gap-1">
                        <AlertTriangle className="w-3.5 h-3.5" />
                        SPAM: {dialMatch.spam.reason}
                      </span>
                    )}
                  </span>
                ) : (
                  <span className="text-[#5C6B63] dark:text-[#96A59D]">
                    App Keypad
                  </span>
                )}
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2.5">
              {KEYPAD_KEYS.map((key) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setDialInput((prev) => prev + key)}
                  className="min-h-[52px] rounded-xl bg-[#F6F8F7] dark:bg-[#0F1412] hover:bg-[#EAEFED] dark:hover:bg-[#1D2622] border border-[#DCE2DE] dark:border-[#2A352F] text-xl font-mono font-semibold text-[#141A17] dark:text-[#ECF1EE] transition-colors cursor-pointer active:scale-[0.98]"
                >
                  {key}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-3 gap-2.5">
              <button
                type="button"
                onClick={() => setDialInput((prev) => prev.slice(0, -1))}
                className="min-h-[48px] rounded-xl border border-[#DCE2DE] dark:border-[#2A352F] bg-[#F6F8F7] dark:bg-[#0F1412] flex items-center justify-center text-[#35403A] dark:text-[#C4D0C9] cursor-pointer"
                aria-label="Backspace"
              >
                <Delete className="w-5 h-5" />
              </button>
              <button
                type="button"
                onClick={handleKeypadCall}
                className="min-h-[48px] rounded-xl bg-[#0B7A4B] hover:bg-[#09663E] dark:bg-[#2FB375] dark:text-[#08150E] text-white font-semibold text-sm flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Phone className="w-4 h-4" />
                <span>Call</span>
              </button>
              <a
                href={dialInput ? `sms:${dialInput}` : '#'}
                onClick={(e) => {
                  if (!dialInput) {
                    e.preventDefault();
                    onToast('Number daalein');
                  }
                }}
                className="min-h-[48px] rounded-xl border border-[#DCE2DE] dark:border-[#2A352F] bg-[#F6F8F7] dark:bg-[#0F1412] flex items-center justify-center gap-1.5 text-sm font-medium text-[#35403A] dark:text-[#C4D0C9]"
              >
                <MessageSquare className="w-4 h-4" />
                <span>SMS</span>
              </a>
            </div>
          </div>

          {native && (
            <div className="bg-white dark:bg-[#171E1B] border border-[#E2E7E4] dark:border-[#26302B] rounded-2xl p-5 space-y-3">
              <h3 className="text-sm font-semibold text-[#141A17] dark:text-[#ECF1EE]">
                Phone Recents (Device Log)
              </h3>
              {nativeLogs.length === 0 ? (
                <p className="text-xs text-[#5C6B63] dark:text-[#96A59D]">
                  Call log nahi mila (permission check karein)
                </p>
              ) : (
                <div className="divide-y divide-[#E8ECEA] dark:divide-[#242D28]">
                  {nativeLogs.map((entry, idx) => {
                    const p = last10Digits(entry.n);
                    const matchedCustomer = customers.find(
                      (c) => last10Digits(c.phone) === p,
                    );
                    const isSpam = blockedNumbers.some(
                      (b) => last10Digits(b.number) === p,
                    );
                    return (
                      <div
                        key={`${entry.n}-${entry.t}-${idx}`}
                        className="py-2.5 flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="text-sm font-medium truncate">
                            {matchedCustomer
                              ? matchedCustomer.name
                              : entry.name || entry.n || 'Unknown'}
                            {isSpam && (
                              <span className="ml-2 text-xs font-semibold text-[#DC2626] dark:text-[#F87171]">
                                SPAM
                              </span>
                            )}
                          </div>
                          <div className="text-xs text-[#5C6B63] dark:text-[#96A59D] font-mono tabular-nums">
                            {CALL_TYPE_LABELS[entry.type] || 'Call'} ·{' '}
                            {new Date(entry.t).toLocaleString('en-IN')}
                            {entry.d ? ` · ${entry.d}s` : ''}
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              setDialInput(entry.n);
                              window.scrollTo({ top: 0, behavior: 'smooth' });
                            }}
                            className="min-h-[40px] min-w-[40px] rounded-lg border border-[#DCE2DE] dark:border-[#2A352F] flex items-center justify-center cursor-pointer"
                            aria-label="Dial"
                          >
                            <Phone className="w-4 h-4 text-[#0B7A4B] dark:text-[#2FB375]" />
                          </button>
                          {!isSpam && entry.n && (
                            <button
                              type="button"
                              onClick={() => handleMarkSpam(entry.n)}
                              className="min-h-[40px] min-w-[40px] rounded-lg border border-[#DCE2DE] dark:border-[#2A352F] flex items-center justify-center text-[#DC2626] cursor-pointer"
                              aria-label="Mark Spam"
                            >
                              <Ban className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      <div className={isAdmin ? 'lg:col-span-7 space-y-4' : 'lg:col-span-12 space-y-4'}>
        <div className="bg-white dark:bg-[#171E1B] border border-[#E2E7E4] dark:border-[#26302B] rounded-2xl p-5 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-[#141A17] dark:text-[#ECF1EE]">
                Customer chunein
              </h2>
              <p className="text-xs text-[#5C6B63] dark:text-[#96A59D] mt-0.5">
                {isAdmin
                  ? 'Call dabane par app ka Phone dialer khulta hai'
                  : 'Staff ko customer ka number nahi dikhta, sirf naam dikhta hai — Call dabane par call lag jati hai'}
              </p>
            </div>
            {!isAdmin && (
              <ShieldAlert className="w-4 h-4 text-[#0B7A4B] dark:text-[#2FB375] shrink-0 mt-1" />
            )}
          </div>

          {simSelectorBox}

          <div className="relative">
            <Search className="w-4 h-4 text-[#6B7A72] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={`Search (naam / ID / order${isAdmin ? ' / number' : ''})`}
              className="w-full min-h-[44px] pl-10 pr-3.5 py-2 rounded-xl bg-[#F6F8F7] dark:bg-[#0F1412] border border-[#DCE2DE] dark:border-[#2A352F] text-sm"
            />
          </div>
        </div>

        <div className="bg-white dark:bg-[#171E1B] border border-[#E2E7E4] dark:border-[#26302B] rounded-2xl divide-y divide-[#E8ECEA] dark:divide-[#242D28]">
          {filteredCustomers.length === 0 ? (
            <div className="p-8 text-center text-sm text-[#5C6B63] dark:text-[#96A59D]">
              Koi customer nahi mila
            </div>
          ) : (
            filteredCustomers.map((c) => (
              <div
                key={c.id}
                className="p-4 flex items-center justify-between gap-3 hover:bg-[#F6F8F7]/60 dark:hover:bg-[#0F1412]/50 transition-colors"
              >
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-[#141A17] dark:text-[#ECF1EE] truncate">
                    {c.name || c.id}
                  </div>
                  <div className="text-xs text-[#5C6B63] dark:text-[#96A59D] font-mono tabular-nums mt-0.5 truncate">
                    Order: {c.order_id || '-'} · ID: {c.id}
                    {c.status ? ` · ${c.status}` : ''}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onSelectTarget({ type: 'customer', customer: c })}
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-[#0B7A4B] hover:bg-[#09663E] dark:bg-[#2FB375] dark:hover:bg-[#269A64] dark:text-[#08150E] text-white text-sm font-semibold flex items-center gap-1.5 shrink-0 cursor-pointer whitespace-nowrap"
                >
                  <Phone className="w-4 h-4 shrink-0" />
                  <span>Call</span>
                </button>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
