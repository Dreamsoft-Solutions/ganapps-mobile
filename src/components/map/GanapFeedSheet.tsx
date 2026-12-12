import BottomSheet, {
  type BottomSheetBackgroundProps,
  BottomSheetFlatList,
  BottomSheetView,
} from '@gorhom/bottom-sheet';
import { X, ZoomIn } from 'lucide-react-native';
import type { ReactElement } from 'react';
import { useCallback, useEffect, useMemo, useRef } from 'react';
import { Pressable, useWindowDimensions, View } from 'react-native';
import { ScrollView } from 'react-native-gesture-handler';
import type { SharedValue } from 'react-native-reanimated';
import { Empty } from '@/components/common/Empty';
import { ErrorView } from '@/components/common/Error';
import { Glass } from '@/components/common/Glass';
import { IconButton } from '@/components/common/IconButton';
import { Loading } from '@/components/common/Loading';
import { Text } from '@/components/common/Text';
import { GanapFeedCard } from '@/components/lists/GanapFeedCard';
import { BorderRadius, Colors, Spacing } from '@/constants/theme';
import { MIN_TOUCH_TARGET } from '@/constants/touch-target';
import type { UseGanapsResult } from '@/hooks/useGanaps';
import { useResolvedTheme } from '@/hooks/useResolvedTheme';
import type { GanapListItem } from '@/types/ganap.types';
import {
  buildFeedSheetSnapPoints,
  type FeedSheetMode,
  resolveClusterZoomTarget,
  resolveFeedSheetEmptyMessage,
  resolveFeedSheetMode,
  resolveFeedSheetTitle,
} from '@/utils/feed-sheet';
import {
  type ClusterZoomTarget,
  type GanapClusterFeature,
  type GanapClusterIndex,
  getClusterLeaves,
} from '@/utils/map-clustering';

export interface GanapFeedSheetProps {
  feed: UseGanapsResult;
  /** Whether a search or tag is active, so the empty state can say which emptiness this is. */
  hasActiveFilters: boolean;
  /** Whether a distance filter actually reached the server, so the title does not overclaim. */
  isNearbyApplied: boolean;
  /**
   * Height of everything floating above the sheet — the safe-area inset plus the
   * search bar and chips. The sheet never rises past it, so the title stays clear
   * of the status bar and the filters stay reachable while the feed is expanded.
   */
  topOverlayHeight: number;
  /**
   * Height of the strip the tab bar island floats over, in dp. The sheet passes under the island,
   * so its peek is raised by this much and its list pads by it, keeping the last row clear.
   */
  islandReserve: number;
  /** Shared native position keeps floating map controls above the moving sheet. */
  animatedPosition?: SharedValue<number>;
  selectedGanap: GanapListItem | null;
  selectedCluster: GanapClusterFeature | null;
  clusterIndex: GanapClusterIndex;
  onSelectGanap: (ganap: GanapListItem) => void;
  onClearSelection: (reason?: 'keep-current') => void;
  /**
   * The user closed the sheet, by swiping it down or with the close button. The
   * screen decides what that means: clearing a selection, or turning Nearby off.
   */
  onClose: () => void;
  onZoomToCluster: (target: ClusterZoomTarget) => void;
  /** Home's ranked feed (v2), when it shows the list; `null` keeps today's sheet. */
  ranked?: RankedSheet | null;
}

/** How the sheet reads while it is Home's ranked feed. */
export interface RankedSheet {
  /** The browse title, from the point the server ranked around. */
  title: string;
  /** "Discover weekly": the best-ranked Ganaps starting within seven days; empty hides the row. */
  weekly: GanapListItem[];
  /** True while the ranked list is Home itself: it cannot be swiped away or closed. */
  persistent: boolean;
}

/** Icon size of the header's zoom-in and close buttons, in points. */
const HEADER_ACTION_ICON_SIZE = 20;

/**
 * Slop on each edge that brings the header icons up to the 48-point floor in
 * `docs/DESIGN.md` without making them look bigger. The header's `gap-xl` keeps
 * the two slopped areas from overlapping.
 */
