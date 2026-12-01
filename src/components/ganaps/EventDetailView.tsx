import Markdown, { type MarkdownStyleMap } from '@ronradtke/react-native-markdown-display';
import { Image } from 'expo-image';
import { Link } from 'expo-router';
import {
  ArrowLeft,
  BadgeCheck,
  Bookmark,
  Calendar,
  ChevronRight,
  Clock,
  Heart,
  Share2,
  Star,
  UserCheck,
  Users,
} from 'lucide-react-native';
import type { ReactElement, ReactNode } from 'react';
import { useEffect, useState } from 'react';
import {
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  Pressable,
  RefreshControl,
  ScrollView,
  View,
} from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { Avatar } from '@/components/common/Avatar';
import { Card } from '@/components/common/Card';
import { IconButton } from '@/components/common/IconButton';
import { Text } from '@/components/common/Text';
import { CoverHeader, isCoverCollapsed } from '@/components/navigation/CoverHeader';
import { ProfileBanner } from '@/components/profile/ProfileBanner';
import { formatInterestLabel } from '@/constants/interests';
import { Routes } from '@/constants/routes';
import { Colors, Fonts, Spacing } from '@/constants/theme';
import { useResolvedTheme } from '@/hooks/useResolvedTheme';
import type { BusinessDetail } from '@/types/business.types';
import type { FriendUserSummary } from '@/types/friends.types';
import type { GanapDetail } from '@/types/ganap.types';
import type { GanapActionModel, GanapCapacityModel, GanapScheduleModel } from '@/utils/ganap-detail';
import { EVENT_DESCRIPTION_MARKDOWN_PARSER, isSafeAbsoluteMarkdownUrl } from '@/utils/markdown';
import { EventActionBar } from './EventActionBar';
import { EventLocationPreview } from './EventLocationPreview';

interface EventDetailViewProps {
  ganap: GanapDetail;
  business?: BusinessDetail;
  capacity: GanapCapacityModel;
  schedule: GanapScheduleModel;
  actionModel: GanapActionModel;
  isPrimaryPending: boolean;
  isLikePending: boolean;
  isSavePending: boolean;
  /** Privacy-filtered friends who have shared that they are Going to this Ganap. */
  friendsGoing: FriendUserSummary[];
  /** Whether the focused friends-Going query is loading its first page. */
  isFriendsGoingLoading: boolean;
  /** Focused friends-Going query error, if the social proof could not load. */
  friendsGoingError: Error | null;
  /** Whether more privacy-filtered friends are available from the query. */
  hasMoreFriendsGoing: boolean;
  /** Whether a route-owned Event Details refresh is in progress. */
  isRefreshing: boolean;
  /** A full-screen sheet (Share) is open over the screen, so the status bar follows the theme. */
  isCovered: boolean;
  onBack: () => void;
  /** Refetches the route-owned Event Details query. */
  onRefresh: () => Promise<void>;
  onShare: () => void | Promise<void>;
  onToggleLike: () => void | Promise<void>;
  onToggleSave: () => void | Promise<void>;
  onPrimaryAction: () => void | Promise<void>;
  onSecondaryAction: () => void | Promise<void>;
  /** Opens the route-owned report sheet for this Ganap. */
  onReport: () => void;
}

/**
 * Scroll clearance for the absolutely positioned action bar: status label, one
 * large button, and the Report Event link.
 */
const SINGLE_ACTION_CLEARANCE = 152;

/** Extra clearance for the secondary large button and its top margin. */
const SECONDARY_ACTION_CLEARANCE = 72;

type StatusTone = 'info' | 'notice' | 'warning' | 'neutral';

