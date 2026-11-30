import { type InfiniteData, onlineManager, useQueryClient } from '@tanstack/react-query';
import * as ImagePicker from 'expo-image-picker';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, type AppStateStatus, type NativeEventSubscription } from 'react-native';
import { BLOCKED_USERS_PAGE_SIZE, moderationAPI } from '@/api/endpoints/moderation';
import {
  type MarkDirectReadVariables,
  useMarkDirectReadMutation,
  useSendDirectImageByFriendMutation,
  useSendDirectImageMutation,
  useSendDirectMessageByFriendMutation,
  useSendDirectMessageMutation,
} from '@/hooks/mutations/useDirectChatMutation';
import {
  type ChatPageParam,
  chatQueryKeys,
  upsertChatMessagePages,
  useDirectChatMessagesQuery,
} from '@/hooks/queries/useChatQuery';
import { type ModerationPageParam, moderationQueryKeys } from '@/hooks/queries/useModerationQuery';
import {
  type ChatConnectionState,
  type ChatSocketEvent,
  type ChatSocketModerationEvent,
  chatSocketClient,
} from '@/services/chat-socket.service';
import { useAuthStore } from '@/store/auth.store';
import type { ChatImageDraft, ChatImageQuietRetry, ChatMessage, ChatMessagesPage } from '@/types/chat.types';
import type {
  ChatConversationSummary,
  ChatConversationSummaryPage,
  DirectChatFriendSummary,
  DirectChatReadResult,
  DirectChatSession,
} from '@/types/direct-chat.types';
import type { BlockedUsersPage } from '@/types/moderation.types';
import {
  compareChatMessagePositions,
  compareChatMessages,
  createChatClientMessageId,
  getChatMessagePreview,
  greatestChatMessage,
  isChatForbidden,
  isChatNetworkError,
} from '@/utils/chat';
import { markMessageUnsent, patchMessageInPages } from '@/utils/chat-engagement';
import {
  CHAT_IMAGE_PICKER_OPTIONS,
  CHAT_IMAGE_RESEND_CHECK_TIMEOUT_MS,
  CHAT_IMAGE_SEND_PERMISSION_WAIT_MS,
  canSubmitChatImageDraft,
  getChatImagePrecheckError,
  isChatImageMessageIdReused,
  isChatImageMessageInPages,
  isChatImageMessageInConversation,
  normalizeChatImageError,
  planChatImageQuietRetry,
  resolveWithin,
  toChatImageAsset,
  updateChatImageDraftAfterFailure,
} from '@/utils/chat-image';
import { isUserBlocked } from '@/utils/moderation';
import { prepareUploadPhoto } from '@/utils/photo-upload';

/** A quiet photo retry and the Direct Chat it belongs to, so it is never sent after the user changes chats. */
type ChatQuietRetry = ChatImageQuietRetry & { target: string };

/** A failed in-memory Direct send that can be retried with the same client id. */
export interface DirectFailedDraft {
  clientMessageId: string;
  content: string;
  error: Error;
  target: { type: 'friend'; id: string } | { type: 'conversation'; id: string };
}

/** Options for a selected Direct Chat, including server-owned capabilities. */
export interface UseDirectChatOptions {
  conversationId?: string;
  friendUserId?: string;
  friend?: DirectChatFriendSummary | null;
  canRead?: boolean;
  canSend?: boolean;
  latestOutgoingSeenAt?: string | null;
  enabled?: boolean;
  focused?: boolean;
}

/** Public aggregate returned by {@link useDirectChat}. */
export interface UseDirectChatResult {
  session: DirectChatSession | null;
  friend: DirectChatFriendSummary | null;
  conversationId: string | null;
  canRead: boolean;
  canSend: boolean;
  latestOutgoingSeenAt: string | null;
  messages: ChatMessage[];
  hasNextPage: boolean;
  isFetchingNextPage: boolean;
  loadMore: () => Promise<void>;
  fetchNextPage: () => Promise<void>;
  isLoading: boolean;
  error: Error | null;
  refetch: () => Promise<void>;
  isSending: boolean;
  isMarkingRead: boolean;
  failedDrafts: DirectFailedDraft[];
  sendMessage: (content: string) => Promise<void>;
  send: (content: string) => Promise<void>;
  retryDraft: (clientMessageId: string) => Promise<void>;
  discardDraft: (clientMessageId: string) => void;
  imageDraft: ChatImageDraft | null;
  isPreparingImage: boolean;
  imagePickerError: Error | null;
  imageRetryAfterSeconds: number | null;
  pickImage: () => Promise<void>;
  removeImage: () => void;
  sendImage: () => Promise<void>;
  retryImage: () => Promise<void>;
  refreshImage: (messageId: string) => Promise<void>;
  connectionState: ChatConnectionState;
  accessLost: boolean;
  accessRevoked: boolean;
  isReadOnly: boolean;
}

