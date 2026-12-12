import type { WalkReport } from './frame-stats';

/** What the app tells the web viewer before it starts, as `window.__VENUE_WALK__`. */
export interface WebViewerOptions {
  /** Walks the scripted lap instead of reading the joystick. */
  autoWalk: boolean;
  /** Draws with WebGL2 even where the WebView has WebGPU, as on a phone with no adapter. */
  forceWebGL: boolean;
  /** Upper bound on the device pixel ratio the scene is drawn at. */
  maxPixelRatio: number;
}

/** What the web viewer posts back to the app. */
export type WebViewerMessage =
  | { type: 'report'; report: WalkReport }
  | { type: 'select'; label: string | null }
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
  if (parsed.type === 'select' && (typeof parsed.label === 'string' || parsed.label === null)) {
    return { type: 'select', label: parsed.label };
  }
  if (parsed.type === 'failed' && typeof parsed.message === 'string') {
    return { type: 'failed', message: parsed.message };
  }
  return null;
}
