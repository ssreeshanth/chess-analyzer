import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { registerServiceWorker } from './registerSw';

describe('registerServiceWorker', () => {
  const originalNavigator = globalThis.navigator;
  const originalCapacitor = (globalThis as { Capacitor?: unknown }).Capacitor;

  beforeEach(() => {
    delete (globalThis as { Capacitor?: unknown }).Capacitor;
  });

  afterEach(() => {
    Object.defineProperty(globalThis, 'navigator', {
      value: originalNavigator,
      configurable: true,
    });
    if (originalCapacitor !== undefined) {
      (globalThis as { Capacitor?: unknown }).Capacitor = originalCapacitor;
    } else {
      delete (globalThis as { Capacitor?: unknown }).Capacitor;
    }
    vi.restoreAllMocks();
  });

  it('registers /sw.js in web browsers when serviceWorker is supported', async () => {
    const register = vi.fn().mockResolvedValue({});
    Object.defineProperty(globalThis, 'navigator', {
      value: { serviceWorker: { register } },
      configurable: true,
    });

    const result = await registerServiceWorker();
    expect(result).toBe(true);
    expect(register).toHaveBeenCalledWith('/sw.js');
  });

  it('skips service worker registration inside Capacitor native runtime', async () => {
    const register = vi.fn().mockResolvedValue({});
    Object.defineProperty(globalThis, 'navigator', {
      value: { serviceWorker: { register } },
      configurable: true,
    });
    (globalThis as { Capacitor?: { isNativePlatform: () => boolean } }).Capacitor = {
      isNativePlatform: () => true,
    };

    const result = await registerServiceWorker();
    expect(result).toBe(false);
    expect(register).not.toHaveBeenCalled();
  });

  it('fails gracefully when serviceWorker is absent or registration rejects', async () => {
    Object.defineProperty(globalThis, 'navigator', {
      value: {},
      configurable: true,
    });
    expect(await registerServiceWorker()).toBe(false);

    Object.defineProperty(globalThis, 'navigator', {
      value: { serviceWorker: { register: vi.fn().mockRejectedValue(new Error('denied')) } },
      configurable: true,
    });
    expect(await registerServiceWorker()).toBe(false);
  });
});
