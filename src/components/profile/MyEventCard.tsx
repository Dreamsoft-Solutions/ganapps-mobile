import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { Bookmark, Calendar, Clock } from 'lucide-react-native';
import { type ReactElement, useState } from 'react';
import { type AccessibilityActionEvent, Pressable, useWindowDimensions, View } from 'react-native';
import { useImage } from 'react-native-skia';
import { Glass } from '@/components/common/Glass';
import { useLiveGlassEnabled } from '@/components/common/GlassBackdrop';
import { IconButton } from '@/components/common/IconButton';
import { Text } from '@/components/common/Text';
import { Routes } from '@/constants/routes';
import { BorderRadius, Colors, Spacing } from '@/constants/theme';
import { useResolvedTheme } from '@/hooks/useResolvedTheme';
import type { BusinessGanap } from '@/types/business.types';
import type { GanapListItem, RegistrationStatus } from '@/types/ganap.types';
import type { JoinedGanap, SavedGanap } from '@/types/profile.types';
import { formatFeedEventTimeRange } from '@/utils/formatting';
import { resolveEventLogo, resolveImageUrl } from '@/utils/image-url';

/** What a joined registration reads as on the card. */
const REGISTRATION_LABELS: Record<RegistrationStatus, string> = {
  PENDING: 'Requested',
  REGISTERED: 'Going',
  WAITLISTED: 'Waitlisted',
  CANCELLED: 'Cancelled',
  REJECTED: 'Rejected',
  ATTENDED: 'Attended',
  EVICTED: 'Removed',
};

/** Fills the thumbnail. `expo-image` drops a `className`, so this is a style. */
const FILL = { width: '100%', height: '100%' } as const;

/** The thumbnail's side, in dp. */
const THUMB_SIZE = 96;

/** A friend's Going event. The server shares no organizer or images for it, so the card draws without them. */
export type FriendGoingEvent = Pick<SavedGanap, 'id' | 'title' | 'startDate' | 'endDate'>;

/** Props for {@link MyEventCard}. */
export interface MyEventCardProps {
  /**
   * A joined event (shows its registration and feedback form), a saved one (shows the save toggle), a Business's
   * event on its organization page, a Ganap on the feed Home, or a friend's Going event (no organizer line,
   * calendar thumbnail).
   */
  ganap: JoinedGanap | SavedGanap | BusinessGanap | GanapListItem | FriendGoingEvent;
  /** A muted note after the status, such as `In 3 days` or `Saved today`; `null` for none. */
  note: string | null;
  /** Opens the event. */
  onPress: () => void;
  /** Removes a saved event. Draws the filled bookmark at the top right. */
  onUnsave?: () => void;
  /** Draws the organizer line and its "View organizer" action. Off on the organizer's own page. Defaults to `true`. */
  showOrganizer?: boolean;
}

/**
 * Narrows a My events row to a joined one.
 */
function isJoined(
  ganap: JoinedGanap | SavedGanap | BusinessGanap | GanapListItem | FriendGoingEvent,
): ganap is JoinedGanap {
  return 'registrationStatus' in ganap;
}

/**
 * Narrows to an event that carries its organizer and images.
 */
function isListed(
  ganap: JoinedGanap | SavedGanap | BusinessGanap | GanapListItem | FriendGoingEvent,
): ganap is JoinedGanap | SavedGanap | BusinessGanap | GanapListItem {
  return 'businessId' in ganap;
}

/**
 * One event on the Events tab: the event's logo (its map pin image) on the left and its details on the
 * right, on a glass card over its banner, blurred, so each event tints its own row. Both fall back to the
 * cover image, as the event page does. Without any image, or with live glass off, the card draws the Solid
 * tier and the thumbnail shows a calendar.
 *
 * Every card is the same height: the thumbnail's height at the default text size, growing with the system
 * font scale so four lines always fit. The title takes one line, and an unanswered feedback form shows as
 * "Feedback form waiting" on the status line. The card has one action, opening the event, where answering
 * the form leads; the organizer is text, not a second target in the middle of it. Screen readers get one
 * button for the event with a "View organizer" action; the save toggle is its own control beside it.
 *
 * @param props - The event, its note, the open handler and the optional unsave handler.
 * @returns The event card.
 * @example
 * <MyEventCard ganap={item} note={formatEventDistance(item)} onPress={(): void => open(item.id)} />
 */
