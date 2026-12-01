import { useRouter } from 'expo-router';
import type { ReactElement } from 'react';
import { ScrollView, View } from 'react-native';
import { Avatar } from '@/components/common/Avatar';
import { Button } from '@/components/common/Button';
import { Empty } from '@/components/common/Empty';
import { ErrorView } from '@/components/common/Error';
import { ListGroup, ListRow } from '@/components/common/ListGroup';
import { Loading } from '@/components/common/Loading';
import { Text } from '@/components/common/Text';
import { ScreenHeader } from '@/components/navigation/ScreenHeader';
import { useUnblockUserMutation } from '@/hooks/mutations/useModerationMutation';
import { useBlockedUsersQuery } from '@/hooks/queries/useModerationQuery';
import { useScrollEdge } from '@/hooks/useScrollEdge';
import { useTabBarInsets } from '@/hooks/useTabBarInsets';
import { showToast } from '@/store/toast.store';
import type { BlockedUserSummary } from '@/types/moderation.types';
import { getModerationErrorMessage } from '@/utils/moderation';

/**
 * Blocked users, opened from Settings: one list group of the people you blocked, each with Unblock, plus
 * loading, empty and error states and Load more for long lists.
 *
 * @returns The blocked users screen.
 */
export default function BlockedUsersScreen(): ReactElement {
  const router = useRouter();
  const blockedUsersQuery = useBlockedUsersQuery();
  const unblockMutation = useUnblockUserMutation();
  const { contentClearance } = useTabBarInsets();
  const { scrolled, onScroll } = useScrollEdge();
  const blockedUsers: BlockedUserSummary[] = blockedUsersQuery.blockedUsers;

  async function handleUnblock(userId: string, username: string): Promise<void> {
    await unblockMutation.mutateAsync({ userId });
    showToast('success', `Unblocked user ${username}.`);
  }

  let content: ReactElement;
  if (blockedUsersQuery.isLoading && blockedUsers.length === 0) {
    content = <Loading message="Loading blocked users" />;
  } else if (blockedUsersQuery.error && blockedUsers.length === 0) {
    content = <ErrorView error={blockedUsersQuery.error} onRetry={(): void => void blockedUsersQuery.refetch()} />;
  } else if (blockedUsers.length === 0) {
    content = <Empty message="You have not blocked anyone." />;
  } else {
    content = (
      <ScrollView
        className="flex-1"
        contentContainerClassName="gap-md px-md pt-sm"
        contentContainerStyle={{ paddingBottom: contentClearance }}
        onScroll={onScroll}
        scrollEventThrottle={16}
      >
        <ListGroup>
          {blockedUsers.map(
            (blockedUser: BlockedUserSummary): ReactElement => (
              <ListRow
                key={blockedUser.userId}
                leading={<Avatar src={blockedUser.displayPicture} name={blockedUser.displayName} size="xs" />}
                title={blockedUser.displayName}
                detail={`@${blockedUser.username}`}
                control={
                  <Button
                    variant="outline"
                    size="sm"
                    loading={unblockMutation.isPending && unblockMutation.variables?.userId === blockedUser.userId}
                    disabled={unblockMutation.isPending}
                    accessibilityLabel={`Unblock ${blockedUser.username}`}
                    accessibilityHint="Removes this directional block"
                    onPress={(): Promise<void> => handleUnblock(blockedUser.userId, blockedUser.username)}
                  >
                    Unblock
                  </Button>
                }
              />
            ),
          )}
        </ListGroup>
        {blockedUsersQuery.error ? (
          <Text className="px-md text-body-md text-destructive">Unable to refresh blocked users.</Text>
        ) : null}
        {unblockMutation.error ? (
          <Text accessibilityLiveRegion="polite" className="px-md text-body-md text-destructive">
            {getModerationErrorMessage(unblockMutation.error, 'Unable to unblock this user.')}
          </Text>
        ) : null}
        {blockedUsersQuery.hasNextPage ? (
          <Button
            variant="outline"
            loading={blockedUsersQuery.isFetchingNextPage}
            disabled={blockedUsersQuery.isFetchingNextPage}
            onPress={(): Promise<void> => blockedUsersQuery.fetchNextPage().then((): undefined => undefined)}
          >
            Load more blocked users
          </Button>
        ) : null}
      </ScrollView>
    );
  }

  return (
    <View className="flex-1 bg-background">
      <ScreenHeader
        title="Blocked users"
        scrolled={scrolled}
        onBack={(): void => router.back()}
        backHint="Returns to Settings"
      />
      {content}
    </View>
  );
}
