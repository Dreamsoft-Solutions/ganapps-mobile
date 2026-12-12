import { useRouter } from 'expo-router';
import {
  ArrowLeft,
  Calendar,
  ChevronDown,
  Clock,
  Globe,
  UserRound,
  Info,
  MapPin,
  MessageCircle,
  MessageCircleOff,
  Share2,
  Users,
} from 'lucide-react-native';
import type { ReactElement } from 'react';
import { useState } from 'react';
import {
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  Pressable,
  RefreshControl,
  ScrollView,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button } from '@/components/common/Button';
import { Card } from '@/components/common/Card';
import { ErrorView } from '@/components/common/Error';
import { IconButton } from '@/components/common/IconButton';
import { Loading } from '@/components/common/Loading';
import { Text } from '@/components/common/Text';
import { CoverHeader, isCoverCollapsed } from '@/components/navigation/CoverHeader';
import { Routes } from '@/constants/routes';
import { Colors, Spacing } from '@/constants/theme';
import { useEventTime } from '@/hooks/useEventTime';
import { useResolvedTheme } from '@/hooks/useResolvedTheme';
import type { BusinessDetail } from '@/types/business.types';
import type { ReactionType } from '@/types/chat.types';
import type { FriendUserSummary } from '@/types/friends.types';
import type { GanapAnnouncement, GanapDetail } from '@/types/ganap.types';
import type { AttendanceScanState } from '@/utils/attendance';
import type { FeedbackRowState } from '@/utils/feedback';
import { formatFeedEventTimeRange } from '@/utils/formatting';
import {
  type GanapScheduleModel,
  getAttendanceEstimate,
  getGanapHostName,
  getGanapLifecycleLabel,
} from '@/utils/ganap-detail';
import { AnnouncementFeed } from './AnnouncementFeed';
import { AttendanceScanRow } from './AttendanceScanRow';
import { DetailRow, EventCover, FriendsGoingRow, RowDivider, StatusBadge, TagChip } from './EventParts';
import { FeedbackRow } from './FeedbackRow';
import { GanapLocationLink } from './GanapLocationLink';

/** Stable no-op passed to {@link AttendanceScanRow} outside the `available` state. */
function noop(): void {}

/** Data and callbacks the Event Hub screen needs to render, with no API ownership. */
export interface EventHubViewProps {
  ganap: GanapDetail;
  /** Organization profile, used for the updates' author name once it loads. */
  business?: BusinessDetail;
  schedule: GanapScheduleModel;
  announcements: GanapAnnouncement[];
  total: number;
  isAnnouncementsLoading: boolean;
  announcementError: Error | null;
  hasNextPage: boolean;
  isFetchingNextPage: boolean;
  isFetchNextPageError: boolean;
  accessLost: boolean;
  /** Whether the route-owned detail and announcements refresh is active. */
  isRefreshing: boolean;
  /** A full-screen sheet (Share) is open over the screen, so the status bar follows the theme. */
  isCovered?: boolean;
  /** Accepted friends whose server-enforced privacy settings expose this Ganap. */
  friendsGoing: FriendUserSummary[];
  isFriendsGoingLoading: boolean;
  friendsGoingError: Error | null;
  hasMoreFriendsGoing: boolean;
  /** Attendance scan surface state, driving the row's presentation. */
  scanState: AttendanceScanState;
  onBack: () => void;
  onShare: () => void | Promise<void>;
  /** Navigates to the focused Event Chat thread; omit to hide the chat button (`feature_ganap_chat` off). */
  onOpenChat?: () => void;
  /** Refetches the Event Hub's detail and announcement data together. */
  onRefresh: () => Promise<void>;
  onRetryAnnouncements: () => void | Promise<void>;
  onRetryFriendsGoing: () => void | Promise<void>;
  onRetryNextPage: () => void | Promise<void>;
  onLoadMore: () => void | Promise<void>;
  /** Navigates to the attendance scanner; fired only when `scanState` is `available`. */
  onScanAttendance: () => void;
  /** Authoritative post-event feedback row state. */
  feedbackState: FeedbackRowState;
  /** Navigates to the post-event feedback flow; fired only when feedback is actionable. */
  onGiveFeedback: () => void;
  /** Sets or removes an eligible attendee's announcement acknowledgement. */
  onAnnouncementReaction?: (announcement: GanapAnnouncement, reaction: ReactionType | null) => void;
  /** Announcement currently being reconciled by the reaction mutation. */
  announcementReactionPendingId?: string | null;
}

