export type UserRole = 'admin' | 'staff';

export type AppTab = 'p' | 'c' | 'h' | 's' | 'l';

export interface SessionState {
  token: string;
  id: string;
  name: string;
  role: UserRole;
  sim: '0' | '1';
  api: string;
}

export interface Customer {
  id: string;
  order_id: string;
  name: string;
  phone: string;
  assigned_to: string;
  country?: string;
  state?: string;
  district?: string;
  address?: string;
  pincode?: string;
  post?: string;
  problem?: string;
  product?: string;
  amount?: string;
  other?: string;
  order_status?: string;
  status?: string;
  notes?: string;
  followup?: string;
  [key: string]: string | undefined;
}

export interface StaffMember {
  id: string;
  name: string;
  phone: string;
  role: UserRole;
  status: 'active' | 'blocked' | 'pending' | string;
}

export interface PermissionsAll {
  default: string[];
  staff: Record<string, string[]>;
}

export interface CallHistoryItem {
  customer_name: string;
  time: string | number;
  direction: string;
  status: string;
  duration?: number;
  staff_id?: string;
}

export interface BlockedNumber {
  id: string;
  number: string;
  reason: string;
}

export interface NativeCallLogEntry {
  n: string;
  name: string;
  type: number; // 1 in, 2 out, 3 missed, 5 rejected
  t: number;
  d: number;
}

export interface ImportRow {
  name: string;
  phone: string;
  assigned_to: string;
  country?: string;
  state?: string;
  district?: string;
  address?: string;
  pincode?: string;
  post?: string;
  problem?: string;
  product?: string;
  amount?: string;
  order_status?: string;
  other?: string;
  [key: string]: string | undefined;
}

export interface ImportPreview {
  validRows: ImportRow[];
  duplicateCount: number;
  invalidCount: number;
  totalParsed: number;
}

export interface NativeBridgeInterface {
  dial: (tel: string, simIndex: number) => void;
  sims: () => string;
  syncCallerDb?: (json: string) => void;
  callLog?: (limit: number) => string;
  enableCallerId?: () => void;
  enableOverlay?: () => boolean;
}

declare global {
  interface Window {
    Native?: NativeBridgeInterface;
    onCallEnd?: (num: string, dur: number) => void;
    XLSX?: {
      read: (data: ArrayBuffer, opts: { type: string }) => {
        SheetNames: string[];
        Sheets: Record<string, unknown>;
      };
      utils: {
        sheet_to_json: (sheet: unknown, opts: { header: number; raw: boolean; defval: string }) => unknown[][];
      };
    };
  }
}
