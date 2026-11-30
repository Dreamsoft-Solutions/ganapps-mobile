import type { ReactElement } from 'react';
import { useState } from 'react';
import { View } from 'react-native';
import { SegmentControl, type SegmentControlOption } from '@/components/common/SegmentControl';
import { ScreenHeader } from '@/components/navigation/ScreenHeader';
import { JoinedGanapsFilterBar } from '@/components/profile/JoinedGanapsFilterBar';
import { JoinedGanapsList } from '@/components/profile/JoinedGanapsList';
import { SavedGanapsList } from '@/components/profile/SavedGanapsList';
import { Spacing } from '@/constants/theme';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import { useScrollEdge } from '@/hooks/useScrollEdge';
import { useTabBarInsets } from '@/hooks/useTabBarInsets';
import type { JoinedGanapFilters, JoinedGanapTimeFilter } from '@/types/profile.types';

/** Which collection the My Events tab is showing. */
type MyEventsSegment = 'joined' | 'saved';

const SEGMENTS: ReadonlyArray<SegmentControlOption<MyEventsSegment>> = [
  { value: 'joined', label: 'Joined' },
  { value: 'saved', label: 'Saved' },
];

export default function GanapsScreen(): ReactElement {
  const { contentClearance } = useTabBarInsets();
  const [segment, setSegment] = useState<MyEventsSegment>('joined');
  const [search, setSearch] = useState<string>('');
  const [time, setTime] = useState<JoinedGanapTimeFilter>('UPCOMING');
  const debouncedSearch: string = useDebouncedValue(search, 300);
  const normalizedSearch: string = debouncedSearch.trim();
  const { scrolled, onScroll } = useScrollEdge(`${segment}:${time}:${normalizedSearch}`);
  const filters: JoinedGanapFilters = normalizedSearch.length > 0 ? { search: normalizedSearch, time } : { time };

  return (
    <View className="flex-1 bg-background">
      <ScreenHeader title="My events" large scrolled={scrolled}>
        <View className="px-md pt-sm">
          <SegmentControl<MyEventsSegment>
            value={segment}
            options={SEGMENTS}
            onChange={(value: MyEventsSegment): void => setSegment(value)}
            label="My events view"
          />
        </View>
        {segment === 'joined' && (
          <JoinedGanapsFilterBar
            search={search}
            time={time}
            onSearchChange={(value: string): void => setSearch(value)}
            onTimeChange={(value: JoinedGanapTimeFilter): void => setTime(value)}
          />
        )}
      </ScreenHeader>
      {segment === 'joined' ? (
        <JoinedGanapsList
          contentTopPadding={Spacing.md}
          contentBottomPadding={contentClearance}
          filters={filters}
          onScroll={onScroll}
        />
      ) : (
        <SavedGanapsList contentTopPadding={Spacing.md} contentBottomPadding={contentClearance} onScroll={onScroll} />
      )}
    </View>
  );
}
