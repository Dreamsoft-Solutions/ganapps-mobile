import { getShareWebOrigin } from '@/utils/share-links';

/**
 * Makes an image field loadable on the device. Absolute HTTP(S) URLs pass through; a root-relative path such
 * as `/brand/Ganap Logo 3.png`, which the web app serves from its own origin, resolves against
 * `EXPO_PUBLIC_WEB_URL`. Anything else, or a missing web origin, gives `null` so the caller falls back.
 *
 * @param src - An image field from the API.
 * @returns A URL the image loaders can fetch, or `null`.
 * @example
 * resolveImageUrl('/brand/logo.png'); // 'https://dev.ganapps.com/brand/logo.png'
 */
export function resolveImageUrl(src: string | null | undefined): string | null {
  if (!src) return null;
  if (/^https?:\/\//i.test(src)) return src;
  if (!src.startsWith('/') || src.startsWith('//')) return null;
  try {
    return new URL(src, getShareWebOrigin()).toString();
  } catch {
    return null;
  }
}

/**
 * The image that stands for an event in a small round or square slot: its map pin logo, else its cover,
 * each made loadable by {@link resolveImageUrl}. Map pins, cluster previews and the Events card use it.
 *
 * @param ganap - The event's `mapPinImage` and `coverImage`.
 * @returns A loadable URL, or `null` when the event has neither.
 * @example
 * resolveEventLogo({ mapPinImage: '/brand/logo.png', coverImage: null }); // 'https://dev.ganapps.com/brand/logo.png'
 */
export function resolveEventLogo(ganap: { mapPinImage?: string | null; coverImage?: string | null }): string | null {
  return resolveImageUrl(ganap.mapPinImage) ?? resolveImageUrl(ganap.coverImage);
}
