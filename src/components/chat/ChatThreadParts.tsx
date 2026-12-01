import * as Haptics from 'expo-haptics';
import { AlertCircle, ArrowLeft, ChevronRight, ImagePlus, Lock, Send } from 'lucide-react-native';
import { type ReactElement, type ReactNode, useEffect, useRef, useState } from 'react';
import {
  type AccessibilityActionEvent,
  ActivityIndicator,
  BackHandler,
  Keyboard,
  type LayoutChangeEvent,
  Pressable,
  StyleSheet,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import Animated, { Easing, FadeIn, FadeOut, Keyframe } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ChatImageBubble, ChatImageViewer } from '@/components/chat/ChatImage';
import { Avatar } from '@/components/common/Avatar';
import { Capsule } from '@/components/common/Capsule';
import { Button } from '@/components/common/Button';
import { Glass } from '@/components/common/Glass';
import { PressableScale } from '@/components/common/PressableScale';
import { Text } from '@/components/common/Text';
import { Colors, Shadows, Spacing } from '@/constants/theme';
import { useResolvedTheme } from '@/hooks/useResolvedTheme';
import type { ChatImageDraft, ChatMessage, ReactionSummary, ReactionType } from '@/types/chat.types';
import type { ChatMessageRun } from '@/utils/chat-runs';
import { CHAT_REACTION_OPTIONS, getReactionAccessibilityLabel } from '@/utils/chat-engagement';
import { ChatImagePreview } from './ChatImage';
import { useChatKeyboardVisible } from './useChatKeyboardVisible';

/** Height of the floating header row: one 48dp control plus its padding. */
const HEADER_ROW: number = Spacing.touch + Spacing.xs;

/**
 * How far a thread's list must clear under the floating header, from the top of the screen.
 *
 * @returns The clearance in dp, safe-area inset included.
 */
export function useChatHeaderClearance(): number {
  const insets = useSafeAreaInsets();
  return insets.top + Spacing.xs + HEADER_ROW + Spacing.sm;
}

/** Strong ease-out, for things that grow from where they were pressed. */
const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1);

/** Popovers grow from 90% at their anchored corner; nothing grows from zero. */
const POPOVER_ENTER = new Keyframe({
  0: { opacity: 0, transform: [{ scale: 0.9 }] },
  100: { opacity: 1, transform: [{ scale: 1 }], easing: EASE_OUT },
}).duration(180);

/** Inner and outer bubble corner radii. Inside a run the corners on the sender's side tighten. */
const BUBBLE_RADIUS = 22;
const BUBBLE_RADIUS_JOINED = 6;

/** Height of one row in the message menu. */
const MENU_ROW: number = Spacing.touch;
const MENU_WIDTH = 232;
const TRAY_CHOICE: number = Spacing.touch - Spacing.base;

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), Math.max(min, max));
}

