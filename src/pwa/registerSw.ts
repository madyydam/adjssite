export interface SwStatus {
  supported: boolean;
  registered: boolean;
  error: string | null;
}

export async function registerServiceWorker(): Promise<SwStatus> {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) {
    return { supported: false, registered: false, error: null };
  }
  // Browsers only allow SW on HTTPS or localhost
  const isSecure =
    window.location.protocol === 'https:' ||
    window.location.hostname === 'localhost' ||
    window.location.hostname === '127.0.0.1';

  if (!isSecure) {
    return {
      supported: true,
      registered: false,
      error: 'Service Worker requires HTTPS (or localhost).',
    };
  }

  try {
    await navigator.serviceWorker.register('/sw.js', { scope: '/' });
    return { supported: true, registered: true, error: null };
  } catch (err) {
    return {
      supported: true,
      registered: false,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}
