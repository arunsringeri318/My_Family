import type { User } from 'firebase/auth';
import type { Membership } from './domain';

export interface AuthContextValue {
  /** Whether Firebase web configuration is present and safe. */
  configured: boolean;
  user: User | null;
  membership: Membership | null;
  /** True while the initial auth state and membership are being resolved. */
  loading: boolean;
  membershipLoading: boolean;
  /** Set when the membership lookup failed (for example, offline). */
  membershipError: string | null;
  refreshMembership: () => Promise<Membership | null>;
  /** Reloads the Firebase Auth user (for example after verifying an email). */
  refreshUser: () => Promise<User | null>;
  signOut: () => Promise<void>;
}
