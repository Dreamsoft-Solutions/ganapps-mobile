import { Sheet } from '@/components/common/Sheet';
import type { ReactElement } from 'react';
import { View } from 'react-native';
import { Button } from '@/components/common/Button';
import { Text } from '@/components/common/Text';

interface LocationPrimingSheetProps {
  visible: boolean;
  onConfirm: () => void;
  onDismiss: () => void;
}

/**
 * In-app explanation shown before the system location dialog.
 *
 * iOS grants exactly one prompt, so this sheet is what protects that single
 * attempt: confirming here is the only path that spends it.
 *
 * @param props - Visibility and the confirm and dismiss handlers
 * @returns The priming sheet
 */
export function LocationPrimingSheet({ visible, onConfirm, onDismiss }: LocationPrimingSheetProps): ReactElement {
  return (
    <Sheet visible={visible} onClose={onDismiss} accessibilityLabel="See events near you">
      <View className="gap-sm px-lg pt-xs">
        <Text className="font-allo-bold text-headline-sm" accessibilityRole="header">
          See events near you
        </Text>
        <Text className="text-body-md text-muted-foreground">
          Ganapps uses your location to show events happening near you in Iloilo City. Your exact position never leaves
          your device.
        </Text>
        <View className="mt-sm flex-row gap-sm">
          <View className="flex-1">
            <Button variant="outline" onPress={onDismiss}>
              Not now
            </Button>
          </View>
          <View className="flex-1">
            <Button onPress={onConfirm}>Continue</Button>
          </View>
        </View>
      </View>
    </Sheet>
  );
}
