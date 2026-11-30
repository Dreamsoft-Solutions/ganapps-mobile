import type { UseMutationResult, UseQueryResult } from '@tanstack/react-query';
import { ChevronRight, Ellipsis, QrCode, Search, Shield, Share2, UserPlus, X } from 'lucide-react-native';
import type { ReactElement } from 'react';
import { useEffect, useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Avatar } from '@/components/common/Avatar';
import { Button } from '@/components/common/Button';
import { Card } from '@/components/common/Card';
import { Chip } from '@/components/common/Chip';
import { Empty } from '@/components/common/Empty';
import { Glass } from '@/components/common/Glass';
import { ErrorView } from '@/components/common/Error';
import { IconButton } from '@/components/common/IconButton';
import { Loading } from '@/components/common/Loading';
import { ShareQrCode } from '@/components/common/ShareQrCode';
import { Text } from '@/components/common/Text';
import { PrototypeSwitcher } from '@/components/dev/PrototypeSwitcher';
import {
  CHATS_VARIANTS,
  type CardEvent,
  type ChatsVariant,
  type EventChatCardData,
  EventChatCarousel,
  EventChatFeatured,
  EventChatGrid,
  EventLogo,
  formatAgo,
  UnreadBadge,
  useChatsDemo,
  useEventChatCards,
} from '@/components/friends/ChatsPrototype';
import { ScreenHeader } from '@/components/navigation/ScreenHeader';
import { BorderRadius, Colors, Spacing } from '@/constants/theme';
import { useEventTime } from '@/hooks/useEventTime';
import { useResolvedTheme } from '@/hooks/useResolvedTheme';
import { useScrollEdge } from '@/hooks/useScrollEdge';
import { useTabBarInsets } from '@/hooks/useTabBarInsets';
import type { ChatConversationSummary } from '@/types/chat.types';
import type {
  FriendCode,
  FriendRequestDirection,
  FriendRequestItem,
  FriendRequestResult,
  FriendUserSummary,
} from '@/types/friends.types';
import { formatFriendCode, getFriendErrorMessage } from '@/utils/friends';
import { getQueryFailure } from '@/utils/query-failure';
import { buildFriendShareUrl } from '@/utils/share-links';

/** Top-level segment names rendered by the Friends hub. */
export type FriendsHubViewSegment = 'chats' | 'friends' | 'requests';

const HUB_SECTIONS = [
  { value: 'chats', label: 'Chats' },
  { value: 'friends', label: 'Friends' },
  { value: 'requests', label: 'Requests' },
] as const satisfies ReadonlyArray<{ value: FriendsHubViewSegment; label: string }>;

const REQUEST_DIRECTIONS = [
  { value: 'incoming', label: 'Incoming' },
  { value: 'outgoing', label: 'Outgoing' },
] as const satisfies ReadonlyArray<{ value: FriendRequestDirection; label: string }>;

/** Props for the server-backed Friends hub surface. */
export interface FriendsHubViewProps {
  /** PROTOTYPE (#311): which event chat highlight to draw. */
  variant: ChatsVariant;
  /** PROTOTYPE (#311): adds stand-in chats and friends (`?demo=1`). */
  demo: boolean;
  segment: FriendsHubViewSegment;
  requestDirection: FriendRequestDirection;
  summaries: ChatConversationSummary[];
  friends: FriendUserSummary[];
  presence: FriendUserSummary[];
  requests: FriendRequestItem[];
  outgoingRequests: FriendRequestItem[];
  isLoadingOutgoingRequests: boolean;
  isLoading: boolean;
  error: Error | null;
  isRefreshing: boolean;
  hasNextPage: boolean;
  isFetchingNextPage: boolean;
  isCodeOpen: boolean;
  initialFriendCode?: string;
  codeQuery: UseQueryResult<FriendCode, Error>;
  isRegeneratingCode: boolean;
  isAddFriendOpen: boolean;
  lookupMutation: UseMutationResult<FriendUserSummary, Error, string>;
  createRequestMutation: UseMutationResult<FriendRequestResult, Error, string>;
  requestNotice: string | null;
  isRequestActionPending: boolean;
  onSegmentChange: (segment: FriendsHubViewSegment) => void;
  onRequestDirectionChange: (direction: FriendRequestDirection) => void;
  onOpenSummary: (summary: ChatConversationSummary) => void;
  onOpenProfile: (userId: string) => void;
  onOpenSettings: () => void;
  onOpenCode: () => void;
  onCloseCode: () => void;
  onRegenerateCode: () => void | Promise<void>;
  onShareCode: (code: string) => void | Promise<void>;
  onOpenAddFriend: () => void;
  onCloseAddFriend: () => void;
  onLookup: (code: string) => void | Promise<void>;
  onSendRequest: (code: string) => void | Promise<void>;
  onAcceptRequest: (attemptId: string) => void | Promise<void>;
  onRejectRequest: (attemptId: string) => void | Promise<void>;
  onRevokeRequest: (attemptId: string) => void | Promise<void>;
  onRefresh: () => void | Promise<void>;
  onRetry: () => void | Promise<void>;
  onLoadMore: () => void | Promise<void>;
}

