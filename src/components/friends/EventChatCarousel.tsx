import { Image } from 'expo-image';
import { Calendar } from 'lucide-react-native';
import { type ReactElement, useState } from 'react';
import { FlatList, type ListRenderItemInfo, Pressable, useWindowDimensions, View } from 'react-native';
import { useImage } from 'react-native-skia';
import { Glass } from '@/components/common/Glass';
import { useLiveGlassEnabled } from '@/components/common/GlassBackdrop';
import { Text } from '@/components/common/Text';
import { BorderRadius, Colors, Spacing } from '@/constants/theme';
import { useEventTime } from '@/hooks/useEventTime';
import { useResolvedTheme } from '@/hooks/useResolvedTheme';
import type { ChatConversationSummary, EventChatSummary } from '@/types/chat.types';
import { formatChatAgo, isEventChatLive, summaryPreview } from '@/utils/chat';
import { formatFeedEventTimeRange } from '@/utils/formatting';
import { resolveEventLogo, resolveImageUrl } from '@/utils/image-url';

/** How many event chats the carousel shows; the Chats list keeps the rest. */
export const EVENT_CHAT_CAROUSEL_LIMIT = 6;

/** A card's height at the default text size, in dp. It grows with the system font scale. */
const CARD_HEIGHT = 156;

/** How much of the next card shows at the right edge, in dp. */
const PEEK = 40;

/** Cards stop growing past this on tablets and in landscape, in dp. */
const CARD_MAX_WIDTH = 400;

/** The event fields a logo tile reads. */
type EventImages = Pick<EventChatSummary, 'mapPinImage' | 'coverImage'>;

/**
 * Picks the event chats the carousel shows: live first, then unread, then the most recent message, at most six.
 *
 * @param summaries - The loaded Chats list.
 * @param now - The current time, from `useEventTime`.
 * @returns The carousel's event chats, in order.
 * @example
 * const cards = pickCarouselChats(summaries, now);
 */
export function pickCarouselChats(summaries: readonly ChatConversationSummary[], now: Date): EventChatSummary[] {
  const recency = (summary: EventChatSummary): number =>
    new Date(summary.lastMessage?.sentAt ?? summary.updatedAt).getTime() || 0;
  return summaries
    .filter((summary: ChatConversationSummary): summary is EventChatSummary => summary.type === 'EVENT')
    .map((summary: EventChatSummary): { summary: EventChatSummary; live: boolean } => ({
      summary,
      live: isEventChatLive(summary, now),
    }))
    .sort(
      (a, b): number =>
        Number(b.live) - Number(a.live) ||
        Number(b.summary.unreadCount > 0) - Number(a.summary.unreadCount > 0) ||
        recency(b.summary) - recency(a.summary),
    )
    .slice(0, EVENT_CHAT_CAROUSEL_LIMIT)
    .map(({ summary }): EventChatSummary => summary);
}

/**
 * The event's logo (its map pin image, else its cover) in a rounded tile, or a calendar without one.
 *
 * @param props - The event's images and the tile's side in dp.
 * @returns The logo tile.
 * @example
 * <EventLogo event={summary} size={44} />
 */
export function EventLogo({ event, size }: { event: EventImages; size: number }): ReactElement {
  const theme = useResolvedTheme();
  const logo: string | null = resolveEventLogo(event);
  return (
    <View
      className="items-center justify-center overflow-hidden rounded-lg bg-muted"
      style={{ width: size, height: size }}
    >
      {logo ? (
        <Image
          source={{ uri: logo }}
          contentFit={resolveImageUrl(event.mapPinImage) ? 'contain' : 'cover'}
          style={{ width: '100%', height: '100%' }}
        />
      ) : (
        <Calendar size={Math.round(size / 2.4)} color={Colors[theme]['on-glass-muted']} />
      )}
    </View>
  );
}

/**
 * The unread count in a small `primary` capsule; nothing when there is none.
 *
 * @param props - The unread count.
 * @returns The badge, or `null`.
 * @example
 * <UnreadBadge count={summary.unreadCount} />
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
 * When the event is, or "Live now" with a dot while it runs.
 */
function EventWhen({ summary, live }: { summary: EventChatSummary; live: boolean }): ReactElement {
  if (live) {
    return (
      <View className="flex-row items-center gap-xs">
        <View className="h-2 w-2 rounded-full bg-primary" />
        <Text className="font-allo-semibold text-label-md text-primary-text">Live now</Text>
      </View>
    );
  }
  return (
    <Text className="text-label-md text-muted-foreground" numberOfLines={1}>
      {summary.startDate ? formatFeedEventTimeRange(summary.startDate, summary.endDate) : 'Event chat'}
    </Text>
  );
}