type EventHubTheme = 'light' | 'dark';

/** The photo's height below the status bar, in dp: shorter than Ganap detail, since updates lead here. */
const HUB_COVER_HEIGHT: number = 176;

/**
 * Date, time, place, attendance and friends in one card that opens from a single row, so the updates sit
 * near the top. Closed, the row shows when the Ganap is.
 */
function EventInfoCard({
  ganap,
  schedule,
  address,
  theme,
  friendsGoing,
  isFriendsGoingLoading,
  friendsGoingError,
  hasMoreFriendsGoing,
  onRetryFriendsGoing,
}: {
  ganap: GanapDetail;
  schedule: GanapScheduleModel;
  address: string | null;
  theme: EventHubTheme;
  friendsGoing: FriendUserSummary[];
  isFriendsGoingLoading: boolean;
  friendsGoingError: Error | null;
  hasMoreFriendsGoing: boolean;
  onRetryFriendsGoing: () => void | Promise<void>;
}): ReactElement {
  const [open, setOpen] = useState<boolean>(false);
  const colors = Colors[theme];
  const when: string = formatFeedEventTimeRange(ganap.startDate, ganap.endDate);

  return (
    <Card testID="event-hub-schedule">
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={open ? 'Event info' : `Event info, ${when}`}
        accessibilityHint={open ? 'Hides the date, place and attendance' : 'Shows the date, place and attendance'}
        accessibilityState={{ expanded: open }}
        onPress={(): void => setOpen(!open)}
        className="min-h-touch flex-row items-center gap-md active:opacity-70"
      >
        <Info size={20} color={colors['primary-text']} />
        <View className="min-w-0 flex-1">
          <Text className="font-allo-semibold text-body-md">Event info</Text>
          {!open && (
            <Text className="text-label-md text-muted-foreground" numberOfLines={1}>
              {address ? `${when} · ${address}` : when}
            </Text>
          )}
        </View>
        <View style={{ transform: [{ rotate: open ? '180deg' : '0deg' }] }}>
          <ChevronDown size={20} color={colors['muted-foreground']} />
        </View>
      </Pressable>

      {open && (
        <View className="mt-xs">
          <RowDivider />
          <DetailRow
            icon={<Calendar size={20} color={colors['primary-text']} />}
            label="Date"
            value={schedule.dateLabel}
          />
          <RowDivider />
          <DetailRow
            icon={<Clock size={20} color={colors['primary-text']} />}
            label="Time"
            value={schedule.timeLabel}
          />
          <RowDivider />
          <GanapLocationLink latitude={ganap.locationLat} longitude={ganap.locationLong} locationName={address}>
            <DetailRow
              icon={<MapPin size={20} color={colors['primary-text']} />}
              label="Location"
              value={address ?? 'Location to be announced'}
            />
          </GanapLocationLink>
          <RowDivider />
          <DetailRow
            icon={<Users size={20} color={colors['primary-text']} />}
            label="Attendance"
            value={getAttendanceEstimate(ganap.registrationCount)}
          />
          <RowDivider />
          <FriendsGoingRow
            friends={friendsGoing}
            isLoading={isFriendsGoingLoading}
            error={friendsGoingError}
            hasMore={hasMoreFriendsGoing}
            onRetry={onRetryFriendsGoing}
            testID="friends-going"
            avatarsTestID="participant-avatar-stack"
          />
        </View>
      )}
    </Card>
  );
}

