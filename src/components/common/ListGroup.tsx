import { Check, ChevronRight, type LucideIcon } from 'lucide-react-native';
import { Children, cloneElement, isValidElement, type ReactElement, type ReactNode } from 'react';
import { Pressable, View } from 'react-native';
import { Text } from '@/components/common/Text';
import { Colors, Shadows, Spacing } from '@/constants/theme';
import { useResolvedTheme } from '@/hooks/useResolvedTheme';
import { mix } from '@/utils/color-mix';
import { darkSheenSurface } from '@/utils/glass-recipe';

/** Icon tile width plus its gap: dividers under an icon row start at the text, not the tile. */
const ICON_TILE = 32;
const ROW_MIN_HEIGHT = 52;

/** Props for {@link ListRow}. */
export interface ListRowProps {
  title: string;
  /** A muted line under the title. */
  detail?: string;
  /** A 32dp tile on the leading side, on `glass-tint-primary` with a `primary-text` glyph. */
  icon?: LucideIcon;
  /** A 32dp element in place of the icon tile, such as `<Avatar size="xs" />`. Ignored when `icon` is set. */
  leading?: ReactNode;
  /** One trailing element: a muted value, such as the current choice. */
  value?: string;
  /** One trailing element: a control such as a `Switch`. The row then does not take taps itself. */
  control?: ReactNode;
  /** One trailing element: a check, for the chosen option in a set. */
  checked?: boolean;
  /** The row goes somewhere: shows a chevron. Rows that only show a value, a check or a switch have none. */
  chevron?: boolean;
  /** Draws the row in `destructive`, its icon on a `destructive` tint (Delete account). No chevron. */
  destructive?: boolean;
  onPress?: () => void;
  accessibilityHint?: string;
  /** Set by {@link ListGroup}: draws the hairline above this row. */
  divider?: boolean;
}

/**
 * One row of a {@link ListGroup}: an optional icon tile (or another 32dp leading element), the title with an optional detail, then one trailing
 * element (a value, a control, a check or a chevron). At least 52dp tall; it grows with the text size.
 * Pressable rows highlight in `accent` while pressed.
 *
 * @param props - Title, detail, icon, the trailing element, tone and press handler.
 * @returns The row.
 */
export function ListRow({
  title,
  detail,
  icon: Icon,
  leading,
  value,
  control,
  checked = false,
  chevron = false,
  destructive = false,
  onPress,
  accessibilityHint,
  divider = false,
}: ListRowProps): ReactElement {
  const theme = useResolvedTheme();
  const colors = Colors[theme];
  const ink: string = destructive ? colors.destructive : colors.foreground;
  const tappable: boolean = onPress !== undefined && control === undefined;
  const hasLeading: boolean = Icon !== undefined || leading !== undefined;

  const content: ReactElement = (
    <View
      className="flex-row items-center gap-sm px-md"
      style={{ minHeight: ROW_MIN_HEIGHT, paddingVertical: Spacing.xs }}
    >
      {Icon ? (
        <View
          className="items-center justify-center rounded-md"
          style={{
            width: ICON_TILE,
            height: ICON_TILE,
            backgroundColor: destructive ? mix(colors.destructive, 16) : colors['glass-tint-primary'],
          }}
        >
          <Icon size={18} color={destructive ? colors.destructive : colors['primary-text']} />
        </View>
      ) : leading ? (
        <View className="items-center justify-center" style={{ width: ICON_TILE, height: ICON_TILE }}>
          {leading}
        </View>
      ) : null}
      <View className="min-w-0 flex-1">
        <Text className="text-body-lg" style={{ color: ink }}>
          {title}
        </Text>
        {detail ? <Text className="text-body-md text-muted-foreground">{detail}</Text> : null}
      </View>
      {value ? <Text className="text-body-md text-muted-foreground">{value}</Text> : null}
      {control ?? null}
      {checked ? <Check size={20} color={colors['primary-text']} /> : null}
      {chevron && !destructive ? <ChevronRight size={18} color={colors['muted-foreground']} /> : null}
    </View>
  );

  return (
    <View>
      {divider ? (
        <View
          className="h-px bg-border"
          style={{ marginLeft: hasLeading ? Spacing.md + ICON_TILE + Spacing.sm : Spacing.md }}
        />
      ) : null}
      {tappable ? (
        <Pressable
          onPress={onPress}
          accessibilityRole="button"
          accessibilityLabel={value ? `${title}, ${value}` : title}
          accessibilityHint={accessibilityHint}
          accessibilityState={checked ? { selected: true } : undefined}
          className="active:bg-accent"
        >
          {content}
        </Pressable>
      ) : (
        content
      )}
    </View>
  );
}

/** Props for {@link ListGroup}. */
export interface ListGroupProps {
  /** A short label over the card. */
  header?: string;
  /** A muted note under the card. */
  footer?: string;
  /** `ListRow`s. */
  children: ReactNode;
}

/**
 * The inset grouped list for Settings and other lists of options: a header, one solid `card` of rows split
 * by hairlines that start at the text (never full width), and an optional footer note.
 *
 * @param props - Header, footer and rows.
 * @returns The group.
 * @example
 * <ListGroup header="Appearance">
 *   <ListRow title="Light" checked={theme === 'light'} onPress={pickLight} />
 *   <ListRow title="Dark" checked={theme === 'dark'} onPress={pickDark} />
 * </ListGroup>
 */
export function ListGroup({ header, footer, children }: ListGroupProps): ReactElement {
  const theme = useResolvedTheme();
  const rows: ReactElement<ListRowProps>[] = Children.toArray(children).filter(
    (child: ReactNode): child is ReactElement<ListRowProps> => isValidElement<ListRowProps>(child),
  );
  return (
    <View className="w-full gap-xs">
      {header ? (
        <Text className="px-md text-label-md text-muted-foreground" accessibilityRole="header">
          {header}
        </Text>
      ) : null}
      <View
        className="overflow-hidden rounded-xl bg-card"
        style={theme === 'dark' ? darkSheenSurface([Shadows.dark.sm]) : undefined}
      >
        {rows.map(
          (row: ReactElement<ListRowProps>, index: number): ReactElement => cloneElement(row, { divider: index > 0 }),
        )}
      </View>
      {footer ? <Text className="px-md text-body-md text-muted-foreground">{footer}</Text> : null}
    </View>
  );
}
