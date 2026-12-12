import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';
import type { ReactElement } from 'react';
import { ScrollView, View } from 'react-native';
import { ticketingAPI } from '@/api/endpoints/ticketing';
import { Avatar } from '@/components/common/Avatar';
import { Button } from '@/components/common/Button';
import { Empty } from '@/components/common/Empty';
import { ErrorView } from '@/components/common/Error';
import { ListGroup, ListRow } from '@/components/common/ListGroup';
import { Loading } from '@/components/common/Loading';
import { ScreenHeader } from '@/components/navigation/ScreenHeader';
import { Routes } from '@/constants/routes';
import { Spacing } from '@/constants/theme';
import { useFriendsQuery } from '@/hooks/queries/useFriendsQuery';
import { ticketingQueryKeys, useMyTicketsQuery } from '@/hooks/queries/useTicketingQuery';
import { useFeatureFlag } from '@/hooks/useFeatureFlag';
import { useScrollEdge } from '@/hooks/useScrollEdge';
import { confirmAction } from '@/store/confirm.store';
import { showToast } from '@/store/toast.store';
import type { FriendUserSummary } from '@/types/friends.types';
import type { HeldTicket } from '@/types/ticketing.types';
import { getQueryFailure } from '@/utils/query-failure';
import { secureStorage } from '@/utils/secure-storage';

/**
 * Sends an extra ticket to a Ganapps friend. A ticket moves once; the friend's QR works and the sender's stops.
 * The server keeps the rules (friends only, one each, the buyer keeps one) and its refusal is shown as written.
 *
 * @returns The friend list, or an empty or error state.
 */
export default function SendTicketRoute(): ReactElement {
  const { 'ticket-id': ticketId } = useLocalSearchParams<{ 'ticket-id': string }>();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { scrolled, onScroll } = useScrollEdge();
  const ticketingOn: boolean = useFeatureFlag('feature_ticketing');
  const friendsOn: boolean = useFeatureFlag('feature_friends');
  const enabled: boolean = ticketingOn && friendsOn;
  const ticket: HeldTicket | undefined = useMyTicketsQuery().data?.find(
    (held: HeldTicket): boolean => held.id === ticketId,
  );
  const friendsQuery = useFriendsQuery(enabled);
  const failure: Error | null = getQueryFailure(friendsQuery);

  const send = useMutation({
    mutationFn: (friend: FriendUserSummary): Promise<HeldTicket> => ticketingAPI.sendTicket(ticketId, friend.userId),
    onSuccess: async (_sent: HeldTicket, friend: FriendUserSummary): Promise<void> => {
      await secureStorage.removeTicketPass(ticketId);
      await queryClient.invalidateQueries({ queryKey: ticketingQueryKeys.mine() });
      showToast('success', `Ticket sent to ${friend.displayName}`, 'It is in their tickets now.');
      router.dismissTo(Routes.myTickets(ticket?.ganapId));
    },
    onError: (error: Error): void => {
      showToast('error', 'Could not send the ticket', error.message);
    },
  });

  const choose = async (friend: FriendUserSummary): Promise<void> => {
    const confirmed: boolean = await confirmAction({
      title: `Send this ticket to ${friend.displayName}?`,
      message: 'Their QR code opens the door and yours stops working. A ticket can be sent only once.',
      confirmLabel: 'Send ticket',
    });
    if (confirmed) send.mutate(friend);
  };

  const header = (
    <ScreenHeader
      title="Send to a friend"
      subtitle={ticket ? `${ticket.ticketTypeName} · ${ticket.ganapTitle}` : undefined}
      onBack={router.back}
      backHint="Returns to the ticket"
      scrolled={scrolled}
    />
  );

  if (!enabled) {
    return (
      <View className="flex-1 bg-background">
        {header}
        <Empty message="Sending tickets is not available in the app yet." />
      </View>
    );
  }
  if (!friendsQuery.data) {
    return (
      <View className="flex-1 bg-background">
        {header}
        {failure ? <ErrorView error={failure} onRetry={(): void => void friendsQuery.refetch()} /> : <Loading />}
      </View>
    );
  }
  if (friendsQuery.friends.length === 0) {
    return (
      <View className="flex-1 bg-background">
        {header}
        <Empty message="Add a friend on Ganapps first, then send them a ticket." />
      </View>
    );
  }

  return (
    <View className="flex-1 bg-background">
      {header}
      <ScrollView
        className="flex-1"
        contentContainerStyle={{
          paddingHorizontal: Spacing.md,
          paddingTop: Spacing.sm,
          paddingBottom: 120,
          gap: Spacing.md,
        }}
        onScroll={onScroll}
        scrollEventThrottle={16}
        showsVerticalScrollIndicator={false}
      >
        <ListGroup footer="Your friend gets this ticket in their app. You keep your other tickets.">
          {friendsQuery.friends.map(
            (friend: FriendUserSummary): ReactElement => (
              <ListRow
                key={friend.userId}
                title={friend.displayName}
                detail={`@${friend.username}`}
                leading={<Avatar src={friend.displayPicture} name={friend.displayName} size="xs" />}
                accessibilityHint="Asks to confirm, then sends the ticket"
                onPress={(): void => {
                  if (!send.isPending) void choose(friend);
                }}
              />
            ),
          )}
        </ListGroup>
        {friendsQuery.hasNextPage ? (
          <Button
            variant="secondary"
            loading={friendsQuery.isFetchingNextPage}
            onPress={(): void => void friendsQuery.fetchNextPage()}
          >
            Show more friends
          </Button>
        ) : null}
      </ScrollView>
    </View>
  );
}
