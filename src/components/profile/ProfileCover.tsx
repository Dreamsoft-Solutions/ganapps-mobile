import { useFocusEffect } from 'expo-router';
import { setStatusBarStyle } from 'expo-status-bar';
import { BadgeCheck } from 'lucide-react-native';
import { type ReactElement, type ReactNode, useCallback } from 'react';
import { type NativeScrollEvent, type NativeSyntheticEvent, Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Avatar } from '@/components/common/Avatar';
import { PressableScale } from '@/components/common/PressableScale';
import { Text } from '@/components/common/Text';
import { HeaderBar } from '@/components/navigation/ScreenHeader';
import { ProfileBanner } from '@/components/profile/ProfileBanner';
import { Spacing } from '@/constants/theme';
import { useResolvedTheme } from '@/hooks/useResolvedTheme';

/** The banner's height below the status bar, in dp. */
const BANNER_HEIGHT: number = 176;

/** Scrolled this far, the banner is under the header, so the header draws its Bar and title. */
const COLLAPSE_AT: number = BANNER_HEIGHT - 64;

/** Profile stat numbers: 28/34 Allo Bold with tabular figures (DESIGN.md, Type roles). */
const STAT_NUMBER_STYLE = {
  fontSize: 28,
  lineHeight: 34,
  letterSpacing: -0.09,
  fontVariant: ['tabular-nums' as const],
};

/** One stat under the bio, such as Joined, Friends or Saved. */
export interface ProfileStat {
  key: string;
  label: string;
  /** Already formatted, such as `7`, `30+` or `–` while loading. */
  value: string;
  accessibilityLabel: string;
  onPress: () => void;
}

/** Props for {@link ProfileCover}. */
export interface ProfileCoverProps {
  displayName: string;
  username: string;
  displayPicture?: string | null;
  isVerified?: boolean;
  /** Month and year the User joined, such as `Nov 2026`; omit to hide. */
  since?: string | null;
  /** `undefined` hides the bio (a field the viewer may not see); empty shows `onAddBio`'s link, or nothing. */
  bio?: string | null;
  /** Own profile only: an empty bio becomes an "Add a short bio" link. */
  onAddBio?: () => void;
  /** Omit or pass none to hide the stat row. */
  stats?: readonly ProfileStat[];
}

/** Props for {@link ProfileCoverHeader}. */
export interface ProfileCoverHeaderProps {
  /** Shown once the banner has scrolled away. */
  title: string;
  /** From {@link isProfileCoverCollapsed}. */
  collapsed: boolean;
  /** A full-screen sheet is open over the screen, so the status bar follows the theme. */
  covered?: boolean;
  /** Floating glass controls at the top left, such as Back. */
  leading?: ReactNode;
  /** Floating glass controls at the top right, such as Edit, My code and Settings. */
  trailing?: ReactNode;
}

/**
 * Whether a profile has scrolled its banner under the header.
 *
 * @param event - The ScrollView's scroll event.
 * @returns `true` once the header should draw its Bar and title.
 */
export function isProfileCoverCollapsed(event: NativeSyntheticEvent<NativeScrollEvent>): boolean {
  return event.nativeEvent.contentOffset.y > COLLAPSE_AT;
}

/**
 * The header pinned over a {@link ProfileCover}: glass controls floating over the banner at rest, and the
 * standard Bar with the name once the banner scrolls away. The status bar is light over the banner, which is
 * dark green in both themes, and follows the theme once collapsed. Render it after the ScrollView.
 *
 * @param props - The title, whether the banner has scrolled away, and the controls either side.
 * @returns The pinned header.
 * @example
 * <ProfileCoverHeader title={displayName} collapsed={collapsed} trailing={<IconButton ... />} />
 */
export function ProfileCoverHeader({
  title,
  collapsed,
  covered = false,
  leading,
  trailing,
}: ProfileCoverHeaderProps): ReactElement {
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

/**
 * Formats the month and year a User joined Ganapps.
 *
 * @param createdAt - The account's ISO creation date.
 * @returns For example `Nov 2026`, or `null` when the date is unreadable.
 * @example
 * formatProfileSince('2026-11-04T08:00:00.000Z'); // 'Nov 2026'
 */
export function formatProfileSince(createdAt: string): string | null {
  const date: Date = new Date(createdAt);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleDateString('en-US', { month: 'short', year: 'numeric' });
}

function StatCell({ stat }: { stat: ProfileStat }): ReactElement {
  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={stat.accessibilityLabel}
      onPress={stat.onPress}
      scaleTo={0.96}
      className="min-h-touch flex-1 justify-center py-xs"
    >
      <View className="items-center">
        <Text className="font-allo-bold text-foreground" style={STAT_NUMBER_STYLE}>
          {stat.value}
        </Text>
        <Text className="text-label-sm text-muted-foreground" numberOfLines={1}>
          {stat.label}
        </Text>
      </View>
    </PressableScale>
  );
}

/**
 * The top of a profile: the shared banner (hub #313 will let Users set their own) running under the status
 * bar, the avatar centred over its lower edge, then the name, username, bio and stats. Used by the Profile
 * tab and by the profile other Users see, with {@link ProfileCoverHeader} pinned over it for the controls.
 *
 * @param props - The identity to draw, and the optional bio and stats.
 * @returns The profile cover.
 * @example
 * <ProfileCover displayName="Ana Reyes" username="ana" stats={stats} />
 */
export function ProfileCover({
  displayName,
  username,
  displayPicture,
  isVerified = false,
  since,
  bio,
  onAddBio,
  stats = [],
}: ProfileCoverProps): ReactElement {
  const insets = useSafeAreaInsets();
  const trimmedBio: string = bio?.trim() ?? '';

  return (
    <View>
      <View className="overflow-hidden" style={{ height: BANNER_HEIGHT + insets.top }}>
        <ProfileBanner />
      </View>

      <View className="-mt-14 items-center px-md">
        <View className="rounded-full bg-background p-1">
          <Avatar src={displayPicture} name={displayName} size="lg" />
        </View>
        <View className="mt-sm flex-row items-center justify-center self-stretch">
          <Text
            className="shrink text-center font-allo-bold text-headline-lg"
            numberOfLines={2}
            adjustsFontSizeToFit
            minimumFontScale={0.6}
            accessibilityRole="header"
            accessibilityLabel={isVerified ? `${displayName}, verified` : displayName}
          >
            {displayName}
          </Text>
          {isVerified && <BadgeCheck size={22} className="ml-2 text-primary-text" />}
        </View>
        <Text className="text-center text-body-md text-muted-foreground" numberOfLines={1}>
          @{username}
          {since ? ` · Since ${since}` : ''}
        </Text>
        {trimmedBio ? (
          <Text className="mt-sm max-w-80 text-center text-body-md text-muted-foreground">{trimmedBio}</Text>
        ) : bio !== undefined && onAddBio ? (
          <Pressable accessibilityRole="button" onPress={onAddBio} hitSlop={12} className="mt-sm">
            <Text className="text-body-md text-primary-text">Add a short bio</Text>
          </Pressable>
        ) : null}
        {stats.length > 0 && (
          <View className="mt-md flex-row items-stretch self-stretch">
            {stats.map(
              (stat: ProfileStat, index: number): ReactElement => (
                <View key={stat.key} className="flex-1 flex-row">
                  {index > 0 && <View className="my-sm w-px bg-border" />}
                  <StatCell stat={stat} />
                </View>
              ),
            )}
          </View>
        )}
      </View>
    </View>
  );
}
