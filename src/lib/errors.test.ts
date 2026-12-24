import { describe, expect, it } from 'vitest';
import { ERROR_MESSAGES } from '../../functions/src/shared/errors';
import { safeNextPath } from './api';
import {
  getAuthErrorMessage,
  getErrorMessage,
  getFirestoreErrorMessage,
  getFunctionErrorMessage,
} from './errors';

describe('getAuthErrorMessage', () => {
  it('maps Firebase Auth error codes to friendly messages', () => {
    expect(getAuthErrorMessage({ code: 'auth/invalid-credential' })).toMatch(/do not match/i);
    expect(getAuthErrorMessage({ code: 'auth/wrong-password' })).toMatch(/do not match/i);
    expect(getAuthErrorMessage({ code: 'auth/email-already-in-use' })).toMatch(/already exists/i);
    expect(getAuthErrorMessage({ code: 'auth/weak-password' })).toMatch(/stronger password/i);
    expect(getAuthErrorMessage({ code: 'auth/expired-action-code' })).toMatch(/link has expired/i);
    expect(getAuthErrorMessage({ code: 'auth/invalid-action-code' })).toMatch(/no longer valid/i);
    expect(getAuthErrorMessage({ code: 'auth/too-many-requests' })).toMatch(/too many attempts/i);
    expect(getAuthErrorMessage({ code: 'auth/unauthorized-domain' })).toMatch(/authorized/i);
  });

  it('maps network failures and hides unknown internals', () => {
    expect(getAuthErrorMessage({ code: 'auth/network-request-failed' })).toMatch(/could not reach the server/i);
    expect(getAuthErrorMessage({ code: 'auth/internal-error', message: 'stack trace' })).toBe(
      'Something went wrong. Please try again.',
    );
    expect(getAuthErrorMessage(new Error('something'), 'Custom fallback')).toBe('Custom fallback');
  });
});

describe('Cloud Function error parsing', () => {
  it('prefers the stable domain code attached by the function', () => {
    const error = {
      code: 'functions/failed-precondition',
      message: 'internal-ish message',
      details: { code: 'invitation_expired' },
    };
    expect(getFunctionErrorMessage(error, 'fallback')).toBe(ERROR_MESSAGES.invitation_expired);
  });

  it('maps transport and auth codes without trusting server text', () => {
    expect(getFunctionErrorMessage({ code: 'functions/unauthenticated', message: 'x' }, 'fallback')).toBe(
      ERROR_MESSAGES.not_authenticated,
    );
    expect(getFunctionErrorMessage({ code: 'functions/unavailable', message: 'x' }, 'fallback')).toMatch(
      /could not reach the server/i,
    );
    expect(getFunctionErrorMessage({ code: 'functions/internal', message: 'stack' }, 'fallback')).toBe(
      ERROR_MESSAGES.internal_error,
    );
    expect(
      getFunctionErrorMessage({ code: 'functions/failed-precondition', message: 'raw details' }, 'fallback'),
    ).toBe('fallback');
  });
});

describe('Firestore error parsing', () => {
  it('maps Firestore client errors to safe messages', () => {
    expect(getFirestoreErrorMessage({ code: 'permission-denied' })).toBe(ERROR_MESSAGES.forbidden);
    expect(getFirestoreErrorMessage({ code: 'unavailable' })).toMatch(/could not reach the server/i);
    expect(getFirestoreErrorMessage({ code: 'failed-precondition' })).toMatch(/indexes/i);
    expect(getFirestoreErrorMessage({ code: 'not-found' })).toBe(ERROR_MESSAGES.family_not_found);
    expect(getFirestoreErrorMessage(new Error('raw'), 'fallback')).toBe('fallback');
  });
});

describe('getErrorMessage', () => {
  it('returns Error messages and otherwise a fallback', () => {
    expect(getErrorMessage(new Error('Visible message'), 'fallback')).toBe('Visible message');
    expect(getErrorMessage('nope', 'fallback')).toBe('fallback');
  });
});

describe('safeNextPath', () => {
  it('only allows same-origin paths', () => {
    expect(safeNextPath('/settings/access?invite=1')).toBe('/settings/access?invite=1');
    expect(safeNextPath('https://evil.example/steal')).toBeNull();
    expect(safeNextPath('//evil.example')).toBeNull();
    expect(safeNextPath('/\\evil.example')).toBeNull();
    expect(safeNextPath(null)).toBeNull();
  });
});
