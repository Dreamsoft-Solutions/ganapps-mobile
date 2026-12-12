import type { ReactElement } from 'react';
import { View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import type { WalkInput } from './venue-walk';

/** Diameter of the joystick's base, in dp. Well over the 48dp touch floor. */
const BASE_SIZE = 128;
const KNOB_SIZE = 56;
/** How far the knob travels from the centre at full tilt. */
const TRAVEL = (BASE_SIZE - KNOB_SIZE) / 2;

interface WalkJoystickProps {
  /** Called on every move with the tilt, and with zeros on release. Runs on the JS thread. */
  onChange: (input: WalkInput) => void;
}

/**
 * The on-screen stick the buyer walks with: push up to walk forward, sideways to step aside.
 *
 * @param props - The tilt handler.
 * @returns The joystick.
 * @example
 * <WalkJoystick onChange={(input) => { inputRef.current = input; }} />
 */
export function WalkJoystick({ onChange }: WalkJoystickProps): ReactElement {
  const knobX = useSharedValue<number>(0);
  const knobY = useSharedValue<number>(0);

  const move = (x: number, y: number): void => {
    const dx: number = x - BASE_SIZE / 2;
    const dy: number = y - BASE_SIZE / 2;
    const scale: number = Math.min(1, TRAVEL / Math.max(1, Math.hypot(dx, dy)));
    knobX.set(dx * scale);
    knobY.set(dy * scale);
    onChange({ strafe: (dx * scale) / TRAVEL, forward: (-dy * scale) / TRAVEL });
  };
  const release = (): void => {
    knobX.set(0);
    knobY.set(0);
    onChange({ strafe: 0, forward: 0 });
  };

  /** The whole stick runs on the JS thread: the 3D frame loop that reads it lives there too. */
  const pan = Gesture.Pan()
    .runOnJS(true)
    .minDistance(0)
    .onBegin((event): void => move(event.x, event.y))
    .onUpdate((event): void => move(event.x, event.y))
    .onFinalize(release);

  const knobStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: knobX.get() }, { translateY: knobY.get() }],
  }));

  return (
    <GestureDetector gesture={pan}>
      <View
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel="Walk"
        accessibilityHint="Drag to walk around the venue"
        className="items-center justify-center rounded-full border border-border bg-card/70"
        style={{ width: BASE_SIZE, height: BASE_SIZE }}
      >
        <Animated.View
          className="rounded-full bg-primary"
          style={[{ width: KNOB_SIZE, height: KNOB_SIZE }, knobStyle]}
        />
      </View>
    </GestureDetector>
  );
}
