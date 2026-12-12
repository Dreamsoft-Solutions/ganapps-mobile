import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { Map as MapIcon, Search } from 'lucide-react-native';
import { type ReactElement, useMemo } from 'react';
import { ActivityIndicator, FlatList, Pressable, ScrollView, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { discoveryAPI } from '@/api/endpoints/discovery';
import { Avatar } from '@/components/common/Avatar';
import { Button } from '@/components/common/Button';
import { Empty } from '@/components/common/Empty';
import { ErrorView } from '@/components/common/Error';
import { NoGlassBackdrop } from '@/components/common/GlassBackdrop';
import { IconButton } from '@/components/common/IconButton';
import { Lobe } from '@/components/common/Lobe';
import { Text } from '@/components/common/Text';
import { GanapFeedCard } from '@/components/lists/GanapFeedCard';
import { LocationPrimingSheet } from '@/components/map/LocationPrimingSheet';
import { TagChips } from '@/components/map/TagChips';
import { HeaderBar } from '@/components/navigation/ScreenHeader';
import { MyEventCard } from '@/components/profile/MyEventCard';
import { Routes } from '@/constants/routes';
import { Spacing } from '@/constants/theme';
import { ganapQueryKeys } from '@/hooks/queries/useGanapsQuery';
import { useGanapDiscovery } from '@/hooks/useGanapDiscovery';
import { useScrollEdge } from '@/hooks/useScrollEdge';
import { useTabBarInsets } from '@/hooks/useTabBarInsets';
import { useAuthStore } from '@/store/auth.store';
import type { GanapListItem } from '@/types/ganap.types';
import { resolveImageUrl } from '@/utils/image-url';

const WEEK_MS: number = 7 * 24 * 60 * 60 * 1000;
const WEEKLY_COUNT = 4;
/** A Discover weekly card's share of the screen width, so the next card peeks in. */
const WEEKLY_CARD_SHARE = 0.85;
/** Room below the carousel cards for their glass drop shadow, in dp. */
const SHADOW_ROOM: number = Spacing.xl;

/**
 * "Discover weekly": the best-ranked Ganaps of the loaded feed that start within seven days.
 *
 * @param items - The ranked feed, best first.
 * @returns Up to four Ganaps, in rank order.
 */
function pickDiscoverWeekly(items: GanapListItem[]): GanapListItem[] {
  const now: number = Date.now();
  return items
    .filter((ganap: GanapListItem): boolean => {
      const starts: number = new Date(ganap.startDate).getTime();
      return starts >= now && starts <= now + WEEK_MS;
    })
    .slice(0, WEEKLY_COUNT);
}

/**
 * The v2 Home (`feature_public_home`): a feed page, the first tab. A greeting with search and the map
 * at the top right, Main Tag and Nearby chips, a Discover weekly carousel, then the ranked list. A
 * guest gets the public feed and a Sign in entry; a signed-in User gets their walk, and opening a
 * Ganap from it records OPENED (likes, saves and joins are recorded by their own endpoints).
 *
 * @returns The feed Home.
 */
export function HomeFeed(): ReactElement {
  const router = useRouter();
  const queryClient = useQueryClient();
  const insets = useSafeAreaInsets();
  const { dockTop } = useTabBarInsets();
  const { width } = useWindowDimensions();
  const user = useAuthStore((state) => state.user);
  const isGuest: boolean = useAuthStore((state) => state.token === null);
  const { tag, setTag, tags, feed, nearby, ranked, filters } = useGanapDiscovery();
  const { scrolled, onScroll } = useScrollEdge();
  const cardWidth: number = Math.round(width * WEEKLY_CARD_SHARE);
  const isNearbyApplied: boolean = filters.radius !== undefined;
  const hasActiveFilters: boolean = tag !== null || isNearbyApplied;
  const place: string = ranked.origin?.label ?? 'Iloilo';

  const weekly: GanapListItem[] = useMemo(
    (): GanapListItem[] => (hasActiveFilters ? [] : pickDiscoverWeekly(feed.items)),
    [hasActiveFilters, feed.items],
  );
  const rows: GanapListItem[] = useMemo((): GanapListItem[] => {
    const shown: Set<string> = new Set(weekly.map((ganap: GanapListItem): string => ganap.id));
    return feed.items.filter((ganap: GanapListItem): boolean => !shown.has(ganap.id));
  }, [weekly, feed.items]);

  const listTitle: string =
    ranked.source === 'walk'
      ? 'For you'
      : isNearbyApplied
        ? 'Events near you'
        : isGuest && ranked.origin
          ? `Events in ${place}`
          : 'All events';
  const name: string | null = user ? user.firstName?.trim() || user.username : null;

  const openGanap = (ganap: GanapListItem): void => {
    // Opens from the signed-in walk feed its ranking; a guest has no token, so nothing is sent.
    if (ranked.walkToken !== null) {
      void discoveryAPI.recordOpen(ganap.id, ranked.walkToken).catch((): void => undefined);
    }
    router.push(Routes.ganapDetail(ganap.id));
  };
  const openMap = (): void => router.push(Routes.homeMap());

  const header = (
    <View className="gap-md pb-sm">
      <View className="flex-row items-center justify-between px-md">
        {user ? (
          <Pressable
            onPress={(): void => router.navigate(Routes.app.profile)}
            accessibilityRole="button"
            accessibilityLabel="Your profile"
            hitSlop={4}
          >
            <Avatar src={resolveImageUrl(user.displayPicture)} name={name ?? ''} size="sm" />
          </Pressable>
        ) : (
          <Button variant="glass" size="sm" onPress={(): void => router.push(Routes.auth.login)}>
            Sign in
          </Button>
        )}
        <View className="flex-row gap-sm">
          <IconButton
            variant="glass"
            accessibilityLabel="Search events"
            onPress={(): void => router.push(Routes.homeMap(true))}
          >
            <Search size={20} />
          </IconButton>
          <IconButton variant="glass" accessibilityLabel="Open the map" onPress={openMap}>
            <MapIcon size={20} />
          </IconButton>
        </View>
      </View>

      <View className="gap-1 px-md">
        <Text accessibilityRole="header" className="font-allo-bold text-headline-lg text-foreground">
          {name ? `Hi, ${name}` : 'Hi there'}
        </Text>
        <Text className="text-body-lg text-muted-foreground">What’s on in {place}</Text>
      </View>

      <TagChips
        tags={tags}
        selectedTag={tag}
        onSelectTag={setTag}
        isNearbyActive={nearby.isActive}
        isNearbyDisabled={nearby.isDisabled}
        onToggleNearby={nearby.toggle}
      />

      {weekly.length > 0 ? (
        <View className="gap-sm pt-xs">
          <Text accessibilityRole="header" className="px-md font-allo-bold text-headline-sm text-foreground">
            Discover weekly
          </Text>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            decelerationRate="fast"
            snapToInterval={cardWidth + Spacing.md}
            // The cards' drop shadow reaches ~36dp below them, and a horizontal ScrollView clips it at its edge:
            // pad the bottom so it fades out inside, and pull the next section back up by the same amount.
            style={{ marginBottom: -SHADOW_ROOM }}
            contentContainerStyle={{
              gap: Spacing.md,
              paddingHorizontal: Spacing.md,
              paddingBottom: SHADOW_ROOM,
              alignItems: 'stretch',
            }}
          >
            {weekly.map(
              (ganap: GanapListItem): ReactElement => (
                <View key={ganap.id} style={{ width: cardWidth }}>
                  <GanapFeedCard ganap={ganap} fill onPress={(): void => openGanap(ganap)} />
                </View>
              ),
            )}
          </ScrollView>
        </View>
      ) : null}

      <View className="flex-row items-center justify-between px-md pt-xs">
        <Text accessibilityRole="header" className="font-allo-bold text-headline-sm text-foreground">
          {listTitle}
        </Text>
        <Button variant="link" onPress={openMap} accessibilityHint="Shows every event on the map">
          See all
        </Button>
      </View>
    </View>
  );

  const empty: ReactElement = feed.isLoading ? (
    <ActivityIndicator className="py-xl" />
  ) : feed.failure ? (
    <ErrorView
      error={feed.failure}
      onRetry={(): void => void queryClient.refetchQueries({ queryKey: ganapQueryKeys.all, type: 'active' })}
    />
  ) : (
    <Empty message={hasActiveFilters ? 'No events match these filters yet.' : 'No upcoming events yet.'} />
  );

  return (
    <NoGlassBackdrop>
      <View className="flex-1 overflow-hidden bg-background">
        <Lobe size={460} top={-250} right={-230} opacity={0.9} />
        <FlatList
          data={rows}
          keyExtractor={(ganap: GanapListItem): string => ganap.id}
          renderItem={({ item }: { item: GanapListItem }): ReactElement => (
            <View className="px-md">
              <MyEventCard ganap={item} note={item.address ?? null} onPress={(): void => openGanap(item)} />
            </View>
          )}
          ListHeaderComponent={header}
          ListEmptyComponent={weekly.length > 0 ? null : empty}
          ListFooterComponent={feed.isFetchingNextPage ? <ActivityIndicator className="py-md" /> : null}
          onEndReached={(): void => {
            if (feed.hasNextPage && !feed.isFetchingNextPage) void feed.fetchNextPage();
          }}
          onEndReachedThreshold={0.5}
          onScroll={onScroll}
          scrollEventThrottle={16}
          contentContainerStyle={{ paddingTop: insets.top + Spacing.md, paddingBottom: dockTop + Spacing.lg }}
        />
        <View pointerEvents="none" className="absolute left-0 right-0 top-0 z-10" style={{ height: insets.top }}>
          <HeaderBar scrolled={scrolled} />
        </View>
        <LocationPrimingSheet
          visible={nearby.isPrimingVisible}
          onConfirm={(): void => {
            void nearby.confirmPriming();
          }}
          onDismiss={nearby.dismissPriming}
        />
      </View>
    </NoGlassBackdrop>
  );
}
