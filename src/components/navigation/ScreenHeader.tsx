import { ArrowLeft } from 'lucide-react-native';
import type { ReactElement, ReactNode } from 'react';
import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { Easing, ReduceMotion, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Glass } from '@/components/common/Glass';
import { IconButton } from '@/components/common/IconButton';
import { Text } from '@/components/common/Text';
import { Colors, Spacing } from '@/constants/theme';
import { useResolvedTheme } from '@/hooks/useResolvedTheme';

interface ScreenHeaderProps {
  /** The screen's title. Omit it for a header that only holds the back button. */
  title?: string;
  /** A muted line under the title, such as the event a form belongs to. */
  subtitle?: string;
  /** Shows the back button when set. */
  onBack?: () => void;
  /** Says where the back button goes, for screen readers. */
  backHint?: string;
  /** Actions on the right, such as a settings button. */
  right?: ReactNode;
  /** Draws a hairline under the header. Prefer `scrolled`, which fades the content under a Bar instead. */
  bordered?: boolean;
  /** Sets the title in `headline-lg`, for tab roots (My events, Friends, Profile). */
  large?: boolean;
  /** Content has scrolled under the header: draw the Bar and the scroll-edge fade. From `useScrollEdge`. */
  scrolled?: boolean;
  /** Controls that stay pinned with the header, such as segments and a search field. They bring their own padding. */
  children?: ReactNode;
}

/** How far the scroll-edge fade hangs below the Bar, in dp. */
const EDGE_FADE_HEIGHT = Spacing.md;

/** The Bar fades in and out over this long; instant under Reduce Motion. */
const BAR_FADE_MS = 180;

/**
 * The Bar behind a header: invisible at rest, then a strong body with no rim, radius or shadow and a
 * short fade hanging below it once content scrolls under. Fill the header with it as its first child;
 * the header needs `z-10` so the fade draws over the content below.
 *
 * @param props - `scrolled`, from `useScrollEdge`.
 * @returns The Bar layer, which ignores touch.
 * @example
 * <View className="z-10"><HeaderBar scrolled={scrolled} />...</View>
 */
export function HeaderBar({ scrolled }: { scrolled: boolean }): ReactElement {
  const theme = useResolvedTheme();
  const bar = useSharedValue<number>(scrolled ? 1 : 0);

  useEffect((): void => {
    bar.set(
      withTiming(scrolled ? 1 : 0, {
        duration: BAR_FADE_MS,
        easing: Easing.out(Easing.cubic),
        reduceMotion: ReduceMotion.System,
      }),
    );
  }, [bar, scrolled]);

  const barStyle = useAnimatedStyle((): { opacity: number } => ({ opacity: bar.get() }));

  return (
    <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, barStyle]}>
      <Glass variant="strong" lift="none" radius={0} style={StyleSheet.absoluteFill} />
      <View
        style={[
          styles.edgeFade,
          {
            experimental_backgroundImage: `linear-gradient(180deg, ${Colors[theme]['glass-fill-solid']} 0%, transparent 100%)`,
          },
        ]}
      />
    </Animated.View>
  );
}

/**
 * The header every screen that draws its own uses: an optional back button, the title, and
 * optional actions on the right.
 *
 * It owns the top safe-area inset plus 16dp, so the title sits at the same height on every
 * screen. The back button is the filled `IconButton` with `ArrowLeft` at 20, the same one
 * Event details floats over its photo. The row is at least 48dp tall, so a title lines up
 * whether or not the header has buttons.
 *
 * At rest the header is transparent, so a screen's `Lobe` shows through. Once content scrolls
 * under it (`scrolled`), it fades in the Bar layer (a strong body with no rim, radius or shadow)
 * and a short fade below it, so the content slips under instead of meeting a hard edge. Controls
 * passed as `children` (segments, a search field) sit inside the Bar, so the fade falls below them.
 *
 * @param props - Title, subtitle, back handler, right-hand actions, size, scroll state and pinned controls.
 * @returns The header row.
 * @example
 * const { scrolled, onScroll } = useScrollEdge();
 * <ScreenHeader title="My events" large scrolled={scrolled} />
 */
export function ScreenHeader({
  title,
  subtitle,
  onBack,
  backHint,
  right,
  bordered = false,
  large = false,
  scrolled = false,
  children,
}: ScreenHeaderProps): ReactElement {
  const insets = useSafeAreaInsets();

  return (
    <View
      className={`z-10 ${bordered ? 'border-b border-border' : ''}`}
      style={{ paddingTop: insets.top + Spacing.md }}
    >
      <HeaderBar scrolled={scrolled} />
      <View className="px-md pb-sm">
        <View className="min-h-touch flex-row items-center gap-sm">
          {onBack ? (
            <IconButton variant="default" accessibilityLabel="Go back" accessibilityHint={backHint} onPress={onBack}>
              <ArrowLeft size={20} />
            </IconButton>
          ) : null}
          <View className="min-w-0 flex-1">
            {title ? (
              <Text
                className={`font-allo-bold ${large ? 'text-headline-lg' : 'text-headline-md'}`}
                numberOfLines={1}
                accessibilityRole="header"
              >
                {title}
              </Text>
            ) : null}
            {subtitle ? (
              <Text className="text-body-md text-muted-foreground" numberOfLines={2}>
                {subtitle}
              </Text>
            ) : null}
          </View>
          {right}
        </View>
      </View>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  edgeFade: { position: 'absolute', left: 0, right: 0, top: '100%', height: EDGE_FADE_HEIGHT },
});
