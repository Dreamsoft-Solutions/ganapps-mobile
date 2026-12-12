import axiosInstance from '../axios-instance';
import type {
  BuyerTicketTypes,
  CreateTicketOrderInput,
  HeldTicket,
  TicketCredential,
  TicketOrder,
  VenueLayout,
} from '@/types/ticketing.types';

/** Buying tickets for a ticketed Ganap. */
export const ticketingAPI = {
  /** The Ganap's ticket menu (public). */
  listTypes: (ganapId: string): Promise<BuyerTicketTypes> =>
    axiosInstance.get<BuyerTicketTypes>(`/ganaps/${ganapId}/ticket-types`).then((res) => res.data),

  /** The Ganap's 2D layout and its spots for sale (public, behind `feature_venue_layouts`). */
  layout: (ganapId: string): Promise<VenueLayout> =>
    axiosInstance.get<VenueLayout>(`/ganaps/${ganapId}/layout`).then((res) => res.data),

  /** Holds the tickets and opens a QR Ph checkout. The Order is paid only when the server says so. */
  createOrder: (ganapId: string, input: CreateTicketOrderInput): Promise<TicketOrder> =>
    axiosInstance.post<TicketOrder>(`/ganaps/${ganapId}/ticket-orders`, input).then((res) => res.data),

  /** The caller's own Order. */
  getOrder: (orderId: string): Promise<TicketOrder> =>
    axiosInstance.get<TicketOrder>(`/ticket-orders/${orderId}`).then((res) => res.data),

  /** Tickets the caller holds, bought or received. */
  myTickets: (): Promise<HeldTicket[]> => axiosInstance.get<HeldTicket[]>('/me/tickets').then((res) => res.data),

  /** The holder's door-code secret. Never cached by the server. */
  getCredential: (ticketId: string): Promise<TicketCredential> =>
    axiosInstance.get<TicketCredential>(`/tickets/${ticketId}/credential`).then((res) => res.data),

  /** Sends an extra ticket to a friend, once. The sender's QR stops working. */
  sendTicket: (ticketId: string, friendUserId: string): Promise<HeldTicket> =>
    axiosInstance.post<HeldTicket>(`/tickets/${ticketId}/send`, { friendUserId }).then((res) => res.data),
};
