import type { ChatConversationSummary, ChatMessage, ChatReadOnlyReason, EventChatSummary } from '@/types/chat.types';
import { isHappeningNow } from '@/utils/event-sections';

/**
 * Creates one client-generated message identifier for text or image sends.
 *
 * @returns A UUID when available, otherwise a bounded mobile identifier
 */
export function createChatClientMessageId(): string {
  const cryptoObject: Crypto | undefined = typeof globalThis.crypto === 'object' ? globalThis.crypto : undefined;
  if (cryptoObject && typeof cryptoObject.randomUUID === 'function') return cryptoObject.randomUUID();
  return `mobile-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`.slice(0, 100);
}

/** Error fields added by the mobile API error normalizer. */
export interface ChatNormalizedError extends Error {
  status?: number;
  errorCode?: string;
}

/** Narrows an Error to the optional normalized API fields used by chat. */
export function asChatError(error: Error): ChatNormalizedError {
  return error as ChatNormalizedError;
}

/**
 * Returns whether an error means the server denied or removed chat access.
 *
 * A forbidden response is an authoritative access result, not a transient
 * network failure and therefore must not receive an automatic retry.
 *
 * @param error - Query or mutation error
 * @returns True for HTTP 403 or the normalized FORBIDDEN code
 */
export function isChatForbidden(error: Error | null | undefined): boolean {
  if (!error) return false;
  const normalized: ChatNormalizedError = asChatError(error);
  return (
    normalized.status === 403 ||
    normalized.errorCode === 'FORBIDDEN' ||
    normalized.errorCode === 'DIRECT_ACCESS_FORBIDDEN'
  );
}

/**
 * Returns whether the platform-wide chat feature flags are off.
 *
 * Current servers send errorCode FEATURE_DISABLED with a readable message. Older
 * servers sent errorCode FORBIDDEN with `Feature "<key>" is currently disabled`,
 * which parseApiError rewrites to `The <label> feature is currently disabled.`
 * Every form matches.
 *
 * @param error - Query or mutation error
 * @returns True when chat is turned off for everyone
 */
export function isChatFeatureDisabled(error: Error | null | undefined): boolean {
  if (!error) return false;
  const normalized: ChatNormalizedError = asChatError(error);
  return (
    normalized.errorCode === 'FEATURE_DISABLED' ||
    (normalized.status === 403 && / feature is currently disabled\.$/.test(normalized.message))
  );
}

/**
 * Returns whether a send or reaction was rejected because the organizer turned chat off.
 *
 * @param error - Mutation error
 * @returns True for the CHAT_DISABLED error code
 */
export function isChatDisabledError(error: Error | null | undefined): boolean {
  return !!error && asChatError(error).errorCode === 'CHAT_DISABLED';
}

/**
 * Returns the one-line explanation for a read-only Event Chat.
 *
 * @param reason - Server read-only reason, if any
 * @returns User-facing copy for the reason, or the generic read-only line
 */
export function chatReadOnlyMessage(reason: ChatReadOnlyReason | null | undefined): string {
  switch (reason) {
    case 'CHAT_DISABLED':
      return 'The organizer turned off chat for this event. You can still read past messages.';
    case 'EVENT_ENDED':
      return 'This event has ended, so chat is read-only.';
    case 'MODERATION_UNAVAILABLE':
      return 'Chat is paused right now. You can still read past messages.';
    case 'BUSINESS_ONLY':
      return 'Only the organizers can post in this chat.';
    default:
      return 'You can read this chat, but you cannot send messages.';
  }
}

/**
 * Returns whether an error has no server status and therefore likely never
 * reached the API.
 *
 * @param error - Mutation error
 * @returns True for transport/setup failures
 */
export function isChatNetworkError(error: Error): boolean {
  return asChatError(error).status === undefined;
}

/**
 * Compares complete messages in the server's `(sentAt, id)` order.
 *
 * @param a - First message
 * @param b - Second message
 * @returns Positive when `a` is newer, negative when `b` is newer, or zero when equal
 */
export function compareChatMessages(a: ChatMessage, b: ChatMessage): number {
  return compareChatMessagePositions(a, b);
}

