import { type QueryClient, useQueryClient } from '@tanstack/react-query';
import type { Href } from 'expo-router';
import { Tabs, useRootNavigationState, useRouter, useSegments } from 'expo-router';
import type { BottomTabBarProps } from 'expo-router/build/react-navigation/bottom-tabs';
import type { ReactElement, ReactNode } from 'react';
import { useEffect, useState } from 'react';
import { AppState, type AppStateStatus } from 'react-native';
import { GlassBackdrop, NoGlassBackdrop, useLiveGlassEnabled } from '@/components/common/GlassBackdrop';
import { Loading } from '@/components/common/Loading';
import { AppTabBar } from '@/components/navigation/AppTabBar';
import { Routes } from '@/constants/routes';
import { useAuthQuery } from '@/hooks/queries/useAuthQuery';
import { chatQueryKeys, useChatSummariesQuery } from '@/hooks/queries/useChatQuery';
import { useFeatureFlag } from '@/hooks/useFeatureFlag';
import { type ChatConnectionState, chatSocketClient } from '@/services/chat-socket.service';
import { startFriendPresenceHeartbeat } from '@/services/friend-presence.service';
import {
  completePendingNotification,
  getPendingNotificationTarget,
  startPushTokenSync,
  subscribeToPendingNotification,
} from '@/services/push-notification.service';
import { shouldHideAppTabBar } from '@/utils/navigation';
import { needsOnboarding } from '@/utils/onboarding';

/** The tab whose screen holds the map the glass backdrop captures. */
const MAP_TAB = '(home)';

/**
 * Keeps every tab but the map's off the glass backdrop, so their panes draw Solid.
 *
 * @param props - The route and its screen.
 * @returns The screen, fenced unless it is the map tab.
 */
function renderTabScreen({ route, children }: { route: { name: string }; children: ReactNode }): ReactElement {
  return <NoGlassBackdrop when={route.name !== MAP_TAB}>{children}</NoGlassBackdrop>;
}

/**
 * Authenticated app shell with a custom bottom tab navigator.
 *
 * The one `GlassBackdrop` lives here so the tab island shares the home map's capture. The island reads it
 * only while the Map tab is showing its map; elsewhere a cached frame of the map would be wrong under it.
 *
 * @returns The tab navigator or a loading state.
 */
export default function AppLayout(): ReactElement {
  const queryClient: QueryClient = useQueryClient();
  const router = useRouter();
  const segments = useSegments();
  const rootNavigationState = useRootNavigationState();
  const { data: user, isLoading } = useAuthQuery();
  const hideTabBar: boolean = shouldHideAppTabBar(segments);
  // v2: the tab's root is the feed Home, and the map is the pushed `map` screen.
  const feedHome: boolean = useFeatureFlag('feature_public_home');
  const isMapShowing: boolean = feedHome
    ? segments.at(-2) === MAP_TAB && segments.at(-1) === 'map'
    : segments.at(-1) === MAP_TAB;
  const [pendingNotificationTarget, setPendingNotificationTarget] = useState<Href | null>((): Href | null =>
    getPendingNotificationTarget(),
  );
  const isRouterReady: boolean = Boolean(rootNavigationState?.key);
  const isVerifiedUserReady: boolean = user?.isVerified === true;
  const isNotificationReady: boolean = isVerifiedUserReady && !needsOnboarding(user ?? null);
  const chatEnabled: boolean = useFeatureFlag('feature_ganap_chat', true);
  const friendsEnabled: boolean = useFeatureFlag('feature_friends', true);
  const { hasUnreadMessages } = useChatSummariesQuery(chatEnabled && isNotificationReady);
  const liveGlass: boolean = useLiveGlassEnabled();

  useEffect((): (() => void) | undefined => {
    if (!chatEnabled || !isNotificationReady) return undefined;
    const invalidateSummaries = (): void => {
      void queryClient.invalidateQueries({ queryKey: chatQueryKeys.summaries(), refetchType: 'active' });
    };
    const unsubscribeSummary = chatSocketClient.onSummaryChange((): void => {
      invalidateSummaries();
    });
    const unsubscribeConnection = chatSocketClient.onConnectionStateChange((state: ChatConnectionState): void => {
      if (state === 'connected') invalidateSummaries();
    });
    const appStateSubscription = AppState.addEventListener('change', (state: AppStateStatus): void => {
      if (state !== 'active') return;
      invalidateSummaries();
      void chatSocketClient.ensureConnected();
    });
    return (): void => {
      unsubscribeSummary();
      unsubscribeConnection();
      appStateSubscription.remove();
    };
  }, [chatEnabled, isNotificationReady, queryClient]);

  useEffect(() => {
    if (!user) return;

    // This layout stays mounted underneath the full-screen onboarding and verify-email
    // modals, so its effect re-runs whenever the user object changes — including right
    // after step 1 saves. Re-issuing `replace` for the screen already on top would remount
    // the onboarding form and throw away its step state, so bail when we are already there.
    const isOnModal = segments.some((s: string): boolean => s === 'verify-email' || s === 'onboarding');
    if (isOnModal) return;

    if (!user.isVerified) {
      router.replace(Routes.verifyEmail);
    } else if (needsOnboarding(user)) {
      router.replace(Routes.onboarding);
    }
  }, [user, segments, router]);

  useEffect((): (() => void) => {
    return subscribeToPendingNotification((target: Href | null): void => {
      setPendingNotificationTarget(target);
    });
  }, []);

  useEffect((): void => {
    if (!isNotificationReady || !isRouterReady) return;

    const target = pendingNotificationTarget;
    if (target === null) return;

    try {
      router.push(target);
      completePendingNotification(target);
    } catch {
      // Keep the target queued so a later router-ready render can retry it.
    }
  }, [isNotificationReady, isRouterReady, pendingNotificationTarget, router]);

  useEffect((): (() => void) | undefined => {
    if (!isVerifiedUserReady || user?.id === undefined) return undefined;
    return startPushTokenSync();
  }, [isVerifiedUserReady, user?.id]);

  useEffect((): (() => void) | undefined => {
    if (!friendsEnabled || !isVerifiedUserReady || user?.id === undefined) return undefined;
    return startFriendPresenceHeartbeat();
  }, [friendsEnabled, isVerifiedUserReady, user?.id]);

  if (isLoading) {
    return <Loading message="Loading" />;
  }

  return (
    <GlassBackdrop enabled={liveGlass} nativeGlass>
      <Tabs
        tabBar={(props: BottomTabBarProps): ReactElement => (
          <NoGlassBackdrop when={hideTabBar || !isMapShowing}>
            <AppTabBar {...props} hasUnreadMessages={hasUnreadMessages} hidden={hideTabBar} />
          </NoGlassBackdrop>
        )}
        screenLayout={renderTabScreen}
        screenOptions={{ headerShown: false }}
      >
        <Tabs.Screen name={MAP_TAB} />
        <Tabs.Screen name="(ganaps)" />
        <Tabs.Screen name="(chat)" />
        <Tabs.Screen name="(profile)" />
      </Tabs>
    </GlassBackdrop>
  );
}
