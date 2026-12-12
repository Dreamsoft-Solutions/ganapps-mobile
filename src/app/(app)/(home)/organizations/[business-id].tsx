import { Stack, useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { ArrowLeft, BadgeCheck, Check, Globe, Mail, MapPin, UserPlus } from 'lucide-react-native';
import { type ReactElement, useCallback, useState } from 'react';
import {
  BackHandler,
  Linking,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  Pressable,
  RefreshControl,
  ScrollView,
  View,
} from 'react-native';
import { Avatar } from '@/components/common/Avatar';
import { Button } from '@/components/common/Button';
import { ErrorView } from '@/components/common/Error';
import { IconButton } from '@/components/common/IconButton';
import { Loading } from '@/components/common/Loading';
import { Chip } from '@/components/common/Chip';
import { Text } from '@/components/common/Text';
import { CoverHeader } from '@/components/navigation/CoverHeader';
import { ScreenHeader } from '@/components/navigation/ScreenHeader';
import { MyEventCard } from '@/components/profile/MyEventCard';
import {
  isProfileCoverCollapsed,
  ProfileCoverBanner,
  type ProfileStat,
  ProfileStatRow,
} from '@/components/profile/ProfileCover';
import { Routes } from '@/constants/routes';
import { Colors } from '@/constants/theme';
import {
  type UseBusinessGanapsQueryResult,
  useBusinessDetailQuery,
  useBusinessGanapsQuery,
} from '@/hooks/queries/useBusinessesQuery';
import { useBusinessFollowMutation } from '@/hooks/mutations/useBusinessFollowMutation';
import { useEventTime } from '@/hooks/useEventTime';
import { useFeatureFlag } from '@/hooks/useFeatureFlag';
import { useResolvedTheme } from '@/hooks/useResolvedTheme';
import { useTabBarInsets } from '@/hooks/useTabBarInsets';
import { useAuthStore } from '@/store/auth.store';
import { showToast } from '@/store/toast.store';
import type { BusinessGanap, BusinessGanapScope, BusinessGanapTotals } from '@/types/business.types';
import { businessEmailUrl, businessWebsiteUrl } from '@/utils/business-profile';
import { formatEventDistance } from '@/utils/event-sections';
import { resolveImageUrl } from '@/utils/image-url';
import { getQueryFailure } from '@/utils/query-failure';

const SCOPE_OPTIONS = [
  { value: 'upcoming', label: 'Upcoming' },
  { value: 'past', label: 'Past' },
] as const satisfies ReadonlyArray<{ value: BusinessGanapScope; label: string }>;

/** Pluralises a count for a screen reader, such as `1 like` or `12 saves`. */
function countLabel(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? '' : 's'}`;
}

/**
 * The Events, Likes and Saves stats for a Business, from its Ganap totals. `–` while they load or failed.
 *
 * @param totals - The Business's totals, or `undefined` before the first page.
 * @param followerCount - Its followers, when following Businesses is on; adds a fourth stat.
 * @returns The stats for {@link ProfileStatRow}.
 */
function businessStats(totals: BusinessGanapTotals | undefined, followerCount?: number): ProfileStat[] {
  const stat = (key: string, label: string, noun: string, count: number | undefined): ProfileStat => ({
    key,
    label,
    value: count === undefined ? '–' : String(count),
    accessibilityLabel: count === undefined ? `${label} loading` : countLabel(count, noun),
  });
  return [
    stat('events', 'Events', 'event', totals?.ganapCount),
    stat('likes', 'Likes', 'like', totals?.likesCount),
    stat('saves', 'Saves', 'save', totals?.savesCount),
    ...(followerCount === undefined ? [] : [stat('followers', 'Followers', 'follower', followerCount)]),
  ];
}

/** The card's note: how far off the event is, then its likes when it has any. */
function ganapNote(ganap: BusinessGanap, now: Date): string | null {
  const parts: string[] = [
    formatEventDistance(ganap, now),
    ganap.likesCount > 0 ? countLabel(ganap.likesCount, 'like') : null,
  ].filter((part: string | null): part is string => Boolean(part));
  return parts.length > 0 ? parts.join(' · ') : null;
}

/** Props for {@link BusinessGanapsSection}. */
interface BusinessGanapsSectionProps {
  scope: BusinessGanapScope;
  onScopeChange: (scope: BusinessGanapScope) => void;
  list: UseBusinessGanapsQueryResult;
  onOpen: (ganapId: string) => void;
}

/**
 * The Business's events on its page: Upcoming and Past chips, as on My events, over its Ganaps as Events cards, with
 * loading, empty, error and Load more.
 *
 * @param props - The chosen scope, its list query, and the open handler.
 * @returns The Events section.
 */
function BusinessGanapsSection({ scope, onScopeChange, list, onOpen }: BusinessGanapsSectionProps): ReactElement {
  const now: Date = useEventTime();
  const failure: Error | null = list.error;
  let body: ReactElement;
  if (list.isLoading && list.ganaps.length === 0) {
    body = (
      <View className="h-32">
        <Loading message="Loading events" />
      </View>
    );
  } else if (failure && list.ganaps.length === 0) {
    body = (
      <View className="h-48">
        <ErrorView error={failure} onRetry={(): void => void list.refetch()} />
      </View>
    );
  } else if (list.ganaps.length === 0) {
    body = (
      <Text className="px-md text-body-md text-muted-foreground">
        {scope === 'upcoming' ? 'No upcoming events.' : 'No past events.'}
      </Text>
    );
  } else {
    body = (
      <View>
        {list.ganaps.map(
          (ganap: BusinessGanap): ReactElement => (
            <MyEventCard
              key={ganap.id}
              ganap={ganap}
              note={ganapNote(ganap, now)}
              showOrganizer={false}
              onPress={(): void => onOpen(ganap.id)}
            />
          ),
        )}
        {list.hasNextPage ? (
          <Button
            variant="outline"
            loading={list.isFetchingNextPage}
            disabled={list.isFetchingNextPage}
            onPress={(): void => void list.fetchNextPage()}
          >
            Load more events
          </Button>
        ) : null}
      </View>
    );
  }

  return (
    <View className="gap-sm">
      <Text className="px-md text-label-md text-muted-foreground" accessibilityRole="header">
        Events
      </Text>
      <View className="flex-row gap-xs px-md">
        {SCOPE_OPTIONS.map(
          ({ value, label }): ReactElement => (
            <Chip key={value} label={label} selected={scope === value} onPress={(): void => onScopeChange(value)} />
          ),
        )}
      </View>
      {body}
    </View>
  );
}

/**
 * The organization page, reached from an event's Hosted by card, in Ganapps Glass: the Business cover (or the
 * shared banner when it has none) runs under the status bar with Back on glass, the logo sits over its edge
 * as on the Profile cover, then the name and verified check, its Events, Likes and Saves, About, its Upcoming and
 * Past events as Events cards. Its address, website and email sit as short lines under the name, as on a social
 * profile; the website and email open in the browser or mail app. Loading and error states use the plain header.
 *
 * @returns Organization profile with independent loading, retry, pull to refresh and back navigation
 */
export default function BusinessProfileScreen(): ReactElement {
  const { 'business-id': businessId, returnTo } = useLocalSearchParams<{ 'business-id': string; returnTo?: string }>();
  const isMyEventsOrigin: boolean = returnTo === 'my-events';
  const query = useBusinessDetailQuery(businessId);
  const token: string | null = useAuthStore((state): string | null => state.token);
  const router = useRouter();
  const theme = useResolvedTheme();
  const { contentClearance } = useTabBarInsets();
  const [collapsed, setCollapsed] = useState<boolean>(false);
  const [scope, setScope] = useState<BusinessGanapScope>('upcoming');
  const upcoming: UseBusinessGanapsQueryResult = useBusinessGanapsQuery(businessId, 'upcoming');
  const past: UseBusinessGanapsQueryResult = useBusinessGanapsQuery(businessId, 'past');
  const followOn: boolean = useFeatureFlag('feature_business_follow');
  const follow = useBusinessFollowMutation(businessId);
  const refetch = query.refetch;
  useFocusEffect(
    useCallback((): void => {
      if (token && businessId) void refetch();
    }, [token, businessId, refetch]),
  );
  const handleBack = useCallback((): void => {
    if (isMyEventsOrigin) {
      if (router.canDismiss()) router.dismiss();
      router.replace(Routes.app.ganaps);
      return;
    }
    if (router.canGoBack()) router.back();
    else router.replace(Routes.app.home);
  }, [isMyEventsOrigin, router]);
  useFocusEffect(
    useCallback((): (() => void) => {
      const subscription = BackHandler.addEventListener('hardwareBackPress', (): boolean => {
        if (!isMyEventsOrigin && router.canGoBack()) return false;
        handleBack();
        return true;
      });
      return (): void => subscription.remove();
    }, [handleBack, isMyEventsOrigin, router]),
  );
  const backHint: string = isMyEventsOrigin ? 'Returns to My Events' : 'Returns to the previous screen';
  const header: ReactElement = (
    <>
      <Stack.Screen options={{ headerShown: false, gestureEnabled: !isMyEventsOrigin }} />
      <ScreenHeader title="Organization" backHint={backHint} onBack={handleBack} />
    </>
  );
  const business = query.data;
  const website: string | null = businessWebsiteUrl(business?.websiteUrl);
  const email: string | null = businessEmailUrl(business?.publicContactEmail);

  async function openLink(url: string): Promise<void> {
    try {
      await Linking.openURL(url);
    } catch {
      showToast('error', 'Unable to open this link. Please try again.');
    }
  }
  if (query.isLoading)
    return (
      <View className="flex-1 bg-background">
        {header}
        <Loading />
      </View>
    );
  const failure: Error | null = getQueryFailure(query);
  if (failure || !business)
    return (
      <View className="flex-1 bg-background">
        {header}
        <ErrorView
          error={failure ?? new Error('Organization not found')}
          onRetry={(): void => {
            if (token && businessId) void refetch();
          }}
        />
      </View>
    );
  const verified: boolean = business.verificationStatus === 'ACTIVE';
  const address: string = business.address?.trim() ?? '';
  const websiteHost: string | null = website ? new URL(website).host : null;
  const canFollow: boolean = followOn && business.isFollowing !== undefined;
  const following: boolean = business.isFollowing === true;

  return (
    <View className="flex-1 bg-background">
      <Stack.Screen options={{ headerShown: false, gestureEnabled: !isMyEventsOrigin }} />
      <ScrollView
        contentContainerStyle={{ paddingBottom: contentClearance }}
        showsVerticalScrollIndicator={false}
        onScroll={(event: NativeSyntheticEvent<NativeScrollEvent>): void =>
          setCollapsed(isProfileCoverCollapsed(event))
        }
        scrollEventThrottle={16}
        refreshControl={
          <RefreshControl
            refreshing={query.isRefetching}
            onRefresh={(): void => {
              if (!token) return;
              void refetch();
              void upcoming.refetch();
              void past.refetch();
            }}
            colors={[Colors[theme]['primary-text']]}
            tintColor={Colors[theme]['primary-text']}
            progressBackgroundColor={Colors[theme].card}
          />
        }
      >
        <ProfileCoverBanner imageUri={resolveImageUrl(business.coverImage)} imageLabel={`${business.name} cover`} />

        <View className="-mt-14 w-full max-w-3xl items-center self-center px-md">
          <View className="rounded-full bg-background p-1">
            <Avatar src={resolveImageUrl(business.displayPicture)} name={business.name} size="lg" />
          </View>
          <View className="mt-sm flex-row items-center justify-center gap-xs self-stretch">
            <Text
              className="shrink text-center font-allo-bold text-headline-lg"
              numberOfLines={2}
              adjustsFontSizeToFit
              minimumFontScale={0.6}
              accessibilityRole="header"
              accessibilityLabel={verified ? `${business.name}, verified` : business.name}
            >
              {business.name}
            </Text>
            {verified && <BadgeCheck size={22} className="text-primary-text" />}
          </View>
          {address ? (
            <View className="mt-xs flex-row items-center gap-xs" accessibilityLabel={`Located in ${address}`}>
              <MapPin size={14} color={Colors[theme]['muted-foreground']} />
              <Text className="shrink text-body-md text-muted-foreground">{address}</Text>
            </View>
          ) : null}
          {website || email ? (
            <View className="flex-row flex-wrap items-center justify-center gap-x-md">
              {website ? (
                <Pressable
                  className="min-h-touch flex-row items-center gap-xs"
                  accessibilityRole="link"
                  accessibilityLabel={`Visit website, ${websiteHost ?? website}`}
                  accessibilityHint="Opens the organization's website in your browser"
                  onPress={(): void => void openLink(website)}
                >
                  <Globe size={14} color={Colors[theme]['primary-text']} />
                  <Text className="text-body-md text-primary-text">{websiteHost}</Text>
                </Pressable>
              ) : null}
              {email ? (
                <Pressable
                  className="min-h-touch shrink flex-row items-center gap-xs"
                  accessibilityRole="link"
                  accessibilityLabel={`Email ${business.publicContactEmail ?? 'organization'}`}
                  accessibilityHint="Opens your email app with the organization's published contact address"
                  onPress={(): void => void openLink(email)}
                >
                  <Mail size={14} color={Colors[theme]['primary-text']} />
                  <Text className="shrink text-body-md text-primary-text" numberOfLines={1}>
                    {business.publicContactEmail}
                  </Text>
                </Pressable>
              ) : null}
            </View>
          ) : null}
          {canFollow ? (
            <View className="mt-sm self-stretch">
              <Button
                variant={following ? 'secondary' : 'default'}
                leftIcon={following ? <Check /> : <UserPlus />}
                loading={follow.isPending}
                disabled={follow.isPending}
                accessibilityLabel={following ? `Following ${business.name}. Unfollow` : `Follow ${business.name}`}
                accessibilityHint={following ? undefined : 'Get a notification when they post a new Ganap'}
                onPress={(): void => follow.mutate(!following)}
              >
                {following ? 'Following' : 'Follow'}
              </Button>
            </View>
          ) : null}
          <ProfileStatRow
            stats={businessStats(upcoming.totals ?? past.totals, canFollow ? business.followerCount : undefined)}
          />
        </View>

        <View className="w-full max-w-3xl gap-lg self-center px-md pt-lg">
          <View className="gap-xs">
            <Text className="px-md text-label-md text-muted-foreground" accessibilityRole="header">
              About
            </Text>
            <View className="rounded-xl bg-card p-md">
              <Text className="text-body-lg">
                {business.bio?.trim() || 'This organization has not added a description yet.'}
              </Text>
            </View>
          </View>

          <BusinessGanapsSection
            scope={scope}
            onScopeChange={setScope}
            list={scope === 'upcoming' ? upcoming : past}
            onOpen={(ganapId: string): void => router.push(Routes.ganapDetail(ganapId))}
          />
        </View>
      </ScrollView>
      <CoverHeader
        title={business.name}
        collapsed={collapsed}
        leading={
          <IconButton variant="glass" accessibilityLabel="Go back" accessibilityHint={backHint} onPress={handleBack}>
            <ArrowLeft size={20} />
          </IconButton>
        }
      />
    </View>
  );
}
