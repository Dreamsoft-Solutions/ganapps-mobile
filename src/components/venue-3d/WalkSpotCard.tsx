import type { ReactElement } from 'react';
import { useMemo } from 'react';
import { type LayoutChangeEvent, View } from 'react-native';
import Animated, {
  Easing,
  Keyframe,
  ReduceMotion,
  type SharedValue,
  useAnimatedStyle,
  useSharedValue,
} from 'react-native-reanimated';
import { Button } from '@/components/common/Button';
import { Card } from '@/components/common/Card';
import { Text } from '@/components/common/Text';
import type { SpotState } from '@/components/ticketing/VenueLayoutPicker';
import { Colors, Shadows, type ThemeColor } from '@/constants/theme';
import { useResolvedTheme } from '@/hooks/useResolvedTheme';
import type { WalkSpot } from './walk-spots';

const CARD_WIDTH = 232;
/** The gap kept between the card and the edges of the view. */
const EDGE = 8;
/** Where the card goes while its spot is behind the walker: off the view, so it takes no taps. */
const OFF_VIEW = -10_000;

/** The card grows from 95% at the edge nearest its spot; nothing grows from zero. Reduce Motion shows it at once. */
const CARD_ENTER = new Keyframe({
  0: { opacity: 0, transform: [{ scale: 0.95 }] },
  100: { opacity: 1, transform: [{ scale: 1 }], easing: Easing.bezier(0.23, 1, 0.32, 1) },
})
  .duration(200)
  .reduceMotion(ReduceMotion.System);

const STATE_COLOR = {
  free: 'primary',
  partly: 'save',
  taken: 'muted-foreground',
  closed: 'muted-foreground',
} as const satisfies Record<SpotState, ThemeColor>;

/**
 * Where the picked spot's card points, as shared values: the 3D view writes them every frame, and the card
 * follows on the UI thread with no render in between.
 */
export interface WalkCardAnchor {
  /** The point just above the spot, in dp from the view's top-left corner. */
  x: SharedValue<number>;
  y: SharedValue<number>;
  /** `false` while the spot is behind the walker. */
  shown: SharedValue<boolean>;
  /** The size of the view the card must stay inside. */
  viewWidth: SharedValue<number>;
  viewHeight: SharedValue<number>;
}

/**
 * Makes the shared values a {@link WalkSpotCard} follows.
 *
 * @returns The anchor, to hand to the 3D view and the card.
 */
export function useWalkCardAnchor(): WalkCardAnchor {
  const x = useSharedValue<number>(0);
  const y = useSharedValue<number>(0);
  const shown = useSharedValue<boolean>(false);
  const viewWidth = useSharedValue<number>(0);
  const viewHeight = useSharedValue<number>(0);
  /** Shared values keep their identity, so this object does too: effects may depend on it. */
  return useMemo((): WalkCardAnchor => ({ x, y, shown, viewWidth, viewHeight }), [x, y, shown, viewWidth, viewHeight]);
}

interface WalkSpotCardProps {
  /** The picked spot, or `null` with no pick. */
  spot: WalkSpot | null;
  anchor: WalkCardAnchor;
  /** The buyer pressed Rent. Only spots that are `open` show the button. */
  onRent: (spot: WalkSpot) => void;
}

/**
 * The card that floats above the Table or Area the buyer tapped in the 3D walk: its name, whether it can be
 * rented, its seats and its price, and a Rent button while it is on sale. It stays inside the view when the spot
 * nears an edge.
 *
 * @param props - The picked spot, the anchor it follows and the Rent handler.
 * @returns The card, or nothing drawn with no pick.
 * @example
 * <WalkSpotCard spot={picked} anchor={anchor} onRent={(spot) => rent(spot.elementId)} />
 */
export function WalkSpotCard({ spot, anchor, onRent }: WalkSpotCardProps): ReactElement {
  const theme = useResolvedTheme();
  const colors = Colors[theme];
  const height = useSharedValue<number>(0);

  const follow = useAnimatedStyle(() => {
    if (!anchor.shown.get()) return { transform: [{ translateX: OFF_VIEW }, { translateY: OFF_VIEW }] };
    const half: number = CARD_WIDTH / 2 + EDGE;
    const x: number = Math.min(anchor.viewWidth.get() - half, Math.max(half, anchor.x.get()));
    const y: number = Math.min(anchor.viewHeight.get() - EDGE, Math.max(height.get() + EDGE, anchor.y.get()));
    return { transform: [{ translateX: x - CARD_WIDTH / 2 }, { translateY: y - height.get() }] };
  });

  return (
    <Animated.View
      pointerEvents="box-none"
      style={[{ position: 'absolute', top: 0, left: 0, width: CARD_WIDTH }, follow]}
      onLayout={(event: LayoutChangeEvent): void => height.set(event.nativeEvent.layout.height)}
    >
      {spot ? (
        <Animated.View key={spot.elementId} entering={CARD_ENTER} style={{ transformOrigin: 'bottom' }}>
          <Card
            className="gap-xs"
            style={{ boxShadow: Shadows[theme].md }}
            accessibilityLiveRegion="polite"
            accessibilityLabel={[spot.title, spot.status, spot.detail, spot.price].filter(Boolean).join(', ')}
          >
            <Text className="font-allo-semibold text-body-lg">{spot.title}</Text>
            <View className="flex-row items-center gap-xs">
              <View
                style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: colors[STATE_COLOR[spot.state]] }}
              />
              <Text className="text-body-md">{spot.status}</Text>
            </View>
            <Text className="text-body-md text-muted-foreground">{spot.detail}</Text>
            {spot.price ? <Text className="font-allo-semibold text-body-md">{spot.price}</Text> : null}
            {spot.open ? (
              <View className="pt-xs">
                <Button
                  onPress={(): void => onRent(spot)}
                  accessibilityLabel={`Rent ${spot.title}`}
                  accessibilityHint="Closes the 3D view and picks this spot"
                >
                  Rent
                </Button>
              </View>
            ) : null}
          </Card>
        </Animated.View>
      ) : null}
    </Animated.View>
  );
}