const HEADER_ACTION_HIT_SLOP: number = (MIN_TOUCH_TARGET - HEADER_ACTION_ICON_SIZE) / 2;

interface FeedSheetHeaderProps {
  title: string;
  mode: FeedSheetMode;
  onZoomIn: () => void;
  onClose: () => void;
  /** Hides the close button while the sheet is Home itself. */
  canClose: boolean;
}

/**
 * The sheet's grab handle: the drag indicator, the title, and the controls that
 * leave a selection.
 *
 * This is passed to `BottomSheet` as `handleComponent` rather than rendered as a
 * sibling of the body. `BottomSheetView` is `position: 'absolute', top: 0` — it
 * is the sheet's single content container, not a stacking box — so a header
 * rendered beside the list would sit underneath it at the same origin. Being the
 * handle also means dragging from the title works, and the title stays put while
 * the list scrolls.
 *
 * Supplying `handleComponent` replaces the library's own indicator, so this
 * draws it.
 *
 * @param props - The title, the current mode, and the two actions
 * @returns The handle
 */
function FeedSheetHeader({ title, mode, onZoomIn, onClose, canClose }: FeedSheetHeaderProps): ReactElement {
  const theme = useResolvedTheme();

  return (
    <View testID="ganap-feed-sheet-header" className="pt-sm">
      <View className="h-1 w-10 self-center rounded-full" style={{ backgroundColor: Colors[theme].border }} />

      <View className="mt-sm flex-row items-center justify-between px-md pb-xs">
        <Text accessibilityRole="header" className="font-allo-bold text-headline-sm text-foreground">
          {title}
        </Text>

        <View className="flex-row items-center gap-xl">
          {mode === 'cluster' && (
            <Pressable
              onPress={onZoomIn}
              hitSlop={HEADER_ACTION_HIT_SLOP}
              accessibilityRole="button"
              accessibilityLabel="Zoom in to this area"
            >
              <ZoomIn size={HEADER_ACTION_ICON_SIZE} color={Colors[theme]['primary-text']} />
            </Pressable>
          )}
          {canClose && (
            <IconButton size="sm" accessibilityLabel="Close events list" onPress={onClose}>
              <X size={HEADER_ACTION_ICON_SIZE} color={Colors[theme].foreground} />
            </IconButton>
          )}
        </View>
      </View>
    </View>
  );
}

/**
 * The sheet's surface: Solid glass, rounded at the top only. The sheet runs to
 * the screen's bottom edge under the tab bar island, so its bottom corners stay square.
 *
 * @param props - The library's absolute-fill style and pointer events
 * @returns The sheet background
 */
function FeedSheetBackground({ style, pointerEvents }: BottomSheetBackgroundProps): ReactElement {
  return (
    <Glass
      variant="solid"
      radius={BorderRadius.xl}
      pointerEvents={pointerEvents}
      style={[style, { borderBottomLeftRadius: 0, borderBottomRightRadius: 0 }]}
    />
  );
}

interface FeedSheetBodyProps {
  mode: FeedSheetMode;
  feed: UseGanapsResult;
  items: GanapListItem[];
  hasActiveFilters: boolean;
  onSelectGanap: (ganap: GanapListItem) => void;
  onEndReached: () => void;
  islandReserve: number;
  /** Discover weekly cards, shown above the list in browse mode. */
  weekly: GanapListItem[];
}

/** Share of the screen a weekly card takes, so the next one peeks in at the edge. */
const WEEKLY_CARD_SHARE = 0.85;
/** One stable empty list, so the list memo does not recompute on every render. */
const NO_WEEKLY: GanapListItem[] = [];

/**
 * "Discover weekly": a horizontal row of the week's best-ranked Ganaps above Home's list.
 *
 * @param props - The weekly Ganaps and the open action
 * @returns The section
 */