/** The updates section: the feed, or its loading, error, empty or access-lost state. */
function UpdatesSection({
  announcements,
  total,
  isAnnouncementsLoading,
  announcementError,
  accessLost,
  hasNextPage,
  isFetchingNextPage,
  isFetchNextPageError,
  onBack,
  onRetryAnnouncements,
  onRetryNextPage,
  onLoadMore,
  onReaction,
  reactionPendingId,
}: {
  announcements: GanapAnnouncement[];
  total: number;
  isAnnouncementsLoading: boolean;
  announcementError: Error | null;
  accessLost: boolean;
  hasNextPage: boolean;
  isFetchingNextPage: boolean;
  isFetchNextPageError: boolean;
  onBack: () => void;
  onRetryAnnouncements: () => void | Promise<void>;
  onRetryNextPage: () => void | Promise<void>;
  onLoadMore: () => void | Promise<void>;
  onReaction: (announcement: GanapAnnouncement, reaction: ReactionType | null) => void;
  reactionPendingId: string | null;
}): ReactElement {
  if (accessLost) {
    return (
      <Card className="items-center gap-sm py-lg">
        <Text className="text-center font-allo-semibold text-headline-sm">Event Hub access is no longer available</Text>
        <Text className="text-center text-body-md text-muted-foreground">
          Your registration for this event has changed. Event details shows its current status.
        </Text>
        <Button variant="outline" onPress={onBack}>
          Back to event details
        </Button>
      </Card>
    );
  }

  if (announcements.length === 0) {
    if (isAnnouncementsLoading) return <Loading message="Loading announcements" />;
    if (announcementError) {
      return (
        <ErrorView
          error={announcementError}
          onRetry={(): void => {
            void onRetryAnnouncements();
          }}
        />
      );
    }
    return (
      <Card>
        <Text className="text-body-md text-muted-foreground">
          No announcements yet. The organizer will post updates here.
        </Text>
      </Card>
    );
  }

  return (
    <AnnouncementFeed
      announcements={announcements}
      total={total}
      hasNextPage={hasNextPage}
      isFetchingNextPage={isFetchingNextPage}
      isFetchNextPageError={isFetchNextPageError}
      onLoadMore={onLoadMore}
      onRetryNextPage={onRetryNextPage}
      onReaction={onReaction}
      reactionPendingId={reactionPendingId}
    />
  );
}

/**
 * Renders the Event Hub for an eligible attendee (DESIGN.md, Event Hub): the Ganap's photo under the status bar
 * with glass Back, Share and Event Chat over it (`CoverHeader`), then on solid ground the title, a collapsible
 * Event info card, the organizer's updates, and attendance and feedback in one card. All data and callbacks
 * arrive as props; the view performs no fetching, navigation, or sharing itself.
 *
 * @param props - Ganap detail, derived schedule, announcement state, and route-owned callbacks.
 * @returns The Event Hub screen.
 */
