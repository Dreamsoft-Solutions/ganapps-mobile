import { BottomSheetModalProvider } from '@gorhom/bottom-sheet';
import '../global.css';

import { useQueryClient } from '@tanstack/react-query';
import { useMigrations } from 'drizzle-orm/expo-sqlite/migrator';
import { NavigationBar } from 'expo-navigation-bar';
import { type Href, Stack, useGlobalSearchParams, useRouter, useSegments } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { cssInterop } from 'nativewind';
import { type ReactElement, useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ErrorView } from '@/components/common/Error';
import { ConfirmHost } from '@/components/common/ConfirmHost';
import { ToastHost } from '@/components/common/ToastHost';
import { SplashView } from '@/components/onboarding/SplashView';
import { Routes } from '@/constants/routes';
import { useFeatureFlag } from '@/hooks/useFeatureFlag';
import { db } from '@/db';
import { refreshGanapEngagement } from '@/hooks/mutations/useGanapMutation';
import { useNotificationQuerySync } from '@/hooks/useNotificationQuerySync';
import { RootProvider } from '@/providers/RootProvider';
import { ThemeProvider } from '@/providers/ThemeProvider';
import { remoteConfigService } from '@/services/remote-config.service';
import { type CheckInReplayOutcome, startOutboxDrain } from '@/services/sync.service';
import { useAuthStore } from '@/store/auth.store';
import { type SplashState, useSplashStore } from '@/store/splash.store';
import { handleCheckInReplayOutcome } from '@/utils/attendance';
import { hasShareLinkReturnTarget } from '@/utils/navigation';
import { isValidGanapShareId } from '@/utils/share-links';
import migrations from '../../drizzle/migrations';

cssInterop(SafeAreaView, { className: 'style' });

SplashScreen.preventAutoHideAsync();

/**
 * Determines whether the current route segment belongs to the unauthenticated groups.
 *
 * @param segment - The first route segment from expo-router.
 * @returns `true` when the segment is `(public)` or `(auth)`.
 */
function isUnauthenticatedGroup(segment: string | undefined): boolean {
  return segment === '(public)' || segment === '(auth)';
}

/** Keeps canonical share routes alive long enough to validate and forward them. */
function isShareLinkRoute(segments: readonly string[]): boolean {
  return (
    segments[0] === '(public)' &&
    (segments[1] === 'friends' || segments[1] === 'ganaps' || segments[1] === 'businesses')
  );
}

/**
 * The app routes a guest may open while the public Home (`feature_public_home`) is on: Home, its map and
 * Ganap detail. Every other app route, and every action, needs a session.
 */
function isGuestRoute(segments: readonly string[]): boolean {
  if (segments[0] !== '(app)' || segments[1] !== '(home)') return false;
  return segments.length === 2 || (segments.length === 3 && (segments[2] === '[ganap-id]' || segments[2] === 'map'));
}

/** Sign-in for a guest who reached an app route; returns to the Ganap it concerns, when there is one. */
function guestSignInRoute(params: Record<string, string | string[] | undefined>): Href {
  const ganapId: string | string[] | undefined = params['ganap-id'];
  return typeof ganapId === 'string' && isValidGanapShareId(ganapId)
    ? Routes.auth.loginForGanapShare(ganapId)
    : Routes.auth.login;
}

/**
 * How long a signed-out launch waits for Remote Config before choosing Home or Welcome. Long enough
 * for a normal fetch, short enough that an offline launch is not held on the splash.
 */
const FLAGS_WAIT_MS = 3000;

/** True on the Welcome screen itself: the `(public)` group's index, with nothing after it. */
function isWelcomeRoute(segments: readonly string[]): boolean {
  return segments[0] === '(public)' && segments.length === 1;
}

