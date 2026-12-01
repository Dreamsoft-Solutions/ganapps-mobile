import { useLocalSearchParams, useRouter } from 'expo-router';
import { ArrowLeft, Ban, Ellipsis, MessageCircle, UserMinus } from 'lucide-react-native';
import { type ReactElement, useState } from 'react';
import {
  Alert,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  RefreshControl,
  ScrollView,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ErrorView } from '@/components/common/Error';
import { HeaderMenu } from '@/components/common/HeaderMenu';
import { IconButton } from '@/components/common/IconButton';
import { Loading } from '@/components/common/Loading';
import { Text } from '@/components/common/Text';
import { ScreenHeader } from '@/components/navigation/ScreenHeader';
import { MyEventCard } from '@/components/profile/MyEventCard';
import { CoverHeader } from '@/components/navigation/CoverHeader';
import { isProfileCoverCollapsed, ProfileCover } from '@/components/profile/ProfileCover';
import { formatInterestLabel } from '@/constants/interests';
import { Routes } from '@/constants/routes';
import { Colors } from '@/constants/theme';
import { useUnfriendMutation } from '@/hooks/mutations/useFriendsMutation';
import { useBlockUserMutation } from '@/hooks/mutations/useModerationMutation';
import { useFriendProfileQuery } from '@/hooks/queries/useFriendsQuery';
import { useResolvedTheme } from '@/hooks/useResolvedTheme';
import { showToast } from '@/store/toast.store';
import type { FriendGoingItem } from '@/types/friends.types';
import { formatEventDistance } from '@/utils/event-sections';
import { getFriendErrorMessage } from '@/utils/friends';
import { getQueryFailure } from '@/utils/query-failure';

/** Reads a single dynamic route parameter without trusting array-shaped deep-link input. */
function getUserId(value: string | string[] | undefined): string {
  return Array.isArray(value) ? (value[0] ?? '') : (value ?? '');
}

/**
 * Relationship-scoped safe Friend profile, on the same cover as the Profile tab. Opened from Friends and from
 * a Friend Code lookup.
 *
 * The server decides which optional fields and actions are available; this
 * screen renders no email, provider identifier, attendance detail, or exact
 * location data. Message floats over the banner; Unfriend and Block sit behind More.
 *
 * @returns Safe Friend profile with messaging, unfriend, and block actions
 */