/**
 * Compares two message-like positions without requiring the full message payload.
 *
 * Summary projections and canonical messages share the same `(sentAt, id)` order,
 * so this keeps live summary patches from regressing when socket events arrive
 * out of order.
 *
 * @param a - First message position
 * @param b - Second message position
 * @returns Positive when `a` is newer, negative when `b` is newer, or zero when equal
 */
export function compareChatMessagePositions(
  a: Pick<ChatMessage, 'id' | 'sentAt'>,
  b: Pick<ChatMessage, 'id' | 'sentAt'>,
): number {
  const sentAtComparison: number = a.sentAt === b.sentAt ? 0 : a.sentAt > b.sentAt ? 1 : -1;
  return sentAtComparison !== 0 ? sentAtComparison : a.id === b.id ? 0 : a.id > b.id ? 1 : -1;
}

/**
 * Inserts or replaces a canonical message while preserving newest-first order.
 *
 * @param messages - Existing server or socket messages
 * @param incoming - Canonical message to reconcile
 * @returns De-duplicated newest-first messages
 */
export function upsertChatMessage(messages: ChatMessage[], incoming: ChatMessage): ChatMessage[] {
  const withoutIncoming: ChatMessage[] = messages.filter((message: ChatMessage): boolean => message.id !== incoming.id);
  return [incoming, ...withoutIncoming].sort((a: ChatMessage, b: ChatMessage): number => -compareChatMessages(a, b));
}

/** Returns the greatest loaded message by `(sentAt, id)`, or null when empty. */
export function greatestChatMessage(messages: ChatMessage[]): ChatMessage | null {
  return messages.reduce<ChatMessage | null>((greatest, message) => {
    if (!greatest || compareChatMessages(message, greatest) > 0) return message;
    return greatest;
  }, null);
}

/**
 * Returns the server-safe preview copy for any supported message type.
 *
 * @param message - Canonical message to summarize
 * @returns Text content or the fixed image/tombstone preview
 */
export function getChatMessagePreview(message: ChatMessage): string {
  if (message.type === 'IMAGE') return 'Photo';
  if (message.type === 'UNSENT') return 'Message unsent';
  return message.content ?? '';
}

/**
 * How long ago a chat message came, in a few characters: `now`, `5m`, `3h`, `2d`.
 *
 * @param sentAt - When the message was sent.
 * @param now - The current time.
 * @returns The short distance, or an empty string for an unreadable date.
 * @example
 * formatChatAgo('2026-12-01T09:00:00Z', new Date('2026-12-01T12:00:00Z')); // '3h'
 */
export function formatChatAgo(sentAt: string, now: Date): string {
  const minutes: number = Math.floor((now.getTime() - new Date(sentAt).getTime()) / 60000);
  if (Number.isNaN(minutes)) return '';
  if (minutes < 1) return 'now';
  if (minutes < 60) return `${minutes}m`;
  if (minutes < 60 * 24) return `${Math.floor(minutes / 60)}h`;
  return `${Math.floor(minutes / (60 * 24))}d`;
}

/**
 * Whether an event chat's Ganap is running now. `false` when the server sent no dates.
 *
 * @param summary - The event chat.
 * @param now - The current time.
 * @returns `true` between its start and end.
 * @example
 * isEventChatLive(summary, new Date());
 */
export function isEventChatLive(summary: EventChatSummary, now: Date): boolean {
  return summary.startDate ? isHappeningNow({ startDate: summary.startDate, endDate: summary.endDate }, now) : false;
}

/**
 * The last message as a chat list previews it.
 *
 * @param summary - An event or direct chat.
 * @returns The preview text, `Photo`, `Message unsent` or `No messages yet`.
 * @example
 * summaryPreview(summary); // 'Doors open at 5'
 */
export function summaryPreview(summary: ChatConversationSummary): string {
  if (!summary.lastMessage) return 'No messages yet';
  if (summary.lastMessage.type === 'IMAGE') return 'Photo';
  if (summary.lastMessage.type === 'UNSENT') return 'Message unsent';
  return summary.lastMessage.preview;
}
