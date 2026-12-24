# My Family

A private family space for the people you choose: one shared family per sign-in, invitations that are bound to an exact email address, clear Owner / Admin / Member roles, and a secure place for future family records.

This repository contains **Stage 1** only:

- Email/password sign-up, sign-in, sign-out, password reset and email verification
- Owner family bootstrap (one family per account)
- Email-bound, single-use invitations and acceptance
- Owner / Admin / Member roles, pausing, restoring, removing, re-inviting and ownership transfer
- Firestore and Storage security rules, real dashboard and access-management screens
- Unit tests, Firestore rules tests and emulator-backed integration tests

Stage 2 (family member profiles, records, money, documents and so on) has **not** started. The `families/{familyId}/members` collection and the private Storage path are reserved and read-only in the rules, ready for that stage.

---

## Architecture

| Concern | Provider |
| --- | --- |
| Source code and CI/CD | GitHub (`arunsringeri318/My_Family`) |
| Web app hosting | **GitHub Pages** — `https://arunsringeri318.github.io/My_Family/` (deployed by GitHub Actions) |
| Sign-in and account emails | Firebase Authentication (Email/Password) |
| Database and security rules | Cloud Firestore |
| File storage and security rules | Cloud Storage for Firebase |
| Privileged operations | Callable Cloud Functions (`asia-south1`) using the Admin SDK |
| Backend Firebase project | `myfamilysingeri` |

The backend stays on Firebase (Authentication, Firestore, Storage, Cloud Functions). Hosting is on GitHub Pages, deployed by GitHub Actions, in the same spirit as FinTrack. **Firebase Hosting is not used.**

### Data model

| Path | Who writes it | Who can read it from the browser |
| --- | --- | --- |
| `familyUsers/{uid}` | Cloud Functions (Admin SDK) | Only that signed-in user |
| `families/{familyId}` | Functions create it; active Owners/Admins may update **only** `name`, `currencyCode`, `adultAgeThreshold`, `updatedAt`, `updatedBy` | Active members of that family |
| `families/{familyId}/directory/{uid}` | Cloud Functions only | Active members of that family |
| `families/{familyId}/members/{memberId}` | Functions only (reserved for Stage 2) | Active members of that family |
| `invitations/{invitationId}` | Cloud Functions only | Active Owners/Admins of that family |

Every other document is denied by default. The browser never creates families, memberships, directory entries or invitations directly.

### Callable Functions

All callables require a signed-in account with a **verified** email and live in `asia-south1`:

| Callable | Purpose |
| --- | --- |
| `bootstrapFamily` | Creates the caller's family and makes them its active Owner |
| `inviteMember` | Creates an email-bound single-use invitation and returns a shareable `inviteUrl` |
| `acceptInvitation` | Accepts an invitation for the caller's verified email (`invitationId` optional) |
| `manageFamilyUser` | `set_role`, `set_status` (`active` / `disabled` / `removed`) and `transfer_ownership` |
| `revokeInvitation` | Cancels a pending invitation so its link stops working |

Errors carry a stable `details.code` (for example `invitation_expired`). The browser maps that code to safe wording and never displays raw server messages.

### Invitations: link sharing, no email provider

My Family does **not** send invitation emails yet. When an Owner or Admin creates an invitation, the app shows a single-use link such as:

```
https://arunsringeri318.github.io/My_Family/accept-invite?invitation=<invitationId>
```

Copy it and send it to the person yourself (WhatsApp, SMS or your own email). The link only works for an account signed in with the **exact invited email address** after that address has been verified. Inviting the same email again cancels the previous pending link; pausing or removing someone also cancels their pending invitations.

The base URL for links defaults to `https://arunsringeri318.github.io/My_Family` and can be overridden with the `APP_BASE_URL` environment variable for the Functions runtime. Inside the Firebase emulator it automatically points at the local dev server (`http://localhost:5173/My_Family`).

### Account emails and `/auth/action`

Firebase Authentication sends verification and password-reset emails itself. Both are requested with `handleCodeInApp: true` and a continue URL on our own `/auth/action` page, for example:

```
https://arunsringeri318.github.io/My_Family/auth/action?mode=verifyEmail&oobCode=...&next=%2Fonboarding
```

`/auth/action` handles:

- `verifyEmail` — applies the code, refreshes the signed-in user and offers to continue
- `recoverEmail` — applies the code and confirms the restored address
- `resetPassword` — validates the new password and confirms the reset
- expired / already-used / unsupported links — explains the problem and offers a way forward
- `/auth/action` with no `oobCode` — a fallback completion screen

