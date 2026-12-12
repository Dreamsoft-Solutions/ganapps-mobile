import {
  type InfiniteData,
  keepPreviousData,
  type UseInfiniteQueryResult,
  type UseMutateAsyncFunction,
  useInfiniteQuery,
} from '@tanstack/react-query';
import { ganapsAPI } from '@/api/endpoints/ganaps';
import type { CursorPage } from '@/api/types/api-response';
import { requestPushPermissionInContext } from '@/services/push-notification.service';
import { useAuthStore } from '@/store/auth.store';
import type { GanapListItem, GanapReportReceipt, JoinGanapResult } from '@/types/ganap.types';
import { getQueryFailure } from '@/utils/query-failure';
import {
  type ReportGanapVariables,
  type ToggleLikeVariables,
  type ToggleSaveVariables,
  useJoinGanapMutation,
  useLeaveGanapMutation,
  useLikeGanapMutation,
  useReportGanapMutation,
  useSaveGanapMutation,
} from './mutations/useGanapMutation';
import { type GanapListFilters, ganapQueryKeys } from './queries/useGanapsQuery';

/** One page of the public Ganap list. */
type GanapPage = CursorPage<GanapListItem>;

type GanapsInfiniteResult = UseInfiniteQueryResult<InfiniteData<GanapPage, string | undefined>, Error>;

/** How many Ganaps to request per page. The server caps `limit` at 100. */
export const PAGE_SIZE = 20;

/**
 * Derives the next page's cursor from the page just fetched.
 *
 * Exported so the rule can be tested without rendering the hook. Returning
 * `undefined` rather than `null` is what tells TanStack there is no next page;
 * `null` would be treated as a valid cursor and fetch forever.
 *
 * @param lastPage - The most recently fetched page
 * @returns The cursor for the next request, or undefined on the last page
 */
export function getNextGanapPageParam(lastPage: GanapPage): string | undefined {
  return lastPage.pagination.nextCursor ?? undefined;
}

export interface UseGanapsResult {
  items: GanapListItem[];
  isLoading: boolean;
  error: Error | null;
  /** The error to show in place of the content, or `null`; see `getQueryFailure`. */
  failure: Error | null;
  hasNextPage: boolean;
  fetchNextPage: GanapsInfiniteResult['fetchNextPage'];
  isFetchingNextPage: boolean;
  join: UseMutateAsyncFunction<JoinGanapResult, Error, string>;
  leave: UseMutateAsyncFunction<void, Error, string>;
  toggleLike: UseMutateAsyncFunction<void, Error, Omit<ToggleLikeVariables, 'ownerId'>>;
  toggleSave: UseMutateAsyncFunction<void, Error, Omit<ToggleSaveVariables, 'ownerId'>>;
  /** Reports a Ganap for review; failures are left to the caller to render. */
  report: UseMutateAsyncFunction<GanapReportReceipt, Error, ReportGanapVariables>;
  isJoining: boolean;
  isLeaving: boolean;
  isTogglingLike: boolean;
  isTogglingSave: boolean;
  isReporting: boolean;
}

/**
 * The Ganap browse list plus the actions a student can take on one.
 *
 * Pages by cursor, not offset — the server returns `nextCursor` and this hook
 * feeds it back as `cursor`.
 *
 * Filters live in the query key rather than being applied to fetched pages, so
 * each combination is its own cache entry: paging within a filter never resets,
 * and returning to a filter restores the pages already scrolled. Client-side
 * filtering would only ever see the rows already loaded.
 *
 * A join that completes the registration is when iOS asks for notification
 * permission. A join that still needs the registration form waits for the form.
 *
 * @param filters - Active discovery filters; omitted means the whole catalogue
 * @param enabled - False while another source (Home's ranked feed) shows the list
 * @returns Flattened items, paging state, and the student actions, including reporting
 */
export function useGanaps(filters?: GanapListFilters, enabled = true): UseGanapsResult {
  const { data, fetchNextPage, fetchStatus, hasNextPage, isFetchingNextPage, isLoading, error } = useInfiniteQuery<
    GanapPage,
    Error,
    InfiniteData<GanapPage, string | undefined>,
    readonly unknown[],
    string | undefined
  >({
    queryKey: ganapQueryKeys.infiniteList(filters),
    queryFn: ({ pageParam }: { pageParam: string | undefined }) =>
      ganapsAPI.list({ ...filters, cursor: pageParam, limit: PAGE_SIZE }),
    getNextPageParam: getNextGanapPageParam,
    initialPageParam: undefined,
    enabled,
    /**
     * Without this a filter change empties `data`, so `isLoading` flips true and
     * the sheet swaps the list for a spinner. Holding the previous pages keeps
     * `isLoading` true only for the very first load.
     */
    placeholderData: keepPreviousData,
    staleTime: 5 * 60 * 1000,
    gcTime: 10 * 60 * 1000,
    retry: 1,
  });

  const joinMutation = useJoinGanapMutation();
  const leaveMutation = useLeaveGanapMutation();
  const likeMutation = useLikeGanapMutation();
  const saveMutation = useSaveGanapMutation();
  const reportMutation = useReportGanapMutation();
  const join = async (ganapId: string): Promise<JoinGanapResult> => {
    const result = await joinMutation.mutateAsync(ganapId);
    if (result.requiresForm !== true) void requestPushPermissionInContext();
    return result;
  };
  const toggleLike = async (input: Omit<ToggleLikeVariables, 'ownerId'>): Promise<void> => {
    const ownerId = useAuthStore.getState().user?.id;
    if (!ownerId) throw new Error('Authenticated User is required to like a Ganap.');
    await likeMutation.mutateAsync({ ...input, ownerId });
  };
  const toggleSave = async (input: Omit<ToggleSaveVariables, 'ownerId'>): Promise<void> => {
    const ownerId = useAuthStore.getState().user?.id;
    if (!ownerId) throw new Error('Authenticated User is required to save a Ganap.');
    await saveMutation.mutateAsync({ ...input, ownerId });
  };

  return {
    items: data?.pages.flatMap((page: GanapPage) => page.items) ?? [],
    isLoading,
    error,
    failure: getQueryFailure({ data, error, fetchStatus }),
    hasNextPage,
    fetchNextPage,
    isFetchingNextPage,
    join,
    leave: leaveMutation.mutateAsync,
    toggleLike,
    toggleSave,
    report: reportMutation.mutateAsync,
    isJoining: joinMutation.isPending,
    isLeaving: leaveMutation.isPending,
    isTogglingLike: likeMutation.isPending,
    isTogglingSave: saveMutation.isPending,
    isReporting: reportMutation.isPending,
  };
}
