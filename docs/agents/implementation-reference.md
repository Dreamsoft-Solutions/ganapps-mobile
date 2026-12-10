# Mobile implementation reference

Read the sections relevant to the task. Code paths and command working directories in this reference are relative to the repository root unless stated otherwise.

## Project Structure

### Feature entry points

Start with the row matching the task, then trace its imports and callers. Paths below belong to this repository.

| Task | First files |
| --- | --- |
| Password fields and shared input | [LoginForm.tsx](<../../src/components/forms/LoginForm.tsx>), [Input.tsx](<../../src/components/common/Input.tsx>) |
| Auth, refresh, response unwrapping | [useAuth.ts](<../../src/hooks/useAuth.ts>), [axios-instance.ts](<../../src/api/axios-instance.ts>), [interceptors](<../../src/api/interceptors>), [auth.store.ts](<../../src/store/auth.store.ts>) |
| Map, categories, nearby discovery | [home route](<../../src/app/(app)/(home)/index.tsx>), [useGanapsMap.ts](<../../src/hooks/useGanapsMap.ts>), [ganaps.ts](<../../src/api/endpoints/ganaps.ts>), [map](<../../src/components/map>) |
| Joined and saved Ganaps | [useJoinedGanaps.ts](<../../src/hooks/useJoinedGanaps.ts>), [useSavedGanaps.ts](<../../src/hooks/useSavedGanaps.ts>), [ganaps.tsx](<../../src/app/(app)/(ganaps)/ganaps.tsx>) |
| Friends profiles and loading | [[user-id].tsx](<../../src/app/(app)/(chat)/friend-profile/[user-id].tsx>), [useFriendsQuery.ts](<../../src/hooks/queries/useFriendsQuery.ts>), [friends.ts](<../../src/api/endpoints/friends.ts>), [FriendsHubView.tsx](<../../src/components/friends/FriendsHubView.tsx>) |
| Chat and realtime transport | [chat list](<../../src/app/(app)/(chat)/chat.tsx>), [Direct Chat route](<../../src/app/(app)/(chat)/direct-chat/[conversation-id].tsx>), [useChat.ts](<../../src/hooks/useChat.ts>), [useDirectChat.ts](<../../src/hooks/useDirectChat.ts>), [thread views](<../../src/components/chat>), [chat.ts](<../../src/api/endpoints/chat.ts>), [chat-socket.service.ts](<../../src/services/chat-socket.service.ts>) |
| Push tokens and notification routing | [push-notification.service.ts](<../../src/services/push-notification.service.ts>), [push-tokens.ts](<../../src/api/endpoints/push-tokens.ts>), [useNotificationQuerySync.ts](<../../src/hooks/useNotificationQuerySync.ts>), [native push setup](native-build-reference.md#push-notifications-on-ios) |
| Routes and screens | [routes.ts](<../../src/constants/routes.ts>), [app](<../../src/app>) |

Friends profile calls resolve to server `modules/friends`; Chat calls resolve to `modules/chat`. For the HTTP contract, inspect the assigned server checkout’s controller, request/response DTOs, and service.

### Fresh worktrees

Run Git and package commands from this repository or its assigned worktree. Check `git status --short --branch` first and read only the reference section matching the task. Load review checklists when reviewing the completed change.

Install locked dependencies with `npm ci`. A `node_modules` directory or junction does not prove the declared packages are installed; repair installation before diagnosing a missing-module failure.

For route typing, run `npx expo customize tsconfig.json` after installation or route-tree changes; `.expo/types` is ignored. This is separate from the human-only Drizzle migration workflow.

Sibling paths such as `../ganapps-server` apply only to the normal three-repo checkout. In a ticket worktree or standalone clone, use the explicitly assigned sibling checkout/worktree; resolve it with the owning repo’s `git worktree list` rather than guessing a path under this worktree.

### Navigation checks

Run `node scripts/check-docs.mjs` for documentation changes. The check covers inline links in root guides, agent references, ADR indexes, and architecture overviews; it validates local Git filename case and Markdown heading anchors. External URLs and links outside this repository are optional workspace references. Use angle-bracket destinations for paths containing spaces or route parentheses. Historical plans and feature snapshots remain outside this navigation check.

### Pact contract checks

Run `npm test` to generate `pacts/ganapps-mobile-ganapps-server.json`. Set `PACT_FILE` to its absolute path and run `pnpm test` in the assigned server checkout to verify it. Pact exercises the mobile API client and server controllers with fixtures; it does not verify native UI, database writes, or live providers.

CI requires `PACT_REPO_TOKEN` with read-only contents access to mobile and server. It checks out the server branch with this PR's head branch name when one exists (the other half of the same ticket), else `master`. A cross-repo ticket therefore needs the same branch name in both repos, which the claim branch `<type>/ds-<n>-<slug>` gives. Fork PRs cannot use the secret and need a trusted branch for verification.

## API Layer

### Base URL

The server sets `setGlobalPrefix('api')`, enables **URI versioning**, and declares every
controller `version: '1'`. Real routes are therefore `/api/v1/<path>`.

`src/api/config.ts` owns the single `API_BASE_URL`, which already includes `/api/v1`.
**Endpoint modules hold version-free paths** (`/auth/login`). Never rebuild the base URL
inline — that duplication is what let the refresh path drift out of sync once already.

`localhost` means the device, not your machine. Use `http://10.0.2.2:3000/api/v1` on an
Android emulator, or the host's LAN IP on a physical device.

### The response envelope

The server wraps **every** response via a global `ResponseInterceptor`:

```json
{ "success": true, "statusCode": 200, "data": { }, "message": "Success" }
```

`response.interceptor.ts` unwraps this centrally, so **endpoint functions and hooks see the
inner value already**. Do not unwrap a second time; `.then((res) => res.data)` in an endpoint
yields the payload, not the envelope.

Paginated payloads nest **inside** `data` — the server returns
`data: { items: [...], pagination: { total, skip, take, pages } }`. There is no top-level
`meta`.

One place deliberately bypasses the instance and unwraps by hand with `isApiResponse`:
`refresh-token.ts` uses bare `axios` so a 401 on the refresh call cannot re-enter the error
interceptor and deadlock against its own refresh queue.

Anything else must import `axiosInstance`. A call made with bare `axios` silently returns the
raw envelope, and the resulting `undefined` surfaces far from its cause.

### Interceptor order

Registered in `axios-instance.ts`, and the order matters:

1. **request** — attaches `Authorization: Bearer <token>` from the Zustand store, refreshing
   preemptively when the token expires within 2 minutes.
2. **response (fulfilled)** — unwraps the envelope.
3. **response (rejected)** — `error.interceptor`: on 401, refreshes once, queues concurrent
   failures, retries them through `axiosInstance`, and calls `clearAuth()` if refresh fails.

Retries go through `axiosInstance` so they are unwrapped like any other response. Each retried
request carries `_retry` to prevent an infinite refresh loop.

### Reading the API contract

Endpoint wrappers in `src/api/endpoints/` are clients, not proof of server support. Read the owning controller, request/response DTOs, and service in the assigned server checkout. Start module discovery at its `src/app.module.ts`; use `docs/flags.md` for feature gates and `prisma/schema.prisma` for persistence vocabulary. Confirm the response envelope and authorization as well as the route path.

The server implements Friends, Chat, Profile, Organizer Operations, and other modules beyond Auth, Businesses, and Ganaps. Keep route details in the controller/DTO source instead of a second endpoint inventory here.

---

## Module Convention

Every feature follows a strict three-layer hook pattern, consistent with the web app.

```
Endpoints  →  Queries/Mutations  →  Aggregated Hook
(API calls)    (TanStack wrappers)    (feature hook)
```

### Layer 1: Endpoints (`api/endpoints/<domain>.ts`)

- Plain object of arrow functions, one per route
- Imports `axiosInstance` — never bare `axios`, never a re-derived base URL
- Flat `.then((res) => res.data)`; no async/await
- The response generic is the **inner** payload, because the interceptor has already unwrapped

```typescript
// api/endpoints/ganaps.ts
export const ganapsAPI = {
  getById: (ganapId: string) => axiosInstance.get<Ganap>(`/ganaps/${ganapId}`).then((res) => res.data),

  list: (params?: { skip?: number; take?: number }) =>
    axiosInstance.get<GanapPage>('/ganaps', { params }).then((res) => res.data),
};
```

### Layer 2: Queries & Mutations (`hooks/queries/`, `hooks/mutations/`)

- **Queries**: export `use<Domain>Query()` plus a query key factory (`<domain>QueryKeys`)
- **Mutations**: export `use<Domain><Action>Mutation()` per write, invalidating relevant keys
- Query defaults in these hooks: `staleTime: 5 min`, `gcTime: 10 min`, `retry: 1`
- Gate queries that need auth with `enabled: !!token`

```typescript
export const authQueryKeys = {
  all: ['auth'] as const,
  me: () => [...authQueryKeys.all, 'me'] as const,
};

export function useAuthQuery(): UseQueryResult<User, Error> {
  const token = useAuthStore((s) => s.token);

  return useQuery<User, Error>({
    queryKey: authQueryKeys.me(),
    queryFn: () => authAPI.getMe(),   // already unwrapped — no second .data
    staleTime: 5 * 60 * 1000,
    gcTime: 10 * 60 * 1000,
    retry: 1,
    enabled: !!token,
  });
}
```

### Layer 3: Aggregated Hook (`hooks/use<Domain>.ts`)

Combines the query and mutations into one value, exposes derived states, and owns navigation
side effects. Paginated domains use `useInfiniteQuery` here and expose flattened `items`,
`fetchNextPage`, `hasNextPage`, and pending flags (`isCreating`, `isUpdating`, `isDeleting`).

---

## Navigation Convention

`app/_layout.tsx` hydrates the auth store from SecureStore, holds the splash screen until
`isHydrated`, then branches on `token`:

- **Token** → `(app)` tab navigator, plus `verify-email` and `onboarding` as full-screen modals
- **No token** → `(auth)` stack

While it waits for hydration and the local database migrations, the loading gate renders
`SplashView` (`components/onboarding/SplashView.tsx`), the same composition as the native splash,
so a reload shows the splash rather than a blank screen or a spinner. A signed-out launch also
keeps the same `SplashView` over the stack until the redirect lands on `(public)` and the Welcome
screen reports through `useSplashStore` (`store/splash.store.ts`) that its logo has drawn, so
neither the app shell nor an empty frame is shown before Welcome. Welcome starts its entrance at
that moment. Share links and the login screen are never covered.

Welcome (`app/(public)/index.tsx`) is also a way in: it offers Continue with Apple and Continue
with Google through `useSocialSignIn` (`hooks/useSocialSignIn.ts`), the same hook the login form
uses, plus two links to the login screen. `Routes.auth.signup` opens it in sign-up mode
(`?mode=signup`) and `Routes.auth.login` in log-in mode. The `(auth)` screen slides up from the
bottom in the root stack.

`verify-email.tsx` and `onboarding.tsx` live at the **root** of `app/`, not inside `(auth)`.
They are reachable only once a token exists, because registration returns tokens immediately.

### Post-registration flow

Owned by `useAuth`, which navigates after each mutation resolves:

```
register → /verify-email → /onboarding → /(app)/(home)
login    → /(app)/(home)
logout   → /(auth)/login
```

Onboarding is now two steps, owned by `OnboardingForm`: step one persists names via
`updateProfile` before advancing; step two is optional and skippable. The redirect into
onboarding is derived from `needsOnboarding(user)` (`src/utils/onboarding.ts`), not a
device-local flag.

Nested layouts use Stack navigators with `headerBackTitle: 'Back'`. Dynamic routes use the
`[param].tsx` convention.

### Never write a route as a string literal

Navigate through `constants/routes.ts` — `router.replace(Routes.app.home)`,
`<Link href={Routes.auth.login}>` — never `router.replace('/(app)/(home)')`. Nothing in the
codebase should contain a route string outside that one file.

This is a correctness rule, not tidiness. `Routes` entries use Expo Router's **object form**
(`{ pathname: '/(app)/(home)' }`) and are typed `Href`, so they are checked against the route
union generated from the `src/app/` tree. Rename or move a screen and `npm run type-check`
fails at the exact stale entry.

**The string form is never validated in this app**, with or without generated types.
`expo-router` takes a bare `Href` in `router.push`/`replace` and `Link`'s `href`, never
instantiating its type parameter, so `SingleRoutePart<string>` collapses to `string` and the
string-form route groups collapse to `string` and swallow any absolute path.
`router.replace('/nonsense')` compiles. The object form has no such member.

Adding a screen means adding its entry to `Routes`; deleting one means deleting the entry.

### Generated route types

The route union lives in `.expo/types/router.d.ts`, which is **gitignored and not in a fresh
checkout**. Without it `Href` widens to `string | HrefObject` and every entry in `Routes`
silently passes.

Generate it with `npx expo customize tsconfig.json` (any `npx expo start` also does).
For the documented CI sequence, see [CI](../../AGENTS.md#ci). Do not commit the generated
types: a stale committed union would validate routes against an out-of-date tree, which is
worse than no checking because it looks like it is working.

Route groups in parentheses do not affect the URL, so include a group segment only where the
framework needs it to disambiguate. `verify-email` and `onboarding` are at the root of
`src/app/` and take no group.

Exactly one screen may own `/` — `(home)/index.tsx`, the Map tab. The other three tab groups
(`(ganaps)`, `(chat)`, `(profile)`) name their screen after their group (`(chat)/chat.tsx`),
so each owns a distinct URL. See `../home/docs/adr/mobile/0001-type-checked-route-table.md` (DS-34): a second
`index.tsx` under a tab group reintroduces the ambiguity, and no `unstable_settings.anchor` or
`initialRouteName` declaration can override which screen the router picks for a matched URL.

---

## Component Convention

```
common/ (primitives)  →  forms/ (compositions)  →  screens (Expo Router pages)
                         lists/ (FlatList wrappers)
```

- **`common/`** — primitives, always named exports, Tailwind `className` strings only (no
  `StyleSheet.create()`). `Button` uses CVA for variants.
  - `Button`: variants `primary`/`secondary`/`danger`/`ghost`, sizes `sm`/`md`/`lg`,
    supports `loading` and `disabled`. Its label is **`children: string`** — there is no
    `title` prop. `onPress` may be async; it is wrapped in try/catch internally and errors are
    delegated to the global error interceptor.
  - `Input`: `Controller`-based, requires a `<FormProvider>` ancestor, renders inline errors.
  - `Error.tsx` exports **`ErrorView`**.
- **`forms/`** — `FormProvider` compositions built from `common/`
- **`lists/`** — FlatList wrappers handling loading/error/empty states and `onEndReached`

### The `className` rule

**Only `Text` and `Card` accept `className`**, by spreading React Native's `TextProps` /
`ViewProps`. `Button`, `Input`, `Empty`, `ErrorView`, and `Loading` have closed prop
interfaces on purpose — variants belong in CVA, not in per-call-site overrides.

When adding a primitive, decide deliberately and follow the existing split: pass-through
wrappers spread their RN props; variant-driven components stay closed. Do not add `className`
to a closed component just to reach a one-off style — add a variant instead.

### Form Pattern

```typescript
export function LoginForm(): ReactElement {
  const { login, isLoading } = useAuth();
  const methods = useForm<LoginFormData>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: '', password: '' },
  });

  async function handleLogin(data: LoginFormData): Promise<void> {
    try {
      await login(data);
    } catch (_error) {
      // handled by the global error interceptor
    }
  }

  return (
    <FormProvider {...methods}>
      <Input name="email" label="Email" placeholder="Enter your email" keyboardType="email-address" />
      <Input name="password" label="Password" placeholder="Enter your password" secureTextEntry />
      <Button onPress={methods.handleSubmit(handleLogin)} loading={isLoading}>
        Login
      </Button>
    </FormProvider>
  );
}
```

---

## NativeWind & Theme

Styling is NativeWind v4 utility classes via `className`. Global styles in `src/global.css`;
Metro wraps the config with `withNativeWind(config, { input: './src/global.css' })`.

### Colors

Semantic roles in `tailwind.config.js`, each mapped to a CSS variable defined light and dark
in `src/global.css`. `docs/DESIGN.md` holds every token with both values and its use.
Colors come in seven groups:

| Group | Tokens (see `docs/DESIGN.md` for values) |
|---|---|
| Surfaces and text | `background`, `foreground`, `card`, `popover`, `muted`, `muted-foreground`, `accent` and their `-foreground` pairs |
| Brand and action | `primary` (fill) with `primary-foreground` (label), `primary-text` (green as text), `brand-lime`, `secondary`, `destructive`, `like`, `save` |
| Status | `info`, `warning`, `notice`, each with a `-foreground` |
| Lines and focus | `border` (decorative), `input` (interactive outline), `ring` |
| Glass | `glass-fill`, `glass-fill-strong`, `glass-fill-solid`, `glass-ice`, `mint`, `glass-rim`, `glass-highlight`, `glass-lens`, `glass-tint-primary`, `on-glass-primary`, `on-glass-muted`, `scrim` |
| Light | `primary-glow`, `glow`, `glow-lime`, `bezel-sheen` |
| Map | `map-land`, `map-block`, `map-road`, `map-road-major`, `map-water`, `map-park`, `map-label` (Mapbox style only, never on a control) |

Because they are CSS variables, these swap under NativeWind's active color scheme — never
hardcode a color. Green as text or a thin icon is `text-primary-text`, not `text-primary`.
The one sanctioned exception is category-tag and third-party brand colors, which use
Tailwind primitives; `docs/DESIGN.md` explains why.

Outside a `className` — RN props like `ActivityIndicator`'s `color` or `shadowColor` — read
`Colors[theme]` from `src/constants/theme.ts`, where `theme` comes from
`useResolvedTheme()`. **Never call `useColorScheme()` directly**: it reports the device
scheme and ignores an explicit light/dark preference, desynchronising the component from the
NativeWind color scheme that `ThemeProvider` controls.

The `lynx-*` Material Design 3 palette was removed in DS-16. It was pre-Ganapps branding,
36 of its 47 tokens were dead, and its values were static hex, so nothing using it could
follow dark mode.

### Typography

| Utility | Size / Weight |
|---|---|
| `headline-lg` | 32px / 700 |
| `headline-md` | 20px / 600 |
| `headline-sm` | 16px / 600 |
| `body-xl` | 18px / 400 |
| `body-lg` | 16px / 400 |
| `body-md` | 14px / 400 |
| `label-md` | 12px / 600 |
| `label-sm` | 11px / 500 |

### Spacing & radii

Spacing: `base` 4px, `xs` 8px, `sm` 12px, `md` 16px, `lg` 24px, `xl` 32px, `touch` 48px,
`margin-mobile` 16px, `gutter-mobile` 12px, `island-inset` 12px, `tabbar-clearance` 96px.
Radii: `sm` 4px, `md` 12px, `lg` 16px, `xl` 24px, `2xl` 32px, `full` 9999px. Rim widths
(`border-rim-hair`, `-sm`, `-md`, `-lg`) and the shadow tokens are in `docs/DESIGN.md`.

---
