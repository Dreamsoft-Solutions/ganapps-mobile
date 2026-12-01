import type { ReactElement } from 'react';
import { View } from 'react-native';
import { Text } from '@/components/common/Text';

/** Props for a chat message date separator. */
export interface ChatDateSeparatorProps {
  /** Date label formatted in the device locale. */
  label: string;
}

/**
 * Renders the date between message groups as a quiet `muted` pill, centred.
 *
 * @param props - Date label to show between message groups
 * @returns A semantic, theme-aware chat date separator
 */
export function ChatDateSeparator({ label }: ChatDateSeparatorProps): ReactElement {
  return (
    <View className="mt-md items-center" accessibilityRole="header">
      <View className="rounded-full bg-muted px-sm py-base">
        <Text className="font-allo-semibold text-label-sm text-muted-foreground">{label}</Text>
      </View>
    </View>
  );
}
