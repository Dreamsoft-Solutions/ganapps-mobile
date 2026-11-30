import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { Bookmark, CheckCircle2, Clock } from 'lucide-react-native';
import { type ReactElement, useState } from 'react';
import { type AccessibilityActionEvent, Pressable, StyleSheet, View } from 'react-native';
import { useImage } from 'react-native-skia';
import { Glass } from '@/components/common/Glass';
import { useLiveGlassEnabled } from '@/components/common/GlassBackdrop';
import { IconButton } from '@/components/common/IconButton';
import { Text } from '@/components/common/Text';
import { formatInterestLabel } from '@/constants/interests';
import { Routes } from '@/constants/routes';
import { BorderRadius, Colors, Rim, Shadows } from '@/constants/theme';
import { useResolvedTheme } from '@/hooks/useResolvedTheme';
import type { RegistrationStatus } from '@/types/ganap.types';
import type { JoinedGanap, SavedGanap } from '@/types/profile.types';
import { FeedbackFormAction } from './JoinedGanapCard';

/** What a joined registration reads as on the card. */
const REGISTRATION_LABELS: Record<RegistrationStatus, string> = {
  PENDING: 'Pending',
  REGISTERED: 'Going',
  WAITLISTED: 'Waitlisted',
  CANCELLED: 'Cancelled',
  REJECTED: 'Rejected',
  ATTENDED: 'Attended',
  EVICTED: 'Removed',
};

/** Height of the keepsake strip: what shows of the three keepsakes before the card's edge cuts them. */
const STRIP_HEIGHT = 104;

/** Corner radius inside the rim, so the clip follows the card's inner edge. */
const INNER_RADIUS: number = BorderRadius.xl - Rim.md;

/** Fills a sized wrapper. `expo-image` drops a `className`, so this is a style. */
const FILL = { width: '100%', height: '100%' } as const;

/** Props for {@link EventKeepsakeCard}. */
export interface EventKeepsakeCardProps {
  /** A joined event (shows its registration and feedback form) or a saved one (shows the save toggle). */
  ganap: JoinedGanap | SavedGanap;
  /** The time line at the top left, from `formatEventWhen` or a saved-at label. */
  when: string;
  /** Opens the event. */
  onPress: () => void;
  /** Removes a saved event. Draws the filled bookmark at the top right. */
  onUnsave?: () => void;
}

/**
 * Narrows a My events row to a joined one.
 */
function isJoined(ganap: JoinedGanap | SavedGanap): ganap is JoinedGanap {
  return 'registrationStatus' in ganap;
}

/**
 * One event on the Events tab: a glass card over its own blurred cover, with the event's keepsakes (a
 * ticket stub with its date, a print of its cover, a sticker of its tag) fanned out of the bottom edge
 * and cut off by it, like things tucked into a pocket.
 *
 * Without a cover, or with live glass off, the card draws the Solid tier and the print becomes a
 * monogram of the organizer. The keepsakes are decoration: screen readers get one button for the
 * event, a "View organizer" action, and the save toggle and feedback form as their own controls.
 *
 * @param props - The event, its time line, the open handler and the optional unsave handler.
 * @returns The keepsake card.
 * @example
 * <EventKeepsakeCard ganap={item} when={formatEventWhen(item)} onPress={(): void => open(item.id)} />
 */
export function EventKeepsakeCard({ ganap, when, onPress, onUnsave }: EventKeepsakeCardProps): ReactElement {
  const theme = useResolvedTheme();
  const router = useRouter();
  const liveGlass: boolean = useLiveGlassEnabled();
  const cover = useImage(liveGlass && ganap.coverImage ? ganap.coverImage : null);
  const [pressed, setPressed] = useState<boolean>(false);
  const joined: JoinedGanap | null = isJoined(ganap) ? ganap : null;
  const status: string | null = joined ? REGISTRATION_LABELS[joined.registrationStatus] : null;
  const viewBusinessLabel = `View ${ganap.businessName} organization profile`;
  const muted: string = Colors[theme]['on-glass-muted'];
  const saveColor: string = Colors[theme].save;

  const openBusiness = (): void => {
    router.push(Routes.businessProfile(ganap.businessId, 'my-events'));
  };
  const pressHandlers = {
    onPress,
    onPressIn: (): void => setPressed(true),
    onPressOut: (): void => setPressed(false),
  };

  return (
    <View className="mb-md">
      <Glass variant="strong" rim="md" radius={BorderRadius.xl} image={cover} pressed={pressed}>
        <View style={styles.clip}>
          <Pressable
            {...pressHandlers}
            accessibilityRole="button"
            accessibilityLabel={[ganap.title, ganap.businessName, when, status].filter(Boolean).join(', ')}
            accessibilityActions={[{ name: 'viewBusiness', label: viewBusinessLabel }]}
            onAccessibilityAction={(event: AccessibilityActionEvent): void => {
              if (event.nativeEvent.actionName === 'viewBusiness') openBusiness();
            }}
            className="px-md pt-md"
          >
            <View className="min-h-8 flex-row items-center gap-xs">
              <Clock size={14} color={muted} />
              <Text className="flex-1 font-allo-medium text-label-md text-muted-foreground" numberOfLines={1}>
                {when}
              </Text>
              {status ? (
                <View className="flex-row items-center gap-1">
                  <CheckCircle2 size={14} color={muted} />
                  <Text className="font-allo-medium text-label-md text-muted-foreground">{status}</Text>
                </View>
              ) : null}
            </View>
            <Text className="mt-xs text-center font-allo-bold text-headline-md text-foreground" numberOfLines={2}>
              {ganap.title}
            </Text>
            <Pressable
              onPress={openBusiness}
              hitSlop={12}
              accessibilityRole="button"
              accessibilityLabel={viewBusinessLabel}
              className="mt-1 max-w-full self-center active:opacity-70"
            >
              <Text className="text-center text-body-md text-muted-foreground" numberOfLines={1}>
                {ganap.businessName}
              </Text>
            </Pressable>
          </Pressable>

          {joined?.hasPostAttendanceForm === true ? <FeedbackFormAction ganap={joined} centered /> : null}

          <Pressable
            {...pressHandlers}
            accessible={false}
            importantForAccessibility="no-hide-descendants"
            className="mt-sm"
          >
            <Keepsakes ganap={ganap} />
          </Pressable>
        </View>
      </Glass>

      {onUnsave ? (
        <View className="absolute right-xs top-xs">
          <IconButton
            size="sm"
            variant="ghost"
            selected
            onPress={onUnsave}
            accessibilityLabel={`Remove ${ganap.title} from saved events`}
          >
            <Bookmark size={18} color={saveColor} fill={saveColor} />
          </IconButton>
        </View>
      ) : null}
    </View>
  );
}

