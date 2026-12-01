import type { LucideIcon } from 'lucide-react-native';
import { CheckCircle2, CircleAlert, Info } from 'lucide-react-native';
import type { ReactElement } from 'react';
import { Pressable, View } from 'react-native';
import Animated, { FadeInDown, FadeOut, ReduceMotion } from 'react-native-reanimated';
import { Glass } from '@/components/common/Glass';
import { Text } from '@/components/common/Text';
import { BorderRadius } from '@/constants/theme';
import type { ToastItem, ToastType } from '@/store/toast.store';

const TOAST_ICONS: Record<ToastType, LucideIcon> = {
  error: CircleAlert,
  success: CheckCircle2,
  info: Info,
};

const TOAST_ICON_CLASSES: Record<ToastType, string> = {
  error: 'text-destructive',
  success: 'text-primary-text',
  info: 'text-muted-foreground',
};

// Explicit `ReduceMotion.System` (reanimated's default) so the intent is
// declared: entrance and exit motion is skipped when the device's reduced
// motion accessibility setting is on.
const ENTERING_ANIMATION = FadeInDown.reduceMotion(ReduceMotion.System);
const EXITING_ANIMATION = FadeOut.reduceMotion(ReduceMotion.System);

interface ToastProps {
  /** The toast to render. */
  item: ToastItem;
  /** Called with the toast id when it is tapped. */
  onDismiss: (id: string) => void;
}

/**
 * A single toast on the Glass material. One line (a title alone) is strong glass; a toast that adds a message,
 * and every error, is solid with the glass rim, since two sentences or an error to act on must not sit on a
 * moving backdrop. Tapping it dismisses it immediately. An action, such as Undo, is its own button at
 * the right, beside the dismiss target rather than inside it, so screen readers reach it.
 *
 * The card itself is the full-width native element — the animated wrapper only
 * provides the entrance/exit motion, since NativeWind styles do not reach
 * Reanimated's `Animated.View`.
 *
 * @param props - The toast item and dismissal callback.
 * @returns An animated, dismissible toast card.
 */
export function Toast({ item, onDismiss }: ToastProps): ReactElement {
  const Icon = TOAST_ICONS[item.type];
  const label: string = item.message === undefined ? item.title : `${item.title}, ${item.message}`;

  return (
    <Animated.View entering={ENTERING_ANIMATION} exiting={EXITING_ANIMATION}>
      <Glass
        variant={item.message === undefined && item.type !== 'error' ? 'strong' : 'solid'}
        rim="md"
        radius={BorderRadius.xl}
        className="w-full flex-row items-center"
      >
        <Pressable
          onPress={(): void => onDismiss(item.id)}
          accessibilityRole="button"
          accessibilityLabel={label}
          accessibilityHint="Tap to dismiss"
          className="flex-1 flex-row items-center gap-sm px-md py-sm"
        >
          <Icon size={18} className={TOAST_ICON_CLASSES[item.type]} />
          <View className="flex-1">
            <Text className="font-allo-semibold text-body-md text-foreground">{item.title}</Text>
            {item.message !== undefined && (
              <Text className="mt-base text-body-md text-muted-foreground">{item.message}</Text>
            )}
          </View>
        </Pressable>
        {item.action ? (
          <Pressable
            onPress={(): void => {
              item.action?.onPress();
              onDismiss(item.id);
            }}
            accessibilityRole="button"
            accessibilityLabel={item.action.label}
            className="min-h-touch justify-center px-md active:opacity-70"
          >
            <Text className="font-allo-bold text-body-md text-primary-text">{item.action.label}</Text>
          </Pressable>
        ) : null}
      </Glass>
    </Animated.View>
  );
}
