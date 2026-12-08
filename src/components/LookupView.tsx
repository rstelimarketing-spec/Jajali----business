import React, { useState } from 'react';
import { Ban, Search, Trash2 } from 'lucide-react';
import { BlockedNumber, Customer } from '../types/jajali';
import { apiRequest } from '../utils/api';
import { DEFAULT_API } from '../utils/constants';

interface LookupViewProps {
  token: string;
  blockedNumbers: BlockedNumber[];
  onReloadBlocked: () => Promise<void>;
  onToast: (msg: string) => void;
  onUnauthorized: () => void;
}

export const LookupView: React.FC<LookupViewProps> = ({
  token,
  blockedNumbers,
  onReloadBlocked,
  onToast,
  onUnauthorized,
}) => {
  const [lookupNumber, setLookupNumber] = useState('');
  const [lookupResult, setLookupResult] = useState<{
    customer?: Customer;
    spam?: { reason: string };
  } | null>(null);
  const [searching, setSearching] = useState(false);

  const [blockNumber, setBlockNumber] = useState('');
  const [blockReason, setBlockReason] = useState('');
  const [blocking, setBlocking] = useState(false);

  const handleLookup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!lookupNumber.trim()) return;
    setSearching(true);
    try {
      const res = await apiRequest<{
        customer?: Customer;
        spam?: { reason: string };
      }>(
        `/lookup?number=${encodeURIComponent(lookupNumber.trim())}`,
        'GET',
        undefined,
        token,
        DEFAULT_API,
      );
      setLookupResult(res);
    } catch (err) {
      if (err instanceof Error && err.name === 'UnauthorizedError') {
        onUnauthorized();
        return;
      }
      onToast(err instanceof Error ? err.message : 'Lookup failed');
    } finally {
      setSearching(false);
    }
  };

  const handleAddBlock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!blockNumber.trim()) return;
    setBlocking(true);
    try {
      await apiRequest(
        '/blocked',
        'POST',
        { number: blockNumber.trim(), reason: blockReason.trim() || 'spam' },
        token,
        DEFAULT_API,
      );
      setBlockNumber('');
      setBlockReason('');
      onToast('Spam list mein add ho gaya');
      await onReloadBlocked();
    } catch (err) {
      if (err instanceof Error && err.name === 'UnauthorizedError') {
        onUnauthorized();
        return;
      }
      onToast(err instanceof Error ? err.message : 'Add nahi ho paya');
    } finally {
      setBlocking(false);
    }
  };

  const handleRemoveBlock = async (id: string) => {
    try {
      await apiRequest(
        `/blocked/${encodeURIComponent(id)}/remove`,
        'POST',
        {},
        token,
        DEFAULT_API,
      );
      onToast('Hata diya gaya');
      await onReloadBlocked();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Hataya nahi ja saka');
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
      <form
        onSubmit={handleLookup}
        className="lg:col-span-5 bg-white dark:bg-[#171E1B] border border-[#E2E7E4] dark:border-[#26302B] rounded-2xl p-5 space-y-3.5"
      >
        <h2 className="text-base font-semibold flex items-center gap-2">
          <Search className="w-4 h-4 text-[#0B7A4B] dark:text-[#2FB375]" />
          <span>Number se Pehchaan</span>
        </h2>
        <input
          type="tel"
          inputMode="tel"
          value={lookupNumber}
          onChange={(e) => setLookupNumber(e.target.value)}
          placeholder="Number daalein"
          className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-[#F6F8F7] dark:bg-[#0F1412] border border-[#DCE2DE] dark:border-[#2A352F] text-sm font-mono tabular-nums"
        />
        <button
          type="submit"
          disabled={searching}
          className="min-h-[44px] px-5 py-2 rounded-xl bg-[#0B7A4B] hover:bg-[#09663E] dark:bg-[#2FB375] dark:text-[#08150E] text-white text-sm font-semibold cursor-pointer"
        >
          {searching ? 'Search ho raha hai...' : 'Search'}
        </button>

        {lookupResult && (
          <div className="p-3.5 rounded-xl bg-[#F6F8F7] dark:bg-[#0F1412] border border-[#DCE2DE] dark:border-[#2A352F] text-sm space-y-1">
            {lookupResult.customer ? (
              <div>
                <div className="font-semibold">{lookupResult.customer.name}</div>
                <div className="text-xs text-[#5C6B63] dark:text-[#96A59D] mt-0.5">
                  Status: {lookupResult.customer.status || '-'} · Staff:{' '}
                  {lookupResult.customer.assigned_to || '-'}
                </div>
                {lookupResult.customer.notes && (
                  <div className="text-xs mt-1 whitespace-pre-wrap">
                    {lookupResult.customer.notes}
                  </div>
                )}
              </div>
            ) : (
              <div className="text-xs text-[#5C6B63] dark:text-[#96A59D]">
                Customer list mein nahi hai
              </div>
            )}
            {lookupResult.spam && (
              <div className="text-xs font-semibold text-[#DC2626] dark:text-[#F87171]">
                SPAM: {lookupResult.spam.reason}
              </div>
            )}
          </div>
        )}
      </form>

      <div className="lg:col-span-7 space-y-4">
        <form
          onSubmit={handleAddBlock}
          className="bg-white dark:bg-[#171E1B] border border-[#E2E7E4] dark:border-[#26302B] rounded-2xl p-5 space-y-3.5"
        >
          <h2 className="text-base font-semibold flex items-center gap-2">
            <Ban className="w-4 h-4 text-[#DC2626]" />
            <span>Spam / Blocked Numbers</span>
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              type="tel"
              inputMode="tel"
              value={blockNumber}
              onChange={(e) => setBlockNumber(e.target.value)}
              placeholder="Number"
              className="min-h-[44px] px-3.5 py-2 rounded-xl bg-[#F6F8F7] dark:bg-[#0F1412] border border-[#DCE2DE] dark:border-[#2A352F] text-sm font-mono tabular-nums"
            />
            <input
              type="text"
              value={blockReason}
              onChange={(e) => setBlockReason(e.target.value)}
              placeholder="Reason (spam, galat call...)"
              className="min-h-[44px] px-3.5 py-2 rounded-xl bg-[#F6F8F7] dark:bg-[#0F1412] border border-[#DCE2DE] dark:border-[#2A352F] text-sm"
            />
          </div>
          <button
            type="submit"
            disabled={blocking}
            className="min-h-[44px] px-5 py-2 rounded-xl bg-[#DC2626] hover:bg-[#B91C1C] text-white text-sm font-semibold cursor-pointer"
          >
            {blocking ? 'Adding...' : 'Spam list mein Add karein'}
          </button>
        </form>

        <div className="bg-white dark:bg-[#171E1B] border border-[#E2E7E4] dark:border-[#26302B] rounded-2xl divide-y divide-[#E8ECEA] dark:divide-[#242D28]">
          {blockedNumbers.length === 0 ? (
            <div className="p-6 text-center text-xs text-[#5C6B63] dark:text-[#96A59D]">
              Koi blocked number nahi hai
            </div>
          ) : (
            blockedNumbers.map((b) => (
              <div
                key={b.id}
                className="p-4 flex items-center justify-between gap-3"
              >
                <div>
                  <div className="text-sm font-mono font-semibold tabular-nums">
                    {b.number}
                  </div>
                  <div className="text-xs text-[#5C6B63] dark:text-[#96A59D]">
                    {b.reason}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => handleRemoveBlock(b.id)}
                  className="min-h-[40px] px-3.5 py-1.5 rounded-xl border border-[#DCE2DE] dark:border-[#2A352F] text-xs font-medium flex items-center gap-1.5 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Hatayein</span>
                </button>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