function summaryPreview(summary: ChatConversationSummary): string {
  if (!summary.lastMessage) return 'No messages yet';
  if (summary.lastMessage.type === 'IMAGE') return 'Photo';
  if (summary.lastMessage.type === 'UNSENT') return 'Message unsent';
  return summary.lastMessage.preview;
}

function summaryTitle(summary: ChatConversationSummary): string {
  return summary.type === 'EVENT' ? summary.title : summary.friend.displayName;
}

/**
 * One chat in the Chats list: the event logo or the friend's photo, the name and when the last message
 * came, then one line of it with the unread count. Unread chats set the name and preview in `foreground`.
 */
function ChatSummaryRow({
  summary,
  event,
  onOpen,
}: {
  summary: ChatConversationSummary;
  event: CardEvent | null;
  onOpen: () => void;
}): ReactElement {
  const now: Date = useEventTime();
  const title: string = summaryTitle(summary);
  const kind: string = summary.type === 'EVENT' ? 'Event chat' : 'Direct chat';
  const stateLabel: string | null =
    summary.type === 'EVENT' && summary.readOnlyReason
      ? summary.readOnlyReason === 'CHAT_DISABLED'
        ? 'Chat off'
        : 'Read only'
      : null;
  const unread: boolean = summary.unreadCount > 0;
  const preview: string = summaryPreview(summary);
  const when: string = summary.lastMessage ? formatAgo(summary.lastMessage.sentAt, now) : '';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[`${kind}: ${title}`, stateLabel, unread ? `${summary.unreadCount} unread` : null, preview]
        .filter(Boolean)
        .join(', ')}
      onPress={onOpen}
      className="active:opacity-70"
    >
      <Card className="mb-sm flex-row items-center gap-sm">
        {summary.type === 'EVENT' ? (
          <EventLogo ganap={event} size={44} />
        ) : (
          <Avatar src={summary.friend.displayPicture} name={title} size="sm" />
        )}
        <View className="min-w-0 flex-1 gap-0.5">
          <View className="flex-row items-center gap-sm">
            <Text
              className={`min-w-0 flex-1 text-body-lg ${unread ? 'font-allo-bold' : 'font-allo-semibold'}`}
              numberOfLines={1}
            >
              {title}
            </Text>
            <Text className="text-label-sm text-muted-foreground">{stateLabel ?? when}</Text>
          </View>
          <View className="flex-row items-center gap-sm">
            <Text
              className={`min-w-0 flex-1 text-body-md ${unread ? 'text-foreground' : 'text-muted-foreground'}`}
              numberOfLines={1}
            >
              {preview}
            </Text>
            <UnreadBadge count={summary.unreadCount} />
          </View>
        </View>
      </Card>
    </Pressable>
  );
}

