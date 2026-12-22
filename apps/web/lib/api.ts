'use client';

import { API_URL, ApiError, fieldName, http, NetworkError, TOKEN_KEY, USER_KEY } from './http';

/** Calls to the API (all through the axios instance in lib/http.ts), the login session and value formatting. */
export { API_URL, ApiError, fieldName, NetworkError };

export interface SessionUser {
  id: string;
  name: string;
  email: string;
  role: string;
  permissions: string[];
}

export const session = {
  token: () => (typeof window === 'undefined' ? null : localStorage.getItem(TOKEN_KEY)),
  user: (): SessionUser | null => {
    if (typeof window === 'undefined') return null;
    const raw = localStorage.getItem(USER_KEY);
    return raw ? JSON.parse(raw) : null;
  },
  set(token: string, user: SessionUser) {
    localStorage.setItem(TOKEN_KEY, token);
    localStorage.setItem(USER_KEY, JSON.stringify(user));
  },
  clear() {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
  },
};

export function can(permission: string): boolean {
  const p = session.user()?.permissions ?? [];
  return p.includes('*') || p.includes(permission) || p.includes(permission.split(':')[0] + ':*');
}

/** JSON call: GET without a body, POST with one, or the method given. */
export async function api<T = any>(path: string, opts: { method?: string; body?: unknown } = {}): Promise<T> {
  const res = await http.request<T>({ url: path, method: opts.method ?? (opts.body ? 'POST' : 'GET'), data: opts.body });
  return res.data;
}

/** Uploads one file as multipart field "file". */
export async function upload<T = any>(path: string, file: File, fields: Record<string, string | undefined> = {}): Promise<T> {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) if (v !== undefined && v !== '') fd.append(k, v);
  fd.append('file', file);
  const res = await http.post<T>(path, fd);
  return res.data;
}

/** A protected file (label PDF, invoice print, CSV) as a Blob. */
export async function apiBlob(path: string): Promise<Blob> {
  const res = await http.get<Blob>(path, { responseType: 'blob' });
  return res.data;
}

/** Opens a protected file in a new tab, or downloads it under `download`. */
export async function openFile(path: string, download?: string) {
  const url = URL.createObjectURL(await apiBlob(path));
  if (download) {
    const a = document.createElement('a');
    a.href = url;
    a.download = download;
    a.click();
  } else {
    window.open(url, '_blank', 'noopener');
  }
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

export const fmt = {
  money: (v: unknown) => Number(v ?? 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
  date: (v: unknown) => (v ? new Date(String(v)).toLocaleDateString('en-IN') : ''),
  dateTime: (v: unknown) => (v ? new Date(String(v)).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) : ''),
  kg: (v: unknown) => `${Number(v ?? 0)} kg`,
};