/**
 * One event chat card: logo, title, time and unread count, then two lines of the last message and a
 * footer with the member count and how long ago it came, on glass over the event's blurred banner.
 */
function EventChatCard({
  summary,
  width,
  now,
  onOpen,
}: {
  summary: EventChatSummary;
  width: number;
  now: Date;
  onOpen: () => void;
}): ReactElement {
  const liveGlass: boolean = useLiveGlassEnabled();
  const banner: string | null = resolveImageUrl(summary.bannerImage) ?? resolveImageUrl(summary.coverImage);
  const cover = useImage(liveGlass && banner ? banner : null);
  const [pressed, setPressed] = useState<boolean>(false);
  const { fontScale } = useWindowDimensions();
  const live: boolean = isEventChatLive(summary, now);
  const preview: string = summaryPreview(summary);
  const unread: boolean = summary.unreadCount > 0;
  const members: string | null =
    summary.memberCount === undefined
      ? null
      : `${summary.memberCount} ${summary.memberCount === 1 ? 'member' : 'members'}`;
  const footer: string = [
    summary.readOnlyReason ? 'Read only' : members,
    summary.lastMessage ? formatChatAgo(summary.lastMessage.sentAt, now) : null,
  ]
    .filter(Boolean)
    .join(' · ');
  const when: string = live
    ? 'Live now'
    : summary.startDate
      ? formatFeedEventTimeRange(summary.startDate, summary.endDate)
      : '';

  return (
    <View style={{ width }}>
      <Glass variant="strong" rim="md" radius={BorderRadius.xl} image={cover} pressed={pressed}>
        <Pressable
          onPress={onOpen}
          onPressIn={(): void => setPressed(true)}
          onPressOut={(): void => setPressed(false)}
          accessibilityRole="button"
          accessibilityLabel={[
            `Event chat: ${summary.title}`,
            when,
            unread ? `${summary.unreadCount} unread` : '',
            preview,
          ]
            .filter(Boolean)
            .join(', ')}
          className="gap-sm p-md"
          style={{ height: Math.ceil(CARD_HEIGHT * Math.max(1, fontScale)) }}
        >
          <View className="flex-row items-center gap-sm">
            <EventLogo event={summary} size={44} />
            <View className="min-w-0 flex-1">
              <Text className="font-allo-bold text-body-lg text-foreground" numberOfLines={1}>
                {summary.title}
              </Text>
              <EventWhen summary={summary} live={live} />
            </View>
            <UnreadBadge count={summary.unreadCount} />
          </View>
          <Text
            className={`flex-1 text-body-md ${unread ? 'text-foreground' : 'text-muted-foreground'}`}
            numberOfLines={2}
          >
            {preview}
          </Text>
          <Text className="text-label-sm text-muted-foreground" numberOfLines={1}>
            {footer || ' '}
          </Text>
        </Pressable>
      </Glass>
    </View>
  );
}

/**
 * The Chats tab's event chats as a carousel of glass cards over each event's banner, one snapping into
 * place at a time with the next peeking in. A single card takes the full width.
 *
 * @param props - The cards from {@link pickCarouselChats} and the open handler.
 * @returns The carousel with its "Event chats" label, or `null` without event chats.
 * @example
 * <EventChatCarousel chats={pickCarouselChats(summaries, now)} onOpen={openSummary} />
 */
export function EventChatCarousel({
  chats,
  onOpen,
}: {
  chats: EventChatSummary[];
  onOpen: (summary: EventChatSummary) => void;
}): ReactElement | null {
  const { width } = useWindowDimensions();
  const now: Date = useEventTime();
  if (chats.length === 0) return null;
  const cardWidth: number = Math.min(
    chats.length === 1 ? width - Spacing.md * 2 : width - Spacing.md * 2 - PEEK,
    CARD_MAX_WIDTH,
  );
  return (
    <View className="mb-md">
      <Text
        accessibilityRole="header"
        className="mx-md px-xs pb-xs font-allo-semibold text-label-md text-muted-foreground"
      >
        Event chats
      </Text>
      <FlatList
        horizontal
        data={chats}
        keyExtractor={(summary: EventChatSummary): string => summary.conversationId}
        showsHorizontalScrollIndicator={false}
        snapToInterval={cardWidth + Spacing.sm}
        decelerationRate="fast"
        disableIntervalMomentum
        contentContainerStyle={{ paddingHorizontal: Spacing.md, paddingBottom: Spacing.sm, gap: Spacing.sm }}
        renderItem={({ item }: ListRenderItemInfo<EventChatSummary>): ReactElement => (
          <EventChatCard summary={item} width={cardWidth} now={now} onOpen={(): void => onOpen(item)} />
        )}
      />
    </View>
  );
}
