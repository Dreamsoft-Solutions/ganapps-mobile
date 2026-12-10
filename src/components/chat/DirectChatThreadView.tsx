import { Ban, Flag, Undo2 } from 'lucide-react-native';
import { type ReactElement, useCallback, useEffect, useRef, useState } from 'react';
import { FlatList, KeyboardAvoidingView, Platform, View } from 'react-native';
import { ChatDateSeparator } from '@/components/chat/ChatDateSeparator';
import {
  type BubbleAnchor,
  ChatComposer,
  ChatComposerDock,
  ChatFailedDraftNotice,
  type ChatImageLoadState,
  ChatMessageItem,
  ChatReadOnlyNotice,
  ChatReconnectingPill,
  ChatThreadHeader,
  MessageFocusMenu,
  type MessageMenuAction,
  useChatHeaderClearance,
} from '@/components/chat/ChatThreadParts';
import { Button } from '@/components/common/Button';
import { Empty } from '@/components/common/Empty';
import { ErrorView } from '@/components/common/Error';
import { Loading } from '@/components/common/Loading';
import { Text } from '@/components/common/Text';
import type { ModerationSheetEntry } from '@/components/moderation/ModerationActionSheet';
import { ScreenHeader } from '@/components/navigation/ScreenHeader';
import { CHAT_MAX_MESSAGE_LENGTH } from '@/constants/chat';
import { Spacing } from '@/constants/theme';
import type { DirectFailedDraft } from '@/hooks/useDirectChat';
import type { ChatConnectionState } from '@/services/chat-socket.service';
import { showToast } from '@/store/toast.store';
import type { ChatImageDraft as BaseChatImageDraft, ChatMessage, ReactionType } from '@/types/chat.types';
import type { DirectChatFriendSummary, DirectChatSession } from '@/types/direct-chat.types';
import { compareChatMessages } from '@/utils/chat';
import { getChatMessageDateSeparatorLabel } from '@/utils/chat-date-groups';
import { isChatMessageUnsendAvailable } from '@/utils/chat-engagement';
import { getChatImageErrorMessage, isChatImageAuthorizationError } from '@/utils/chat-image';
import { getChatMessageRun } from '@/utils/chat-runs';

/** Props for the focused Direct Chat thread. */
export interface DirectChatThreadViewProps {
  session: DirectChatSession | null;
  friend: DirectChatFriendSummary | null;
  currentUserId: string | null;
  messages: ChatMessage[];
  failedDrafts: DirectFailedDraft[];
  latestOutgoingSeenAt: string | null;
  isLoading: boolean;
  error: Error | null;
  isSending: boolean;
  isMarkingRead: boolean;
  connectionState: ChatConnectionState;
  hasNextPage: boolean;
  isFetchingNextPage: boolean;
  onBack: () => void;
  /** Opens the friend's profile from the header; omit to show the name without a link. */
  onOpenFriend?: () => void;
  onRetry: () => void | Promise<void>;
  onLoadMore: () => void | Promise<void>;
  onSend: (content: string) => void | Promise<void>;
  onRetryDraft: (clientMessageId: string) => void | Promise<void>;
  onDiscardDraft: (clientMessageId: string) => void;
  imageDraft?: BaseChatImageDraft | null;
  isPreparingImage?: boolean;
  imagePickerError?: Error | null;
  imageRetryAfterSeconds?: number | null;
  onPickImage?: () => void | Promise<void>;
  onRemoveImage?: () => void;
  onSendImage?: () => void | Promise<void>;
  onRetryImage?: () => void | Promise<void>;
  onRefreshImage?: (messageId: string) => void | Promise<void>;
  /** Opens the moderation sheet for a message on the step its menu row chose. */
  onMessageActions?: (message: ChatMessage, entry: ModerationSheetEntry) => void;
  /** Sets or removes a reaction on a message. */
  onMessageReaction?: (message: ChatMessage, reaction: ReactionType | null) => void | Promise<void>;
  /** Message currently waiting for the server to save a reaction. */
  reactionPendingMessageId?: string | null;
  accessLost: boolean;
}

type ImageLoadState = ChatImageLoadState;

const INITIAL_IMAGE_LOAD_STATE: ImageLoadState = {
  refreshRequested: false,
  loadFailed: false,
  reloadToken: 0,
};

interface FocusState {
  message: ChatMessage;
  anchor: BubbleAnchor;
  bubble: ReactElement;
}

