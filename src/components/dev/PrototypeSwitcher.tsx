import { useRouter } from 'expo-router';
import { ChevronLeft, ChevronRight } from 'lucide-react-native';
import type { ReactElement } from 'react';
import { Pressable, View } from 'react-native';
import { Text } from '@/components/common/Text';
import { Colors, Spacing } from '@/constants/theme';
import { useResolvedTheme } from '@/hooks/useResolvedTheme';
import { useTabBarInsets } from '@/hooks/useTabBarInsets';

/** One prototype variant: its `?variant=` key and a short name for the pill. */
export interface PrototypeVariant {
  key: string;
  name: string;
}

/**
 * PROTOTYPE ONLY. A floating pill above the tab bar that cycles a screen's `?variant=` param, so design
 * options can be compared on the real screen. Renders nothing outside development builds.
 *
 * @param props - The variants and the current key.
 * @returns The switcher pill, or `null` in production.
 * @example
 * <PrototypeSwitcher variants={[{ key: 'A', name: 'Carousel' }]} current="A" />
 */
export function PrototypeSwitcher({
  variants,
  current,
  demo,
  bottom,
}: {
  variants: readonly PrototypeVariant[];
  current: string;
  /** Distance from the bottom edge; defaults to just above the tab bar. */
  bottom?: number;
  /** Shows a Demo toggle that flips `?demo=1`; omit for none. */
  demo?: boolean;
}): ReactElement | null {
  const router = useRouter();
  const theme = useResolvedTheme();
  const { dockTop } = useTabBarInsets();
  if (!__DEV__) return null;

  const index: number = Math.max(
    0,
    variants.findIndex((variant: PrototypeVariant): boolean => variant.key === current),
  );
  const step = (by: number): void => {
    const next: PrototypeVariant | undefined = variants[(index + by + variants.length) % variants.length];
    if (next) router.setParams({ variant: next.key });
  };
  const ink: string = Colors[theme].background;
  const active: PrototypeVariant | undefined = variants[index];

  return (
    <View
      pointerEvents="box-none"
      className="absolute inset-x-0 items-center"
      style={{ bottom: bottom ?? dockTop + Spacing.sm }}
    >
      <View className="flex-row items-center rounded-full bg-foreground px-xs py-xs">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Previous variant"
          onPress={(): void => step(-1)}
          className="p-sm"
        >
          <ChevronLeft size={18} color={ink} />
        </Pressable>
        <Text className="px-xs font-allo-semibold text-label-md text-background">
          {active ? `${active.key} · ${active.name}` : current}
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Next variant"
          onPress={(): void => step(1)}
          className="p-sm"
        >
          <ChevronRight size={18} color={ink} />
        </Pressable>
        {demo === undefined ? null : (
          <Pressable
            accessibilityRole="switch"
            accessibilityState={{ checked: demo }}
            accessibilityLabel="Demo data"
            onPress={(): void => router.setParams({ demo: demo ? '0' : '1' })}
            className={`ml-xs rounded-full px-sm py-xs ${demo ? 'bg-primary' : 'bg-muted'}`}
          >
            <Text
              className={`font-allo-semibold text-label-sm ${demo ? 'text-primary-foreground' : 'text-foreground'}`}
            >
              Demo
            </Text>
          </Pressable>
        )}
      </View>
    </View>
  );
}