export function EventHubView({
  ganap,
  business,
  schedule,
  announcements,
  total,
  isAnnouncementsLoading,
  announcementError,
  hasNextPage,
  isFetchingNextPage,
  isFetchNextPageError,
  accessLost,
  isRefreshing,
  isCovered = false,
  friendsGoing,
  isFriendsGoingLoading,
  friendsGoingError,
  hasMoreFriendsGoing,
  scanState,
  onBack,
  onShare,
  onOpenChat,
  onRefresh,
  onRetryAnnouncements,
  onRetryFriendsGoing,
  onRetryNextPage,
  onLoadMore,
  onScanAttendance,
  feedbackState,
  onGiveFeedback,
  onAnnouncementReaction = (): void => {},
  announcementReactionPendingId = null,
}: EventHubViewProps): ReactElement {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const theme = useResolvedTheme();
  const now = useEventTime(ganap.endDate);
  const [collapsed, setCollapsed] = useState<boolean>(false);
  const chatEnabled: boolean = ganap.isChatEnabled !== false;
  const address: string | null = ganap.address?.trim() || null;
  const organizerName: string = getGanapHostName(ganap, business);
  const businessId: string | null = ganap.businessId;
  const lifecycleLabel: string | null = getGanapLifecycleLabel(ganap, now);
  const hasScanRow: boolean = scanState !== 'hidden';
  const hasFeedbackRow: boolean = feedbackState.kind !== 'hidden';

  return (
    <View className="flex-1 bg-background">
      <ScrollView
        testID="event-hub-scroll"
        onScroll={(event: NativeSyntheticEvent<NativeScrollEvent>): void =>
          setCollapsed(isCoverCollapsed(event, HUB_COVER_HEIGHT))
        }
        scrollEventThrottle={16}
        contentContainerStyle={{ paddingBottom: insets.bottom + Spacing.xl }}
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
        <EventCover ganap={ganap} height={HUB_COVER_HEIGHT} />
        <View className="w-full max-w-3xl self-center px-md pt-lg">
          <Text className="font-allo-bold text-headline-lg" accessibilityRole="header">
            {ganap.title}
          </Text>
          <View className="mt-sm flex-row flex-wrap items-center gap-xs">
            {lifecycleLabel && <StatusBadge label={lifecycleLabel} />}
            {businessId === null ? (
              <View
                testID="personal-badge"
                className="flex-row items-center gap-1 rounded-full border border-input px-sm py-1"
              >
                <UserRound size={14} color={Colors[theme]['muted-foreground']} />
                <Text className="text-label-md text-muted-foreground">Personal event · not verified by Ganapps</Text>
              </View>
            ) : (
              <View testID="public-badge" className="flex-row items-center gap-1 rounded-full bg-info px-sm py-1">
                <Globe size={14} color={Colors[theme]['info-foreground']} />
                <Text className="font-allo-semibold text-label-md text-info-foreground">Public</Text>
              </View>
            )}
            {ganap.tags.map(
              (tag: string): ReactElement => (
                <TagChip key={tag} tag={tag} />
              ),
            )}
          </View>

          <View className="mt-lg">
            <EventInfoCard
              ganap={ganap}
              schedule={schedule}
              address={address}
              theme={theme}
              friendsGoing={friendsGoing}
              isFriendsGoingLoading={isFriendsGoingLoading}
              friendsGoingError={friendsGoingError}
              hasMoreFriendsGoing={hasMoreFriendsGoing}
              onRetryFriendsGoing={onRetryFriendsGoing}
            />
          </View>

          <View className="mb-sm mt-xl flex-row items-baseline gap-sm">
            <Text className="font-allo-semibold text-headline-sm" accessibilityRole="header">
              Updates
            </Text>
            {businessId === null ? (
              <Text className="min-w-0 flex-1 text-right text-label-md text-muted-foreground" numberOfLines={1}>
                from <Text className="font-allo-semibold text-label-md">{organizerName}</Text>
              </Text>
            ) : (
              <Pressable
                accessibilityRole="link"
                accessibilityLabel={`From ${organizerName}. View organization profile`}
                hitSlop={12}
                onPress={(): void => router.push(Routes.businessProfile(businessId))}
                className="min-w-0 flex-1 active:opacity-70"
              >
                <Text className="text-right text-label-md text-muted-foreground" numberOfLines={1}>
                  from <Text className="font-allo-semibold text-label-md text-primary-text">{organizerName}</Text>
                </Text>
              </Pressable>
            )}
          </View>
          <UpdatesSection
            announcements={announcements}
            total={total}
            isAnnouncementsLoading={isAnnouncementsLoading}
            announcementError={announcementError}
            accessLost={accessLost}
            hasNextPage={hasNextPage}
            isFetchingNextPage={isFetchingNextPage}
            isFetchNextPageError={isFetchNextPageError}
            onBack={onBack}
            onRetryAnnouncements={onRetryAnnouncements}
            onRetryNextPage={onRetryNextPage}
            onLoadMore={onLoadMore}
            onReaction={onAnnouncementReaction}
            reactionPendingId={announcementReactionPendingId}
          />

          {(hasScanRow || hasFeedbackRow) && (
            <Card className="mt-lg">
              <AttendanceScanRow
                state={scanState}
                attendanceOpenMinutesBefore={ganap.attendanceOpenMinutesBefore}
                onPress={scanState === 'available' ? onScanAttendance : noop}
              />
              {hasScanRow && hasFeedbackRow && <RowDivider />}
              <FeedbackRow
                state={feedbackState}
                onPress={feedbackState.kind === 'actionable' ? onGiveFeedback : noop}
              />
            </Card>
          )}
        </View>
      </ScrollView>

      <CoverHeader
        title="Event Hub"
        collapsed={collapsed}
        covered={isCovered}
        leading={
          <IconButton
            variant="glass"
            accessibilityLabel="Go back"
            accessibilityHint="Returns to Event Details"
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
            {onOpenChat ? (
              <IconButton
                variant="glass"
                accessibilityLabel={chatEnabled ? 'Event chat' : 'Event chat, turned off by the organizer'}
                accessibilityHint={
                  chatEnabled ? 'Opens the Event Chat thread' : 'Opens past messages. New messages are off.'
                }
                onPress={onOpenChat}
              >
                {chatEnabled ? (
                  <MessageCircle size={18} />
                ) : (
                  <MessageCircleOff size={18} color={Colors[theme]['muted-foreground']} />
                )}
              </IconButton>
            ) : null}
          </>
        }
      />
    </View>
  );
}
