import DateTimePicker from '@expo/ui/community/datetime-picker';
import { CalendarClock } from 'lucide-react-native';
import type { ReactElement } from 'react';
import { useState } from 'react';
import { Platform, Pressable, View } from 'react-native';
import { fieldLook } from '@/components/common/Input';
import { Text } from '@/components/common/Text';
import { Colors } from '@/constants/theme';
import { useResolvedTheme } from '@/hooks/useResolvedTheme';

interface DateTimeFieldProps {
  label: string;
  value: Date;
  onChange: (value: Date) => void;
  minimumDate?: Date;
  error?: string;
  testID?: string;
}

/** Which Android dialog is open: the date first, then the time. */
type Step = 'closed' | 'date' | 'time';

const LABEL_FORMAT: Intl.DateTimeFormatOptions = {
  weekday: 'short',
  month: 'short',
  day: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
};

/**
 * A date and time field in the house field look. On Android a tap opens the system date dialog, then the
 * time dialog; on iOS the picker renders inline under the field.
 *
 * @param props - Label, value, change handler, an optional earliest date and an error.
 * @returns The field and, while picking, the system picker.
 * @example
 * <DateTimeField label="Starts" value={start} onChange={setStart} minimumDate={new Date()} />
 */
export function DateTimeField({
  label,
  value,
  onChange,
  minimumDate,
  error,
  testID,
}: DateTimeFieldProps): ReactElement {
  const theme = useResolvedTheme();
  const [step, setStep] = useState<Step>('closed');
  const look = fieldLook(theme, { focused: step !== 'closed', error: Boolean(error) });
  const shown: string = value.toLocaleString(undefined, LABEL_FORMAT);
  const isIOS: boolean = Platform.OS === 'ios';

  return (
    <View className="mb-4">
      <Text className="mb-2 ml-md text-label-md text-foreground">{label}</Text>
      <Pressable
        testID={testID}
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${shown}`}
        accessibilityHint="Opens the date and time picker"
        onPress={(): void => setStep(isIOS && step !== 'closed' ? 'closed' : 'date')}
        className={`min-h-[52px] flex-row items-center gap-sm rounded-full border px-lg ${look.className}`}
        style={look.style}
      >
        <CalendarClock size={18} color={Colors[theme]['muted-foreground']} />
        <Text className="flex-1 text-input-md">{shown}</Text>
      </Pressable>
      {error ? <Text className="ml-md mt-1 text-body-md text-destructive">{error}</Text> : null}

      {isIOS && step !== 'closed' ? (
        <DateTimePicker
          value={value}
          mode="datetime"
          display="inline"
          minimumDate={minimumDate}
          themeVariant={theme}
          onValueChange={(_event, picked: Date): void => onChange(picked)}
        />
      ) : null}
      {!isIOS && step !== 'closed' ? (
        <DateTimePicker
          key={step}
          value={value}
          mode={step}
          presentation="dialog"
          minimumDate={step === 'date' ? minimumDate : undefined}
          onValueChange={(_event, picked: Date): void => {
            const next = new Date(value);
            if (step === 'date') next.setFullYear(picked.getFullYear(), picked.getMonth(), picked.getDate());
            else next.setHours(picked.getHours(), picked.getMinutes(), 0, 0);
            onChange(next);
            setStep(step === 'date' ? 'time' : 'closed');
          }}
          onDismiss={(): void => setStep('closed')}
        />
      ) : null}
    </View>
  );
}
