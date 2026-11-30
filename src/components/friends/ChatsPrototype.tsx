import { Image } from 'expo-image';
import { Calendar } from 'lucide-react-native';
import { type ReactElement, useMemo, useState } from 'react';
import { FlatList, type ListRenderItemInfo, Pressable, ScrollView, useWindowDimensions, View } from 'react-native';
import { useImage } from 'react-native-skia';
import { Glass } from '@/components/common/Glass';
import { useLiveGlassEnabled } from '@/components/common/GlassBackdrop';
import { Text } from '@/components/common/Text';
import { BorderRadius, Colors, Spacing } from '@/constants/theme';
import { useEventTime } from '@/hooks/useEventTime';
import { useGanaps } from '@/hooks/useGanaps';
import { useJoinedGanaps } from '@/hooks/useJoinedGanaps';
import { useResolvedTheme } from '@/hooks/useResolvedTheme';
import type { ChatConversationSummary, DirectChatSummary, EventChatSummary } from '@/types/chat.types';
import type { FriendUserSummary } from '@/types/friends.types';
import type { GanapListItem } from '@/types/ganap.types';
import type { JoinedGanap } from '@/types/profile.types';
import { isHappeningNow } from '@/utils/event-sections';
import { formatFeedEventTimeRange } from '@/utils/formatting';
import { resolveEventLogo, resolveImageUrl } from '@/utils/image-url';

/**
 * PROTOTYPE (#311, DS-307): the three Chats variants the `?variant=` switcher cycles. A is a carousel, B a featured
 * card plus a logo strip, C a two-across grid inside the Chats segment.
 */
export const CHATS_VARIANTS = [
  { key: 'A', name: 'Carousel' },
  { key: 'B', name: 'Featured + strip' },
  { key: 'C', name: 'Grid in Chats' },
] as const;

/** A variant key. */
export type ChatsVariant = (typeof CHATS_VARIANTS)[number]['key'];

/**
 * Reads a `?variant=` value, falling back to A.
 */
export function toChatsVariant(value: unknown): ChatsVariant {
  return value === 'B' || value === 'C' ? value : 'A';
}

/** How many event chats the A and B highlights show. */
const HIGHLIGHT_LIMIT = 6;

/** The event fields a card draws. */
export type CardEvent = Pick<
  JoinedGanap,
  'id' | 'title' | 'startDate' | 'endDate' | 'coverImage' | 'bannerImage' | 'mapPinImage'
>;

/** An event chat with the event it belongs to, when the User's joined list has it. */
export interface EventChatCardData {
  summary: EventChatSummary;
  ganap: CardEvent | null;
  live: boolean;
}

/**
 * Narrows a chat summary to an event chat.
 */
export function isEventChat(summary: ChatConversationSummary): summary is EventChatSummary {
  return summary.type === 'EVENT';
}

/**
 * The User's event chats with their events, ordered live first, then unread, then most recent message.
 *
 * @param summaries - The loaded chat summaries, already filtered by the search.
 * @returns Every event chat in that order.
 */
export function useEventChatCards(
  summaries: ChatConversationSummary[],
  extraEvents: readonly CardEvent[] = [],
): EventChatCardData[] {
  const joined = useJoinedGanaps(50, { time: 'ALL' });
  const now: Date = useEventTime();
  return useMemo((): EventChatCardData[] => {
    const byId = new Map<string, CardEvent>(
      [...joined.items, ...extraEvents].map((ganap: CardEvent): [string, CardEvent] => [ganap.id, ganap]),
    );
    const recency = (card: EventChatCardData): number =>
      new Date(card.summary.lastMessage?.sentAt ?? card.summary.updatedAt).getTime() || 0;
    return summaries
      .filter(isEventChat)
      .map((summary: EventChatSummary): EventChatCardData => {
        const ganap: CardEvent | null = byId.get(summary.ganapId) ?? null;
        return { summary, ganap, live: ganap ? isHappeningNow(ganap, now) : false };
      })
      .sort(
        (a: EventChatCardData, b: EventChatCardData): number =>
          Number(b.live) - Number(a.live) ||
          Number(b.summary.unreadCount > 0) - Number(a.summary.unreadCount > 0) ||
          recency(b) - recency(a),
      );
  }, [extraEvents, joined.items, now, summaries]);
}

