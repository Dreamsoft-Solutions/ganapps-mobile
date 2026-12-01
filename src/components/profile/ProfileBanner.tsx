import { type ReactElement, useMemo } from 'react';
import { View } from 'react-native';
import Svg, { Circle, Defs, G, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import { Colors } from '@/constants/theme';
import { useResolvedTheme } from '@/hooks/useResolvedTheme';

const VIEW_WIDTH: number = 400;
const VIEW_HEIGHT: number = 160;
const RING_POINTS: number = 48;

/** One hill of contour rings: its summit, first radius, the gap between rings and the ring count. */
interface Hill {
  x: number;
  y: number;
  start: number;
  gap: number;
  rings: number;
  seed: number;
}

const HILLS: readonly Hill[] = [
  { x: 332, y: 34, start: 12, gap: 15, rings: 8, seed: 0.4 },
  { x: 44, y: 168, start: 22, gap: 16, rings: 5, seed: 1.9 },
  { x: 196, y: -26, start: 30, gap: 18, rings: 3, seed: 3.1 },
];

const ROUTE_PATH: string = 'M -8 132 C 70 92, 128 150, 196 112 S 282 58, 326 40';
const PIN = { x: 332, y: 34 } as const;

/**
 * Builds one wobbly closed contour ring as a smooth path through midpoints.
 *
 * @param hill - The hill the ring belongs to.
 * @param ring - The ring index, 0 at the summit.
 * @returns An SVG path string.
 */
function contourPath(hill: Hill, ring: number): string {
  const radius: number = hill.start + ring * hill.gap;
  const points: Array<[number, number]> = [];
  for (let index = 0; index < RING_POINTS; index += 1) {
    const angle: number = (index / RING_POINTS) * Math.PI * 2;
    const wobble: number =
      1 + 0.11 * Math.sin(3 * angle + hill.seed + ring * 0.35) + 0.05 * Math.sin(5 * angle + hill.seed * 2);
    points.push([hill.x + Math.cos(angle) * radius * wobble * 1.25, hill.y + Math.sin(angle) * radius * wobble]);
  }
  const mid = (a: [number, number], b: [number, number]): string =>
    `${((a[0] + b[0]) / 2).toFixed(1)} ${((a[1] + b[1]) / 2).toFixed(1)}`;
  const first: [number, number] = points[0] ?? [hill.x, hill.y];
  let path: string = `M ${mid(points[RING_POINTS - 1] ?? first, first)}`;
  points.forEach((point: [number, number], index: number): void => {
    const next: [number, number] = points[(index + 1) % RING_POINTS] ?? first;
    path += ` Q ${point[0].toFixed(1)} ${point[1].toFixed(1)} ${mid(point, next)}`;
  });
  return `${path} Z`;
}

/**
 * The shared profile banner until users can set their own (hub #313): a Ganapps green field with
 * contour lines and a route that ends at a pin. Same for everyone, in both themes, and also the cover of a
 * Ganap with no photo. It fills its parent, which sets the size and the corner radius (`overflow: 'hidden'`).
 *
 * @returns The decorative banner, hidden from screen readers.
 * @example
 * <View className="h-32 overflow-hidden rounded-xl"><ProfileBanner /></View>
 */
export function ProfileBanner(): ReactElement {
  const theme = useResolvedTheme();
  const colors = Colors[theme];
  const contours: string[] = useMemo(
    (): string[] =>
      HILLS.flatMap((hill: Hill): string[] =>
        Array.from({ length: hill.rings }, (_: unknown, ring: number): string => contourPath(hill, ring)),
      ),
    [],
  );

  return (
    <View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      className="absolute inset-0"
    >
      <Svg width="100%" height="100%" viewBox={`0 0 ${VIEW_WIDTH} ${VIEW_HEIGHT}`} preserveAspectRatio="xMidYMid slice">
        <Defs>
          <LinearGradient id="profile-banner-field" x1="0" y1="1" x2="1" y2="0">
            <Stop offset="0" stopColor={Colors.light['primary-foreground']} />
            <Stop offset="0.55" stopColor={Colors.light['primary-text']} />
            <Stop offset="1" stopColor={Colors.light.primary} />
          </LinearGradient>
        </Defs>
        <Rect x="-20" y="-20" width={VIEW_WIDTH + 40} height={VIEW_HEIGHT + 40} fill="url(#profile-banner-field)" />
        <G fill="none" stroke={Colors.light['glass-ice']} strokeWidth={1} strokeOpacity={0.2}>
          {contours.map(
            (path: string): ReactElement => (
              <Path key={path} d={path} />
            ),
          )}
        </G>
        <Path
          d={ROUTE_PATH}
          fill="none"
          stroke={colors['brand-lime']}
          strokeWidth={2.25}
          strokeDasharray="1 7"
          strokeLinecap="round"
        />
        <Circle cx={PIN.x} cy={PIN.y} r={11} fill={Colors.light['glass-ice']} fillOpacity={0.18} />
        <Circle
          cx={PIN.x}
          cy={PIN.y}
          r={5.5}
          fill={colors['brand-lime']}
          stroke={Colors.light['glass-ice']}
          strokeWidth={2}
        />
      </Svg>
    </View>
  );
}
