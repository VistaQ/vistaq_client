# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

---

## Commands

```bash
npm run dev          # Start dev server on port 3000
npm run build        # Production build (Vite)
npm run test         # Run all tests once (Vitest)
npm run test:watch   # Run tests in watch mode
npm run lint         # ESLint
npx tsc --noEmit     # Type-check without emitting files
npm run gen:types    # Regenerate types.generated.ts from openapi.yaml
```

Run a single test file:
```bash
npm run test -- tests/pages/Prospects.test.tsx
```

---

## Architecture

**Stack:** React 19 SPA, Vite 6, TypeScript, Tailwind CSS v4 (`@tailwindcss/vite`) with shadcn/ui on Radix. No SSR, no server components.

**UI work:** read `DESIGN.md` before changing any screen. It says which component to use for what, and what each colour means.

**Deployment:** Vercel (Singapore). Branch workflow: `feat/*` → `staging` → `main` (production). Always create a feature branch; never commit directly to `staging`.

**External API:** `stg-apiv2.vistaq.co` (AWS) — all calls go through `services/apiClient.ts`. The `apiCall()` wrapper handles JWT auth (`Authorization: Bearer <token>` from localStorage), expired sessions (401), and error normalisation.

---

## Sign-in

Users sign in with an emailed one-time code; there are no passwords. `pages/Login.tsx` runs both steps:

1. `POST /auth/login` with `{ email }` emails the code and returns a `session`.
2. `POST /auth/login/verify` with `{ email, session, code }` returns the user and `tokens.accessToken`.

Registering returns no token, so `pages/Signup.tsx` requests a code and hands over to Login's code step.

- **Unknown emails:** the API answers them like known ones, so on-screen text says "If {email} has a VistaQ account…" and leaves open whether a code was sent.
- **Codes:** accept any length; the backend sets it.
- **Progress:** the email and `session` live in the router's history state, so the code step survives a reload while the user is in their email app.
- **Wrong codes:** after five, Login pauses for 30 seconds. Cognito locks the account for a few seconds at that point, and the API reports the lock as an ordinary wrong code.
- **Session:** store only the access token. It lasts 12 hours and there is no refresh route. On a 401, `apiCall()` clears it and fires `vistaq:session-expired`, which opens the session-expired modal. `AuthContext` also signs out after 30 idle minutes.

---

## State Management

Two global React Contexts, both defined at the root in `App.tsx`:

- **`AuthContext`** (`context/AuthContext.tsx`) — current user, sign-in/logout/register, user/group CRUD, global notification toast (`showNotification()`). Uses `useNavigate` internally, so every component tree wrapping `AuthProvider` must also be inside a Router.
- **`DataContext`** (`context/DataContext.tsx`) — prospects, events, coaching sessions, dashboard stats, group stats, badge tiers, point config. Fetches on mount; the `getProspectsByScope(user)` helper enforces role-based data isolation on the frontend (mirrors backend RLS).

Both contexts read/write `localStorage` for the auth token and cached user object. Session is restored on mount via `GET /auth/me`.

---

## Role System

Roles are defined in `types.ts` as `UserRole` enum: `ADMIN`, `MASTER_TRAINER`, `TRAINER`, `GROUP_LEADER`, `AGENT`.

Key permission rules applied consistently across the codebase:

| Capability | ADMIN | MASTER_TRAINER | TRAINER | GROUP_LEADER | AGENT |
|---|:---:|:---:|:---:|:---:|:---:|
| Prospect add/edit/delete | ❌ (view only) | ❌ | ❌ | ✅ (own) | ✅ (own) |
| Export Excel | ✅ | ❌ | ❌ | ✅ | ✅ |
| View prospects | ✅ all | ✅ all | ✅ managed groups | ✅ own | ✅ own |
| Admin pages (`/users`, `/admin-groups`, `/admin-rewards`, `/import`) | ✅ | ❌ | ❌ | ❌ | ❌ |
| My Sales / My Points | ❌ | ❌ | ❌ | ✅ | ✅ |