function DiscoverWeekly({
  ganaps,
  onSelectGanap,
}: {
  ganaps: GanapListItem[];
  onSelectGanap: (ganap: GanapListItem) => void;
}): ReactElement {
  const cardWidth: number = Math.round(useWindowDimensions().width * WEEKLY_CARD_SHARE);
  return (
    <View testID="discover-weekly" className="pb-md">
      <Text accessibilityRole="header" className="font-allo-bold text-body-xl text-foreground">
        Discover weekly
      </Text>
      <Text className="pb-sm text-label-md text-muted-foreground">
        The best picks happening in the next seven days.
      </Text>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        decelerationRate="fast"
        snapToInterval={cardWidth + Spacing.md}
        contentContainerStyle={{ gap: Spacing.md }}
      >
        {ganaps.map(
          (ganap: GanapListItem): ReactElement => (
            <View key={ganap.id} style={{ width: cardWidth }}>
              <GanapFeedCard ganap={ganap} onPress={(): void => onSelectGanap(ganap)} />
            </View>
          ),
        )}
      </ScrollView>
      <Text accessibilityRole="header" className="pt-md font-allo-bold text-body-xl text-foreground">
        All events
      </Text>
    </View>
  );
}

/**
 * Whatever the sheet is currently showing: a state, or the list.
 *
 * Loading and error belong to the feed query, so they surface only in `browse`.
 * A cluster or a single selection always has its items in hand already.
 *
 * @param props - The mode, the feed query, and the rows to render
 * @returns The sheet body
 */
function FeedSheetBody({
  mode,
  feed,
  items,
  hasActiveFilters,
  onSelectGanap,
  onEndReached,
  islandReserve,
  weekly,
}: FeedSheetBodyProps): ReactElement {
  if (mode === 'browse' && feed.isLoading) {
    return (
      <BottomSheetView>
        <View className="h-40">
          <Loading message="Finding events" />
        </View>
      </BottomSheetView>
    );
  }

  if (mode === 'browse' && feed.failure) {
    return (
      <BottomSheetView>
        <View className="h-40">
          <ErrorView error={feed.failure} />
        </View>
      </BottomSheetView>
    );
  }

  if (items.length === 0) {
    return (
      <BottomSheetView>
        <View className="h-40">
          <Empty message={resolveFeedSheetEmptyMessage({ mode, hasActiveFilters })} />
        </View>
      </BottomSheetView>
    );
  }

  return (
    <BottomSheetFlatList
      testID="ganap-feed-sheet-list"
      data={items}
      keyExtractor={(item: GanapListItem): string => item.id}
      contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: islandReserve + Spacing.lg }}
      renderItem={({ item }: { item: GanapListItem }): ReactElement => (
        <GanapFeedCard ganap={item} onPress={(): void => onSelectGanap(item)} />
      )}
      ListHeaderComponent={
        mode === 'browse' && weekly.length > 0 ? <DiscoverWeekly ganaps={weekly} onSelectGanap={onSelectGanap} /> : null
      }
      onEndReached={onEndReached}
      onEndReachedThreshold={0.5}
      ListFooterComponent={feed.isFetchingNextPage ? <Loading /> : null}
    />
  );
}

/**
 * The map tab's event list sheet, mounted for a selected pin or cluster, or
 * while the Nearby filter is on.
 *
 * It keeps the map unobstructed otherwise. A selection shows the selected Ganap
 * or the selected cluster's leaves; with no selection, the sheet is the Nearby
 * list, which is the same filtered feed the map's pins come from.
 *
 * In `cluster` mode the list is the cluster's leaves — a local array derived
 * from the map's single large page — not the infinite feed.
 *
 * @param props - The feed query, the current selection, and the map callbacks
 * @returns The bottom sheet
 */
