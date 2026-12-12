import type { ReactElement } from 'react';
import { type LayoutChangeEvent, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button } from '@/components/common/Button';
import { Glass } from '@/components/common/Glass';
import { Text } from '@/components/common/Text';
import { BorderRadius, Spacing } from '@/constants/theme';
import type { GanapActionModel } from '@/utils/ganap-detail';

interface EventActionBarProps {
  model: GanapActionModel;
  isPending: boolean;
  onPrimaryAction: () => void | Promise<void>;
  onSecondaryAction: () => void | Promise<void>;
  /** Opens the report flow for this Ganap. */
  /** Opens the report form; omitted for the event's own host, who has nothing to report. */
  onReport?: () => void;
  /** Reports the bar's full height, safe area included, so the page can scroll clear of it. */
  onHeight?: (height: number) => void;
}

/**
 * Floating action surface for registration and Event Hub entry decisions, on the Island layer: a
 * strong-glass card (island lift, radius `2xl`) on the island inset above the bottom edge, as
 * the tab bar island is. The tab bar hides on Ganap screens, so the bar pads itself by the bottom
 * safe-area inset. Off the map, Glass draws its Solid tier, so the page never shows through behind words.
 *
 * The primary button is keyed by its variant, so a switch from `outline` to `default` mounts a new
 * button. react-native-css-interop cannot add the default variant's shadow variables to a mounted
 * button, and in development its upgrade warning throws "Couldn't find a navigation context".
 *
 * @param props - Action model, pending state, primary/secondary action handlers, the report handler and
 *   the height callback.
 * @returns The floating action bar with an optional secondary action and the Report Event link.
 */
export function EventActionBar({
  model,
  isPending,
  onPrimaryAction,
  onSecondaryAction,
  onReport,
  onHeight,
}: EventActionBarProps): ReactElement {
  const insets = useSafeAreaInsets();
  const primaryVariant: 'outline' | 'default' = model.primary?.action === 'leave' ? 'outline' : 'default';

  return (
    <View
      pointerEvents="box-none"
      className="absolute bottom-0 left-0 right-0 px-sm"
      style={{ paddingBottom: insets.bottom + Spacing['island-inset'] }}
      onLayout={(event: LayoutChangeEvent): void => onHeight?.(event.nativeEvent.layout.height)}
    >
      <Glass
        variant="strong"
        lift="island"
        radius={BorderRadius['2xl']}
        className="w-full max-w-3xl self-center px-md pt-md"
        style={{ paddingBottom: Spacing.xs }}
      >
        {model.statusLabel && (
          <Text className="mb-sm text-center text-body-md text-muted-foreground">{model.statusLabel}</Text>
        )}
        {model.primary && (
          <Button
            key={primaryVariant}
            size="lg"
            variant={primaryVariant}
            loading={isPending}
            disabled={isPending}
            onPress={onPrimaryAction}
          >
            {model.primary.label}
          </Button>
        )}
        {model.secondary && (
          <View className="mt-sm">
            <Button size="lg" variant="outline" loading={isPending} disabled={isPending} onPress={onSecondaryAction}>
              {model.secondary.label}
            </Button>
          </View>
        )}
        {onReport ? (
          <Button variant="link" size="sm" accessibilityHint="Opens a form to report this event" onPress={onReport}>
            Report event
          </Button>
        ) : null}
      </Glass>
    </View>
  );
}
