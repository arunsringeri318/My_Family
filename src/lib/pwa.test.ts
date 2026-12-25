import { afterEach, describe, expect, it, vi } from 'vitest';
import { isIosDevice, isStandaloneDisplay, registerServiceWorker } from './pwa';

const originalMatchMedia = window.matchMedia;
const originalUserAgent = navigator.userAgent;
const originalMaxTouchPoints = navigator.maxTouchPoints;

function setUserAgent(value: string) {
  Object.defineProperty(navigator, 'userAgent', { value, configurable: true });
}

function setMatchMedia(matches: boolean) {
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    writable: true,
    value: vi.fn().mockReturnValue({ matches }),
  });
}

afterEach(() => {
  Object.defineProperty(window, 'matchMedia', { configurable: true, writable: true, value: originalMatchMedia });
  setUserAgent(originalUserAgent);
  Object.defineProperty(navigator, 'maxTouchPoints', { value: originalMaxTouchPoints, configurable: true });
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('isStandaloneDisplay', () => {
  it('is false in a normal browser tab', () => {
    setMatchMedia(false);
    expect(isStandaloneDisplay()).toBe(false);
  });

  it('is true when the display-mode media query matches', () => {
    setMatchMedia(true);
    expect(isStandaloneDisplay()).toBe(true);
  });

  it('is true for an installed iOS home-screen app', () => {
    setMatchMedia(false);
    Object.defineProperty(navigator, 'standalone', { value: true, configurable: true });
    try {
      expect(isStandaloneDisplay()).toBe(true);
    } finally {
      Reflect.deleteProperty(navigator as unknown as Record<string, unknown>, 'standalone');
    }
  });
});

describe('isIosDevice', () => {
  it('detects iPhone and iPad user agents', () => {
    setUserAgent('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15');
    expect(isIosDevice()).toBe(true);

    setUserAgent('Mozilla/5.0 (iPad; CPU OS 18_0 like Mac OS X) AppleWebKit/605.1.15');
    expect(isIosDevice()).toBe(true);
  });

  it('detects iPadOS reporting a desktop Mac user agent with touch', () => {
    setUserAgent('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15');
    Object.defineProperty(navigator, 'maxTouchPoints', { value: 5, configurable: true });
    expect(isIosDevice()).toBe(true);
  });

  it('is false for Android, desktop and touch-less Macs', () => {
    setUserAgent('Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 Chrome/140.0 Mobile Safari/537.36');
    expect(isIosDevice()).toBe(false);

    setUserAgent('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15');
    Object.defineProperty(navigator, 'maxTouchPoints', { value: 0, configurable: true });
    expect(isIosDevice()).toBe(false);

    setUserAgent('Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/140.0 Safari/537.36');
    expect(isIosDevice()).toBe(false);
  });
});

describe('registerServiceWorker', () => {
  it('does nothing outside production builds', () => {
    vi.stubEnv('PROD', false);
    const register = vi.fn().mockResolvedValue({});
    Object.defineProperty(navigator, 'serviceWorker', { value: { register }, configurable: true });
    try {
      registerServiceWorker();
      expect(register).not.toHaveBeenCalled();
    } finally {
      Reflect.deleteProperty(navigator as unknown as Record<string, unknown>, 'serviceWorker');
    }
  });

  it('registers sw.js under the app base path with fresh update checks', async () => {
    vi.stubEnv('PROD', true);
    const register = vi.fn().mockResolvedValue({});
    Object.defineProperty(navigator, 'serviceWorker', { value: { register }, configurable: true });
    try {
      registerServiceWorker();
      await Promise.resolve();
      expect(register).toHaveBeenCalledTimes(1);
      const [url, options] = register.mock.calls[0] as [string, RegistrationOptions];
      expect(url).toBe(`${import.meta.env.BASE_URL}sw.js`);
      expect(options).toMatchObject({ scope: import.meta.env.BASE_URL, updateViaCache: 'none' });
    } finally {
      Reflect.deleteProperty(navigator as unknown as Record<string, unknown>, 'serviceWorker');
    }
  });
});
