import {
  BottomSheetBackdrop,
  type BottomSheetBackdropProps,
  type BottomSheetBackgroundProps,
  BottomSheetModal,
  BottomSheetScrollView,
  type BottomSheetScrollViewMethods,
  BottomSheetTextInput,
  BottomSheetView,
} from '@gorhom/bottom-sheet';
import * as Haptics from 'expo-haptics';
import { type ReactElement, type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BackHandler, Keyboard, type KeyboardEvent, View } from 'react-native';
import { cssInterop } from 'nativewind';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Glass } from '@/components/common/Glass';
import { BorderRadius, Colors, Spacing } from '@/constants/theme';
import { useResolvedTheme } from '@/hooks/useResolvedTheme';

/**
 * The text field for inside a {@link Sheet}: `BottomSheetTextInput`, so the sheet rides on the keyboard, with
 * `className` support like a plain `TextInput`.
 */
export const SheetTextInput: typeof BottomSheetTextInput = BottomSheetTextInput;
cssInterop(SheetTextInput, { className: 'style' });

/** Heights a resizable sheet docks at: about half the screen, and nearly all of it. */
export const SHEET_DETENTS: readonly string[] = ['50%', '92%'];

/** Props for {@link Sheet}. */
export interface SheetProps {
  /** Shown while true; the sheet slides in and out on its own. */
  visible: boolean;
  /** The person dismissed it: a swipe down, a tap on the scrim, or hardware Back. */
  onClose: () => void;
  /**
   * A form or a page of detail is `solid` (`glass-fill-solid` with the glass edge and handle), so fields and
   * paragraphs never sit on a moving backdrop. A short choice stays strong glass. Defaults to `true`.
   */
  solid?: boolean;
  /**
   * `'content'` fits the sheet to its content (capped at the large detent); `'resizable'` docks at medium and
   * large and can be dragged between them. Defaults to `'content'`.
   */
  size?: 'content' | 'resizable';
  /** Wraps the body in a scroll view, for content that can outgrow the screen. */
  scroll?: boolean;
  /** Blocks swipe and scrim dismissal, such as while a request is in flight. */
  locked?: boolean;
  /** Screen-reader name for the sheet. */
  accessibilityLabel?: string;
  /**
   * `'push'` draws over a sheet that is already open and leaves it there, as a confirmation over My code.
   * `'switch'` (the default) closes any open sheet first.
   */
  stack?: 'switch' | 'push';
  children: ReactNode;
}

function SheetBackground({
  style,
  pointerEvents,
  solid,
}: BottomSheetBackgroundProps & { solid: boolean }): ReactElement {
  return (
    <Glass
      variant={solid ? 'solid' : 'strong'}
      rim="lg"
      lift="island"
      radius={BorderRadius['2xl']}
      pointerEvents={pointerEvents}
      style={[style, { borderBottomLeftRadius: 0, borderBottomRightRadius: 0 }]}
    />
  );
}

function SheetHandle(): ReactElement {
  const theme = useResolvedTheme();
  return (
    <View className="items-center pb-xs pt-sm" accessible={false}>
      <View className="h-1 w-10 rounded-full" style={{ backgroundColor: Colors[theme].border }} />
    </View>
  );
}

/**
 * The Ganapps Glass bottom sheet, on `@gorhom/bottom-sheet`'s modal: a grabber, the glass edge (radius `2xl`,
 * `rim-lg`, island lift), a `scrim` behind it, and either a content-fit height or the medium and large detents.
 * The handle drags it 1:1, it can be caught mid-flight, and a light haptic plays when it lands on another detent.
 * Swipe down, a tap on the scrim and hardware Back all close it. Renders through `BottomSheetModalProvider`, so it
 * draws above the screen and the tab bar.
 *
 * The modal mounts only while open or closing, since one mounted at startup (a tab root, the root host) never
 * presents. Text fields inside must be `SheetTextInput`; a scrolling sheet already at full height cannot rise for
 * the keyboard, so its scroll view grows by the keyboard's height and scrolls the field into view.
 *
 * @param props - Visibility, close handler, material, sizing and content.
 * @returns The sheet (nothing is drawn while hidden).
 * @example
 * <Sheet visible={open} onClose={(): void => setOpen(false)} accessibilityLabel="Report event">
 *   <ReportForm />
 * </Sheet>
 */
