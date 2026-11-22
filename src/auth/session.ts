/**
 * The login session: token + user, kept in sessionStorage so it is cleared
 * when the browser tab closes. The API checks the token on every request;
 * this file only remembers it.
 */
import type { AuthUser, LoginResponse } from '../types';

const KEY = 'hospital-ops-session';

export interface Session {
  token: string;
  expires_at: string;
  user: AuthUser;
}

export function getSession(): Session | null {
  try {
    const raw = sessionStorage.getItem(KEY);
    if (!raw) return null;
    const session = JSON.parse(raw) as Session;
    if (!session.token || Date.parse(session.expires_at) <= Date.now()) {
      sessionStorage.removeItem(KEY);
      return null;
    }
    return session;
  } catch {
    return null;
  }
}

export function saveSession(login: LoginResponse): void {
  try {
    sessionStorage.setItem(KEY, JSON.stringify({ token: login.token, expires_at: login.expires_at, user: login.user }));
  } catch {
    // Storage blocked (private mode): the user stays logged in until the page reloads.
  }
}

export function clearSession(): void {
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    // ignore
  }
}
