import type { SubmitFormAnswersInput } from './ganap.types';

/** Who pays the processing fee on a ticketed Ganap. */
export type TicketFeePayer = 'BUYER' | 'ORGANIZER';

/** A Ticket Type as a buyer sees it. Prices are in centavos. */
export interface BuyerTicketType {
  id: string;
  name: string;
  priceMinor: number;
  /** What the buyer pays for one ticket, fee included. */
  finalPriceMinor: number;
  remaining: number;
  salesStartAt: string | null;
  salesEndAt: string | null;
  onSale: boolean;
}

/** The ticket menu of one Ganap. */
export interface BuyerTicketTypes {
  /** The most tickets one Order may hold. */
  orderLimit: number;
  feePayer: TicketFeePayer;
  types: BuyerTicketType[];
}

/** How the buyer pays: a QR Ph code to scan, or a page to open. */
export type PayWith = { method: 'qrph'; qrCodeImage: string } | { method: 'redirect'; url: string };

export type TicketOrderStatus = 'AWAITING_PAYMENT' | 'PAID' | 'EXPIRED' | 'FAILED';

/** The buyer's own Order. Amounts are in centavos. */
export interface TicketOrder {
  id: string;
  ganapId: string;
  ticketTypeId: string;
  status: TicketOrderStatus;
  quantity: number;
  unitPriceMinor: number;
  feeMinor: number;
  totalMinor: number;
  feePayer: TicketFeePayer;
  holdExpiresAt: string;
  payWith: PayWith | null;
  paidAt: string | null;
  /** Whether the processing fee comes back on a refund. */
  feeRefundable: boolean;
  /** The server's sentence about the fee, shown after payment. */
  feeNote: string;
}

/** Body of `POST /ganaps/:id/ticket-orders`. */
export interface CreateTicketOrderInput {
  ticketTypeId: string;
  quantity: number;
  /** The registration form's answers, when the Ganap has a form the buyer has not answered yet. */
  answers?: SubmitFormAnswersInput['answers'];
}

/** A ticket the caller holds (`GET /me/tickets`). */
export interface HeldTicket {
  id: string;
  ganapId: string;
  ganapTitle: string;
  startDate: string;
  ticketTypeId: string;
  ticketTypeName: string;
  issuedOffline: boolean;
  /** Sent by a friend. */
  received: boolean;
  /** The buyer can still send it to a friend, once. */
  canSend: boolean;
  /** When it was scanned at the door. */
  usedAt: string | null;
  /** Refunded or voided; no longer valid. */
  voidedAt: string | null;
}

/** The holder's door-code secret, used to draw the rotating QR offline. */
export interface TicketCredential {
  ticketId: string;
  version: number;
  /** base64url HMAC key. Kept only in secure storage. */
  secret: string;
  periodSeconds: number;
  digits: number;
  algorithm: 'HMAC-SHA256';
  qrFormat: string;
}
