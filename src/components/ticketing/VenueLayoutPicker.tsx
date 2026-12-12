import * as Haptics from 'expo-haptics';
import type { ReactElement } from 'react';
import { useState } from 'react';
import { Minus, Plus, Rotate3d, Scan } from 'lucide-react-native';
import { type LayoutChangeEvent, ScrollView, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { ReduceMotion, runOnJS, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import Svg, { Circle, Ellipse, G, Image as SvgImage, Rect, Text as SvgText } from 'react-native-svg';
import { Button } from '@/components/common/Button';
import { Chip } from '@/components/common/Chip';
import { IconButton } from '@/components/common/IconButton';
import { ListGroup, ListRow } from '@/components/common/ListGroup';
import { Text } from '@/components/common/Text';
import { Colors } from '@/constants/theme';
import { useResolvedTheme } from '@/hooks/useResolvedTheme';
import type { BuyerTicketType, VenueElement, VenueFloor, VenueLayout, VenueSpot } from '@/types/ticketing.types';
import { formatPeso } from '@/utils/money';

/** Whether a spot can be bought, and how much of it is left. */
export type SpotState = 'free' | 'partly' | 'taken' | 'closed';

const MAX_ZOOM = 4;
/** Each zoom button press doubles or halves the scale: 1×, 2×, 4×. */
const ZOOM_STEP = 2;
const SETTLE = { duration: 200, reduceMotion: ReduceMotion.System } as const;
const LABEL_SCALE = 40;

/**
 * Whether a spot can be bought now.
 * @param spot - The spot.
 * @param type - Its Ticket Type from the buyer's menu, if it has one.
 * @returns Free, partly taken (a Table with some seats gone), taken, or closed (not for sale).
 */
export function spotState(spot: VenueSpot, type: BuyerTicketType | undefined): SpotState {
  if (!type?.onSale) return spot.available === 0 && type ? 'taken' : 'closed';
  if (spot.available === 0) return 'taken';
  return spot.kind === 'TABLE' && spot.available < spot.capacity ? 'partly' : 'free';
}

function spotName(spot: VenueSpot): string {
  return spot.label?.trim() || (spot.kind === 'TABLE' ? 'Table' : 'Area');
}

function spotDetail(spot: VenueSpot, state: SpotState): string {
  if (state === 'closed') return 'Not for sale';
  if (state === 'taken') return 'Taken';
  if (spot.kind === 'AREA') return `Area for up to ${spot.capacity}, sold whole`;
  return `Table · ${spot.available} of ${spot.capacity} seats left`;
}

/** Props for {@link VenueLayoutPicker}. */
export interface VenueLayoutPickerProps {
  layout: VenueLayout;
  types: BuyerTicketType[];
  selectedTypeId: string | undefined;
  onSelect: (spot: VenueSpot) => void;
  /** Opens the venue as a 3D walk. Leave it out and the picker offers no 3D view. */
  onViewIn3d?: () => void;
}

/**
 * A Ganap's 2D layout to pick a Table or Area from: one floor at a time, zoomed with a pinch or the +/−
 * buttons, and dragged to pan once zoomed. The same spots follow as a list, which is what screen readers get.
 *
 * @param props - The layout, the buyer's ticket menu, the picked Ticket Type, a pick handler and, to offer the 3D
 * walk under the map, a handler that opens it.
 * @returns The floor picker, the map, its legend and the spot list.
 */
export function VenueLayoutPicker({
  layout,
  types,
  selectedTypeId,
  onSelect,
  onViewIn3d,
}: VenueLayoutPickerProps): ReactElement {
  const floors: VenueFloor[] = [...layout.floors].sort(
    (a: VenueFloor, b: VenueFloor): number => a.position - b.position,
  );
  const [floorId, setFloorId] = useState<string | undefined>(
    (): string | undefined =>
      layout.spots.find((spot: VenueSpot): boolean => spot.ticketTypeId === selectedTypeId)?.floorId ?? floors[0]?.id,
  );
  const floor: VenueFloor | undefined = floors.find((f: VenueFloor): boolean => f.id === floorId) ?? floors[0];
  const typeOf = (spot: VenueSpot): BuyerTicketType | undefined =>
    types.find((type: BuyerTicketType): boolean => type.id === spot.ticketTypeId);
  const pick = (spot: VenueSpot): void => {
    const state: SpotState = spotState(spot, typeOf(spot));
    if (state !== 'free' && state !== 'partly') return;
    void Haptics.selectionAsync();
    setFloorId(spot.floorId);
    onSelect(spot);
  };

  return (
    <View className="gap-md">
      <ListGroup header="Pick a spot">
        <View className="gap-sm p-sm">
          {floors.length > 1 && floor ? (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ gap: 8 }}
              accessibilityLabel="Floors"
            >
              {floors.map(
                (f: VenueFloor): ReactElement => (
                  <Chip
                    key={f.id}
                    label={f.name}
                    selected={f.id === floor.id}
                    onPress={(): void => setFloorId(f.id)}
                    accessibilityLabel={`Show ${f.name}`}
                  />
                ),
              )}
            </ScrollView>
          ) : null}
          {floor ? (
            <FloorMap
              key={floor.id}
              floor={floor}
              spots={layout.spots.filter((spot: VenueSpot): boolean => spot.floorId === floor.id)}
              stateOf={(spot: VenueSpot): SpotState => spotState(spot, typeOf(spot))}
              selectedTypeId={selectedTypeId}
              onPick={pick}
            />
          ) : null}
          {onViewIn3d ? (
            <Button
              variant="outline"
              leftIcon={<Rotate3d />}
              onPress={onViewIn3d}
              accessibilityHint="Opens the venue as a 3D walk"
            >
              View in 3D
            </Button>
          ) : null}
        </View>
      </ListGroup>
      <Legend />
      {floors.map((f: VenueFloor): ReactElement | null => {
        const spots: VenueSpot[] = layout.spots.filter((spot: VenueSpot): boolean => spot.floorId === f.id);
        if (spots.length === 0) return null;
        return (
          <ListGroup key={f.id} header={floors.length > 1 ? `Spots on ${f.name}` : 'Spots'}>
            {spots.map((spot: VenueSpot): ReactElement => {
              const type: BuyerTicketType | undefined = typeOf(spot);
              const state: SpotState = spotState(spot, type);
              const open: boolean = state === 'free' || state === 'partly';
              return (
                <ListRow
                  key={spot.elementId}
                  title={spotName(spot)}
                  detail={spotDetail(spot, state)}
                  value={
                    type && open
                      ? `${formatPeso(type.finalPriceMinor)} ${spot.kind === 'AREA' ? 'a person' : 'a seat'}`
                      : undefined
                  }
                  checked={type !== undefined && type.id === selectedTypeId}
                  onPress={open ? (): void => pick(spot) : undefined}
                  accessibilityHint="Picks this spot"
                />
              );
            })}
          </ListGroup>
        );
      })}
    </View>
  );
}