Only the domains in **Authentication → Settings → Authorized domains** can be used in action links. Keep `localhost`, `arunsringeri318.github.io` and `myfamilysingeri.firebaseapp.com` authorized.

### GitHub Pages details

- The app is a single-page app served from the `/My_Family/` project-site base path. `vite.config.ts` sets `base: '/My_Family/'`, and `BrowserRouter` uses the same base.
- `pnpm build` also writes `dist/404.html` (a copy of `index.html`) and `dist/.nojekyll`, so deep links such as `/My_Family/accept-invite?...` and `/My_Family/auth/action?...` load correctly on GitHub Pages.
- If you later attach a custom domain or rename the repository, update `APP_BASE` in `vite.config.ts` and `DEFAULT_APP_BASE_URL` in `functions/src/shared/config.ts`.

---

## Owner-side Firebase and GitHub setup (one time)

The repository and CI are ready, but nobody can sign in against the live project until these steps are done. There are no Firebase credentials in this repository and nothing was deployed by the migration itself.

1. **Open the project**: <https://console.firebase.google.com/project/myfamilysingeri>. Upgrade to the **Blaze** plan — Cloud Functions cannot be deployed on Spark.
2. **Add a Web app** under Project settings → General → Your apps. Copy the six config values (`apiKey`, `authDomain`, `projectId`, `storageBucket`, `messagingSenderId`, `appId`).
3. **Authentication**: Get started → Sign-in method → enable **Email/Password** (disable “Email link / passwordless”). Under Settings → Authorized domains add `arunsringeri318.github.io` and make sure `localhost` and `myfamilysingeri.firebaseapp.com` are present.
4. **Firestore Database**: create a database in production mode, ideally in `asia-south1` to sit near the Functions. Do not hand-create collections; the Functions create them.
5. **Storage**: get started and create the default bucket. The browser only gets access through `storage.rules`.
6. **Email templates**: the default Firebase verification and password-reset emails work with `handleCodeInApp: true`; you may customize their wording under Authentication → Templates. No template change is required for the links to return to `/auth/action`.
7. **API key restrictions** (recommended): in Google Cloud Console → APIs & Services → Credentials → the browser key, restrict it to `arunsringeri318.github.io` and `localhost:5173` for local development. Because the key is a public identifier it is safe to expose in the built site, but it should not be usable from arbitrary sites.
8. **Enable GitHub Pages via Actions**: GitHub → Settings → Pages → Build and deployment → Source: **GitHub Actions**. The deploy workflow publishes the built app to `https://arunsringeri318.github.io/My_Family/`.
9. **Add GitHub Actions variables and secret** (details below), then push to `main`.

---

## Local development

Prerequisites: Node **22**, pnpm **12**, and Java **25+** if you want to run the Firebase emulators (`firebase-tools` 16 refuses older JDKs).

```bash
pnpm install
```

### Option A — against the real Firebase project

```bash
cp .env.example .env
```

Paste the web app config from Firebase Console into `.env`:

```dotenv
VITE_FIREBASE_API_KEY=...
VITE_FIREBASE_AUTH_DOMAIN=myfamilysingeri.firebaseapp.com
VITE_FIREBASE_PROJECT_ID=myfamilysingeri
VITE_FIREBASE_STORAGE_BUCKET=myfamilysingeri.firebasestorage.app
VITE_FIREBASE_MESSAGING_SENDER_ID=...
VITE_FIREBASE_APP_ID=...
```

The app refuses to start while any value is still a placeholder, or if a value looks like a private key or service-account JSON. **Never** put a service-account key or private key in a `VITE_` variable; those belong only in GitHub Actions secrets.

```bash
pnpm dev
```

Open the printed Local URL including the base path: `http://localhost:5173/My_Family/`.

### Option B — local Firebase emulators (no cloud project needed)

Start the Auth, Firestore, Functions and Storage emulators in one terminal:

```bash
pnpm emulators
```

Then use these demo values in `.env` (they pass validation and talk only to the emulators):

```dotenv
VITE_FIREBASE_API_KEY=demo-api-key
VITE_FIREBASE_AUTH_DOMAIN=demo-my-family.firebaseapp.com
VITE_FIREBASE_PROJECT_ID=demo-my-family
VITE_FIREBASE_STORAGE_BUCKET=demo-my-family.firebasestorage.app
VITE_FIREBASE_MESSAGING_SENDER_ID=1234567890
VITE_FIREBASE_APP_ID=1:1234567890:web:demo
VITE_USE_FIREBASE_EMULATORS=true
```

`VITE_USE_FIREBASE_EMULATORS` only takes effect in dev builds and is ignored in production builds. Emulator ports are configured in `firebase.json` (Auth `9098`, Firestore `8181`, Functions `5002`, Storage `9198`).

