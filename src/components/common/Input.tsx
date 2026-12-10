import { type ReactElement, type ReactNode, useState } from 'react';
import { Controller, type ControllerRenderProps, useFormContext } from 'react-hook-form';
import { type ReturnKeyTypeOptions, TextInput, type TextInputProps, View } from 'react-native';
import { Colors, Shadows } from '@/constants/theme';
import { useResolvedTheme } from '@/hooks/useResolvedTheme';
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

/** What a carved field is showing: focused, in error, or (a choice row) selected. */
export interface CarvedFieldState {
  focused?: boolean;
  error?: boolean;
  /** A chosen option: a 2dp `primary-text` ring on a `muted` fill instead of the focus ring. */
  selected?: boolean;
}

/** The border class, fill class and recessed shadow of a carved field. */
export interface CarvedFieldLook {
  className: string;
  style: { boxShadow: string };
}

/**
 * The sign-in field look, for anything drawn like a field: recessed into `card` (`Shadows.well`) with an
 * `input` border, plus a 1dp inset ring in `ring` while focused or `destructive` on an error. A selected choice
 * row instead takes a 2dp `primary-text` ring and a `muted` fill, so selection never depends on color alone
 * (its glyph changes too). `Input` uses it, and so do the organizer form's own fields and choice rows.
 *
 * @param theme - The resolved theme.
 * @param state - Focus, error and selection.
 * @returns Classes for the border and fill, and the shadow style.
 * @example
 * const look = carvedField(theme, { focused, error: Boolean(error) });
 * <View className={`rounded-lg border px-md ${look.className}`} style={look.style} />
 */
export function carvedField(theme: 'light' | 'dark', state: CarvedFieldState = {}): CarvedFieldLook {
  const { focused = false, error = false, selected = false } = state;
  const well: string = Shadows[theme].well;
  if (error) {
    return {
      className: `border-destructive ${selected ? 'bg-muted' : 'bg-card'}`,
      style: { boxShadow: `${well}, inset 0 0 0 1px ${Colors[theme].destructive}` },
    };
  }
  if (selected) {
    return {
      className: 'border-transparent bg-muted',
      style: { boxShadow: `inset 0 0 0 2px ${Colors[theme]['primary-text']}` },
    };
  }
  if (focused) {
    return { className: 'border-ring bg-card', style: { boxShadow: `${well}, inset 0 0 0 1px ${Colors[theme].ring}` } };
  }
  return { className: 'border-input bg-card', style: { boxShadow: well } };
}

/**
 * Form input primitive integrated with react-hook-form.
 *
 * A single-line field is at least 48dp tall (`min-h-touch`), so a field with a trailing icon
 * such as the password toggle matches one without, and it grows with the system text size
 * instead of clipping. The text input fills that height, so a tap anywhere in the field focuses
 * it. The field registers its ref with react-hook-form, so `setFocus(name)` moves the cursor to
 * it (chain fields with `returnKeyType="next"` and `onSubmitEditing`). The field is recessed (`Shadows.well`); focus or an error adds
 * a 1dp inset ring in `ring` or `destructive` on top of the matching border.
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
  const look: CarvedFieldLook = carvedField(theme, { focused, error: Boolean(error) });
  const isCode: boolean = variant === 'code';
  const heightClass: string = multiline ? 'py-3' : isCode ? 'min-h-16' : 'min-h-touch';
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
            <View className="relative mb-2 flex-row items-center">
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
          <View
            className={`flex-row items-center rounded-lg border px-md ${heightClass} ${look.className}`}
            style={look.style}
          >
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
            <View className="mt-1 flex-row items-start gap-sm">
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