/**
 * How long ago a message was sent, in a few characters.
 */
export function formatAgo(value: string, now: Date): string {
  const minutes: number = Math.floor((now.getTime() - new Date(value).getTime()) / 60000);
  if (Number.isNaN(minutes)) return '';
  if (minutes < 1) return 'now';
  if (minutes < 60) return `${minutes}m`;
  if (minutes < 60 * 24) return `${Math.floor(minutes / 60)}h`;
  return `${Math.floor(minutes / (60 * 24))}d`;
}

/**
 * The last message, as the card previews it.
 */
function previewOf(summary: EventChatSummary): string {
  if (!summary.lastMessage) return 'No messages yet. Say hi.';
  if (summary.lastMessage.type === 'IMAGE') return 'Photo';
  if (summary.lastMessage.type === 'UNSENT') return 'Message unsent';
  return summary.lastMessage.preview;
}

/**
 * When the event is, or that it is live.
 */
function whenOf(card: EventChatCardData): string {
  if (card.live) return 'Live now';
  if (!card.ganap) return 'Event chat';
  return formatFeedEventTimeRange(card.ganap.startDate, card.ganap.endDate);
}

/**
 * The screen-reader label for a card.
 */
function labelOf(card: EventChatCardData): string {
  const unread: string = card.summary.unreadCount > 0 ? `${card.summary.unreadCount} unread` : '';
  return [`Event chat: ${card.summary.title}`, whenOf(card), unread, previewOf(card.summary)]
    .filter(Boolean)
    .join(', ');
}

/**
 * The event's banner, blurred behind the card, or `null` for the Solid tier.
 */
function useCardBackdrop(ganap: CardEvent | null): ReturnType<typeof useImage> {
  const liveGlass: boolean = useLiveGlassEnabled();
  const banner: string | null = ganap
    ? (resolveImageUrl(ganap.bannerImage) ?? resolveImageUrl(ganap.coverImage))
    : null;
  return useImage(liveGlass && banner ? banner : null);
}

/**
 * The event's logo in a rounded tile, or a calendar when it has none.
 */
export function EventLogo({
  ganap,
  size,
  round = false,
}: {
  ganap: CardEvent | null;
  size: number;
  round?: boolean;
}): ReactElement {
  const theme = useResolvedTheme();
  const logo: string | null = ganap ? resolveEventLogo(ganap) : null;
  const contain: boolean = Boolean(ganap && resolveImageUrl(ganap.mapPinImage));
  return (
    <View
      className={`items-center justify-center overflow-hidden bg-muted ${round ? 'rounded-full' : 'rounded-lg'}`}
      style={{ width: size, height: size }}
    >
      {logo ? (
        <Image
          source={{ uri: logo }}
          contentFit={contain ? 'contain' : 'cover'}
          style={{ width: '100%', height: '100%' }}
        />
      ) : (
        <Calendar size={Math.round(size / 2.4)} color={Colors[theme]['on-glass-muted']} />
      )}
    </View>
  );
}

/**
 * The unread count in a small filled capsule.
 */
export function UnreadBadge({ count }: { count: number }): ReactElement | null {
  if (count <= 0) return null;
  return (
    <View className="min-w-6 items-center rounded-full bg-primary px-xs py-0.5">
      <Text className="font-allo-bold text-label-sm text-primary-foreground">{count > 99 ? '99+' : String(count)}</Text>
    </View>
  );
}

/**
 * "Live now" with a dot, or the event's time.
 */
function When({ card }: { card: EventChatCardData }): ReactElement {
  if (!card.live) {
    return (
      <Text className="text-label-md text-muted-foreground" numberOfLines={1}>
        {whenOf(card)}
      </Text>
    );
  }
  return (
    <View className="flex-row items-center gap-xs">
      <View className="h-2 w-2 rounded-full bg-primary" />
      <Text className="font-allo-semibold text-label-md text-primary-text">Live now</Text>
    </View>
  );
}

