import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { InstallAppCard } from './InstallAppCard';

const originalMatchMedia = window.matchMedia;
const originalUserAgent = navigator.userAgent;

function makeInstallPrompt(outcome: 'accepted' | 'dismissed') {
  const prompt = vi.fn().mockResolvedValue(undefined);
  const event = new Event('beforeinstallprompt') as Event & {
    prompt: () => Promise<void>;
    userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
    platforms: string[];
  };
  event.prompt = prompt;
  event.userChoice = Promise.resolve({ outcome, platform: 'web' });
  event.platforms = ['web'];
  return { event, prompt };
}

beforeEach(() => {
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    writable: true,
    value: vi.fn().mockReturnValue({ matches: false }),
  });
});

afterEach(() => {
  Object.defineProperty(window, 'matchMedia', { configurable: true, writable: true, value: originalMatchMedia });
  Object.defineProperty(navigator, 'userAgent', { value: originalUserAgent, configurable: true });
  Reflect.deleteProperty(navigator as unknown as Record<string, unknown>, 'standalone');
  Reflect.deleteProperty(navigator as unknown as Record<string, unknown>, 'serviceWorker');
});

describe('InstallAppCard', () => {
  it('shows browser-menu instructions when no install prompt is available', () => {
    render(<InstallAppCard />);

    expect(screen.getByRole('heading', { name: 'Install app' })).toBeInTheDocument();
    expect(screen.getByText(/choose/i, { selector: 'p' })).toHaveTextContent(/Install app/i);
    expect(screen.queryByRole('button', { name: /install my family/i })).not.toBeInTheDocument();
  });

  it('opens the native install prompt and confirms after installation', async () => {
    render(<InstallAppCard />);
    const { event, prompt } = makeInstallPrompt('accepted');

    window.dispatchEvent(event);

    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: /install my family/i }));

    expect(prompt).toHaveBeenCalledTimes(1);
    expect(await screen.findByText(/installed on this device/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /install my family/i })).not.toBeInTheDocument();
  });

  it('reassures the person when they dismiss the install prompt', async () => {
    render(<InstallAppCard />);
    const { event } = makeInstallPrompt('dismissed');

    window.dispatchEvent(event);

    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: /install my family/i }));

    expect(await screen.findByText(/no problem/i)).toBeInTheDocument();
  });

  it('reacts to the browser appinstalled event', async () => {
    render(<InstallAppCard />);

    window.dispatchEvent(new Event('appinstalled'));

    await waitFor(() => expect(screen.getByText(/installed on this device/i)).toBeInTheDocument());
  });

  it('shows nothing but the installed state when already running as an app', () => {
    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      writable: true,
      value: vi.fn().mockReturnValue({ matches: true }),
    });
    render(<InstallAppCard />);

    expect(screen.getByText(/installed on this device/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /install my family/i })).not.toBeInTheDocument();
  });

  it('shows Add to Home Screen instructions on iPhone and iPad', () => {
    Object.defineProperty(navigator, 'userAgent', {
      value: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15',
      configurable: true,
    });
    render(<InstallAppCard />);

    expect(screen.getByText(/on iphone and ipad/i)).toHaveTextContent(/Add to Home Screen/i);
    expect(screen.queryByRole('button', { name: /install my family/i })).not.toBeInTheDocument();
  });
});
