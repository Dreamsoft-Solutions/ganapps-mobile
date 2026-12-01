/**
 * PROTOTYPE ONLY (DS-311, hub #315). Three Event Hub layouts, switched by `?variant=` on the real
 * event-hub route; `?demo=1` adds stand-in reactions and a third announcement. Reactions are local
 * state, never the real mutation. Captured on a throwaway branch and removed once a variant wins.
 *
 * A · Bulletin: details first, updates in one quiet grouped card, reactions behind a React button.
 * B · Updates first: title on the photo, the latest update featured, older ones as rows, Scan and Rate
 *     pinned in a glass bar, reactions as badges on the card corner.
 * C · Channel: Updates and Details segments, updates as the organizer's thread with chat tapbacks.
 */
import {
  ArrowLeft,
  BellRing,
  Calendar,
  Check,
  ChevronDown,
  ChevronRight,
  Clock,
  Globe,
  MapPin,
  Megaphone,
  MessageCircle,
  MessageSquare,
  Plus,
  QrCode,
  RefreshCw,
  Share2,
  SmilePlus,
  Users,
} from 'lucide-react-native';
import type { ComponentType, ReactElement } from 'react';
import { useMemo, useState } from 'react';
import {
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  Pressable,
  RefreshControl,
  ScrollView,
  View,
} from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { Avatar } from '@/components/common/Avatar';
import { Button } from '@/components/common/Button';
import { Card } from '@/components/common/Card';
import { Glass } from '@/components/common/Glass';
import { IconButton } from '@/components/common/IconButton';
import { SegmentControl } from '@/components/common/SegmentControl';
import { Text } from '@/components/common/Text';
import { CoverHeader, isCoverCollapsed } from '@/components/navigation/CoverHeader';
import { BorderRadius, Colors, Spacing } from '@/constants/theme';
import { useEventTime } from '@/hooks/useEventTime';
import { useResolvedTheme } from '@/hooks/useResolvedTheme';
import type { ReactionSummary, ReactionType } from '@/types/chat.types';
import type { AnnouncementType, GanapAnnouncement } from '@/types/ganap.types';
import { CHAT_REACTION_OPTIONS } from '@/utils/chat-engagement';
import { getAttendanceEstimate, getGanapLifecycleLabel } from '@/utils/ganap-detail';
import { formatDateTime } from '@/utils/formatting';
import { PrototypeSwitcher } from '@/components/dev/PrototypeSwitcher';
import { EventHubView, type EventHubViewProps } from './EventHubView';
import { DetailRow, EventCover, FriendsGoingRow, RowDivider, StatusBadge, TagChip } from './EventParts';
import { GanapLocationLink } from './GanapLocationLink';

/** Props each prototype variant receives: the real Hub props plus the demo switch. */
export type HubPrototypeProps = EventHubViewProps & { demo: boolean };

type Tone = 'info' | 'warning' | 'notice';
type IconType = ComponentType<{ size?: number; color?: string }>;

const TYPE_META: Record<AnnouncementType, { label: string; Icon: IconType; tone: Tone }> = {
  GENERAL: { label: 'General', Icon: Megaphone, tone: 'info' },
  REMINDER: { label: 'Reminder', Icon: BellRing, tone: 'warning' },
  UPDATE: { label: 'Update', Icon: RefreshCw, tone: 'notice' },
};

const TONE_INK = {
  info: { text: 'text-info-foreground', color: 'info-foreground', fill: 'bg-info' },
  warning: { text: 'text-warning-foreground', color: 'warning-foreground', fill: 'bg-warning' },
  notice: { text: 'text-notice-foreground', color: 'notice-foreground', fill: 'bg-notice' },
} as const;

const DEMO_EXTRA: GanapAnnouncement = {
  id: 'demo-general',
  ganapId: 'demo',
  createdByUserId: 'demo',
  createdByUsername: 'demo',
  type: 'GENERAL',
  title: 'Doors open at 5:30',
  content:
    'Bring your QR ticket and a valid ID. The east entrance is closed for setup, so please use the main lobby. Parking fills up fast after 6.',
  createdAt: new Date(Date.now() - 1000 * 60 * 40).toISOString(),
  reactionSummary: { counts: [], myReaction: null, total: 0 },
};