Admins only view prospects (decided 2026-12-29). The backend refuses their edits. It would accept a delete, but the page doesn't offer one.

Group leaders see and change only their own prospects in the app. The backend still sends them their whole group's, so `getProspectsByScope` in `context/DataContext.tsx` filters the list. Keep the backend's list as it is: a leader's view of a member's sales report uses it.

Route guards: `ProtectedRoute` (requires auth) and `AdminRoute` (requires `ADMIN` role) in `components/`.

---

## Types

`types.ts` is the single source of truth for all application types. Domain types (`User`, `Prospect`, `Event`, etc.) wrap generated types from `types.generated.ts` (produced by `openapi-typescript` from `openapi.yaml`).

Use `ProspectCreateBody` / `ProspectUpdateBody` (re-exported from `types.ts`) as the payload shapes for API calls — these are compiler-enforced from the OpenAPI spec.

---

## Testing

**Stack:** Vitest 4 + Testing Library + MSW 2 (mock service worker) + jsdom 29.

Key setup facts:
- `tests/setup.ts` — global config: localStorage polyfill (jsdom 29 regression workaround), `asyncUtilTimeout: 5000`, MSW server lifecycle.
- `tests/mocks/handlers.ts` — all MSW route handlers, driven by `tests/fixtures/testData.json`.
- `tests/mocks/auth.ts` — `loginAs(userKey)` helper: sets `localStorage` + `globalThis.__testCurrentUser` so MSW handlers return the right scoped data.
- `vite.config.ts` sets `VITE_API_URL: ""` for the test environment so `apiClient` uses relative `/api` paths that MSW can intercept (staging URL would bypass MSW entirely).
- Every test that renders `AuthProvider` must also wrap with `MemoryRouter` — `AuthContext` calls `useNavigate` internally.

Pattern for page tests:
```tsx
function renderWithProviders(ui: React.ReactElement) {
  return render(
    <MemoryRouter>
      <AuthProvider>
        <DataProvider>{ui}</DataProvider>
      </AuthProvider>
    </MemoryRouter>
  );
}
```

---

## Key Files

| File | Purpose |
|---|---|
| `services/apiClient.ts` | All HTTP calls — JWT auth, expired sessions, error normalisation |
| `context/AuthContext.tsx` | Auth state + user/group mutations |
| `context/DataContext.tsx` | All app data (prospects, events, coaching, stats) |
| `types.ts` | All domain types — wraps `types.generated.ts` |
| `types.generated.ts` | Auto-generated from `openapi.yaml` — do not edit manually |
| `index.css` | Colour, type and motion tokens |
| `components/ui/`, `components/app/` | shadcn/ui components, and VistaQ's shared pieces built from them |
| `constants/tokens.ts` | App version, calendar item styles and default badge tiers |
| `pages/ProspectDetail.tsx` | One prospect: progress, the next step, contact and history. Only the owning agent or group leader can change it; everyone else, admins included, views it |
| `utils/prospectFlow.ts` | What a prospect needs next and what each action sends. One action per save, changed fields only: the backend re-stamps dates and awards points from what a save contains |
| `components/prospects/` | The prospect forms, each in a `FormDialog` |
| `components/Layout.tsx` | Sidebar, phone tabs, and which nav items each role sees |
| `utils/roleUtils.ts` | Role helper functions |

---

## Environment Variables

`.env` (gitignored) — required for local dev:
```
VITE_API_URL=https://stg-apiv2.vistaq.co/api
VITE_EMAILJS_SERVICE_ID=...
VITE_EMAILJS_PUBLIC_KEY=...
VITE_EMAILJS_TEMPLATE_SUPPORT_ADMIN_ID=...
VITE_EMAILJS_TEMPLATE_SUPPORT_REPLY_ID=...
```

`.env.test` (committed) — overrides `VITE_API_URL=""` for test runs so MSW intercepts all requests.
