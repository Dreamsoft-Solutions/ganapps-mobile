import type { HomeFeedPage, RankedFeedParams, WalkPage } from '@/types/discovery.types';
import axiosInstance from '../axios-instance';

export const discoveryAPI = {
  /**
   * Fetches one page of the public Home feed, for a guest with no session. The server answers 403
   * while `feature_public_home` is off.
   *
   * @param params - Search, Main Tag, location, cursor and page size.
   * @returns The ranked page and the point it was ranked around.
   * @example
   * await discoveryAPI.homeFeed({ search: 'music', lat: 10.72, long: 122.56 });
   */
  homeFeed: (params?: RankedFeedParams): Promise<HomeFeedPage> =>
    axiosInstance.get<HomeFeedPage>('/home/feed', { params }).then((res) => res.data),

  /**
   * Fetches one page of the signed-in User's ranked Home (the walk). It takes a location and a
   * cursor only; search and Main Tag filters use the Ganap list instead.
   *
   * @param params - The cursor from the previous page, or a location for a new walk.
   * @returns Ranked cards, the walk token, and the next cursor.
   * @example
   * const page = await discoveryAPI.walk({ lat: 10.72, long: 122.56 });
   */
  walk: (params?: Pick<RankedFeedParams, 'cursor' | 'lat' | 'long'>): Promise<WalkPage> =>
    axiosInstance.get<WalkPage>('/walk', { params }).then((res) => res.data),

  /**
   * Records that the signed-in User opened a Ganap from their ranked Home. Likes, saves and joins
   * are recorded by their own endpoints, so OPENED is the only type sent here.
   *
   * @param ganapId - The opened Ganap.
   * @param walkToken - The `walkToken` of the page the Ganap came from.
   * @example
   * await discoveryAPI.recordOpen('ganap_123', page.walkToken);
   */
  recordOpen: (ganapId: string, walkToken: string): Promise<void> =>
    axiosInstance.post('/walk/interactions', { ganapId, type: 'OPENED', walkToken }).then((): void => undefined),
};