function FriendRow({ friend, onOpen }: { friend: FriendUserSummary; onOpen: () => void }): ReactElement {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Open profile for ${friend.displayName}`}
      onPress={onOpen}
      className="active:opacity-70"
    >
      <Card className="mb-sm flex-row items-center">
        <Avatar src={friend.displayPicture} name={friend.displayName} size="sm" />
        <View className="ml-sm min-w-0 flex-1">
          <Text className="font-allo-semibold text-body-lg" numberOfLines={1}>
            {friend.displayName}
          </Text>
          <Text className="text-body-md text-muted-foreground" numberOfLines={1}>
            @{friend.username}
          </Text>
        </View>
        <ChevronRight
          size={20}
          color={useResolvedTheme() === 'dark' ? Colors.dark['muted-foreground'] : Colors.light['muted-foreground']}
        />
      </Card>
    </Pressable>
  );
}

function RequestRow({
  request,
  direction,
  isPending,
  onOpenProfile,
  onAccept,
  onReject,
  onRevoke,
}: {
  request: FriendRequestItem;
  direction: FriendRequestDirection;
  isPending: boolean;
  onOpenProfile: () => void;
  onAccept: () => void;
  onReject: () => void;
  onRevoke: () => void;
}): ReactElement {
  return (
    <Card className="mb-sm">
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Open profile for ${request.user.displayName}`}
        onPress={onOpenProfile}
        className="flex-row items-center active:opacity-70"
      >
        <Avatar src={request.user.displayPicture} name={request.user.displayName} size="sm" />
        <View className="ml-sm min-w-0 flex-1">
          <Text className="font-allo-semibold text-body-lg" numberOfLines={1}>
            {request.user.displayName}
          </Text>
          <Text className="text-body-md text-muted-foreground" numberOfLines={1}>
            @{request.user.username}
          </Text>
          {request.status === 'PENDING' ? null : (
            <Text className="mt-xs text-label-sm text-muted-foreground">
              {request.status.charAt(0) + request.status.slice(1).toLowerCase().replace(/_/g, ' ')}
            </Text>
          )}
        </View>
      </Pressable>
      {direction === 'incoming' ? (
        <View className="mt-sm flex-row gap-sm">
          <Button
            size="sm"
            disabled={isPending}
            loading={isPending}
            onPress={onAccept}
            accessibilityLabel={`Accept friend request from ${request.user.displayName}`}
          >
            Accept
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={isPending}
            onPress={onReject}
            accessibilityLabel={`Reject friend request from ${request.user.displayName}`}
          >
            Reject
          </Button>
        </View>
      ) : (
        <View className="mt-sm">
          <Button
            size="sm"
            variant="outline"
            disabled={isPending}
            loading={isPending}
            onPress={onRevoke}
            accessibilityLabel={`Revoke friend request to ${request.user.displayName}`}
          >
            Revoke
          </Button>
        </View>
      )}
    </Card>
  );
}

function ActiveFriends({
  friends,
  onOpenProfile,
}: {
  friends: FriendUserSummary[];
  onOpenProfile: (id: string) => void;
}): ReactElement | null {
  if (friends.length === 0) return null;
  return (
    <View className="mb-md">
      <Text
        accessibilityRole="header"
        className="mx-md px-xs pb-xs font-allo-semibold text-label-md text-muted-foreground"
      >
        Active now
      </Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerClassName="gap-md px-md">
        {friends.map(
          (friend: FriendUserSummary): ReactElement => (
            <Pressable
              key={friend.userId}
              accessibilityRole="button"
              accessibilityLabel={`Open active friend ${friend.displayName}`}
              onPress={(): void => onOpenProfile(friend.userId)}
              className="w-14 items-center active:opacity-70"
            >
              <View>
                <Avatar src={friend.displayPicture} name={friend.displayName} size="sm" />
                <View className="absolute bottom-0 right-0 h-3 w-3 rounded-full border-2 border-background bg-primary" />
              </View>
              <Text className="mt-xs text-center text-label-sm" numberOfLines={1}>
                {friend.displayName.split(' ')[0]}
              </Text>
            </Pressable>
          ),
        )}
      </ScrollView>
    </View>
  );
}

/**
 * The "…" menu under the header's right edge: My code and Privacy settings.
 */
function HeaderMenu({
  visible,
  onClose,
  onOpenCode,
  onOpenSettings,
}: {
  visible: boolean;
  onClose: () => void;
  onOpenCode: () => void;
  onOpenSettings: () => void;
}): ReactElement {
  const insets = useSafeAreaInsets();
  const theme = useResolvedTheme();
  const muted: string = Colors[theme]['muted-foreground'];
  const items = [
    { key: 'code', label: 'My code', icon: <QrCode size={18} color={muted} />, onPress: onOpenCode },
    { key: 'privacy', label: 'Privacy settings', icon: <Shield size={18} color={muted} />, onPress: onOpenSettings },
  ] as const;
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable accessibilityLabel="Close menu" className="flex-1" onPress={onClose}>
        <View className="absolute right-md w-56" style={{ top: insets.top + Spacing.md + 52 }}>
          <Glass variant="strong" rim="md" radius={BorderRadius.lg}>
            {items.map(
              (item): ReactElement => (
                <Pressable
                  key={item.key}
                  accessibilityRole="menuitem"
                  onPress={(): void => {
                    onClose();
                    item.onPress();
                  }}
                  className="h-touch flex-row items-center gap-sm px-md active:opacity-60"
                >
                  {item.icon}
                  <Text className="text-body-lg text-foreground">{item.label}</Text>
                </Pressable>
              ),
            )}
          </Glass>
        </View>
      </Pressable>
    </Modal>
  );
}