const DEMO_COUNTS: ReadonlyArray<ReadonlyArray<[ReactionType, number]>> = [
  [
    ['THUMBS_UP', 12],
    ['HEART', 4],
  ],
  [['THUMBS_UP', 3]],
  [
    ['HEART', 7],
    ['LAUGH', 2],
    ['THUMBS_UP', 1],
  ],
];

/** Local, in-memory reactions so the prototype never calls the real mutation. */
function useProtoReactions(
  announcements: GanapAnnouncement[],
  demo: boolean,
): {
  items: GanapAnnouncement[];
  react: (id: string, reaction: ReactionType | null) => void;
} {
  const base: GanapAnnouncement[] = useMemo((): GanapAnnouncement[] => {
    const list: GanapAnnouncement[] = demo ? [DEMO_EXTRA, ...announcements] : announcements;
    return list.map(
      (item: GanapAnnouncement, index: number): GanapAnnouncement =>
        demo
          ? {
              ...item,
              reactionSummary: {
                counts: (DEMO_COUNTS[index] ?? []).map(([type, count]: [ReactionType, number]) => ({ type, count })),
                myReaction: index === 0 ? 'THUMBS_UP' : null,
                total: 0,
              },
            }
          : item,
    );
  }, [announcements, demo]);
  const [mine, setMine] = useState<Record<string, ReactionType | null>>({});

  const items: GanapAnnouncement[] = base.map((item: GanapAnnouncement): GanapAnnouncement => {
    if (!(item.id in mine)) return item;
    const summary: ReactionSummary = item.reactionSummary ?? { counts: [], myReaction: null, total: 0 };
    const next: ReactionType | null = mine[item.id] ?? null;
    const counts = CHAT_REACTION_OPTIONS.map((option) => {
      const original: number = summary.counts.find((entry) => entry.type === option.value)?.count ?? 0;
      const adjusted: number =
        original - (summary.myReaction === option.value ? 1 : 0) + (next === option.value ? 1 : 0);
      return { type: option.value, count: adjusted };
    }).filter((entry) => entry.count > 0);
    return { ...item, reactionSummary: { counts, myReaction: next, total: 0 } };
  });
  return { items, react: (id: string, reaction: ReactionType | null): void => setMine({ ...mine, [id]: reaction }) };
}

function glyphOf(type: ReactionType): string {
  return CHAT_REACTION_OPTIONS.find((option) => option.value === type)?.glyph ?? '';
}

/** The five choices in a quiet muted pill. */
function ReactionTray({
  mine,
  onPick,
}: {
  mine: ReactionType | null;
  onPick: (reaction: ReactionType | null) => void;
}): ReactElement {
  return (
    <View className="flex-row self-start rounded-full bg-muted p-1">
      {CHAT_REACTION_OPTIONS.map(
        (option): ReactElement => (
          <Pressable
            key={option.value}
            accessibilityRole="button"
            accessibilityLabel={mine === option.value ? option.selectedLabel : option.unselectedLabel}
            onPress={(): void => onPick(mine === option.value ? null : option.value)}
            className={`h-11 w-11 items-center justify-center rounded-full ${mine === option.value ? 'bg-card' : ''}`}
          >
            <Text className="text-headline-sm">{option.glyph}</Text>
          </Pressable>
        ),
      )}
    </View>
  );
}