function getLatestOutgoing(messages: ChatMessage[], currentUserId: string | null): ChatMessage | null {
  if (!currentUserId) return null;
  return messages.reduce<ChatMessage | null>((latest, message): ChatMessage | null => {
    if (message.senderId !== currentUserId) return latest;
    return latest === null || compareChatMessages(message, latest) > 0 ? message : latest;
  }, null);
}

function isSeenMessage(message: ChatMessage, latestOutgoing: ChatMessage | null, seenAt: string | null): boolean {
  if (!latestOutgoing || latestOutgoing.id !== message.id || !seenAt) return false;
  const messageTime: number = new Date(message.sentAt).getTime();
  const seenTime: number = new Date(seenAt).getTime();
  return !Number.isNaN(messageTime) && !Number.isNaN(seenTime) && seenTime >= messageTime;
}

/**
 * Presents a Direct thread on the Ganapps Glass thread: a floating header with the friend, solid bubbles
 * grouped into runs with each run's time, Seen on the latest outgoing message only, the long-press focus
 * menu and the three-piece composer.
 *
 * Direct history and read authority remain aggregate/server state. This component only
 * renders the state and exposes explicit retry, image, navigation, and moderation actions.
 *
 * @param props - Server session, messages, composer, and route callbacks
 * @returns Keyboard-safe Direct Chat thread
 */
// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: The thread explicitly handles access, loading, image, read-only, and composer states.
export function DirectChatThreadView({
  session,
  friend,
  currentUserId,
  messages,
  failedDrafts,
  latestOutgoingSeenAt,
  isLoading,
  error,
  isSending,
  isMarkingRead,
  connectionState,
  hasNextPage,
  isFetchingNextPage,
  onBack,
  onOpenFriend,
  onRetry,
  onLoadMore,
  onSend,
  onRetryDraft,
  onDiscardDraft,
  onMessageActions = (): void => {},
  onMessageReaction,
  reactionPendingMessageId = null,
  imageDraft = null,
  isPreparingImage = false,
  imagePickerError = null,
  imageRetryAfterSeconds = null,
  onPickImage = async (): Promise<void> => {},
  onRemoveImage = (): void => {},
  onSendImage = async (): Promise<void> => {},
  onRetryImage = async (): Promise<void> => {},
  onRefreshImage = async (): Promise<void> => {},
  accessLost,
}: DirectChatThreadViewProps): ReactElement {
  const headerClearance: number = useChatHeaderClearance();
  const [draftText, setDraftText] = useState<string>('');
  const [dockHeight, setDockHeight] = useState<number>(Spacing.touch * 2);
  const [imageLoadStates, setImageLoadStates] = useState<Record<string, ImageLoadState>>({});
  const [focus, setFocus] = useState<FocusState | null>(null);
  const imageRefreshIds = useRef<Set<string>>(new Set<string>());
  const latestOutgoing: ChatMessage | null = getLatestOutgoing(messages, currentUserId);
  const isReadOnly: boolean = Boolean(session?.canRead && !session.canSend);
  const canReact: boolean = session?.canSend === true && onMessageReaction !== undefined;
  const canSendImage: boolean =
    imageDraft?.status === 'ready' ||
    (imageDraft?.status === 'retryable-failure' && (imageRetryAfterSeconds ?? 0) <= 0);
  const sendDisabled: boolean = isSending || (imageDraft ? !canSendImage : draftText.trim().length === 0);

  useEffect((): void => {
    if (imagePickerError) showToast('error', imagePickerError.message);
  }, [imagePickerError]);

  useEffect((): void => {
    if (imageDraft?.error) showToast('error', getChatImageErrorMessage(imageDraft.error));
  }, [imageDraft?.error]);

  const handleImageLoadError = useCallback(
    (messageId: string, imageError: string): void => {
      const current: ImageLoadState = imageLoadStates[messageId] ?? INITIAL_IMAGE_LOAD_STATE;
      if (
        !current.refreshRequested &&
        !imageRefreshIds.current.has(messageId) &&
        isChatImageAuthorizationError(imageError)
      ) {
        imageRefreshIds.current.add(messageId);
        setImageLoadStates(
          (states: Record<string, ImageLoadState>): Record<string, ImageLoadState> => ({
            ...states,
            [messageId]: { ...current, refreshRequested: true },
          }),
        );
        void Promise.resolve()
          .then((): void | Promise<void> => onRefreshImage(messageId))
          .then((): void => {
            setImageLoadStates((states: Record<string, ImageLoadState>): Record<string, ImageLoadState> => {
              const latest: ImageLoadState = states[messageId] ?? current;
              return {
                ...states,
                [messageId]: { ...latest, loadFailed: false, reloadToken: latest.reloadToken + 1 },
              };
            });
          })
          .catch((): void => {
            setImageLoadStates((states: Record<string, ImageLoadState>): Record<string, ImageLoadState> => {
              const latest: ImageLoadState = states[messageId] ?? current;
              return { ...states, [messageId]: { ...latest, refreshRequested: true, loadFailed: true } };
            });
          });
        return;
      }
      setImageLoadStates(
        (states: Record<string, ImageLoadState>): Record<string, ImageLoadState> => ({
          ...states,
          [messageId]: { ...current, loadFailed: true },
        }),
      );
    },
    [imageLoadStates, onRefreshImage],
  );

  const handleRetryImageLoad = useCallback((messageId: string): void => {
    setImageLoadStates((states: Record<string, ImageLoadState>): Record<string, ImageLoadState> => {
      const current: ImageLoadState = states[messageId] ?? INITIAL_IMAGE_LOAD_STATE;
      return {
        ...states,
        [messageId]: { ...current, loadFailed: false, reloadToken: current.reloadToken + 1 },
      };
    });
  }, []);

  const isMineMessage = (message: ChatMessage): boolean => currentUserId !== null && message.senderId === currentUserId;

  const react = (message: ChatMessage, reaction: ReactionType | null): void => {
    if (canReact && onMessageReaction) void onMessageReaction(message, reaction);
  };

  const menuActions = (message: ChatMessage): MessageMenuAction[] => {
    if (message.type === 'UNSENT') return [];
    if (isMineMessage(message)) {
      return isChatMessageUnsendAvailable(message, currentUserId, session?.canSend === true)
        ? [
            {
              label: 'Unsend',
              icon: Undo2,
              destructive: true,
              onPress: (): void => onMessageActions(message, 'unsend-confirm'),
            },
          ]
        : [];
    }
    return [
      {
        label: 'Report message',
        icon: Flag,
        destructive: true,
        onPress: (): void => onMessageActions(message, 'reasons'),
      },
      {
        label: 'Block user',
        icon: Ban,
        destructive: true,
        onPress: (): void => onMessageActions(message, 'block-confirm'),
      },
    ];
  };

  const send = (): void => {
    if (imageDraft) {
      if (imageDraft.status === 'retryable-failure') void onRetryImage();
      else if (imageDraft.status === 'ready') void onSendImage();
      return;
    }
    const content: string = draftText;
    setDraftText('');
    void onSend(content);
  };

  if (accessLost) {
    return (
      <View className="flex-1 items-center justify-center bg-background p-xl">
        <Text className="mb-sm text-center font-allo-semibold text-headline-sm" accessibilityRole="header">
          Direct Chat access is no longer available
        </Text>
        <Text className="mb-lg text-center text-body-md text-muted-foreground">
          This conversation is no longer available to read.
        </Text>
        <Button variant="outline" onPress={onBack}>
          Back to Friends
        </Button>
      </View>
    );
  }

  const friendName: string = friend?.displayName || friend?.username || 'Direct Chat';
  const friendSubline: string = friend?.username ? `@${friend.username}` : '';
  if ((isLoading || error) && messages.length === 0) {
    return (
      <View className="flex-1 bg-background">
        <ScreenHeader title={friendName} onBack={onBack} backHint="Returns to Friends" />
        {isLoading ? (
          <Loading message="Loading direct chat" />
        ) : (
          <ErrorView error={error} onRetry={(): void => void onRetry()} />
        )}
      </View>
    );
  }

  const hasMessages: boolean = messages.length > 0;

  return (
    <KeyboardAvoidingView
      className="flex-1 bg-background"
      behavior="padding"
      keyboardVerticalOffset={Platform.OS === 'ios' ? Spacing.lg : 0}
    >
      <View className="flex-1">
        <FlatList
          data={messages}
          inverted={hasMessages}
          testID="direct-chat-messages"
          keyExtractor={(message: ChatMessage): string => message.id}
          keyboardDismissMode="interactive"
          renderItem={({ item, index }: { item: ChatMessage; index: number }): ReactElement => {
            const dateSeparatorLabel: string | null = getChatMessageDateSeparatorLabel(item, messages[index + 1]);
            const hasMenu: boolean = item.type !== 'UNSENT' && (canReact || menuActions(item).length > 0);
            return (
              <View>
                {dateSeparatorLabel !== null && <ChatDateSeparator label={dateSeparatorLabel} />}
                <ChatMessageItem
                  message={item}
                  isMine={isMineMessage(item)}
                  run={getChatMessageRun(messages, index)}
                  showSender={false}
                  showTime
                  seen={isSeenMessage(item, latestOutgoing, latestOutgoingSeenAt)}
                  imageLoadState={imageLoadStates[item.id] ?? INITIAL_IMAGE_LOAD_STATE}
                  onImageLoadError={handleImageLoadError}
                  onRetryImageLoad={handleRetryImageLoad}
                  canReact={canReact && reactionPendingMessageId === null}
                  isReactionPending={reactionPendingMessageId === item.id}
                  onReact={react}
                  onOpenMenu={
                    hasMenu
                      ? (message: ChatMessage, anchor: BubbleAnchor, bubble: ReactElement): void =>
                          setFocus({ message, anchor, bubble })
                      : undefined
                  }
                />
              </View>
            );
          }}
          ListEmptyComponent={<Empty message="No messages yet. Start the conversation." />}
          ListFooterComponent={
            hasNextPage ? (
              <View className="items-center py-sm">
                <Button
                  size="sm"
                  variant="outline"
                  loading={isFetchingNextPage}
                  onPress={(): void => {
                    void onLoadMore();
                  }}
                >
                  Load older messages
                </Button>
              </View>
            ) : null
          }
          contentContainerStyle={{
            paddingTop: hasMessages ? dockHeight + Spacing.sm : headerClearance,
            paddingBottom: hasMessages ? headerClearance : dockHeight + Spacing.sm,
            flexGrow: 1,
          }}
          onEndReached={(): void => {
            if (hasNextPage && !isFetchingNextPage) void onLoadMore();
          }}
          onEndReachedThreshold={0.2}
        />

        <ChatThreadHeader
          title={friendName}
          subtitle={friendSubline}
          avatarSrc={friend?.displayPicture}
          onBack={onBack}
          backHint="Returns to Friends"
          onOpenSubject={onOpenFriend}
          subjectHint="Opens their profile"
          busy={isMarkingRead}
          busyLabel="Updating seen status"
        />
        {connectionState !== 'connected' && hasMessages ? (
          <ChatReconnectingPill label="Reconnecting to Direct Chat…" />
        ) : null}

        <ChatComposerDock onHeight={setDockHeight}>
          {failedDrafts.map(
            (draft: DirectFailedDraft): ReactElement => (
              <ChatFailedDraftNotice
                key={draft.clientMessageId}
                content={draft.content}
                canRetry
                onRetry={(): void => {
                  void onRetryDraft(draft.clientMessageId);
                }}
                onDiscard={(): void => onDiscardDraft(draft.clientMessageId)}
              />
            ),
          )}
          {isReadOnly ? (
            <ChatReadOnlyNotice message="You can read this chat, but you cannot send messages." />
          ) : session?.canSend ? (
            <ChatComposer
              testID="direct-chat-composer"
              text={draftText}
              onChangeText={setDraftText}
              inputHint={`Enter a direct message up to ${CHAT_MAX_MESSAGE_LENGTH.toLocaleString('en-US')} characters`}
              maxLength={CHAT_MAX_MESSAGE_LENGTH}
              imageDraft={imageDraft}
              isPreparingImage={isPreparingImage}
              isSending={isSending}
              sendDisabled={sendDisabled}
              onPickImage={(): void => {
                void onPickImage();
              }}
              onRemoveImage={onRemoveImage}
              onSend={send}
            />
          ) : null}
        </ChatComposerDock>

        {focus ? (
          <MessageFocusMenu
            anchor={focus.anchor}
            isMine={isMineMessage(focus.message)}
            bubble={focus.bubble}
            reactions={
              canReact
                ? {
                    mine: focus.message.reactionSummary?.myReaction ?? null,
                    isPending: reactionPendingMessageId !== null,
                    onSelect: (reaction: ReactionType | null): void => react(focus.message, reaction),
                  }
                : null
            }
            actions={menuActions(focus.message)}
            onClose={(): void => setFocus(null)}
          />
        ) : null}
      </View>
    </KeyboardAvoidingView>
  );
}
