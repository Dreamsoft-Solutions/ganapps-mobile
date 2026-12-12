import type { CursorPage } from '@/api/types/api-response';
import type { GanapListItem } from './ganap.types';

/** Where the server ranked a Home page around: the given location, or the default city. */
export interface HomeFeedOrigin {
  lat: number;
  long: number;
  /** "Iloilo City" for the default city; `null` when the caller sent a location. */
  label: string | null;
}

/** One public card of the guest Home feed (`GET /home/feed`). Only public fields. */
export type HomeFeedItem = Omit<
  GanapListItem,
  'attendanceOpenMinutesBefore' | 'createdAt' | 'isLiked' | 'isSaved' | 'myRegistrationStatus'
> & {
  mainTag: string | null;
  subTags: string[];
  likesCount: number;
  distanceKm: number | null;
};

/** One page of the guest Home feed. */
export interface HomeFeedPage extends CursorPage<HomeFeedItem> {
  origin: HomeFeedOrigin;
}

/** One ranked card of a signed-in User's walk (`GET /walk`). */
export type WalkCard = GanapListItem & {
  likesCount: number;
  distanceKm: number | null;
  isLiked: boolean;
  isSaved: boolean;
};

/** One page of a signed-in User's ranked Home (`GET /walk`). */
export interface WalkPage extends CursorPage<WalkCard> {
  /** Sent back with every interaction recorded during this walk. */
  walkToken: string;
  asOf: string;
}

/** Filters the guest feed accepts; the walk takes only the location and cursor. */
export interface RankedFeedParams {
  search?: string;
  tag?: string;
  lat?: number;
  long?: number;
  radius?: number;
  cursor?: string;
  limit?: number;
}
