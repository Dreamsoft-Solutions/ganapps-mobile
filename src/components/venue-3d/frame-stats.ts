/** Frame times kept for the rolling numbers: about five seconds at 60 fps. */
const WINDOW_FRAMES = 300;

/** Which renderer drew the frames. */
export type WalkBackend = 'webgpu-native' | 'webview-webgpu' | 'webview-webgl2';

/** What a viewer reports about itself while it runs. Times are milliseconds per frame. */
export interface WalkReport {
  backend: WalkBackend;
  /** The GPU adapter's own description, or what the WebView says about its GPU. */
  adapter: string;
  /** Frames per second over the window, from the median frame time. */
  fps: number;
  frameP50: number;
  frameP90: number;
  frameWorst: number;
  /** Frames measured since the viewer opened. */
  frames: number;
  drawCalls: number;
  triangles: number;
  /** Drawing-buffer size in pixels. */
  width: number;
  height: number;
}

/** A rolling window of frame times. */
export interface FrameStats {
  /** Records one frame's duration in milliseconds. */
  push: (milliseconds: number) => void;
  /** The window's numbers. Zeros before the first frame. */
  read: () => Pick<WalkReport, 'fps' | 'frameP50' | 'frameP90' | 'frameWorst' | 'frames'>;
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

/**
 * Makes a rolling window of frame times, for the frame rate both viewers report.
 *
 * @returns The window.
 * @example
 * const stats = createFrameStats();
 * stats.push(now - last);
 * stats.read().fps;
 */
export function createFrameStats(): FrameStats {
  const times = new Float32Array(WINDOW_FRAMES);
  let frames = 0;
  return {
    push: (milliseconds: number): void => {
      times[frames % WINDOW_FRAMES] = milliseconds;
      frames += 1;
    },
    read: (): Pick<WalkReport, 'fps' | 'frameP50' | 'frameP90' | 'frameWorst' | 'frames'> => {
      const count: number = Math.min(frames, WINDOW_FRAMES);
      if (count === 0) return { fps: 0, frameP50: 0, frameP90: 0, frameWorst: 0, frames };
      const sorted: Float32Array = times.slice(0, count).sort();
      const at = (fraction: number): number => sorted[Math.min(count - 1, Math.floor(count * fraction))] ?? 0;
      const p50: number = at(0.5);
      return {
        fps: p50 > 0 ? round1(1000 / p50) : 0,
        frameP50: round1(p50),
        frameP90: round1(at(0.9)),
        frameWorst: round1(sorted[count - 1] ?? 0),
        frames,
      };
    },
  };
}
