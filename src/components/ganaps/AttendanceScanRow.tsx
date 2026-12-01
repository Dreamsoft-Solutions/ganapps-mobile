import { ChevronRight, CircleCheck, QrCode } from 'lucide-react-native';
import type { ReactElement } from 'react';
import { Pressable, View } from 'react-native';
import { Card } from '@/components/common/Card';
import { Text } from '@/components/common/Text';
import { Colors } from '@/constants/theme';
import { useResolvedTheme } from '@/hooks/useResolvedTheme';
import type { AttendanceScanState } from '@/utils/attendance';

/** Props for the Event Hub attendance row. */
export interface AttendanceScanRowProps {
  /** Scan surface state; `hidden` renders nothing. */
  state: AttendanceScanState;
  /** Configured number of minutes before the Ganap starts when scanning opens. */
  attendanceOpenMinutesBefore?: number;
  /** Fired only in the `available` state. */
  onPress: () => void;
}

/** Builds the locked-row copy from the organizer's configured opening lead time. */
function getOpeningCopy(attendanceOpenMinutesBefore: number | undefined): string {
  if (!Number.isFinite(attendanceOpenMinutesBefore)) return 'Attendance scan opens before the event starts';

  const minutes: number = Math.max(0, attendanceOpenMinutesBefore ?? 0);
  if (minutes === 0) return 'Attendance scan opens when the event starts';

  const unit: string = minutes === 1 ? 'minute' : 'minutes';
  return `Attendance scan opens ${minutes} ${unit} before the event starts`;
}

/**
 * Event Hub row surfacing the post-event attendance scan.
 *
 * Deliberately visible while locked so students learn during the event that a
 * scan is coming and secure the organizer's QR before leaving.
 *
 * @param props - Scan state and the navigate-to-scanner callback.
 * @returns The row for the current state, or null when hidden.
 */
export function AttendanceScanRow({
  state,
  attendanceOpenMinutesBefore,
  onPress,
}: AttendanceScanRowProps): ReactElement | null {
  const theme = useResolvedTheme();

  if (state === 'hidden') return null;

  const colors = Colors[theme];

  if (state === 'recorded') {
    return (
      <Card
        testID="attendance-scan-row"
        accessible
        accessibilityLabel="Attendance recorded"
        className="min-h-touch flex-row items-center gap-md"
      >
        <CircleCheck size={20} color={colors['primary-text']} />
        <Text className="min-w-0 flex-1 text-body-md">Attendance recorded</Text>
      </Card>
    );
  }

  if (state === 'closed' || state === 'locked') {
    const title: string =
      state === 'closed' ? 'Attendance scan is closed' : getOpeningCopy(attendanceOpenMinutesBefore);
    const detail: string =
      state === 'closed' ? 'The attendance window has ended.' : 'Get the QR from the organizer before you leave.';
    return (
      <Card
        testID="attendance-scan-row"
        accessible
        accessibilityRole={state === 'locked' ? 'button' : undefined}
        accessibilityLabel={title}
        accessibilityHint={state === 'locked' ? 'Get the QR code from the organizer before you leave' : undefined}
        accessibilityState={{ disabled: true }}
        className="min-h-touch flex-row items-start gap-md"
      >
        <View className="mt-1">
          <QrCode size={20} color={colors['muted-foreground']} />
        </View>
        <View className="min-w-0 flex-1">
          <Text className="text-body-md text-foreground">{title}</Text>
          <Text className="mt-1 text-label-md text-muted-foreground">{detail}</Text>
        </View>
      </Card>
    );
  }

  return (
    <Pressable
      testID="attendance-scan-row"
      accessibilityRole="button"
      accessibilityLabel="Scan attendance QR"
      accessibilityHint="Opens the camera to scan the organizer's code"
      onPress={(): void => onPress()}
      className="active:opacity-70"
    >
      <Card className="min-h-touch flex-row items-center gap-md">
        <QrCode size={20} color={colors['primary-text']} />
        <Text className="min-w-0 flex-1 font-allo-semibold text-body-md text-foreground">Scan attendance QR</Text>
        <ChevronRight size={20} color={colors['muted-foreground']} />
      </Card>
    </Pressable>
  );
}
