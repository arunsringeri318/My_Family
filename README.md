# My Family

A private family space for the people you choose: one active family per sign-in that can switch by invitation or be added by an Owner/Admin, invitations bound to an exact email address, clear Owner / Admin / Member roles, and a secure place for family records.

This repository contains **Stage 1** plus the first Spark-compatible **Stage 2** slice:

- Google sign-in (“Continue with Google”) alongside email/password sign-up, sign-in, sign-out, password reset and email verification
- Owner family bootstrap (one active family per account)
- Email-bound, single-use invitations and acceptance, including for people who are already signed in or already belong to another family (accepting switches their active family)
- An all-logged-in-users list in Family access so Owners/Admins can see every verified login and add any of them to their family directly, even if they signed up separately or joined elsewhere
- Owner / Admin / Member roles, pausing, restoring, removing, re-inviting and ownership transfer
- **Stage 2 profiles:** add, edit and delete family member profiles with photo (compressed in-browser and stored in Firestore), name, gender, blood group, birthday, anniversary, Nakshatra, Raashi, qualification, phone, email, address, Google Maps location, optional identity documents (Aadhaar, PAN, passport, driving licence, voter ID), notes and up to 8 custom fields; the Family tab offers Tile, Table and Big tiles profile views beside Refresh (Big tiles shows two profiles side by side with large pictures and details underneath, collapsed by default behind View details)
- **Stage 2 family tree:** relationships for parents, sons, daughters, spouses, sons/daughters-in-law, in-laws, grandparents, grandchildren, uncles/aunts, nephews/nieces and cousins, with cycle/duplicate checks and a top-down visual tree with connectors; clicking a tile opens that person’s profile form, and the tree can be exported as a high-resolution 3x PNG image
- **Home "For Rituals" tile:** lists each family member's name and Nakshatra under “Names & Nakshatra's”, while the overview tiles sit side by side on every screen size
- **Stage 2 calendar:** a complete month grid with previous/next/today navigation, event markers on each day, selected-day details, and add/edit/delete for events, alongside birthdays and anniversaries derived from profiles, yearly custom events, one-time custom events, upcoming dates and past events. The Home “Coming up” card shows the next real dates.
- **Stage 2 reminders (in Settings):** family to-do reminders with a date, optional time, notes, complete/restore and delete live in the Settings tab, along with compact account and family-detail tiles
- **Tracker (infant growth):** the Tracker tab records an infant’s weight (kg), height (cm), date, notes and up to 8 custom measurements (for example head circumference or feeding); the infant name is chosen from a dropdown filled automatically from Family profiles (plus names already used in growth entries, with an “Other name…” fallback), and weight and height tiles sit side by side, entries are grouped per infant with latest readings and change since the previous reading, and each infant’s detailed measurement history is collapsed by default
- **Installable PWA:** web app manifest (`public/manifest.json`), 192/512px any and maskable icons, an apple-touch-icon, app shortcuts, and an offline app-shell service worker (`public/sw.js`); browsers offer Install app / Add to Home Screen, and the header three-dot menu opens the native prompt or shows the manual steps
- **Header three-dot menu:** Install app, appearance (Light / Dark / System) and, for Owners and Admins only, Export data and Import data. Export downloads a JSON backup of profiles, relationships, events, reminders and growth entries; Import validates a chosen backup file, shows a preview, then adds its records as new documents (existing records and family settings are kept, relationships are reconnected to the newly created profiles, and reminder completion is restored)
- Firestore security rules that enforce every privileged change, plus real dashboard, family, tree, calendar and access-management screens
- Unit tests, Firestore rules tests and emulator-backed Auth + Firestore integration tests

Still not built: private document uploads and push/browser-notification reminders (reminders are shown inside the app). The service worker only caches the app shell and static assets for offline startup; family data still comes from Firestore and needs a connection to change. Profile photos are resized and compressed in the browser and stored in the member's Firestore document, so no Cloud Storage/Blaze plan is needed; larger document uploads would need a storage plan.

