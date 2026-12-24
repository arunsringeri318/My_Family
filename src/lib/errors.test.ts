import { describe, expect, it } from 'vitest';
import { AppError, ERROR_MESSAGES } from '../shared/errors';
import { safeNextPath } from './api';
import {
  getAuthErrorMessage,
  getErrorMessage,
  getFirestoreErrorMessage,
  messageForCode,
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

describe('Firestore error parsing', () => {
  it('maps Firestore client errors to safe messages', () => {
    expect(getFirestoreErrorMessage({ code: 'permission-denied' })).toBe(ERROR_MESSAGES.forbidden);
    expect(getFirestoreErrorMessage({ code: 'unavailable' })).toMatch(/could not reach the server/i);
    expect(getFirestoreErrorMessage({ code: 'failed-precondition' })).toMatch(/indexes/i);
    expect(getFirestoreErrorMessage({ code: 'not-found' })).toBe(ERROR_MESSAGES.family_not_found);
    expect(getFirestoreErrorMessage(new Error('raw'), 'fallback')).toBe('fallback');
    expect(getFirestoreErrorMessage(new AppError(400, 'invalid_request', 'Enter a 12-digit Aadhaar number.'))).toBe(
      'Enter a 12-digit Aadhaar number.',
    );
  });
});

describe('messageForCode', () => {
  it('returns the stable safe message for a domain code', () => {
    expect(messageForCode('invitation_expired')).toBe(ERROR_MESSAGES.invitation_expired);
    expect(messageForCode('forbidden')).toBe(ERROR_MESSAGES.forbidden);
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
