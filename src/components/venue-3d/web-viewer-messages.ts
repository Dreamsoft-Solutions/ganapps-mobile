import type { WalkReport } from './frame-stats';
import type { WalkAnchor, WalkFloor } from './walk-session';

/** What the app tells the web viewer when it starts, through `window.__venueStart`. */
export interface WebViewerOptions {
  /** The floor to walk and how its spots are selling. */
  walk: WalkFloor;
  /** Walks the scripted lap instead of reading the joystick. */
  autoWalk: boolean;
  /** Posts frame numbers twice a second. */
  report: boolean;
  /** Draws with WebGL2 even where the WebView has WebGPU, as on a phone with no adapter. */
  forceWebGL: boolean;
  /** Upper bound on the device pixel ratio the scene is drawn at. */
  maxPixelRatio: number;
}

/** What the web viewer posts back to the app. */
export type WebViewerMessage =
  /** The page's script is running and waits for `window.__venueStart`. */
  | { type: 'hello' }
  /** The page has drawn its first floor and takes `window.__venueSetFloor` calls. */
  | { type: 'ready' }
  | { type: 'report'; report: WalkReport }
  /** A tap picked a rentable spot (its element id), or missed them all (`null`). */
  | { type: 'select'; elementId: string | null }
  /** Where the picked spot's card points, in CSS pixels from the page's top-left corner. Sent when it moves. */
  | ({ type: 'anchor' } & WalkAnchor)
  | { type: 'failed'; message: string };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

/**
 * Reads one message posted by the web viewer.
 *
 * @param data - The posted string.
 * @returns The message, or `null` when the string is not one of the viewer's messages.
 */
export function parseWebViewerMessage(data: string): WebViewerMessage | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(data);
  } catch {
    return null;
  }
  if (!isRecord(parsed)) return null;
  if (parsed.type === 'report' && isRecord(parsed.report) && typeof parsed.report.fps === 'number') {
    /** The page is our own bundle, built from the same `WalkReport` type; the fps check rejects strays. */
    return { type: 'report', report: parsed.report as unknown as WalkReport };
  }
  if (parsed.type === 'hello') return { type: 'hello' };
  if (parsed.type === 'ready') return { type: 'ready' };
  if (parsed.type === 'select' && (typeof parsed.elementId === 'string' || parsed.elementId === null)) {
    return { type: 'select', elementId: parsed.elementId };
  }
  if (
    parsed.type === 'anchor' &&
    typeof parsed.x === 'number' &&
    typeof parsed.y === 'number' &&
    typeof parsed.shown === 'boolean'
  ) {
    return { type: 'anchor', x: parsed.x, y: parsed.y, shown: parsed.shown };
  }
  if (parsed.type === 'failed' && typeof parsed.message === 'string') {
    return { type: 'failed', message: parsed.message };
  }
  return null;
}