export function GanapFeedSheet({
  feed,
  hasActiveFilters,
  isNearbyApplied,
  topOverlayHeight,
  islandReserve,
  animatedPosition,
  selectedGanap,
  selectedCluster,
  clusterIndex,
  onSelectGanap,
  onClearSelection,
  onClose,
  onZoomToCluster,
  ranked = null,
}: GanapFeedSheetProps): ReactElement {
  const sheetRef = useRef<BottomSheet>(null);

  const { mode } = resolveFeedSheetMode({ selectedGanap, selectedCluster });

  const snapPoints = useMemo((): (string | number)[] => buildFeedSheetSnapPoints(islandReserve), [islandReserve]);

  /**
   * Re-resolved inside the effect so the selection itself is the dependency.
   * Depending on `snapIndex` alone would miss a browse-to-selected change, since
   * both resolve to the peek — leaving a sheet the user had dragged open still
   * showing the whole feed after they tapped a single pin.
   */
  useEffect((): void => {
    const target = resolveFeedSheetMode({ selectedGanap, selectedCluster });
    sheetRef.current?.snapToIndex(target.snapIndex);
  }, [selectedGanap, selectedCluster]);

  const leaves: GanapListItem[] = useMemo(
    (): GanapListItem[] => (selectedCluster === null ? [] : getClusterLeaves(clusterIndex, selectedCluster)),
    [clusterIndex, selectedCluster],
  );

  const weekly: GanapListItem[] = ranked?.weekly ?? NO_WEEKLY;
  const items: GanapListItem[] = useMemo((): GanapListItem[] => {
    if (mode === 'cluster') return leaves;
    if (mode === 'selected' && selectedGanap) return [selectedGanap];
    if (weekly.length === 0) return feed.items;
    const shown = new Set(weekly.map((ganap: GanapListItem): string => ganap.id));
    return feed.items.filter((ganap: GanapListItem): boolean => !shown.has(ganap.id));
  }, [mode, leaves, selectedGanap, feed.items, weekly]);

  const isRankedBrowse: boolean = ranked !== null && mode === 'browse';
  const canClose: boolean = !(isRankedBrowse && ranked?.persistent === true);
  const title: string =
    isRankedBrowse && ranked
      ? ranked.title
      : resolveFeedSheetTitle({ mode, leafCount: leaves.length, isNearbyApplied });

  const handleEndReached = useCallback((): void => {
    if (mode !== 'browse') return;
    if (feed.hasNextPage && !feed.isFetchingNextPage) void feed.fetchNextPage();
  }, [mode, feed.hasNextPage, feed.isFetchingNextPage, feed.fetchNextPage]);

  const handleSheetChange = useCallback(
    (index: number): void => {
      if (index < 0) onClose();
    },
    [onClose],
  );

  const handleZoomIn = useCallback((): void => {
    if (!selectedCluster) return;
    const target = resolveClusterZoomTarget(clusterIndex, selectedCluster);
    if (target === null) return;
    onZoomToCluster(target);
    /**
     * Expanding the cluster dissolves it, and the screen only clears a selection
     * when the dataset changes — which zooming does not do. Without this the
     * sheet keeps listing leaves of a cluster that no longer exists.
     */
    onClearSelection('keep-current');
  }, [clusterIndex, onZoomToCluster, onClearSelection, selectedCluster]);

  const renderHandle = useCallback(
    (): ReactElement => (
      <FeedSheetHeader title={title} mode={mode} onZoomIn={handleZoomIn} onClose={onClose} canClose={canClose} />
    ),
    [title, mode, handleZoomIn, onClose, canClose],
  );

  return (
    <BottomSheet
      ref={sheetRef}
      index={0}
      snapPoints={snapPoints}
      topInset={topOverlayHeight}
      animatedPosition={animatedPosition}
      enablePanDownToClose={canClose}
      enableDynamicSizing={false}
      backgroundComponent={FeedSheetBackground}
      handleComponent={renderHandle}
      onChange={handleSheetChange}
    >
      <FeedSheetBody
        mode={mode}
        feed={feed}
        items={items}
        hasActiveFilters={hasActiveFilters}
        onSelectGanap={onSelectGanap}
        onEndReached={handleEndReached}
        islandReserve={islandReserve}
        weekly={weekly}
      />
    </BottomSheet>
  );
}
