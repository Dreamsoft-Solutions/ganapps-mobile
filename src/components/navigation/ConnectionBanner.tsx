import { CloudOff, WifiOff } from 'lucide-react-native';
import { type ReactElement, useEffect } from 'react';
import { AccessibilityInfo } from 'react-native';
import { Glass } from '@/components/common/Glass';
import { Text } from '@/components/common/Text';
import { BorderRadius, Colors } from '@/constants/theme';
import { useResolvedTheme } from '@/hooks/useResolvedTheme';
import { type ConnectionStatus, selectConnectionStatus, useConnectionStore } from '@/store/connection.store';

/** What the banner says for each status other than `'online'`. */
export const CONNECTION_BANNER_COPY: Record<Exclude<ConnectionStatus, 'online'>, string> = {
  offline: "You're offline. Likes, saves and check-ins will sync when you reconnect.",
  unstable: 'Connection is unstable. Some actions may be delayed.',
};

/**
 * A strip floating just above the tab bar island that says when the app is offline or its connection is unstable.
 * It is solid with the glass rim rather than blurred glass, since its copy is two sentences.
 *
 * Only likes, saves and check-ins wait for the connection to come back, so the offline copy
 * names them rather than promising that every action syncs. VoiceOver and TalkBack announce
 * the message when it first appears or changes.
 *
 * @returns The banner, or `null` while the connection is fine.
 */
export function ConnectionBanner(): ReactElement | null {
  const status: ConnectionStatus = useConnectionStore(selectConnectionStatus);
  const theme = useResolvedTheme();

  useEffect((): void => {
    if (status !== 'online') AccessibilityInfo.announceForAccessibility(CONNECTION_BANNER_COPY[status]);
  }, [status]);

  if (status === 'online') return null;

  const Icon = status === 'offline' ? WifiOff : CloudOff;
  return (
    <Glass
      testID="connection-banner"
      variant="solid"
      rim="md"
      radius={BorderRadius.xl}
      className="w-full flex-row items-center gap-xs px-md py-xs"
      style={{ maxWidth: 358 }}
      accessibilityRole="text"
    >
      <Icon size={16} color={Colors[theme]['on-glass-muted']} />
      <Text className="flex-1 text-body-md text-foreground">{CONNECTION_BANNER_COPY[status]}</Text>
    </Glass>
  );
}
