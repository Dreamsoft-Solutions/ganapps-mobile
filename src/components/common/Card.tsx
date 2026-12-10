import type { ReactElement } from 'react';
import { View, type ViewProps } from 'react-native';
import { Colors, Shadows } from '@/constants/theme';
import { useResolvedTheme } from '@/hooks/useResolvedTheme';
import { darkSheenSurface } from '@/utils/glass-recipe';

/**
 * Raised surface for grouped content, with a lit top edge and a soft drop shadow. In dark mode it is the
 * soft sheen (`darkSheenSurface`) with no border, like Glass panes and fields.
 *
 * @param props - View properties; `className` and `style` are applied on top of the card surface.
 * @returns A themed card surface.
 */
export function Card({ className, style, ...props }: ViewProps): ReactElement {
  const theme = useResolvedTheme();
  const dark: boolean = theme === 'dark';
  return (
    <View
      className={`rounded-xl border bg-card p-md ${dark ? 'border-transparent' : 'border-border'} ${className ?? ''}`}
      style={[
        dark
          ? darkSheenSurface([Shadows.dark.sm])
          : { boxShadow: `inset 0 1px 0 ${Colors.light['bezel-sheen']}, ${Shadows.light.sm}` },
        style,
      ]}
      {...props}
    />
  );
}
