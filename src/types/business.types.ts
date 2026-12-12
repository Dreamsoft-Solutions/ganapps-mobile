import type { GanapStatus } from '@/types/ganap.types';

/** Verification lifecycle of a Business, matching the server enum. */
export type BusinessVerificationStatus = 'PENDING_REGISTRATION' | 'PENDING_PAYMENT' | 'ACTIVE' | 'PAUSED' | 'SUSPENDED';

/** Read-only Business profile used to enrich attendee-facing Ganap details. */
export interface BusinessDetail {
  id: string;
  name: string;
  slug: string;
  bio?: string | null;
  websiteUrl?: string | null;
  publicContactEmail?: string | null;
  displayPicture?: string | null;
  coverImage?: string | null;
  address?: string | null;
  locationLat?: number | null;
  locationLong?: number | null;
  verificationStatus: BusinessVerificationStatus;
  registeredAt?: string | null;
  createdAt: string;
  updatedAt: string;
  /** Present only while the server's `feature_business_follow` is on. */
  followerCount?: number;
  /** Whether the signed-in User follows this Business; present with `followerCount`. */
  isFollowing?: boolean;
}

/** The follower count and the caller's follow state after a follow or unfollow. */
export interface BusinessFollowSummary {
  followerCount: number;
  isFollowing: boolean;
}

/** Public Business profile returned by `GET /businesses/public/:slug`. */
export interface PublicBusinessProfile {
  id: string;
  slug: string;
  name: string;
  bio: string | null;
  displayPicture: string | null;
  coverImage: string | null;
  address: string | null;
  locationLat: number | null;
  locationLong: number | null;
  isVerified: boolean;
  websiteUrl: string | null;
  publicContactEmail: string | null;
}

/** Which of a Business's Ganaps to list: still to come (or happening now), or already over. */
export type BusinessGanapScope = 'upcoming' | 'past';

/**
 * One attendee-visible Ganap on a Business's organization page, from `GET /businesses/:businessId/ganaps`.
 * Carries the fields the Events card reads, its like and save counts, and the caller's own like and save.
 */
export interface BusinessGanap {
  id: string;
  businessId: string;
  businessName: string;
  slug: string;
  title: string;
  startDate: string;
  endDate: string | null;
  /** PUBLISHED, ONGOING or COMPLETED; the server never lists drafts or cancelled Ganaps here. */
  status: GanapStatus;
  tags: string[];
  address: string | null;
  coverImage: string | null;
  bannerImage: string | null;
  mapPinImage: string | null;
  likesCount: number;
  savesCount: number;
  isLiked: boolean;
  isSaved: boolean;
}

/** Totals across every published, ongoing and completed Ganap of the Business. */
export interface BusinessGanapTotals {
  ganapCount: number;
  likesCount: number;
  savesCount: number;
}

/** One cursor page of a Business's Ganaps, with the Business's totals. */
export interface BusinessGanapPage {
  items: BusinessGanap[];
  pagination: { cursor: string | null; nextCursor: string | null; limit: number };
  totals: BusinessGanapTotals;
}
