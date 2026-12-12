import type { ReactElement } from 'react';
import { View } from 'react-native';
import { Text } from '@/components/common/Text';
import type { WalkBackend, WalkReport } from './frame-stats';

const BACKEND_LABELS = {
  'webgpu-native': 'WebGPU',
  'webview-webgpu': 'Web viewer, WebGPU',
  'webview-webgl2': 'Web viewer, WebGL2',
} as const satisfies Record<WalkBackend, string>;

interface VenueWalkHudProps {
  /** The latest numbers, or `null` before the first frame. */
  report: WalkReport | null;
  /** What to say while there are no numbers, such as the adapter check or a failure. */
  status: string;
  /** The spot whose Rent button was pressed last. */
  selected: string | null;
}

/**
 * The spike's read-out over the 3D view: which renderer and GPU drew the scene, the frame rate against the
 * 30 fps bar, frame times, draw calls and the spot whose Rent button was pressed last.
 *
 * @param props - The latest report, the status line and the rented spot.
 * @returns The read-out panel. It ignores touch.
 */
export function VenueWalkHud({ report, status, selected }: VenueWalkHudProps): ReactElement {
  return (
    <View
      pointerEvents="none"
      className="m-md gap-1 self-start rounded-lg bg-card/85 p-sm"
      accessible
      accessibilityLabel={report ? `${report.fps} frames per second` : status}
    >
      {report ? (
        <>
          <Text
            className={`font-allo-bold text-headline-md ${report.fps >= 30 ? 'text-primary-text' : 'text-destructive'}`}
          >
            {report.fps} fps
          </Text>
          <Text className="text-body-md text-muted-foreground">
            {BACKEND_LABELS[report.backend]} · {report.adapter}
          </Text>
          <Text className="text-body-md text-muted-foreground">
            Frame {report.frameP50} ms, p90 {report.frameP90}, worst {report.frameWorst}
          </Text>
          <Text className="text-body-md text-muted-foreground">
            {report.drawCalls} draws · {report.triangles} triangles · {report.width}x{report.height}
          </Text>
        </>
      ) : (
        <Text className="text-body-md">{status}</Text>
      )}
      {selected ? <Text className="text-body-md">Rent pressed on {selected}</Text> : null}
    </View>
  );
}