/** The wide card's height at the default text size, in dp. */
const WIDE_HEIGHT = 148;

/**
 * The wide event chat card used by A and B: logo, title, time and unread count on top, the last message
 * under them, glass over the event's blurred banner. Fixed height so a row of them lines up.
 */
function EventChatCard({
  card,
  width,
  onOpen,
}: {
  card: EventChatCardData;
  width?: number;
  onOpen: () => void;
}): ReactElement {
  const cover = useCardBackdrop(card.ganap);
  const [pressed, setPressed] = useState<boolean>(false);
  const { fontScale } = useWindowDimensions();
  const now: Date = useEventTime();
  const { summary } = card;
  return (
    <View style={width ? { width } : undefined}>
      <Glass variant="strong" rim="md" radius={BorderRadius.xl} image={cover} pressed={pressed}>
        <Pressable
          onPress={onOpen}
          onPressIn={(): void => setPressed(true)}
          onPressOut={(): void => setPressed(false)}
          accessibilityRole="button"
          accessibilityLabel={labelOf(card)}
          className="gap-sm p-md"
          style={{ height: Math.ceil(WIDE_HEIGHT * Math.max(1, fontScale)) }}
        >
          <View className="flex-row items-center gap-sm">
            <EventLogo ganap={card.ganap} size={44} />
            <View className="min-w-0 flex-1">
              <Text className="font-allo-bold text-body-lg text-foreground" numberOfLines={1}>
                {summary.title}
              </Text>
              <When card={card} />
            </View>
            <UnreadBadge count={summary.unreadCount} />
          </View>
          <Text
            className={`flex-1 text-body-md ${summary.unreadCount > 0 ? 'text-foreground' : 'text-muted-foreground'}`}
            numberOfLines={2}
          >
            {previewOf(summary)}
          </Text>
          <Text className="text-label-sm text-muted-foreground" numberOfLines={1}>
            {summary.readOnlyReason
              ? 'Read only'
              : summary.lastMessage
                ? `Last message ${formatAgo(summary.lastMessage.sentAt, now)}`
                : ' '}
          </Text>
        </Pressable>
      </Glass>
    </View>
  );
}

/**
 * A section label in the Events list style.
 */
function SectionLabel({ children }: { children: string }): ReactElement {
  return (
    <Text accessibilityRole="header" className="px-xs pb-xs font-allo-semibold text-label-md text-muted-foreground">
      {children}
    </Text>
  );
}

/**
 * Variant A: the top event chats as a carousel of wide cards, the next one peeking in from the right.
 *
 * @param props - The ordered event chats and the open handler.
 * @returns The carousel, or `null` without event chats.
 */
export function EventChatCarousel({
  cards,
  onOpen,
}: {
  cards: EventChatCardData[];
  onOpen: (summary: EventChatSummary) => void;
}): ReactElement | null {
  const { width } = useWindowDimensions();
  if (cards.length === 0) return null;
  const shown: EventChatCardData[] = cards.slice(0, HIGHLIGHT_LIMIT);
  const cardWidth: number = shown.length === 1 ? width - Spacing.md * 2 : width - Spacing.md * 2 - 40;
  return (
    <View className="mb-md">
      <View className="px-md">
        <SectionLabel>Event chats</SectionLabel>
      </View>
      <FlatList
        horizontal
        data={shown}
        keyExtractor={(card: EventChatCardData): string => card.summary.conversationId}
        showsHorizontalScrollIndicator={false}
        snapToInterval={cardWidth + Spacing.sm}
        decelerationRate="fast"
        disableIntervalMomentum
        contentContainerStyle={{ paddingHorizontal: Spacing.md, paddingBottom: Spacing.sm, gap: Spacing.sm }}
        renderItem={({ item }: ListRenderItemInfo<EventChatCardData>): ReactElement => (
          <EventChatCard card={item} width={cardWidth} onOpen={(): void => onOpen(item.summary)} />
        )}
      />
    </View>
  );
}

