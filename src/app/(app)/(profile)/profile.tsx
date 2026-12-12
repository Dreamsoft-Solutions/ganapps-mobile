import { useRouter } from 'expo-router';
import { PenLine, QrCode, Settings, Ticket } from 'lucide-react-native';
import type { ReactElement } from 'react';
import { useState } from 'react';
import { type NativeScrollEvent, type NativeSyntheticEvent, RefreshControl, ScrollView, View } from 'react-native';
import { Button } from '@/components/common/Button';
import { ErrorView } from '@/components/common/Error';
import { IconButton } from '@/components/common/IconButton';
import { Loading } from '@/components/common/Loading';
import { Text } from '@/components/common/Text';
import { MyCodeSheet } from '@/components/friends/MyCodeSheet';
import { CoverHeader } from '@/components/navigation/CoverHeader';
import { MyEventCard } from '@/components/profile/MyEventCard';
import {
  formatProfileSince,
  isProfileCoverCollapsed,
  ProfileCover,
  type ProfileStat,
} from '@/components/profile/ProfileCover';
import { ProfilePromptCard } from '@/components/profile/ProfilePromptCard';
import { formatInterestLabel } from '@/constants/interests';
import { Routes } from '@/constants/routes';
import { Colors } from '@/constants/theme';
import { useAuthQuery } from '@/hooks/queries/useAuthQuery';
import { useFriendsQuery } from '@/hooks/queries/useFriendsQuery';
import { useEventTime } from '@/hooks/useEventTime';
import { useJoinedGanaps } from '@/hooks/useJoinedGanaps';
import { useProfilePrompt } from '@/hooks/useProfilePrompt';
import { useResolvedTheme } from '@/hooks/useResolvedTheme';
import { useSavedGanaps } from '@/hooks/useSavedGanaps';
import { useFeatureFlag } from '@/hooks/useFeatureFlag';
import { useTabBarInsets } from '@/hooks/useTabBarInsets';
import type { JoinedGanap } from '@/types/profile.types';
import { formatEventDistance } from '@/utils/event-sections';
import { getQueryFailure } from '@/utils/query-failure';

const PROFILE_JOINED_PAGE_SIZE: number = 3;

/**
 * Formats a count for the stat row: a dash while loading or after an error, and `+` when more pages exist.
 *
 * @param count - The count so far.
 * @param state - Whether it is still loading, failed, or has more pages.
 * @returns The stat's value.
 */
function formatStat(count: number, state: { loading: boolean; failed: boolean; more?: boolean }): string {
  if (state.loading || state.failed) return '–';
  return `${count}${state.more ? '+' : ''}`;
}

/**
 * Reads a stat aloud: the count and what it counts, or that it is not available yet.
 *
 * @param value - The stat's value from {@link formatStat}.
 * @param noun - What it counts, such as `joined events`.
 * @returns The stat's accessibility label.
 */
function statLabel(value: string, noun: string): string {
  return value === '–' ? `${noun}, not available yet` : `${value.replace('+', ' or more')} ${noun}`;
}

/**
 * Current User profile tab: the profile cover with Edit, My code and Settings floating over the banner, the
 * Joined, Friends and Saved counts, interests, and the latest joined events as Events tab cards.
 *
 * @returns The profile overview with joined Ganap activity.
 */