/** Status labels from `getGanapActionModel`, by tonal family; anything unlisted stays neutral. */
const STATUS_TONES: Readonly<Record<string, StatusTone>> = {
  Going: 'info',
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

/** The photo's height below the status bar, in dp. */
const HERO_HEIGHT: number = 288;

/** How far the scrim behind the status bar and header controls reaches below the status bar, in dp. */
const HERO_SCRIM_HEIGHT: number = 112;

/** Formats the concise social proof shown in the details card. */
function getFriendsGoingLabel(friends: FriendUserSummary[], hasMore: boolean): string {
  const firstName: string | undefined = friends[0]?.displayName;
  if (!firstName) return 'No friends have shared that they are going.';
  if (hasMore) return `${firstName} and more friends are going`;
  if (friends.length === 1) return `${firstName} is going`;
  return `${firstName} and ${String(friends.length - 1)} ${friends.length === 2 ? 'friend' : 'friends'} are going`;
}

/** A hairline between rows of the details card, inset to the text column. */
function RowDivider(): ReactElement {
  return <View className="my-xs h-px bg-border" style={{ marginLeft: 20 + Spacing.md }} />;
}

/**
 * One row of the details card: an icon, a label and its value.
 *
 * @param props - Icon, label, value and optional lines under the value.
 * @returns A details row with wrapping text.
 */
function DetailRow({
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
 * Privacy-filtered friend activity as the last row of the details card.
 *
 * @param props - Friends and focused query state supplied by the route.
 * @returns Loading, error, empty, or positive friends-Going content.
 */
function FriendsGoingRow({
  friends,
  isLoading,
  error,
  hasMore,
  theme,
}: {
  friends: FriendUserSummary[];
  isLoading: boolean;
  error: Error | null;
  hasMore: boolean;
  theme: EventDetailTheme;
}): ReactElement {
  const visibleFriends: FriendUserSummary[] = friends.slice(0, 3);
  const quiet: string | null = isLoading
    ? 'Checking your friends…'
    : error
      ? 'Friends activity is unavailable.'
      : friends.length === 0
        ? 'No friends have shared that they are going.'
        : null;

  return (
    <View testID="event-detail-friends-going" className="min-h-touch flex-row items-center gap-md py-xs">
      {quiet !== null || visibleFriends.length === 0 ? (
        <>
          <UserCheck size={20} color={Colors[theme]['muted-foreground']} />
          <Text className="min-w-0 flex-1 text-body-md text-muted-foreground">{quiet}</Text>
        </>
      ) : (
        <View
          accessible
          accessibilityLabel={getFriendsGoingLabel(friends, hasMore)}
          className="min-w-0 flex-1 flex-row items-center gap-md"
        >
          <View testID="event-detail-friends-going-avatars" className="flex-row">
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

type EventDetailTheme = 'light' | 'dark';

/** A soft scrim from the top edge, so the light status bar and the glass controls read over any photo. */
function HeroScrim({ height }: { height: number }): ReactElement {
  return (
    <Svg pointerEvents="none" width="100%" height={height} style={{ position: 'absolute', top: 0, left: 0 }}>
      <Defs>
        <LinearGradient id="event-detail-scrim" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={Colors.dark.background} stopOpacity={0.55} />
          <Stop offset="1" stopColor={Colors.dark.background} stopOpacity={0} />
        </LinearGradient>
      </Defs>
      <Rect width="100%" height="100%" fill="url(#event-detail-scrim)" />
    </Svg>
  );
}

interface EventDetailHeroProps {
  ganap: GanapDetail;
  sourceUrl: string | null;
  imageFailed: boolean;
  imageTransition: number;
  onImageError: () => void;
}

/**
 * The event photo, full-bleed under the status bar. With no photo, or one that fails, it draws the shared
 * Ganapps green banner, which is dark in both themes, so the light status bar always reads.
 */
function EventDetailHero({
  ganap,
  sourceUrl,
  imageFailed,
  imageTransition,
  onImageError,
}: EventDetailHeroProps): ReactElement {
  const insets = useSafeAreaInsets();
  const hasPhoto: boolean = Boolean(sourceUrl) && !imageFailed;
  return (
    <View className="overflow-hidden bg-muted" style={{ height: HERO_HEIGHT + insets.top }}>
      {hasPhoto && sourceUrl ? (
        <>
          <Image
            source={{ uri: sourceUrl }}
            style={{ width: '100%', height: '100%' }}
            contentFit="cover"
            transition={imageTransition}
            accessibilityLabel={`${ganap.title} event image`}
            onError={onImageError}
          />
          <HeroScrim height={insets.top + HERO_SCRIM_HEIGHT} />
        </>
      ) : (
        <ProfileBanner />
      )}
    </View>
  );
}

interface EventDetailContentProps {
  ganap: GanapDetail;
  business?: BusinessDetail;
  capacity: GanapCapacityModel;
  schedule: GanapScheduleModel;
  actionModel: GanapActionModel;
  organizerName: string;
  organizerBio: string | null;
  hasRating: boolean;
  theme: EventDetailTheme;
  markdownStyle: MarkdownStyleMap;
  friendsGoing: FriendUserSummary[];
  isFriendsGoingLoading: boolean;
  friendsGoingError: Error | null;
  hasMoreFriendsGoing: boolean;
}

function EventDetailContent({
  ganap,
  business,
  capacity,
  schedule,
  actionModel,
  organizerName,
  organizerBio,
  hasRating,
  theme,
  markdownStyle,
  friendsGoing,
  isFriendsGoingLoading,
  friendsGoingError,
  hasMoreFriendsGoing,
}: EventDetailContentProps): ReactElement {
  const likesCount: number = ganap.likesCount ?? 0;
  const colors = Colors[theme];
  const statusTone: StatusTone = actionModel.statusLabel
    ? (STATUS_TONES[actionModel.statusLabel] ?? 'neutral')
    : 'neutral';
  const tone = STATUS_TONE_CLASSES[statusTone];

  return (
    <View className="px-md pt-lg">
      <Text className="font-allo-bold text-headline-lg" accessibilityRole="header">
        {ganap.title}
      </Text>

      {(actionModel.statusLabel || ganap.tags.length > 0) && (
        <View className="mt-sm flex-row flex-wrap gap-xs">
          {actionModel.statusLabel && (
            <View testID="event-detail-status" className={`rounded-full px-sm py-1 ${tone.fill}`}>
              <Text className={`font-allo-semibold text-label-md ${tone.ink}`}>{actionModel.statusLabel}</Text>
            </View>
          )}
          {ganap.tags.map(
            (tag: string): ReactElement => (
              <View key={tag} className="rounded-full border border-input bg-background px-sm py-1">
                <Text className="text-label-md text-foreground">{formatInterestLabel(tag)}</Text>
              </View>
            ),
          )}
        </View>
      )}

      <View className="mt-sm flex-row flex-wrap items-center gap-md">
        {hasRating && (
          <View className="flex-row items-center gap-1">
            <Star size={16} color={colors['primary-text']} fill={colors['primary-text']} />
            <Text className="text-body-md">{ganap.averageRating?.toFixed(1)}</Text>
            <Text className="text-body-md text-muted-foreground">({ganap.ratingCount})</Text>
          </View>
        )}
        <View className="flex-row items-center gap-1">
          <Heart size={16} color={colors['muted-foreground']} />
          <Text className="text-body-md text-muted-foreground">
            {`${likesCount} ${likesCount === 1 ? 'like' : 'likes'}`}
          </Text>
        </View>
      </View>

      <Card className="mt-lg">
        <DetailRow
          icon={<Calendar size={20} color={colors['primary-text']} />}
          label="Date"
          value={schedule.dateLabel}
        />
        <RowDivider />
        <DetailRow icon={<Clock size={20} color={colors['primary-text']} />} label="Time" value={schedule.timeLabel} />
        <RowDivider />
        <DetailRow
          icon={<Users size={20} color={colors['primary-text']} />}
          label="Attendance"
          value={capacity.summary}
        >
          {capacity.detail && <Text className="mt-1 text-body-md text-muted-foreground">{capacity.detail}</Text>}
          {ganap.requiresApproval && !capacity.isFull && (
            <Text className="mt-1 text-body-md text-muted-foreground">Organizer approval required</Text>
          )}
        </DetailRow>
        <RowDivider />
        <FriendsGoingRow
          friends={friendsGoing}
          isLoading={isFriendsGoingLoading}
          error={friendsGoingError}
          hasMore={hasMoreFriendsGoing}
          theme={theme}
        />
      </Card>

      <Text className="mt-xl font-allo-semibold text-headline-sm" accessibilityRole="header">
        Hosted by
      </Text>
      <Link href={Routes.businessProfile(ganap.businessId)} asChild>
        <Pressable
          accessibilityRole="link"
          accessibilityLabel={`View ${organizerName} organization profile`}
          className="mt-sm active:opacity-70"
        >
          <Card>
            <View className="min-h-touch flex-row items-center gap-sm">
              <Avatar src={business?.displayPicture} name={organizerName} size="sm" />
              <View className="min-w-0 flex-1">
                <Text className="font-allo-semibold text-headline-sm" numberOfLines={2}>
                  {organizerName}
                </Text>
                {business?.verificationStatus === 'ACTIVE' ? (
                  <View className="flex-row items-center gap-1">
                    <BadgeCheck size={16} color={colors['primary-text']} />
                    <Text className="text-body-md text-muted-foreground">Verified organizer</Text>
                  </View>
                ) : (
                  <Text className="text-body-md text-muted-foreground">Event organizer</Text>
                )}
              </View>
              <ChevronRight size={20} color={colors['muted-foreground']} />
            </View>
            {organizerBio && <Text className="mt-sm text-body-md">{organizerBio}</Text>}
          </Card>
        </Pressable>
      </Link>

      <Text className="mt-xl font-allo-semibold text-headline-sm" accessibilityRole="header">
        About
      </Text>
      <View className="mt-sm">
        <Markdown
          allowedImageHandlers={[]}
          defaultImageHandler={null}
          markdownit={EVENT_DESCRIPTION_MARKDOWN_PARSER}
          onLinkPress={isSafeAbsoluteMarkdownUrl}
          style={markdownStyle}
          colorScheme={theme}
        >
          {ganap.description}
        </Markdown>
      </View>

      <Text className="mt-xl font-allo-semibold text-headline-sm" accessibilityRole="header">
        Location
      </Text>
      <View className="mt-sm">
        <EventLocationPreview ganap={ganap} />
      </View>
    </View>
  );
}

/**
 * Renders the loaded attendee-facing Event Details screen: the photo full-bleed under the status bar with
 * glass controls over it (`CoverHeader`), then the details on solid ground.
 *
 * @param props - Ganap data, derived display models, and route-owned callbacks.
 * @returns A media-first, scrollable event decision screen.
 */
export function EventDetailView({
  ganap,
  business,
  capacity,
  schedule,
  actionModel,
  isPrimaryPending,
  isLikePending,
  isSavePending,
  friendsGoing,
  isFriendsGoingLoading,
  friendsGoingError,
  hasMoreFriendsGoing,
  isRefreshing,
  isCovered,
  onBack,
  onRefresh,
  onShare,
  onToggleLike,
  onToggleSave,
  onPrimaryAction,
  onSecondaryAction,
  onReport,
}: EventDetailViewProps): ReactElement {
  const insets = useSafeAreaInsets();
  const reducedMotion = useReducedMotion();
  const theme = useResolvedTheme();
  const [imageFailed, setImageFailed] = useState<boolean>(false);
  const [collapsed, setCollapsed] = useState<boolean>(false);
  const sourceUrl: string | null = ganap.bannerImage || ganap.coverImage || null;
  const isLiked: boolean = Boolean(ganap.isLiked);
  const isSaved: boolean = Boolean(ganap.isSaved);
  const likeColor: string = isLiked ? Colors[theme].like : Colors[theme].foreground;
  const saveColor: string = isSaved ? Colors[theme].save : Colors[theme].foreground;
  const organizerName: string = business?.name || ganap.businessName;
  const organizerBio: string | null = business?.bio?.trim() || null;
  const hasRating: boolean =
    (ganap.ratingCount ?? 0) > 0 && ganap.averageRating !== null && ganap.averageRating !== undefined;
  const imageTransition: number = reducedMotion ? 0 : 200;
  const actionBarClearance: number = SINGLE_ACTION_CLEARANCE + (actionModel.secondary ? SECONDARY_ACTION_CLEARANCE : 0);
  const markdownStyle: MarkdownStyleMap = {
    body: {
      color: Colors[theme].foreground,
      fontFamily: Fonts.regular,
      fontSize: 16,
      lineHeight: 24,
    },
    paragraph: {
      marginTop: 0,
      marginBottom: 12,
    },
    heading1: {
      color: Colors[theme].foreground,
      fontFamily: Fonts.bold,
      fontSize: 24,
      lineHeight: 32,
      marginBottom: 8,
    },
    heading2: {
      color: Colors[theme].foreground,
      fontFamily: Fonts.bold,
      fontSize: 20,
      lineHeight: 28,
      marginBottom: 8,
    },
    heading3: {
      color: Colors[theme].foreground,
      fontFamily: Fonts.bold,
      fontSize: 18,
      lineHeight: 24,
      marginBottom: 8,
    },
    strong: {
      color: Colors[theme].foreground,
      fontFamily: Fonts.bold,
    },
    em: {
      color: Colors[theme].foreground,
    },
    ins: {
      color: Colors[theme].foreground,
      textDecorationLine: 'underline',
    },
    s: {
      color: Colors[theme]['muted-foreground'],
      textDecorationLine: 'line-through',
    },
    link: {
      color: Colors[theme]['primary-text'],
      textDecorationLine: 'underline',
    },
    bullet_list_icon: {
      color: Colors[theme].foreground,
    },
    ordered_list_icon: {
      color: Colors[theme].foreground,
    },
    blockquote: {
      backgroundColor: Colors[theme].muted,
      borderColor: Colors[theme].border,
    },
    code_inline: {
      color: Colors[theme].foreground,
      backgroundColor: Colors[theme].muted,
      borderColor: Colors[theme].border,
    },
    code_block: {
      color: Colors[theme].foreground,
      backgroundColor: Colors[theme].muted,
      borderColor: Colors[theme].border,
    },
  };

  // biome-ignore lint/correctness/useExhaustiveDependencies: reset image fallback state when the selected source changes.
  useEffect((): void => {
    setImageFailed(false);
  }, [sourceUrl]);

  return (
    <View className="flex-1 bg-background">
      <ScrollView
        testID="event-detail-scroll"
        className="flex-1"
        contentContainerStyle={{ paddingBottom: actionBarClearance + insets.bottom }}
        onScroll={(event: NativeSyntheticEvent<NativeScrollEvent>): void =>
          setCollapsed(isCoverCollapsed(event, HERO_HEIGHT))
        }
        scrollEventThrottle={16}
        refreshControl={
          <RefreshControl
            refreshing={isRefreshing}
            progressViewOffset={insets.top + Spacing.touch}
            onRefresh={(): void => {
              void onRefresh();
            }}
          />
        }
      >
        <EventDetailHero
          ganap={ganap}
          sourceUrl={sourceUrl}
          imageFailed={imageFailed}
          imageTransition={imageTransition}
          onImageError={(): void => setImageFailed(true)}
        />
        <View className="w-full max-w-3xl self-center">
          <EventDetailContent
            ganap={ganap}
            business={business}
            capacity={capacity}
            schedule={schedule}
            actionModel={actionModel}
            organizerName={organizerName}
            organizerBio={organizerBio}
            hasRating={hasRating}
            theme={theme}
            markdownStyle={markdownStyle}
            friendsGoing={friendsGoing}
            isFriendsGoingLoading={isFriendsGoingLoading}
            friendsGoingError={friendsGoingError}
            hasMoreFriendsGoing={hasMoreFriendsGoing}
          />
        </View>
      </ScrollView>

      <CoverHeader
        title={ganap.title}
        collapsed={collapsed}
        covered={isCovered}
        leading={
          <IconButton
            variant="glass"
            accessibilityLabel="Go back"
            accessibilityHint="Returns to the previous screen"
            onPress={onBack}
          >
            <ArrowLeft size={20} />
          </IconButton>
        }
        trailing={
          <>
            <IconButton
              variant="glass"
              accessibilityLabel="Share event"
              accessibilityHint="Opens the share options"
              onPress={(): void => {
                void onShare();
              }}
            >
              <Share2 size={18} />
            </IconButton>
            <IconButton
              variant="glass"
              selected={isLiked}
              disabled={isLikePending}
              accessibilityLabel={isLiked ? 'Unlike event' : 'Like event'}
              onPress={(): void => {
                void onToggleLike();
              }}
            >
              <Heart size={18} color={likeColor} fill={isLiked ? likeColor : 'none'} />
            </IconButton>
            <IconButton
              variant="glass"
              selected={isSaved}
              disabled={isSavePending}
              accessibilityLabel={isSaved ? 'Unsave event' : 'Save event'}
              onPress={(): void => {
                void onToggleSave();
              }}
            >
              <Bookmark size={18} color={saveColor} fill={isSaved ? saveColor : 'none'} />
            </IconButton>
          </>
        }
      />

      <EventActionBar
        model={actionModel}
        isPending={isPrimaryPending}
        onPrimaryAction={onPrimaryAction}
        onSecondaryAction={onSecondaryAction}
        onReport={onReport}
      />
    </View>
  );
}
