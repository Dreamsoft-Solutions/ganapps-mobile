import { Image } from 'expo-image';
import { BadgeCheck } from 'lucide-react-native';
import { type ReactElement, useState } from 'react';
import { type NativeScrollEvent, type NativeSyntheticEvent, Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Avatar } from '@/components/common/Avatar';
import { PressableScale } from '@/components/common/PressableScale';
import { Text } from '@/components/common/Text';
import { isCoverCollapsed } from '@/components/navigation/CoverHeader';
import { ProfileBanner } from '@/components/profile/ProfileBanner';

/** The banner's height below the status bar, in dp. */
const BANNER_HEIGHT: number = 176;

/** Props for {@link ProfileCoverBanner}. */
export interface ProfileCoverBannerProps {
  /** A photo to fill the banner, such as a Business cover. The shared banner shows when it is missing or fails. */
  imageUri?: string | null;
  /** Screen-reader name for the photo. */
  imageLabel?: string;
}

/**
 * The cover's banner, running under the status bar: a photo when one is given and loads, otherwise the shared
 * `ProfileBanner`. Shared by {@link ProfileCover}, Edit profile's preview and the organization page.
 *
 * @param props - The optional photo and its label.
 * @returns The banner, clipped to the cover height.
 * @example
 * <ProfileCoverBanner imageUri={business.coverImage} imageLabel={`${business.name} cover`} />
 */
export function ProfileCoverBanner({ imageUri, imageLabel }: ProfileCoverBannerProps = {}): ReactElement {
  const insets = useSafeAreaInsets();
  const [failedUri, setFailedUri] = useState<string | null>(null);
  const showImage: boolean = Boolean(imageUri) && failedUri !== imageUri;
  return (
    <View className="overflow-hidden" style={{ height: BANNER_HEIGHT + insets.top }}>
      {showImage && imageUri ? (
        <Image
          source={{ uri: imageUri }}
          style={{ width: '100%', height: '100%' }}
          contentFit="cover"
          accessibilityLabel={imageLabel}
          onError={(): void => setFailedUri(imageUri)}
        />
      ) : (
        <ProfileBanner />
      )}
    </View>
  );
}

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
  /** Where the stat leads, such as the Joined list. Without it the stat is plain text. */
  onPress?: () => void;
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

/**
 * Whether a profile has scrolled its banner under the header.
 *
 * @param event - The ScrollView's scroll event.
 * @returns `true` once the `CoverHeader` should draw its Bar and title.
 */
export function isProfileCoverCollapsed(event: NativeSyntheticEvent<NativeScrollEvent>): boolean {
  return isCoverCollapsed(event, BANNER_HEIGHT);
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
  const figure: ReactElement = (
    <View className="items-center">
      <Text className="font-allo-bold text-foreground" style={STAT_NUMBER_STYLE}>
        {stat.value}
      </Text>
      <Text className="text-label-sm text-muted-foreground" numberOfLines={1}>
        {stat.label}
      </Text>
    </View>
  );
  if (!stat.onPress) {
    return (
      <View accessible accessibilityLabel={stat.accessibilityLabel} className="min-h-touch flex-1 justify-center py-xs">
        {figure}
      </View>
    );
  }
  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={stat.accessibilityLabel}
      onPress={stat.onPress}
      scaleTo={0.96}
      className="min-h-touch flex-1 justify-center py-xs"
    >
      {figure}
    </PressableScale>
  );
}

/**
 * The row of stats under a cover's name, split by hairlines: Joined, Friends and Saved on a profile, Events,
 * Likes and Saves on an organization page.
 *
 * @param props - The stats, already formatted.
 * @returns The stat row, or nothing when there are no stats.
 * @example
 * <ProfileStatRow stats={[{ key: 'likes', label: 'Likes', value: '12', accessibilityLabel: '12 likes' }]} />
 */
export function ProfileStatRow({ stats }: { stats: readonly ProfileStat[] }): ReactElement | null {
  if (stats.length === 0) return null;
  return (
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
  );
}

/**
 * The top of a profile: the shared banner (hub #313 will let Users set their own) running under the status
 * bar, the avatar centred over its lower edge, then the name, username, bio and stats. Used by the Profile
 * tab and by the profile other Users see, with `CoverHeader` pinned over it for the controls.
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
  const trimmedBio: string = bio?.trim() ?? '';

  return (
    <View>
      <ProfileCoverBanner />

      <View className="-mt-14 items-center px-md">
        <View className="rounded-full bg-background p-1">
          <Avatar src={displayPicture} name={displayName} size="lg" />
        </View>
        <View className="mt-sm flex-row items-center justify-center gap-xs self-stretch">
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
          {isVerified && <BadgeCheck size={22} className="text-primary-text" />}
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
        <ProfileStatRow stats={stats} />
      </View>
    </View>
  );
}