Emails “sent” by the Auth emulator are logged to the emulator terminal; you can open the printed action link in the browser to test verification and password reset.

> The emulators load Functions from `functions/lib`, so rebuild them (`pnpm --filter @my-family/functions build`) after changing anything under `functions/src`.

---

## Tests and checks

```bash
pnpm typecheck           # web app + Cloud Functions TypeScript
pnpm lint                # ESLint for the whole workspace
pnpm test                # unit tests (frontend + pure Functions domain rules)
pnpm test:rules          # Firestore security-rules tests (starts the Firestore emulator)
pnpm test:integration    # callable Functions + security-rules flow against Auth/Firestore/Functions emulators
pnpm build               # production web build (including GitHub Pages 404.html fallback)
pnpm check               # all of the above
```

Emulator-backed tests use the `demo-my-family` project id, so they never touch the real Firebase project and need no credentials. `tests/rules` proves the rules allow only the intended reads/writes; `tests/integration` drives the real callables end to end (bootstrap, invitation binding, role changes, pausing, removing, re-inviting, ownership transfer and revocation) and verifies that Firestore rules react to access changes.

---

## GitHub Actions deployment

Two workflows live in `.github/workflows`:

- **`ci.yml`** runs on every push and pull request: frozen install, typecheck, lint, unit tests, Functions build, rules tests, integration tests and web build.
- **`deploy.yml`** runs on push to `main` (and manually), with two independent jobs:
  - **pages** — verifies the app, builds it with the repository variables below, and deploys `dist` to GitHub Pages at `https://arunsringeri318.github.io/My_Family/`.
  - **firebase** — authenticates with the service-account secret and deploys only **Firestore rules and indexes, Storage rules and Cloud Functions** to `myfamilysingeri`. It does not deploy Hosting.

Repository configuration (GitHub → Settings → Secrets and variables → Actions):

**Variables** (public web config — not secrets):

| Variable | Value |
| --- | --- |
| `VITE_FIREBASE_API_KEY` | Web API key from the Firebase web app config |
| `VITE_FIREBASE_AUTH_DOMAIN` | `myfamilysingeri.firebaseapp.com` |
| `VITE_FIREBASE_PROJECT_ID` | `myfamilysingeri` |
| `VITE_FIREBASE_STORAGE_BUCKET` | `myfamilysingeri.firebasestorage.app` |
| `VITE_FIREBASE_MESSAGING_SENDER_ID` | Sender ID from the web app config |
| `VITE_FIREBASE_APP_ID` | App ID from the web app config |

**Secret:**

| Secret | Value |
| --- | --- |
| `FIREBASE_SERVICE_ACCOUNT_MYFAMILYSRINGERI` | JSON key of a Google Cloud service account allowed to deploy Firebase resources |

To create the deploy account: Google Cloud Console → IAM & Admin → Service accounts → create one for this project, then grant it the roles `firebase deploy` needs for these targets — Firebase Admin, Firebase Rules Admin, Cloud Functions Admin, Service Account User, Cloud Build Editor, Artifact Registry Admin/Writer and Storage Admin (or an equivalent least-privilege set). Create a JSON key, paste the whole JSON into the GitHub secret, and do not store it anywhere in the repository. Enable the Cloud Functions, Cloud Build, Artifact Registry and Cloud Storage APIs if the first deploy asks for them.

`.firebaserc` already pins the default project to `myfamilysingeri`. To deploy the backend manually from a machine that is logged in with `firebase login` and has JDK 22+:

```bash
pnpm install --frozen-lockfile
pnpm --filter @my-family/functions build
pnpm dlx firebase-tools@16.0.1 deploy --project myfamilysingeri \
  --only firestore:rules,firestore:indexes,storage,functions
```

---

## Security notes

- All privileged writes go through Cloud Functions using the Admin SDK. Browser clients only call the callables or read documents the rules allow.
- Firestore and Storage rules check the caller's own `familyUsers/{uid}` membership, so pausing or removing someone takes effect immediately on reads as well as callables.
- Callables verify the Firebase ID token **and** that the email is verified; invitation acceptance is bound to the exact verified email.
- Invitation and family IDs are validated as document IDs; family settings are validated in both the rules and the UI.
- `.env` and service-account keys are git-ignored. `.env.example` contains placeholders only.
- This is a private family app, not a public social network; invitation links should still be shared only with the intended person, since anyone holding a link can open the page (but only the invited email can accept).

## Not in Stage 1

Family member profiles, records, money tracking, documents and any Storage upload/download UI are intentionally out of scope. The `members` collection and Storage path are reserved and covered by read-only rules so Stage 2 can build on them.
