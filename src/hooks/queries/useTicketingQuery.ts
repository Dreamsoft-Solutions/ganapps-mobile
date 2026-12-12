import { type UseQueryResult, useQuery } from '@tanstack/react-query';
import { ticketingAPI } from '@/api/endpoints/ticketing';
import { useAuthStore } from '@/store/auth.store';
import type { BuyerTicketTypes, HeldTicket, TicketOrder, VenueLayout } from '@/types/ticketing.types';

export const ticketingQueryKeys = {
  types: (ganapId: string) => ['ticketing', 'types', ganapId] as const,
  order: (orderId: string) => ['ticketing', 'order', orderId] as const,
  mine: () => ['ticketing', 'mine'] as const,
  layout: (ganapId: string) => ['ticketing', 'layout', ganapId] as const,
};

/** How often an unpaid Order is checked while the buyer pays in their banking app. */
const ORDER_POLL_MS = 3000;

/** A Ganap's ticket menu. */
export function useTicketTypesQuery(ganapId: string): UseQueryResult<BuyerTicketTypes, Error> {
  return useQuery<BuyerTicketTypes, Error>({
    queryKey: ticketingQueryKeys.types(ganapId),
    queryFn: (): Promise<BuyerTicketTypes> => ticketingAPI.listTypes(ganapId),
    enabled: ganapId.length > 0,
    staleTime: 15_000,
  });
}

/** A Ganap's 2D layout, only asked for when venue layouts are on. */
export function useVenueLayoutQuery(ganapId: string, enabled: boolean): UseQueryResult<VenueLayout, Error> {
  return useQuery<VenueLayout, Error>({
    queryKey: ticketingQueryKeys.layout(ganapId),
    queryFn: (): Promise<VenueLayout> => ticketingAPI.layout(ganapId),
    enabled: enabled && ganapId.length > 0,
    staleTime: 15_000,
  });
}

/** One Order, checked every few seconds until the server says it is paid, expired or failed. */
export function useTicketOrderQuery(orderId: string): UseQueryResult<TicketOrder, Error> {
  return useQuery<TicketOrder, Error>({
    queryKey: ticketingQueryKeys.order(orderId),
    queryFn: (): Promise<TicketOrder> => ticketingAPI.getOrder(orderId),
    enabled: orderId.length > 0,
    refetchInterval: (query): number | false =>
      query.state.data?.status === 'AWAITING_PAYMENT' || query.state.data === undefined ? ORDER_POLL_MS : false,
  });
}

/** Tickets the caller holds. */
export function useMyTicketsQuery(): UseQueryResult<HeldTicket[], Error> {
  const token: string | null = useAuthStore((state) => state.token);
  return useQuery<HeldTicket[], Error>({
    queryKey: ticketingQueryKeys.mine(),
    queryFn: ticketingAPI.myTickets,
    enabled: Boolean(token),
  });
}
