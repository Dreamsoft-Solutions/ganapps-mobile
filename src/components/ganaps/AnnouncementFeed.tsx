import { BellRing, type LucideIcon, Megaphone, RefreshCw, SmilePlus } from 'lucide-react-native';
import type { ReactElement } from 'react';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated';
import { Button } from '@/components/common/Button';
import { Card } from '@/components/common/Card';
import { Text } from '@/components/common/Text';
import { Colors, type ThemeColor } from '@/constants/theme';
import { useResolvedTheme } from '@/hooks/useResolvedTheme';
import type { ReactionCount, ReactionSummary, ReactionType } from '@/types/chat.types';
import type { AnnouncementType, GanapAnnouncement } from '@/types/ganap.types';
import { CHAT_REACTION_OPTIONS, getReactionAccessibilityLabel } from '@/utils/chat-engagement';
import { formatDateTime } from '@/utils/formatting';

/** Updates shown at first, and added by each "Show earlier updates". */
export const ANNOUNCEMENT_FEED_STEP: number = 5;

/** A reaction count pill draws 32dp; this lifts its touch target to 48dp (ADR 0005). */
const PILL_HIT_SLOP = { top: 8, bottom: 8, left: 4, right: 4 } as const;

interface AnnouncementTypeMeta {
  label: string;
  Icon: LucideIcon;
  /** Tonal ink, readable on `card` in both themes (DESIGN.md, Tonal status badges). */
  ink: ThemeColor;
  inkClassName: string;
}

const ANNOUNCEMENT_TYPES: Record<AnnouncementType, AnnouncementTypeMeta> = {
  GENERAL: { label: 'General', Icon: Megaphone, ink: 'info-foreground', inkClassName: 'text-info-foreground' },
  REMINDER: { label: 'Reminder', Icon: BellRing, ink: 'warning-foreground', inkClassName: 'text-warning-foreground' },
  UPDATE: { label: 'Update', Icon: RefreshCw, ink: 'notice-foreground', inkClassName: 'text-notice-foreground' },
};

function glyphOf(type: ReactionType): string {
  return CHAT_REACTION_OPTIONS.find((option): boolean => option.value === type)?.glyph ?? '';
}

/**
 * The acknowledgements under one update: only the reactions people used, as glyph-and-count pills (yours is
 * outlined), then a quiet React button that opens the five choices.
 */
function QuietReactions({
  summary,
  isPending,
  onSelect,
}: {
  summary: ReactionSummary;
  isPending: boolean;
  onSelect: (reaction: ReactionType | null) => void;
}): ReactElement {
  const theme = useResolvedTheme();
  const [open, setOpen] = useState<boolean>(false);
  const used: ReactionCount[] = summary.counts.filter((entry: ReactionCount): boolean => entry.count > 0);
  const pick = (reaction: ReactionType | null): void => {
    setOpen(false);
    onSelect(reaction);
  };

  return (
    <View className="mt-sm gap-xs">
      <View
        className="flex-row flex-wrap items-center gap-xs"
        accessibilityRole="toolbar"
        accessibilityLabel="Announcement acknowledgement"
      >
        {used.map((entry: ReactionCount): ReactElement => {
          const mine: boolean = summary.myReaction === entry.type;
          return (
            <Pressable
              key={entry.type}
              accessibilityRole="button"
              accessibilityLabel={`${getReactionAccessibilityLabel(entry.type, mine)}, ${entry.count}`}
              accessibilityState={{ selected: mine, disabled: isPending, busy: isPending }}
              disabled={isPending}
              hitSlop={PILL_HIT_SLOP}
              onPress={(): void => pick(mine ? null : entry.type)}
              style={{ height: 32 }}
              className={`flex-row items-center gap-1 rounded-full px-sm active:opacity-70 ${
                mine ? 'border border-primary-text bg-card' : 'bg-muted'
              }`}
            >
              <Text accessible={false} className="text-label-md">
                {glyphOf(entry.type)}
              </Text>
              <Text
                className="font-allo-semibold text-label-md text-muted-foreground"
                style={{ fontVariant: ['tabular-nums'] }}
              >
                {entry.count > 99 ? '99+' : String(entry.count)}
              </Text>
            </Pressable>
          );
        })}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="React to this update"
          accessibilityState={{ expanded: open, disabled: isPending }}
          disabled={isPending}
          hitSlop={PILL_HIT_SLOP}
          onPress={(): void => setOpen(!open)}
          style={{ height: 32 }}
          className={`items-center justify-center rounded-full px-xs active:opacity-70 ${open ? 'bg-muted' : ''}`}
        >
          <SmilePlus size={18} color={Colors[theme]['muted-foreground']} />
        </Pressable>
      </View>
      {open && (
        <Animated.View
          entering={FadeIn.duration(150)}
          exiting={FadeOut.duration(100)}
          className="flex-row self-start rounded-full bg-muted p-1"
        >
          {CHAT_REACTION_OPTIONS.map((option): ReactElement => {
            const mine: boolean = summary.myReaction === option.value;
            return (
              <Pressable
                key={option.value}
                accessibilityRole="button"
                accessibilityLabel={getReactionAccessibilityLabel(option.value, mine)}
                accessibilityState={{ selected: mine }}
                onPress={(): void => pick(mine ? null : option.value)}
                className={`min-h-touch min-w-touch items-center justify-center rounded-full active:opacity-70 ${
                  mine ? 'bg-card' : ''
                }`}
              >
                <Text accessible={false} className="text-headline-sm">
                  {option.glyph}
                </Text>
              </Pressable>
            );
          })}
        </Animated.View>
      )}
    </View>
  );
}