function formatMessageTime(sentAt: string): string {
  const date: Date = new Date(sentAt);
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

/** Props for {@link ChatThreadHeader}. */
export interface ChatThreadHeaderProps {
  title: string;
  subtitle?: string;
  /** The event photo or the friend's picture. */
  avatarSrc?: string | null;
  onBack: () => void;
  backHint: string;
  /** Opens the event or the friend's profile; omit to show the title without a link. */
  onOpenSubject?: () => void;
  subjectHint?: string;
  /** Shows a quiet spinner in place of the chevron, such as while the read position saves. */
  busy?: boolean;
  busyLabel?: string;
}

/**
 * The thread header: Back as a regular-glass circle and the conversation as a strong-glass pill (avatar,
 * title, subtitle, chevron) that opens the event or the friend. Both float over the thread, and a fade
 * from `background` keeps messages from showing through behind them.
 *
 * @param props - Title, subtitle, avatar, navigation handlers and busy state.
 * @returns The floating header.
 * @example
 * <ChatThreadHeader title="Bea Santos" subtitle="@bea" onBack={back} backHint="Returns to Chats" onOpenSubject={open} />
 */
export function ChatThreadHeader({
  title,
  subtitle,
  avatarSrc,
  onBack,
  backHint,
  onOpenSubject,
  subjectHint,
  busy = false,
  busyLabel,
}: ChatThreadHeaderProps): ReactElement {
  const insets = useSafeAreaInsets();
  const theme = useResolvedTheme();
  const muted: string = Colors[theme]['on-glass-muted'];
  const pill: ReactElement = (
    <Glass
      variant="strong"
      rim="md"
      className="min-h-touch flex-row items-center gap-xs px-xs"
      style={{ paddingVertical: Spacing.base }}
    >
      <Avatar src={avatarSrc} name={title} size="xs" />
      <View className="min-w-0 flex-1">
        <Text className="font-allo-semibold text-label-md" numberOfLines={1} accessibilityRole="header">
          {title}
        </Text>
        {subtitle ? (
          <Text className="text-label-sm text-muted-foreground" numberOfLines={1}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      {busy ? (
        <ActivityIndicator size="small" color={muted} accessibilityLabel={busyLabel} />
      ) : onOpenSubject ? (
        <ChevronRight size={16} color={muted} />
      ) : null}
    </Glass>
  );

  return (
    <View className="absolute inset-x-0 top-0 z-10" pointerEvents="box-none">
      <View
        pointerEvents="none"
        style={[
          styles.headerFade,
          {
            experimental_backgroundImage: `linear-gradient(180deg, ${Colors[theme].background} 55%, transparent 100%)`,
          },
        ]}
      />
      <View
        className="flex-row items-center gap-xs px-sm"
        style={{ paddingTop: insets.top + Spacing.xs }}
        pointerEvents="box-none"
      >
        <PressableScale
          scaleTo={0.94}
          onPress={onBack}
          accessibilityRole="button"
          accessibilityLabel="Go back"
          accessibilityHint={backHint}
        >
          <Glass variant="regular" rim="md" className="h-touch w-touch items-center justify-center">
            <ArrowLeft size={20} color={Colors[theme].foreground} />
          </Glass>
        </PressableScale>
        {onOpenSubject ? (
          <PressableScale
            className="flex-1"
            onPress={onOpenSubject}
            accessibilityRole="button"
            accessibilityLabel={subtitle ? `${title}, ${subtitle}` : title}
            accessibilityHint={subjectHint}
          >
            {pill}
          </PressableScale>
        ) : (
          <View className="flex-1">{pill}</View>
        )}
      </View>
    </View>
  );
}

/**
 * A quiet `warning` pill that floats under the header while the chat socket reconnects.
 *
 * @param props - The pill's words.
 * @returns The pill.
 */
export function ChatReconnectingPill({ label }: { label: string }): ReactElement {
  const top: number = useChatHeaderClearance();
  return (
    <View pointerEvents="none" className="absolute inset-x-0 z-10 items-center" style={{ top }}>
      <Animated.View
        entering={FadeIn.duration(150)}
        exiting={FadeOut.duration(100)}
        className="rounded-full bg-warning px-sm py-base"
        accessibilityLiveRegion="polite"
      >
        <Text className="text-label-md text-warning-foreground">{label}</Text>
      </Animated.View>
    </View>
  );
}

/** Where a bubble was on screen when it was pressed, for the focus menu. */
export interface BubbleAnchor {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Image load state the thread keeps per message. */
export interface ChatImageLoadState {
  refreshRequested: boolean;
  loadFailed: boolean;
  reloadToken: number;
}

/** Props for {@link ChatMessageItem}. */
export interface ChatMessageItemProps {
  message: ChatMessage;
  isMine: boolean;
  run: ChatMessageRun;
  /** Event Chat names other senders at the top of their run; Direct Chat does not. */
  showSender: boolean;
  /** Shows the run's time under its last message. */
  showTime: boolean;
  /** Direct Chat's Seen on the latest outgoing message. */
  seen?: boolean;
  imageLoadState: ChatImageLoadState;
  onImageLoadError: (messageId: string, error: string) => void;
  onRetryImageLoad: (messageId: string) => void;
  /** Whether reaction pills take taps. */
  canReact: boolean;
  isReactionPending: boolean;
  onReact: (message: ChatMessage, reaction: ReactionType | null) => void;
  /** Long press: the thread opens the focus menu over this bubble. Omit when the message has no menu. */
  onOpenMenu?: (message: ChatMessage, anchor: BubbleAnchor, bubble: ReactElement) => void;
}

function bubbleCorners(isMine: boolean, run: ChatMessageRun): Record<string, number> {
  const opening: number = run.firstOfRun ? BUBBLE_RADIUS : BUBBLE_RADIUS_JOINED;
  const closing: number = run.lastOfRun ? BUBBLE_RADIUS : BUBBLE_RADIUS_JOINED;
  return isMine
    ? {
        borderTopLeftRadius: BUBBLE_RADIUS,
        borderBottomLeftRadius: BUBBLE_RADIUS,
        borderTopRightRadius: opening,
        borderBottomRightRadius: closing,
      }
    : {
        borderTopLeftRadius: opening,
        borderBottomLeftRadius: closing,
        borderTopRightRadius: BUBBLE_RADIUS,
        borderBottomRightRadius: BUBBLE_RADIUS,
      };
}

function getMessageCopy(message: ChatMessage): string {
  if (message.type === 'IMAGE') return 'Photo';
  if (message.type === 'UNSENT') return 'Message unsent';
  return message.content ?? '';
}

/**
 * One message in a thread: the sender row at the top of an Event Chat run, the solid bubble (own on
 * `primary`, others on `card` with a small shadow, unsent as an outline), the reactions people used as pills,
 * and the run's time under its last message. Long press lifts the bubble into the focus menu; screen readers
 * get the same menu as a custom action.
 *
 * @param props - The message, its run, display flags, image state and handlers.
 * @returns The message row.
 */
export function ChatMessageItem({
  message,
  isMine,
  run,
  showSender,
  showTime,
  seen = false,
  imageLoadState,
  onImageLoadError,
  onRetryImageLoad,
  canReact,
  isReactionPending,
  onReact,
  onOpenMenu,
}: ChatMessageItemProps): ReactElement {
  const theme = useResolvedTheme();
  const ref = useRef<View>(null);
  const [photoOpen, setPhotoOpen] = useState<boolean>(false);
  const isUnsent: boolean = message.type === 'UNSENT';
  const media: NonNullable<ChatMessage['media']> | null = message.type === 'IMAGE' ? (message.media ?? null) : null;
  const senderLabel: string = isMine ? 'you' : message.senderUsername;
  const copy: string = getMessageCopy(message);
  const summary: ReactionSummary | null = isUnsent ? null : (message.reactionSummary ?? null);

  const bubble: ReactElement = (
    <View
      style={{
        paddingHorizontal: media ? Spacing.base : Spacing.md,
        paddingVertical: media ? Spacing.base : 10,
        backgroundColor: isUnsent ? 'transparent' : isMine ? Colors[theme].primary : Colors[theme].card,
        borderWidth: isUnsent ? 1 : 0,
        borderColor: Colors[theme].border,
        boxShadow: isMine || isUnsent ? undefined : Shadows[theme].sm,
        ...bubbleCorners(isMine, run),
      }}
    >
      {media ? (
        <ChatImageBubble
          media={media}
          senderUsername={senderLabel}
          reloadToken={imageLoadState.reloadToken}
          loadFailed={imageLoadState.loadFailed}
          onLoadError={(error: string): void => onImageLoadError(message.id, error)}
          onRetry={(): void => onRetryImageLoad(message.id)}
        />
      ) : isUnsent ? (
        <Text className="text-body-md italic text-muted-foreground">{copy}</Text>
      ) : (
        <Text className={`text-body-lg ${isMine ? 'text-primary-foreground' : 'text-foreground'}`}>{copy}</Text>
      )}
    </View>
  );

  const openMenu = (): void => {
    if (!onOpenMenu) return;
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    const measure = (): void =>
      ref.current?.measureInWindow((x: number, y: number, width: number, height: number): void => {
        if (width > 0) onOpenMenu(message, { x, y, width, height }, bubble);
      });
    if (!Keyboard.isVisible()) {
      measure();
      return;
    }
    // The thread grows back once the keyboard closes, so measure the bubble where it lands.
    const hidden = Keyboard.addListener('keyboardDidHide', (): void => {
      hidden.remove();
      measure();
    });
    Keyboard.dismiss();
  };

  const label: string = media
    ? `Photo sent by ${senderLabel}, ${media.width} by ${media.height} pixels`
    : `${copy}, from ${senderLabel}`;

  return (
    <View className="px-md" style={{ marginTop: run.firstOfRun ? Spacing.md : 3 }}>
      {showSender && run.firstOfRun ? (
        <View className="mb-xs flex-row items-center gap-xs">
          <Avatar src={message.senderDisplayPicture} name={message.senderUsername} size="xs" />
          <Text className="min-w-0 shrink font-allo-semibold text-label-md" numberOfLines={1}>
            {message.senderUsername}
          </Text>
          <Text className="text-label-sm text-muted-foreground">{formatMessageTime(message.sentAt)}</Text>
        </View>
      ) : null}
      <View style={{ alignItems: isMine ? 'flex-end' : 'flex-start' }}>
        <Pressable
          ref={ref}
          delayLongPress={300}
          onLongPress={onOpenMenu ? openMenu : undefined}
          onPress={media ? (): void => setPhotoOpen(true) : undefined}
          accessibilityRole={media || onOpenMenu ? 'button' : 'text'}
          accessibilityLabel={label}
          accessibilityHint={onOpenMenu ? 'Long press to react or for more actions' : undefined}
          accessibilityActions={onOpenMenu ? [{ name: 'longpress', label: 'React or more actions' }] : undefined}
          onAccessibilityAction={(event: AccessibilityActionEvent): void => {
            if (event.nativeEvent.actionName === 'longpress') openMenu();
          }}
          style={{ maxWidth: '82%' }}
        >
          {bubble}
        </Pressable>
        {media ? (
          <ChatImageViewer
            visible={photoOpen}
            media={media}
            senderUsername={senderLabel}
            reloadToken={imageLoadState.reloadToken}
            loadFailed={imageLoadState.loadFailed}
            onLoadError={(error: string): void => onImageLoadError(message.id, error)}
            onRetry={(): void => onRetryImageLoad(message.id)}
            onClose={(): void => setPhotoOpen(false)}
          />
        ) : null}
        <ChatReactionPills
          summary={summary}
          canReact={canReact}
          isPending={isReactionPending}
          onSelect={(reaction: ReactionType | null): void => onReact(message, reaction)}
        />
        {showTime && run.lastOfRun ? (
          <Text className="mt-base text-label-sm text-muted-foreground">
            {formatMessageTime(message.sentAt)}
            {seen ? ' · Seen' : ''}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

/**
 * The reactions people used on a message, as glyph-and-count pills under the bubble (yours outlined in
 * `primary-text`). Tapping yours removes it; tapping another switches to it. Nothing shows when nobody reacted.
 *
 * @param props - The server aggregate, whether taps count, and the selection handler.
 * @returns The pills, or `null`.
 */
export function ChatReactionPills({
  summary,
  canReact,
  isPending,
  onSelect,
}: {
  summary: ReactionSummary | null;
  canReact: boolean;
  isPending: boolean;
  onSelect: (reaction: ReactionType | null) => void;
}): ReactElement | null {
  const used = CHAT_REACTION_OPTIONS.map((option) => ({
    option,
    count: summary?.counts.find((entry) => entry.type === option.value)?.count ?? 0,
  })).filter((entry): boolean => entry.count > 0);
  if (used.length === 0) return null;

  return (
    <View className="mt-base flex-row flex-wrap gap-base" accessibilityRole="toolbar" accessibilityLabel="Reactions">
      {used.map(({ option, count }) => {
        const yours: boolean = summary?.myReaction === option.value;
        return (
          <Pressable
            key={option.value}
            disabled={!canReact || isPending}
            onPress={(): void => {
              void Haptics.selectionAsync();
              onSelect(yours ? null : option.value);
            }}
            hitSlop={Spacing.xs}
            accessibilityRole="button"
            accessibilityLabel={`${getReactionAccessibilityLabel(option.value, yours)}, ${count}`}
            accessibilityState={{ selected: yours, disabled: !canReact || isPending, busy: isPending }}
            className={`flex-row items-center gap-base rounded-full px-xs ${yours ? 'border border-primary-text bg-card' : 'bg-muted'}`}
            style={{ height: Spacing.xl - Spacing.base }}
          >
            <Text accessible={false} className="text-label-md">
              {option.glyph}
            </Text>
            <Text className="text-label-sm text-muted-foreground">{count > 99 ? '99+' : String(count)}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** One row of the message menu. */
export interface MessageMenuAction {
  label: string;
  icon: typeof AlertCircle;
  destructive?: boolean;
  onPress: () => void;
}

/** Props for {@link MessageFocusMenu}. */
export interface MessageFocusMenuProps {
  anchor: BubbleAnchor;
  isMine: boolean;
  /** A copy of the pressed bubble, drawn above the dim at the bubble's place. */
  bubble: ReactNode;
  /** The reaction tray, or `null` when the viewer cannot react. */
  reactions: {
    mine: ReactionType | null;
    isPending: boolean;
    onSelect: (reaction: ReactionType | null) => void;
  } | null;
  actions: readonly MessageMenuAction[];
  onClose: () => void;
}

/**
 * The long-press focus, after iMessage: the thread dims behind `scrim`, the pressed bubble stays lit at its
 * place, the five reactions grow from its side above it, and the actions (destructive last) sit under it, or
 * above it when there is no room below. Both grow from the bubble's corner over 180ms. Tapping the dim
 * closes it.
 *
 * @param props - The anchor, the bubble copy, the reaction tray and the actions.
 * @returns The overlay, to render last in the thread.
 */
export function MessageFocusMenu({
  anchor,
  isMine,
  bubble,
  reactions,
  actions,
  onClose,
}: MessageFocusMenuProps): ReactElement {
  const theme = useResolvedTheme();
  const insets = useSafeAreaInsets();
  const { height: windowHeight } = useWindowDimensions();
  const trayHeight: number = TRAY_CHOICE + Spacing.xs;
  const menuHeight: number = actions.length * MENU_ROW + Spacing.xs;
  const roomBelow: number = windowHeight - insets.bottom - Spacing.md - (anchor.y + anchor.height + Spacing.xs);
  const menuBelow: boolean = actions.length === 0 || roomBelow >= menuHeight;
  // A tall or half-hidden bubble can push either piece off screen, so both stay between the safe edges.
  const highest: number = insets.top + Spacing.sm;
  const lowest: number = windowHeight - insets.bottom - Spacing.md - menuHeight;
  const menuTop: number = clamp(
    menuBelow ? anchor.y + anchor.height + Spacing.xs : anchor.y - Spacing.xs - menuHeight,
    highest + trayHeight + Spacing.xs,
    lowest,
  );
  const trayTop: number = Math.max(highest, (menuBelow ? anchor.y : menuTop) - trayHeight - Spacing.xs);

  useEffect((): (() => void) => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', (): boolean => {
      onClose();
      return true;
    });
    return (): void => subscription.remove();
  }, [onClose]);
  const side = isMine ? { right: Spacing.md } : { left: Spacing.md };

  return (
    <View style={[StyleSheet.absoluteFill, styles.overlay]} pointerEvents="box-none">
      <Animated.View
        entering={FadeIn.duration(150)}
        exiting={FadeOut.duration(120)}
        style={[StyleSheet.absoluteFill, { backgroundColor: Colors[theme].scrim }]}
      >
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="Close message menu"
        />
      </Animated.View>
      <View
        pointerEvents="none"
        importantForAccessibility="no-hide-descendants"
        accessibilityElementsHidden
        style={{ position: 'absolute', left: anchor.x, top: anchor.y, width: anchor.width, height: anchor.height }}
      >
        {bubble}
      </View>
      {reactions ? (
        <Animated.View
          entering={POPOVER_ENTER}
          exiting={FadeOut.duration(100)}
          style={{
            position: 'absolute',
            top: trayTop,
            ...side,
            transformOrigin: isMine ? 'right bottom' : 'left bottom',
          }}
        >
          <View
            className="flex-row items-center rounded-full bg-popover p-base"
            style={{ boxShadow: Shadows[theme].md, gap: 2 }}
            accessibilityRole="toolbar"
            accessibilityLabel="Reactions"
          >
            {CHAT_REACTION_OPTIONS.map((option) => {
              const selected: boolean = reactions.mine === option.value;
              return (
                <PressableScale
                  key={option.value}
                  scaleTo={0.9}
                  disabled={reactions.isPending}
                  onPress={(): void => {
                    void Haptics.selectionAsync();
                    reactions.onSelect(selected ? null : option.value);
                    onClose();
                  }}
                  accessibilityRole="button"
                  accessibilityLabel={getReactionAccessibilityLabel(option.value, selected)}
                  accessibilityState={{ selected, disabled: reactions.isPending }}
                >
                  {selected ? (
                    <Capsule
                      tone="primary"
                      className="items-center justify-center"
                      style={{ width: TRAY_CHOICE, height: TRAY_CHOICE }}
                    >
                      <Text accessible={false} style={styles.trayGlyph}>
                        {option.glyph}
                      </Text>
                    </Capsule>
                  ) : (
                    <View className="items-center justify-center" style={{ width: TRAY_CHOICE, height: TRAY_CHOICE }}>
                      <Text accessible={false} style={styles.trayGlyph}>
                        {option.glyph}
                      </Text>
                    </View>
                  )}
                </PressableScale>
              );
            })}
          </View>
        </Animated.View>
      ) : null}
      {actions.length > 0 ? (
        <Animated.View
          entering={POPOVER_ENTER}
          exiting={FadeOut.duration(100)}
          style={{
            position: 'absolute',
            top: menuTop,
            ...side,
            width: MENU_WIDTH,
            transformOrigin: isMine ? 'right top' : 'left top',
          }}
        >
          <View
            className="overflow-hidden rounded-xl bg-popover"
            style={{ boxShadow: Shadows[theme].md, paddingVertical: Spacing.base }}
            accessibilityRole="menu"
          >
            {actions.map((action: MessageMenuAction, index: number) => {
              const ink: string = action.destructive ? Colors[theme].destructive : Colors[theme].foreground;
              const Icon = action.icon;
              return (
                <View key={action.label}>
                  {index > 0 ? <View className="ml-md h-px bg-border" /> : null}
                  <Pressable
                    onPress={(): void => {
                      onClose();
                      action.onPress();
                    }}
                    accessibilityRole="menuitem"
                    className="flex-row items-center justify-between gap-sm px-md active:bg-muted"
                    style={{ minHeight: MENU_ROW }}
                  >
                    <Text className="shrink text-body-lg" style={{ color: ink }}>
                      {action.label}
                    </Text>
                    <Icon size={20} color={ink} />
                  </Pressable>
                </View>
              );
            })}
          </View>
        </Animated.View>
      ) : null}
    </View>
  );
}

/**
 * Floats the composer, or the notice that replaces it, over the bottom of the thread and reports its height
 * so the list can clear it. It sits on the island inset, and on the keyboard while one is open.
 *
 * @param props - The composer and the height callback.
 * @returns The dock.
 */
export function ChatComposerDock({
  children,
  onHeight,
}: {
  children: ReactNode;
  onHeight: (height: number) => void;
}): ReactElement {
  const insets = useSafeAreaInsets();
  const keyboard: boolean = useChatKeyboardVisible();
  return (
    <View
      pointerEvents="box-none"
      className="absolute inset-x-0 bottom-0 gap-xs px-sm"
      style={{ paddingBottom: keyboard ? Spacing.xs : insets.bottom + Spacing['island-inset'] }}
      onLayout={(event: LayoutChangeEvent): void => onHeight(event.nativeEvent.layout.height)}
    >
      {children}
    </View>
  );
}

/** Props for {@link ChatComposer}. */
export interface ChatComposerProps {
  testID: string;
  text: string;
  onChangeText: (text: string) => void;
  /** Screen-reader hint for the field, with the character limit. */
  inputHint: string;
  maxLength: number;
  imageDraft: ChatImageDraft | null;
  isPreparingImage: boolean;
  isSending: boolean;
  sendDisabled: boolean;
  onPickImage: () => void;
  onRemoveImage: () => void;
  onSend: () => void;
}

/**
 * The composer as three floating pieces on the island lift: Add image (regular glass, hidden while text is
 * typed, since a photo sends on its own), the field (strong glass), and Send (the `tint` layer once there is
 * something to send). A chosen photo previews above them.
 *
 * @param props - Draft text, image draft, busy states and handlers.
 * @returns The composer.
 */
export function ChatComposer({
  testID,
  text,
  onChangeText,
  inputHint,
  maxLength,
  imageDraft,
  isPreparingImage,
  isSending,
  sendDisabled,
  onPickImage,
  onRemoveImage,
  onSend,
}: ChatComposerProps): ReactElement {
  const theme = useResolvedTheme();
  const colors = Colors[theme];
  const canSend: boolean = !sendDisabled;
  const size: number = Spacing.touch + Spacing.base;

  return (
    <View testID={testID}>
      {imageDraft ? <ChatImagePreview draft={imageDraft} onRemove={onRemoveImage} /> : null}
      <View className="flex-row items-end gap-xs">
        {text.length === 0 ? (
          <PressableScale
            scaleTo={0.94}
            disabled={isSending || imageDraft !== null || isPreparingImage}
            onPress={onPickImage}
            accessibilityRole="button"
            accessibilityLabel="Add image"
            accessibilityHint="Opens the existing photo library to select one image"
            accessibilityState={{
              disabled: isSending || imageDraft !== null || isPreparingImage,
              busy: isPreparingImage,
            }}
          >
            <Glass
              variant="regular"
              lift="island"
              rim="lg"
              className="items-center justify-center"
              style={{ width: size, height: size, opacity: imageDraft !== null ? 0.5 : 1 }}
            >
              {isPreparingImage ? (
                <ActivityIndicator color={colors.foreground} accessibilityLabel="Preparing photo" />
              ) : (
                <ImagePlus size={22} color={colors.foreground} />
              )}
            </Glass>
          </PressableScale>
        ) : null}
        <Glass
          variant="strong"
          lift="island"
          rim="lg"
          radius={size / 2}
          className="flex-1 justify-center px-md"
          style={{ minHeight: size }}
        >
          <TextInput
            value={text}
            onChangeText={onChangeText}
            editable={!isSending}
            multiline
            maxLength={maxLength}
            textAlignVertical="center"
            placeholder={imageDraft ? 'Photo ready to send' : 'Write a message'}
            placeholderTextColor={colors['on-glass-muted']}
            accessibilityLabel="Message"
            accessibilityHint={inputHint}
            className="py-sm text-body-lg text-foreground"
            style={{ maxHeight: 120 }}
          />
        </Glass>
        <PressableScale
          scaleTo={0.94}
          disabled={!canSend}
          onPress={(): void => {
            void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
            onSend();
          }}
          accessibilityRole="button"
          accessibilityLabel={imageDraft ? 'Send image' : 'Send message'}
          accessibilityHint={imageDraft ? 'Sends the selected image as a separate chat message' : undefined}
          accessibilityState={{ disabled: !canSend, busy: isSending }}
        >
          <Glass
            variant={canSend ? 'tint' : 'regular'}
            lift="island"
            rim="lg"
            className="items-center justify-center"
            style={{ width: size, height: size }}
          >
            {isSending ? (
              <ActivityIndicator color={colors['primary-foreground']} />
            ) : (
              <Send size={20} color={canSend ? colors['primary-foreground'] : colors['on-glass-muted']} />
            )}
          </Glass>
        </PressableScale>
      </View>
    </View>
  );
}

/**
 * The notice that takes the composer's place when the viewer can read but not send, in the composer's
 * island so the bottom of the thread keeps its shape.
 *
 * @param props - The reason, in words.
 * @returns The notice.
 */
export function ChatReadOnlyNotice({ message }: { message: string }): ReactElement {
  const theme = useResolvedTheme();
  return (
    <Glass
      variant="strong"
      lift="island"
      rim="lg"
      radius={Spacing.touch / 2 + Spacing.base}
      className="flex-row items-center gap-sm px-md py-sm"
    >
      <Lock size={18} color={Colors[theme]['on-glass-muted']} />
      <Text
        className="flex-1 text-body-md text-muted-foreground"
        accessibilityRole="text"
        accessibilityLiveRegion="polite"
      >
        {message}
      </Text>
    </Glass>
  );
}

/**
 * A send that failed, as a solid error notice above the composer: what did not send, then Discard and
 * Retry. Retry hides when the viewer can no longer send.
 *
 * @param props - The draft text and its handlers.
 * @returns The notice.
 */
export function ChatFailedDraftNotice({
  content,
  canRetry,
  onRetry,
  onDiscard,
}: {
  content: string;
  canRetry: boolean;
  onRetry: () => void;
  onDiscard: () => void;
}): ReactElement {
  const theme = useResolvedTheme();
  return (
    <Animated.View
      entering={FadeIn.duration(150)}
      exiting={FadeOut.duration(100)}
      className="flex-row items-center gap-sm rounded-xl border border-border bg-card py-xs pl-sm pr-xs"
      style={{ boxShadow: Shadows[theme].md }}
      accessibilityLiveRegion="polite"
    >
      <AlertCircle size={20} color={Colors[theme].destructive} />
      <View className="min-w-0 flex-1">
        <Text className="font-allo-semibold text-label-md text-destructive">Message not sent</Text>
        <Text className="text-body-md text-muted-foreground" numberOfLines={1}>
          {content}
        </Text>
      </View>
      <Button size="sm" variant="ghost" onPress={onDiscard} accessibilityHint="Removes the unsent message">
        Discard
      </Button>
      {canRetry ? (
        <Button size="sm" onPress={onRetry} accessibilityHint="Sends the message again">
          Retry
        </Button>
      ) : null}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  headerFade: { position: 'absolute', top: 0, left: 0, right: 0, bottom: -Spacing.lg },
  overlay: { zIndex: 40 },
  trayGlyph: { fontSize: 22, lineHeight: 28 },
});
