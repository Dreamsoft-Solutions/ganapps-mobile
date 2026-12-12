import { type InfiniteData, keepPreviousData, useInfiniteQuery } from '@tanstack/react-query';
import { discoveryAPI } from '@/api/endpoints/discovery';
import { useAuthStore } from '@/store/auth.store';
import type { HomeFeedItem, HomeFeedOrigin, HomeFeedPage, WalkPage } from '@/types/discovery.types';
import type { GanapListItem } from '@/types/ganap.types';
import { getQueryFailure } from '@/utils/query-failure';
import { type GanapListFilters, ganapQueryKeys } from './queries/useGanapsQuery';
import { useFeatureFlag } from './useFeatureFlag';

/** Where Home's list comes from: the guest feed, the signed-in walk, or today's Ganap list. */
export type RankedFeedSource = 'guest' | 'walk' | 'list';

type RankedPage = HomeFeedPage | WalkPage;

export interface UseRankedFeedResult {
  source: RankedFeedSource;
  items: GanapListItem[];
  isLoading: boolean;
  error: Error | null;
  failure: Error | null;
  hasNextPage: boolean;
  fetchNextPage: () => Promise<unknown>;
  isFetchingNextPage: boolean;
  /** The point the server ranked around; the default city's label for a guest without Nearby. */
  origin: HomeFeedOrigin | null;
  /** The token of the latest walk page, for recording opens. `null` for guests. */
  walkToken: string | null;
}

const PAGE_SIZE = 20;

function isForbidden(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'statusCode' in error && error.statusCode === 403;
}

/**
 * Fills the list fields a guest card does not carry. Guests never check in, so no attendance
 * window applies, and nothing sorts Home by creation time.
 */
function toListItem(item: HomeFeedItem): GanapListItem {
  return { ...item, attendanceOpenMinutesBefore: 0, createdAt: item.startDate };
}

function isWalkPage(page: RankedPage): page is WalkPage {
  return 'walkToken' in page;
}

/**
 * Chooses Home's ranked list under `feature_public_home`:
 * - a guest gets the public Home feed, with search, Main Tag and Nearby;
 * - a signed-in User with no search or Main Tag gets their walk ranking;
 * - otherwise (flag off, or a signed-in search) the caller keeps today's Ganap list.
 *
 * A 403 from the server means the flag is off there, so the list takes over.
 *
 * @param filters - Home's search, Main Tag and Nearby filters.
 * @returns The ranked items and paging, or `source: 'list'` when the caller's list applies.
 */
export function useRankedFeed(filters: GanapListFilters): UseRankedFeedResult {
  const homeOn: boolean = useFeatureFlag('feature_public_home');
  const token = useAuthStore((state) => state.token);
  const hasTextFilter: boolean = Boolean(filters.search || filters.tag);
  const wanted: RankedFeedSource = !homeOn ? 'list' : token === null ? 'guest' : hasTextFilter ? 'list' : 'walk';
  const rankedSource: 'guest' | 'walk' = wanted === 'walk' ? 'walk' : 'guest';

  const query = useInfiniteQuery<
    RankedPage,
    Error,
    InfiniteData<RankedPage, string | undefined>,
    readonly unknown[],
    string | undefined
  >({
    queryKey: ganapQueryKeys.ranked(rankedSource, filters),
    queryFn: ({ pageParam }: { pageParam: string | undefined }): Promise<RankedPage> =>
      rankedSource === 'guest'
        ? discoveryAPI.homeFeed({ ...filters, cursor: pageParam, limit: PAGE_SIZE })
        : discoveryAPI.walk({ lat: filters.lat, long: filters.long, cursor: pageParam }),
    getNextPageParam: (page: RankedPage): string | undefined => page.pagination.nextCursor ?? undefined,
    initialPageParam: undefined,
    enabled: wanted !== 'list',
    placeholderData: keepPreviousData,
    staleTime: 5 * 60 * 1000,
    retry: (count: number, error: Error): boolean => !isForbidden(error) && count < 1,
  });

  const source: RankedFeedSource = wanted !== 'list' && isForbidden(query.error) ? 'list' : wanted;
  const pages: RankedPage[] = source === 'list' ? [] : (query.data?.pages ?? []);
  const lastPage: RankedPage | undefined = pages.at(-1);
  const firstPage: RankedPage | undefined = pages[0];

  return {
    source,
    items: pages.flatMap((page: RankedPage): GanapListItem[] =>
      isWalkPage(page) ? page.items : page.items.map(toListItem),
    ),
    isLoading: source !== 'list' && query.isLoading,
    error: source === 'list' ? null : query.error,
    failure: source === 'list' ? null : getQueryFailure(query),
    hasNextPage: source !== 'list' && query.hasNextPage,
    fetchNextPage: query.fetchNextPage,
    isFetchingNextPage: query.isFetchingNextPage,
    origin: firstPage && !isWalkPage(firstPage) ? firstPage.origin : null,
    walkToken: lastPage && isWalkPage(lastPage) ? lastPage.walkToken : null,
  };
}