export default function FriendProfileScreen(): ReactElement {
  const router = useRouter();
  const params = useLocalSearchParams<{ 'user-id'?: string | string[] }>();
  const insets = useSafeAreaInsets();
  const [collapsed, setCollapsed] = useState<boolean>(false);
  const [isMenuOpen, setIsMenuOpen] = useState<boolean>(false);
  const theme = useResolvedTheme();
  const userId: string = getUserId(params['user-id']);
  const profileQuery = useFriendProfileQuery(userId);
  const unfriendMutation = useUnfriendMutation();
  const blockMutation = useBlockUserMutation();

  const handleUnfriend = (): void => {
    if (!profileQuery.data) return;
    Alert.alert(
      'Unfriend user',
      `Remove ${profileQuery.data.displayName} from your Friends list? Existing Direct history remains server-authorized.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Unfriend',
          style: 'destructive',
          onPress: (): void => {
            void unfriendMutation
              .mutateAsync(userId)
              .then((): void => {
                showToast('success', 'Friendship ended.');
                router.back();
              })
              .catch((error: unknown): void => {
                const normalized: Error = error instanceof Error ? error : new Error('Unable to unfriend this user.');
                showToast('error', getFriendErrorMessage(normalized, 'Unable to unfriend this user.'));
              });
          },
        },
      ],
    );
  };

  const handleBlock = (): void => {
    if (!profileQuery.data) return;
    Alert.alert(
      'Block user',
      `Blocking ${profileQuery.data.displayName} ends the Friendship. Unblocking will not restore it or a pending request.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Block user',
          style: 'destructive',
          onPress: (): void => {
            void blockMutation
              .mutateAsync({ userId })
              .then((): void => {
                showToast('success', 'User blocked.');
                router.back();
              })
              .catch((error: unknown): void => {
                const normalized: Error = error instanceof Error ? error : new Error('Unable to block this user.');
                showToast('error', getFriendErrorMessage(normalized, 'Unable to block this user.'));
              });
          },
        },
      ],
    );
  };

  const handleMessage = (): void => {
    if (!profileQuery.data) return;
    router.push(Routes.directChatForFriend(profileQuery.data));
  };

  const header: ReactElement = (
    <ScreenHeader title="Friend profile" onBack={(): void => router.back()} backHint="Returns to Friends" />
  );

  const profileFailure: Error | null = getQueryFailure(profileQuery);
  if (profileQuery.isLoading || profileFailure || !profileQuery.data) {
    const content: ReactElement = profileQuery.isLoading ? (
      <Loading message="Loading profile" />
    ) : profileFailure ? (
      <ErrorView error={profileFailure} onRetry={(): void => void profileQuery.refetch()} />
    ) : (
      <ErrorView error={new Error('Profile unavailable')} />
    );
    return (
      <View className="flex-1 bg-background">
        {header}
        {content}
      </View>
    );
  }

  const profile = profileQuery.data;
  return (
    <View className="flex-1 bg-background">
      <ScrollView
        className="flex-1"
        contentContainerStyle={{ paddingBottom: insets.bottom + 96 }}
        showsVerticalScrollIndicator={false}
        onScroll={(event: NativeSyntheticEvent<NativeScrollEvent>): void =>
          setCollapsed(isProfileCoverCollapsed(event))
        }
        scrollEventThrottle={16}
        refreshControl={
          <RefreshControl
            refreshing={profileQuery.isRefetching}
            onRefresh={(): void => void profileQuery.refetch()}
            progressViewOffset={collapsed ? 0 : 48}
            colors={[Colors[theme]['primary-text']]}
            tintColor={Colors[theme]['primary-text']}
            progressBackgroundColor={Colors[theme].card}
          />
        }
      >
        <ProfileCover
          displayName={profile.displayName}
          username={profile.username}
          displayPicture={profile.displayPicture}
          bio={profile.bio}
        />
        {profile.interests !== undefined && (
          <View className="mt-lg px-md">
            <Text className="mb-sm text-label-md uppercase tracking-widest text-muted-foreground">Interests</Text>
            {profile.interests.length > 0 ? (
              <View className="flex-row flex-wrap gap-2">
                {profile.interests.map(
                  (interest: string): ReactElement => (
                    <View key={interest} className="rounded-full border border-border bg-background px-sm py-xs">
                      <Text className="text-label-sm">{formatInterestLabel(interest)}</Text>
                    </View>
                  ),
                )}
              </View>
            ) : (
              <Text className="text-body-md text-muted-foreground">No interests shared.</Text>
            )}
          </View>
        )}
        {profile.going !== undefined && (
          <View className="mt-lg px-md">
            <Text className="mb-sm text-label-md uppercase tracking-widest text-muted-foreground">Going</Text>
            {profile.going.length === 0 ? (
              <Text className="text-body-md text-muted-foreground">No upcoming or ongoing Ganaps shared.</Text>
            ) : (
              profile.going.map(
                (item: FriendGoingItem): ReactElement => (
                  <MyEventCard
                    key={item.ganapId}
                    ganap={{ id: item.ganapId, title: item.title, startDate: item.startDate, endDate: item.endDate }}
                    note={formatEventDistance(item)}
                    onPress={(): void => router.push(Routes.ganapDetail(item.ganapId))}
                  />
                ),
              )
            )}
          </View>
        )}
      </ScrollView>
      <CoverHeader
        title={profile.displayName}
        collapsed={collapsed}
        leading={
          <IconButton
            variant="glass"
            accessibilityLabel="Go back"
            accessibilityHint="Returns to Friends"
            onPress={(): void => router.back()}
          >
            <ArrowLeft size={20} />
          </IconButton>
        }
        trailing={
          <>
            <IconButton variant="glass" accessibilityLabel={`Message ${profile.displayName}`} onPress={handleMessage}>
              <MessageCircle size={20} />
            </IconButton>
            <IconButton
              variant="glass"
              accessibilityLabel="More actions"
              disabled={unfriendMutation.isPending || blockMutation.isPending}
              onPress={(): void => setIsMenuOpen(true)}
            >
              <Ellipsis size={20} />
            </IconButton>
          </>
        }
      />
      <HeaderMenu
        visible={isMenuOpen}
        onClose={(): void => setIsMenuOpen(false)}
        items={[
          { key: 'unfriend', label: 'Unfriend', icon: UserMinus, onPress: handleUnfriend },
          { key: 'block', label: 'Block user', icon: Ban, onPress: handleBlock, destructive: true },
        ]}
      />
    </View>
  );
}
