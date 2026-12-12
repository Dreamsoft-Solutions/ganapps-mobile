import { useLocalSearchParams, useRouter } from 'expo-router';
import type { ReactElement } from 'react';
import { ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button } from '@/components/common/Button';
import { Empty } from '@/components/common/Empty';
import { ErrorView } from '@/components/common/Error';
import { ListGroup, ListRow } from '@/components/common/ListGroup';
import { Loading } from '@/components/common/Loading';
import { ScreenHeader } from '@/components/navigation/ScreenHeader';
import { Routes } from '@/constants/routes';
import { Spacing } from '@/constants/theme';
import { useMyTicketsQuery, useTicketTypesQuery } from '@/hooks/queries/useTicketingQuery';
import { useFeatureFlag } from '@/hooks/useFeatureFlag';
import { useScrollEdge } from '@/hooks/useScrollEdge';
import type { HeldTicket } from '@/types/ticketing.types';
import { formatDateTime } from '@/utils/formatting';
import { getQueryFailure } from '@/utils/query-failure';

/** The one-word state beside a ticket. */
function ticketDetail(ticket: HeldTicket): string | undefined {
  if (ticket.usedAt) return 'Used';
  if (ticket.voidedAt) return 'No longer valid';
  if (ticket.received) return 'From a friend';
  return undefined;
}

/**
 * The tickets the User holds, grouped by Ganap. Opened from Profile for every ticket, or from a Ganap (with
 * `ganapId`) for that Ganap's, with Buy more tickets while some are on sale.
 *
 * @returns The grouped list, or an empty or error state.
 */
export default function MyTicketsRoute(): ReactElement {
  const { ganapId } = useLocalSearchParams<{ ganapId?: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { scrolled, onScroll } = useScrollEdge();
  const ticketingOn: boolean = useFeatureFlag('feature_ticketing');
  const ticketsQuery = useMyTicketsQuery();
  const typesQuery = useTicketTypesQuery(ganapId ?? '');
  const tickets: HeldTicket[] = (ticketsQuery.data ?? []).filter(
    (ticket: HeldTicket): boolean => ganapId === undefined || ticket.ganapId === ganapId,
  );
  const byGanap = new Map<string, HeldTicket[]>();
  for (const ticket of tickets) byGanap.set(ticket.ganapId, [...(byGanap.get(ticket.ganapId) ?? []), ticket]);
  const groups: HeldTicket[][] = [...byGanap.values()];
  const canBuyMore: boolean =
    ganapId !== undefined &&
    (typesQuery.data?.types.some((type): boolean => type.onSale && type.remaining > 0) ?? false);
  const failure: Error | null = getQueryFailure(ticketsQuery);

  const header = (
    <ScreenHeader
      title="Tickets"
      subtitle={ganapId ? groups[0]?.[0]?.ganapTitle : undefined}
      onBack={router.back}
      backHint="Returns to the previous screen"
      scrolled={scrolled}
    />
  );

  if (!ticketingOn) {
    return (
      <View className="flex-1 bg-background">
        {header}
        <Empty message="Tickets are not available in the app yet." />
      </View>
    );
  }
  if (!ticketsQuery.data) {
    return (
      <View className="flex-1 bg-background">
        {header}
        {failure ? <ErrorView error={failure} onRetry={(): void => void ticketsQuery.refetch()} /> : <Loading />}
      </View>
    );
  }

  return (
    <View className="flex-1 bg-background">
      {header}
      {groups.length === 0 ? (
        <Empty message="You have no tickets yet. Tickets you buy or get from a friend show up here." />
      ) : (
        <ScrollView
          className="flex-1"
          contentContainerStyle={{
            paddingHorizontal: Spacing.md,
            paddingTop: Spacing.sm,
            paddingBottom: 160,
            gap: Spacing.lg,
          }}
          onScroll={onScroll}
          scrollEventThrottle={16}
          showsVerticalScrollIndicator={false}
        >
          {groups.map(
            (group: HeldTicket[]): ReactElement => (
              <ListGroup
                key={group[0].ganapId}
                header={ganapId ? undefined : group[0].ganapTitle}
                footer={`Starts ${formatDateTime(group[0].startDate)}`}
              >
                {group.map(
                  (ticket: HeldTicket, index: number): ReactElement => (
                    <ListRow
                      key={ticket.id}
                      title={
                        group.length > 1
                          ? `${ticket.ticketTypeName} · ${index + 1} of ${group.length}`
                          : ticket.ticketTypeName
                      }
                      detail={ticketDetail(ticket)}
                      chevron
                      accessibilityHint="Shows the door QR code"
                      onPress={(): void => router.push(Routes.eTicket(ticket.id))}
                    />
                  ),
                )}
              </ListGroup>
            ),
          )}
        </ScrollView>
      )}
      {canBuyMore && ganapId ? (
        <View
          pointerEvents="box-none"
          className="absolute inset-x-0 bottom-0 px-md"
          style={{ paddingBottom: insets.bottom + Spacing['island-inset'] }}
        >
          <Button size="lg" variant="secondary" onPress={(): void => router.push(Routes.ganapTickets(ganapId))}>
            Buy more tickets
          </Button>
        </View>
      ) : null}
    </View>
  );
}
