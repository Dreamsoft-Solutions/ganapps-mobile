import type { ReactElement } from 'react';
import { View } from 'react-native';
import { Button } from '@/components/common/Button';
import { Sheet } from '@/components/common/Sheet';
import { Text } from '@/components/common/Text';
import { type PendingConfirm, useConfirmStore } from '@/store/confirm.store';

/**
 * Draws the confirmation `confirmAction` asks for, as a solid sheet: the question, the sentence under it,
 * then the action (`destructive` when something may be lost) on top and Cancel under it. Mount it once,
 * inside `BottomSheetModalProvider`.
 *
 * @returns The confirmation sheet.
 */
export function ConfirmHost(): ReactElement | null {
  const shown: PendingConfirm | null = useConfirmStore((state) => state.pending);
  const open: boolean = useConfirmStore((state) => state.open);
  const answer = useConfirmStore((state) => state.answer);
  if (!shown) return null;

  return (
    <Sheet visible={open} stack="push" onClose={(): void => answer(false)} accessibilityLabel={shown.title}>
      {shown ? (
        <View className="gap-sm px-lg pt-xs">
          <Text className="font-allo-bold text-headline-sm" accessibilityRole="header">
            {shown.title}
          </Text>
          {shown.message ? <Text className="text-body-md text-muted-foreground">{shown.message}</Text> : null}
          <View className="mt-sm gap-sm">
            <Button
              size="lg"
              variant={shown.destructive === false ? 'default' : 'destructive'}
              onPress={(): void => answer(true)}
            >
              {shown.confirmLabel}
            </Button>
            <Button size="lg" variant="outline" onPress={(): void => answer(false)}>
              {shown.cancelLabel ?? 'Cancel'}
            </Button>
          </View>
        </View>
      ) : null}
    </Sheet>
  );
}
