import type {
  GanapOwner,
  GanapOwnerKind,
  GanapStatus,
  PostAttendanceFormPolicy,
  RegistrationStatus,
} from './ganap.types';

/**
 * A Ganap joined by the current User.
 *
 * The post-attendance fields are optional so an older server degrades to "no
 * form action" on My Events.
 */
export interface JoinedGanap {
  id: string;
  /** The owning Business; `null` on a personal Ganap. */
  businessId: string | null;
  /** The host's name: the Business, or the person who owns a personal Ganap. */
  businessName: string;
  ownerKind?: GanapOwnerKind;
  owner?: GanapOwner | null;
  slug: string;
  title: string;
  startDate: string;
  endDate?: string | null;
  status: string;
  tags: string[];
  coverImage?: string | null;
  /** Wide banner the event page shows; fall back to `coverImage`. */
  bannerImage?: string | null;
  /** The event logo drawn in its map pin; fall back to `coverImage`. */
  mapPinImage?: string | null;
  registrationStatus: RegistrationStatus;
  registeredAt: string;
  /** Whether attendees must submit the post-attendance form before rating. */
  postAttendanceFormPolicy?: PostAttendanceFormPolicy;
  /** Whether the Ganap has at least one post-attendance question. */
  hasPostAttendanceForm?: boolean;
  /** When the caller submitted the post-attendance form; `null` when not submitted. */
  postAttendanceFormSubmittedAt?: string | null;
}

/** Time range filters accepted by the current User's joined Ganap endpoint. */
export type JoinedGanapTimeFilter = 'UPCOMING' | 'PAST' | 'ALL';

/** Optional search and time filters for the current User's joined Ganap list. */
export interface JoinedGanapFilters {
  search?: string;
  time?: JoinedGanapTimeFilter;
}

/** Parameters accepted by the current User's joined Ganap endpoint. */
export interface JoinedGanapParams extends JoinedGanapFilters {
  skip?: number;
  take?: number;
}

/**
 * A Ganap saved by the current User.
 *
 * Mirrors the server's `SavedGanapResponseDto`. Saving does not require a
 * registration, so a saved Ganap carries no registration state — only when the
 * save happened.
 */
export interface SavedGanap {
  id: string;
  businessId: string;
  businessName: string;
  slug: string;
  title: string;
  startDate: string;
  endDate?: string | null;
  status: GanapStatus;
  tags: string[];
  coverImage?: string | null;
  /** Wide banner the event page shows; fall back to `coverImage`. */
  bannerImage?: string | null;
  /** The event logo drawn in its map pin; fall back to `coverImage`. */
  mapPinImage?: string | null;
  savedAt: string;
}

/**
 * Parameters accepted by the current User's saved Ganap endpoint.
 *
 * Offset pagination only — the server's `ListSavedGanapsQueryDto` picks just
 * `skip` and `take`, so there is deliberately no search or time filter here.
 */
export interface SavedGanapParams {
  skip?: number;
  take?: number;
}