---

## Architecture

| Concern | Provider |
| --- | --- |
| Source code and CI/CD | GitHub (`arunsringeri318/My_Family`) |
| Web app hosting | **GitHub Pages** — `https://arunsringeri318.github.io/My_Family/` (deployed by GitHub Actions) |
| Sign-in and account emails | Firebase Authentication (Email/Password and Google) |
| Database and security rules | Cloud Firestore |
| Privileged operations | Browser-side Firestore transactions validated by `firestore.rules` |
| Installable app / offline shell | Web App Manifest, icons and a service worker served from GitHub Pages (no extra service) |
| Backend Firebase project | `myfamilysringeri` |

Stage 1 runs entirely on the **Firebase Spark (free) plan**: no Cloud Functions and no Cloud Storage deployment. Firebase Hosting is not used either. Firestore rules are the authority for every privileged write; the app never stores or needs a service-account key to run.

### Data model

| Path | Who writes it | Who can read it from the browser |
| --- | --- | --- |
| `users/{uid}` | Each verified login creates/refreshes its own minimal entry (`email`, `displayName`, timestamps) on sign-in and on bootstrap/acceptance | The user themselves, and active Owners/Admins of any family (listable so they can add registered logins to their family) |
| `familyUsers/{uid}` | The user on bootstrap / invitation acceptance (including switching families); active Owners/Admins for role/status changes and direct adds; the Owner during ownership transfer | The user themselves, and active Owners/Admins of any family (single-document reads only; never listed) |
| `families/{familyId}` | Created on bootstrap; active Owners/Admins may update **only** `name`, `adultAgeThreshold`, `updatedAt`, `updatedBy`; ownership transfer updates `ownerId` | Active members of that family |
| `families/{familyId}/directory/{uid}` | The user on bootstrap / acceptance; active Owners/Admins for role/status changes and direct adds; the Owner during ownership transfer; the leaving user or adding manager deletes the old family's entry when a login switches families | Active members of that family |
| `families/{familyId}/members/{memberId}` | Any active member creates/updates; creator or a manager deletes | Active members of that family |
| `families/{familyId}/relationships/{relationshipId}` | Any active member creates; creator or a manager deletes (immutable) | Active members of that family |
| `families/{familyId}/events/{eventId}` | Any active member creates/updates; creator or a manager deletes | Active members of that family |
| `families/{familyId}/reminders/{reminderId}` | Any active member creates/updates; creator or a manager deletes | Active members of that family |
| `families/{familyId}/growthEntries/{entryId}` | Any active member creates/updates; creator or a manager deletes | Active members of that family |
| `invitations/{invitationId}` | Active Owners/Admins create and revoke; the invited user accepts | The exact invited verified email, or active Owners/Admins of that family |

Every other document is denied by default.

### Client-side family actions

The operations that would traditionally live in Cloud Functions are implemented in `src/lib/family-actions.ts` using the Firestore web SDK's `runTransaction`:

| Action | Purpose |
| --- | --- |
| `ensureUserProfile` | Creates or refreshes the caller's minimal entry in the app-wide login directory (`users/{uid}`), called automatically after verified sign-in |
| `bootstrapFamily` | Creates the caller's family, Owner membership, directory entry and login-directory entry in one atomic commit |
| `inviteMember` | Creates an email-bound single-use invitation and returns a shareable `inviteUrl`; older pending links for the same email in that family are revoked |
| `acceptInvitation` | Accepts an invitation for the caller's verified email (`invitationId` optional; otherwise the newest pending invitation for that email). For someone already active in another family, it switches their active family in one transaction, updates/removes directory entries and keeps their login/profile |
| `addUserToFamily` | Lets an active Owner/Admin add any registered login from the all-logged-in-users list; when the person belongs to another family, their active family moves to the manager's family and the old directory entry is removed |
| `manageFamilyUser` | `set_role`, `set_status` (`active` / `disabled` / `removed`) and `transfer_ownership` |
| `revokeInvitation` | Cancels a pending invitation so its link stops working |

