import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { Bookmark, Calendar, Clock } from 'lucide-react-native';
import { type ReactElement, useState } from 'react';
import { type AccessibilityActionEvent, Pressable, View } from 'react-native';
import { useImage } from 'react-native-skia';
import { Glass } from '@/components/common/Glass';
import { useLiveGlassEnabled } from '@/components/common/GlassBackdrop';
import { IconButton } from '@/components/common/IconButton';
import { Text } from '@/components/common/Text';
import { Routes } from '@/constants/routes';
import { BorderRadius, Colors, Spacing } from '@/constants/theme';
import { useResolvedTheme } from '@/hooks/useResolvedTheme';
import type { RegistrationStatus } from '@/types/ganap.types';
import type { JoinedGanap, SavedGanap } from '@/types/profile.types';
import { formatFeedEventTimeRange } from '@/utils/formatting';
import { resolveImageUrl } from '@/utils/image-url';

/** What a joined registration reads as on the card. */
const REGISTRATION_LABELS: Record<RegistrationStatus, string> = {
  PENDING: 'Pending',
  REGISTERED: 'Going',
  WAITLISTED: 'Waitlisted',
  CANCELLED: 'Cancelled',
  REJECTED: 'Rejected',
  ATTENDED: 'Attended',
  EVICTED: 'Removed',
};

/** Fills the thumbnail. `expo-image` drops a `className`, so this is a style. */
const FILL = { width: '100%', height: '100%' } as const;

/** Every card is this tall, the thumbnail plus its padding, so the list reads as an even column. */
const CARD_HEIGHT: number = 96 + Spacing.sm * 2;

/** Room the feedback pill takes at the end of the organizer and status lines. */
const PILL_ROOM = { paddingRight: 92 } as const;

/** Props for {@link MyEventCard}. */
export interface MyEventCardProps {
  /** A joined event (shows its registration and feedback form) or a saved one (shows the save toggle). */
  ganap: JoinedGanap | SavedGanap;
  /** A muted note after the status, such as `In 3 days` or `Saved today`; `null` for none. */
  note: string | null;
  /** Opens the event. */
  onPress: () => void;
  /** Removes a saved event. Draws the filled bookmark at the top right. */
  onUnsave?: () => void;
}

/**
 * Narrows a My events row to a joined one.
 */
function isJoined(ganap: JoinedGanap | SavedGanap): ganap is JoinedGanap {
  return 'registrationStatus' in ganap;
}

/**
 * One event on the Events tab: the event's logo (its map pin image) on the left and its details on the
 * right, on a glass card over its banner, blurred, so each event tints its own row. Both fall back to the
 * cover image, as the event page does. Without any image, or with live glass off, the card draws the Solid
 * tier and the thumbnail shows a calendar.
 *
 * Every card is the same height: the title takes one line and the feedback form is a pill on the status
 * line, not a button below. Screen readers get one button for the event with a "View organizer" action;
 * the save toggle and the feedback pill are their own controls beside it.
 *
 * @param props - The event, its note, the open handler and the optional unsave handler.
 * @returns The event card.
 * @example
 * <MyEventCard ganap={item} note={formatEventDistance(item)} onPress={(): void => open(item.id)} />
 */
export function MyEventCard({ ganap, note, onPress, onUnsave }: MyEventCardProps): ReactElement {
  const theme = useResolvedTheme();
  const router = useRouter();
  const liveGlass: boolean = useLiveGlassEnabled();
  const coverUrl: string | null = resolveImageUrl(ganap.coverImage);
  const pinUrl: string | null = resolveImageUrl(ganap.mapPinImage);
  const logo: string | null = pinUrl ?? coverUrl;
  const banner: string | null = resolveImageUrl(ganap.bannerImage) ?? coverUrl;
  const cover = useImage(liveGlass && banner ? banner : null);
  const [pressed, setPressed] = useState<boolean>(false);
  const joined: JoinedGanap | null = isJoined(ganap) ? ganap : null;
  const status: string | null = joined ? REGISTRATION_LABELS[joined.registrationStatus] : null;
  const time: string = formatFeedEventTimeRange(ganap.startDate, ganap.endDate);
  const viewBusinessLabel = `View ${ganap.businessName} organization profile`;
  const muted: string = Colors[theme]['on-glass-muted'];
  const saveColor: string = Colors[theme].save;
  const feedback: 'open' | 'sent' | null =
    joined?.hasPostAttendanceForm !== true || joined.registrationStatus !== 'ATTENDED'
      ? null
      : joined.postAttendanceFormSubmittedAt
        ? 'sent'
        : 'open';
  const noteLine: string | null = feedback === 'sent' ? [note, 'Feedback sent'].filter(Boolean).join(' · ') : note;

  const openBusiness = (): void => {
    router.push(Routes.businessProfile(ganap.businessId, 'my-events'));
  };

  return (
    <View className="mb-sm">
      <Glass variant="strong" rim="md" radius={BorderRadius.xl} image={cover} pressed={pressed}>
        <Pressable
          onPress={onPress}
          onPressIn={(): void => setPressed(true)}
          onPressOut={(): void => setPressed(false)}
          accessibilityRole="button"
          accessibilityLabel={[ganap.title, time, ganap.businessName, status, noteLine].filter(Boolean).join(', ')}
          accessibilityActions={[{ name: 'viewBusiness', label: viewBusinessLabel }]}
          onAccessibilityAction={(event: AccessibilityActionEvent): void => {
            if (event.nativeEvent.actionName === 'viewBusiness') openBusiness();
          }}
          className="flex-row items-center gap-md p-sm"
          style={{ height: CARD_HEIGHT }}
        >
          <View className="h-24 w-24 overflow-hidden rounded-lg bg-muted">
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
            <Pressable
              onPress={openBusiness}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel={viewBusinessLabel}
              className="max-w-full self-start active:opacity-70"
              style={feedback === 'open' ? PILL_ROOM : undefined}
            >
              <Text className="text-body-md text-muted-foreground" numberOfLines={1}>
                {ganap.businessName}
              </Text>
            </Pressable>
            {status || noteLine ? (
              <Text
                className="text-label-md text-muted-foreground"
                style={feedback === 'open' ? PILL_ROOM : undefined}
                numberOfLines={1}
              >
                {status ? <Text className="font-allo-bold text-label-md text-foreground">{status}</Text> : null}
                {status && noteLine ? ' · ' : null}
                {noteLine}
              </Text>
            ) : null}
          </View>
        </Pressable>
      </Glass>

      {feedback === 'open' && joined ? (
        <View className="absolute bottom-sm right-sm">
          <Pressable
            onPress={(): void => router.push(Routes.ganapFeedback(joined.id, 'form'))}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={`Answer the feedback form for ${ganap.title}`}
          >
            {({ pressed: pillPressed }: { pressed: boolean }): ReactElement => (
              <Glass variant="tint" rim="hair" pressed={pillPressed} className="h-7 justify-center px-sm">
                <Text className="font-allo-semibold text-label-md">Feedback</Text>
              </Glass>
            )}
          </Pressable>
        </View>
      ) : null}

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
