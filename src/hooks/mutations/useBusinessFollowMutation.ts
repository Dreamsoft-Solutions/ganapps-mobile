import { type UseMutationResult, useMutation, useQueryClient } from '@tanstack/react-query';
import { businessesAPI } from '@/api/endpoints/businesses';
import { businessQueryKeys } from '@/hooks/queries/useBusinessesQuery';
import type { BusinessDetail, BusinessFollowSummary } from '@/types/business.types';

/**
 * Follows (`true`) or unfollows (`false`) a Business and writes the server's new count and state into its
 * cached detail, so the Business screen updates without a refetch.
 *
 * @param businessId - Business identifier.
 * @returns The follow mutation; pass whether to follow.
 * @example
 * const follow = useBusinessFollowMutation(business.id);
 * follow.mutate(!business.isFollowing);
 */
export function useBusinessFollowMutation(
  businessId: string,
): UseMutationResult<BusinessFollowSummary, Error, boolean> {
  const queryClient = useQueryClient();
  return useMutation<BusinessFollowSummary, Error, boolean>({
    mutationFn: (follow: boolean): Promise<BusinessFollowSummary> =>
      follow ? businessesAPI.follow(businessId) : businessesAPI.unfollow(businessId),
    onSuccess: (summary: BusinessFollowSummary): void => {
      queryClient.setQueryData<BusinessDetail>(businessQueryKeys.detail(businessId), (current) =>
        current ? { ...current, ...summary } : current,
      );
    },
  });
}