export function Sheet({
  visible,
  onClose,
  solid = true,
  size = 'content',
  scroll = false,
  locked = false,
  accessibilityLabel,
  stack = 'switch',
  children,
}: SheetProps): ReactElement | null {
  const ref = useRef<BottomSheetModal>(null);
  const insets = useSafeAreaInsets();
  const theme = useResolvedTheme();
  const landed = useRef<number>(-1);
  const resizable: boolean = size === 'resizable';
  const snapPoints = useMemo((): string[] | undefined => (resizable ? [...SHEET_DETENTS] : undefined), [resizable]);

  const [mounted, setMounted] = useState<boolean>(visible);
  if (visible && !mounted) setMounted(true);

  useEffect((): void => {
    if (!mounted) return;
    if (visible) ref.current?.present();
    else ref.current?.dismiss();
  }, [visible, mounted]);

  const scrollRef = useRef<BottomSheetScrollViewMethods>(null);
  const [keyboardHeight, setKeyboardHeight] = useState<number>(0);
  useEffect((): (() => void) | undefined => {
    if (!mounted || !scroll) return undefined;
    const shown = Keyboard.addListener('keyboardDidShow', (event: KeyboardEvent): void => {
      setKeyboardHeight(event.endCoordinates.height);
      requestAnimationFrame((): void => scrollRef.current?.scrollToEnd({ animated: true }));
    });
    const hidden = Keyboard.addListener('keyboardDidHide', (): void => setKeyboardHeight(0));
    return (): void => {
      shown.remove();
      hidden.remove();
    };
  }, [mounted, scroll]);

  useEffect((): (() => void) | undefined => {
    if (!visible) return undefined;
    const subscription = BackHandler.addEventListener('hardwareBackPress', (): boolean => {
      if (!locked) onClose();
      return true;
    });
    return (): void => subscription.remove();
  }, [visible, locked, onClose]);

  const renderBackdrop = useCallback(
    (props: BottomSheetBackdropProps): ReactElement => (
      <BottomSheetBackdrop
        {...props}
        appearsOnIndex={0}
        disappearsOnIndex={-1}
        opacity={1}
        pressBehavior={locked ? 'none' : 'close'}
        style={[props.style, { backgroundColor: Colors[theme].scrim }]}
      />
    ),
    [locked, theme],
  );

  const renderBackground = useCallback(
    (props: BottomSheetBackgroundProps): ReactElement => <SheetBackground {...props} solid={solid} />,
    [solid],
  );

  const body: ReactElement = scroll ? (
    <BottomSheetScrollView
      ref={scrollRef}
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ paddingBottom: insets.bottom + Spacing.md + keyboardHeight }}
    >
      {children}
    </BottomSheetScrollView>
  ) : (
    <BottomSheetView style={{ paddingBottom: insets.bottom + Spacing.md }}>{children}</BottomSheetView>
  );

  if (!mounted) return null;

  return (
    <BottomSheetModal
      ref={ref}
      stackBehavior={stack}
      snapPoints={snapPoints}
      enableDynamicSizing={!resizable}
      topInset={insets.top}
      enablePanDownToClose={!locked}
      keyboardBehavior="interactive"
      keyboardBlurBehavior="restore"
      android_keyboardInputMode="adjustResize"
      backdropComponent={renderBackdrop}
      backgroundComponent={renderBackground}
      handleComponent={SheetHandle}
      accessibilityLabel={accessibilityLabel}
      onChange={(index: number): void => {
        if (index >= 0 && landed.current >= 0 && index !== landed.current) {
          void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        }
        landed.current = index;
      }}
      onDismiss={(): void => {
        landed.current = -1;
        setMounted(false);
        if (visible) onClose();
      }}
    >
      {body}
    </BottomSheetModal>
  );
}
