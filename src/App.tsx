import { useLayoutEffect, type ReactNode } from 'react';
import {
  BrowserRouter,
  Navigate,
  Outlet,
  Route,
  Routes,
  useLocation,
  useSearchParams,
} from 'react-router-dom';
import { AppShell } from '@/components/AppShell';
import { FullPageLoader } from '@/components/ui';
import { AuthProvider } from '@/features/auth/AuthProvider';
import { useAuth } from '@/features/auth/auth-context';
import { ThemeProvider } from '@/features/theme/ThemeProvider';
import { APP_BASE_PATH, safeNextPath } from '@/lib/api';
import { AccessRevokedPage } from '@/pages/AccessRevokedPage';
import { CalendarPage } from '@/pages/CalendarPage';
import { FamilyAccessPage } from '@/pages/FamilyAccessPage';
import { FamilyPage } from '@/pages/FamilyPage';
import { HomePage } from '@/pages/HomePage';
import { MembershipErrorPage } from '@/pages/MembershipErrorPage';
import { NotFoundPage } from '@/pages/NotFoundPage';
import { OnboardingPage } from '@/pages/OnboardingPage';
import { SettingsPage } from '@/pages/SettingsPage';
import { SetupRequiredPage } from '@/pages/SetupRequiredPage';
import { TrackerPage } from '@/pages/TrackerPage';
import { TreePage } from '@/pages/TreePage';
import { AcceptInvitePage } from '@/pages/auth/AcceptInvitePage';
import { AuthActionPage } from '@/pages/auth/AuthActionPage';
import { ForgotPasswordPage } from '@/pages/auth/ForgotPasswordPage';
import { SignInPage } from '@/pages/auth/SignInPage';
import { SignUpPage } from '@/pages/auth/SignUpPage';


/** Every tab starts at the top of its page instead of inheriting the previous scroll position. */
function ScrollToTop() {
  const { pathname, hash } = useLocation();
  useLayoutEffect(() => {
    // Temporarily disable CSS smooth scrolling so the new tab opens at the top
    // immediately instead of animating through the previous page's scroll.
    const root = document.documentElement;
    const previous = root.style.scrollBehavior;
    root.style.scrollBehavior = 'auto';
    const target = hash ? document.getElementById(decodeURIComponent(hash.slice(1))) : null;
    if (target) {
      target.scrollIntoView();
    } else {
      window.scrollTo(0, 0);
    }
    root.style.scrollBehavior = previous;
  }, [pathname, hash]);
  return null;
}

/** Sign-in / sign-up pages redirect people who already have an active session. */
function PublicOnly({ children }: { children: ReactNode }) {
  const { user, membership, loading, membershipLoading, membershipError } = useAuth();
  const [searchParams] = useSearchParams();

  if (loading) return <FullPageLoader label="Checking your session…" />;
  if (!user) return <>{children}</>;
  const next = safeNextPath(searchParams.get('next'));
  // A post-login destination (for example an invitation link) wins over the
  // default routing below, whether the person used email/password or Google.
  if (next) return <Navigate to={next} replace />;
  if (membershipLoading && !membership) return <FullPageLoader label="Opening your family space…" />;
  if (membership?.status === 'active') return <Navigate to="/" replace />;
  if (!membership && !membershipError) return <Navigate to="/onboarding" replace />;
  return <Navigate to="/" replace />;
}

function RequireUser({ children }: { children: ReactNode }) {
  const { user, loading, membership, membershipLoading, membershipError } = useAuth();
  const location = useLocation();

  if (loading) return <FullPageLoader label="Opening your family space…" />;
  if (!user) {
    const next = `${location.pathname}${location.search}`;
    return <Navigate to={`/signin?next=${encodeURIComponent(next)}`} replace />;
  }
  if (membershipLoading && !membership) return <FullPageLoader label="Checking your family access…" />;
  if (membershipError && !membership) return <MembershipErrorPage />;
  return <>{children}</>;
}

function OnboardingGate() {
  const { membership } = useAuth();
  if (membership) return <Navigate to="/" replace />;
  return <OnboardingPage />;
}

/** Everything inside the app shell requires an active family membership. */
function RequireActiveFamily() {
  const { user, membership, loading, membershipLoading, membershipError } = useAuth();
  const location = useLocation();

  if (loading) return <FullPageLoader label="Opening your family space…" />;
  if (!user) {
    const next = `${location.pathname}${location.search}`;
    return <Navigate to={`/signin?next=${encodeURIComponent(next)}`} replace />;
  }
  if (membershipLoading && !membership) return <FullPageLoader label="Checking your family access…" />;
  if (membershipError && !membership) return <MembershipErrorPage />;
  if (!membership) return <Navigate to="/onboarding" replace />;
  if (membership.status !== 'active') return <AccessRevokedPage />;
  return <Outlet />;
}

function AppRoutes() {
  const { configured } = useAuth();
  if (!configured) return <SetupRequiredPage />;

  return (
    <Routes>
      <Route
        path="/signin"
        element={
          <PublicOnly>
            <SignInPage />
          </PublicOnly>
        }
      />
      <Route
        path="/signup"
        element={
          <PublicOnly>
            <SignUpPage />
          </PublicOnly>
        }
      />
      <Route
        path="/forgot-password"
        element={
          <PublicOnly>
            <ForgotPasswordPage />
          </PublicOnly>
        }
      />
      <Route path="/auth/action" element={<AuthActionPage />} />
      <Route path="/reset-password" element={<Navigate to="/auth/action" replace />} />
      <Route path="/auth/callback" element={<Navigate to="/auth/action" replace />} />
      <Route path="/accept-invite" element={<AcceptInvitePage />} />

      <Route
        path="/onboarding"
        element={
          <RequireUser>
            <OnboardingGate />
          </RequireUser>
        }
      />

      <Route element={<RequireActiveFamily />}>
        <Route element={<AppShell />}>
          <Route index element={<HomePage />} />
          <Route path="family" element={<FamilyPage />} />
          <Route path="tree" element={<TreePage />} />
          <Route path="calendar" element={<CalendarPage />} />
          <Route path="tracker" element={<TrackerPage />} />
          <Route path="reminders" element={<Navigate to="/tracker" replace />} />
          <Route path="settings" element={<SettingsPage />} />
          <Route path="settings/access" element={<FamilyAccessPage />} />
          <Route path="*" element={<NotFoundPage />} />
        </Route>
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <BrowserRouter basename={APP_BASE_PATH}>
          <ScrollToTop />
          <AppRoutes />
        </BrowserRouter>
      </AuthProvider>
    </ThemeProvider>
  );
}
