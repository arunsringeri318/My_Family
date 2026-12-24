import { describe, expect, it } from 'vitest';
import { evaluateFirebaseConfig, looksLikeSecretValue, type RawFirebaseEnv } from './env';

const VALID: RawFirebaseEnv = {
  apiKey: 'AIzaSyDummyKeyForTests1234567890',
  authDomain: 'demo-my-family.firebaseapp.com',
  projectId: 'demo-my-family',
  storageBucket: 'demo-my-family.firebasestorage.app',
  messagingSenderId: '1234567890',
  appId: '1:1234567890:web:abcdef123456',
};

describe('evaluateFirebaseConfig', () => {
  it('reports missing configuration without throwing', () => {
    const result = evaluateFirebaseConfig({});
    expect(result.ok).toBe(false);
    expect(result.config).toBeNull();
    expect(result.problem).toMatch(/not configured/i);
    expect(result.problem).toContain('VITE_FIREBASE_API_KEY');
  });

  it('accepts a complete web app config and trims values', () => {
    const result = evaluateFirebaseConfig({
      ...VALID,
      apiKey: '  AIzaSyDummyKeyForTests1234567890  ',
      authDomain: ' demo-my-family.firebaseapp.com ',
    });
    expect(result).toEqual({ ok: true, config: VALID, problem: null });
  });

  it('rejects placeholder values copied from .env.example', () => {
    const result = evaluateFirebaseConfig({
      apiKey: 'YOUR_FIREBASE_WEB_API_KEY',
      authDomain: 'YOUR_PROJECT_ID.firebaseapp.com',
      projectId: 'YOUR_PROJECT_ID',
      storageBucket: 'YOUR_PROJECT_ID.firebasestorage.app',
      messagingSenderId: 'YOUR_MESSAGING_SENDER_ID',
      appId: 'YOUR_FIREBASE_WEB_APP_ID',
    });
    expect(result.ok).toBe(false);
    expect(result.problem).toMatch(/placeholder/i);
    expect(result.problem).toContain('VITE_FIREBASE_API_KEY');
  });

  it('lists the missing variables when configuration is incomplete', () => {
    const result = evaluateFirebaseConfig({ ...VALID, appId: '', messagingSenderId: '' });
    expect(result.ok).toBe(false);
    expect(result.problem).toMatch(/incomplete/i);
    expect(result.problem).toContain('VITE_FIREBASE_MESSAGING_SENDER_ID');
    expect(result.problem).toContain('VITE_FIREBASE_APP_ID');
  });

  it('refuses private keys and service-account JSON in browser config', () => {
    expect(looksLikeSecretValue('-----BEGIN PRIVATE KEY-----')).toBe(true);
    expect(looksLikeSecretValue('{"type":"service_account"}')).toBe(true);
    expect(looksLikeSecretValue(VALID.apiKey as string)).toBe(false);

    const result = evaluateFirebaseConfig({ ...VALID, apiKey: '-----BEGIN PRIVATE KEY-----abc' });
    expect(result.ok).toBe(false);
    expect(result.config).toBeNull();
    expect(result.problem).toMatch(/private key|service-account/i);
  });

  it('rejects malformed config values', () => {
    expect(evaluateFirebaseConfig({ ...VALID, apiKey: 'short' }).ok).toBe(false);
    expect(evaluateFirebaseConfig({ ...VALID, authDomain: 'https://demo.firebaseapp.com' }).ok).toBe(false);
    expect(evaluateFirebaseConfig({ ...VALID, projectId: 'Bad_Project' }).ok).toBe(false);
    expect(evaluateFirebaseConfig({ ...VALID, storageBucket: 'bad bucket' }).ok).toBe(false);
    expect(evaluateFirebaseConfig({ ...VALID, messagingSenderId: 'abc123' }).ok).toBe(false);
    expect(evaluateFirebaseConfig({ ...VALID, appId: 'not-an-app-id' }).ok).toBe(false);
  });
});
