import { useFocusEffect } from 'expo-router';
import { setStatusBarStyle } from 'expo-status-bar';
import { type ReactElement, type ReactNode, useCallback } from 'react';
import type { NativeScrollEvent, NativeSyntheticEvent } from 'react-native';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Text } from '@/components/common/Text';
import { HeaderBar } from '@/components/navigation/ScreenHeader';
import { Spacing } from '@/constants/theme';
import { useResolvedTheme } from '@/hooks/useResolvedTheme';

/** The header's own height under the status bar: its top padding, the 48dp row and its bottom padding. */
const HEADER_ROW_CLEARANCE: number = 64;

/** Props for {@link CoverHeader}. */
export interface CoverHeaderProps {
  /** Shown once the cover has scrolled away. */
  title: string;
  /** From {@link isCoverCollapsed}. */
  collapsed: boolean;
  /** A full-screen sheet is open over the screen, so the status bar follows the theme. */
  covered?: boolean;
  /** Floating glass controls at the top left, such as Back. */
  leading?: ReactNode;
  /** Floating glass controls at the top right, such as Share or Settings. */
  trailing?: ReactNode;
}

/**
 * Whether a screen has scrolled its cover (a banner or photo under the status bar) under the header.
 *
 * @param event - The ScrollView's scroll event.
 * @param coverHeight - The cover's height below the status bar, in dp.
 * @returns `true` once the header should draw its Bar and title.
 * @example
 * onScroll={(event) => setCollapsed(isCoverCollapsed(event, 176))}
 */
export function isCoverCollapsed(event: NativeSyntheticEvent<NativeScrollEvent>, coverHeight: number): boolean {
  return event.nativeEvent.contentOffset.y > coverHeight - HEADER_ROW_CLEARANCE;
}

/**
 * The header pinned over a cover that runs under the status bar (the Profile banner, a Ganap's photo):
 * glass controls floating over the cover at rest, and the standard Bar with the title once the cover
 * scrolls away. The status bar is light over the cover, which must be dark or carry a scrim, and follows
 * the theme once collapsed. Render it after the ScrollView.
 *
 * @param props - The title, whether the cover has scrolled away, and the controls either side.
 * @returns The pinned header.
 * @example
 * <CoverHeader title={displayName} collapsed={collapsed} trailing={<IconButton variant="glass" ... />} />
 */
export function CoverHeader({ title, collapsed, covered = false, leading, trailing }: CoverHeaderProps): ReactElement {
  const insets = useSafeAreaInsets();
  const theme = useResolvedTheme();
  useFocusEffect(
    useCallback((): (() => void) => {
      const themed = theme === 'dark' ? 'light' : 'dark';
      setStatusBarStyle(collapsed || covered ? themed : 'light');
      return (): void => setStatusBarStyle(themed);
    }, [theme, collapsed, covered]),
  );

  return (
    <View
      className="absolute inset-x-0 top-0 z-10"
      style={{ paddingTop: insets.top + Spacing.xs }}
      pointerEvents="box-none"
    >
      <HeaderBar scrolled={collapsed} />
      <View className="min-h-touch flex-row items-center gap-sm px-md pb-xs" pointerEvents="box-none">
        {leading}
        <View className="min-w-0 flex-1" pointerEvents="none">
          {collapsed && (
            <Text className="font-allo-bold text-headline-md" numberOfLines={1}>
              {title}
            </Text>
          )}
        </View>
        <View className="flex-row gap-sm" pointerEvents="box-none">
          {trailing}
        </View>
      </View>
    </View>
  );
}
