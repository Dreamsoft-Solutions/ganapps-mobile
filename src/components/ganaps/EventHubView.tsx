import { useRouter } from 'expo-router';
import {
  ArrowLeft,
  Calendar,
  Clock,
  Globe,
  MapPin,
  MessageCircle,
  MessageCircleOff,
  Share2,
  Users,
} from 'lucide-react-native';
import type { ReactElement } from 'react';
import { useState } from 'react';
import {
  FlatList,
  type ListRenderItemInfo,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  RefreshControl,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button } from '@/components/common/Button';
import { Card } from '@/components/common/Card';
import { Empty } from '@/components/common/Empty';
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
import { type GanapScheduleModel, getAttendanceEstimate, getGanapLifecycleLabel } from '@/utils/ganap-detail';
import { AnnouncementCard } from './AnnouncementCard';
import { AttendanceScanRow } from './AttendanceScanRow';
import { DetailRow, EventCover, FriendsGoingRow, RowDivider, StatusBadge, TagChip } from './EventParts';
import { FeedbackRow } from './FeedbackRow';
import { GanapLocationLink } from './GanapLocationLink';

/** Stable no-op passed to {@link AttendanceScanRow} outside the `available` state. */
function noop(): void {}

/** Data and callbacks the Event Hub screen needs to render, with no API ownership. */
export interface EventHubViewProps {
  ganap: GanapDetail;
  /** Organization profile, used for the announcement author's name and logo once it loads. */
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
  /** Navigates to the focused Event Chat thread when Event Hub is eligible. */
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

/** The photo's height below the status bar, in dp: shorter than Ganap detail, since announcements lead here. */
const HUB_COVER_HEIGHT: number = 176;

interface EventHubEmptyStateProps {
  accessLost: boolean;
  isAnnouncementsLoading: boolean;
  hasInitialError: boolean;
  announcementError: Error | null;
  onBack: () => void;
  onRetryAnnouncements: () => void | Promise<void>;
}

function EventHubEmptyState({
  accessLost,
  isAnnouncementsLoading,
  hasInitialError,
  announcementError,
  onBack,
  onRetryAnnouncements,
}: EventHubEmptyStateProps): ReactElement {
  if (accessLost) {
    return (
      <View className="flex-1 items-center justify-center p-xl">
        <Text className="mb-sm text-center font-allo-semibold text-headline-sm">
          Event Hub access is no longer available
        </Text>
        <Text className="mb-lg text-center text-body-md text-muted-foreground">
          Your registration for this event has changed. Event details shows its current status.
        </Text>
        <Button variant="outline" size="lg" onPress={onBack}>
          Back to event details
        </Button>
      </View>
    );
  }

  if (isAnnouncementsLoading) return <Loading message="Loading announcements" />;

  if (hasInitialError) {
    return (
      <ErrorView
        error={announcementError}
        onRetry={(): void => {
          void onRetryAnnouncements();
        }}
      />
    );
  }

  return <Empty message="No announcements yet. The organizer will post updates here." />;
}

interface EventHubAnnouncementHeaderProps {
  ganap: GanapDetail;
  schedule: GanapScheduleModel;
  address: string | null;
  theme: EventHubTheme;
  total: number;
  accessLost: boolean;
  friendsGoing: FriendUserSummary[];
  isFriendsGoingLoading: boolean;
  friendsGoingError: Error | null;
  hasMoreFriendsGoing: boolean;
  onRetryFriendsGoing: () => void | Promise<void>;
}

function EventHubAnnouncementHeader({
  ganap,
  schedule,
  address,
  theme,
  total,
  accessLost,
  friendsGoing,
  isFriendsGoingLoading,
  friendsGoingError,
  hasMoreFriendsGoing,
  onRetryFriendsGoing,
}: EventHubAnnouncementHeaderProps): ReactElement {
  const now = useEventTime(ganap.endDate);
  const lifecycleLabel = getGanapLifecycleLabel(ganap, now);
  const colors = Colors[theme];
  return (
    <>
      <EventCover ganap={ganap} height={HUB_COVER_HEIGHT} />
      <View className="px-md pt-lg">
        <Text className="font-allo-bold text-headline-lg" accessibilityRole="header">
          {ganap.title}
        </Text>

        <View className="mt-sm flex-row flex-wrap items-center gap-xs">
          {lifecycleLabel && <StatusBadge label={lifecycleLabel} />}
          <View testID="public-badge" className="flex-row items-center gap-1 rounded-full bg-info px-sm py-1">
            <Globe size={14} color={colors['info-foreground']} />
            <Text className="font-allo-semibold text-label-md text-info-foreground">Public</Text>
          </View>
          {ganap.tags.map(
            (tag: string): ReactElement => (
              <TagChip key={tag} tag={tag} />
            ),
          )}
        </View>

        <Card testID="event-hub-schedule" className="mt-lg">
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
        </Card>

        <View className="mb-sm mt-xl flex-row items-center gap-sm">
          <Text className="min-w-0 flex-1 font-allo-semibold text-headline-sm" accessibilityRole="header">
            Announcements
          </Text>
          <View className="min-w-8 items-center rounded-full bg-muted px-sm py-1">
            <Text
              testID="announcement-total"
              className="font-allo-semibold text-label-md text-muted-foreground"
              style={{ fontVariant: ['tabular-nums'] }}
              accessibilityLabel={`${String(accessLost ? 0 : total)} announcements`}
            >
              {String(accessLost ? 0 : total)}
            </Text>
          </View>
        </View>
      </View>
    </>
  );
}

interface EventHubFooterProps {
  insetsBottom: number;
  attendanceOpenMinutesBefore: number;
  scanState: AttendanceScanState;
  feedbackState: FeedbackRowState;
  isFetchNextPageError: boolean;
  isFetchingNextPage: boolean;
  onRetryNextPage: () => void | Promise<void>;
  onScanAttendance: () => void;
  onGiveFeedback: () => void;
}

function EventHubFooter({
  insetsBottom,
  attendanceOpenMinutesBefore,
  scanState,
  feedbackState,
  isFetchNextPageError,
  isFetchingNextPage,
  onRetryNextPage,
  onScanAttendance,
  onGiveFeedback,
}: EventHubFooterProps): ReactElement {
  return (
    <>
      {isFetchNextPageError ? (
        <View className="items-center py-sm">
          <Text className="mb-sm text-center text-body-md text-muted-foreground">
            More announcements could not be loaded.
          </Text>
          <Button
            variant="outline"
            size="sm"
            onPress={(): void => {
              void onRetryNextPage();
            }}
          >
            Retry loading more
          </Button>
        </View>
      ) : isFetchingNextPage ? (
        <View className="py-sm">
          <Loading message="Loading more announcements" />
        </View>
      ) : null}
      <View className="gap-sm px-md pt-md" style={{ paddingBottom: insetsBottom + Spacing.md }}>
        <AttendanceScanRow
          state={scanState}
          attendanceOpenMinutesBefore={attendanceOpenMinutesBefore}
          onPress={scanState === 'available' ? onScanAttendance : noop}
        />
        <FeedbackRow state={feedbackState} onPress={feedbackState.kind === 'actionable' ? onGiveFeedback : noop} />
      </View>
    </>
  );
}

/**
 * Renders the Event Hub for an eligible attendee: the Ganap's photo under the status bar with glass Back,
 * Share and Event Chat over it (`CoverHeader`), the details card, then the announcements, attendance and
 * feedback on solid ground. The summary and announcements share one scroll surface, so large text sizes
 * cannot squeeze the list. All data and callbacks arrive as props; the view performs no fetching,
 * navigation, or sharing itself.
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
  const [collapsed, setCollapsed] = useState<boolean>(false);
  const chatEnabled: boolean = ganap.isChatEnabled !== false;
  const address: string | null = ganap.address?.trim() || null;
  const organizerName: string = business?.name || ganap.businessName;
  const organizerLogo: string | null = business?.displayPicture ?? null;
  const hasInitialError: boolean = Boolean(announcementError) && announcements.length === 0;

  return (
    <View className="flex-1 bg-background">
      <FlatList
        testID="announcement-list"
        refreshControl={
          <RefreshControl
            refreshing={isRefreshing}
            progressViewOffset={insets.top + Spacing.touch}
            onRefresh={(): void => {
              void onRefresh();
            }}
          />
        }
        onScroll={(event: NativeSyntheticEvent<NativeScrollEvent>): void =>
          setCollapsed(isCoverCollapsed(event, HUB_COVER_HEIGHT))
        }
        scrollEventThrottle={16}
        data={announcements}
        keyExtractor={(announcement: GanapAnnouncement): string => announcement.id}
        renderItem={({ item }: ListRenderItemInfo<GanapAnnouncement>): ReactElement => (
          <View className="px-md">
            <AnnouncementCard
              announcement={item}
              organizationName={organizerName}
              organizationLogo={organizerLogo}
              onOrganizationPress={(): void => router.push(Routes.businessProfile(ganap.businessId))}
              onReaction={(reaction: ReactionType | null): void => onAnnouncementReaction(item, reaction)}
              reactionPending={announcementReactionPendingId === item.id}
            />
          </View>
        )}
        contentContainerStyle={{ flexGrow: 1 }}
        ListHeaderComponent={
          <EventHubAnnouncementHeader
            ganap={ganap}
            schedule={schedule}
            address={address}
            theme={theme}
            total={total}
            accessLost={accessLost}
            friendsGoing={friendsGoing}
            isFriendsGoingLoading={isFriendsGoingLoading}
            friendsGoingError={friendsGoingError}
            hasMoreFriendsGoing={hasMoreFriendsGoing}
            onRetryFriendsGoing={onRetryFriendsGoing}
          />
        }
        ListEmptyComponent={
          <EventHubEmptyState
            accessLost={accessLost}
            isAnnouncementsLoading={isAnnouncementsLoading}
            hasInitialError={hasInitialError}
            announcementError={announcementError}
            onBack={onBack}
            onRetryAnnouncements={onRetryAnnouncements}
          />
        }
        onEndReached={(): void => {
          // A failed page waits for the explicit retry rather than looping on every scroll.
          if (hasNextPage && !isFetchingNextPage && !isFetchNextPageError) void onLoadMore();
        }}
        onEndReachedThreshold={0.5}
        ListFooterComponent={
          <EventHubFooter
            insetsBottom={insets.bottom}
            attendanceOpenMinutesBefore={ganap.attendanceOpenMinutesBefore}
            scanState={scanState}
            feedbackState={feedbackState}
            isFetchNextPageError={isFetchNextPageError}
            isFetchingNextPage={isFetchingNextPage}
            onRetryNextPage={onRetryNextPage}
            onScanAttendance={onScanAttendance}
            onGiveFeedback={onGiveFeedback}
          />
        }
      />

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
            <IconButton
              variant="glass"
              disabled={!onOpenChat}
              accessibilityLabel={
                !onOpenChat
                  ? 'Event chat coming soon'
                  : chatEnabled
                    ? 'Event chat'
                    : 'Event chat, turned off by the organizer'
              }
              accessibilityHint={
                !onOpenChat
                  ? 'Event chat will be available in a later release'
                  : chatEnabled
                    ? 'Opens the Event Chat thread'
                    : 'Opens past messages. New messages are off.'
              }
              onPress={onOpenChat ?? noop}
            >
              {chatEnabled ? (
                <MessageCircle size={18} />
              ) : (
                <MessageCircleOff size={18} color={Colors[theme]['muted-foreground']} />
              )}
            </IconButton>
          </>
        }
      />
    </View>
  );
}
