import { useRouter } from 'expo-router';
import { Plus, Search, X } from 'lucide-react-native';
import type { ReactElement } from 'react';
import { useState } from 'react';
import { TextInput, View } from 'react-native';
import { Chip } from '@/components/common/Chip';
import { Glass } from '@/components/common/Glass';
import { IconButton } from '@/components/common/IconButton';
import { ScreenHeader } from '@/components/navigation/ScreenHeader';
import { JoinedEventsList, SavedEventsList } from '@/components/profile/EventsList';
import { Routes } from '@/constants/routes';
import { Colors, Spacing } from '@/constants/theme';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import { useFeatureFlag } from '@/hooks/useFeatureFlag';
import { useResolvedTheme } from '@/hooks/useResolvedTheme';
import { useScrollEdge } from '@/hooks/useScrollEdge';
import { useTabBarInsets } from '@/hooks/useTabBarInsets';

/** Which of the User's events the Events tab shows. */
type EventsFilter = 'going' | 'saved' | 'past';

const FILTERS = [
  { value: 'going', label: 'Going' },
  { value: 'saved', label: 'Saved' },
  { value: 'past', label: 'Past' },
] as const satisfies ReadonlyArray<{ value: EventsFilter; label: string }>;

/**
 * The Events tab: the User's joined, saved and past events under a centred title, with a search bar and
 * Going, Saved and Past chips pinned in the header. The search applies to whichever chip is selected.
 *
 * @returns The Events screen.
 */
export default function GanapsScreen(): ReactElement {
  const theme = useResolvedTheme();
  const router = useRouter();
  const canPostPersonal: boolean = useFeatureFlag('feature_personal_ganaps');
  const { contentClearance } = useTabBarInsets();
  const [filter, setFilter] = useState<EventsFilter>('going');
  const [search, setSearch] = useState<string>('');
  const query: string = useDebouncedValue(search, 300).trim();
  const { scrolled, onScroll } = useScrollEdge(`${filter}:${query}`);
  const muted: string = Colors[theme]['muted-foreground'];
  const chrome = { contentTopPadding: Spacing.xs, contentBottomPadding: contentClearance, onScroll };

  return (
    <View className="flex-1 bg-background">
      <ScreenHeader
        title="My events"
        centered
        scrolled={scrolled}
        right={
          canPostPersonal ? (
            <IconButton
              variant="glass"
              accessibilityLabel="New personal event"
              accessibilityHint="Opens a short form to post an event for your friends"
              onPress={(): void => router.push(Routes.personalGanapForm())}
            >
              <Plus size={20} color={Colors[theme].foreground} />
            </IconButton>
          ) : undefined
        }
      >
        <View className="px-md pb-sm">
          <Glass variant="strong" className="h-touch flex-row items-center pl-md pr-xs">
            <Search size={18} color={muted} />
            <TextInput
              value={search}
              onChangeText={setSearch}
              placeholder="Search events or organizers"
              placeholderTextColor={muted}
              accessibilityLabel="Search your events"
              returnKeyType="search"
              className="ml-sm flex-1 self-stretch text-input-md text-foreground"
            />
            {search.length > 0 ? (
              <IconButton
                size="sm"
                variant="ghost"
                accessibilityLabel="Clear search"
                onPress={(): void => setSearch('')}
              >
                <X size={18} color={muted} />
              </IconButton>
            ) : null}
          </Glass>
        </View>
        <View className="flex-row gap-xs px-md pb-sm">
          {FILTERS.map(
            ({ value, label }): ReactElement => (
              <Chip key={value} label={label} selected={filter === value} onPress={(): void => setFilter(value)} />
            ),
          )}
        </View>
      </ScreenHeader>
      {filter === 'saved' ? (
        <SavedEventsList search={query} {...chrome} />
      ) : (
        <JoinedEventsList key={filter} time={filter === 'going' ? 'UPCOMING' : 'PAST'} search={query} {...chrome} />
      )}
    </View>
  );
}