function removeMessageFromPages(
  data: InfiniteData<ChatMessagesPage, ChatPageParam> | undefined,
  messageId: string,
): InfiniteData<ChatMessagesPage, ChatPageParam> | undefined {
  if (!data) return data;
  return {
    ...data,
    pages: data.pages.map(
      (page: ChatMessagesPage): ChatMessagesPage => ({
        ...page,
        items: page.items.filter((message: ChatMessage): boolean => message.id !== messageId),
      }),
    ),
  };
}

function patchSummaryForMessage(
  data: InfiniteData<ChatConversationSummaryPage, ChatPageParam> | undefined,
  message: ChatMessage,
  incrementUnread: boolean,
): InfiniteData<ChatConversationSummaryPage, ChatPageParam> | undefined {
  if (!data) return data;
  return {
    ...data,
    pages: data.pages.map(
      (page: ChatConversationSummaryPage): ChatConversationSummaryPage => ({
        ...page,
        items: page.items.map((summary: ChatConversationSummary): ChatConversationSummary => {
          if (summary.type !== 'DIRECT' || summary.conversationId !== message.conversationId) return summary;
          if (summary.lastMessage && compareChatMessagePositions(message, summary.lastMessage) <= 0) return summary;
          return {
            ...summary,
            lastMessage: {
              id: message.id,
              type: message.type,
              preview: getChatMessagePreview(message),
              sentAt: message.sentAt,
            },
            unreadCount: incrementUnread ? summary.unreadCount + 1 : summary.unreadCount,
            updatedAt: message.sentAt,
          };
        }),
      }),
    ),
  };
}

function patchSummarySeenAt(
  data: InfiniteData<ChatConversationSummaryPage, ChatPageParam> | undefined,
  conversationId: string,
  seenAt: string,
): InfiniteData<ChatConversationSummaryPage, ChatPageParam> | undefined {
  if (!data) return data;
  return {
    ...data,
    pages: data.pages.map(
      (page: ChatConversationSummaryPage): ChatConversationSummaryPage => ({
        ...page,
        items: page.items.map((summary: ChatConversationSummary): ChatConversationSummary => {
          if (summary.type !== 'DIRECT' || summary.conversationId !== conversationId) return summary;
          const previous: string | null = summary.latestOutgoingSeenAt;
          if (previous && new Date(previous).getTime() >= new Date(seenAt).getTime()) return summary;
          return { ...summary, latestOutgoingSeenAt: seenAt };
        }),
      }),
    ),
  };
}

function isMessageAtOrBefore(first: ChatMessage, second: ChatMessage): boolean {
  return compareChatMessages(first, second) <= 0;
}

function latestOutgoingMessage(messages: ChatMessage[], userId: string | null): ChatMessage | null {
  if (!userId) return null;
  return messages.reduce<ChatMessage | null>((latest, message): ChatMessage | null => {
    if (message.senderId !== userId) return latest;
    return latest === null || compareChatMessages(message, latest) > 0 ? message : latest;
  }, null);
}

function getSeenTimestamp(receipt: { seenAt?: string; readAt?: string }): string | null {
  return receipt.seenAt ?? receipt.readAt ?? null;
}

/**
 * Aggregates Direct history, lazy first-send creation, the shared socket, and
 * foreground-only Seen state for one selected Direct thread.
 *
 * The aggregate never creates a Direct summary row. A first-send response only
 * supplies the canonical conversation id; the server-owned summary query is
 * invalidated so the row appears on its next response.
 *
 * A photo whose send fails while the app is away keeps its sending state and is
 * resent quietly once the app is active again (see `planChatImageQuietRetry`);
 * a photo whose message reaches the conversation clears from the composer.
 *
 * @param options - Selected conversation/friend, capabilities, and focus state
 * @returns Direct Chat state and actions
 */
// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: Direct Chat owns explicit lazy-send, image, socket, access, and Seen transitions.
export function useDirectChat(options: UseDirectChatOptions = {}): UseDirectChatResult {
  const queryClient = useQueryClient();
  const currentUserId: string | null = useAuthStore((state) => state.user?.id ?? null);
  const enabled: boolean = options.enabled ?? true;
  const focused: boolean = options.focused ?? false;
  const [createdConversation, setCreatedConversation] = useState<{
    conversationId: string;
    friendUserId: string;
  } | null>(null);
  const [accessRevoked, setAccessRevoked] = useState<boolean>(false);
  const [latestOutgoingSeenAt, setLatestOutgoingSeenAt] = useState<string | null>(options.latestOutgoingSeenAt ?? null);
  const [failedDraftMap, setFailedDraftMap] = useState<Record<string, DirectFailedDraft>>({});
  const [imageDraft, setImageDraft] = useState<import('@/types/chat.types').ChatImageDraft | null>(null);
  const [isPreparingImage, setIsPreparingImage] = useState<boolean>(false);
  const [imagePickerError, setImagePickerError] = useState<Error | null>(null);
  const [imageRetryClock, setImageRetryClock] = useState<number>(Date.now());
  const [appState, setAppState] = useState<AppStateStatus>(AppState.currentState);
  const [quietImageRetry, setQuietImageRetry] = useState<ChatQuietRetry | null>(null);
  const [connectionState, setConnectionState] = useState<ChatConnectionState>(chatSocketClient.getConnectionState());
  const inFlightIds = useRef<Set<string>>(new Set<string>());
  const inFlightImageIds = useRef<Set<string>>(new Set<string>());
  const imageSendsAway = useRef<Set<string>>(new Set<string>());
  const appActiveSince = useRef<number>(Date.now());
  const imagePreparationInFlight = useRef<boolean>(false);
  const readCursor = useRef<ChatMessage | null>(null);
  const pendingReadCursor = useRef<ChatMessage | null>(null);
  const previousConnectionState = useRef<ChatConnectionState>(connectionState);

  const friendUserId: string = options.friendUserId ?? '';
  const createdConversationId: string | null =
    createdConversation?.friendUserId === friendUserId ? createdConversation.conversationId : null;
  const conversationId: string = options.conversationId ?? createdConversationId ?? '';
  const target: string = friendUserId ? `friend:${friendUserId}` : `conversation:${options.conversationId ?? ''}`;
  const previousTarget = useRef<string>(target);
  const hasCreatedConversation: boolean = !options.conversationId && createdConversationId !== null;
  const canRead: boolean = options.canRead === true || hasCreatedConversation;
  const canSend: boolean = options.canSend === true || hasCreatedConversation;
  const messagesQuery = useDirectChatMessagesQuery(conversationId, enabled && canRead && !accessRevoked);
  const accessLost: boolean =
    accessRevoked || (Boolean(conversationId) && !canRead) || isChatForbidden(messagesQuery.error);
  const messagesRef = useRef<ChatMessage[]>(messagesQuery.messages);
  messagesRef.current = messagesQuery.messages;
  const sendByFriendMutation = useSendDirectMessageByFriendMutation();
  const sendMutation = useSendDirectMessageMutation();
  const sendImageByFriendMutation = useSendDirectImageByFriendMutation();
  const sendImageMutation = useSendDirectImageMutation();
  const readMutation = useMarkDirectReadMutation();

  const refreshBlocksBeforeJoin = useCallback(async (): Promise<void> => {
    const page: BlockedUsersPage = await moderationAPI.listBlocks({ limit: BLOCKED_USERS_PAGE_SIZE });
    queryClient.setQueryData<InfiniteData<BlockedUsersPage, ModerationPageParam>>(
      moderationQueryKeys.blocks(),
      (): InfiniteData<BlockedUsersPage, ModerationPageParam> => ({
        pages: [page],
        pageParams: [undefined],
      }),
    );
  }, [queryClient]);

  useEffect((): (() => void) => chatSocketClient.setBeforeJoin(refreshBlocksBeforeJoin), [refreshBlocksBeforeJoin]);

  useEffect((): void => {
    const targetChanged: boolean = target !== previousTarget.current;
    if (createdConversation && (targetChanged || options.conversationId)) setCreatedConversation(null);
    if (!targetChanged) return;
    previousTarget.current = target;
    setAccessRevoked(false);
    setLatestOutgoingSeenAt(options.latestOutgoingSeenAt ?? null);
    setFailedDraftMap({});
    setImageDraft(null);
    setImagePickerError(null);
    setQuietImageRetry(null);
    readCursor.current = null;
    pendingReadCursor.current = null;
  }, [createdConversation, options.conversationId, options.latestOutgoingSeenAt, target]);

  useEffect((): void => {
    setLatestOutgoingSeenAt(options.latestOutgoingSeenAt ?? null);
  }, [options.latestOutgoingSeenAt]);

  useEffect((): (() => void) => {
    return chatSocketClient.onConnectionStateChange((nextState: ChatConnectionState): void => {
      setConnectionState(nextState);
    });
  }, []);

  const handleModerationEvent = useCallback(
    (moderationEvent: ChatSocketModerationEvent): void => {
      if (!conversationId || moderationEvent.event.conversationId !== conversationId) return;
      if (moderationEvent.type === 'message-hidden') {
        queryClient.setQueryData<InfiniteData<ChatMessagesPage, ChatPageParam>>(
          chatQueryKeys.directMessages(conversationId),
          (data: InfiniteData<ChatMessagesPage, ChatPageParam> | undefined) =>
            removeMessageFromPages(data, moderationEvent.event.messageId),
        );
        void queryClient.invalidateQueries({ queryKey: chatQueryKeys.directMessages(conversationId) });
        void queryClient.invalidateQueries({ queryKey: chatQueryKeys.directSummaries() });
        void queryClient.invalidateQueries({ queryKey: chatQueryKeys.summaries() });
        return;
      }
      setAccessRevoked(true);
      chatSocketClient.leaveConversation(conversationId);
      queryClient.removeQueries({ queryKey: chatQueryKeys.directMessages(conversationId), exact: true });
      void queryClient.invalidateQueries({ queryKey: chatQueryKeys.directSummaries() });
      void queryClient.invalidateQueries({ queryKey: chatQueryKeys.summaries() });
    },
    [conversationId, queryClient],
  );

  useEffect((): (() => void) => chatSocketClient.onModerationEvent(handleModerationEvent), [handleModerationEvent]);

  useEffect((): (() => void) | undefined => {
    if (!conversationId || !canRead || accessLost || !enabled) return undefined;
    function handleMessage(event: Extract<ChatSocketEvent, { type: 'message' }>): void {
      const incoming: ChatMessage = event.message;
      if (incoming.conversationId !== conversationId || isUserBlocked(queryClient, incoming.senderId)) return;
      queryClient.setQueryData<InfiniteData<ChatMessagesPage, ChatPageParam>>(
        chatQueryKeys.directMessages(conversationId),
        (data: InfiniteData<ChatMessagesPage, ChatPageParam> | undefined) => upsertChatMessagePages(data, incoming),
      );
      queryClient.setQueryData<InfiniteData<ChatConversationSummaryPage, ChatPageParam>>(
        chatQueryKeys.directSummaries(),
        (data: InfiniteData<ChatConversationSummaryPage, ChatPageParam> | undefined) =>
          patchSummaryForMessage(data, incoming, currentUserId !== incoming.senderId && !focused),
      );
      void queryClient.invalidateQueries({ queryKey: chatQueryKeys.directSummaries() });
      void queryClient.invalidateQueries({ queryKey: chatQueryKeys.summaries() });
      return;
    }

    function handleReaction(event: Extract<ChatSocketEvent, { type: 'message-reaction' }>): void {
      const reaction = event.event;
      if (reaction.conversationId !== conversationId) return;
      queryClient.setQueryData<InfiniteData<ChatMessagesPage, ChatPageParam>>(
        chatQueryKeys.directMessages(conversationId),
        (data: InfiniteData<ChatMessagesPage, ChatPageParam> | undefined) =>
          patchMessageInPages(
            data,
            conversationId,
            reaction.messageId,
            (message: ChatMessage): ChatMessage => ({
              ...message,
              reactionSummary: {
                total: reaction.counts.reduce((total: number, entry): number => total + entry.count, 0),
                counts: reaction.counts,
                myReaction: reaction.myReaction,
              },
            }),
          ),
      );
      return;
    }

    function handleUnsent(event: Extract<ChatSocketEvent, { type: 'message-unsent' }>): void {
      if (event.event.conversationId !== conversationId) return;
      queryClient.setQueryData<InfiniteData<ChatMessagesPage, ChatPageParam>>(
        chatQueryKeys.directMessages(conversationId),
        (data: InfiniteData<ChatMessagesPage, ChatPageParam> | undefined) => markMessageUnsent(data, event.event),
      );
      void queryClient.invalidateQueries({ queryKey: chatQueryKeys.directSummaries() });
      void queryClient.invalidateQueries({ queryKey: chatQueryKeys.summaries() });
      return;
    }

    function handleRead(event: Extract<ChatSocketEvent, { type: 'read' }>): void {
      if (event.receipt.userId === currentUserId) return;
      const seenAt: string | null = getSeenTimestamp(event.receipt);
      const messages: ChatMessage[] = messagesRef.current;
      const through: ChatMessage | undefined = messages.find(
        (message: ChatMessage): boolean => message.id === event.receipt.throughMessageId,
      );
      const latestOutgoing: ChatMessage | null = latestOutgoingMessage(messages, currentUserId);
      if (seenAt && through && latestOutgoing && isMessageAtOrBefore(latestOutgoing, through)) {
        setLatestOutgoingSeenAt((current: string | null): string => {
          if (!current || new Date(seenAt).getTime() > new Date(current).getTime()) return seenAt;
          return current;
        });
        queryClient.setQueryData<InfiniteData<ChatConversationSummaryPage, ChatPageParam>>(
          chatQueryKeys.directSummaries(),
          (data: InfiniteData<ChatConversationSummaryPage, ChatPageParam> | undefined) =>
            patchSummarySeenAt(data, conversationId, seenAt),
        );
        void queryClient.invalidateQueries({ queryKey: chatQueryKeys.summaries() });
      }
    }

    const unsubscribe: () => void = chatSocketClient.subscribeDirect(conversationId, (event: ChatSocketEvent): void => {
      if (event.type === 'message') {
        handleMessage(event);
        return;
      }
      if (event.type === 'message-reaction') {
        handleReaction(event);
        return;
      }
      if (event.type === 'message-unsent') {
        handleUnsent(event);
        return;
      }
      if (event.type === 'read') handleRead(event);
    });
    chatSocketClient.setDirectFocus(conversationId, focused);
    return (): void => {
      chatSocketClient.setDirectFocus(conversationId, false);
      unsubscribe();
    };
  }, [accessLost, canRead, conversationId, currentUserId, enabled, focused, queryClient]);

  useEffect((): void => {
    const previous: ChatConnectionState = previousConnectionState.current;
    previousConnectionState.current = connectionState;
    if (connectionState !== 'connected' || previous === 'connected' || !conversationId || !canRead || accessLost)
      return;
    void messagesQuery.refetch();
  }, [accessLost, canRead, connectionState, conversationId, messagesQuery.refetch]);

  useEffect((): void => {
    if (!focused || !conversationId || !canRead || !canSend || accessLost || !messagesQuery.isSuccess) return;
    const newest: ChatMessage | null = greatestChatMessage(messagesQuery.messages);
    if (!newest || (readCursor.current && compareChatMessages(newest, readCursor.current) <= 0)) return;
    if (pendingReadCursor.current || readMutation.isPending) return;
    pendingReadCursor.current = newest;
    const variables: MarkDirectReadVariables = { conversationId, throughMessageId: newest.id };
    void readMutation
      .mutateAsync(variables)
      .then((result: DirectChatReadResult): void => {
        if (pendingReadCursor.current?.id === newest.id) {
          readCursor.current = newest;
          pendingReadCursor.current = null;
        }
        void result;
      })
      .catch((): void => {
        if (pendingReadCursor.current?.id === newest.id) pendingReadCursor.current = null;
      });
  }, [
    accessLost,
    canRead,
    canSend,
    conversationId,
    focused,
    messagesQuery.isSuccess,
    messagesQuery.messages,
    readMutation,
  ]);

  useEffect((): (() => void) | undefined => {
    const retryAfterUntil: number | undefined = imageDraft?.retryAfterUntil;
    if (!retryAfterUntil || retryAfterUntil <= Date.now()) return;
    const timer: ReturnType<typeof setInterval> = setInterval((): void => {
      setImageRetryClock(Date.now());
      if (Date.now() >= retryAfterUntil) clearInterval(timer);
    }, 250);
    return (): void => clearInterval(timer);
  }, [imageDraft?.retryAfterUntil]);

  useEffect((): (() => void) => {
    const subscription: NativeEventSubscription = AppState.addEventListener(
      'change',
      (nextState: AppStateStatus): void => {
        if (nextState === 'active') appActiveSince.current = Date.now();
        else for (const clientMessageId of inFlightImageIds.current) imageSendsAway.current.add(clientMessageId);
        setAppState(nextState);
      },
    );
    return (): void => subscription.remove();
  }, []);

  useEffect((): void => {
    const clientMessageId: string | undefined = imageDraft?.clientMessageId;
    if (!clientMessageId || !isChatImageMessageInConversation(clientMessageId, messagesQuery.messages)) return;
    setImageDraft((current: ChatImageDraft | null): ChatImageDraft | null =>
      current?.clientMessageId === clientMessageId ? null : current,
    );
  }, [imageDraft?.clientMessageId, messagesQuery.messages]);

  const saveFailedDraft = useCallback(
    (
      variables: Pick<DirectFailedDraft, 'clientMessageId' | 'content'>,
      target: DirectFailedDraft['target'],
      error: unknown,
    ): void => {
      if (!(error instanceof Error) || !isChatNetworkError(error)) return;
      setFailedDraftMap(
        (current: Record<string, DirectFailedDraft>): Record<string, DirectFailedDraft> => ({
          ...current,
          [variables.clientMessageId]: {
            clientMessageId: variables.clientMessageId,
            content: variables.content,
            error,
            target,
          },
        }),
      );
    },
    [],
  );

  const clearFailedDraft = useCallback((clientMessageId: string): void => {
    setFailedDraftMap((current: Record<string, DirectFailedDraft>): Record<string, DirectFailedDraft> => {
      if (!(clientMessageId in current)) return current;
      const next: Record<string, DirectFailedDraft> = { ...current };
      delete next[clientMessageId];
      return next;
    });
  }, []);

  const rememberConversation = useCallback(
    (message: ChatMessage): void => {
      if (!conversationId && message.conversationId && previousTarget.current === target) {
        setCreatedConversation({ conversationId: message.conversationId, friendUserId });
      }
    },
    [conversationId, friendUserId, target],
  );

  const submitMessage = useCallback(
    async (
      content: string,
      clientMessageId: string = createChatClientMessageId(),
      targetOverride?: DirectFailedDraft['target'],
    ): Promise<void> => {
      if (!canSend || accessLost || inFlightIds.current.has(clientMessageId)) return;
      const target: DirectFailedDraft['target'] =
        targetOverride ??
        (conversationId ? { type: 'conversation', id: conversationId } : { type: 'friend', id: friendUserId });
      if (!target.id) return;
      inFlightIds.current.add(clientMessageId);
      try {
        const result: ChatMessage =
          target.type === 'conversation'
            ? await sendMutation.mutateAsync({ conversationId: target.id, clientMessageId, content })
            : await sendByFriendMutation.mutateAsync({ friendUserId: target.id, clientMessageId, content });
        rememberConversation(result);
        clearFailedDraft(clientMessageId);
      } catch (error) {
        saveFailedDraft({ clientMessageId, content }, target, error);
      } finally {
        inFlightIds.current.delete(clientMessageId);
      }
    },
    [
      accessLost,
      canSend,
      clearFailedDraft,
      conversationId,
      friendUserId,
      rememberConversation,
      saveFailedDraft,
      sendByFriendMutation,
      sendMutation,
    ],
  );

  const sendMessage = useCallback(
    async (content: string): Promise<void> => {
      const trimmed: string = content.trim();
      if (!trimmed) return;
      await submitMessage(trimmed);
    },
    [submitMessage],
  );

  const retryDraft = useCallback(
    async (clientMessageId: string): Promise<void> => {
      const draft: DirectFailedDraft | undefined = failedDraftMap[clientMessageId];
      if (!draft) return;
      await submitMessage(draft.content, draft.clientMessageId, draft.target);
    },
    [failedDraftMap, submitMessage],
  );

  const discardDraft = useCallback(
    (clientMessageId: string): void => clearFailedDraft(clientMessageId),
    [clearFailedDraft],
  );

  const pickImage = useCallback(async (): Promise<void> => {
    if (
      !canSend ||
      accessLost ||
      imageDraft ||
      imagePreparationInFlight.current ||
      sendImageMutation.isPending ||
      sendImageByFriendMutation.isPending
    ) {
      return;
    }
    imagePreparationInFlight.current = true;
    setIsPreparingImage(true);
    setImagePickerError(null);
    try {
      const result: ImagePicker.ImagePickerResult =
        await ImagePicker.launchImageLibraryAsync(CHAT_IMAGE_PICKER_OPTIONS);
      if (result.canceled || result.assets.length === 0) return;
      const selected: ImagePicker.ImagePickerAsset = await prepareUploadPhoto(result.assets[0]);
      const precheckError: string | null = getChatImagePrecheckError(selected);
      if (precheckError) {
        setImagePickerError(new Error(precheckError));
        return;
      }
      setImageDraft({
        clientMessageId: createChatClientMessageId(),
        asset: toChatImageAsset(selected),
        status: 'ready',
      });
    } catch {
      setImagePickerError(new Error('Could not use this photo. Choose another photo or try again.'));
    } finally {
      imagePreparationInFlight.current = false;
      setIsPreparingImage(false);
    }
  }, [accessLost, canSend, imageDraft, sendImageByFriendMutation.isPending, sendImageMutation.isPending]);

  const removeImage = useCallback((): void => {
    if (imageDraft?.status === 'checking') return;
    setImageDraft(null);
    setImagePickerError(null);
  }, [imageDraft?.status]);

  const clearImageDraft = useCallback((clientMessageId: string): void => {
    setImageDraft((current): import('@/types/chat.types').ChatImageDraft | null =>
      current?.clientMessageId === clientMessageId ? null : current,
    );
  }, []);

  const reconcileReusedImage = useCallback(
    async (clientMessageId: string): Promise<void> => {
      const refreshed = conversationId ? await messagesQuery.refetch().catch((): null => null) : null;
      const arrived: boolean = isChatImageMessageInPages(clientMessageId, refreshed?.data?.pages);
      clearImageDraft(clientMessageId);
      if (!arrived) setImagePickerError(new Error('This image could not be sent. Choose it again.'));
    },
    [clearImageDraft, conversationId, messagesQuery.refetch],
  );

  const submitImage = useCallback(
    async (draft: ChatImageDraft, retry: ChatImageQuietRetry | null = null): Promise<void> => {
      if (!canSubmitChatImageDraft(draft, canSend, accessLost, inFlightImageIds.current)) return;
      inFlightImageIds.current.add(draft.clientMessageId);
      setImageDraft((current): import('@/types/chat.types').ChatImageDraft | null =>
        current?.clientMessageId === draft.clientMessageId
          ? { ...current, status: 'checking', error: undefined, retryAfterUntil: undefined }
          : current,
      );
      const sendTarget: DirectFailedDraft['target'] = conversationId
        ? { type: 'conversation', id: conversationId }
        : { type: 'friend', id: friendUserId };
      try {
        const result: ChatMessage =
          sendTarget.type === 'conversation'
            ? await sendImageMutation.mutateAsync({
                conversationId: sendTarget.id,
                clientMessageId: draft.clientMessageId,
                file: draft.asset,
              })
            : await sendImageByFriendMutation.mutateAsync({
                friendUserId: sendTarget.id,
                clientMessageId: draft.clientMessageId,
                file: draft.asset,
              });
        rememberConversation(result);
        clearImageDraft(draft.clientMessageId);
        setImagePickerError(null);
      } catch (caughtError: unknown) {
        const error: Error = normalizeChatImageError(caughtError);
        if (isChatImageMessageIdReused(error)) {
          await reconcileReusedImage(draft.clientMessageId);
        } else {
          const nextRetry: ChatImageQuietRetry | null = planChatImageQuietRetry(
            retry,
            draft,
            error,
            imageSendsAway.current.has(draft.clientMessageId) || AppState.currentState !== 'active',
            Date.now(),
          );
          if (nextRetry) {
            setQuietImageRetry({ ...nextRetry, target });
          } else {
            setImageDraft((current: ChatImageDraft | null): ChatImageDraft | null =>
              updateChatImageDraftAfterFailure(current, draft, error),
            );
          }
        }
      } finally {
        inFlightImageIds.current.delete(draft.clientMessageId);
        imageSendsAway.current.delete(draft.clientMessageId);
      }
    },
    [
      accessLost,
      canSend,
      clearImageDraft,
      conversationId,
      friendUserId,
      reconcileReusedImage,
      rememberConversation,
      sendImageByFriendMutation,
      sendImageMutation,
      target,
    ],
  );

  const resendQuietImage = useCallback(
    async (retry: ChatImageQuietRetry): Promise<void> => {
      const refreshed =
        conversationId && onlineManager.isOnline()
          ? await resolveWithin(messagesQuery.refetch(), CHAT_IMAGE_RESEND_CHECK_TIMEOUT_MS)
          : null;
      if (isChatImageMessageInPages(retry.draft.clientMessageId, refreshed?.data?.pages)) return;
      if (canSubmitChatImageDraft(retry.draft, canSend, accessLost, inFlightImageIds.current)) {
        await submitImage(retry.draft, retry);
        return;
      }
      setImageDraft((current: ChatImageDraft | null): ChatImageDraft | null =>
        updateChatImageDraftAfterFailure(current, retry.draft, retry.error),
      );
    },
    [accessLost, canSend, conversationId, messagesQuery.refetch, submitImage],
  );

  useEffect((): (() => void) | undefined => {
    if (!quietImageRetry || quietImageRetry.target !== target || appState !== 'active') return undefined;
    const retry: ChatImageQuietRetry = quietImageRetry;
    const stillSending: boolean =
      imageDraft?.clientMessageId === retry.draft.clientMessageId &&
      !isChatImageMessageInConversation(retry.draft.clientMessageId, messagesQuery.messages);
    const sendAllowed: boolean = accessLost || canSend;
    const startAt: number = sendAllowed
      ? retry.retryAt
      : Math.max(retry.retryAt, appActiveSince.current) + CHAT_IMAGE_SEND_PERMISSION_WAIT_MS;
    const timer: ReturnType<typeof setTimeout> = setTimeout(
      (): void => {
        setQuietImageRetry(null);
        if (!stillSending) return;
        if (sendAllowed) {
          void resendQuietImage(retry);
          return;
        }
        setImageDraft((current: ChatImageDraft | null): ChatImageDraft | null =>
          updateChatImageDraftAfterFailure(current, retry.draft, retry.error),
        );
      },
      stillSending ? Math.max(0, startAt - Date.now()) : 0,
    );
    return (): void => clearTimeout(timer);
  }, [
    accessLost,
    appState,
    canSend,
    quietImageRetry,
    imageDraft?.clientMessageId,
    messagesQuery.messages,
    resendQuietImage,
    target,
  ]);

  const sendImage = useCallback(async (): Promise<void> => {
    if (imageDraft?.status === 'ready') await submitImage(imageDraft);
  }, [imageDraft, submitImage]);

  const imageRetryAfterSeconds: number | null = imageDraft?.retryAfterUntil
    ? Math.max(0, Math.ceil((imageDraft.retryAfterUntil - imageRetryClock) / 1000))
    : null;

  const retryImage = useCallback(async (): Promise<void> => {
    if (imageDraft?.status !== 'retryable-failure' || (imageRetryAfterSeconds ?? 0) > 0) return;
    await submitImage(imageDraft);
  }, [imageDraft, imageRetryAfterSeconds, submitImage]);

  const refreshImage = useCallback(
    async (messageId: string): Promise<void> => {
      if (!messageId || !conversationId) return;
      await messagesQuery.refetch();
    },
    [conversationId, messagesQuery.refetch],
  );

  const refetch = useCallback(async (): Promise<void> => {
    if (conversationId && canRead && !accessLost) await messagesQuery.refetch();
  }, [accessLost, canRead, conversationId, messagesQuery.refetch]);

  const loadMore = useCallback(async (): Promise<void> => {
    if (!conversationId || !canRead || accessLost || !messagesQuery.hasNextPage || messagesQuery.isFetchingNextPage)
      return;
    await messagesQuery.fetchNextPage();
  }, [
    accessLost,
    canRead,
    conversationId,
    messagesQuery.fetchNextPage,
    messagesQuery.hasNextPage,
    messagesQuery.isFetchingNextPage,
  ]);

  const friend: DirectChatFriendSummary | null = options.friend ?? null;
  const session: DirectChatSession | null =
    conversationId || friendUserId
      ? {
          conversationId: conversationId || null,
          friendUserId,
          friend,
          canRead,
          canSend,
        }
      : null;
  const latestOutgoing: ChatMessage | null = latestOutgoingMessage(messagesQuery.messages, currentUserId);
  const hasCommittedSeen: boolean = Boolean(
    latestOutgoing &&
      latestOutgoingSeenAt &&
      new Date(latestOutgoingSeenAt).getTime() >= new Date(latestOutgoing.sentAt).getTime(),
  );
  const failedDrafts: DirectFailedDraft[] = Object.values(failedDraftMap);
  const error: Error | null = messagesQuery.error ?? null;
  return {
    session,
    friend,
    conversationId: conversationId || null,
    canRead,
    canSend,
    latestOutgoingSeenAt: hasCommittedSeen ? latestOutgoingSeenAt : null,
    messages: accessLost ? [] : messagesQuery.messages,
    hasNextPage: !accessLost && Boolean(messagesQuery.hasNextPage),
    isFetchingNextPage: !accessLost && messagesQuery.isFetchingNextPage,
    loadMore,
    fetchNextPage: loadMore,
    isLoading: Boolean(
      conversationId && canRead && !accessLost && (messagesQuery.isPending || messagesQuery.fetchStatus !== 'idle'),
    ),
    error,
    refetch,
    isSending:
      sendMutation.isPending ||
      sendByFriendMutation.isPending ||
      sendImageMutation.isPending ||
      sendImageByFriendMutation.isPending ||
      inFlightIds.current.size > 0 ||
      inFlightImageIds.current.size > 0,
    isMarkingRead: readMutation.isPending,
    failedDrafts,
    sendMessage,
    send: sendMessage,
    retryDraft,
    discardDraft,
    imageDraft,
    isPreparingImage,
    imagePickerError,
    imageRetryAfterSeconds,
    pickImage,
    removeImage,
    sendImage,
    retryImage,
    refreshImage,
    connectionState: canRead && !accessLost ? connectionState : 'idle',
    accessLost,
    accessRevoked,
    isReadOnly: canRead && !canSend,
  };
}
