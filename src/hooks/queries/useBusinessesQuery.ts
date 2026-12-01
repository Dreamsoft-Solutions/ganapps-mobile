import {
  type InfiniteData,
  type UseInfiniteQueryResult,
  type UseQueryResult,
  useInfiniteQuery,
  useQuery,
} from '@tanstack/react-query';
import { businessesAPI } from '@/api/endpoints/businesses';
import { useAuthStore } from '@/store/auth.store';
import type {
  BusinessDetail,
  BusinessGanap,
  BusinessGanapPage,
  BusinessGanapScope,
  BusinessGanapTotals,
  PublicBusinessProfile,
} from '@/types/business.types';
import type { ParsedApiError } from '@/utils/error-handling';
import { isValidBusinessShareSlug } from '@/utils/share-links';

/** Query keys for read-only Business profile data. */
export const businessQueryKeys = {
  all: ['businesses'] as const,
  details: () => [...businessQueryKeys.all, 'detail'] as const,
  detail: (businessId: string) => [...businessQueryKeys.details(), businessId] as const,
  publicSlug: (slug: string) => [...businessQueryKeys.all, 'public-slug', slug] as const,
  ganaps: (businessId: string, scope: BusinessGanapScope) =>
    [...businessQueryKeys.all, 'ganaps', businessId, scope] as const,
};

/** Ganaps a Business's page loads at a time. */
export const BUSINESS_GANAPS_PAGE_SIZE: number = 10;

/** What {@link useBusinessGanapsQuery} returns: the infinite query plus its flattened Ganaps and the totals. */
export type UseBusinessGanapsQueryResult = UseInfiniteQueryResult<
  InfiniteData<BusinessGanapPage, string | undefined>,
  Error
> & {
  ganaps: BusinessGanap[];
  /** From the first page; `undefined` until it loads. */
  totals: BusinessGanapTotals | undefined;
};

/**
 * Loads a Business's upcoming or past Ganaps for its organization page, a cursor page at a time.
 *
 * @param businessId - Business id from the route.
 * @param scope - `upcoming` or `past`.
 * @returns The infinite query, the flattened Ganaps and the Business's totals.
 * @example
 * const { ganaps, totals, fetchNextPage } = useBusinessGanapsQuery(businessId, 'upcoming');
 */
export function useBusinessGanapsQuery(
  businessId: string | undefined,
  scope: BusinessGanapScope,
): UseBusinessGanapsQueryResult {
  const token = useAuthStore((state) => state.token);
  const result = useInfiniteQuery<
    BusinessGanapPage,
    Error,
    InfiniteData<BusinessGanapPage, string | undefined>,
    ReturnType<typeof businessQueryKeys.ganaps>,
    string | undefined
  >({
    queryKey: businessQueryKeys.ganaps(businessId ?? '', scope),
    queryFn: ({ pageParam }): Promise<BusinessGanapPage> =>
      businessesAPI.listGanaps(businessId ?? '', { scope, cursor: pageParam, limit: BUSINESS_GANAPS_PAGE_SIZE }),
    initialPageParam: undefined,
    getNextPageParam: (page: BusinessGanapPage): string | undefined => page.pagination.nextCursor ?? undefined,
    staleTime: 60 * 1000,
    gcTime: 10 * 60 * 1000,
    retry: 1,
    enabled: Boolean(token && businessId),
  });
  const ganaps: BusinessGanap[] =
    result.data?.pages.flatMap((page: BusinessGanapPage): BusinessGanap[] => page.items) ?? [];
  return { ...result, ganaps, totals: result.data?.pages[0]?.totals };
}

/**
 * Fetches organizer details without owning the parent Event Details state.
 *
 * @param businessId - Business id, or undefined before Ganap detail resolves.
 * @returns The independent Business query result.
 */
export function useBusinessDetailQuery(businessId?: string): UseQueryResult<BusinessDetail, Error> {
  const token = useAuthStore((state) => state.token);

  return useQuery<BusinessDetail, Error>({
    queryKey: businessQueryKeys.detail(businessId ?? ''),
    queryFn: (): Promise<BusinessDetail> => businessesAPI.getById(businessId ?? ''),
    staleTime: 5 * 60 * 1000,
    gcTime: 10 * 60 * 1000,
    retry: 1,
    enabled: Boolean(token && businessId),
  });
}

/**
 * Resolves a shared Business slug to its public profile.
 *
 * A 404 is final, so it is never retried; other failures retry once.
 *
 * @param slug - Slug from the share link, or undefined when the route has none.
 * @returns The public Business profile query result.
 */
export function usePublicBusinessQuery(slug: string | undefined): UseQueryResult<PublicBusinessProfile, Error> {
  const token = useAuthStore((state) => state.token);

  return useQuery<PublicBusinessProfile, Error>({
    queryKey: businessQueryKeys.publicSlug(slug ?? ''),
    queryFn: (): Promise<PublicBusinessProfile> => businessesAPI.getPublicBySlug(slug ?? ''),
    staleTime: 5 * 60 * 1000,
    retry: (failureCount: number, error: Error): boolean =>
      (error as ParsedApiError).status !== 404 && failureCount < 1,
    enabled: Boolean(token && slug && isValidBusinessShareSlug(slug)),
  });
}
