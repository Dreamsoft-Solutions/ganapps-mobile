import axiosInstance from '../axios-instance';
import type { BuyerTicketTypes, CreateTicketOrderInput, TicketOrder } from '@/types/ticketing.types';

/** Buying tickets for a ticketed Ganap. */
export const ticketingAPI = {
  /** The Ganap's ticket menu (public). */
  listTypes: (ganapId: string): Promise<BuyerTicketTypes> =>
    axiosInstance.get<BuyerTicketTypes>(`/ganaps/${ganapId}/ticket-types`).then((res) => res.data),

  /** Holds the tickets and opens a QR Ph checkout. The Order is paid only when the server says so. */
  createOrder: (ganapId: string, input: CreateTicketOrderInput): Promise<TicketOrder> =>
    axiosInstance.post<TicketOrder>(`/ganaps/${ganapId}/ticket-orders`, input).then((res) => res.data),

  /** The caller's own Order. */
  getOrder: (orderId: string): Promise<TicketOrder> =>
    axiosInstance.get<TicketOrder>(`/ticket-orders/${orderId}`).then((res) => res.data),
};
