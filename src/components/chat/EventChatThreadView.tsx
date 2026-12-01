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
import type { ChatAccessLostReason, FailedDraft } from '@/hooks/useChat';
import type { ChatConnectionState } from '@/services/chat-socket.service';
import { showToast } from '@/store/toast.store';
import type { ChatImageDraft, ChatMessage, EventChatSession, ReactionType } from '@/types/chat.types';
import { chatReadOnlyMessage } from '@/utils/chat';
import { getChatMessageDateSeparatorLabel } from '@/utils/chat-date-groups';
import { isChatMessageUnsendAvailable } from '@/utils/chat-engagement';
import { getChatImageErrorMessage, isChatImageAuthorizationError } from '@/utils/chat-image';
import { getChatMessageRun } from '@/utils/chat-runs';

/** Props for the focused Event Chat thread. */
export interface EventChatThreadViewProps {
  ganapTitle: string;
  /** The Ganap's photo, for the header avatar. */
  ganapImage?: string | null;
  /** Opens the Ganap from the header; omit to show the title without a link. */
  onOpenEvent?: () => void;
  /** Signed-in User's id; their own messages render on the right. `null` renders every message as another's. */
  currentUserId: string | null;
  session: EventChatSession | null;
  messages: ChatMessage[];
  failedDrafts: FailedDraft[];
  isLoading: boolean;
  error: Error | null;
  isSending: boolean;
  isMarkingRead: boolean;
  connectionState: ChatConnectionState;
  hasNextPage: boolean;
  isFetchingNextPage: boolean;
  onBack: () => void;
  onRetry: () => void | Promise<void>;
  onLoadMore: () => void | Promise<void>;
  onSend: (content: string) => void | Promise<void>;
  onRetryDraft: (clientMessageId: string) => void | Promise<void>;
  onDiscardDraft: (clientMessageId: string) => void;
  /** Current local image draft, if one is selected. */
  imageDraft?: ChatImageDraft | null;
  /** Whether one selected image is being decoded before preview. */
  isPreparingImage?: boolean;
  /** Safe picker/precheck error copy. */
  imagePickerError?: Error | null;
  /** Capacity gate countdown in seconds, when applicable. */
  imageRetryAfterSeconds?: number | null;
  /** Opens the existing-library image picker. */
  onPickImage?: () => void | Promise<void>;
  /** Removes the local image draft without a network request. */
  onRemoveImage?: () => void;
  /** Sends the selected local image. */
  onSendImage?: () => void | Promise<void>;
  /** Retries a retryable image send with the same client message id. */
  onRetryImage?: () => void | Promise<void>;
  /** Refetches canonical history after one signed-URL authorization failure. */
  onRefreshImage?: (messageId: string) => void | Promise<void>;
  /** Opens the moderation sheet for a message on the step its menu row chose. */
  onMessageActions?: (message: ChatMessage, entry: ModerationSheetEntry) => void;
  /** Sets or removes a reaction on a message. */
  onMessageReaction?: (message: ChatMessage, reaction: ReactionType | null) => void | Promise<void>;
  /** Message currently waiting for the server to save a reaction. */
  reactionPendingMessageId?: string | null;
  accessLost: boolean;
  /** Selects the access-lost copy; defaults to the registration-based NO_ACCESS copy. */
  accessLostReason?: ChatAccessLostReason | null;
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

/**
 * Presents newest messages at the bottom and keeps failed sends explicit, on the Ganapps Glass thread: a
 * floating header, solid bubbles grouped into runs, the long-press focus menu and the three-piece composer.
 * There is intentionally no Seen label or per-message read indicator.
 *
 * @param props - Session, history, composer, and navigation callbacks
 * @returns Keyboard-safe Event Chat thread
 */
// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: The thread intentionally branches across guarded, loading, read-only, and composer states.
export function EventChatThreadView({
  ganapTitle,
  ganapImage = null,
  onOpenEvent,
  currentUserId,
  session,
  messages,
  failedDrafts,
  isLoading,
  error,
  isSending,
  connectionState,
  hasNextPage,
  isFetchingNextPage,
  onBack,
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
  accessLostReason = null,
}: EventChatThreadViewProps): ReactElement {
  const headerClearance: number = useChatHeaderClearance();
  const [draftText, setDraftText] = useState('');
  const [dockHeight, setDockHeight] = useState<number>(Spacing.touch * 2);
  const [imageLoadStates, setImageLoadStates] = useState<Record<string, ImageLoadState>>({});
  const [focus, setFocus] = useState<FocusState | null>(null);
  const imageRefreshIds = useRef<Set<string>>(new Set<string>());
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
    (messageId: string, error: string): void => {
      const current: ImageLoadState = imageLoadStates[messageId] ?? INITIAL_IMAGE_LOAD_STATE;
      if (
        !current.refreshRequested &&
        !imageRefreshIds.current.has(messageId) &&
        isChatImageAuthorizationError(error)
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
              return {
                ...states,
                [messageId]: { ...latest, refreshRequested: true, loadFailed: true },
              };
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
          {accessLostReason === 'FEATURE_DISABLED'
            ? "Event chat isn't available right now"
            : 'Event Chat access is no longer available'}
        </Text>
        <Text className="mb-lg text-center text-body-md text-muted-foreground">
          {accessLostReason === 'FEATURE_DISABLED'
            ? 'Chat is turned off for everyone at the moment. Check back later.'
            : 'Event Hub shows the current registration status for this event.'}
        </Text>
        <Button variant="outline" onPress={onBack}>
          Back to Event Hub
        </Button>
      </View>
    );
  }

  const title: string = ganapTitle || 'Event Chat';
  if ((isLoading || error) && messages.length === 0) {
    return (
      <View className="flex-1 bg-background">
        <ScreenHeader title={title} onBack={onBack} backHint="Returns to Event Hub" />
        {isLoading ? (
          <Loading message="Loading event chat" />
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
          testID="event-chat-messages"
          keyExtractor={(message: ChatMessage): string => message.id}
          keyboardDismissMode="interactive"
          renderItem={({ item, index }: { item: ChatMessage; index: number }): ReactElement => {
            const dateSeparatorLabel: string | null = getChatMessageDateSeparatorLabel(item, messages[index + 1]);
            const isMine: boolean = isMineMessage(item);
            const hasMenu: boolean = item.type !== 'UNSENT' && (canReact || menuActions(item).length > 0);
            return (
              <View>
                {dateSeparatorLabel !== null && <ChatDateSeparator label={dateSeparatorLabel} />}
                <ChatMessageItem
                  message={item}
                  isMine={isMine}
                  run={getChatMessageRun(messages, index)}
                  showSender={!isMine}
                  showTime={isMine}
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
          ListEmptyComponent={
            <Empty message={isReadOnly ? 'No messages yet.' : 'No messages yet. Start the conversation.'} />
          }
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
          title={title}
          subtitle="Event Chat"
          avatarSrc={ganapImage}
          onBack={onBack}
          backHint="Returns to Event Hub"
          onOpenSubject={onOpenEvent}
          subjectHint="Opens the event"
        />
        {connectionState !== 'connected' && hasMessages ? (
          <ChatReconnectingPill label="Reconnecting to Event Chat…" />
        ) : null}

        <ChatComposerDock onHeight={setDockHeight}>
          {failedDrafts.map(
            (draft: FailedDraft): ReactElement => (
              <ChatFailedDraftNotice
                key={draft.clientMessageId}
                content={draft.content}
                canRetry={session?.canSend === true}
                onRetry={(): void => {
                  void onRetryDraft(draft.clientMessageId);
                }}
                onDiscard={(): void => onDiscardDraft(draft.clientMessageId)}
              />
            ),
          )}
          {isReadOnly ? (
            <ChatReadOnlyNotice message={chatReadOnlyMessage(session?.readOnlyReason)} />
          ) : session?.canSend ? (
            <ChatComposer
              testID="event-chat-composer"
              text={draftText}
              onChangeText={setDraftText}
              inputHint={`Enter a text message up to ${CHAT_MAX_MESSAGE_LENGTH.toLocaleString('en-US')} characters`}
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
