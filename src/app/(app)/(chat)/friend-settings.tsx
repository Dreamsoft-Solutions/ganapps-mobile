import { useRouter } from 'expo-router';
import { Activity, CalendarCheck } from 'lucide-react-native';
import type { ReactElement } from 'react';
import { ScrollView, Switch, View } from 'react-native';
import type { FriendSettingsUpdate } from '@/api/endpoints/friends';
import { ErrorView } from '@/components/common/Error';
import { ListGroup, ListRow } from '@/components/common/ListGroup';
import { Loading } from '@/components/common/Loading';
import { Text } from '@/components/common/Text';
import { ScreenHeader } from '@/components/navigation/ScreenHeader';
import { Colors } from '@/constants/theme';
import { useUpdateFriendSettingsMutation } from '@/hooks/mutations/useFriendsMutation';
import { useFriendSettingsQuery } from '@/hooks/queries/useFriendsQuery';
import { useResolvedTheme } from '@/hooks/useResolvedTheme';
import { useScrollEdge } from '@/hooks/useScrollEdge';
import { useTabBarInsets } from '@/hooks/useTabBarInsets';
import { showToast } from '@/store/toast.store';
import type { FriendSettings } from '@/types/friends.types';
import { mix } from '@/utils/color-mix';
import { getFriendErrorMessage } from '@/utils/friends';
import { getQueryFailure } from '@/utils/query-failure';

/** Props for {@link PrivacySwitch}. */
interface PrivacySwitchProps {
  label: string;
  value: boolean;
  disabled: boolean;
  onChange: (value: boolean) => void;
}

/** The trailing switch of a privacy row, in the same colours as Settings. */
function PrivacySwitch({ label, value, disabled, onChange }: PrivacySwitchProps): ReactElement {
  const theme = useResolvedTheme();
  return (
    <Switch
      accessibilityLabel={label}
      value={value}
      disabled={disabled}
      onValueChange={onChange}
      trackColor={{ false: mix(Colors[theme]['muted-foreground'], 45), true: Colors[theme].primary }}
      thumbColor={value ? Colors[theme]['primary-foreground'] : Colors[theme]['muted-foreground']}
    />
  );
}

/**
 * Controls global Friend presence and Going visibility, as one Ganapps Glass list group under a large title.
 *
 * The server remains authoritative; toggling only updates the returned
 * settings and invalidates dependent Friends projections.
 *
 * @returns Safe-area privacy settings screen
 */
export default function FriendSettingsScreen(): ReactElement {
  const router = useRouter();
  const { contentClearance } = useTabBarInsets();
  const { scrolled, onScroll } = useScrollEdge();
  const query = useFriendSettingsQuery();
  const mutation = useUpdateFriendSettingsMutation();

  const update = (input: FriendSettingsUpdate): void => {
    void mutation.mutateAsync(input).catch((error: unknown): void => {
      const normalized: Error = error instanceof Error ? error : new Error('Unable to update privacy settings.');
      showToast(
        'error',
        'Privacy settings not saved',
        getFriendErrorMessage(normalized, 'Unable to update privacy settings.'),
      );
    });
  };

  const header: ReactElement = (
    <ScreenHeader
      title="Friends privacy"
      large
      scrolled={scrolled}
      onBack={(): void => router.back()}
      backHint="Returns to Friends"
    />
  );
  const failure: Error | null = getQueryFailure(query);
  let fallback: ReactElement | null = null;
  if (query.isLoading) fallback = <Loading message="Loading privacy settings" />;
  else if (failure) fallback = <ErrorView error={failure} onRetry={(): void => void query.refetch()} />;
  else if (!query.data) fallback = <ErrorView error={new Error('Privacy settings unavailable')} />;
  if (fallback || !query.data) {
    return (
      <View className="flex-1 bg-background">
        {header}
        {fallback}
      </View>
    );
  }

  const settings: FriendSettings = query.data;
  return (
    <View className="flex-1 bg-background">
      {header}
      <ScrollView
        className="flex-1"
        contentContainerClassName="gap-md px-md pt-sm"
        contentContainerStyle={{ paddingBottom: contentClearance }}
        showsVerticalScrollIndicator={false}
        onScroll={onScroll}
        scrollEventThrottle={16}
      >
        <ListGroup footer="Choose what your friends can see. These settings apply to all your friends.">
          <ListRow
            icon={Activity}
            title="Show active status to friends"
            detail="Let friends see when you're active in the app."
            control={
              <PrivacySwitch
                label="Show active status to friends"
                value={settings.presenceVisibleToFriends}
                disabled={mutation.isPending}
                onChange={(value: boolean): void => update({ presenceVisibleToFriends: value })}
              />
            }
          />
          <ListRow
            icon={CalendarCheck}
            title="Show Going events to friends"
            detail="Let friends see the upcoming and ongoing events you're going to."
            control={
              <PrivacySwitch
                label="Show Going events to friends"
                value={settings.goingVisibleToFriends}
                disabled={mutation.isPending}
                onChange={(value: boolean): void => update({ goingVisibleToFriends: value })}
              />
            }
          />
        </ListGroup>
        {mutation.error ? (
          <Text accessibilityLiveRegion="polite" className="px-md text-body-md text-destructive">
            {getFriendErrorMessage(mutation.error, 'Unable to update privacy settings.')}
          </Text>
        ) : null}
      </ScrollView>
    </View>
  );
}
