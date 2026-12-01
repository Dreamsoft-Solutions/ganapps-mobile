import type { BarcodeScanningResult } from 'expo-camera';
import { CameraView } from 'expo-camera';
import { useFocusEffect } from 'expo-router';
import { setStatusBarStyle } from 'expo-status-bar';
import type { LucideIcon } from 'lucide-react-native';
import { ArrowLeft, CircleAlert, CircleCheck, CloudUpload, ImageUp, Settings } from 'lucide-react-native';
import { type ReactElement, type ReactNode, useCallback } from 'react';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button } from '@/components/common/Button';
import { Glass } from '@/components/common/Glass';
import { IconButton } from '@/components/common/IconButton';
import { Loading } from '@/components/common/Loading';
import { Text } from '@/components/common/Text';
import { ScreenHeader } from '@/components/navigation/ScreenHeader';
import { BorderRadius, Colors, Spacing } from '@/constants/theme';
import { useResolvedTheme } from '@/hooks/useResolvedTheme';
import type { CheckInErrorModel } from '@/utils/attendance';

/** Which stage of the scan flow the screen is presenting. */
export type AttendanceScanPhase =
  | { name: 'permission-denied' }
  | { name: 'scanning' }
  | { name: 'picking-image' }
  | { name: 'submitting' }
  | { name: 'recorded' }
  | { name: 'queued' }
  | { name: 'error'; model: CheckInErrorModel; canRescan: boolean };

/** Data and callbacks the scanner screen needs, with no API ownership. */
export interface AttendanceScanViewProps {
  /** Current stage of the scan flow. */
  phase: AttendanceScanPhase;
  /** Ganap title, shown once known; null while detail is still loading. */
  eventTitle: string | null;
  /** Fired with the raw QR content on each camera read. */
  onBarcodeScanned: (data: string) => void;
  /** Opens the photo picker and scans the selected image for an attendance QR. */
  onPickImage: () => void | Promise<void>;
  /** Returns to the `scanning` phase for another attempt. */
  onScanAgain: () => void;
  /** Opens the device Settings app so the student can grant camera access. */
  onOpenSettings: () => void | Promise<void>;
  /** Leaves the scanner screen. */
  onBack: () => void;
  /** Opens the post-event feedback flow. Fires only from the `recorded` phase. */
  onGiveFeedback: () => void;
}

/** The tone of a scan result, from the tonal status pairs (DESIGN.md, Tonal status badges). */
type ResultTone = 'info' | 'notice' | 'warning';

/** Each tone's fill and its same-hue foreground, as `StatusBadge` pairs them. */
const RESULT_TONES = {
  info: { fill: 'bg-info', ink: 'info-foreground' },
  notice: { fill: 'bg-notice', ink: 'notice-foreground' },
  warning: { fill: 'bg-warning', ink: 'warning-foreground' },
} as const satisfies Record<
  ResultTone,
  { fill: string; ink: 'info-foreground' | 'notice-foreground' | 'warning-foreground' }
>;

/** Props for {@link ResultBadge}. */
interface ResultBadgeProps {
  tone: ResultTone;
  icon: LucideIcon;
  label: string;
}

/**
 * A tonal badge for a scan result: an icon and its word on a tonal status pair (Recorded `info`, Saved offline
 * `notice`, Not recorded `warning`), so the outcome never rests on color alone.
 */
function ResultBadge({ tone, icon: Icon, label }: ResultBadgeProps): ReactElement {
  const theme = useResolvedTheme();
  const { fill, ink } = RESULT_TONES[tone];
  return (
    <View className={`flex-row items-center gap-xs self-center rounded-full px-sm py-1 ${fill}`}>
      <Icon size={16} color={Colors[theme][ink]} />
      <Text className="font-allo-semibold text-label-md" style={{ color: Colors[theme][ink] }}>
        {label}
      </Text>
    </View>
  );
}

/** The strong glass panel the instructions and results sit on, over the camera. */
function GlassPanel({ children }: { children: ReactNode }): ReactElement {
  return (
    <Glass variant="strong" rim="lg" lift="island" radius={BorderRadius['2xl']}>
      <View className="gap-sm p-lg">{children}</View>
    </Glass>
  );
}

/**
 * Attendance scanner presentation in Ganapps Glass: the camera runs full-bleed under a floating Back and title,
 * with the instructions, progress and the recorded, queued or error result on strong glass over it. Results
 * carry a tonal status badge with an icon. Without camera access the screen is solid, with the way to Settings.
 *
 * Owns no API calls or navigation; the route supplies all state and callbacks. The camera stays mounted behind
 * the result panels, but only reports a code while `scanning`, so a QR still in view never resubmits.
 *
 * @param props - Current phase, event title, and the route's callbacks.
 * @returns The scanner screen body for the current phase.
 */