export function MyEventCard({ ganap, note, onPress, onUnsave, showOrganizer = true }: MyEventCardProps): ReactElement {
  const theme = useResolvedTheme();
  const router = useRouter();
  const liveGlass: boolean = useLiveGlassEnabled();
  const listed: JoinedGanap | SavedGanap | BusinessGanap | GanapListItem | null = isListed(ganap) ? ganap : null;
  const organizer: string | null = listed && showOrganizer ? listed.businessName : null;
  const pinUrl: string | null = resolveImageUrl(listed?.mapPinImage);
  const logo: string | null = listed ? resolveEventLogo(listed) : null;
  const banner: string | null = listed
    ? (resolveImageUrl('bannerImage' in listed ? listed.bannerImage : null) ?? resolveImageUrl(listed.coverImage))
    : null;
  const cover = useImage(liveGlass && banner ? banner : null);
  const [pressed, setPressed] = useState<boolean>(false);
  const { fontScale } = useWindowDimensions();
  const cardHeight: number = Spacing.sm * 2 + Math.ceil(THUMB_SIZE * Math.max(1, fontScale));
  const joined: JoinedGanap | null = isJoined(ganap) ? ganap : null;
  const status: string | null = joined ? REGISTRATION_LABELS[joined.registrationStatus] : null;
  const time: string = formatFeedEventTimeRange(ganap.startDate, ganap.endDate);
  const viewBusinessLabel: string | null = organizer ? `View ${organizer} organization profile` : null;
  const muted: string = Colors[theme]['on-glass-muted'];
  const saveColor: string = Colors[theme].save;
  const feedback: 'open' | 'sent' | null =
    joined?.hasPostAttendanceForm !== true || joined.registrationStatus !== 'ATTENDED'
      ? null
      : joined.postAttendanceFormSubmittedAt
        ? 'sent'
        : 'open';
  const noteLine: string | null =
    feedback === 'open' ? 'Feedback form waiting' : feedback === 'sent' ? 'Feedback sent' : note;
  const noteTone: string = feedback === 'open' ? 'font-allo-semibold text-primary-text' : '';

  const openBusiness = (): void => {
    if (listed) router.push(Routes.businessProfile(listed.businessId, 'my-events'));
  };

  return (
    <View className="mb-sm">
      <Glass variant="strong" radius={BorderRadius.xl} image={cover} pressed={pressed}>
        <Pressable
          onPress={onPress}
          onPressIn={(): void => setPressed(true)}
          onPressOut={(): void => setPressed(false)}
          accessibilityRole="button"
          accessibilityLabel={[ganap.title, time, organizer, status, noteLine].filter(Boolean).join(', ')}
          accessibilityActions={viewBusinessLabel ? [{ name: 'viewBusiness', label: viewBusinessLabel }] : undefined}
          onAccessibilityAction={(event: AccessibilityActionEvent): void => {
            if (event.nativeEvent.actionName === 'viewBusiness') openBusiness();
          }}
          className="flex-row items-center gap-md p-sm"
          style={{ height: cardHeight }}
        >
          <View className="overflow-hidden rounded-lg bg-muted" style={{ width: THUMB_SIZE, height: THUMB_SIZE }}>
            {logo ? (
              <Image source={{ uri: logo }} contentFit={pinUrl ? 'contain' : 'cover'} style={FILL} />
            ) : (
              <View className="h-full w-full items-center justify-center">
                <Calendar size={26} color={muted} />
              </View>
            )}
          </View>

          <View className={`min-w-0 flex-1 gap-1 ${onUnsave ? 'pr-xl' : ''}`}>
            <Text className="font-allo-bold text-body-xl text-foreground" numberOfLines={1}>
              {ganap.title}
            </Text>
            <View className="flex-row items-center gap-xs">
              <Clock size={14} color={muted} />
              <Text className="flex-1 text-body-md text-muted-foreground" numberOfLines={1}>
                {time}
              </Text>
            </View>
            {organizer ? (
              <Text className="text-body-md text-muted-foreground" numberOfLines={1}>
                {organizer}
              </Text>
            ) : null}
            {status || noteLine ? (
              <Text className="text-label-md text-muted-foreground" numberOfLines={1}>
                {status ? <Text className="font-allo-bold text-label-md text-foreground">{status}</Text> : null}
                {status && noteLine ? ' · ' : null}
                {noteLine ? <Text className={`text-label-md ${noteTone}`}>{noteLine}</Text> : null}
              </Text>
            ) : null}
          </View>
        </Pressable>
      </Glass>

      {onUnsave ? (
        <View className="absolute right-xs top-xs">
          <IconButton
            size="sm"
            variant="ghost"
            selected
            onPress={onUnsave}
            accessibilityLabel={`Remove ${ganap.title} from saved events`}
          >
            <Bookmark size={18} color={saveColor} fill={saveColor} />
          </IconButton>
        </View>
      ) : null}
    </View>
  );
}
