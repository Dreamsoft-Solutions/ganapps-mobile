import { Image } from 'expo-image';
import { UserCheck } from 'lucide-react-native';
import type { ReactElement, ReactNode } from 'react';
import { useState } from 'react';
import { View } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { Avatar } from '@/components/common/Avatar';
import { Button } from '@/components/common/Button';
import { Text } from '@/components/common/Text';
import { ProfileBanner } from '@/components/profile/ProfileBanner';
import { formatInterestLabel } from '@/constants/interests';
import { Colors, Spacing } from '@/constants/theme';
import { useResolvedTheme } from '@/hooks/useResolvedTheme';
import type { FriendUserSummary } from '@/types/friends.types';
import type { GanapDetail } from '@/types/ganap.types';

/**
 * Shared pieces of the Ganap detail and Event Hub screens (DESIGN.md, Ganap detail and Event Hub): the
 * cover, the tonal status badge, static tag chips and the rows of the solid details card.
 */

type StatusTone = 'info' | 'notice' | 'warning' | 'neutral';

/** Status labels from `getGanapActionModel` and `getGanapLifecycleLabel`, by tonal family; others are neutral. */
const STATUS_TONES: Readonly<Record<string, StatusTone>> = {
  Going: 'info',
  Hosting: 'info',
  Attended: 'info',
  'Event in progress': 'info',
  'Event has started': 'info',
  Requested: 'notice',
  'On the waitlist': 'notice',
  'Registration incomplete': 'notice',
  'Request declined': 'warning',
  Removed: 'warning',
  'Registration cancelled': 'warning',
  'Event cancelled': 'warning',
  'Event unavailable': 'warning',
  Cancelled: 'warning',
};

/** Fill and ink always come as a pair (DESIGN.md, Tonal status badges). */
const STATUS_TONE_CLASSES = {
  info: { fill: 'bg-info', ink: 'text-info-foreground' },
  notice: { fill: 'bg-notice', ink: 'text-notice-foreground' },
  warning: { fill: 'bg-warning', ink: 'text-warning-foreground' },
  neutral: { fill: 'bg-muted', ink: 'text-muted-foreground' },
} satisfies Record<StatusTone, { fill: string; ink: string }>;

/** How far the scrim behind the status bar and header controls reaches below the status bar, in dp. */
const COVER_SCRIM_HEIGHT: number = 112;

/** Width of a details row's icon, so hairlines can inset to the text column. */
const ROW_ICON_SIZE: number = 20;

/** A soft scrim from the top edge, so the light status bar and the glass controls read over any photo. */
function CoverScrim({ height }: { height: number }): ReactElement {
  return (
    <Svg pointerEvents="none" width="100%" height={height} style={{ position: 'absolute', top: 0, left: 0 }}>
      <Defs>
        <LinearGradient id="event-cover-scrim" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={Colors.dark.background} stopOpacity={0.55} />
          <Stop offset="1" stopColor={Colors.dark.background} stopOpacity={0} />
        </LinearGradient>
      </Defs>
      <Rect width="100%" height="100%" fill="url(#event-cover-scrim)" />
    </Svg>
  );
}

/**
 * A Ganap's photo full-bleed under the status bar, for a `CoverHeader` to float over. With no photo, or one
 * that fails, it draws the shared Ganapps banner, which is dark in both themes, so the light status bar
 * always reads.
 *
 * @param props - The Ganap and the cover's height below the status bar, in dp.
 * @returns The cover.
 * @example
 * <EventCover ganap={ganap} height={288} />
 */
export function EventCover({ ganap, height }: { ganap: GanapDetail; height: number }): ReactElement {
  const insets = useSafeAreaInsets();
  const reducedMotion = useReducedMotion();
  const sourceUrl: string | null = ganap.bannerImage || ganap.coverImage || null;
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const hasPhoto: boolean = sourceUrl !== null && sourceUrl !== failedUrl;

  return (
    <View className="overflow-hidden bg-muted" style={{ height: height + insets.top }}>
      {hasPhoto && sourceUrl ? (
        <>
          <Image
            source={{ uri: sourceUrl }}
            style={{ width: '100%', height: '100%' }}
            contentFit="cover"
            transition={reducedMotion ? 0 : 200}
            accessibilityLabel={`${ganap.title} event image`}
            onError={(): void => setFailedUrl(sourceUrl)}
          />
          <CoverScrim height={insets.top + COVER_SCRIM_HEIGHT} />
        </>
      ) : (
        <ProfileBanner />
      )}
    </View>
  );
}

/**
 * A Ganap status (Going, Requested, Done) as a tonal badge: `info`, `notice`, `warning` or neutral `muted`.
 *
 * @param props - The status label and an optional test ID.
 * @returns The badge.
 * @example
 * <StatusBadge label="Going" />
 */
export function StatusBadge({ label, testID }: { label: string; testID?: string }): ReactElement {
  const tone = STATUS_TONE_CLASSES[STATUS_TONES[label] ?? 'neutral'];
  return (
    <View testID={testID} className={`rounded-full px-sm py-1 ${tone.fill}`}>
      <Text className={`font-allo-semibold text-label-md ${tone.ink}`}>{label}</Text>
    </View>
  );
}

