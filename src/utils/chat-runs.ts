import type { ChatMessage } from '@/types/chat.types';
import { getChatMessageDateSeparatorLabel } from '@/utils/chat-date-groups';

/** Messages from one sender this close together read as one run. */
export const CHAT_RUN_GAP_MS: number = 5 * 60 * 1_000;

/** Where a message sits inside its sender's run. */
export interface ChatMessageRun {
  /** The oldest message of the run: it carries the sender row in Event Chat. */
  firstOfRun: boolean;
  /** The newest message of the run: it carries the run's time and the Seen receipt. */
  lastOfRun: boolean;
}

function joinsRun(newer: ChatMessage, older: ChatMessage): boolean {
  const gap: number = new Date(newer.sentAt).getTime() - new Date(older.sentAt).getTime();
  return (
    newer.senderId === older.senderId &&
    Number.isFinite(gap) &&
    gap >= 0 &&
    gap <= CHAT_RUN_GAP_MS &&
    getChatMessageDateSeparatorLabel(newer, older) === null
  );
}

/**
 * Places a message in its sender's run. History is newest-first for the inverted list, so the older
 * neighbour is `index + 1`. A run breaks on a new sender, a gap over five minutes or a date separator.
 *
 * @param messages - Loaded history, newest first.
 * @param index - The message's index in `messages`.
 * @returns Whether it opens and whether it closes its run.
 * @example
 * const { firstOfRun, lastOfRun } = getChatMessageRun(messages, index);
 */
export function getChatMessageRun(messages: readonly ChatMessage[], index: number): ChatMessageRun {
  const message: ChatMessage | undefined = messages[index];
  if (!message) return { firstOfRun: true, lastOfRun: true };
  const older: ChatMessage | undefined = messages[index + 1];
  const newer: ChatMessage | undefined = messages[index - 1];
  return {
    firstOfRun: older === undefined || !joinsRun(message, older),
    lastOfRun: newer === undefined || !joinsRun(newer, message),
  };
}