/**
 * Variant B: the most pressing event chat as one wide card, the rest as a strip of event logos with unread dots.
 *
 * @param props - The ordered event chats and the open handler.
 * @returns The featured card and strip, or `null` without event chats.
 */
export function EventChatFeatured({
  cards,
  onOpen,
}: {
  cards: EventChatCardData[];
  onOpen: (summary: EventChatSummary) => void;
}): ReactElement | null {
  const [first, ...rest] = cards.slice(0, HIGHLIGHT_LIMIT);
  if (!first) return null;
  return (
    <View className="mb-md">
      <View className="px-md">
        <SectionLabel>Event chats</SectionLabel>
        <EventChatCard card={first} onOpen={(): void => onOpen(first.summary)} />
      </View>
      {rest.length > 0 ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerClassName="gap-md px-md pt-sm">
          {rest.map(
            (card: EventChatCardData): ReactElement => (
              <Pressable
                key={card.summary.conversationId}
                accessibilityRole="button"
                accessibilityLabel={labelOf(card)}
                onPress={(): void => onOpen(card.summary)}
                className="w-16 items-center active:opacity-70"
              >
                <View
                  className={`rounded-full p-0.5 ${card.live ? 'border-2 border-primary' : 'border-2 border-transparent'}`}
                >
                  <EventLogo ganap={card.ganap} size={48} round />
                  {card.summary.unreadCount > 0 ? (
                    <View className="absolute right-0 top-0 h-3.5 w-3.5 rounded-full border-2 border-background bg-primary" />
                  ) : null}
                </View>
                <Text
                  className="mt-xs w-16 text-center text-label-sm text-foreground"
                  numberOfLines={1}
                  ellipsizeMode="tail"
                >
                  {card.summary.title.length > 9 ? `${card.summary.title.slice(0, 8).trimEnd()}…` : card.summary.title}
                </Text>
              </Pressable>
            ),
          )}
        </ScrollView>
      ) : null}
    </View>
  );
}

/**
 * One two-across tile in variant C: logo and unread count, the title on two lines, then the time.
 */
function EventChatTile({
  card,
  width,
  onOpen,
}: {
  card: EventChatCardData;
  width: number;
  onOpen: () => void;
}): ReactElement {
  const cover = useCardBackdrop(card.ganap);
  const [pressed, setPressed] = useState<boolean>(false);
  const { fontScale } = useWindowDimensions();
  return (
    <View style={{ width }}>
      <Glass variant="strong" rim="md" radius={BorderRadius.xl} image={cover} pressed={pressed}>
        <Pressable
          onPress={onOpen}
          onPressIn={(): void => setPressed(true)}
          onPressOut={(): void => setPressed(false)}
          accessibilityRole="button"
          accessibilityLabel={labelOf(card)}
          className="gap-xs p-sm"
          style={{ height: Math.ceil(152 * Math.max(1, fontScale)) }}
        >
          <View className="flex-row items-start justify-between">
            <EventLogo ganap={card.ganap} size={40} />
            <UnreadBadge count={card.summary.unreadCount} />
          </View>
          <Text className="font-allo-bold text-body-md text-foreground" numberOfLines={2}>
            {card.summary.title}
          </Text>
          <View className="mt-auto">
            <When card={card} />
          </View>
        </Pressable>
      </Glass>
    </View>
  );
}

/**
 * Variant C: every event chat as two-across tiles at the top of the Chats segment.
 *
 * @param props - The ordered event chats and the open handler.
 * @returns The grid, or `null` without event chats.
 */
export function EventChatGrid({
  cards,
  onOpen,
}: {
  cards: EventChatCardData[];
  onOpen: (summary: EventChatSummary) => void;
}): ReactElement | null {
  const { width } = useWindowDimensions();
  if (cards.length === 0) return null;
  const tileWidth: number = Math.floor((width - Spacing.md * 2 - Spacing.sm) / 2);
  return (
    <View className="mb-md">
      <SectionLabel>Event chats</SectionLabel>
      <View className="flex-row flex-wrap gap-sm">
        {cards.map(
          (card: EventChatCardData): ReactElement => (
            <EventChatTile
              key={card.summary.conversationId}
              card={card}
              width={tileWidth}
              onOpen={(): void => onOpen(card.summary)}
            />
          ),
        )}
      </View>
    </View>
  );
}

