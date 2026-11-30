import { useRouter } from 'expo-router';
import { type ReactElement, useEffect } from 'react';
import {
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  RefreshControl,
  SectionList,
  type SectionListData,
  type SectionListRenderItemInfo,
  View,
} from 'react-native';
import { Button } from '@/components/common/Button';
import { ErrorView } from '@/components/common/Error';
import { Loading } from '@/components/common/Loading';
import { Text } from '@/components/common/Text';
import { Routes } from '@/constants/routes';
import { Colors } from '@/constants/theme';
import { useGanaps } from '@/hooks/useGanaps';
import { useEventTime } from '@/hooks/useEventTime';
import { useJoinedGanaps } from '@/hooks/useJoinedGanaps';
import { useResolvedTheme } from '@/hooks/useResolvedTheme';
import { useSavedGanaps } from '@/hooks/useSavedGanaps';
import { showToast } from '@/store/toast.store';
import type { JoinedGanap, SavedGanap } from '@/types/profile.types';
import { type EventSection, formatEventDistance, groupPastEvents, groupUpcomingEvents } from '@/utils/event-sections';
import { formatRelativeDay } from '@/utils/formatting';
import { MyEventCard } from './MyEventCard';

const PAGE_SIZE: number = 20;

/** Insets and scroll reporting the Events screen hands every list. */
interface EventsListChrome {
  contentTopPadding: number;
  contentBottomPadding: number;
  /** Reports scrolling, so the screen header can draw its Bar (`useScrollEdge`). */
  onScroll: (event: NativeSyntheticEvent<NativeScrollEvent>) => void;
}

/** What an empty list says: a line that names the state and one that says what comes next. */
interface EmptyCopy {
  title: string;
  body: string;
  /** Shows "Find events", which opens the map. */
  findEvents?: boolean;
}

/** A row the Events lists draw. */
type Row = JoinedGanap | SavedGanap;

interface EventSectionListProps<T extends Row> extends EventsListChrome {
  testID: string;
  sections: EventSection<T>[];
  note: (item: T) => string | null;
  onUnsave?: (item: T) => void;
  empty: EmptyCopy;
  refreshing: boolean;
  onRefresh: () => void;
  loadingMore: boolean;
  onEndReached: () => void;
  /** Still looking (a search loading more pages): show a spinner instead of the empty state. */
  pending?: boolean;
}

/**
 * Draws dated sections of event cards with centred section labels, pull to refresh and paging.
 */
function EventSectionList<T extends Row>({
  testID,
  sections,
  note,
  onUnsave,
  empty,
  refreshing,
  onRefresh,
  loadingMore,
  onEndReached,
  pending = false,
  contentTopPadding,
  contentBottomPadding,
  onScroll,
}: EventSectionListProps<T>): ReactElement {
  const router = useRouter();
  const theme = useResolvedTheme();

  return (
    <SectionList<T, EventSection<T>>
      testID={testID}
      className="flex-1 px-md"
      sections={sections}
      keyExtractor={(item: T): string => item.id}
      stickySectionHeadersEnabled={false}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      renderSectionHeader={({ section }: { section: SectionListData<T, EventSection<T>> }): ReactElement | null =>
        section.title ? (
          <Text
            accessibilityRole="header"
            className="px-xs pb-xs pt-sm font-allo-semibold text-label-md text-muted-foreground"
          >
            {section.title}
          </Text>
        ) : null
      }
      renderItem={({ item }: SectionListRenderItemInfo<T, EventSection<T>>): ReactElement => (
        <MyEventCard
          ganap={item}
          note={note(item)}
          onPress={(): void => {
            router.push(Routes.ganapDetail(item.id, 'my-events'));
          }}
          onUnsave={onUnsave ? (): void => onUnsave(item) : undefined}
        />
      )}
      onEndReached={onEndReached}
      onEndReachedThreshold={0.5}
      onScroll={onScroll}
      scrollEventThrottle={16}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={onRefresh}
          colors={[Colors[theme]['primary-text']]}
          tintColor={Colors[theme]['primary-text']}
          progressBackgroundColor={Colors[theme].card}
        />
      }
      ListEmptyComponent={pending ? <Loading message="Searching" /> : <EventsEmpty {...empty} />}
      ListFooterComponent={loadingMore ? <Loading /> : <View className="h-8" />}
      contentContainerStyle={{ paddingTop: contentTopPadding, paddingBottom: contentBottomPadding, flexGrow: 1 }}
    />
  );
}

/**
 * An empty Events list: what is missing, what comes next, and the way to the map when that is the next step.
 */
function EventsEmpty({ title, body, findEvents = false }: EmptyCopy): ReactElement {
  const router = useRouter();

  return (
    <View className="flex-1 items-center justify-center px-lg py-xl">
      <Text className="text-center font-allo-bold text-headline-sm text-foreground">{title}</Text>
      <Text className="mt-xs max-w-80 text-center text-body-md text-muted-foreground">{body}</Text>
      {findEvents ? (
        <View className="mt-md">
          <Button size="sm" onPress={(): void => router.navigate(Routes.app.home)}>
            Find events
          </Button>
        </View>
      ) : null}
    </View>
  );
}

