import { LucideProvider } from 'lucide-react-native';
import { type ReactElement, type ReactNode, useState } from 'react';
import { Controller, type ControllerRenderProps, useFormContext } from 'react-hook-form';
import { type ReturnKeyTypeOptions, TextInput, type TextInputProps, View } from 'react-native';
import { Colors, Shadows } from '@/constants/theme';
import { useResolvedTheme } from '@/hooks/useResolvedTheme';
import { splitShadowLayers } from '@/utils/box-shadow';
import { darkSheenSurface } from '@/utils/glass-recipe';
import { FieldHint } from './FieldHint';
import { Text } from './Text';

interface InputHint {
  message: string;
  title: string;
}

interface InputProps {
  name: string;
  label?: string;
  labelHint?: InputHint;
  helperText?: string;
  placeholder?: string;
  secureTextEntry?: boolean;
  keyboardType?: 'default' | 'email-address' | 'phone-pad' | 'number-pad';
  /** A Lucide icon before the text, such as `<Mail />` on an email field; the field sets its size and color. */
  iconLeft?: ReactNode;
  iconRight?: ReactNode;
  autoCapitalize?: 'none' | 'sentences' | 'words' | 'characters';
  autoCorrect?: boolean;
  editable?: boolean;
  multiline?: boolean;
  numberOfLines?: number;
  maxLength?: number;
  /** Autofill hint, so password managers and one-time-code suggestions can fill the field. */
  autoComplete?: TextInputProps['autoComplete'];
  /** iOS autofill hint; pair it with `autoComplete`. */
  textContentType?: TextInputProps['textContentType'];
  returnKeyType?: ReturnKeyTypeOptions;
  /** Called by the keyboard's return key, for example to focus the next field with `setFocus`. */
  onSubmitEditing?: () => void;
  /** Shows a live `count/maxLength` under the field, right-aligned, such as the bio's 280. Needs `maxLength`. */
  showCount?: boolean;
  /** `code` draws a one-time code: large, centred, widely spaced digits. */
  variant?: 'default' | 'code';
}

/** What a field is showing: focused, in error, or (a choice row) selected. */
export interface FieldLookState {
  focused?: boolean;
  error?: boolean;
  /** A chosen option: a 2dp `primary-text` ring on a `muted` fill instead of the focus ring. */
  selected?: boolean;
}

/** The border class, fill class and shadow of a field. */
export interface FieldLook {
  className: string;
  style: { boxShadow: string; backgroundColor?: string; experimental_backgroundImage?: string };
}

/** Appends an 8-bit alpha to a `#rrggbb` token, for the focus and error halos. */
function withAlpha(hex: string, alpha: number): string {
  return `${hex}${Math.round(alpha * 255)
    .toString(16)
    .padStart(2, '0')}`;
}

/**
 * The field look, for anything drawn like a field: a raised `card` tile with the buttons' bevel
 * (`Shadows.bezel`) and no border. Focus adds a soft `primary` halo, an error a `destructive` one. A selected
 * choice row instead takes a 2dp `primary-text` ring and a `muted` fill, so selection never depends on color
 * alone (its glyph changes too). `Input` uses it, and so do the organizer form's own fields and choice rows.
 *
 * @param theme - The resolved theme.
 * @param state - Focus, error and selection.
 * @returns Classes for the border and fill, and the shadow style.
 * @example
 * const look = fieldLook(theme, { focused, error: Boolean(error) });
 * <View className={`rounded-full border px-md ${look.className}`} style={look.style} />
 */
export function fieldLook(theme: 'light' | 'dark', state: FieldLookState = {}): FieldLook {
  const { focused = false, error = false, selected = false } = state;
  const colors = Colors[theme];
  const bezel: string = Shadows[theme].bezel;
  const halo: string | null = error
    ? `0 0 0 3px ${withAlpha(colors.destructive, 0.28)}`
    : focused
      ? `0 0 0 3px ${withAlpha(colors.primary, 0.28)}`
      : null;
  if (theme === 'dark' && !selected) {
    const drop: string[] = splitShadowLayers(Shadows.dark.glass).filter(
      (layer: string): boolean => !layer.startsWith('inset'),
    );
    return {
      className: 'border-transparent',
      style: darkSheenSurface([...drop, ...(halo === null ? [] : [halo])]),
    };
  }
  if (selected) {
    return {
      className: 'border-transparent bg-muted',
      style: { boxShadow: `inset 0 0 0 2px ${colors['primary-text']}` },
    };
  }
  if (error) {
    return {
      className: 'border-transparent bg-card',
      style: { boxShadow: `${bezel}, 0 0 0 3px ${withAlpha(colors.destructive, 0.28)}` },
    };
  }
  if (focused) {
    return {
      className: 'border-transparent bg-card',
      style: { boxShadow: `${bezel}, 0 0 0 3px ${withAlpha(colors.primary, 0.28)}` },
    };
  }
  return { className: 'border-transparent bg-card', style: { boxShadow: bezel } };
}

