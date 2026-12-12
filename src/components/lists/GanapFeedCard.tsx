import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { Calendar, Clock, MapPin, Users } from 'lucide-react-native';
import type { ReactElement } from 'react';
import { Pressable, View, type AccessibilityActionEvent } from 'react-native';
import { useImage } from 'react-native-skia';
import { Glass } from '@/components/common/Glass';
import { useLiveGlassEnabled } from '@/components/common/GlassBackdrop';
import { Text } from '@/components/common/Text';
import { Routes } from '@/constants/routes';
import { BorderRadius, Colors } from '@/constants/theme';
import { useResolvedTheme } from '@/hooks/useResolvedTheme';
import type { GanapListItem } from '@/types/ganap.types';
import { formatFeedEventTimeRange } from '@/utils/formatting';
import { getAttendanceEstimate } from '@/utils/ganap-detail';

/**
 * Fills the sized wrapper around the poster.
 *
 * A plain style rather than a className: `expo-image` is third-party and this
 * app registers `cssInterop` only for `SafeAreaView`, so NativeWind drops a
 * className on it silently and the image collapses to nothing.
 */
const POSTER_FILL = { width: '100%', height: '100%' } as const;

export interface GanapFeedCardProps {
  ganap: GanapListItem;
  onPress: () => void;
  /** Fills its parent's height, with the organizer row at the bottom, so cards in a row match the tallest. */
  fill?: boolean;
}

/**
 * One event in the feed sheet.
 *
 * Image-led: the cover carries most of what makes an event recognisable, so it
 * leads rather than decorating.
 *
 * The tile is square on purpose. Organizers upload a mix — venue photography,
 * scene shots, and square logos — and a square is the only shape that treats all
 * three tolerably: a landscape photo keeps its subject under a centre crop, a
 * logo sits as drawn, and a portrait poster loses less than a landscape crop
 * would take. It also lands near the height of the metadata beside it, so the
 * two columns finish together instead of one hanging past the other.
 *
 * A tile rather than a full-width banner because this feed lives in a sheet over
 * a map: density is what makes dragging the sheet open worth doing, and a
 * full-width image leaves roughly one event per screen.
 *
 * The card is glass over its own cover, blurred, so each event tints its card (owner's call, ganapps-home#290).
 * Like the Events card, it is glass only over its own photo, so nothing is refracted that is not there. With
 * no cover, or with live glass off, it draws the Solid tier.
 *
 * Ported from the MagicPath `Ganapps – Map Home` design. Three of the fields
 * that design draws do not exist on the public list response, so each degrades
 * rather than being faked: no organization logo (initial letter instead), no
 * verified badge, and no attendee cap (an attendance estimate, never `9/15`). Likes are
 * hardcoded to zero server-side and are deliberately absent, and there is no
 * price field on the model at all.
 *
 * @param props - The event to render and the tap handler
 * @returns A pressable event card
 */
export function GanapFeedCard({ ganap, onPress, fill = false }: GanapFeedCardProps): ReactElement {
  const theme = useResolvedTheme();
  const router = useRouter();
  const category: string | undefined = ganap.tags[0];
  const address: string | null = ganap.address ?? null;
  const initial: string = ganap.businessName.charAt(0).toUpperCase();
  const viewBusinessLabel = `View ${ganap.businessName} organization profile`;
  const liveGlass: boolean = useLiveGlassEnabled();
  const cover = useImage(liveGlass ? ganap.coverImage : null);
  const openBusiness = (): void => {
    router.push(Routes.businessProfile(ganap.businessId));
  };

  /**
   * lucide-react-native registers no cssInterop, so a className on an icon is
   * silently ignored. Icon colours come from the resolved theme instead.
   */
  const accent: string = Colors[theme]['primary-text'];
  const subdued: string = Colors[theme]['muted-foreground'];

  return (
    <Pressable
      testID="ganap-feed-card"
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${ganap.title}, hosted by ${ganap.businessName}, ${getAttendanceEstimate(ganap.registrationCount)}`}
      accessibilityActions={[{ name: 'viewBusiness', label: viewBusinessLabel }]}
      onAccessibilityAction={(event: AccessibilityActionEvent): void => {
        if (event.nativeEvent.actionName === 'viewBusiness') openBusiness();
      }}
      className={fill ? 'flex-1 active:opacity-80' : 'active:opacity-80'}
    >
      <Glass
        variant="strong"
        radius={BorderRadius.xl}
        image={cover}
        className={fill ? 'mb-sm flex-1 p-md' : 'mb-sm p-md'}
      >
        <View className={fill ? 'flex-1 flex-row gap-sm' : 'flex-row gap-sm'}>
          <View className="h-28 w-28 overflow-hidden rounded-lg bg-muted">
            {ganap.coverImage ? (
              <Image
                source={{ uri: ganap.coverImage }}
                contentFit="cover"
                style={POSTER_FILL}
                accessibilityLabel={`${ganap.title} event poster`}
              />
            ) : (
              <View testID="ganap-feed-card-cover-placeholder" className="h-full w-full items-center justify-center">
                <Calendar size={26} color={subdued} />
              </View>
            )}
          </View>

          <View className="min-w-0 flex-1">
            {category && (
              <View testID="ganap-feed-card-category" className="mb-xs self-start rounded-full bg-muted px-sm py-1">
                <Text className="font-allo-bold text-label-md uppercase text-primary-text">{category}</Text>
              </View>
            )}

            <Text className="font-allo-bold text-body-xl text-foreground" numberOfLines={2}>
              {ganap.title}
            </Text>

            <View className="mt-xs gap-1">
              <View className="flex-row items-start gap-xs">
                <Clock size={16} color={accent} />
                <Text className="flex-1 text-body-md text-muted-foreground" numberOfLines={2}>
                  {formatFeedEventTimeRange(ganap.startDate, ganap.endDate)}
                </Text>
              </View>

              {address && (
                <View testID="ganap-feed-card-location" className="flex-row items-start gap-xs">
                  <MapPin size={16} color={accent} />
                  <Text className="flex-1 text-body-md text-muted-foreground" numberOfLines={2}>
                    {address}
                  </Text>
                </View>
              )}
            </View>
          </View>
        </View>

        <View className="mt-sm flex-row items-center gap-sm border-t border-border pt-sm">
          <Pressable
            onPress={openBusiness}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={viewBusinessLabel}
            className="min-w-0 flex-1 flex-row items-center gap-xs active:opacity-70"
          >
            <View className="h-8 w-8 shrink-0 items-center justify-center rounded-full bg-muted">
              <Text
                testID="ganap-feed-card-host-initial"
                className="font-allo-bold text-label-md text-muted-foreground"
              >
                {initial}
              </Text>
            </View>
            <Text className="min-w-0 flex-1 font-allo-semibold text-body-md text-foreground" numberOfLines={1}>
              {ganap.businessName}
            </Text>
          </Pressable>

          <View className="shrink-0 flex-row items-center gap-1 rounded-full bg-muted px-sm py-1">
            <Users size={14} color={subdued} />
            <Text className="font-allo-medium text-label-md text-muted-foreground">
              {getAttendanceEstimate(ganap.registrationCount)}
            </Text>
          </View>
        </View>
      </Glass>
    </Pressable>
  );
}
