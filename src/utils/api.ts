import { BlockedNumber, Customer, NativeCallLogEntry, SessionState } from '../types/jajali';
import { DEFAULT_API } from './constants';

const STORAGE_KEY = 's';

export function loadSession(): Partial<SessionState> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

export function saveSession(session: Partial<SessionState>): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(session));
  } catch {
    // ignore storage quota errors
  }
}

export const last10Digits = (value: unknown): string =>
  String(value ?? '').replace(/\D/g, '').slice(-10);

export const isNativeApp = (): boolean =>
  typeof window !== 'undefined' && Boolean(window.Native);

export function getNativeSimNames(): string[] {
  if (!window.Native?.sims) return ['SIM 1', 'SIM 2'];
  try {
    const parsed = JSON.parse(window.Native.sims());
    if (Array.isArray(parsed) && parsed.length > 0) {
      return [parsed[0] || 'SIM 1', parsed[1] || 'SIM 2'];
    }
  } catch {
    // fallback
  }
  return ['SIM 1', 'SIM 2'];
}

export function syncNativeCallerDb(
  customers: Customer[],
  blocked: BlockedNumber[],
): void {
  if (!window.Native?.syncCallerDb) return;
  const names: Record<string, string> = {};
  for (const c of customers) {
    const p = last10Digits(c.phone);
    if (p) names[p] = c.name || c.id;
  }
  const blockedNums = blocked
    .map((b) => last10Digits(b.number))
    .filter(Boolean);
  try {
    window.Native.syncCallerDb(
      JSON.stringify({ names, blocked: blockedNums }),
    );
  } catch {
    // ignore native bridge error
  }
}

export function getNativeCallLog(limit = 40): NativeCallLogEntry[] {
  if (!window.Native?.callLog) return [];
  try {
    const parsed = JSON.parse(window.Native.callLog(limit));
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function dialPhoneNumber(
  tel: string,
  simIndex: 0 | 1,
): { mode: 'native' | 'web'; error?: string } {
  const sanitized = String(tel ?? '').replace(/[^\d+*#]/g, '');
  if (!sanitized) {
    return { mode: isNativeApp() ? 'native' : 'web', error: 'Number nahi mila' };
  }
  if (window.Native?.dial) {
    try {
      window.Native.dial(String(tel), simIndex);
      return { mode: 'native' };
    } catch {
      return { mode: 'native', error: 'Call nahi lag payi' };
    }
  }
  window.location.href = `tel:${sanitized}`;
  return { mode: 'web' };
}

export class UnauthorizedError extends Error {
  constructor(message = 'Session expire ho gaya. Dobara login karein.') {
    super(message);
    this.name = 'UnauthorizedError';
  }
}

export async function apiRequest<T = unknown>(
  path: string,
  method: 'GET' | 'POST' | 'PUT' | 'DELETE' = 'GET',
  body?: unknown,
  token?: string,
  apiUrl: string = DEFAULT_API,
): Promise<T> {
  const response = await fetch(apiUrl || DEFAULT_API, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({
      path,
      method,
      body,
      token: token || '',
    }),
    redirect: 'follow',
  });

  const raw = await response.text();
  let parsed: { status?: number; error?: unknown; data?: T };
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error(
      'Server se JSON response nahi mila. Apps Script deployment access Anyone hona chahiye.',
    );
  }

  if (!response.ok) {
    throw new Error(`Server error: ${response.status}`);
  }
  if (parsed.status === 401 && token) {
    throw new UnauthorizedError();
  }
  if (parsed.error) {
    throw new Error(
      typeof parsed.error === 'string'
        ? parsed.error
        : JSON.stringify(parsed.error),
    );
  }
  return parsed.data as T;
}