/** Props for {@link JoinedEventsList}. */
export interface JoinedEventsListProps extends EventsListChrome {
  /** `UPCOMING` for Going, `PAST` for events that have started. */
  time: 'UPCOMING' | 'PAST';
  /** Title or organizer search; empty for none. */
  search: string;
}

/**
 * Events the User joined, as event cards in date sections: Today, This week and Later while going;
 * Happening now and then months once started. The server sorts by start, so pages extend the last section
 * instead of reshuffling earlier ones.
 *
 * @param props - Upcoming or past, the search, and the screen's insets and scroll handler.
 * @returns The paginated joined events list.
 * @example
 * <JoinedEventsList time="UPCOMING" search="" contentTopPadding={16} contentBottomPadding={96} onScroll={onScroll} />
 */
export function JoinedEventsList({ time, search, ...chrome }: JoinedEventsListProps): ReactElement {
  const joined = useJoinedGanaps(PAGE_SIZE, search ? { time, search } : { time });
  const now: Date = useEventTime();

  if (joined.isLoading) return <Loading message="Loading your events" />;
  if (joined.failure) return <ErrorView error={joined.failure} onRetry={(): void => void joined.refetch()} />;

  const empty: EmptyCopy = search
    ? { title: 'No matches', body: `None of your events match "${search}".` }
    : time === 'UPCOMING'
      ? { title: 'Nothing coming up', body: 'Events you join show up here.', findEvents: true }
      : { title: 'No past events yet', body: 'Events you have been to stay here, with their feedback forms.' };

  return (
    <EventSectionList<JoinedGanap>
      {...chrome}
      testID="joined-events-list"
      sections={time === 'UPCOMING' ? groupUpcomingEvents(joined.items, now) : groupPastEvents(joined.items, now)}
      note={(item: JoinedGanap): string | null => formatEventDistance(item, now)}
      empty={empty}
      refreshing={joined.isRefetching}
      onRefresh={(): void => void joined.refetch()}
      loadingMore={joined.isFetchingNextPage}
      onEndReached={(): void => {
        if (joined.hasNextPage && !joined.isFetchingNextPage) void joined.fetchNextPage();
      }}
    />
  );
}

/** Props for {@link SavedEventsList}. */
export interface SavedEventsListProps extends EventsListChrome {
  /** Title or organizer search; empty for none. */
  search: string;
}

/**
 * Events the User saved, newest save first, with the save toggle. One unlabelled section: the server sorts
 * by when each was saved, so date sections would reshuffle as pages load.
 *
 * The saved endpoint takes no search, so a search loads the remaining pages and matches title and organizer
 * here, showing a spinner instead of "No matches" until every page is in. Saved lists stay short, so that is a
 * few requests at most. Unsaving shows a toast with Undo.
 *
 * @param props - The search, and the screen's insets and scroll handler.
 * @returns The paginated saved events list.
 */
export function SavedEventsList({ search, ...chrome }: SavedEventsListProps): ReactElement {
  const saved = useSavedGanaps(PAGE_SIZE);
  const { toggleSave } = useGanaps();
  const needle: string = search.toLowerCase();

  useEffect((): void => {
    if (needle && saved.hasNextPage && !saved.isFetchingNextPage) void saved.fetchNextPage();
  }, [needle, saved]);

  if (saved.isLoading) return <Loading message="Loading saved events" />;
  if (saved.failure) return <ErrorView error={saved.failure} onRetry={(): void => void saved.refetch()} />;

  const items: SavedGanap[] = needle
    ? saved.items.filter(
        (item: SavedGanap): boolean =>
          item.title.toLowerCase().includes(needle) || item.businessName.toLowerCase().includes(needle),
      )
    : saved.items;

  return (
    <EventSectionList<SavedGanap>
      {...chrome}
      testID="saved-events-list"
      sections={items.length > 0 ? [{ title: '', data: items }] : []}
      note={(item: SavedGanap): string => `Saved ${formatRelativeDay(item.savedAt).toLowerCase()}`}
      onUnsave={(item: SavedGanap): void => {
        void toggleSave({ ganapId: item.id, isSaved: true });
        showToast('info', 'Removed from saved', item.title, {
          label: 'Undo',
          onPress: (): void => {
            void toggleSave({ ganapId: item.id, isSaved: false });
          },
        });
      }}
      empty={
        needle
          ? { title: 'No matches', body: `None of your saved events match "${search}".` }
          : { title: 'Nothing saved', body: 'Tap the bookmark on any event to keep it here.', findEvents: true }
      }
      refreshing={saved.isRefetching}
      onRefresh={(): void => void saved.refetch()}
      loadingMore={saved.isFetchingNextPage}
      pending={needle !== '' && saved.hasNextPage}
      onEndReached={(): void => {
        if (saved.hasNextPage && !saved.isFetchingNextPage) void saved.fetchNextPage();
      }}
    />
  );
}