/** Stand-in chat data for judging the layouts on an account with no chats. */
export interface ChatsDemo {
  summaries: ChatConversationSummary[];
  presence: FriendUserSummary[];
  events: CardEvent[];
}

const DEMO_LINES: readonly string[] = [
  'Doors open at 5, line is already at the gate',
  'Anyone bringing extra chairs?',
  'Parking is full on the east side, use the mall lot',
  'See you all there!',
  'The organizers just posted the schedule',
  'Is the venue pet friendly?',
];
const DEMO_UNREAD: readonly number[] = [4, 0, 12, 0, 1, 0];
const DEMO_PEOPLE: readonly string[] = ['Bea Santos', 'Migs Lopez', 'Ria Tan', 'Jules Cruz', 'Ana Reyes'];
const EMPTY_DEMO: ChatsDemo = { summaries: [], presence: [], events: [] };

/**
 * PROTOTYPE ONLY. Six public events as event chats (the first one live), two direct chats and five active
 * friends, so the variants can be judged at real density. Nothing is written to the server.
 *
 * @param enabled - `?demo=1`.
 * @returns The stand-in data, empty when off.
 */
export function useChatsDemo(enabled: boolean): ChatsDemo {
  const feed = useGanaps();
  const now: Date = useEventTime();
  return useMemo((): ChatsDemo => {
    if (!enabled) return EMPTY_DEMO;
    const minutesAgo = (minutes: number): string => new Date(now.getTime() - minutes * 60000).toISOString();
    const events: CardEvent[] = feed.items.slice(0, 6).map(
      (item: GanapListItem, index: number): CardEvent => ({
        id: item.id,
        title: item.title,
        coverImage: item.coverImage,
        mapPinImage: item.mapPinImage,
        bannerImage: null,
        startDate: index === 0 ? minutesAgo(60) : item.startDate,
        endDate: index === 0 ? minutesAgo(-120) : item.endDate,
      }),
    );
    const people: FriendUserSummary[] = DEMO_PEOPLE.map(
      (name: string, index: number): FriendUserSummary => ({
        userId: `demo-user-${index}`,
        username: name.toLowerCase().replace(' ', '.'),
        displayName: name,
        displayPicture: null,
      }),
    );
    const eventChats: EventChatSummary[] = events.map(
      (event: CardEvent, index: number): EventChatSummary => ({
        conversationId: `demo-${event.id}`,
        type: 'EVENT',
        ganapId: event.id,
        title: event.title,
        lastMessage: {
          id: `demo-m-${index}`,
          type: 'TEXT',
          preview: DEMO_LINES[index] ?? '',
          sentAt: minutesAgo(index * 47 + 3),
        },
        unreadCount: DEMO_UNREAD[index] ?? 0,
        canRead: true,
        canSend: true,
        updatedAt: minutesAgo(index * 47 + 3),
      }),
    );
    const directChats: DirectChatSummary[] = people.slice(0, 2).map(
      (friend: FriendUserSummary, index: number): DirectChatSummary => ({
        conversationId: `demo-direct-${index}`,
        type: 'DIRECT',
        friend,
        lastMessage: {
          id: `demo-d-${index}`,
          type: 'TEXT',
          preview: index === 0 ? 'You going tonight?' : 'Haha same',
          sentAt: minutesAgo(20 + index * 300),
        },
        unreadCount: index === 0 ? 2 : 0,
        latestOutgoingSeenAt: null,
        canRead: true,
        canSend: true,
        updatedAt: minutesAgo(20 + index * 300),
      }),
    );
    return { summaries: [...eventChats, ...directChats], presence: people, events };
  }, [enabled, feed.items, now]);
}