Errors carry a stable code (for example `invitation_expired`) that the UI maps to safe wording and never displays raw server messages.

#### How the rules enforce each action

`firestore.rules` is the security boundary, not the browser code:

- **Verified account required**: every write requires `request.auth.token.email_verified == true`.
- **One active family per login, switchable**: a membership is created for the caller's own user ID as the Owner of a brand-new family, by accepting a valid invitation, or by a manager adding that registered login directly. Accepting an invitation to a different family switches the active `familyId` and removes the old family's directory entry in the same transaction. This works for any signed-in account, including the Owner of another family; in that case the previous family is left without an Owner, so transfer ownership there first if other members still rely on it (the UI warns about this).
- **Bootstrap is atomic**: `families/{id}`, `familyUsers/{uid}`, `families/{id}/directory/{uid}` and `users/{uid}` must all exist after the commit with matching Owner fields, audit fields and timestamps (`getAfter()`).
- **Invitations are email-bound, single-use and expiring**: creation requires an active manager of that family, a lowercase email, a 1–30 day expiry range and audit fields. Acceptance requires the caller's verified email to equal the invitation email, the invitation to be pending and unexpired, and updates `acceptedAt`/`acceptedBy` in the same commit that creates, reactivates or switches the membership. Accepting twice is rejected.
- **The login directory is self-managed**: each verified account may create/update only its own `users/{uid}` with its authenticated email and a display name of at most 120 characters; only active Owners/Admins of any family may list it, and managers can add a registered login through the same atomic membership + directory sync checks.
- **Role and status changes stay in sync**: only active Owners/Admins may change another non-Owner account; Admins cannot change other Admins; the Owner cannot be changed except through ownership transfer; membership and directory entries must agree after the commit. A removed member cannot be restored directly — a fresh invitation is required.
- **Ownership transfer is atomic**: the family's `ownerId`, the new Owner's membership/directory, and the old Owner's Admin membership/directory all change in one commit, and only the current Owner may perform it.
- **Invitations cannot be tampered with**: only pending invitations can be revoked by managers, and only the invitee can mark one accepted.
- **Stage 2 data is family-private**: profiles, relationships, events, reminders and growth entries are readable and writable only by active members of that family while verified. Every write is shape-checked (field names, lengths, date formats, allowed types and numeric ranges for growth measurements), audit fields cannot be spoofed, profile/event/reminder/growth `familyId`, `createdBy` and `createdAt` are immutable, relationships must reference two existing profiles in the same family, and only the creator or an Owner/Admin can delete. Deleting a profile does not automatically delete relationships that mention it; the UI lists them so they can be cleaned up.

Firestore rules are not a substitute for backups or server-side secrets, but for this scope they enforce the same authorization boundaries the old callables covered. The client performs the same checks first only to show friendly messages and to avoid pointless writes.

### Spark plan notes

- Firestore free-tier quotas (per day, per project): 50,000 document reads, 20,000 writes and 20,000 deletes, plus 1 GiB stored. A small family using My Family stays far below these; a permission-denied transaction does not consume a successful write.
- Google sign-in, Email/Password sign-in and Auth's own verification/reset emails are free on Spark. There is no email provider for invitations, so links are copied and shared manually (see below).
- Cloud Storage uploads and Cloud Functions are **not** used. Profile photos are resized in the browser and stored inside the Firestore profile document; larger private document uploads are not implemented yet and would need a storage choice when that milestone begins.

### Invitations: link sharing, no email provider

My Family does **not** send invitation emails yet. When an Owner or Admin creates an invitation, the app shows a single-use link such as:

```
https://arunsringeri318.github.io/My_Family/accept-invite?invitation=<invitationId>
```