/** Existing reactions as small glyph-and-count pills; yours is outlined. */
function ReactionCounts({
  summary,
  onToggle,
  framed = false,
}: {
  summary: ReactionSummary | null | undefined;
  onToggle: (reaction: ReactionType | null) => void;
  framed?: boolean;
}): ReactElement | null {
  const counts = summary?.counts.filter((entry) => entry.count > 0) ?? [];
  if (counts.length === 0) return null;
  return (
    <View className="flex-row flex-wrap gap-1">
      {counts.map((entry): ReactElement => {
        const isMine: boolean = summary?.myReaction === entry.type;
        return (
          <Pressable
            key={entry.type}
            hitSlop={6}
            accessibilityRole="button"
            accessibilityLabel={`${entry.count} ${entry.type.toLowerCase()} reactions${isMine ? ', yours' : ''}`}
            onPress={(): void => onToggle(isMine ? null : entry.type)}
            className={`h-8 flex-row items-center gap-1 rounded-full px-2 ${
              isMine ? 'border border-primary-text bg-card' : framed ? 'border border-border bg-card' : 'bg-muted'
            }`}
          >
            <Text className="text-label-md">{glyphOf(entry.type)}</Text>
            <Text
              className="font-allo-semibold text-label-md text-muted-foreground"
              style={{ fontVariant: ['tabular-nums'] }}
            >
              {String(entry.count)}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function TypeLine({ type, time }: { type: AnnouncementType; time?: string }): ReactElement {
  const theme = useResolvedTheme();
  const meta = TYPE_META[type];
  const ink = TONE_INK[meta.tone];
  return (
    <View className="flex-row items-center gap-1">
      <meta.Icon size={14} color={Colors[theme][ink.color]} />
      <Text className={`font-allo-semibold text-label-md ${ink.text}`}>{meta.label}</Text>
      {time ? <Text className="text-label-md text-muted-foreground">{` · ${time}`}</Text> : null}
    </View>
  );
}

function HubHeader({
  title,
  collapsed,
  props,
}: {
  title: string;
  collapsed: boolean;
  props: HubPrototypeProps;
}): ReactElement {
  return (
    <CoverHeader
      title={title}
      collapsed={collapsed}
      covered={props.isCovered}
      leading={
        <IconButton variant="glass" accessibilityLabel="Go back" onPress={props.onBack}>
          <ArrowLeft size={20} />
        </IconButton>
      }
      trailing={
        <>
          <IconButton variant="glass" accessibilityLabel="Share event" onPress={(): void => void props.onShare()}>
            <Share2 size={18} />
          </IconButton>
          <IconButton
            variant="glass"
            accessibilityLabel="Event chat"
            disabled={!props.onOpenChat}
            onPress={props.onOpenChat ?? ((): void => {})}
          >
            <MessageCircle size={18} />
          </IconButton>
        </>
      }
    />
  );
}

function DetailsCard({ props }: { props: HubPrototypeProps }): ReactElement {
  const theme = useResolvedTheme();
  const c = Colors[theme];
  const { ganap, schedule } = props;
  const address: string | null = ganap.address?.trim() || null;
  return (
    <Card>
      <DetailRow icon={<Calendar size={20} color={c['primary-text']} />} label="Date" value={schedule.dateLabel} />
      <RowDivider />
      <DetailRow icon={<Clock size={20} color={c['primary-text']} />} label="Time" value={schedule.timeLabel} />
      <RowDivider />
      <GanapLocationLink latitude={ganap.locationLat} longitude={ganap.locationLong} locationName={address}>
        <DetailRow
          icon={<MapPin size={20} color={c['primary-text']} />}
          label="Location"
          value={address ?? 'Location to be announced'}
        />
      </GanapLocationLink>
      <RowDivider />
      <DetailRow
        icon={<Users size={20} color={c['primary-text']} />}
        label="Attendance"
        value={getAttendanceEstimate(ganap.registrationCount)}
      />
      <RowDivider />
      <FriendsGoingRow
        friends={props.friendsGoing}
        isLoading={props.isFriendsGoingLoading}
        error={props.friendsGoingError}
        hasMore={props.hasMoreFriendsGoing}
        onRetry={props.onRetryFriendsGoing}
      />
    </Card>
  );
}

function Badges({ props }: { props: HubPrototypeProps }): ReactElement {
  const theme = useResolvedTheme();
  const now = useEventTime(props.ganap.endDate);
  const lifecycle: string | null = getGanapLifecycleLabel(props.ganap, now);
  return (
    <View className="flex-row flex-wrap items-center gap-xs">
      {lifecycle && <StatusBadge label={lifecycle} />}
      <View className="flex-row items-center gap-1 rounded-full bg-info px-sm py-1">
        <Globe size={14} color={Colors[theme]['info-foreground']} />
        <Text className="font-allo-semibold text-label-md text-info-foreground">Public</Text>
      </View>
      {props.ganap.tags.map(
        (tag: string): ReactElement => (
          <TagChip key={tag} tag={tag} />
        ),
      )}
    </View>
  );
}

/** Scan and Rate as compact rows, shared by A and C. */
function TaskRows({ props }: { props: HubPrototypeProps }): ReactElement {
  const theme = useResolvedTheme();
  const c = Colors[theme];
  const rows: ReactElement[] = [];
  if (props.scanState === 'recorded')
    rows.push(
      <View key="scan" className="min-h-touch flex-row items-center gap-md">
        <Check size={20} color={c['primary-text']} />
        <Text className="flex-1 text-body-md">Attendance recorded</Text>
      </View>,
    );
  if (props.scanState === 'available')
    rows.push(
      <Pressable key="scan" onPress={props.onScanAttendance} className="min-h-touch flex-row items-center gap-md">
        <QrCode size={20} color={c['primary-text']} />
        <Text className="flex-1 font-allo-semibold text-body-md">Scan attendance QR</Text>
        <ChevronRight size={20} color={c['muted-foreground']} />
      </Pressable>,
    );
  if (props.scanState === 'locked' || props.scanState === 'closed')
    rows.push(
      <View key="scan" className="min-h-touch flex-row items-center gap-md">
        <QrCode size={20} color={c['muted-foreground']} />
        <Text className="flex-1 text-body-md">
          {props.scanState === 'closed' ? 'Attendance scan is closed' : 'Attendance scan opens before the event'}
        </Text>
      </View>,
    );
  if (props.feedbackState.kind === 'actionable')
    rows.push(
      <Pressable key="rate" onPress={props.onGiveFeedback} className="min-h-touch flex-row items-center gap-md">
        <MessageSquare size={20} color={c['primary-text']} />
        <Text className="flex-1 font-allo-semibold text-body-md">Rate this event</Text>
        <ChevronRight size={20} color={c['muted-foreground']} />
      </Pressable>,
    );
  if (props.feedbackState.kind === 'submitted')
    rows.push(
      <View key="rate" className="min-h-touch flex-row items-center gap-md">
        <Check size={20} color={c['primary-text']} />
        <Text className="flex-1 text-body-md">Rating submitted</Text>
      </View>,
    );
  return (
    <Card>
      {rows.map(
        (row: ReactElement, index: number): ReactElement => (
          <View key={row.key ?? index}>
            {index > 0 && <RowDivider />}
            {row}
          </View>
        ),
      )}
    </Card>
  );
}

function useCollapse(height: number): [boolean, (event: NativeSyntheticEvent<NativeScrollEvent>) => void] {
  const [collapsed, setCollapsed] = useState<boolean>(false);
  return [
    collapsed,
    (event: NativeSyntheticEvent<NativeScrollEvent>): void => setCollapsed(isCoverCollapsed(event, height)),
  ];
}

// ─── A · Bulletin ──────────────────────────────────────────────────────────────

function QuietReactions({
  summary,
  onSelect,
}: {
  summary: ReactionSummary | null | undefined;
  onSelect: (reaction: ReactionType | null) => void;
}): ReactElement {
  const theme = useResolvedTheme();
  const [open, setOpen] = useState<boolean>(false);
  return (
    <View className="mt-sm gap-xs">
      <View className="flex-row items-center gap-xs">
        <ReactionCounts summary={summary} onToggle={onSelect} />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={open ? 'Close reactions' : 'React'}
          hitSlop={8}
          onPress={(): void => setOpen(!open)}
          className="h-8 flex-row items-center gap-1 rounded-full px-2"
        >
          <SmilePlus size={18} color={Colors[theme]['muted-foreground']} />
          {(summary?.counts.length ?? 0) === 0 && <Text className="text-label-md text-muted-foreground">React</Text>}
        </Pressable>
      </View>
      {open && (
        <ReactionTray
          mine={summary?.myReaction ?? null}
          onPick={(reaction: ReactionType | null): void => {
            onSelect(reaction);
            setOpen(false);
          }}
        />
      )}
    </View>
  );
}

/** A · Bulletin: details first, then every update in one quiet grouped card. */
export function HubVariantA(props: HubPrototypeProps): ReactElement {
  const insets = useSafeAreaInsets();
  const [collapsed, onScroll] = useCollapse(176);
  const { items, react } = useProtoReactions(props.announcements, props.demo);
  const organizer: string = props.business?.name || props.ganap.businessName;
  return (
    <View className="flex-1 bg-background">
      <ScrollView
        onScroll={onScroll}
        scrollEventThrottle={16}
        contentContainerStyle={{ paddingBottom: insets.bottom + 96 }}
        refreshControl={
          <RefreshControl refreshing={props.isRefreshing} onRefresh={(): void => void props.onRefresh()} />
        }
      >
        <EventCover ganap={props.ganap} height={176} />
        <View className="px-md pt-lg">
          <Text className="font-allo-bold text-headline-lg">{props.ganap.title}</Text>
          <View className="mt-sm">
            <Badges props={props} />
          </View>
          <View className="mt-lg">
            <DetailsCard props={props} />
          </View>
          <View className="mt-md">
            <TaskRows props={props} />
          </View>

          <View className="mt-xl flex-row items-baseline justify-between">
            <Text className="font-allo-semibold text-headline-sm">Updates</Text>
            <Text className="text-label-md text-muted-foreground">from {organizer}</Text>
          </View>
          <Card className="mt-sm">
            {items.length === 0 ? (
              <Text className="py-sm text-body-md text-muted-foreground">
                No announcements yet. The organizer will post updates here.
              </Text>
            ) : (
              items.map(
                (item: GanapAnnouncement, index: number): ReactElement => (
                  <View key={item.id}>
                    {index > 0 && <View className="my-md h-px bg-border" />}
                    <TypeLine type={item.type} time={formatDateTime(item.createdAt)} />
                    {item.title ? (
                      <Text className="mt-xs font-allo-semibold text-headline-sm">{item.title}</Text>
                    ) : null}
                    <Text className="mt-xs text-body-md">{item.content}</Text>
                    <QuietReactions
                      summary={item.reactionSummary}
                      onSelect={(reaction: ReactionType | null): void => react(item.id, reaction)}
                    />
                  </View>
                ),
              )
            )}
          </Card>
        </View>
      </ScrollView>
      <HubHeader title="Event Hub" collapsed={collapsed} props={props} />
    </View>
  );
}

// ─── B · Updates first ─────────────────────────────────────────────────────────

function BottomScrim({ height }: { height: number }): ReactElement {
  return (
    <Svg pointerEvents="none" width="100%" height={height} style={{ position: 'absolute', bottom: 0, left: 0 }}>
      <Defs>
        <LinearGradient id="hub-b-bottom" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={Colors.dark.background} stopOpacity={0} />
          <Stop offset="1" stopColor={Colors.dark.background} stopOpacity={0.85} />
        </LinearGradient>
      </Defs>
      <Rect width="100%" height="100%" fill="url(#hub-b-bottom)" />
    </Svg>
  );
}

/** Reactions as badges hanging off the card's lower edge, with a + that opens the tray. */
function CornerReactions({
  summary,
  onSelect,
}: {
  summary: ReactionSummary | null | undefined;
  onSelect: (reaction: ReactionType | null) => void;
}): ReactElement {
  const theme = useResolvedTheme();
  const [open, setOpen] = useState<boolean>(false);
  return (
    <>
      {open && (
        <View className="mt-sm">
          <ReactionTray
            mine={summary?.myReaction ?? null}
            onPick={(reaction: ReactionType | null): void => {
              onSelect(reaction);
              setOpen(false);
            }}
          />
        </View>
      )}
      <View className="absolute -bottom-4 right-md flex-row items-center gap-1">
        <ReactionCounts summary={summary} onToggle={onSelect} framed />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={open ? 'Close reactions' : 'Add reaction'}
          hitSlop={8}
          onPress={(): void => setOpen(!open)}
          className="h-8 w-8 items-center justify-center rounded-full border border-border bg-card"
        >
          <Plus size={16} color={Colors[theme]['muted-foreground']} />
        </Pressable>
      </View>
    </>
  );
}

function EarlierRow({
  item,
  onReact,
}: {
  item: GanapAnnouncement;
  onReact: (reaction: ReactionType | null) => void;
}): ReactElement {
  const theme = useResolvedTheme();
  const [open, setOpen] = useState<boolean>(false);
  const meta = TYPE_META[item.type];
  return (
    <View>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        onPress={(): void => setOpen(!open)}
        className="min-h-touch flex-row items-center gap-md py-xs"
      >
        <meta.Icon size={18} color={Colors[theme][TONE_INK[meta.tone].color]} />
        <View className="min-w-0 flex-1">
          <Text className="font-allo-semibold text-body-md" numberOfLines={1}>
            {item.title || item.content}
          </Text>
          <Text className="text-label-md text-muted-foreground">{formatDateTime(item.createdAt)}</Text>
        </View>
        <ChevronDown
          size={18}
          color={Colors[theme]['muted-foreground']}
          style={{ transform: [{ rotate: open ? '180deg' : '0deg' }] }}
        />
      </Pressable>
      {open && (
        <View className="pb-sm" style={{ paddingLeft: 18 + Spacing.md }}>
          <Text className="text-body-md">{item.content}</Text>
          <View className="mt-sm">
            <QuietReactions summary={item.reactionSummary} onSelect={onReact} />
          </View>
        </View>
      )}
    </View>
  );
}

/** B · Updates first: the newest update leads; details fold away; tasks are pinned. */
export function HubVariantB(props: HubPrototypeProps): ReactElement {
  const insets = useSafeAreaInsets();
  const theme = useResolvedTheme();
  const [collapsed, onScroll] = useCollapse(260);
  const [infoOpen, setInfoOpen] = useState<boolean>(false);
  const { items, react } = useProtoReactions(props.announcements, props.demo);
  const [latest, ...earlier] = items;
  const c = Colors[theme];
  const hasTask: boolean = props.scanState === 'available' || props.feedbackState.kind === 'actionable';

  return (
    <View className="flex-1 bg-background">
      <ScrollView
        onScroll={onScroll}
        scrollEventThrottle={16}
        contentContainerStyle={{ paddingBottom: insets.bottom + (hasTask ? 180 : 96) }}
        refreshControl={
          <RefreshControl refreshing={props.isRefreshing} onRefresh={(): void => void props.onRefresh()} />
        }
      >
        <View>
          <EventCover ganap={props.ganap} height={260} />
          <BottomScrim height={180} />
          <View className="absolute inset-x-0 bottom-0 px-md pb-md">
            <Text className="font-allo-bold text-headline-lg" style={{ color: Colors.dark.foreground }}>
              {props.ganap.title}
            </Text>
            <Text className="mt-1 text-body-md" style={{ color: Colors.dark.foreground, opacity: 0.85 }}>
              {`${props.schedule.dateLabel} · ${props.schedule.timeLabel}`}
            </Text>
          </View>
        </View>

        <View className="px-md pt-md">
          <Badges props={props} />

          {latest ? (
            <>
              <Text className="mt-lg font-allo-semibold text-headline-sm">Latest</Text>
              <Card className="mb-md mt-sm">
                <TypeLine type={latest.type} time={formatDateTime(latest.createdAt)} />
                {latest.title ? <Text className="mt-sm font-allo-bold text-headline-md">{latest.title}</Text> : null}
                <Text className="mt-xs pb-sm text-body-lg">{latest.content}</Text>
                <CornerReactions
                  summary={latest.reactionSummary}
                  onSelect={(reaction: ReactionType | null): void => react(latest.id, reaction)}
                />
              </Card>
            </>
          ) : (
            <Card className="mt-lg">
              <Text className="text-body-md text-muted-foreground">
                No announcements yet. The organizer will post updates here.
              </Text>
            </Card>
          )}

          {earlier.length > 0 && (
            <>
              <Text className="mt-lg font-allo-semibold text-headline-sm">Earlier</Text>
              <Card className="mt-sm py-xs">
                {earlier.map(
                  (item: GanapAnnouncement, index: number): ReactElement => (
                    <View key={item.id}>
                      {index > 0 && <RowDivider />}
                      <EarlierRow
                        item={item}
                        onReact={(reaction: ReactionType | null): void => react(item.id, reaction)}
                      />
                    </View>
                  ),
                )}
              </Card>
            </>
          )}

          <Pressable
            accessibilityRole="button"
            accessibilityState={{ expanded: infoOpen }}
            onPress={(): void => setInfoOpen(!infoOpen)}
            className="mt-lg"
          >
            <Card className="min-h-touch flex-row items-center gap-md">
              <MapPin size={20} color={c['primary-text']} />
              <View className="min-w-0 flex-1">
                <Text className="font-allo-semibold text-body-md">Event info</Text>
                <Text className="text-label-md text-muted-foreground" numberOfLines={1}>
                  {props.ganap.address?.trim() || 'Date, time and place'}
                </Text>
              </View>
              <ChevronDown
                size={18}
                color={c['muted-foreground']}
                style={{ transform: [{ rotate: infoOpen ? '180deg' : '0deg' }] }}
              />
            </Card>
          </Pressable>
          {infoOpen && (
            <View className="mt-sm">
              <DetailsCard props={props} />
            </View>
          )}
        </View>
      </ScrollView>

      {hasTask && (
        <View className="absolute inset-x-0 bottom-0 px-md" style={{ paddingBottom: insets.bottom + Spacing.sm }}>
          <Glass variant="strong" rim="lg" radius={BorderRadius.xl}>
            <View className="gap-sm p-sm">
              {props.scanState === 'available' && (
                <Button size="lg" leftIcon={<QrCode />} onPress={props.onScanAttendance}>
                  Scan attendance QR
                </Button>
              )}
              {props.feedbackState.kind === 'actionable' && (
                <Button size="lg" variant="secondary" leftIcon={<MessageSquare />} onPress={props.onGiveFeedback}>
                  Rate this event
                </Button>
              )}
            </View>
          </Glass>
        </View>
      )}
      <HubHeader title={props.ganap.title} collapsed={collapsed} props={props} />
    </View>
  );
}

// ─── C · Channel ───────────────────────────────────────────────────────────────

type HubTab = 'updates' | 'details';

/** C · Channel: Updates and Details segments; updates read as the organizer's thread. */
export function HubVariantC(props: HubPrototypeProps): ReactElement {
  const insets = useSafeAreaInsets();
  const theme = useResolvedTheme();
  const c = Colors[theme];
  const [collapsed, onScroll] = useCollapse(176);
  const [tab, setTab] = useState<HubTab>('updates');
  const [pickerFor, setPickerFor] = useState<string | null>(null);
  const { items, react } = useProtoReactions(props.announcements, props.demo);
  const organizer: string = props.business?.name || props.ganap.businessName;

  return (
    <View className="flex-1 bg-background">
      <ScrollView
        onScroll={onScroll}
        scrollEventThrottle={16}
        contentContainerStyle={{ paddingBottom: insets.bottom + 96 }}
        refreshControl={
          <RefreshControl refreshing={props.isRefreshing} onRefresh={(): void => void props.onRefresh()} />
        }
      >
        <EventCover ganap={props.ganap} height={176} />
        <View className="px-md pt-lg">
          <Text className="font-allo-bold text-headline-lg">{props.ganap.title}</Text>
          <View className="mt-sm">
            <Badges props={props} />
          </View>
          <View className="mt-lg">
            <SegmentControl
              label="Event Hub sections"
              value={tab}
              onChange={setTab}
              options={[
                { value: 'updates', label: `Updates${items.length ? ` · ${items.length}` : ''}` },
                { value: 'details', label: 'Details' },
              ]}
            />
          </View>

          {tab === 'details' ? (
            <View className="mt-md gap-md">
              <DetailsCard props={props} />
              <TaskRows props={props} />
            </View>
          ) : (
            <View className="mt-md">
              {(props.scanState === 'available' || props.feedbackState.kind === 'actionable') && (
                <View className="mb-md flex-row flex-wrap gap-sm">
                  {props.scanState === 'available' && (
                    <Button size="sm" leftIcon={<QrCode />} onPress={props.onScanAttendance}>
                      Scan attendance
                    </Button>
                  )}
                  {props.feedbackState.kind === 'actionable' && (
                    <Button size="sm" variant="outline" leftIcon={<MessageSquare />} onPress={props.onGiveFeedback}>
                      Rate this event
                    </Button>
                  )}
                </View>
              )}
              <View className="mb-sm flex-row items-center gap-sm">
                <Avatar src={props.business?.displayPicture} name={organizer} size="xs" />
                <View>
                  <Text className="font-allo-semibold text-body-md">{organizer}</Text>
                  <Text className="text-label-md text-muted-foreground">Organizer · posts here on event day</Text>
                </View>
              </View>
              {items.length === 0 ? (
                <Text className="py-lg text-center text-body-md text-muted-foreground">
                  No announcements yet. The organizer will post updates here.
                </Text>
              ) : (
                items.map(
                  (item: GanapAnnouncement): ReactElement => (
                    <View key={item.id} className="mb-lg">
                      <View
                        className="self-start rounded-xl border border-border bg-card px-md py-sm"
                        style={{ maxWidth: '92%', borderTopLeftRadius: BorderRadius.sm }}
                      >
                        <TypeLine type={item.type} />
                        {item.title ? (
                          <Text className="mt-xs font-allo-semibold text-headline-sm">{item.title}</Text>
                        ) : null}
                        <Text className="mt-xs text-body-md">{item.content}</Text>
                      </View>
                      <View className="mt-xs flex-row items-center gap-xs">
                        <Text className="text-label-sm text-muted-foreground">{formatDateTime(item.createdAt)}</Text>
                        <ReactionCounts
                          summary={item.reactionSummary}
                          onToggle={(reaction: ReactionType | null): void => react(item.id, reaction)}
                        />
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel="Add reaction"
                          hitSlop={8}
                          onPress={(): void => setPickerFor(pickerFor === item.id ? null : item.id)}
                          className="h-8 w-8 items-center justify-center rounded-full"
                        >
                          <SmilePlus size={16} color={c['muted-foreground']} />
                        </Pressable>
                      </View>
                      {pickerFor === item.id && (
                        <View className="mt-xs">
                          <ReactionTray
                            mine={item.reactionSummary?.myReaction ?? null}
                            onPick={(reaction: ReactionType | null): void => {
                              react(item.id, reaction);
                              setPickerFor(null);
                            }}
                          />
                        </View>
                      )}
                    </View>
                  ),
                )
              )}
            </View>
          )}
        </View>
      </ScrollView>
      <HubHeader title="Event Hub" collapsed={collapsed} props={props} />
    </View>
  );
}

const HUB_VARIANTS = [
  { key: 'now', name: 'Current' },
  { key: 'A', name: 'Bulletin' },
  { key: 'B', name: 'Updates first' },
  { key: 'C', name: 'Channel' },
] as const;

/**
 * PROTOTYPE ONLY. Renders the current Event Hub or a variant from `?variant=`, with the switcher pill.
 *
 * @param props - The real Event Hub props.
 * @returns The chosen layout.
 */
export function EventHubPrototypeSwitch(props: EventHubViewProps): ReactElement {
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ variant?: string; demo?: string }>();
  const variant: string = params.variant ?? 'now';
  const demo: boolean = params.demo === '1';
  const view: ReactElement =
    variant === 'A' ? (
      <HubVariantA {...props} demo={demo} />
    ) : variant === 'B' ? (
      <HubVariantB {...props} demo={demo} />
    ) : variant === 'C' ? (
      <HubVariantC {...props} demo={demo} />
    ) : (
      <EventHubView {...props} />
    );
  return (
    <View className="flex-1">
      {view}
      <PrototypeSwitcher
        variants={HUB_VARIANTS}
        current={variant}
        demo={demo}
        bottom={insets.bottom + (variant === 'B' ? 112 : Spacing.xs)}
      />
    </View>
  );
}
