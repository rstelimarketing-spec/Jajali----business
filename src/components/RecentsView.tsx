import React from 'react';
import { PhoneIncoming } from 'lucide-react';
import { CallHistoryItem, UserRole } from '../types/jajali';

interface RecentsViewProps {
  history: CallHistoryItem[];
  role: UserRole;
}

export const RecentsView: React.FC<RecentsViewProps> = ({ history, role }) => {
  const isAdmin = role === 'admin';

  if (history.length === 0) {
    return (
      <div className="bg-white dark:bg-[#171E1B] border border-[#E2E7E4] dark:border-[#26302B] rounded-2xl p-10 text-center">
        <PhoneIncoming className="w-6 h-6 text-[#6B7A72] mx-auto mb-2" />
        <p className="text-sm font-medium text-[#141A17] dark:text-[#ECF1EE]">
          Abhi koi call nahi
        </p>
      </div>
    );
  }

  return (
    <div className="bg-white dark:bg-[#171E1B] border border-[#E2E7E4] dark:border-[#26302B] rounded-2xl divide-y divide-[#E8ECEA] dark:divide-[#242D28]">
      {history.map((item, idx) => (
        <div
          key={`${item.customer_name}-${item.time}-${idx}`}
          className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
        >
          <div>
            <div className="text-sm font-semibold text-[#141A17] dark:text-[#ECF1EE]">
              {item.customer_name}
            </div>
            <div className="text-xs text-[#5C6B63] dark:text-[#96A59D] font-mono tabular-nums mt-0.5 flex flex-wrap items-center gap-x-1.5">
              <span>{new Date(item.time).toLocaleString('en-IN')}</span>
              <span aria-hidden="true">·</span>
              <span>{item.direction}</span>
              <span aria-hidden="true">·</span>
              <span>{item.status}</span>
              {item.duration ? (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{item.duration}s</span>
                </>
              ) : null}
              {isAdmin && item.staff_id ? (
                <>
                  <span aria-hidden="true">·</span>
                  <span>Staff: {item.staff_id}</span>
                </>
              ) : null}
            </div>
          </div>
        </div>
      ))}
    </div>
  );
};
