import { ArrowUpRight, FileCode2, KeyRound, ShieldAlert, Terminal } from 'lucide-react';
import { LogoMark } from '@/components/Logo';
import { Alert, Card } from '@/components/ui';
import { firebaseConfig } from '@/lib/env';

const FIREBASE_PROJECT_URL = 'https://console.firebase.google.com/project/myfamilysringeri';

const STEPS = [
  {
    icon: FileCode2,
    title: 'Create your environment file',
    body: 'Copy .env.example to .env. It lists the six public web app values the browser needs. Never commit .env, and never put a service-account key or private key in a VITE_ variable.',
    code: 'cp .env.example .env',
  },
  {
    icon: KeyRound,
    title: 'Paste your Firebase web app config',
    body: 'In Firebase Console open Project settings → General → Your apps → Web app, then copy the config values into .env (no quotes needed). VITE_FIREBASE_* values are public identifiers, not server secrets.',
    code: 'VITE_FIREBASE_API_KEY=AIza…\nVITE_FIREBASE_AUTH_DOMAIN=myfamilysringeri.firebaseapp.com\nVITE_FIREBASE_PROJECT_ID=myfamilysringeri\nVITE_FIREBASE_STORAGE_BUCKET=myfamilysringeri.firebasestorage.app\nVITE_FIREBASE_MESSAGING_SENDER_ID=1234567890\nVITE_FIREBASE_APP_ID=1:1234567890:web:abc123',
  },
  {
    icon: Terminal,
    title: 'Enable services, deploy and restart',
    body: 'In the Firebase project enable Email/Password sign-in, create Firestore (the free Spark plan is enough — Stage 1 needs no Cloud Functions or Storage), add arunsringeri318.github.io to Authentication → Settings → Authorized domains, then deploy Firestore rules and indexes. GitHub Actions publishes the app to GitHub Pages. Full steps are in README.md.',
    code: 'pnpm install\npnpm dev',
  },
];

export function SetupRequiredPage() {
  const secretWarning = firebaseConfig.problem?.toLowerCase().includes('private key') ?? false;

  return (
    <div className="bg-mesh min-h-dvh px-4 py-8 sm:px-6 sm:py-12">
      <div className="mx-auto max-w-2xl">
        <div className="mb-7 flex items-center gap-3">
          <LogoMark className="h-11 w-11 rounded-2xl shadow-sm" />
          <div>
            <p className="text-lg font-extrabold tracking-tight text-ink">My Family</p>
            <p className="text-xs font-semibold text-muted">Private family space</p>
          </div>
        </div>

        <Card className="p-6 sm:p-8">
          <p className="mb-2 text-[0.7rem] font-extrabold tracking-[0.18em] text-brand uppercase">Owner setup</p>
          <h1 className="text-balance text-2xl font-extrabold tracking-tight text-ink sm:text-3xl">
            Connect your private backend to continue
          </h1>
          <p className="mt-3 text-pretty text-sm leading-relaxed text-muted">
            The app is ready, but it needs your own Firebase project (Authentication, Firestore and security rules)
            before anyone can sign in. No family data is stored or shown until it’s connected.
          </p>

          <Alert
            tone={secretWarning ? 'error' : 'warning'}
            className="mt-5"
            title={secretWarning ? 'Unsafe key detected' : 'Configuration needed'}
          >
            {firebaseConfig.problem}
          </Alert>

          <ol className="mt-7 space-y-5">
            {STEPS.map(({ icon: Icon, title, body, code }, index) => (
              <li key={title} className="flex gap-4">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-brand-soft text-brand-strong">
                  <Icon className="h-5 w-5" aria-hidden="true" />
                </div>
                <div className="min-w-0 flex-1">
                  <h2 className="text-sm font-extrabold text-ink">
                    <span className="mr-1.5 text-brand">{index + 1}.</span>
                    {title}
                  </h2>
                  <p className="mt-1 text-sm leading-relaxed text-muted">{body}</p>
                  <pre className="mt-2.5 overflow-x-auto rounded-xl border border-line bg-surface-3 px-3.5 py-2.5 text-xs leading-relaxed font-medium text-ink-soft">
                    <code>{code}</code>
                  </pre>
                </div>
              </li>
            ))}
          </ol>

          <div className="mt-7 rounded-2xl border border-line bg-surface-2/60 p-4">
            <div className="flex items-start gap-3">
              <ShieldAlert className="mt-0.5 h-4.5 w-4.5 shrink-0 text-brand" aria-hidden="true" />
              <p className="text-xs leading-relaxed text-muted">
                Only the public Firebase web app config belongs in this app. Creating families, invitations, role
                changes and ownership transfers run in the browser as Firestore transactions, and the rules in
                firestore.rules validate and authorise every write. Stage 1 uses no Cloud Functions or Storage, so the
                free Spark plan is enough. Service-account keys belong only in GitHub Actions secrets. Full steps are
                in{' '}
                <code className="rounded bg-surface-3 px-1 py-0.5 font-bold text-ink-soft">README.md</code>.
              </p>
            </div>
          </div>

          <a
            href={FIREBASE_PROJECT_URL}
            target="_blank"
            rel="noreferrer noopener"
            className="mt-5 inline-flex items-center gap-1.5 rounded-lg text-sm font-bold text-brand-strong underline-offset-4 hover:underline"
          >
            Open the Firebase console
            <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
          </a>
        </Card>
      </div>
    </div>
  );
}