/**
 * One update in the feed: its type and time, the title, the message and the acknowledgements.
 *
 * @param props - The announcement, the reaction handler and whether its reaction is saving.
 * @returns The update.
 */
function AnnouncementItem({
  announcement,
  isPending,
  onReaction,
}: {
  announcement: GanapAnnouncement;
  isPending: boolean;
  onReaction: (reaction: ReactionType | null) => void;
}): ReactElement {
  const theme = useResolvedTheme();
  const meta: AnnouncementTypeMeta = ANNOUNCEMENT_TYPES[announcement.type];
  const title: string | null = announcement.title?.trim() || null;
  return (
    <View testID="announcement-item">
      <View className="flex-row flex-wrap items-center gap-1">
        <meta.Icon size={14} color={Colors[theme][meta.ink]} />
        <Text className={`font-allo-semibold text-label-md ${meta.inkClassName}`}>{meta.label}</Text>
        <Text className="text-label-md text-muted-foreground">{`· ${formatDateTime(announcement.createdAt)}`}</Text>
      </View>
      {title && <Text className="mt-xs font-allo-semibold text-headline-sm">{title}</Text>}
      <Text className="mt-xs text-body-md">{announcement.content}</Text>
      {announcement.reactionSummary && (
        <QuietReactions summary={announcement.reactionSummary} isPending={isPending} onSelect={onReaction} />
      )}
    </View>
  );
}

/** Props for {@link AnnouncementFeed}. */
export interface AnnouncementFeedProps {
  /** Loaded announcements, newest first. */
  announcements: GanapAnnouncement[];
  /** The server's total, for the "Show earlier updates" count. */
  total: number;
  hasNextPage: boolean;
  isFetchingNextPage: boolean;
  isFetchNextPageError: boolean;
  onLoadMore: () => void | Promise<void>;
  onRetryNextPage: () => void | Promise<void>;
  onReaction: (announcement: GanapAnnouncement, reaction: ReactionType | null) => void;
  /** The announcement whose reaction is saving. */
  reactionPendingId: string | null;
}

/**
 * The Event Hub's updates as one solid card, split by hairlines. It shows the newest five and pages the rest
 * in with "Show earlier updates", fetching the next server page once the loaded ones run out.
 *
 * @param props - The announcements, paging state and reaction handlers.
 * @returns The feed card.
 * @example
 * <AnnouncementFeed announcements={items} total={12} hasNextPage={false} ... />
 */
export function AnnouncementFeed({
  announcements,
  total,
  hasNextPage,
  isFetchingNextPage,
  isFetchNextPageError,
  onLoadMore,
  onRetryNextPage,
  onReaction,
  reactionPendingId,
}: AnnouncementFeedProps): ReactElement {
  const [visible, setVisible] = useState<number>(ANNOUNCEMENT_FEED_STEP);
  const shown: GanapAnnouncement[] = announcements.slice(0, visible);
  const remaining: number = Math.max(total, announcements.length) - shown.length;
  const waitingForPage: boolean = visible > announcements.length && (hasNextPage || isFetchingNextPage);

  const showEarlier = (): void => {
    const next: number = visible + ANNOUNCEMENT_FEED_STEP;
    setVisible(next);
    if (next > announcements.length && hasNextPage && !isFetchingNextPage) void onLoadMore();
  };

  return (
    <Card testID="announcement-list">
      {shown.map(
        (announcement: GanapAnnouncement, index: number): ReactElement => (
          <View key={announcement.id}>
            {index > 0 && <View className="my-md h-px bg-border" />}
            <AnnouncementItem
              announcement={announcement}
              isPending={reactionPendingId === announcement.id}
              onReaction={(reaction: ReactionType | null): void => onReaction(announcement, reaction)}
            />
          </View>
        ),
      )}
      {isFetchNextPageError ? (
        <View className="mt-md items-center gap-xs border-t border-border pt-sm">
          <Text accessibilityLiveRegion="polite" className="text-center text-body-md text-muted-foreground">
            Earlier updates could not be loaded.
          </Text>
          <Button
            variant="link"
            onPress={(): void => {
              void onRetryNextPage();
            }}
          >
            Try again
          </Button>
        </View>
      ) : remaining > 0 || waitingForPage ? (
        <View className="mt-md border-t border-border pt-xs">
          <Button variant="link" loading={waitingForPage} disabled={waitingForPage} onPress={showEarlier}>
            {remaining > 0
              ? `Show ${Math.min(remaining, ANNOUNCEMENT_FEED_STEP)} earlier ${remaining === 1 ? 'update' : 'updates'}`
              : 'Loading earlier updates'}
          </Button>
        </View>
      ) : null}
    </Card>
  );
}