function tryBuildFriendShareUrl(code: string | null): string | null {
  if (!code) return null;
  try {
    return buildFriendShareUrl(code);
  } catch {
    return null;
  }
}

function CodeModal({
  visible,
  query,
  isRegenerating,
  onClose,
  onRegenerate,
  onShare,
}: {
  visible: boolean;
  query: UseQueryResult<FriendCode, Error>;
  isRegenerating: boolean;
  onClose: () => void;
  onRegenerate: () => void | Promise<void>;
  onShare: (code: string) => void | Promise<void>;
}): ReactElement {
  const insets = useSafeAreaInsets();
  const code: string | null = query.data?.code ?? null;
  const shareUrl: string | null = tryBuildFriendShareUrl(code);
  const failure: Error | null = getQueryFailure(query);
  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="overFullScreen"
      onRequestClose={onClose}
      accessibilityViewIsModal
    >
      <View className="flex-1 bg-background px-md" style={{ paddingTop: insets.top + Spacing.md }}>
        <View className="mb-lg flex-row items-center justify-between">
          <Text className="font-allo-bold text-headline-md" accessibilityRole="header">
            My code
          </Text>
          <IconButton accessibilityLabel="Close My code" onPress={onClose}>
            <X size={20} />
          </IconButton>
        </View>
        <ScrollView className="flex-1" contentContainerClassName="gap-md pb-lg">
          {query.isLoading ? (
            <Loading message="Loading your Friend Code" />
          ) : failure ? (
            <ErrorView
              error={new Error(getFriendErrorMessage(failure, 'Unable to load your Friend Code.'))}
              onRetry={(): void => void query.refetch()}
            />
          ) : code ? (
            <View className="gap-md">
              {shareUrl ? (
                <ShareQrCode
                  value={shareUrl}
                  title="Scan to add me as a friend"
                  details={[formatFriendCode(code), shareUrl]}
                />
              ) : (
                <>
                  <Card>
                    <Text className="text-center text-label-md uppercase tracking-widest text-muted-foreground">
                      Your Friend Code
                    </Text>
                    <Text
                      className="mt-md text-center font-allo-bold text-headline-lg"
                      accessibilityLabel={`Friend Code ${formatFriendCode(code)}`}
                    >
                      {formatFriendCode(code)}
                    </Text>
                  </Card>
                  <Text accessibilityLiveRegion="polite" className="text-body-md text-muted-foreground">
                    Link sharing is unavailable right now. You can still share your Friend Code.
                  </Text>
                </>
              )}
              <View className="gap-sm">
                <Button variant="outline" onPress={(): void => void onShare(code)} leftIcon={<Share2 />}>
                  {shareUrl ? 'Share code and link' : 'Share code'}
                </Button>
                <Button variant="secondary" loading={isRegenerating} disabled={isRegenerating} onPress={onRegenerate}>
                  Regenerate code
                </Button>
              </View>
            </View>
          ) : (
            <Empty message="Your Friend Code is unavailable." />
          )}
        </ScrollView>
      </View>
    </Modal>
  );
}

function getFriendRequestButtonLabel(sent: boolean, accepted: boolean): string {
  if (sent) return 'Friend request sent';
  if (accepted) return 'Friend request accepted';
  return 'Send friend request';
}

