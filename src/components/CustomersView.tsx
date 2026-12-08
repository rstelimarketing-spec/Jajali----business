import React, { useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  FileSpreadsheet,
  Phone,
  Plus,
  Save,
  Search,
  Upload,
  X,
} from 'lucide-react';
import { Customer, ImportPreview, UserRole } from '../types/jajali';
import { apiRequest } from '../utils/api';
import {
  CALL_STATUS_OPTIONS,
  CUSTOMER_FIELDS,
  DEFAULT_API,
  ORDER_STATUS_OPTIONS,
} from '../utils/constants';
import {
  buildImportPreview,
  parseTextData,
  parseUploadedFile,
} from '../utils/importer';

interface CustomersViewProps {
  customers: Customer[];
  permissions: string[];
  role: UserRole;
  token: string;
  onCallCustomer: (customer: Customer) => void;
  onReload: () => Promise<void>;
  onDirtyChange: (dirty: boolean) => void;
  onToast: (msg: string) => void;
  onUnauthorized: () => void;
}

export const CustomersView: React.FC<CustomersViewProps> = ({
  customers,
  permissions,
  role,
  token,
  onCallCustomer,
  onReload,
  onDirtyChange,
  onToast,
  onUnauthorized,
}) => {
  const isAdmin = role === 'admin';
  const [query, setQuery] = useState('');
  const [showAddForm, setShowAddForm] = useState(false);
  const [showUploadBox, setShowUploadBox] = useState(false);

  // Add customer state
  const [newCustomer, setNewCustomer] = useState<Record<string, string>>({
    name: '',
    phone: '',
    assigned_to: '',
    order_status: '',
  });
  const [adding, setAdding] = useState(false);

  // Upload state
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [pasteText, setPasteText] = useState('');
  const [uploadStatus, setUploadStatus] = useState('');
  const [uploadError, setUploadError] = useState('');
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [uploading, setUploading] = useState(false);

  // Local edits per customer card
  const [edits, setEdits] = useState<Record<string, Record<string, string>>>({});
  const [savingId, setSavingId] = useState<string | null>(null);

  const filteredCustomers = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return customers;
    return customers.filter((c) => {
      const hay = `${c.name || ''} ${c.id || ''} ${c.order_id || ''} ${
        isAdmin ? c.phone || '' : ''
      }`.toLowerCase();
      return hay.includes(q);
    });
  }, [customers, query, isAdmin]);

  const canEdit = (field: string) => isAdmin || permissions.includes(field);

  const getFieldValue = (c: Customer, field: string): string => {
    if (edits[c.id] && field in edits[c.id]) {
      return edits[c.id][field];
    }
    return c[field] ?? '';
  };

  const setFieldValue = (customerId: string, field: string, value: string) => {
    onDirtyChange(true);
    setEdits((prev) => ({
      ...prev,
      [customerId]: {
        ...(prev[customerId] || {}),
        [field]: value,
      },
    }));
  };

  const saveCustomer = async (c: Customer, overrideField?: { key: string; value: string }) => {
    const payload: Record<string, string> = {};
    const editableKeys = [
      ...(isAdmin ? ['name', 'phone', 'assigned_to'] : canEdit('name') ? ['name'] : []),
      ...CUSTOMER_FIELDS.map(([k]) => k).filter((k) => canEdit(k)),
      ...(canEdit('order_status') ? ['order_status'] : []),
      ...(canEdit('status') ? ['status'] : []),
      ...(canEdit('notes') ? ['notes'] : []),
      ...(canEdit('followup') ? ['followup'] : []),
    ];

    for (const key of editableKeys) {
      payload[key] =
        overrideField && overrideField.key === key
          ? overrideField.value
          : getFieldValue(c, key);
    }

    setSavingId(c.id);
    try {
      const res = await apiRequest<{ changed?: boolean }>(
        `/customer/${encodeURIComponent(c.id)}`,
        'PUT',
        payload,
        token,
        DEFAULT_API,
      );
      onDirtyChange(false);
      onToast(res?.changed ? 'Save ho gaya' : 'Koi badlav nahi');
      await onReload();
    } catch (err) {
      if (err instanceof Error && err.name === 'UnauthorizedError') {
        onUnauthorized();
        return;
      }
      onToast(err instanceof Error ? err.message : 'Save nahi ho paya');
    } finally {
      setSavingId(null);
    }
  };

  const handleAddCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    setAdding(true);
    try {
      const res = await apiRequest<{ order_id: string }>(
        '/customers',
        'POST',
        newCustomer,
        token,
        DEFAULT_API,
      );
      onToast(`Add ho gaya · Order ID: ${res.order_id}`);
      setNewCustomer({ name: '', phone: '', assigned_to: '', order_status: '' });
      setShowAddForm(false);
      await onReload();
    } catch (err) {
      if (err instanceof Error && err.name === 'UnauthorizedError') {
        onUnauthorized();
        return;
      }
      onToast(err instanceof Error ? err.message : 'Customer add nahi ho paya');
    } finally {
      setAdding(false);
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadError('');
    setUploadStatus('File padh rahe hain...');
    setPreview(null);
    try {
      const parsed = await parseUploadedFile(file);
      const nextPreview = buildImportPreview(parsed, customers);
      setPreview(nextPreview);
      setUploadStatus('');
    } catch (err) {
      setUploadStatus('');
      const message =
        err instanceof Error
          ? err.message
          : 'Is file se data nahi nikla. Excel/CSV/VCF mein save karke try karein';
      setUploadError(message);
      onToast(message);
    } finally {
      e.target.value = '';
    }
  };

  const handleParsePaste = () => {
    setUploadError('');
    if (!pasteText.trim()) {
      onToast('Pehle data paste karein');
      return;
    }
    const parsed = parseTextData(pasteText);
    const nextPreview = buildImportPreview(parsed, customers);
    setPreview(nextPreview);
  };

  const handleConfirmImport = async () => {
    if (!preview || !preview.validRows.length || uploading) return;
    setUploading(true);
    setUploadError('');
    const rows = preview.validRows;
    const batchSize = 50;
    let addedTotal = 0;
    let failedTotal = 0;
    let lastError = '';

    for (let i = 0; i < rows.length; i += batchSize) {
      const batch = rows.slice(i, i + batchSize);
      let done = false;
      for (let attempt = 0; attempt < 3 && !done; attempt++) {
        setUploadStatus(
          `Save ho raha hai: ${Math.min(i + batchSize, rows.length)} / ${rows.length}${
            attempt > 0 ? ` (dobara koshish ${attempt})` : ''
          }`,
        );
        try {
          const res = await apiRequest<{ added: number }>(
            '/customers/bulk',
            'POST',
            { rows: batch },
            token,
            DEFAULT_API,
          );
          addedTotal += res.added;
          done = true;
        } catch (err) {
          if (err instanceof Error && err.name === 'UnauthorizedError') {
            setUploading(false);
            onUnauthorized();
            return;
          }
          lastError = err instanceof Error ? err.message : 'Network error';
          await new Promise((r) => setTimeout(r, 2000));
        }
      }
      if (!done) failedTotal += batch.length;
    }

    setUploading(false);
    setPreview(null);
    if (failedTotal > 0) {
      setUploadStatus('');
      setUploadError(
        `${addedTotal} save hue, ${failedTotal} fail (${lastError}). Wahi file dobara upload karein, jo save ho chuke woh duplicate ginenge.`,
      );
    } else {
      setUploadStatus('');
      setPasteText('');
      onToast(`${addedTotal} customers save ho gaye`);
      await onReload();
    }
  };

  return (
    <div className="space-y-5">
      {/* Toolbar: Search + Admin actions */}
      <div className="bg-white dark:bg-[#171E1B] border border-[#E2E7E4] dark:border-[#26302B] rounded-2xl p-4">
        <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-[#6B7A72] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={`Search (naam / ID / order${isAdmin ? ' / number' : ''})`}
              className="w-full min-h-[44px] pl-10 pr-3.5 py-2 rounded-xl bg-[#F6F8F7] dark:bg-[#0F1412] border border-[#DCE2DE] dark:border-[#2A352F] text-sm focus:outline-none focus:ring-2 focus:ring-[#0B7A4B] dark:focus:ring-[#2FB375]"
            />
          </div>

          {isAdmin && (
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setShowUploadBox((v) => !v);
                  setShowAddForm(false);
                }}
                className={`min-h-[44px] px-4 py-2 rounded-xl border text-sm font-medium flex items-center gap-2 transition-colors whitespace-nowrap cursor-pointer ${
                  showUploadBox
                    ? 'bg-[#0B7A4B] text-white border-[#0B7A4B] dark:bg-[#2FB375] dark:text-[#08150E] dark:border-[#2FB375]'
                    : 'bg-[#F6F8F7] dark:bg-[#0F1412] border-[#DCE2DE] dark:border-[#2A352F] text-[#141A17] dark:text-[#ECF1EE] hover:bg-[#ECEFED] dark:hover:bg-[#1D2622]'
                }`}
              >
                <Upload className="w-4 h-4 shrink-0" />
                <span>Data Upload</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowAddForm((v) => !v);
                  setShowUploadBox(false);
                }}
                className={`min-h-[44px] px-4 py-2 rounded-xl border text-sm font-medium flex items-center gap-2 transition-colors whitespace-nowrap cursor-pointer ${
                  showAddForm
                    ? 'bg-[#0B7A4B] text-white border-[#0B7A4B] dark:bg-[#2FB375] dark:text-[#08150E] dark:border-[#2FB375]'
                    : 'bg-[#F6F8F7] dark:bg-[#0F1412] border-[#DCE2DE] dark:border-[#2A352F] text-[#141A17] dark:text-[#ECF1EE] hover:bg-[#ECEFED] dark:hover:bg-[#1D2622]'
                }`}
              >
                <Plus className="w-4 h-4 shrink-0" />
                <span>Naya Customer</span>
              </button>
            </div>
          )}
        </div>

        <div className="mt-2.5 flex items-center justify-between text-xs text-[#5C6B63] dark:text-[#96A59D] font-mono tabular-nums">
          <span>
            {filteredCustomers.length} customers
            {query.trim() ? ` · "${query.trim()}"` : ''}
          </span>
          {!isAdmin && <span>Staff privacy mode · Number hidden</span>}
        </div>
      </div>

      {/* Admin: Multi-format smart uploader */}
      {isAdmin && showUploadBox && (
        <div className="bg-white dark:bg-[#171E1B] border border-[#E2E7E4] dark:border-[#26302B] rounded-2xl p-5 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-[#141A17] dark:text-[#ECF1EE] flex items-center gap-2">
                <FileSpreadsheet className="w-4 h-4 text-[#0B7A4B] dark:text-[#2FB375]" />
                <span>Data Upload (Excel, CSV, TXT, JSON, VCF)</span>
              </h2>
              <p className="text-xs text-[#5C6B63] dark:text-[#96A59D] mt-1 leading-relaxed">
                Columns apne aap pehchane jate hain (Naam, Phone, Staff ID, State, District, Pincode, Product, Amount...). +91 / 0 / spaces hatakar 10-digit number clean hota hai, Naam Title Case mein hota hai, aur duplicate hat jate hain.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowUploadBox(false)}
              className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-[#5C6B63] hover:bg-[#F0F3F1] dark:hover:bg-[#222B27] cursor-pointer"
              aria-label="Band karein"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-2">
              <input
                ref={fileInputRef}
                type="file"
                accept="*/*"
                onChange={handleFileChange}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={uploading}
                className="w-full min-h-[96px] border border-dashed border-[#BFCAC4] dark:border-[#34423B] rounded-xl p-4 flex flex-col items-center justify-center gap-1.5 text-sm text-[#35403A] dark:text-[#C4D0C9] hover:border-[#0B7A4B] dark:hover:border-[#2FB375] bg-[#F6F8F7] dark:bg-[#0F1412] transition-colors cursor-pointer"
              >
                <Upload className="w-5 h-5 text-[#0B7A4B] dark:text-[#2FB375]" />
                <span className="font-medium">File chunein (xlsx, xls, ods, csv, txt, json, vcf)</span>
                <span className="text-xs text-[#5C6B63] dark:text-[#96A59D]">
                  Excel ke liye internet chahiye · PDF, Word aur photo direct nahi padhe jate
                </span>
              </button>
            </div>

            <div className="space-y-2">
              <textarea
                rows={3}
                value={pasteText}
                onChange={(e) => setPasteText(e.target.value)}
                placeholder="Ya yahan seedhe WhatsApp / Excel se copy kiya data paste karein..."
                className="w-full p-3 rounded-xl bg-[#F6F8F7] dark:bg-[#0F1412] border border-[#DCE2DE] dark:border-[#2A352F] text-sm focus:outline-none focus:ring-2 focus:ring-[#0B7A4B] dark:focus:ring-[#2FB375]"
              />
              <button
                type="button"
                onClick={handleParsePaste}
                disabled={uploading}
                className="min-h-[42px] px-4 py-2 rounded-xl border border-[#DCE2DE] dark:border-[#2A352F] bg-[#F6F8F7] dark:bg-[#0F1412] text-sm font-medium hover:bg-[#ECEFED] dark:hover:bg-[#1D2622] transition-colors cursor-pointer"
              >
                Paste kiya data check karein
              </button>
            </div>
          </div>

          {uploadStatus && (
            <div className="text-sm font-medium text-[#0B7A4B] dark:text-[#2FB375]">
              {uploadStatus}
            </div>
          )}

          {uploadError && (
            <div className="flex items-start gap-2.5 p-3.5 rounded-xl bg-[#DC2626]/10 border border-[#DC2626]/25 text-sm text-[#B91C1C] dark:text-[#FCA5A5]">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{uploadError}</span>
            </div>
          )}

          {preview && (
            <div className="p-4 rounded-xl bg-[#F6F8F7] dark:bg-[#0F1412] border border-[#DCE2DE] dark:border-[#2A352F] space-y-3">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm font-mono tabular-nums">
                <span className="font-semibold text-[#16A34A] dark:text-[#4ADE80] flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4" />
                  {preview.validRows.length} sahi
                </span>
                <span className="text-[#D97706] dark:text-[#FBBF24]">
                  · {preview.duplicateCount} duplicate
                </span>
                <span className="text-[#DC2626] dark:text-[#F87171]">
                  · {preview.invalidCount} galat/khali number (skip)
                </span>
              </div>

              {preview.validRows.length > 0 ? (
                <>
                  <div className="text-xs text-[#5C6B63] dark:text-[#96A59D] space-y-1 font-mono tabular-nums">
                    {preview.validRows.slice(0, 4).map((r, i) => (
                      <div key={`${r.phone}-${i}`} className="truncate">
                        {r.name} · {r.phone}
                        {r.assigned_to ? ` · Staff: ${r.assigned_to}` : ''}
                        {r.state ? ` · ${r.state}` : ''}
                      </div>
                    ))}
                    {preview.validRows.length > 4 && (
                      <div>...aur {preview.validRows.length - 4} customers</div>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-2 pt-1">
                    <button
                      type="button"
                      onClick={handleConfirmImport}
                      disabled={uploading}
                      className="min-h-[44px] px-5 py-2 rounded-xl bg-[#0B7A4B] hover:bg-[#09663E] dark:bg-[#2FB375] dark:text-[#08150E] text-white text-sm font-semibold transition-colors cursor-pointer disabled:opacity-60"
                    >
                      {uploading
                        ? 'Save ho raha hai...'
                        : `${preview.validRows.length} customers save karein`}
                    </button>
                    <button
                      type="button"
                      onClick={() => setPreview(null)}
                      disabled={uploading}
                      className="min-h-[44px] px-4 py-2 rounded-xl border border-[#DCE2DE] dark:border-[#2A352F] text-sm font-medium cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                </>
              ) : (
                <div className="text-sm text-[#5C6B63] dark:text-[#96A59D]">
                  Koi sahi 10 digit number nahi mila ({preview.duplicateCount} duplicate,{' '}
                  {preview.invalidCount} galat).
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Admin: Add New Customer */}
      {isAdmin && showAddForm && (
        <form
          onSubmit={handleAddCustomer}
          className="bg-white dark:bg-[#171E1B] border border-[#E2E7E4] dark:border-[#26302B] rounded-2xl p-5 space-y-4"
        >
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-semibold text-[#141A17] dark:text-[#ECF1EE]">
                Naya Customer
              </h2>
              <p className="text-xs text-[#5C6B63] dark:text-[#96A59D]">
                Order ID apne aap ban jayegi
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowAddForm(false)}
              className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-[#5C6B63] hover:bg-[#F0F3F1] dark:hover:bg-[#222B27] cursor-pointer"
              aria-label="Band karein"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            <input
              type="text"
              value={newCustomer.name || ''}
              onChange={(e) => setNewCustomer((p) => ({ ...p, name: e.target.value }))}
              placeholder="Naam"
              className="min-h-[44px] px-3.5 py-2 rounded-xl bg-[#F6F8F7] dark:bg-[#0F1412] border border-[#DCE2DE] dark:border-[#2A352F] text-sm"
            />
            <input
              type="tel"
              inputMode="tel"
              value={newCustomer.phone || ''}
              onChange={(e) => setNewCustomer((p) => ({ ...p, phone: e.target.value }))}
              placeholder="Phone (10 digit)"
              className="min-h-[44px] px-3.5 py-2 rounded-xl bg-[#F6F8F7] dark:bg-[#0F1412] border border-[#DCE2DE] dark:border-[#2A352F] text-sm font-mono tabular-nums"
            />
            <input
              type="text"
              value={newCustomer.assigned_to || ''}
              onChange={(e) =>
                setNewCustomer((p) => ({ ...p, assigned_to: e.target.value }))
              }
              placeholder="Assigned Staff ID"
              className="min-h-[44px] px-3.5 py-2 rounded-xl bg-[#F6F8F7] dark:bg-[#0F1412] border border-[#DCE2DE] dark:border-[#2A352F] text-sm"
            />
            {CUSTOMER_FIELDS.map(([key, label]) => (
              <input
                key={key}
                type="text"
                inputMode={key === 'pincode' || key === 'amount' ? 'numeric' : 'text'}
                value={newCustomer[key] || ''}
                onChange={(e) =>
                  setNewCustomer((p) => ({ ...p, [key]: e.target.value }))
                }
                placeholder={label}
                className="min-h-[44px] px-3.5 py-2 rounded-xl bg-[#F6F8F7] dark:bg-[#0F1412] border border-[#DCE2DE] dark:border-[#2A352F] text-sm"
              />
            ))}
            <select
              value={newCustomer.order_status || ''}
              onChange={(e) =>
                setNewCustomer((p) => ({ ...p, order_status: e.target.value }))
              }
              className="min-h-[44px] px-3.5 py-2 rounded-xl bg-[#F6F8F7] dark:bg-[#0F1412] border border-[#DCE2DE] dark:border-[#2A352F] text-sm"
            >
              {ORDER_STATUS_OPTIONS.map((opt) => (
                <option key={opt || 'empty'} value={opt}>
                  {opt || 'Order status chunein'}
                </option>
              ))}
            </select>
          </div>

          <button
            type="submit"
            disabled={adding}
            className="min-h-[44px] px-5 py-2 rounded-xl bg-[#0B7A4B] hover:bg-[#09663E] dark:bg-[#2FB375] dark:text-[#08150E] text-white text-sm font-semibold cursor-pointer disabled:opacity-60"
          >
            {adding ? 'Add ho raha hai...' : 'Customer Add karein'}
          </button>
        </form>
      )}

      {/* Customer List */}
      {filteredCustomers.length === 0 ? (
        <div className="bg-white dark:bg-[#171E1B] border border-[#E2E7E4] dark:border-[#26302B] rounded-2xl p-10 text-center">
          <p className="text-sm font-medium text-[#141A17] dark:text-[#ECF1EE]">
            Koi customer nahi mila
          </p>
          <p className="text-xs text-[#5C6B63] dark:text-[#96A59D] mt-1">
            Search badlein ya naya customer add karein.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {filteredCustomers.map((c) => {
            const hasAnyEditRight = isAdmin || permissions.length > 0;
            return (
              <div
                key={c.id}
                className="bg-white dark:bg-[#171E1B] border border-[#E2E7E4] dark:border-[#26302B] rounded-2xl p-5 flex flex-col justify-between gap-4"
              >
                <div className="space-y-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h3 className="text-base font-semibold text-[#141A17] dark:text-[#ECF1EE] truncate">
                        {c.name || c.id}
                      </h3>
                      <div className="text-xs text-[#5C6B63] dark:text-[#96A59D] font-mono tabular-nums mt-0.5 flex flex-wrap items-center gap-x-1.5">
                        <span>Order: {c.order_id || '-'}</span>
                        <span aria-hidden="true">·</span>
                        <span>ID: {c.id}</span>
                        {isAdmin && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>{c.phone}</span>
                            {c.assigned_to && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span>Staff: {c.assigned_to}</span>
                              </>
                            )}
                          </>
                        )}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => onCallCustomer(c)}
                      className="min-h-[44px] px-4 py-2 rounded-xl bg-[#0B7A4B] hover:bg-[#09663E] dark:bg-[#2FB375] dark:hover:bg-[#269A64] dark:text-[#08150E] text-white text-sm font-semibold flex items-center gap-1.5 shrink-0 transition-colors whitespace-nowrap cursor-pointer"
                    >
                      <Phone className="w-4 h-4 shrink-0" />
                      <span>Call</span>
                    </button>
                  </div>

                  {/* Read-only details for non-permitted fields */}
                  <div className="grid grid-cols-2 gap-x-4 gap-y-2 text-xs">
                    {CUSTOMER_FIELDS.map(([key, label]) => {
                      if (canEdit(key)) return null;
                      const val = c[key];
                      if (!val) return null;
                      return (
                        <div key={key} className="truncate">
                          <span className="text-[#5C6B63] dark:text-[#96A59D]">
                            {label}:{' '}
                          </span>
                          <span className="font-medium text-[#141A17] dark:text-[#ECF1EE]">
                            {val}
                          </span>
                        </div>
                      );
                    })}
                    {!canEdit('order_status') && c.order_status && (
                      <div>
                        <span className="text-[#5C6B63] dark:text-[#96A59D]">
                          Order status:{' '}
                        </span>
                        <span className="font-medium text-[#141A17] dark:text-[#ECF1EE]">
                          {c.order_status}
                        </span>
                      </div>
                    )}
                    {!canEdit('status') && c.status && (
                      <div>
                        <span className="text-[#5C6B63] dark:text-[#96A59D]">
                          Status:{' '}
                        </span>
                        <span className="font-medium text-[#141A17] dark:text-[#ECF1EE]">
                          {c.status}
                        </span>
                      </div>
                    )}
                    {!canEdit('followup') && c.followup && (
                      <div>
                        <span className="text-[#5C6B63] dark:text-[#96A59D]">
                          Follow-up:{' '}
                        </span>
                        <span className="font-medium font-mono tabular-nums text-[#141A17] dark:text-[#ECF1EE]">
                          {c.followup}
                        </span>
                      </div>
                    )}
                  </div>
                  {!canEdit('notes') && c.notes && (
                    <div className="text-xs text-[#5C6B63] dark:text-[#96A59D] whitespace-pre-wrap">
                      Notes: <span className="text-[#141A17] dark:text-[#ECF1EE]">{c.notes}</span>
                    </div>
                  )}

                  {/* Editable fields */}
                  {hasAnyEditRight && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2 border-t border-[#E8ECEA] dark:border-[#242D28]">
                      {(isAdmin || canEdit('name')) && (
                        <div>
                          <label className="block text-[11px] text-[#5C6B63] dark:text-[#96A59D] mb-1">
                            Naam
                          </label>
                          <input
                            type="text"
                            value={getFieldValue(c, 'name')}
                            onChange={(e) => setFieldValue(c.id, 'name', e.target.value)}
                            className="w-full min-h-[40px] px-3 py-1.5 rounded-lg bg-[#F6F8F7] dark:bg-[#0F1412] border border-[#DCE2DE] dark:border-[#2A352F] text-sm"
                          />
                        </div>
                      )}
                      {isAdmin && (
                        <>
                          <div>
                            <label className="block text-[11px] text-[#5C6B63] dark:text-[#96A59D] mb-1">
                              Phone
                            </label>
                            <input
                              type="tel"
                              value={getFieldValue(c, 'phone')}
                              onChange={(e) => setFieldValue(c.id, 'phone', e.target.value)}
                              className="w-full min-h-[40px] px-3 py-1.5 rounded-lg bg-[#F6F8F7] dark:bg-[#0F1412] border border-[#DCE2DE] dark:border-[#2A352F] text-sm font-mono tabular-nums"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] text-[#5C6B63] dark:text-[#96A59D] mb-1">
                              Staff ID
                            </label>
                            <input
                              type="text"
                              value={getFieldValue(c, 'assigned_to')}
                              onChange={(e) =>
                                setFieldValue(c.id, 'assigned_to', e.target.value)
                              }
                              className="w-full min-h-[40px] px-3 py-1.5 rounded-lg bg-[#F6F8F7] dark:bg-[#0F1412] border border-[#DCE2DE] dark:border-[#2A352F] text-sm"
                            />
                          </div>
                        </>
                      )}

                      {CUSTOMER_FIELDS.filter(([k]) => canEdit(k)).map(([k, label]) => (
                        <div key={k}>
                          <label className="block text-[11px] text-[#5C6B63] dark:text-[#96A59D] mb-1">
                            {label}
                          </label>
                          <input
                            type="text"
                            inputMode={k === 'pincode' || k === 'amount' ? 'numeric' : 'text'}
                            value={getFieldValue(c, k)}
                            onChange={(e) => setFieldValue(c.id, k, e.target.value)}
                            className="w-full min-h-[40px] px-3 py-1.5 rounded-lg bg-[#F6F8F7] dark:bg-[#0F1412] border border-[#DCE2DE] dark:border-[#2A352F] text-sm"
                          />
                        </div>
                      ))}

                      {canEdit('order_status') && (
                        <div>
                          <label className="block text-[11px] text-[#5C6B63] dark:text-[#96A59D] mb-1">
                            Order status
                          </label>
                          <select
                            value={getFieldValue(c, 'order_status')}
                            onChange={(e) => {
                              setFieldValue(c.id, 'order_status', e.target.value);
                              saveCustomer(c, { key: 'order_status', value: e.target.value });
                            }}
                            className="w-full min-h-[40px] px-3 py-1.5 rounded-lg bg-[#F6F8F7] dark:bg-[#0F1412] border border-[#DCE2DE] dark:border-[#2A352F] text-sm"
                          >
                            {ORDER_STATUS_OPTIONS.map((o) => (
                              <option key={o || 'empty'} value={o}>
                                {o || '-'}
                              </option>
                            ))}
                          </select>
                        </div>
                      )}

                      {canEdit('status') && (
                        <div>
                          <label className="block text-[11px] text-[#5C6B63] dark:text-[#96A59D] mb-1">
                            Call status
                          </label>
                          <select
                            value={getFieldValue(c, 'status')}
                            onChange={(e) => {
                              setFieldValue(c.id, 'status', e.target.value);
                              saveCustomer(c, { key: 'status', value: e.target.value });
                            }}
                            className="w-full min-h-[40px] px-3 py-1.5 rounded-lg bg-[#F6F8F7] dark:bg-[#0F1412] border border-[#DCE2DE] dark:border-[#2A352F] text-sm"
                          >
                            {CALL_STATUS_OPTIONS.map((o) => (
                              <option key={o || 'empty'} value={o}>
                                {o || '-'}
                              </option>
                            ))}
                          </select>
                        </div>
                      )}

                      {canEdit('followup') && (
                        <div>
                          <label className="block text-[11px] text-[#5C6B63] dark:text-[#96A59D] mb-1">
                            Follow-up
                          </label>
                          <input
                            type="date"
                            value={getFieldValue(c, 'followup')}
                            onChange={(e) => setFieldValue(c.id, 'followup', e.target.value)}
                            className="w-full min-h-[40px] px-3 py-1.5 rounded-lg bg-[#F6F8F7] dark:bg-[#0F1412] border border-[#DCE2DE] dark:border-[#2A352F] text-sm font-mono tabular-nums"
                          />
                        </div>
                      )}

                      {canEdit('notes') && (
                        <div className="sm:col-span-2">
                          <label className="block text-[11px] text-[#5C6B63] dark:text-[#96A59D] mb-1">
                            Notes
                          </label>
                          <textarea
                            rows={2}
                            value={getFieldValue(c, 'notes')}
                            onChange={(e) => setFieldValue(c.id, 'notes', e.target.value)}
                            placeholder="Call notes..."
                            className="w-full px-3 py-2 rounded-lg bg-[#F6F8F7] dark:bg-[#0F1412] border border-[#DCE2DE] dark:border-[#2A352F] text-sm"
                          />
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {hasAnyEditRight && (
                  <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#E8ECEA] dark:border-[#242D28]">
                    <button
                      type="button"
                      onClick={() => saveCustomer(c)}
                      disabled={savingId === c.id}
                      className="min-h-[44px] px-4 py-2 rounded-xl border border-[#DCE2DE] dark:border-[#2A352F] bg-[#F6F8F7] dark:bg-[#0F1412] hover:bg-[#ECEFED] dark:hover:bg-[#1D2622] text-sm font-medium flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-60"
                    >
                      <Save className="w-4 h-4" />
                      <span>{savingId === c.id ? 'Saving...' : 'Save'}</span>
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
