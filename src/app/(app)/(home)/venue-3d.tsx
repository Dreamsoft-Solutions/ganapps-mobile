import { useLocalSearchParams, useRouter } from 'expo-router';
import type { ReactElement } from 'react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { PixelRatio, Platform, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Chip } from '@/components/common/Chip';
import { Empty } from '@/components/common/Empty';
import { ScreenHeader } from '@/components/navigation/ScreenHeader';
import type { WalkReport } from '@/components/venue-3d/frame-stats';
import { VenueWalk } from '@/components/venue-3d/VenueWalk';
import { heldWalks, type VenueWalkKnobs, type VenueWalkStatus } from '@/components/venue-3d/VenueWalkCanvas';
import { VenueWalkHud } from '@/components/venue-3d/VenueWalkHud';
import { createTestVenue, type TestVenue } from '@/components/venue-3d/venue-test-layout';
import { type WalkSpot, walkSpotsOf } from '@/components/venue-3d/walk-spots';
import { Spacing } from '@/constants/theme';
import { useFeatureFlag } from '@/hooks/useFeatureFlag';

/** How many web-viewer reports pass between device-log lines (reports arrive twice a second). */
const WEB_LOG_EVERY = 10;

/** The route's query params: each `1` switches a measurement on, so a run can be opened by deep link. */
type VenueWalkParams = Partial<Record<'auto' | 'web' | 'surface' | 'lowres' | 'noaa' | 'gc', string>>;

/** How long after the view closes its garbage is collected, so the renderer's own teardown has finished. */
const COLLECT_AFTER_MS = 500;

function isCollector(value: unknown): value is () => void {
  return typeof value === 'function';
}

/**
 * Runs Hermes' collector when the engine exposes one, so a memory reading counts what is held and not garbage,
 * then logs what earlier opens of the native view still hold.
 */
function collectGarbage(): void {
  const collect: unknown = Reflect.get(globalThis, 'gc');
  if (!isCollector(collect)) {
    console.log('[venue3d] this engine exposes no collector');
    return;
  }
  collect();
  console.log(`[venue3d] held ${JSON.stringify(heldWalks())}`);
}

function statusLine(status: VenueWalkStatus, web: boolean): string {
  if (web) return 'Loading the web viewer';
  if (status.kind === 'failed') return `3D could not start: ${status.message}`;
  return status.kind === 'no-adapter' ? 'This phone has no WebGPU adapter' : 'Checking the graphics adapter';
}

/**
 * The 3D venue walk's test bench (ganapps-home#328), behind `feature_venue_layouts_3d`.
 *
 * Walks one stress layout (a hall with a stage, a lounge, 50 tables and 400 chairs) with the same {@link VenueWalk}
 * a buyer gets from a Ganap's ticket screen. The read-out shows the adapter, the renderer and the frame rate
 * against the 30 fps bar; the switches change what is measured.
 *
 * Opens from Settings, or by deep link for scripted runs: `ganappsmobile://venue-3d?auto=1` walks a fixed lap,
 * `web=1` forces the web viewer, `surface=1` draws on a SurfaceView, `lowres=1` caps the pixel ratio at 1,
 * `noaa=1` turns MSAA off, and `gc=1` collects garbage after the view closes and logs what is still held, for
 * memory runs.
 *
 * @returns The 3D view with its read-out and switches, or a notice while the flag is off.
 */
export default function VenueWalkRoute(): ReactElement {
  const params = useLocalSearchParams<VenueWalkParams>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const flagOn: boolean = useFeatureFlag('feature_venue_layouts_3d');
  const venue: TestVenue = useMemo((): TestVenue => createTestVenue(), []);
  const spots: WalkSpot[] = useMemo((): WalkSpot[] => walkSpotsOf(venue.layout, venue.types), [venue]);

  const [autoWalk, setAutoWalk] = useState<boolean>(params.auto === '1');
  const [forceWeb, setForceWeb] = useState<boolean>(params.web === '1');
  const [surface, setSurface] = useState<boolean>(params.surface === '1');
  const [lowRes, setLowRes] = useState<boolean>(params.lowres === '1');
  const [antialias, setAntialias] = useState<boolean>(params.noaa !== '1');
  const [status, setStatus] = useState<VenueWalkStatus>({ kind: 'starting' });
  const [report, setReport] = useState<WalkReport | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const webReports = useRef<number>(0);

  const collectOnClose: boolean = params.gc === '1';
  useEffect((): (() => void) | undefined => {
    if (!collectOnClose) return undefined;
    return (): void => {
      setTimeout(collectGarbage, COLLECT_AFTER_MS);
    };
  }, [collectOnClose]);

  const maxPixelRatio: number = lowRes ? 1 : PixelRatio.get();
  const knobs: VenueWalkKnobs = useMemo(
    (): VenueWalkKnobs => ({ backingView: surface ? 'SurfaceView' : 'TextureView', antialias, maxPixelRatio }),
    [surface, antialias, maxPixelRatio],
  );
  const web: boolean = forceWeb || status.kind === 'no-adapter' || status.kind === 'failed';

  const handleRent = useCallback((spot: WalkSpot): void => setSelected(spot.title), []);
  const handleReport = useCallback((next: WalkReport): void => {
    setReport(next);
    /** The native canvas logs its own numbers; the web viewer's only reach the device log from here. */
    if (next.backend === 'webgpu-native') return;
    webReports.current += 1;
    if (webReports.current % WEB_LOG_EVERY === 0) console.log(`[venue3d] ${JSON.stringify(next)}`);
  }, []);
  /** Switches change what draws, so the old numbers no longer describe the screen. */
  const toggle = (set: (update: (value: boolean) => boolean) => void): (() => void) => {
    return (): void => {
      setReport(null);
      set((value: boolean): boolean => !value);
    };
  };

  const header = <ScreenHeader title="3D venue walk" onBack={router.back} backHint="Returns to the previous screen" />;

  if (!flagOn) {
    return (
      <View className="flex-1 bg-background">
        {header}
        <Empty message="The 3D venue walk is not available in the app yet." />
      </View>
    );
  }

  return (
    <View className="flex-1 bg-background">
      {header}
      <View className="flex-1 overflow-hidden">
        <VenueWalk
          layout={venue.layout}
          spots={spots}
          onRent={handleRent}
          knobs={knobs}
          autoWalk={autoWalk}
          forceWeb={forceWeb}
          onReport={handleReport}
          onStatus={setStatus}
        />
        <View pointerEvents="none" className="absolute left-0 top-10">
          <VenueWalkHud report={report} status={statusLine(status, web)} selected={selected} />
        </View>
      </View>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        className="grow-0"
        contentContainerStyle={{
          gap: Spacing.sm,
          paddingHorizontal: Spacing.md,
          paddingTop: Spacing.sm,
          paddingBottom: insets.bottom + Spacing.sm,
        }}
      >
        <Chip label="Auto walk" role="switch" selected={autoWalk} onPress={toggle(setAutoWalk)} />
        <Chip
          label="Web viewer"
          role="switch"
          selected={web}
          disabled={status.kind === 'no-adapter'}
          onPress={toggle(setForceWeb)}
        />
        <Chip label="Low resolution" role="switch" selected={lowRes} onPress={toggle(setLowRes)} />
        {web ? null : (
          <>
            <Chip label="Smooth edges" role="switch" selected={antialias} onPress={toggle(setAntialias)} />
            {Platform.OS === 'android' ? (
              <Chip label="Surface view" role="switch" selected={surface} onPress={toggle(setSurface)} />
            ) : null}
          </>
        )}
      </ScrollView>
    </View>
  );
}
