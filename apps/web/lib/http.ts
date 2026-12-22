'use client';

import axios, { AxiosError, type AxiosInstance } from 'axios';

/**
 * The one axios instance of the app. Every call to the API goes through it (lib/api.ts wraps it as api(), upload(),
 * openFile()). It adds the login token, sends the user to /login when the session ends, and turns an error answer
 * into an ApiError with a readable message.
 */
export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/api';
export const TOKEN_KEY = 'courier.token';
export const USER_KEY = 'courier.user';

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly details?: unknown,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

/** The request got no answer (offline, server down, CORS). */
export class NetworkError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'NetworkError';
  }
}

type FieldIssue = { path?: string; message: string };
type ErrorBody = { message?: string | string[]; errors?: FieldIssue[] };

/** "consignee.phone" -> "Consignee phone", "items.0.hsCode" -> "Item 1 HS code". */
export function fieldName(path: string): string {
  const parts = String(path)
    .split('.')
    .map((p) => (/^\d+$/.test(p) ? `#${Number(p) + 1}` : p.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/_/g, ' ').toLowerCase()));
  const t = parts
    .join(' ')
    .replace(/\bhs code\b/, 'HS code')
    .replace(/\bgstin\b/, 'GSTIN')
    .replace(/\bpan\b/, 'PAN')
    .replace(/\bifsc\b/, 'IFSC')
    .replace(/\biec\b/, 'IEC')
    .replace(/\bkyc\b/, 'KYC');
  return t.charAt(0).toUpperCase() + t.slice(1);
}

function messageOf(body: ErrorBody | undefined, status: number): string {
  if (body?.errors?.length) return body.errors.map((e) => `${e.path ? fieldName(e.path) + ': ' : ''}${e.message}`).join('; ');
  if (Array.isArray(body?.message)) return body.message.join('; ');
  return body?.message ?? `Request failed (${status})`;
}

/** A Blob error answer (file downloads) holds JSON text: read it so the message is the API's own. */
async function bodyOf(data: unknown): Promise<ErrorBody | undefined> {
  if (typeof Blob !== 'undefined' && data instanceof Blob) {
    try {
      return JSON.parse(await data.text());
    } catch {
      return undefined;
    }
  }
  return data as ErrorBody | undefined;
}

export const http: AxiosInstance = axios.create({ baseURL: API_URL });

http.interceptors.request.use((config) => {
  const token = typeof window === 'undefined' ? null : localStorage.getItem(TOKEN_KEY);
  if (token) config.headers.set('Authorization', `Bearer ${token}`);
  return config;
});

http.interceptors.response.use(
  (res) => res,
  async (error: AxiosError) => {
    const status = error.response?.status ?? 0;
    const url = error.config?.url ?? '';
    if (status === 401 && typeof window !== 'undefined' && !url.startsWith('/auth/login')) {
      localStorage.removeItem(TOKEN_KEY);
      localStorage.removeItem(USER_KEY);
      window.location.href = '/login';
    }
    // no answer at all (offline, server down): NOT an ApiError, the field app queues work offline on these
    if (!error.response) throw new NetworkError(error.message || 'The server could not be reached');
    const body = await bodyOf(error.response.data);
    // forms listen for this to mark the fields that failed
    if (body?.errors?.length && typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('api-field-errors', { detail: body.errors }));
    throw new ApiError(messageOf(body, status), status, body);
  },
);
