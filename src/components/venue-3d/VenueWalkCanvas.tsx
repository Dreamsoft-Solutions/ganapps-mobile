import type { ReactElement, ReactNode } from 'react';
import { useCallback, useEffect, useRef } from 'react';
import { PixelRatio, StyleSheet, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { Canvas, type CanvasRef, type RNCanvasContext } from 'react-native-webgpu';
import * as THREE from 'three/webgpu';
import { createFrameStats, type FrameStats, type WalkReport } from './frame-stats';
import type { WalkInput } from './venue-walk';
import { createWalkSession, type WalkAnchor, type WalkFloor, type WalkSession } from './walk-session';
import type { WalkCardAnchor } from './WalkSpotCard';
import { WalkJoystick } from './WalkJoystick';

/** How often the frame numbers go to the HUD, in milliseconds. */
const REPORT_EVERY_MS = 500;
/** How often they also go to the device log, for runs read over `adb logcat`. */
const LOG_EVERY_MS = 5000;

/** What the WebGPU view tells its screen. */
export type VenueWalkStatus =
  | { kind: 'starting' }
  /** The phone has no WebGPU adapter: draw the web viewer or 2D instead. */
  | { kind: 'no-adapter' }
  | { kind: 'running'; adapter: string }
  | { kind: 'failed'; message: string };

/** Rendering choices the spike measures against each other. */
export interface VenueWalkKnobs {
  /** Android backing view. A `SurfaceView` skips a composition pass. */
  backingView: 'TextureView' | 'SurfaceView';
  /** 4x MSAA. */
  antialias: boolean;
  /** Upper bound on the device pixel ratio the scene is drawn at. */
  maxPixelRatio: number;
}

interface VenueWalkCanvasProps {
  /** The floor to walk and how its spots are selling. Keep its identity stable: a new object rebuilds the floor. */
  walk: WalkFloor;
  knobs: VenueWalkKnobs;
  /** Walks the scripted lap instead of reading the joystick. */
  autoWalk: boolean;
  /** Where the picked spot's card points, written every frame. */
  anchor: WalkCardAnchor;
  onStatus: (status: VenueWalkStatus) => void;
  /** Frame numbers twice a second. Leave it out and none are measured or logged. */
  onReport?: (report: WalkReport) => void;
  /** A tap picked a rentable spot (its element id), or missed them all (`null`). */
  onSelect: (elementId: string | null) => void;
}

/** A three.js object that keeps `dispose`/`release` listeners. */
interface ListenerHolder {
  _listeners?: Record<string, unknown>;
}

function isListenerHolder(value: unknown): value is ListenerHolder {
  return typeof value === 'object' && value !== null && '_listeners' in value;
}

/**
 * Tears a renderer down so its GPU resources can be collected.
 *
 * `dispose()` stops three's own frame loop. In three r184 the shared `QuadMesh` geometry still holds listeners
 * that root the disposed backend, so they are cleared here; that is safe while the app has one live renderer.
 * From the react-native-webgpu 0.26 example app (wcandillon/react-native-webgpu#445).
 */
function disposeRenderer(renderer: THREE.WebGPURenderer): void {
  void renderer.setAnimationLoop(null);
  renderer.dispose();
  const geometry: THREE.BufferGeometry = new THREE.QuadMesh().geometry;
  for (const target of [geometry, geometry.index, ...Object.values(geometry.attributes)]) {
    if (isListenerHolder(target)) target._listeners = {};
  }
}

/** What one measured open of the view made, held weakly so a memory run can tell what was never let go. */
interface OpenedWalk {
  renderer: WeakRef<THREE.WebGPURenderer>;
  device: WeakRef<GPUDevice>;
  session: WeakRef<WalkSession>;
}

const openedWalks: OpenedWalk[] = [];

/** How many measured opens of the view there were, and how many of their objects are still in memory. */
export interface HeldWalks {
  opened: number;
  renderers: number;
  devices: number;
  sessions: number;
}

/**
 * Counts what earlier measured opens of the view still hold. Read it after the view closed and garbage was
 * collected: anything above zero was not let go. Only opens with an `onReport` handler are counted.
 *
 * @returns The number of measured opens and of their renderers, devices and sessions still in memory
 */
export function heldWalks(): HeldWalks {
  const alive = (pick: (walk: OpenedWalk) => WeakRef<object>): number =>
    openedWalks.filter((walk: OpenedWalk): boolean => pick(walk).deref() !== undefined).length;
  return {
    opened: openedWalks.length,
    renderers: alive((walk: OpenedWalk): WeakRef<object> => walk.renderer),
    devices: alive((walk: OpenedWalk): WeakRef<object> => walk.device),
    sessions: alive((walk: OpenedWalk): WeakRef<object> => walk.session),
  };
}

function describeAdapter(info: GPUAdapterInfo): string {
  const parts: string[] = [info.vendor, info.architecture, info.device, info.description].filter(
    (part: string): boolean => part.length > 0,
  );
  return parts.length > 0 ? parts.join(' / ') : 'unnamed adapter';
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

interface LookSurfaceProps {
  /** A one-finger drag, in pixels since the last event. */
  onLook: (dx: number, dy: number) => void;
  /** A tap, in the surface's own coordinates. */
  onTap: (x: number, y: number) => void;
  children: ReactNode;
}

/** The touch surface over the canvas: a drag looks around, a tap picks. Both run on the JS thread, with the frame loop. */
function LookSurface({ onLook, onTap, children }: LookSurfaceProps): ReactElement {
  const look = Gesture.Pan()
    .runOnJS(true)
    .maxPointers(1)
    .onChange((event): void => onLook(event.changeX, event.changeY));
  const tap = Gesture.Tap()
    .runOnJS(true)
    .onEnd((event, success): void => {
      if (success) onTap(event.x, event.y);
    });
  return <GestureDetector gesture={Gesture.Exclusive(look, tap)}>{children}</GestureDetector>;
}

/**
 * A Ganap's venue drawn by three.js on WebGPU, with the walk controls over it: a joystick to walk, a drag to look
 * and a tap to pick a rentable Table or Area.
 *
 * It asks for its own adapter and device, apart from the one Skia shares with Ganapps Glass, and frees both on
 * unmount. A phone with no adapter reports `no-adapter` and draws nothing.
 *
 * @param props - The floor, the rendering knobs, the auto-walk switch, the card anchor and the status, report and
 * pick handlers.
 * @returns The canvas with its controls.
 */
export function VenueWalkCanvas({
  walk,
  knobs,
  autoWalk,
  anchor,
  onStatus,
  onReport,
  onSelect,
}: VenueWalkCanvasProps): ReactElement {
  const canvasRef = useRef<CanvasRef>(null);
  const inputRef = useRef<WalkInput>({ strafe: 0, forward: 0 });
  const autoWalkRef = useRef<boolean>(autoWalk);
  const walkRef = useRef<WalkFloor>(walk);
  const sessionRef = useRef<WalkSession | null>(null);
  const pickRef = useRef<((x: number, y: number) => void) | null>(null);
  const handlersRef = useRef({ onStatus, onReport, onSelect });

  useEffect((): void => {
    autoWalkRef.current = autoWalk;
    handlersRef.current = { onStatus, onReport, onSelect };
  });

  useEffect((): void => {
    walkRef.current = walk;
    sessionRef.current?.setFloor(walk);
  }, [walk]);

  const { antialias, backingView, maxPixelRatio } = knobs;
  useEffect((): (() => void) => {
    let cancelled = false;
    let stop: (() => void) | undefined;

    const start = (context: RNCanvasContext, device: GPUDevice, adapter: string): (() => void) => {
      const canvas = context.canvas as HTMLCanvasElement;
      const pixelRatio: number = Math.min(PixelRatio.get(), maxPixelRatio);
      const viewWidth: number = canvas.clientWidth;
      const viewHeight: number = canvas.clientHeight;
      canvas.width = Math.round(viewWidth * pixelRatio);
      canvas.height = Math.round(viewHeight * pixelRatio);

      const session: WalkSession = createWalkSession(walkRef.current);
      session.resize(viewWidth, viewHeight);
      const stats: FrameStats = createFrameStats();
      const renderer = new THREE.WebGPURenderer({ antialias, canvas, context, device });
      sessionRef.current = session;
      if (handlersRef.current.onReport) {
        openedWalks.push({
          renderer: new WeakRef(renderer),
          device: new WeakRef(device),
          session: new WeakRef(session),
        });
      }
      pickRef.current = (x: number, y: number): void => {
        handlersRef.current.onSelect(session.tap((x / viewWidth) * 2 - 1, 1 - (y / viewHeight) * 2));
      };

      let last = 0;
      let reportedAt = 0;
      let loggedAt = 0;
      let carded = false;
      const frame = (time: number): void => {
        if (last > 0) stats.push(time - last);
        session.step(last > 0 ? time - last : 0, inputRef.current, autoWalkRef.current);
        last = time;
        renderer.render(session.scene, session.camera);
        context.present();

        /** Shared values, not state: the card follows on the UI thread and React renders nothing per frame. */
        const spot: WalkAnchor | null = session.anchor(viewWidth, viewHeight);
        if (spot) {
          anchor.x.set(spot.x);
          anchor.y.set(spot.y);
          anchor.shown.set(spot.shown);
        } else if (carded) {
          anchor.shown.set(false);
        }
        carded = spot !== null;

        const report = handlersRef.current.onReport;
        if (!report || time - reportedAt < REPORT_EVERY_MS) return;
        reportedAt = time;
        const numbers: WalkReport = {
          backend: 'webgpu-native',
          adapter,
          ...stats.read(),
          drawCalls: renderer.info.render.drawCalls,
          triangles: renderer.info.render.triangles,
          width: canvas.width,
          height: canvas.height,
        };
        report(numbers);
        if (time - loggedAt >= LOG_EVERY_MS) {
          loggedAt = time;
          console.log(`[venue3d] ${JSON.stringify(numbers)}`);
        }
      };
      renderer.setAnimationLoop(frame).then(
        (): void => handlersRef.current.onStatus({ kind: 'running', adapter }),
        (error: unknown): void => handlersRef.current.onStatus({ kind: 'failed', message: messageOf(error) }),
      );

      return (): void => {
        sessionRef.current = null;
        pickRef.current = null;
        anchor.shown.set(false);
        /** The scene first, while the renderer can still let go of what it holds for each texture and shape. */
        void renderer.setAnimationLoop(null);
        session.dispose();
        disposeRenderer(renderer);
        /**
         * One device per open, destroyed here. Sharing one across opens is worse: three hangs each renderer on the
         * device's `lost` promise, so a device that lives on keeps every closed renderer and its scene in memory.
         */
        device.destroy();
      };
    };

    const boot = async (): Promise<void> => {
      handlersRef.current.onStatus({ kind: 'starting' });
      const adapter: GPUAdapter | null = await navigator.gpu.requestAdapter();
      if (cancelled) return;
      if (!adapter) {
        console.log('[venue3d] no WebGPU adapter');
        handlersRef.current.onStatus({ kind: 'no-adapter' });
        return;
      }
      const name: string = describeAdapter(adapter.info);
      console.log(`[venue3d] adapter ${name}`);
      const device: GPUDevice = await adapter.requestDevice();
      device.addEventListener('uncapturederror', (event: GPUUncapturedErrorEvent): void => {
        console.log(`[venue3d] gpu error ${event.error.message}`);
      });
      void device.lost.then((lost: GPUDeviceLostInfo): void => {
        /** `destroyed` is our own teardown; anything else took the device away from us. */
        console.log(`[venue3d] device lost (${lost.reason}) ${lost.message}`);
        if (!cancelled) handlersRef.current.onStatus({ kind: 'failed', message: `GPU device lost: ${lost.message}` });
      });

      /** The canvas has no context until it is laid out: retry each frame until it does. */
      const waitForCanvas = (): void => {
        if (cancelled) {
          device.destroy();
          return;
        }
        const context: RNCanvasContext | null = canvasRef.current?.getContext('webgpu') ?? null;
        const laidOut: boolean =
          context !== null &&
          (context.canvas as HTMLCanvasElement).clientWidth > 0 &&
          (context.canvas as HTMLCanvasElement).clientHeight > 0;
        if (context === null || !laidOut) {
          requestAnimationFrame(waitForCanvas);
          return;
        }
        try {
          stop = start(context, device, name);
        } catch (error: unknown) {
          device.destroy();
          handlersRef.current.onStatus({ kind: 'failed', message: messageOf(error) });
        }
      };
      waitForCanvas();
    };

    boot().catch((error: unknown): void => {
      console.log(`[venue3d] failed ${messageOf(error)}`);
      if (!cancelled) handlersRef.current.onStatus({ kind: 'failed', message: messageOf(error) });
    });

    return (): void => {
      cancelled = true;
      stop?.();
    };
    /** `backingView` is listed because its change remounts the canvas, which needs a new renderer. */
  }, [anchor, antialias, backingView, maxPixelRatio]);

  const handleLook = useCallback((dx: number, dy: number): void => {
    sessionRef.current?.look(dx, dy);
  }, []);
  const handleTap = useCallback((x: number, y: number): void => pickRef.current?.(x, y), []);
  const handleStick = useCallback((input: WalkInput): void => {
    inputRef.current = input;
  }, []);

  return (
    <View style={StyleSheet.absoluteFill}>
      <LookSurface onLook={handleLook} onTap={handleTap}>
        <View
          style={StyleSheet.absoluteFill}
          accessible
          accessibilityLabel="3D venue"
          accessibilityHint="Drag to look around. Tap a table or area to see it."
        >
          {/** The backing view is fixed at mount, so a change remounts the canvas. */}
          <Canvas
            key={backingView}
            ref={canvasRef}
            style={StyleSheet.absoluteFill}
            android={{ backingView, opaque: true }}
          />
        </View>
      </LookSurface>
      <View className="absolute bottom-8 left-6">
        <WalkJoystick onChange={handleStick} />
      </View>
    </View>
  );
}
