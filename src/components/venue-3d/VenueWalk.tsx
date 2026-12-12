import * as Haptics from 'expo-haptics';
import type { ReactElement } from 'react';
import { useCallback, useMemo, useState } from 'react';
import { type LayoutChangeEvent, PixelRatio, ScrollView, View } from 'react-native';
import { Chip } from '@/components/common/Chip';
import { Empty } from '@/components/common/Empty';
import { Text } from '@/components/common/Text';
import { Spacing } from '@/constants/theme';
import type { VenueFloor, VenueLayout } from '@/types/ticketing.types';
import type { SpotTint } from './build-venue-scene';
import type { WalkReport } from './frame-stats';
import { VenueWalkCanvas, type VenueWalkKnobs, type VenueWalkStatus } from './VenueWalkCanvas';
import { VenueWalkWebView } from './VenueWalkWebView';
import type { WalkFloor } from './walk-session';
import type { WalkSpot } from './walk-spots';
import { useWalkCardAnchor, WalkSpotCard } from './WalkSpotCard';

const DEFAULT_KNOBS: VenueWalkKnobs = { backingView: 'TextureView', antialias: true, maxPixelRatio: PixelRatio.get() };

/** What {@link VenueWalk} takes. */
export interface VenueWalkProps {
  layout: VenueLayout;
  /** The layout's spots as the card shows them; see `walkSpotsOf`. */
  spots: readonly WalkSpot[];
  /** The floor to start on. Defaults to the lowest. */
  initialFloorId?: string;
  /** The buyer pressed Rent on a spot's card. */
  onRent: (spot: WalkSpot) => void;
  /** Rendering choices, for measuring. Defaults to full resolution with smooth edges. */
  knobs?: VenueWalkKnobs;
  /** Walks a scripted lap instead of reading the joystick, for repeatable frame-rate runs. */
  autoWalk?: boolean;
  /** Draws with the web viewer even on a phone that has a WebGPU adapter. */
  forceWeb?: boolean;
  /** Frame numbers twice a second. Leave it out and none are measured. */
  onReport?: (report: WalkReport) => void;
  /** How the WebGPU view is starting, for a read-out. */
  onStatus?: (status: VenueWalkStatus) => void;
}

/**
 * A first-person walk through a Ganap's venue: a joystick to walk, a drag to look, a floor switch when the venue
 * has more than one floor, and a card over the Table or Area the buyer taps, with Rent.
 *
 * It draws on WebGPU, and in a WebView with the same scene on a phone that has no adapter or cannot start it.
 * Fill the screen below the header with it; it has no close control of its own.
 *
 * @param props - The layout, its spots, the Rent handler and the measuring switches.
 * @returns The walk.
 * @example
 * <VenueWalk layout={layout} spots={walkSpotsOf(layout, types)} onRent={(spot) => pick(spot.elementId)} />
 */
export function VenueWalk({
  layout,
  spots,
  initialFloorId,
  onRent,
  knobs = DEFAULT_KNOBS,
  autoWalk = false,
  forceWeb = false,
  onReport,
  onStatus,
}: VenueWalkProps): ReactElement {
  const floors: VenueFloor[] = useMemo(
    (): VenueFloor[] => [...layout.floors].sort((a: VenueFloor, b: VenueFloor): number => a.position - b.position),
    [layout.floors],
  );
  const [floorId, setFloorId] = useState<string | undefined>(initialFloorId);
  const [pickedId, setPickedId] = useState<string | null>(null);
  const [status, setStatus] = useState<VenueWalkStatus>({ kind: 'starting' });
  const [webFailure, setWebFailure] = useState<string | null>(null);
  const anchor = useWalkCardAnchor();
  const floor: VenueFloor | undefined = floors.find((f: VenueFloor): boolean => f.id === floorId) ?? floors[0];

  /**
   * The floor and its tints as one string: screens hand over fresh arrays on every render, and only a real change
   * may rebuild the 3D floor. The same string is what the web viewer is sent.
   */
  const walkJson: string | null = floor
    ? JSON.stringify({
        floor,
        tints: Object.fromEntries(
          spots
            .filter((spot: WalkSpot): boolean => spot.floorId === floor.id)
            .map((spot: WalkSpot): [string, SpotTint] => [spot.elementId, spot.state]),
        ),
      } satisfies WalkFloor)
    : null;
  const walk: WalkFloor | null = useMemo(
    /** Our own `WalkFloor`, written two lines up. */
    (): WalkFloor | null => (walkJson === null ? null : (JSON.parse(walkJson) as WalkFloor)),
    [walkJson],
  );

  const handleStatus = useCallback(
    (next: VenueWalkStatus): void => {
      setStatus(next);
      onStatus?.(next);
    },
    [onStatus],
  );
  const handleSelect = useCallback((elementId: string | null): void => {
    if (elementId !== null) void Haptics.selectionAsync();
    setPickedId(elementId);
  }, []);
  const handleWebFailed = useCallback((message: string): void => {
    console.log(`[venue3d] web viewer failed ${message}`);
    setWebFailure(message);
  }, []);

  if (!floor || !walk) return <Empty message="This venue has no floor to walk yet." />;

  const web: boolean = forceWeb || status.kind === 'no-adapter' || status.kind === 'failed';
  const picked: WalkSpot | null = spots.find((spot: WalkSpot): boolean => spot.elementId === pickedId) ?? null;
  const starting: boolean = !web && status.kind === 'starting';

  return (
    <View
      className="flex-1 overflow-hidden bg-muted"
      onLayout={(event: LayoutChangeEvent): void => {
        anchor.viewWidth.set(event.nativeEvent.layout.width);
        anchor.viewHeight.set(event.nativeEvent.layout.height);
      }}
    >
      {web && webFailure !== null ? (
        <Empty message="The 3D view could not start on this phone. Go back and pick your spot on the map." />
      ) : web ? (
        <VenueWalkWebView
          walk={walk}
          options={{ autoWalk, report: onReport !== undefined, forceWebGL: true, maxPixelRatio: knobs.maxPixelRatio }}
          anchor={anchor}
          onReport={onReport}
          onSelect={handleSelect}
          onFailed={handleWebFailed}
        />
      ) : (
        <VenueWalkCanvas
          walk={walk}
          knobs={knobs}
          autoWalk={autoWalk}
          anchor={anchor}
          onStatus={handleStatus}
          onReport={onReport}
          onSelect={handleSelect}
        />
      )}
      <View pointerEvents="box-none" className="absolute inset-x-0 top-0 gap-sm pt-sm">
        {floors.length > 1 ? (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            className="grow-0"
            contentContainerStyle={{ gap: Spacing.sm, paddingHorizontal: Spacing.md }}
            accessibilityLabel="Floors"
          >
            {floors.map(
              (f: VenueFloor): ReactElement => (
                <Chip
                  key={f.id}
                  label={f.name}
                  selected={f.id === floor.id}
                  onPress={(): void => {
                    /** A floor has its own spots: the pick does not follow the buyer to another floor. */
                    setPickedId(null);
                    setFloorId(f.id);
                  }}
                  accessibilityLabel={`Go to ${f.name}`}
                />
              ),
            )}
          </ScrollView>
        ) : null}
        {picked === null && webFailure === null ? (
          <View pointerEvents="none" className="mx-md self-start rounded-lg bg-card/85 px-sm py-xs">
            <Text className="text-body-md">
              {starting ? 'Starting the 3D view' : 'Drag to look around. Tap a table or area to see it.'}
            </Text>
          </View>
        ) : null}
      </View>
      <WalkSpotCard spot={picked} anchor={anchor} onRent={onRent} />
    </View>
  );
}