function AddFriendModal({
  visible,
  initialCode,
  lookupMutation,
  createRequestMutation,
  outgoingRequests,
  isLoadingOutgoingRequests,
  requestNotice,
  onClose,
  onLookup,
  onSendRequest,
  onOpenProfile,
}: {
  visible: boolean;
  initialCode?: string;
  lookupMutation: UseMutationResult<FriendUserSummary, Error, string>;
  createRequestMutation: UseMutationResult<FriendRequestResult, Error, string>;
  outgoingRequests: FriendRequestItem[];
  isLoadingOutgoingRequests: boolean;
  requestNotice: string | null;
  onClose: () => void;
  onLookup: (code: string) => void | Promise<void>;
  onSendRequest: (code: string) => void | Promise<void>;
  onOpenProfile: (userId: string) => void;
}): ReactElement {
  const insets = useSafeAreaInsets();
  const theme = useResolvedTheme();
  const [code, setCode] = useState<string>(initialCode ?? '');
  const target: FriendUserSummary | undefined = lookupMutation.data;
  const error: Error | null = lookupMutation.error ?? createRequestMutation.error ?? null;
  const normalizedCode: string = code.trim().replace(/[\s-]/g, '').toUpperCase();

  useEffect((): void => {
    setCode(initialCode ?? '');
  }, [initialCode]);
  const sentRequestForTarget: boolean = Boolean(
    target &&
      (outgoingRequests.some(
        (request: FriendRequestItem): boolean => request.targetUserId === target.userId && request.status === 'PENDING',
      ) ||
        (createRequestMutation.data?.targetUserId === target.userId &&
          createRequestMutation.data.status === 'PENDING')),
  );
  const acceptedRequestForTarget: boolean = Boolean(
    target &&
      createRequestMutation.data?.targetUserId === target.userId &&
      (createRequestMutation.data.status === 'ACCEPTED' || createRequestMutation.data.status === 'AUTO_ACCEPTED'),
  );
  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="overFullScreen"
      onRequestClose={onClose}
      accessibilityViewIsModal
    >
      <KeyboardAvoidingView className="flex-1 bg-background" behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          contentContainerStyle={{ paddingTop: insets.top + Spacing.md, paddingBottom: insets.bottom + Spacing.lg }}
          keyboardShouldPersistTaps="handled"
          className="flex-1 px-md"
        >
          <View className="mb-lg flex-row items-center justify-between">
            <Text className="font-allo-bold text-headline-md" accessibilityRole="header">
              Add friend
            </Text>
            <IconButton accessibilityLabel="Close Add friend" onPress={onClose}>
              <X size={20} />
            </IconButton>
          </View>
          <Text className="mb-2 text-label-md text-foreground">Friend Code</Text>
          <TextInput
            accessibilityLabel="Friend Code"
            value={code}
            onChangeText={setCode}
            autoCapitalize="characters"
            autoCorrect={false}
            maxLength={14}
            placeholder="XXXX XXXX XXXX"
            placeholderTextColor={Colors[theme]['muted-foreground']}
            className="h-touch rounded-lg border border-input bg-background px-md text-input-md text-foreground"
          />
          <Text className="mt-1 text-label-sm text-muted-foreground">12 characters.</Text>
          <View className="mt-sm">
            <Button
              variant="outline"
              disabled={normalizedCode.length === 0 || lookupMutation.isPending}
              loading={lookupMutation.isPending}
              onPress={(): void => void onLookup(code)}
            >
              Find friend
            </Button>
          </View>
          {error && (
            <Text accessibilityLiveRegion="polite" className="mt-md text-body-md text-destructive">
              {getFriendErrorMessage(error, 'Unable to look up this Friend Code.')}
            </Text>
          )}
          {target && (
            <Card className="mt-lg">
              <Text className="mb-sm text-label-md uppercase tracking-widest text-muted-foreground">
                Safe profile preview
              </Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Open profile for ${target.displayName}`}
                onPress={(): void => onOpenProfile(target.userId)}
                className="flex-row items-center active:opacity-70"
              >
                <Avatar src={target.displayPicture} name={target.displayName} size="md" />
                <View className="ml-md min-w-0 flex-1">
                  <Text className="font-allo-semibold text-body-lg" numberOfLines={1}>
                    {target.displayName}
                  </Text>
                  <Text className="text-body-md text-muted-foreground" numberOfLines={1}>
                    @{target.username}
                  </Text>
                </View>
                <ChevronRight size={20} className="text-muted-foreground" />
              </Pressable>
              <View className="mt-lg">
                <Button
                  disabled={
                    isLoadingOutgoingRequests ||
                    createRequestMutation.isPending ||
                    sentRequestForTarget ||
                    acceptedRequestForTarget
                  }
                  loading={createRequestMutation.isPending}
                  onPress={(): void => void onSendRequest(normalizedCode)}
                  leftIcon={<UserPlus />}
                >
                  {getFriendRequestButtonLabel(sentRequestForTarget, acceptedRequestForTarget)}
                </Button>
              </View>
            </Card>
          )}
          {requestNotice && (
            <Text accessibilityLiveRegion="polite" className="mt-md text-body-md text-primary-text">
              {requestNotice}
            </Text>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </Modal>
  );
}

interface SegmentContentProps {
  segment: FriendsHubViewSegment;
  requestDirection: FriendRequestDirection;
  summaries: ChatConversationSummary[];
  friends: FriendUserSummary[];
  requests: FriendRequestItem[];
  isLoading: boolean;
  error: Error | null;
  hasNextPage: boolean;
  isFetchingNextPage: boolean;
  onOpenSummary: (summary: ChatConversationSummary) => void;
  onOpenProfile: (userId: string) => void;
  onRequestDirectionChange: (direction: FriendRequestDirection) => void;
  onAcceptRequest: (attemptId: string) => void;
  onRejectRequest: (attemptId: string) => void;
  onRevokeRequest: (attemptId: string) => void;
  onRetry: () => void | Promise<void>;
  onLoadMore: () => void | Promise<void>;
  requestMutationPending: boolean;
  variant: ChatsVariant;
  eventCards: EventChatCardData[];
  searching: boolean;
}

function getSegmentItemCount({ segment, summaries, friends, requests }: SegmentContentProps): number {
  switch (segment) {
    case 'chats':
      return summaries.length;
    case 'friends':
      return friends.length;
    case 'requests':
      return requests.length;
  }
}

function getSegmentLoadingMessage(segment: FriendsHubViewSegment): string {
  switch (segment) {
    case 'chats':
      return 'Loading chats';
    case 'friends':
      return 'Loading friends';
    case 'requests':
      return 'Loading requests';
  }
}

function RequestSegment({
  requestDirection,
  requests,
  onOpenProfile,
  onRequestDirectionChange,
  onAcceptRequest,
  onRejectRequest,
  onRevokeRequest,
  requestMutationPending,
}: Pick<
  SegmentContentProps,
  | 'requestDirection'
  | 'requests'
  | 'onOpenProfile'
  | 'onRequestDirectionChange'
  | 'onAcceptRequest'
  | 'onRejectRequest'
  | 'onRevokeRequest'
  | 'requestMutationPending'
>): ReactElement {
  const emptyMessage: string =
    requestDirection === 'incoming' ? 'No incoming friend requests.' : 'No outgoing friend requests.';
  return (
    <View>
      <View
        accessibilityRole="tablist"
        accessibilityLabel="Friend request direction"
        className="mb-xs flex-row gap-md px-xs"
      >
        {REQUEST_DIRECTIONS.map(({ value, label }): ReactElement => {
          const selected: boolean = value === requestDirection;
          return (
            <Pressable
              key={value}
              accessibilityRole="tab"
              accessibilityState={{ selected }}
              onPress={(): void => onRequestDirectionChange(value)}
              hitSlop={{ top: 4, bottom: 4, left: 8, right: 8 }}
              className="h-10 justify-center active:opacity-60"
            >
              <Text
                className={`text-body-md ${selected ? 'font-allo-semibold text-foreground' : 'text-muted-foreground'}`}
              >
                {label}
              </Text>
            </Pressable>
          );
        })}
      </View>
      {requests.length === 0 ? (
        <Empty message={emptyMessage} />
      ) : (
        requests.map(
          (request: FriendRequestItem): ReactElement => (
            <RequestRow
              key={request.attemptId}
              request={request}
              direction={requestDirection}
              isPending={requestMutationPending}
              onOpenProfile={(): void => onOpenProfile(request.user.userId)}
              onAccept={(): void => onAcceptRequest(request.attemptId)}
              onReject={(): void => onRejectRequest(request.attemptId)}
              onRevoke={(): void => onRevokeRequest(request.attemptId)}
            />
          ),
        )
      )}
    </View>
  );
}

function FriendsSegment({
  friends,
  onOpenProfile,
  searching,
}: Pick<SegmentContentProps, 'friends' | 'onOpenProfile' | 'searching'>): ReactElement {
  if (friends.length === 0) return <Empty message={searching ? 'No friends match.' : 'You have no friends yet.'} />;
  return (
    <View>
      {friends.map(
        (friend: FriendUserSummary): ReactElement => (
          <FriendRow key={friend.userId} friend={friend} onOpen={(): void => onOpenProfile(friend.userId)} />
        ),
      )}
    </View>
  );
}

function ChatSegment({
  summaries,
  hasNextPage,
  isFetchingNextPage,
  onOpenSummary,
  onLoadMore,
  variant,
  eventCards,
  searching,
}: Pick<
  SegmentContentProps,
  | 'summaries'
  | 'hasNextPage'
  | 'isFetchingNextPage'
  | 'onOpenSummary'
  | 'onLoadMore'
  | 'variant'
  | 'eventCards'
  | 'searching'
>): ReactElement {
  if (summaries.length === 0) return <Empty message={searching ? 'No chats match.' : 'No chats yet.'} />;
  const eventsByChat = new Map<string, CardEvent | null>(
    eventCards.map((card: EventChatCardData): [string, CardEvent | null] => [card.summary.conversationId, card.ganap]),
  );
  const rows: ChatConversationSummary[] =
    variant === 'C'
      ? summaries.filter((summary: ChatConversationSummary): boolean => summary.type === 'DIRECT')
      : summaries;
  return (
    <View>
      {variant === 'C' ? <EventChatGrid cards={eventCards} onOpen={onOpenSummary} /> : null}
      {variant === 'C' && rows.length > 0 ? (
        <Text accessibilityRole="header" className="px-xs pb-xs font-allo-semibold text-label-md text-muted-foreground">
          Messages
        </Text>
      ) : null}
      {rows.map(
        (summary: ChatConversationSummary): ReactElement => (
          <ChatSummaryRow
            key={summary.conversationId}
            summary={summary}
            event={eventsByChat.get(summary.conversationId) ?? null}
            onOpen={(): void => onOpenSummary(summary)}
          />
        ),
      )}
      {hasNextPage && (
        <Button variant="outline" loading={isFetchingNextPage} disabled={isFetchingNextPage} onPress={onLoadMore}>
          Load more chats
        </Button>
      )}
    </View>
  );
}

function SegmentContent(props: SegmentContentProps): ReactElement {
  const itemCount: number = getSegmentItemCount(props);
  if (props.isLoading && itemCount === 0) {
    return <Loading message={getSegmentLoadingMessage(props.segment)} />;
  }
  if (props.error && itemCount === 0) {
    return <ErrorView error={props.error} onRetry={(): void => void props.onRetry()} />;
  }
  switch (props.segment) {
    case 'requests':
      return <RequestSegment {...props} />;
    case 'friends':
      return <FriendsSegment {...props} />;
    case 'chats':
      return <ChatSegment {...props} />;
  }
}

/**
 * Renders the four-tab Friends surface with server-owned feeds and lazy social modals.
 *
 * @param props - Query data and route-owned actions
 * @returns Safe-area Friends hub with Chats, Friends, and Requests segments
 */
export function FriendsHubView({
  segment,
  requestDirection,
  summaries,
  friends,
  presence,
  requests,
  outgoingRequests,
  isLoadingOutgoingRequests,
  isLoading,
  error,
  isRefreshing,
  hasNextPage,
  isFetchingNextPage,
  isCodeOpen,
  initialFriendCode,
  codeQuery,
  isAddFriendOpen,
  lookupMutation,
  createRequestMutation,
  requestNotice,
  onSegmentChange,
  onRequestDirectionChange,
  onOpenSummary,
  onOpenProfile,
  isRegeneratingCode,
  isRequestActionPending,
  onOpenSettings,
  onOpenCode,
  onCloseCode,
  onRegenerateCode,
  onShareCode,
  onOpenAddFriend,
  onCloseAddFriend,
  onLookup,
  onSendRequest,
  onAcceptRequest,
  onRejectRequest,
  onRevokeRequest,
  onRefresh,
  onRetry,
  onLoadMore,
  variant,
  demo,
}: FriendsHubViewProps): ReactElement {
  const { contentClearance } = useTabBarInsets();
  const theme = useResolvedTheme();
  const muted: string = Colors[theme]['muted-foreground'];
  const [search, setSearch] = useState<string>('');
  const [isMenuOpen, setIsMenuOpen] = useState<boolean>(false);
  const needle: string = search.trim().toLowerCase();
  const { scrolled, onScroll } = useScrollEdge(needle);
  const matches = (...names: string[]): boolean =>
    needle === '' || names.some((name: string): boolean => name.toLowerCase().includes(needle));
  const demoData = useChatsDemo(demo);
  const shownSummaries: ChatConversationSummary[] = [...demoData.summaries, ...summaries].filter(
    (summary: ChatConversationSummary): boolean =>
      summary.type === 'EVENT' ? matches(summary.title) : matches(summary.friend.displayName, summary.friend.username),
  );
  const shownFriends: FriendUserSummary[] = friends.filter((friend: FriendUserSummary): boolean =>
    matches(friend.displayName, friend.username),
  );
  const shownPresence: FriendUserSummary[] = [...demoData.presence, ...presence].filter(
    (friend: FriendUserSummary): boolean => matches(friend.displayName, friend.username),
  );
  const eventCards: EventChatCardData[] = useEventChatCards(shownSummaries, demoData.events);
  return (
    <View className="flex-1 bg-background">
      <ScreenHeader
        title="Chats"
        centered
        scrolled={scrolled}
        right={
          <>
            <IconButton accessibilityLabel="Add friend" onPress={onOpenAddFriend}>
              <UserPlus size={20} color={muted} />
            </IconButton>
            <IconButton accessibilityLabel="More options" onPress={(): void => setIsMenuOpen(true)}>
              <Ellipsis size={20} color={muted} />
            </IconButton>
          </>
        }
      >
        <View className="px-md pb-sm">
          <Glass variant="strong" rim="sm" className="h-touch flex-row items-center pl-md pr-xs">
            <Search size={18} color={muted} />
            <TextInput
              value={search}
              onChangeText={setSearch}
              placeholder="Search event chats or friends"
              placeholderTextColor={muted}
              accessibilityLabel="Search event chats or friends"
              returnKeyType="search"
              className="ml-sm flex-1 self-stretch text-input-md text-foreground"
            />
            {search.length > 0 ? (
              <IconButton
                size="sm"
                variant="ghost"
                accessibilityLabel="Clear search"
                onPress={(): void => setSearch('')}
              >
                <X size={18} color={muted} />
              </IconButton>
            ) : null}
          </Glass>
        </View>
      </ScreenHeader>
      <ScrollView
        className="flex-1"
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        onScroll={onScroll}
        scrollEventThrottle={16}
        refreshControl={
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={(): void => void onRefresh()}
            colors={[Colors[theme]['primary-text']]}
            tintColor={Colors[theme]['primary-text']}
            progressBackgroundColor={Colors[theme].card}
          />
        }
        contentContainerStyle={{ paddingTop: Spacing.xs, paddingBottom: contentClearance + (__DEV__ ? 56 : 0) }}
      >
        <ActiveFriends friends={shownPresence} onOpenProfile={onOpenProfile} />
        {variant === 'A' ? <EventChatCarousel cards={eventCards} onOpen={onOpenSummary} /> : null}
        {variant === 'B' ? <EventChatFeatured cards={eventCards} onOpen={onOpenSummary} /> : null}
        <View className="px-md">
          <View accessibilityLabel="Chats section" className="mb-md flex-row gap-xs">
            {HUB_SECTIONS.map(
              ({ value, label }): ReactElement => (
                <Chip
                  key={value}
                  label={label}
                  selected={segment === value}
                  onPress={(): void => onSegmentChange(value)}
                />
              ),
            )}
          </View>
          <SegmentContent
            segment={segment}
            requestDirection={requestDirection}
            summaries={shownSummaries}
            friends={shownFriends}
            requests={requests}
            isLoading={isLoading}
            error={error}
            hasNextPage={hasNextPage}
            isFetchingNextPage={isFetchingNextPage}
            onOpenSummary={onOpenSummary}
            onOpenProfile={onOpenProfile}
            onRequestDirectionChange={onRequestDirectionChange}
            onAcceptRequest={onAcceptRequest}
            onRejectRequest={onRejectRequest}
            onRevokeRequest={onRevokeRequest}
            onRetry={onRetry}
            onLoadMore={onLoadMore}
            requestMutationPending={isRequestActionPending}
            variant={variant}
            eventCards={eventCards}
            searching={needle !== ''}
          />
          {requestNotice && !isAddFriendOpen && (
            <Text accessibilityLiveRegion="polite" className="mt-md text-body-md text-primary-text">
              {requestNotice}
            </Text>
          )}
          <CodeModal
            visible={isCodeOpen}
            query={codeQuery}
            isRegenerating={isRegeneratingCode}
            onClose={onCloseCode}
            onRegenerate={onRegenerateCode}
            onShare={onShareCode}
          />
          <AddFriendModal
            visible={isAddFriendOpen}
            initialCode={initialFriendCode}
            lookupMutation={lookupMutation}
            createRequestMutation={createRequestMutation}
            outgoingRequests={outgoingRequests}
            isLoadingOutgoingRequests={isLoadingOutgoingRequests}
            requestNotice={requestNotice}
            onClose={onCloseAddFriend}
            onLookup={onLookup}
            onSendRequest={onSendRequest}
            onOpenProfile={onOpenProfile}
          />
        </View>
      </ScrollView>
      <HeaderMenu
        visible={isMenuOpen}
        onClose={(): void => setIsMenuOpen(false)}
        onOpenCode={onOpenCode}
        onOpenSettings={onOpenSettings}
      />
      <PrototypeSwitcher variants={CHATS_VARIANTS} current={variant} demo={demo} />
    </View>
  );
}