function RootLayoutNav(): ReactElement {
  const router = useRouter();
  const segments = useSegments();
  const searchParams = useGlobalSearchParams();
  const hasPendingShareReturn: boolean = hasShareLinkReturnTarget(searchParams);
  const queryClient = useQueryClient();
  const token = useAuthStore((s) => s.token);
  const isHydrated = useAuthStore((s) => s.isHydrated);
  const userId = useAuthStore((s) => s.user?.id);
  const [hasHiddenSplash, setHasHiddenSplash] = useState(false);
  const { success: migrationsReady, error: migrationError } = useMigrations(db, migrations);
  /** Remote Config answered (or the wait ran out), so feature flags hold their real values. */
  const [flagsReady, setFlagsReady] = useState<boolean>(false);
  /**
   * True once the session and the local database are usable, so the stack may mount. Signed out, it
   * also waits for the flags: Home and Welcome depend on `feature_public_home`, and a Home first drawn
   * with the flag still at its default does not bring its ranked sheet up when the flag turns on.
   */
  const ready: boolean = isHydrated && migrationsReady && (token !== null || flagsReady);
  const welcomeShown = useSplashStore((s: SplashState): boolean => s.welcomeShown);
  /** v2: a signed-out launch opens Home. Until Remote Config answers this is the local default. */
  const guestHome: boolean = useFeatureFlag('feature_public_home');
  const isGuestBrowsing: boolean = token === null && guestHome && isGuestRoute(segments);
  /**
   * A signed-out launch resolves `/` to the (app) shell before the redirect lands on Welcome, and
   * Welcome then takes a few frames to draw. The splash covers the stack through both, so neither
   * the empty shell nor an empty frame is shown. It is the same element here and while loading, so
   * it is never remounted in between. Share links and the login screen are never covered.
   */
  const awaitingWelcome: boolean =
    token === null &&
    !isGuestBrowsing &&
    (!isUnauthenticatedGroup(segments[0]) || (isWelcomeRoute(segments) && !welcomeShown && !guestHome));

  useNotificationQuerySync();

  useEffect(() => {
    useAuthStore.getState().hydrate();
    let active = true;
    const waited = new Promise<void>((resolve): void => {
      setTimeout(resolve, FLAGS_WAIT_MS);
    });
    void Promise.race([remoteConfigService.initialize(), waited]).then((): void => {
      if (active) setFlagsReady(true);
    });
    NavigationBar.setHidden(true);
    return (): void => {
      active = false;
    };
  }, []);

  useEffect(() => {
    // Settled means ready or failed. Waiting only on `migrationsReady` would leave
    // the splash up forever when a migration errors, hiding the error entirely.
    const migrationsSettled = migrationsReady || !!migrationError;

    if (isHydrated && migrationsSettled && !hasHiddenSplash) {
      SplashScreen.hideAsync();
      setHasHiddenSplash(true);
    }
  }, [isHydrated, migrationsReady, migrationError, hasHiddenSplash]);

  useEffect(() => {
    // The drain reads the outbox table, so it cannot start before migrations have
    // created it. Returns the listener's cleanup so it is torn down on unmount.
    if (!migrationsReady || !isHydrated || !token || !userId) return;
    return startOutboxDrain({
      onCheckInSettled: (outcome: CheckInReplayOutcome): void => {
        handleCheckInReplayOutcome(queryClient, outcome);
      },
      onTogglesSettled: (ganapIds: string[]): void => {
        refreshGanapEngagement(queryClient, ganapIds);
      },
    });
  }, [migrationsReady, isHydrated, token, userId, queryClient]);

  useEffect(() => {
    if (!isHydrated || !migrationsReady) return;

    // Signed out, Home or Welcome depends on `feature_public_home`: decide once it is known.
    if (token === null && !flagsReady) return;

    const segment = segments[0];
    const isIncomingShareLink: boolean = isShareLinkRoute(segments);

    if (token === null && guestHome && isGuestRoute(segments)) {
      // A guest browsing Home or a Ganap: nothing to do.
    } else if (token === null && guestHome && segment === '(app)') {
      router.replace(guestSignInRoute(searchParams));
    } else if (token === null && guestHome && isWelcomeRoute(segments)) {
      router.replace(Routes.app.home);
    } else if (token === null && !isUnauthenticatedGroup(segment)) {
      router.replace(Routes.public.welcome);
    } else if (token !== null && isUnauthenticatedGroup(segment) && !isIncomingShareLink && !hasPendingShareReturn) {
      router.replace(Routes.app.home);
    }
  }, [
    token,
    isHydrated,
    migrationsReady,
    segments,
    router,
    hasPendingShareReturn,
    guestHome,
    flagsReady,
    searchParams,
  ]);

  // A database that failed to migrate fails confusingly later — every read hits a
  // missing table — so surface it here rather than letting the app start broken.
  if (migrationError) {
    return <ErrorView error={migrationError} />;
  }

  return (
    <>
      {ready ? (
        <Stack screenOptions={{ headerShown: false }}>
          <Stack.Screen name="(public)" options={{ animation: 'none' }} />
          <Stack.Screen name="(auth)" options={{ animation: 'slide_from_bottom' }} />
          <Stack.Screen name="(app)" />
          <Stack.Screen name="verify-email" options={{ headerShown: false, presentation: 'fullScreenModal' }} />
          <Stack.Screen name="onboarding" options={{ headerShown: false, presentation: 'fullScreenModal' }} />
        </Stack>
      ) : null}
      {!ready || awaitingWelcome ? (
        <View style={StyleSheet.absoluteFill}>
          <SplashView />
        </View>
      ) : null}
    </>
  );
}

/**
 * Root providers, startup services, auth routing, and navigation stack.
 *
 * @returns The root application layout.
 */
export default function RootLayout(): ReactElement {
  return (
    <RootProvider>
      <ThemeProvider>
        <BottomSheetModalProvider>
          <RootLayoutNav />
          <ConfirmHost />
        </BottomSheetModalProvider>
        <ToastHost />
      </ThemeProvider>
    </RootProvider>
  );
}