export default function ProfileScreen(): ReactElement {
  const router = useRouter();
  const { contentClearance } = useTabBarInsets();
  const profileQuery = useAuthQuery();
  const interactionsEnabled: boolean = useFeatureFlag('feature_user_ganap_interactions', true);
  const friendsEnabled: boolean = useFeatureFlag('feature_friends', true);
  const ticketingEnabled: boolean = useFeatureFlag('feature_ticketing');
  const joinedGanaps = useJoinedGanaps(PROFILE_JOINED_PAGE_SIZE);
  const friendsQuery = useFriendsQuery(friendsEnabled);
  const savedGanaps = useSavedGanaps(1);
  const profilePrompt = useProfilePrompt();
  const now: Date = useEventTime();
  const [isCodeOpen, setIsCodeOpen] = useState<boolean>(false);
  const [collapsed, setCollapsed] = useState<boolean>(false);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const theme = useResolvedTheme();
  const user = profileQuery.data;

  if (profileQuery.isLoading) return <Loading message="Loading your profile" />;
  const profileFailure: Error | null = getQueryFailure(profileQuery);
  if (profileFailure) {
    return <ErrorView error={profileFailure} onRetry={(): void => void profileQuery.refetch()} />;
  }
  if (!user) return <ErrorView error={new Error('Profile not found')} />;

  const displayName: string = `${user.firstName ?? ''} ${user.lastName ?? ''}`.trim() || user.username;
  const showSeeAll: boolean = joinedGanaps.hasNextPage || joinedGanaps.total > joinedGanaps.items.length;
  const openEdit = (): void => router.push(Routes.profileEdit);
  const joinedValue: string = formatStat(joinedGanaps.total, {
    loading: joinedGanaps.isLoading,
    failed: Boolean(joinedGanaps.error),
  });
  const friendsValue: string = formatStat(friendsQuery.friends.length, {
    loading: friendsQuery.isLoading,
    failed: Boolean(friendsQuery.error),
    more: friendsQuery.hasNextPage,
  });
  const savedValue: string = formatStat(savedGanaps.total, {
    loading: savedGanaps.isLoading,
    failed: Boolean(savedGanaps.error),
  });
  const allStats: ProfileStat[] = [
    {
      key: 'joined',
      label: 'Joined',
      value: joinedValue,
      accessibilityLabel: statLabel(joinedValue, 'joined events'),
      onPress: (): void => router.push(Routes.profileJoined),
    },
    {
      key: 'friends',
      label: 'Friends',
      value: friendsValue,
      accessibilityLabel: statLabel(friendsValue, 'friends'),
      onPress: (): void => router.push(Routes.app.chat),
    },
    {
      key: 'saved',
      label: 'Saved',
      value: savedValue,
      accessibilityLabel: statLabel(savedValue, 'saved events'),
      onPress: (): void => router.push(Routes.app.ganaps),
    },
  ];
  const stats: ProfileStat[] = allStats.filter((stat: ProfileStat): boolean =>
    stat.key === 'friends' ? friendsEnabled : interactionsEnabled,
  );
  const refresh = (): void => {
    setRefreshing(true);
    void Promise.allSettled([
      profileQuery.refetch(),
      joinedGanaps.refetch(),
      friendsQuery.refetch(),
      savedGanaps.refetch(),
    ]).finally((): void => setRefreshing(false));
  };

  return (
    <View className="flex-1 bg-background">
      <ScrollView
        className="flex-1"
        contentContainerStyle={{ paddingBottom: contentClearance }}
        showsVerticalScrollIndicator={false}
        onScroll={(event: NativeSyntheticEvent<NativeScrollEvent>): void =>
          setCollapsed(isProfileCoverCollapsed(event))
        }
        scrollEventThrottle={16}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={refresh}
            progressViewOffset={collapsed ? 0 : 48}
            colors={[Colors[theme]['primary-text']]}
            tintColor={Colors[theme]['primary-text']}
            progressBackgroundColor={Colors[theme].card}
          />
        }
      >
        <ProfileCover
          displayName={displayName}
          username={user.username}
          displayPicture={user.displayPicture}
          isVerified={user.isVerified}
          since={formatProfileSince(user.createdAt)}
          bio={user.bio ?? null}
          onAddBio={openEdit}
          stats={stats}
        />

        {profilePrompt.isVisible && (
          <View className="px-md pt-lg">
            <ProfilePromptCard onDismiss={profilePrompt.dismiss} />
          </View>
        )}

        <View className="mt-lg mb-lg px-md">
          <Text className="mb-sm text-label-md uppercase tracking-widest text-muted-foreground">Interests</Text>
          {user.interests.length > 0 ? (
            <View className="flex-row flex-wrap gap-2">
              {user.interests.map(
                (interest: string): ReactElement => (
                  <View key={interest} className="rounded-full border border-border bg-background px-sm py-xs">
                    <Text className="text-label-sm">{formatInterestLabel(interest)}</Text>
                  </View>
                ),
              )}
            </View>
          ) : (
            <Text className="text-body-md text-muted-foreground">Add interests to personalize your profile.</Text>
          )}
        </View>

        {interactionsEnabled ? (
          <View className="mb-lg px-md">
            <View className="mb-sm flex-row items-center justify-between">
              <Text className="text-label-md uppercase tracking-widest text-muted-foreground">Joined events</Text>
              {showSeeAll && (
                <Button variant="link" onPress={(): void => router.push(Routes.profileJoined)}>
                  See all
                </Button>
              )}
            </View>

            {joinedGanaps.isLoading ? (
              <View className="h-32">
                <Loading message="Loading joined events" />
              </View>
            ) : joinedGanaps.failure ? (
              <View className="h-48">
                <ErrorView error={joinedGanaps.failure} onRetry={(): void => void joinedGanaps.refetch()} />
              </View>
            ) : joinedGanaps.items.length === 0 ? (
              <Text className="text-body-md text-muted-foreground">Events you join will appear here.</Text>
            ) : (
              joinedGanaps.items.map(
                (ganap: JoinedGanap): ReactElement => (
                  <MyEventCard
                    key={ganap.id}
                    ganap={ganap}
                    note={formatEventDistance(ganap, now)}
                    onPress={(): void => router.push(Routes.ganapDetail(ganap.id, 'my-events'))}
                  />
                ),
              )
            )}
          </View>
        ) : null}
      </ScrollView>
      <CoverHeader
        title={displayName}
        collapsed={collapsed}
        covered={isCodeOpen}
        trailing={
          <>
            <IconButton variant="glass" accessibilityLabel="Edit profile" onPress={openEdit}>
              <PenLine size={20} />
            </IconButton>
            {ticketingEnabled ? (
              <IconButton
                variant="glass"
                accessibilityLabel="My tickets"
                onPress={(): void => router.push(Routes.myTickets())}
              >
                <Ticket size={20} />
              </IconButton>
            ) : null}
            {friendsEnabled ? (
              <IconButton variant="glass" accessibilityLabel="Show my code" onPress={(): void => setIsCodeOpen(true)}>
                <QrCode size={20} />
              </IconButton>
            ) : null}
            <IconButton
              variant="glass"
              accessibilityLabel="Open settings"
              onPress={(): void => router.push(Routes.profileSettings)}
            >
              <Settings size={20} />
            </IconButton>
          </>
        }
      />
      <MyCodeSheet visible={isCodeOpen} onClose={(): void => setIsCodeOpen(false)} />
    </View>
  );
}