function Legend(): ReactElement {
  const colors = Colors[useResolvedTheme()];
  const items: ReadonlyArray<{ label: string; color: string }> = [
    { label: 'Free', color: colors.primary },
    { label: 'Partly taken', color: colors.save },
    { label: 'Taken', color: colors['muted-foreground'] },
  ];
  return (
    <View
      className="flex-row flex-wrap gap-md px-xs"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {items.map(
        ({ label, color }): ReactElement => (
          <View key={label} className="flex-row items-center gap-xs">
            <View
              style={{
                width: 10,
                height: 10,
                borderRadius: 5,
                backgroundColor: color,
              }}
            />
            <Text className="text-body-sm text-muted-foreground">{label}</Text>
          </View>
        ),
      )}
    </View>
  );
}

function FloorMap({
  floor,
  spots,
  stateOf,
  selectedTypeId,
  onPick,
}: {
  floor: VenueFloor;
  spots: VenueSpot[];
  stateOf: (spot: VenueSpot) => SpotState;
  selectedTypeId: string | undefined;
  onPick: (spot: VenueSpot) => void;
}): ReactElement {
  const colors = Colors[useResolvedTheme()];
  const [width, setWidth] = useState<number>(0);
  const height: number = width * (floor.height / floor.width);
  const scale = useSharedValue<number>(1);
  const savedScale = useSharedValue<number>(1);
  const [zoom, setZoom] = useState<number>(1);
  const offsetX = useSharedValue<number>(0);
  const offsetY = useSharedValue<number>(0);
  const startX = useSharedValue<number>(0);
  const startY = useSharedValue<number>(0);
  const spotByElement = new Map<string, VenueSpot>(spots.map((spot: VenueSpot) => [spot.elementId, spot]));

  const settle = (): void => {
    'worklet';
    const maxX: number = ((scale.value - 1) * width) / 2;
    const maxY: number = ((scale.value - 1) * height) / 2;
    offsetX.value = withTiming(Math.min(maxX, Math.max(-maxX, offsetX.value)), SETTLE);
    offsetY.value = withTiming(Math.min(maxY, Math.max(-maxY, offsetY.value)), SETTLE);
  };

  // Zooms about the map's centre: the point under the centre stays there, so offsets scale with the zoom.
  const zoomTo = (target: number): void => {
    const next: number = Math.min(MAX_ZOOM, Math.max(1, target));
    const ratio: number = next / scale.value;
    const maxX: number = ((next - 1) * width) / 2;
    const maxY: number = ((next - 1) * height) / 2;
    scale.value = withTiming(next, SETTLE);
    savedScale.value = next;
    offsetX.value = withTiming(Math.min(maxX, Math.max(-maxX, offsetX.value * ratio)), SETTLE);
    offsetY.value = withTiming(Math.min(maxY, Math.max(-maxY, offsetY.value * ratio)), SETTLE);
    setZoom(next);
  };

  const pinch = Gesture.Pinch()
    .onUpdate((event): void => {
      scale.value = Math.min(MAX_ZOOM, Math.max(1, savedScale.value * event.scale));
    })
    .onEnd((): void => {
      savedScale.value = scale.value;
      settle();
      runOnJS(setZoom)(scale.value);
    });
  // One finger pans only once zoomed in, so it still scrolls the page at full size.
  const pan = Gesture.Pan()
    .manualActivation(true)
    .onTouchesMove((_event, manager): void => {
      if (scale.value > 1.01) manager.activate();
      else manager.fail();
    })
    .onStart((): void => {
      startX.value = offsetX.value;
      startY.value = offsetY.value;
    })
    .onUpdate((event): void => {
      offsetX.value = startX.value + event.translationX;
      offsetY.value = startY.value + event.translationY;
    })
    .onEnd((): void => settle());
  const tap = Gesture.Tap()
    .runOnJS(true)
    .onEnd((event, success): void => {
      if (!success || width === 0) return;
      const zoom: number = scale.value;
      const unit: number = width / floor.width;
      const x: number = (width / 2 + (event.x - width / 2 - offsetX.value) / zoom) / unit;
      const y: number = (height / 2 + (event.y - height / 2 - offsetY.value) / zoom) / unit;
      const hit: VenueElement | undefined = hitTest(floor.elements, spotByElement, x, y, 0.3 / zoom);
      const spot: VenueSpot | undefined = hit ? spotByElement.get(hit.id) : undefined;
      if (spot) onPick(spot);
    });

  const transform = useAnimatedStyle(() => ({
    transform: [{ translateX: offsetX.value }, { translateY: offsetY.value }, { scale: scale.value }],
  }));

  const fillOf = (state: SpotState): string =>
    state === 'free' ? colors.primary : state === 'partly' ? colors.save : colors['muted-foreground'];

  return (
    <View
      onLayout={(event: LayoutChangeEvent): void => setWidth(event.nativeEvent.layout.width)}
      className="overflow-hidden rounded-lg border border-border bg-card"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {width > 0 ? (
        <>
          <GestureDetector gesture={Gesture.Simultaneous(pinch, pan, tap)}>
            {/* The detector sits on an untransformed view, so tap points arrive in its space, not the zoomed map's. */}
            <View collapsable={false} style={{ width, height }}>
              <Animated.View style={[{ width, height }, transform]}>
                <Svg width={width} height={height} viewBox={`0 0 ${floor.width} ${floor.height}`}>
                  <Rect width={floor.width} height={floor.height} fill={colors.muted} />
                  {floor.backgroundImageUrl ? (
                    <SvgImage
                      href={floor.backgroundImageUrl}
                      width={floor.width}
                      height={floor.height}
                      preserveAspectRatio="none"
                      opacity={0.6}
                    />
                  ) : null}
                  {floor.elements.map((element: VenueElement): ReactElement => {
                    const spot: VenueSpot | undefined = spotByElement.get(element.id);
                    const state: SpotState | undefined = spot ? stateOf(spot) : undefined;
                    const selected: boolean = spot !== undefined && spot.ticketTypeId === selectedTypeId;
                    const w: number = element.width;
                    const h: number = element.height;
                    const fill: string = state ? fillOf(state) : element.kind === 'MARKER' ? colors.ring : colors.card;
                    const stroke: string = selected
                      ? colors.foreground
                      : state
                        ? colors.card
                        : colors['muted-foreground'];
                    const strokeWidth: number = selected ? 0.12 : 0.04;
                    const shape: ReactElement =
                      element.kind === 'TABLE' || element.kind === 'CHAIR' || element.kind === 'MARKER' ? (
                        <Ellipse
                          rx={w / 2}
                          ry={h / 2}
                          fill={fill}
                          fillOpacity={state ? 0.85 : 1}
                          stroke={stroke}
                          strokeWidth={strokeWidth}
                        />
                      ) : (
                        <Rect
                          x={-w / 2}
                          y={-h / 2}
                          width={w}
                          height={h}
                          rx={element.kind === 'FLOOR_OUTLINE' ? 0 : 0.1}
                          fill={element.kind === 'FLOOR_OUTLINE' ? 'none' : fill}
                          fillOpacity={state ? 0.45 : element.kind === 'PLATFORM' ? 0.7 : 0.25}
                          stroke={stroke}
                          strokeWidth={element.kind === 'FLOOR_OUTLINE' ? 0.12 : strokeWidth}
                          strokeDasharray={element.kind === 'AREA' ? [0.25, 0.15] : undefined}
                        />
                      );
                    return (
                      <G key={element.id} transform={`translate(${element.x + w / 2} ${element.y + h / 2})`}>
                        <G rotation={element.rotation ?? 0}>{shape}</G>
                        {spot ? (
                          // Text is drawn large and scaled down: Android garbles glyphs at sub-pixel font sizes.
                          <G scale={1 / LABEL_SCALE}>
                            <SvgText
                              textAnchor="middle"
                              alignmentBaseline="central"
                              fontSize={Math.min(0.45, Math.max(0.22, h / 3)) * LABEL_SCALE}
                              fontWeight="600"
                              fill={colors.foreground}
                            >
                              {spotName(spot)}
                            </SvgText>
                          </G>
                        ) : element.kind === 'MARKER' ? (
                          <Circle r={0.05} fill={colors.card} />
                        ) : null}
                      </G>
                    );
                  })}
                </Svg>
              </Animated.View>
            </View>
          </GestureDetector>
          <View style={{ position: 'absolute', right: 12, bottom: 12, flexDirection: 'row', gap: 16 }}>
            {zoom > 1.01 ? (
              <IconButton
                size="sm"
                variant="glass"
                accessibilityLabel="Show the whole floor"
                onPress={(): void => zoomTo(1)}
              >
                <Scan size={16} />
              </IconButton>
            ) : null}
            <IconButton
              size="sm"
              variant="glass"
              accessibilityLabel="Zoom out"
              disabled={zoom <= 1.01}
              onPress={(): void => zoomTo(zoom / ZOOM_STEP)}
            >
              <Minus size={16} />
            </IconButton>
            <IconButton
              size="sm"
              variant="glass"
              accessibilityLabel="Zoom in"
              disabled={zoom >= MAX_ZOOM - 0.01}
              onPress={(): void => zoomTo(zoom * ZOOM_STEP)}
            >
              <Plus size={16} />
            </IconButton>
          </View>
        </>
      ) : (
        <View style={{ aspectRatio: floor.width / floor.height }} />
      )}
    </View>
  );
}

/** The spot under a point in metres; Tables win over the Areas they sit in. */
function hitTest(
  elements: VenueElement[],
  spots: Map<string, VenueSpot>,
  x: number,
  y: number,
  slop: number,
): VenueElement | undefined {
  const inside = (element: VenueElement): boolean => {
    const angle: number = (-(element.rotation ?? 0) * Math.PI) / 180;
    const dx: number = x - (element.x + element.width / 2);
    const dy: number = y - (element.y + element.height / 2);
    const localX: number = dx * Math.cos(angle) - dy * Math.sin(angle);
    const localY: number = dx * Math.sin(angle) + dy * Math.cos(angle);
    return Math.abs(localX) <= element.width / 2 + slop && Math.abs(localY) <= element.height / 2 + slop;
  };
  const candidates: VenueElement[] = elements.filter(
    (element: VenueElement): boolean => spots.has(element.id) && inside(element),
  );
  return candidates.find((element: VenueElement): boolean => element.kind === 'TABLE') ?? candidates[0];
}