/**
 * An interest tag as a static chip on solid ground: `background` with an `input` outline (DESIGN.md, Chips).
 *
 * @param props - The interest tag.
 * @returns The chip.
 */
export function TagChip({ tag }: { tag: string }): ReactElement {
  return (
    <View className="rounded-full border border-input bg-background px-sm py-1">
      <Text className="text-label-md text-foreground">{formatInterestLabel(tag)}</Text>
    </View>
  );
}

/**
 * A hairline between rows of a details card, inset to the text column.
 *
 * @returns The divider.
 */
export function RowDivider(): ReactElement {
  return <View className="my-xs h-px bg-border" style={{ marginLeft: ROW_ICON_SIZE + Spacing.md }} />;
}

/**
 * One row of a details card: a 20dp `primary-text` icon, a label and its value.
 *
 * @param props - Icon, label, value and optional lines under the value.
 * @returns A details row with wrapping text.
 * @example
 * <DetailRow icon={<Calendar size={20} color={colors['primary-text']} />} label="Date" value={schedule.dateLabel} />
 */
export function DetailRow({
  icon,
  label,
  value,
  children,
}: {
  icon: ReactElement;
  label: string;
  value: string;
  children?: ReactNode;
}): ReactElement {
  return (
    <View className="min-h-touch flex-row items-start gap-md py-xs">
      <View className="mt-1">{icon}</View>
      <View className="min-w-0 flex-1">
        <Text className="text-label-md text-muted-foreground">{label}</Text>
        <Text className="mt-1 text-body-md text-foreground">{value}</Text>
        {children}
      </View>
    </View>
  );
}

/**
 * Formats the concise social proof for friends who shared they are Going.
 *
 * @param friends - Privacy-filtered friends Going.
 * @param hasMore - Whether more friends are available than were loaded.
 * @returns A sentence such as `Ana and 2 friends are going`.
 */
export function getFriendsGoingLabel(friends: FriendUserSummary[], hasMore: boolean): string {
  const firstName: string | undefined = friends[0]?.displayName;
  if (!firstName) return 'No friends have shared that they are going.';
  if (hasMore) return `${firstName} and more friends are going`;
  if (friends.length === 1) return `${firstName} is going`;
  return `${firstName} and ${String(friends.length - 1)} ${friends.length === 2 ? 'friend' : 'friends'} are going`;
}

/** Props for {@link FriendsGoingRow}. */
export interface FriendsGoingRowProps {
  friends: FriendUserSummary[];
  isLoading: boolean;
  error: Error | null;
  hasMore: boolean;
  /** Shows a Retry button beside the error copy. */
  onRetry?: () => void | Promise<void>;
  testID?: string;
  avatarsTestID?: string;
}

/**
 * Privacy-filtered friend activity as the last row of a details card.
 *
 * @param props - Friends, focused query state, and an optional retry.
 * @returns Loading, error, empty, or positive friends-Going content.
 */
export function FriendsGoingRow({
  friends,
  isLoading,
  error,
  hasMore,
  onRetry,
  testID,
  avatarsTestID,
}: FriendsGoingRowProps): ReactElement {
  const theme = useResolvedTheme();
  const visibleFriends: FriendUserSummary[] = friends.slice(0, 3);
  const quiet: string | null = isLoading
    ? 'Checking your friends…'
    : error
      ? 'Friends activity is unavailable.'
      : visibleFriends.length === 0
        ? 'No friends have shared that they are going.'
        : null;

  return (
    <View testID={testID} className="min-h-touch flex-row items-center gap-md py-xs">
      {quiet !== null ? (
        <>
          <UserCheck size={ROW_ICON_SIZE} color={Colors[theme]['muted-foreground']} />
          <Text className="min-w-0 flex-1 text-body-md text-muted-foreground">{quiet}</Text>
          {error && !isLoading && onRetry && (
            <Button
              variant="outline"
              size="sm"
              onPress={(): void => {
                void onRetry();
              }}
            >
              Retry
            </Button>
          )}
        </>
      ) : (
        <View
          accessible
          accessibilityLabel={getFriendsGoingLabel(friends, hasMore)}
          className="min-w-0 flex-1 flex-row items-center gap-md"
        >
          <View testID={avatarsTestID} className="flex-row">
            {visibleFriends.map(
              (friend: FriendUserSummary, index: number): ReactElement => (
                <View
                  key={friend.userId}
                  className="rounded-full bg-card p-0.5"
                  style={{ marginLeft: index === 0 ? 0 : -Spacing.xs }}
                >
                  <Avatar src={friend.displayPicture} name={friend.displayName} size="xs" />
                </View>
              ),
            )}
          </View>
          <Text className="min-w-0 flex-1 font-allo-semibold text-body-md">
            {getFriendsGoingLabel(friends, hasMore)}
          </Text>
        </View>
      )}
    </View>
  );
}
