import Markdown, { type MarkdownStyleMap } from '@ronradtke/react-native-markdown-display';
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
  UserRound,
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
import { Avatar } from '@/components/common/Avatar';
import { Card } from '@/components/common/Card';
import { IconButton } from '@/components/common/IconButton';
import { Text } from '@/components/common/Text';
import { CoverHeader, isCoverCollapsed } from '@/components/navigation/CoverHeader';
import { Routes } from '@/constants/routes';
import { Colors, Fonts, Spacing } from '@/constants/theme';
import { useResolvedTheme } from '@/hooks/useResolvedTheme';
import type { BusinessDetail } from '@/types/business.types';
import type { FriendUserSummary } from '@/types/friends.types';
import type { GanapDetail } from '@/types/ganap.types';
import type { GanapActionModel, GanapCapacityModel, GanapScheduleModel } from '@/utils/ganap-detail';
import { getGanapHostName, isPersonalGanap } from '@/utils/ganap-detail';
import { EVENT_DESCRIPTION_MARKDOWN_PARSER, isSafeAbsoluteMarkdownUrl } from '@/utils/markdown';
import { EventActionBar } from './EventActionBar';
import { EventLocationPreview } from './EventLocationPreview';
import { DetailRow, EventCover, FriendsGoingRow, RowDivider, StatusBadge, TagChip } from './EventParts';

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
  /** `feature_user_ganap_interactions`: off hides like, save, and the action bar (join, leave, report). */
  interactionsEnabled: boolean;
  onToggleLike: () => void | Promise<void>;
  onToggleSave: () => void | Promise<void>;
  onPrimaryAction: () => void | Promise<void>;
  onSecondaryAction: () => void | Promise<void>;
  /** Opens the route-owned report sheet for this Ganap. */
  onReport: () => void;
}

/** Scroll clearance before the floating action bar has measured itself: status, one button, Report event. */
const INITIAL_ACTION_BAR_HEIGHT = 200;

/** The photo's height below the status bar, in dp. */
const HERO_HEIGHT: number = 288;

type EventDetailTheme = 'light' | 'dark';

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
  const personal: boolean = isPersonalGanap(ganap);
  const description: string = ganap.description.trim();
  return (
    <View className="px-md pt-lg">
      <Text className="font-allo-bold text-headline-lg" accessibilityRole="header">
        {ganap.title}
      </Text>

      {personal ? (
        <View
          testID="event-detail-personal-label"
          className="mt-sm flex-row items-center gap-xs self-start rounded-full border border-input px-sm py-1"
        >
          <UserRound size={14} color={colors['muted-foreground']} />
          <Text className="text-label-md text-muted-foreground">Personal event · not verified by Ganapps</Text>
        </View>
      ) : null}

      {(actionModel.statusLabel || ganap.tags.length > 0) && (
        <View className="mt-sm flex-row flex-wrap gap-xs">
          {actionModel.statusLabel && <StatusBadge label={actionModel.statusLabel} testID="event-detail-status" />}
          {ganap.tags.map(
            (tag: string): ReactElement => (
              <TagChip key={tag} tag={tag} />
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
          {/* A ticketed Ganap has no approval step: the payment is the way in. */}
          {ganap.requiresApproval && !ganap.isTicketed && !capacity.isFull && (
            <Text className="mt-1 text-body-md text-muted-foreground">Organizer approval required</Text>
          )}
        </DetailRow>
        <RowDivider />
        <FriendsGoingRow
          friends={friendsGoing}
          isLoading={isFriendsGoingLoading}
          error={friendsGoingError}
          hasMore={hasMoreFriendsGoing}
          testID="event-detail-friends-going"
          avatarsTestID="event-detail-friends-going-avatars"
        />
      </Card>

      <Text className="mt-xl font-allo-semibold text-headline-sm" accessibilityRole="header">
        Hosted by
      </Text>
      {personal || ganap.businessId === null ? (
        <Card className="mt-sm" testID="event-detail-personal-host">
          <View className="min-h-touch flex-row items-center gap-sm">
            <Avatar src={ganap.owner?.avatar} name={organizerName} size="sm" />
            <View className="min-w-0 flex-1">
              <Text className="font-allo-semibold text-headline-sm" numberOfLines={2}>
                {organizerName}
              </Text>
              <Text className="text-body-md text-muted-foreground" numberOfLines={1}>
                {ganap.owner?.username ? `@${ganap.owner.username} · Personal host` : 'Personal host'}
              </Text>
            </View>
          </View>
        </Card>
      ) : (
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
      )}

      {description ? (
        <>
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
              {description}
            </Markdown>
          </View>
        </>
      ) : null}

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
  interactionsEnabled,
  onToggleLike,
  onToggleSave,
  onPrimaryAction,
  onSecondaryAction,
  onReport,
}: EventDetailViewProps): ReactElement {
  const insets = useSafeAreaInsets();
  const theme = useResolvedTheme();
  const [collapsed, setCollapsed] = useState<boolean>(false);
  const [actionBarHeight, setActionBarHeight] = useState<number>(INITIAL_ACTION_BAR_HEIGHT);
  const isLiked: boolean = Boolean(ganap.isLiked);
  const isSaved: boolean = Boolean(ganap.isSaved);
  const likeColor: string = isLiked ? Colors[theme].like : Colors[theme].foreground;
  const saveColor: string = isSaved ? Colors[theme].save : Colors[theme].foreground;
  const organizerName: string = getGanapHostName(ganap, business);
  const organizerBio: string | null = business?.bio?.trim() || null;
  const hasRating: boolean =
    (ganap.ratingCount ?? 0) > 0 && ganap.averageRating !== null && ganap.averageRating !== undefined;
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

  return (
    <View className="flex-1 bg-background">
      <ScrollView
        testID="event-detail-scroll"
        className="flex-1"
        contentContainerStyle={{ paddingBottom: (interactionsEnabled ? actionBarHeight : insets.bottom) + Spacing.md }}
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
        <EventCover ganap={ganap} height={HERO_HEIGHT} />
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
            {interactionsEnabled ? (
              <>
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
            ) : null}
          </>
        }
      />

      {interactionsEnabled ? (
        <EventActionBar
          model={actionModel}
          isPending={isPrimaryPending}
          onPrimaryAction={onPrimaryAction}
          onSecondaryAction={onSecondaryAction}
          onReport={ganap.isMine === true ? undefined : onReport}
          onHeight={setActionBarHeight}
        />
      ) : null}
    </View>
  );
}
