import type { LucideIcon } from 'lucide-react-native';
import type { ReactElement } from 'react';
import { Modal, Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Glass } from '@/components/common/Glass';
import { Text } from '@/components/common/Text';
import { BorderRadius, Colors, Spacing } from '@/constants/theme';
import { useResolvedTheme } from '@/hooks/useResolvedTheme';

/** One row of a {@link HeaderMenu}. */
export interface HeaderMenuItem {
  key: string;
  label: string;
  icon: LucideIcon;
  onPress: () => void;
  /** Draws the row in `destructive`; put these last (DESIGN.md, Menus). */
  destructive?: boolean;
}

/**
 * The menu behind a header's More button: a strong glass popover under the top-right corner. Tapping a row
 * closes the menu, then runs the row; tapping outside closes it.
 *
 * @param props - Whether it is open, the close handler and the rows.
 * @returns The menu.
 * @example
 * <HeaderMenu visible={open} onClose={close} items={[{ key: 'code', label: 'My code', icon: QrCode, onPress: openCode }]} />
 */
export function HeaderMenu({
  visible,
  onClose,
  items,
}: {
  visible: boolean;
  onClose: () => void;
  items: readonly HeaderMenuItem[];
}): ReactElement {
  const insets = useSafeAreaInsets();
  const theme = useResolvedTheme();
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable accessibilityLabel="Close menu" className="flex-1" onPress={onClose}>
        <View className="absolute right-md w-56" style={{ top: insets.top + Spacing.md + 52 }}>
          <Glass variant="strong" rim="md" radius={BorderRadius.lg}>
            {items.map((item: HeaderMenuItem): ReactElement => {
              const Icon: LucideIcon = item.icon;
              return (
                <Pressable
                  key={item.key}
                  accessibilityRole="menuitem"
                  onPress={(): void => {
                    onClose();
                    item.onPress();
                  }}
                  className="h-touch flex-row items-center gap-sm px-md active:opacity-60"
                >
                  <Icon size={18} color={Colors[theme][item.destructive ? 'destructive' : 'muted-foreground']} />
                  <Text className={`text-body-lg ${item.destructive ? 'text-destructive' : 'text-foreground'}`}>
                    {item.label}
                  </Text>
                </Pressable>
              );
            })}
          </Glass>
        </View>
      </Pressable>
    </Modal>
  );
}