export function AttendanceScanView({
  phase,
  eventTitle,
  onBarcodeScanned,
  onPickImage,
  onScanAgain,
  onOpenSettings,
  onBack,
  onGiveFeedback,
}: AttendanceScanViewProps): ReactElement {
  const insets = useSafeAreaInsets();
  const theme = useResolvedTheme();
  const cameraOn: boolean = phase.name !== 'permission-denied';

  useFocusEffect(
    useCallback((): (() => void) => {
      const themed = theme === 'dark' ? 'light' : 'dark';
      setStatusBarStyle(cameraOn ? 'light' : themed);
      return (): void => setStatusBarStyle(themed);
    }, [cameraOn, theme]),
  );

  if (phase.name === 'permission-denied') {
    return (
      <View className="flex-1 bg-background">
        <ScreenHeader title="Record attendance" onBack={onBack} backHint="Leaves the attendance scanner" />
        <View className="flex-1 items-center justify-center p-xl">
          <View className="mb-md">
            <Settings size={64} color={Colors[theme]['muted-foreground']} />
          </View>
          <Text className="mb-sm text-center font-allo-semibold text-headline-sm">Camera access needed</Text>
          <Text className="mb-lg text-center text-body-md text-muted-foreground">
            Ganapps needs the camera to scan the organizer's attendance QR code. Allow camera access in Settings to
            record your attendance.
          </Text>
          <View className="w-full gap-sm">
            <Button variant="default" size="lg" onPress={onOpenSettings}>
              Open settings
            </Button>
            <Button variant="outline" size="lg" onPress={onBack}>
              Go back
            </Button>
          </View>
        </View>
      </View>
    );
  }

  let panel: ReactElement;
  if (phase.name === 'scanning') {
    panel = (
      <GlassPanel>
        <Text className="text-center text-body-md text-foreground">
          Point your camera at the organizer's attendance QR code.
        </Text>
        <Button variant="outline" size="lg" onPress={onPickImage} leftIcon={<ImageUp />}>
          Choose from Photos
        </Button>
      </GlassPanel>
    );
  } else if (phase.name === 'submitting' || phase.name === 'picking-image') {
    panel = (
      <GlassPanel>
        <View className="h-24">
          <Loading message={phase.name === 'submitting' ? 'Recording attendance' : 'Reading QR code from image'} />
        </View>
      </GlassPanel>
    );
  } else if (phase.name === 'recorded') {
    panel = (
      <GlassPanel>
        <ResultBadge tone="info" icon={CircleCheck} label="Recorded" />
        <Text className="text-center font-allo-semibold text-headline-sm" accessibilityRole="header">
          Attendance recorded
        </Text>
        <Text className="mb-xs text-center text-body-md text-muted-foreground">
          {eventTitle ? `${eventTitle} — you're all set. Thanks for coming.` : "You're all set — thanks for coming."}
        </Text>
        <Button variant="default" size="lg" onPress={onGiveFeedback}>
          Rate this event
        </Button>
        <Button variant="outline" size="lg" onPress={onBack}>
          Done
        </Button>
      </GlassPanel>
    );
  } else if (phase.name === 'queued') {
    panel = (
      <GlassPanel>
        <ResultBadge tone="notice" icon={CloudUpload} label="Saved offline" />
        <Text className="text-center font-allo-semibold text-headline-sm" accessibilityRole="header">
          Saved on this device
        </Text>
        <Text className="mb-xs text-center text-body-md text-muted-foreground">
          You're offline right now. Your attendance was saved with the scan time and will be recorded automatically when
          you're back online.
        </Text>
        <Button variant="default" size="lg" onPress={onBack}>
          Done
        </Button>
      </GlassPanel>
    );
  } else {
    panel = (
      <GlassPanel>
        <ResultBadge tone="warning" icon={CircleAlert} label="Not recorded" />
        <Text className="text-center font-allo-semibold text-headline-sm" accessibilityRole="header">
          {phase.model.title}
        </Text>
        <Text className="mb-xs text-center text-body-md text-muted-foreground">{phase.model.message}</Text>
        {phase.canRescan && (
          <Button variant="default" size="lg" onPress={onScanAgain}>
            Scan again
          </Button>
        )}
        <Button variant="outline" size="lg" onPress={onBack}>
          Go back
        </Button>
      </GlassPanel>
    );
  }

  return (
    <View className="flex-1 bg-black">
      <CameraView
        style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 }}
        barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
        onBarcodeScanned={
          phase.name === 'scanning' ? (result: BarcodeScanningResult): void => onBarcodeScanned(result.data) : undefined
        }
      />

      <View
        className="absolute inset-x-0 top-0 flex-row items-center gap-sm px-md"
        style={{ paddingTop: insets.top + Spacing.xs }}
        pointerEvents="box-none"
      >
        <IconButton
          variant="glass"
          accessibilityLabel="Go back"
          accessibilityHint="Leaves the attendance scanner"
          onPress={onBack}
        >
          <ArrowLeft size={20} />
        </IconButton>
        <Glass variant="strong" rim="md" radius={BorderRadius.full}>
          <Text className="px-md py-sm font-allo-semibold text-body-lg text-foreground" accessibilityRole="header">
            Record attendance
          </Text>
        </Glass>
      </View>

      <View className="absolute inset-x-0 bottom-0 px-md" style={{ paddingBottom: insets.bottom + Spacing.md }}>
        {panel}
      </View>
    </View>
  );
}
