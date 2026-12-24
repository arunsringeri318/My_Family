import { logger } from 'firebase-functions';
import { HttpsError, onCall, type CallableRequest } from 'firebase-functions/v2/https';
import * as familyService from './services/family-service';
import { DEFAULT_APP_BASE_URL, FUNCTIONS_REGION } from './shared/config';
import { AppError, ERROR_MESSAGES } from './shared/errors';
import { isDocumentId, normalizeEmail, validateFamilyName, validateInvitationInput } from './shared/validation';

type HttpsErrorCode =
  | 'invalid-argument'
  | 'unauthenticated'
  | 'permission-denied'
  | 'not-found'
  | 'failed-precondition'
  | 'internal'
  | 'resource-exhausted';

const CALLABLE_OPTIONS = { region: FUNCTIONS_REGION, timeoutSeconds: 60, memory: '256MiB' as const };

interface AuthedCaller {
  uid: string;
  email: string;
}

function statusToHttpsCode(status: number): HttpsErrorCode {
  switch (status) {
    case 400:
      return 'invalid-argument';
    case 401:
      return 'unauthenticated';
    case 403:
      return 'permission-denied';
    case 404:
      return 'not-found';
    case 409:
    case 410:
      return 'failed-precondition';
    case 429:
      return 'resource-exhausted';
    default:
      return 'internal';
  }
}

/** Converts domain errors into safe HttpsErrors; unknown errors never leak. */
function toHttpsError(error: unknown, context: string): HttpsError {
  if (error instanceof HttpsError) return error;
  if (error instanceof AppError) {
    return new HttpsError(statusToHttpsCode(error.status), error.message, { code: error.code });
  }
  logger.error(`[${context}] unexpected failure`, error);
  return new HttpsError('internal', ERROR_MESSAGES.internal_error, { code: 'internal_error' });
}

/** Every privileged call requires a signed-in user with a verified email. */
function requireVerifiedCaller(request: CallableRequest): AuthedCaller {
  const auth = request.auth;
  if (!auth) throw new AppError(401, 'not_authenticated');
  const email = typeof auth.token.email === 'string' ? normalizeEmail(auth.token.email) : '';
  if (!email || auth.token.email_verified !== true) {
    throw new AppError(403, 'email_not_verified');
  }
  return { uid: auth.uid, email };
}

function readString(data: unknown, key: string): string | null {
  if (typeof data !== 'object' || data === null) return null;
  const value = (data as Record<string, unknown>)[key];
  return typeof value === 'string' ? value : null;
}

function readObject(data: unknown): Record<string, unknown> {
  return typeof data === 'object' && data !== null ? (data as Record<string, unknown>) : {};
}

function appBaseUrl(): string {
  const configured = (process.env.APP_BASE_URL ?? '').trim().replace(/\/+$/, '');
  if (configured) return configured;
  // Invitation links created on a local emulator should point at the local Vite dev server.
  if (process.env.FUNCTIONS_EMULATOR === 'true') return 'http://localhost:5173/My_Family';
  return DEFAULT_APP_BASE_URL;
}

/**
 * Creates the caller's family and makes them its active Owner.
 * Rejects accounts that already belong to a family.
 */
export const bootstrapFamily = onCall(CALLABLE_OPTIONS, async (request) => {
  try {
    const caller = requireVerifiedCaller(request);
    const familyNameInput = readString(request.data, 'familyName') ?? '';
    const nameResult = validateFamilyName(familyNameInput);
    if (!nameResult.ok) throw new AppError(400, 'family_name_invalid');
    return await familyService.bootstrapFamily(caller.uid, caller.email, nameResult.value);
  } catch (error) {
    throw toHttpsError(error, 'bootstrapFamily');
  }
});

/**
 * Creates a single-use invitation bound to the invited email address and
 * returns a shareable link. No email is sent by this function.
 */
export const inviteMember = onCall(CALLABLE_OPTIONS, async (request) => {
  try {
    const caller = requireVerifiedCaller(request);
    const parsed = validateInvitationInput(request.data);
    if (!parsed.ok) throw new AppError(400, 'invalid_invitation');
    const invitation = await familyService.createInvitation(
      caller.uid,
      parsed.value.email,
      parsed.value.role,
      parsed.value.expiresInDays,
    );
    const inviteUrl = `${appBaseUrl()}/accept-invite?invitation=${encodeURIComponent(invitation.id)}`;
    return { ...invitation, inviteUrl };
  } catch (error) {
    throw toHttpsError(error, 'inviteMember');
  }
});

/**
 * Accepts an invitation for the caller's verified email. When `invitationId`
 * is omitted, the newest pending invitation addressed to that email is used.
 */
export const acceptInvitation = onCall(CALLABLE_OPTIONS, async (request) => {
  try {
    const caller = requireVerifiedCaller(request);
    const rawId = readObject(request.data).invitationId;
    let invitationId: string | null = null;
    if (rawId !== undefined && rawId !== null && rawId !== '') {
      if (!isDocumentId(rawId)) throw new AppError(400, 'invalid_invitation_id');
      invitationId = rawId;
    }
    return await familyService.acceptInvitation(caller.uid, caller.email, invitationId);
  } catch (error) {
    throw toHttpsError(error, 'acceptInvitation');
  }
});

/**
 * Role changes, access status changes and ownership transfer. The family id is
 * always checked against the caller's own active membership inside the service.
 */
export const manageFamilyUser = onCall(CALLABLE_OPTIONS, async (request) => {
  try {
    const caller = requireVerifiedCaller(request);
    const data = readObject(request.data);
    const action = readString(data, 'action');
    const familyId = data.familyId;
    const targetUserId = data.targetUserId;
    if (!isDocumentId(familyId) || !isDocumentId(targetUserId)) {
      throw new AppError(400, 'invalid_request');
    }

    switch (action) {
      case 'set_role': {
        const role = data.role;
        if (role !== 'admin' && role !== 'member') throw new AppError(400, 'invalid_role');
        return await familyService.setFamilyUserRole(caller.uid, familyId, targetUserId, role);
      }
      case 'set_status': {
        const status = data.status;
        if (status !== 'active' && status !== 'disabled' && status !== 'removed') {
          throw new AppError(400, 'invalid_status');
        }
        return await familyService.setFamilyUserStatus(caller.uid, familyId, targetUserId, status);
      }
      case 'transfer_ownership':
        return await familyService.transferFamilyOwnership(caller.uid, familyId, targetUserId);
      default:
        throw new AppError(400, 'invalid_action');
    }
  } catch (error) {
    throw toHttpsError(error, 'manageFamilyUser');
  }
});

/** Revokes a pending invitation so its link can no longer be accepted. */
export const revokeInvitation = onCall(CALLABLE_OPTIONS, async (request) => {
  try {
    const caller = requireVerifiedCaller(request);
    const data = readObject(request.data);
    const familyId = data.familyId;
    const invitationId = data.invitationId;
    if (!isDocumentId(familyId)) throw new AppError(400, 'invalid_request');
    if (!isDocumentId(invitationId)) throw new AppError(400, 'invalid_invitation_id');
    return await familyService.revokeInvitation(caller.uid, familyId, invitationId);
  } catch (error) {
    throw toHttpsError(error, 'revokeInvitation');
  }
});
