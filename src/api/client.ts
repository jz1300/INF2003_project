/**
 * Thin fetch wrapper. Every request goes to `${API_BASE}/...`.
 * In dev, Vite proxies `/api` to the Express server (see vite.config.ts).
 * Set VITE_API_BASE in `.env` to point somewhere else.
 */
import type { ApiErrorBody } from '../types';
import { clearSession, getSession } from '../auth/session';

export const API_BASE: string = import.meta.env.VITE_API_BASE ?? '/api';

/** Where the login page lives; the client sends the user there when the API says 401. */
export const LOGIN_PATH = '/login';

/** Thrown for any non-2xx response; `status` lets callers react to 404 / 409. */
export class ApiError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  console.log(`${method} : ${path}`)
  let res: Response;
  const token = getSession()?.token;
  const headers: Record<string, string> = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;
  try {
    res = await fetch(`${API_BASE}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, 'Cannot reach the API server. Is it running?');
  }

  // Logged out or the token expired: forget it and go to the login page.
  if (res.status === 401 && token) {
    clearSession();
    const next = window.location.pathname + window.location.search;
    window.location.assign(`${LOGIN_PATH}?expired=1&next=${encodeURIComponent(next)}`);
  }

  if (!res.ok) {
    let message = `${res.status} ${res.statusText}`;
    try {
      const err = (await res.json()) as Partial<ApiErrorBody>;
      if (err.error) message = err.error;
    } catch {
      // Body was not JSON. In dev this usually means the Vite proxy could not reach Express.
      if (res.status >= 500) message += ' (is the Express API running on port 3000?)';
    }
    console.error(message)
    throw new ApiError(res.status, message);
  }

  console.log(res)
  // 204 No Content
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

export const api = {
  get: <T>(path: string) => request<T>('GET', path),
  post: <T>(path: string, body: unknown) => request<T>('POST', path, body),
  put: <T>(path: string, body: unknown) => request<T>('PUT', path, body),
  patch: <T>(path: string, body: unknown) => request<T>('PATCH', path, body),
  del: (path: string) => request<void>('DELETE', path),
};

/** Build a query string, skipping empty values: qs({ q: 'tan', status: '' }) → '?q=tan' */
export function qs(params: Record<string, string | number | undefined>): string {
  const entries = Object.entries(params).filter(([, v]) => v !== undefined && v !== '');
  if (entries.length === 0) return '';
  return '?' + new URLSearchParams(entries.map(([k, v]) => [k, String(v)])).toString();
}
