import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SetupRequiredPage } from './SetupRequiredPage';

const { config } = vi.hoisted(() => ({
  config: {
    ok: false,
    config: null as null | Record<string, string>,
    problem:
      'Firebase is not configured yet. Add VITE_FIREBASE_API_KEY, VITE_FIREBASE_AUTH_DOMAIN, VITE_FIREBASE_PROJECT_ID, VITE_FIREBASE_STORAGE_BUCKET, VITE_FIREBASE_MESSAGING_SENDER_ID and VITE_FIREBASE_APP_ID to your .env file (copy .env.example to start).',
  },
}));

vi.mock('@/lib/env', () => ({ firebaseConfig: config }));

describe('SetupRequiredPage', () => {
  beforeEach(() => {
    config.problem =
      'Firebase is not configured yet. Add VITE_FIREBASE_API_KEY, VITE_FIREBASE_AUTH_DOMAIN, VITE_FIREBASE_PROJECT_ID, VITE_FIREBASE_STORAGE_BUCKET, VITE_FIREBASE_MESSAGING_SENDER_ID and VITE_FIREBASE_APP_ID to your .env file (copy .env.example to start).';
  });

  it('explains the required owner setup without pretending the app is connected', () => {
    render(<SetupRequiredPage />);

    expect(screen.getByRole('heading', { name: /connect your private backend/i })).toBeInTheDocument();
    expect(screen.getByText(/Configuration needed/i)).toBeInTheDocument();
    expect(screen.getByText(/VITE_FIREBASE_API_KEY=/, { exact: false })).toBeInTheDocument();
    expect(screen.getByText(/VITE_FIREBASE_APP_ID=/, { exact: false })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /open the firebase console/i })).toHaveAttribute(
      'href',
      'https://console.firebase.google.com/project/myfamilysringeri',
    );
  });

  it('raises an unsafe-key warning when a private key was configured', () => {
    config.problem =
      'The configured VITE_FIREBASE_API_KEY looks like a private key or service-account JSON. Remove it immediately and use the public Firebase web API key from your web app settings instead.';
    render(<SetupRequiredPage />);

    expect(screen.getByText(/Unsafe key detected/i)).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent(/private key/i);
  });
});