/**
 * Form input primitive integrated with react-hook-form.
 *
 * A single-line field is a pill at least 52dp tall, so a field with a trailing icon
 * such as the password toggle matches one without, and it grows with the system text size
 * instead of clipping. The text input fills that height, so a tap anywhere in the field focuses
 * it. The field registers its ref with react-hook-form, so `setFocus(name)` moves the cursor to
 * it (chain fields with `returnKeyType="next"` and `onSubmitEditing`). It is drawn with {@link fieldLook}: a raised bevel
 * tile, with a `primary` halo while focused and a `destructive` one on an error. Multi-line fields keep `rounded-lg`.
 *
 * @param props - Input configuration, editability, autofill and return-key behavior, and optional helper text,
 *   right icon, and label hint slots.
 * @returns A labeled input field with inline validation errors.
 * @example
 * <Input name="email" label="Email" autoComplete="email" returnKeyType="next" onSubmitEditing={(): void => setFocus('password')} />
 */
export function Input({
  name,
  label,
  labelHint,
  helperText,
  placeholder,
  secureTextEntry,
  keyboardType,
  iconLeft,
  iconRight,
  autoCapitalize,
  autoCorrect,
  editable,
  multiline,
  numberOfLines,
  maxLength,
  autoComplete,
  textContentType,
  returnKeyType,
  onSubmitEditing,
  showCount = false,
  variant = 'default',
}: InputProps): ReactElement {
  const { control, formState } = useFormContext();
  const theme = useResolvedTheme();
  const error = formState.errors[name]?.message as string | undefined;
  const [focused, setFocused] = useState<boolean>(false);
  const placeholderTextColor: string = Colors[theme]['muted-foreground'];
  const look: FieldLook = fieldLook(theme, { focused, error: Boolean(error) });
  const isCode: boolean = variant === 'code';
  const shapeClass: string = multiline
    ? 'rounded-lg px-md py-3'
    : `rounded-full ${isCode ? 'min-h-16' : 'min-h-[52px]'} ${iconLeft ? 'px-md' : 'px-lg'}`;
  const textClass: string = multiline
    ? 'min-h-24 text-body-md'
    : isCode
      ? 'self-stretch text-center font-allo-semibold text-headline-md tracking-[8px]'
      : 'self-stretch text-input-md tracking-normal';

  return (
    <Controller
      control={control}
      name={name}
      render={({ field: { value, onChange, ref } }: { field: ControllerRenderProps }): ReactElement => (
        <View className="mb-4">
          {label && (
            <View className="relative mb-2 ml-md flex-row items-center">
              <Text className="text-label-md text-foreground">{label}</Text>
              {labelHint && (
                <View className="absolute right-0 top-0">
                  <FieldHint
                    accessibilityLabel={`${label} requirements`}
                    message={labelHint.message}
                    title={labelHint.title}
                  />
                </View>
              )}
            </View>
          )}
          <View className={`flex-row items-center border ${shapeClass} ${look.className}`} style={look.style}>
            {iconLeft && (
              <View className="mr-sm">
                <LucideProvider color={placeholderTextColor} size={18}>
                  {iconLeft}
                </LucideProvider>
              </View>
            )}
            <TextInput
              ref={ref}
              value={value}
              onChangeText={onChange}
              onFocus={(): void => setFocused(true)}
              onBlur={(): void => setFocused(false)}
              placeholder={placeholder}
              secureTextEntry={secureTextEntry}
              keyboardType={keyboardType}
              autoCapitalize={autoCapitalize}
              autoCorrect={autoCorrect}
              editable={editable}
              accessibilityLabel={label}
              accessibilityHint={helperText}
              multiline={multiline}
              numberOfLines={numberOfLines}
              maxLength={maxLength}
              autoComplete={autoComplete}
              textContentType={textContentType}
              returnKeyType={returnKeyType}
              onSubmitEditing={onSubmitEditing}
              submitBehavior={returnKeyType === 'next' ? 'submit' : undefined}
              textAlignVertical={multiline ? 'top' : 'center'}
              className={`flex-1 text-foreground ${textClass}`}
              placeholderTextColor={placeholderTextColor}
            />
            {iconRight && <View className="ml-2">{iconRight}</View>}
          </View>
          {error || helperText || (showCount && maxLength) ? (
            <View className="mx-md mt-1 flex-row items-start gap-sm">
              <View className="min-w-0 flex-1">
                {error ? <Text className="text-destructive text-body-md">{error}</Text> : null}
                {!error && helperText ? (
                  <Text className="text-label-sm text-muted-foreground">{helperText}</Text>
                ) : null}
              </View>
              {showCount && maxLength ? (
                <Text
                  className="text-label-sm text-muted-foreground"
                  style={{ fontVariant: ['tabular-nums'] }}
                  accessibilityLabel={`${String(value ?? '').length} of ${maxLength} characters`}
                >
                  {`${String(value ?? '').length}/${maxLength}`}
                </Text>
              ) : null}
            </View>
          ) : null}
        </View>
      )}
    />
  );
}
