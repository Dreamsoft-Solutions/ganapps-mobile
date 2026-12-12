import type {
  BusinessDetail,
  BusinessFollowSummary,
  BusinessGanapPage,
  BusinessGanapScope,
  PublicBusinessProfile,
} from '@/types/business.types';
import axiosInstance from '../axios-instance';

/** Read-only Business endpoints used by attendee surfaces. */
export const businessesAPI = {
  /**
   * Follows a Business so its new Ganaps reach the User as a push. Following again changes nothing.
   *
   * @param businessId - Business identifier.
   * @returns The new follower count and follow state.
   * @example
   * await businessesAPI.follow('ckx1business'); // { followerCount: 129, isFollowing: true }
   */
  follow: (businessId: string): Promise<BusinessFollowSummary> =>
    axiosInstance.put<BusinessFollowSummary>(`/businesses/${businessId}/follow`).then((res) => res.data),

  /**
   * Unfollows a Business. Unfollowing again changes nothing.
   *
   * @param businessId - Business identifier.
   * @returns The new follower count and follow state.
   */
  unfollow: (businessId: string): Promise<BusinessFollowSummary> =>
    axiosInstance.delete<BusinessFollowSummary>(`/businesses/${businessId}/follow`).then((res) => res.data),

  /**
   * Fetches one Business profile for organizer enrichment.
   *
   * @param businessId - Business identifier from Ganap detail.
   * @returns The unwrapped Business detail payload.
   */
  getById: (businessId: string): Promise<BusinessDetail> =>
    axiosInstance.get<BusinessDetail>(`/businesses/${businessId}`).then((res) => res.data),

  /**
   * Fetches a public Business profile by its share slug.
   *
   * @param slug - Business share slug from a `/businesses/<slug>` link.
   * @returns The unwrapped public Business profile.
   */
  getPublicBySlug: (slug: string): Promise<PublicBusinessProfile> =>
    axiosInstance.get<PublicBusinessProfile>(`/businesses/public/${encodeURIComponent(slug)}`).then((res) => res.data),

  /**
   * Fetches one page of a Business's upcoming or past Ganaps with their like and save counts and the
   * Business's totals, for its organization page.
   *
   * @param businessId - Business identifier.
   * @param params - Scope, the cursor from the previous page, and the page size.
   * @returns The unwrapped page.
   * @example
   * await businessesAPI.listGanaps('biz_123', { scope: 'past', limit: 10 });
   */
  listGanaps: (
    businessId: string,
    params: { scope: BusinessGanapScope; cursor?: string; limit?: number },
  ): Promise<BusinessGanapPage> =>
    axiosInstance
      .get<BusinessGanapPage>(`/businesses/${encodeURIComponent(businessId)}/ganaps`, { params })
      .then((res) => res.data),
};