/**
 * The three keepsakes, fanned and overlapping, sized to run past the strip so the card's edge cuts them.
 * Paper stays light in both themes: they are objects, not interface.
 */
function Keepsakes({ ganap }: { ganap: JoinedGanap | SavedGanap }): ReactElement {
  const theme = useResolvedTheme();
  const paper: string = theme === 'dark' ? Colors.dark['glass-ice'] : Colors.light.card;
  const ink: string = Colors.light.foreground;
  const shadow: string = Shadows[theme].md;
  const start = new Date(ganap.startDate);
  const tag: string | undefined = ganap.tags[0];

  return (
    <View style={styles.strip}>
      <View style={styles.fan}>
        <View style={[styles.stub, { backgroundColor: paper, boxShadow: shadow, transform: [{ rotate: '-7deg' }] }]}>
          <Text className="font-allo-bold text-label-md uppercase" style={{ color: Colors.light['primary-text'] }}>
            {start.toLocaleDateString('en-US', { month: 'short' })}
          </Text>
          <Text className="font-allo-bold text-headline-lg" style={{ color: ink }}>
            {start.getDate()}
          </Text>
          <Text className="text-label-sm" style={{ color: Colors.light['muted-foreground'] }}>
            {start.toLocaleDateString('en-US', { weekday: 'short' })}
          </Text>
          <View style={styles.perforation}>
            {PERFORATION.map(
              (dot: number): ReactElement => (
                <View key={dot} style={[styles.dot, { backgroundColor: Colors.light.border }]} />
              ),
            )}
          </View>
        </View>

        <View style={[styles.sticker, { borderColor: paper, boxShadow: shadow, transform: [{ rotate: '6deg' }] }]}>
          <Text
            className="text-center font-allo-bold text-label-md uppercase"
            style={{ color: Colors.light['primary-foreground'] }}
            numberOfLines={3}
          >
            {tag ? formatInterestLabel(tag) : ganap.businessName.charAt(0).toUpperCase()}
          </Text>
        </View>

        <View style={[styles.print, { backgroundColor: paper, boxShadow: shadow }]}>
          <View style={styles.photo}>
            {ganap.coverImage ? (
              <Image source={{ uri: ganap.coverImage }} contentFit="cover" style={FILL} />
            ) : (
              <View style={[FILL, styles.monogram, { backgroundColor: Colors.light.muted }]}>
                <Text className="font-allo-bold text-headline-lg" style={{ color: Colors.light['primary-text'] }}>
                  {ganap.businessName.charAt(0).toUpperCase()}
                </Text>
              </View>
            )}
          </View>
        </View>
      </View>
    </View>
  );
}

/** Dot positions along the stub's tear line. */
const PERFORATION: readonly number[] = [0, 1, 2, 3, 4, 5, 6];

const styles = StyleSheet.create({
  clip: { margin: Rim.md, borderRadius: INNER_RADIUS, overflow: 'hidden' },
  strip: { height: STRIP_HEIGHT, alignItems: 'center' },
  fan: { width: 252, height: '100%' },
  stub: {
    position: 'absolute',
    left: 0,
    top: 22,
    width: 76,
    height: 104,
    borderRadius: BorderRadius.md,
    alignItems: 'center',
    paddingTop: 10,
  },
  perforation: {
    position: 'absolute',
    top: 80,
    left: 8,
    right: 8,
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  dot: { width: 3, height: 3, borderRadius: 2 },
  sticker: {
    position: 'absolute',
    left: 164,
    top: 26,
    width: 88,
    height: 88,
    borderRadius: BorderRadius.lg,
    borderWidth: 4,
    backgroundColor: Colors.light.primary,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 6,
  },
  print: {
    position: 'absolute',
    left: 66,
    top: 10,
    width: 112,
    height: 136,
    borderRadius: BorderRadius.sm,
    padding: 6,
  },
  photo: { flex: 1, borderRadius: 2, overflow: 'hidden' },
  monogram: { alignItems: 'center', justifyContent: 'center' },
});
