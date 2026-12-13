const CONFIGURED_API_BASE = (import.meta.env.VITE_API_BASE_URL ?? '').trim().replace(/\/+$/, '');

/**
 * Returns true when an Express backend (local server.ts or an external host configured
 * via VITE_API_BASE_URL) is expected to be reachable. On static-only GitHub Pages
 * without VITE_API_BASE_URL, returns false so the app goes directly to CORS-enabled
 * Wikipedia / Wikimedia Commons APIs without noisy 404 console errors.
 */
export function canUseBackendApi(): boolean {
  if (CONFIGURED_API_BASE) return true;
  if (typeof window !== 'undefined' && window.location.hostname.endsWith('.github.io')) {
    return false;
  }
  return true;
}

export function getApiUrl(path: string): string {
  const normalized = path.startsWith('/') ? path : `/${path}`;
  return CONFIGURED_API_BASE ? `${CONFIGURED_API_BASE}${normalized}` : normalized;
}
