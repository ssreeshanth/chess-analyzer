interface CapacitorWindow {
  Capacitor?: {
    isNativePlatform?: () => boolean;
  };
}

/**
 * Registers the offline service worker in web browsers while skipping native
 * Capacitor WebViews that serve bundled local assets directly.
 */
export async function registerServiceWorker(): Promise<boolean> {
  const cap = (globalThis as CapacitorWindow).Capacitor;
  if (cap?.isNativePlatform?.()) {
    return false;
  }
  if (
    typeof navigator === 'undefined' ||
    !('serviceWorker' in navigator) ||
    typeof navigator.serviceWorker?.register !== 'function'
  ) {
    return false;
  }

  try {
    await navigator.serviceWorker.register('/sw.js');
    return true;
  } catch {
    return false;
  }
}