Copy it and send it to the person yourself (WhatsApp, SMS or your own email). The link only works for an account signed in with the **exact invited email address** after that address has been verified. If that person is already signed in — including when they already belong to a different family — the link opens the normal accept screen instead of blocking them, and accepting switches their active family to the inviting family. Inviting the same email again cancels the previous pending link; pausing or removing someone also cancels their pending invitations.

Owners and Admins can also open **Family access → All logged-in users** to see every verified account that has signed in to My Family, whether it created its own family or joined through an invitation, and use **Add to family** to bring any logged-in account into their family directly — whether it signed up on its own, joined by invitation, or owns another family. Only family Owners/Admins can list this directory; Members cannot.

Links are built from the current app origin and the Vite base path: GitHub Pages in production, `http://localhost:5173/My_Family` in local development. `DEFAULT_APP_BASE_URL` in `src/shared/config.ts` is the fallback used by tests.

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

Only the domains in **Authentication → Settings → Authorized domains** can be used in action links. Keep `localhost`, `arunsringeri318.github.io` and `myfamilysringeri.firebaseapp.com` authorized.

### GitHub Pages details

- The app is a single-page app served from the `/My_Family/` project-site base path. `vite.config.ts` sets `base: '/My_Family/'`, and `BrowserRouter` uses the same base.
- `pnpm build` also writes `dist/404.html` (a copy of `index.html`) and `dist/.nojekyll`, so deep links such as `/My_Family/accept-invite?...` and `/My_Family/auth/action?...` load correctly on GitHub Pages.
- If you later attach a custom domain or rename the repository, update `APP_BASE` in `vite.config.ts` and `DEFAULT_APP_BASE_URL` in `src/shared/config.ts`.

---

## Owner-side Firebase and GitHub setup (one time)

The repository and CI are ready, but nobody can sign in against the live project until these steps are done. No Firebase credentials are stored in this repository.

1. **Open the project**: <https://console.firebase.google.com/project/myfamilysringeri>. Stay on the **Spark** plan — no upgrade is needed for Stage 1.
2. **Add a Web app** under Project settings → General → Your apps. Copy the six config values (`apiKey`, `authDomain`, `projectId`, `storageBucket`, `messagingSenderId`, `appId`). `storageBucket` is part of the standard web config even though Stage 1 does not use Storage; no bucket needs to be created.
3. **Authentication**: Get started → Sign-in method → enable **Email/Password** and **Google** (pick a support email and keep the Firebase-generated Web SDK OAuth client; no secret goes into the repo). Under Settings → Authorized domains add `arunsringeri318.github.io` and make sure `localhost` and `myfamilysringeri.firebaseapp.com` are present.
4. **Firestore Database**: create a database in production mode (for example in `asia-south1`). Do not hand-create collections; the app creates them through the validated transactions.
5. **Email templates**: the default Firebase verification and password-reset emails work with `handleCodeInApp: true`; you may customize their wording under Authentication → Templates. No template change is required for the links to return to `/auth/action`.
6. **API key restrictions** (recommended): in Google Cloud Console → APIs & Services → Credentials → the browser key, restrict it to `arunsringeri318.github.io` and `localhost:5173`. The key is a public identifier, but it should not be usable from arbitrary sites.
7. **GitHub Pages via Actions**: GitHub → Settings → Pages → Build and deployment → Source: **GitHub Actions**. The deploy workflow publishes the built app to `https://arunsringeri318.github.io/My_Family/`.
8. **Add GitHub Actions variables and deploy credentials** (details below), then push to `main` or re-run the Deploy workflow so the live site picks up the Firebase config.

### Deploying Firestore rules and indexes

The app itself needs no service account and no key. Only the automated rules/indexes deployment (`firebase` job in `deploy.yml`) needs credentials, and it accepts either of these GitHub secrets:

1. **`FIREBASE_TOKEN` (recommended)** — the token printed by `firebase login:ci`. This uses your Google account's own Firebase CLI authorization, so it still works when your Google organization blocks service-account key creation. Generate it locally (or in Google Cloud Shell):
   ```bash
   pnpm dlx firebase-tools@16.0.1 login:ci --no-localhost
   ```
   Open the printed URL, approve access, paste the code back, then save the printed token as the secret:
   ```bash
   gh secret set FIREBASE_TOKEN --repo arunsringeri318/My_Family
   ```
   (or in GitHub: Settings → Secrets and variables → Actions → New repository secret → `FIREBASE_TOKEN`). It is a credential: never commit it or put it in a `VITE_` variable.
2. **`FIREBASE_SERVICE_ACCOUNT_MYFAMILYSRINGERI`** — a service-account JSON key for an account with permission to deploy Firestore rules and indexes (roles **Firebase Admin** and **Firebase Rules Admin**). Some Google organizations disable service-account key creation with the `iam.disableServiceAccountKeyCreation` policy; in that case use `FIREBASE_TOKEN` instead (or deploy manually). Never put the JSON in a `VITE_` variable, `.env`, or any file in the repository.

You can also deploy rules and indexes manually from a machine logged in with `firebase login`:

```bash
pnpm install --frozen-lockfile
pnpm dlx firebase-tools@16.0.1 deploy --project myfamilysringeri \
  --only firestore:rules,firestore:indexes
```

`.firebaserc` already pins the default project to `myfamilysringeri`. `firestore.indexes.json` contains the two composite indexes used for listing a family's invitations and looking up an invitee's pending invitations by email.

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
VITE_FIREBASE_AUTH_DOMAIN=myfamilysringeri.firebaseapp.com
VITE_FIREBASE_PROJECT_ID=myfamilysringeri
VITE_FIREBASE_STORAGE_BUCKET=myfamilysringeri.firebasestorage.app
VITE_FIREBASE_MESSAGING_SENDER_ID=...
VITE_FIREBASE_APP_ID=...
```

The app refuses to start while any value is still a placeholder, or if a value looks like a private key or service-account JSON. **Never** put a service-account key or private key in a `VITE_` variable.

```bash
pnpm dev
```

Open the printed Local URL including the base path: `http://localhost:5173/My_Family/`.

### Option B — local Firebase emulators (no cloud project needed)

Start the Auth and Firestore emulators in one terminal:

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

`VITE_USE_FIREBASE_EMULATORS` only takes effect in dev builds and is ignored in production builds. Emulator ports are configured in `firebase.json` (Auth `9098`, Firestore `8181`). There are no Functions or Storage emulators.

Emails “sent” by the Auth emulator are logged to the emulator terminal; you can open the printed action link in the browser to test verification and password reset.

---

## Tests and checks

```bash
pnpm typecheck           # TypeScript for the web app and shared domain code
pnpm lint                # ESLint
pnpm test                # unit tests (UI, validation, pure access rules)
pnpm test:rules          # Firestore security-rules + client-action tests (starts the Firestore emulator)
pnpm test:integration    # Auth + Firestore emulator flow tests (real accounts, tokens and rules)
pnpm build               # production web build (including GitHub Pages 404.html fallback)
pnpm check               # all of the above
```

Emulator-backed tests use the `demo-my-family` project id, so they never touch the real Firebase project and need no credentials. `tests/rules` loads `firestore.rules` into the Firestore emulator and drives both raw Firestore calls and the same `family-actions` functions the UI uses; `tests/integration` creates real Auth emulator accounts, verifies emails through recorded action codes, and runs bootstrap, invitation binding, switching families by invitation, direct adds from the all-logged-in-users list, role changes, pausing, removing, re-inviting, ownership transfer and revocation end to end.

---

## GitHub Actions deployment

Two workflows live in `.github/workflows`:

- **`ci.yml`** runs on every push and pull request: frozen install, typecheck, lint, unit tests, rules tests, integration tests and web build.
- **`deploy.yml`** runs on push to `main` (and manually), with two independent jobs:
  - **pages** — verifies the app, builds it with the repository variables below, and deploys `dist` to GitHub Pages at `https://arunsringeri318.github.io/My_Family/`.
  - **firebase** — authenticates with `FIREBASE_TOKEN` (or a service-account JSON key, if your organization allows one) and deploys only **Firestore rules and indexes** to `myfamilysringeri`. It does not deploy Hosting, Functions or Storage.

Repository configuration (GitHub → Settings → Secrets and variables → Actions):

**Variables** (public web config — not secrets):

| Variable | Value |
| --- | --- |
| `VITE_FIREBASE_API_KEY` | Web API key from the Firebase web app config |
| `VITE_FIREBASE_AUTH_DOMAIN` | `myfamilysringeri.firebaseapp.com` |
| `VITE_FIREBASE_PROJECT_ID` | `myfamilysringeri` |
| `VITE_FIREBASE_STORAGE_BUCKET` | `myfamilysringeri.firebasestorage.app` |
| `VITE_FIREBASE_MESSAGING_SENDER_ID` | Sender ID from the web app config |
| `VITE_FIREBASE_APP_ID` | App ID from the web app config |

**Secrets** (only for the rules & indexes deploy job; optional if you deploy rules manually). Set **either**:

| Secret | Value |
| --- | --- |
| `FIREBASE_TOKEN` | Token printed by `pnpm dlx firebase-tools@16.0.1 login:ci` (preferred; works without service-account keys) |
| `FIREBASE_SERVICE_ACCOUNT_MYFAMILYSRINGERI` | JSON key of a Google Cloud service account allowed to deploy Firestore rules and indexes (fails if your organization blocks key creation) |

---

## Security notes

- There is no privileged server code in Stage 1. Every write is a browser transaction checked by `firestore.rules`, including cross-document checks with `getAfter()` that keep family, membership, directory and invitation documents consistent.
- Rules check the caller's own `familyUsers/{uid}` membership, so pausing or removing someone takes effect immediately on reads and writes.
- Every write requires a verified Firebase email; invitation acceptance is bound to the exact verified email address and each link can be accepted only once before it expires.
- Active Owners/Admins can read membership documents and list the app-wide `users` login directory (email, display name, timestamps only) so they can add any registered login to their family. Listing `familyUsers` is never allowed. Members and signed-out visitors cannot list `users`, and no login can write another account's directory entry.
- Invitation and family IDs are validated as document IDs; family settings are validated in both the rules and the UI.
- `.env`, service-account keys and CLI tokens are git-ignored. `.env.example` contains placeholders only. Credentials belong only in the GitHub Actions secret for the rules deploy job.
- This is a private family app, not a public social network; invitation links should still be shared only with the intended person, since anyone holding a link can open the page (but only the invited email can accept).

## Stage 2 progress and what is not built yet

Implemented so far: family profiles (including photo, blood group, Nakshatra/Raashi, anniversary, qualification, Google Maps location, optional identity documents and custom fields), extended relationships with a visual tree and high-resolution PNG export, the complete month calendar (birthdays, anniversaries, custom events, upcoming and past lists), family reminders, the infant growth tracker for weight, height and custom measurements, Google sign-in, the Home "For Pooja" name/Nakshatra tile and real "Coming up" dates, installable PWA support (manifest, icons, offline app shell and a header three-dot menu with Install app, appearance options, admin-only Export data and admin-only Import data), a Tracker tab for infant growth, reminders inside Settings, compact Settings tiles, high-fidelity accessible dropdowns everywhere (searchable long lists, grouped options, keyboard navigation and selected check marks), and a slightly smaller app-wide type scale for easier reading on phones. Settings no longer includes a currency field; currency was removed from new family documents and rules, while legacy `currencyCode` values already stored on older family documents are simply ignored. Rules, unit tests, rules tests and integration coverage are included. Private document uploads are not implemented yet and will need a storage plan (Cloud Storage requires the Blaze plan) or another approach when that milestone starts. Money/expense tracking is intentionally not planned.
