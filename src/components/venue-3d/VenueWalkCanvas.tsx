import type { ReactElement, ReactNode } from 'react';
import { useCallback, useEffect, useRef } from 'react';
import { PixelRatio, StyleSheet, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { Canvas, type CanvasRef, type RNCanvasContext } from 'react-native-webgpu';
import * as THREE from 'three/webgpu';
import {
  applyCameraPose,
  type BuiltVenueScene,
  buildVenueScene,
  type CameraPose,
  pickTable,
} from './build-venue-scene';
import { createFrameStats, type FrameStats, type WalkReport } from './frame-stats';
import type { TableElement, VenueSceneFile } from './venue-scene.types';
import {
  type AutoWalk,
  createAutoWalk,
  createWalkPose,
  createWalkWorld,
  lookBy,
  stepAutoWalk,
  stepWalk,
  type WalkInput,
  type WalkWorld,
} from './venue-walk';
import { WalkJoystick } from './WalkJoystick';

/** How often the frame numbers go to the HUD, in milliseconds. */
const REPORT_EVERY_MS = 500;
/** How often they also go to the device log, for runs read over `adb logcat`. */
const LOG_EVERY_MS = 5000;
/** A frame longer than this is clamped, so a stall never throws the walker through a wall. */
const MAX_STEP_SECONDS = 0.1;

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
  file: VenueSceneFile;
  knobs: VenueWalkKnobs;
  /** Walks the scripted lap instead of reading the joystick. */
  autoWalk: boolean;
  onStatus: (status: VenueWalkStatus) => void;
  onReport: (report: WalkReport) => void;
  /** A tap picked a Table, or missed them all (`null`). */
  onSelect: (table: TableElement | null) => void;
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
 * The venue drawn by three.js on WebGPU, with the walk controls over it: a joystick to walk, a drag to look and
 * a tap to pick a Table.
 *
 * It asks for its own adapter and device, apart from the one Skia shares with Ganapps Glass, and frees both on
 * unmount. A phone with no adapter reports `no-adapter` and draws nothing.
 *
 * @param props - The scene file, the rendering knobs, the auto-walk switch and the status, report and pick handlers.
 * @returns The canvas with its controls.
 */
export function VenueWalkCanvas({
  file,
  knobs,
  autoWalk,
  onStatus,
  onReport,
  onSelect,
}: VenueWalkCanvasProps): ReactElement {
  const canvasRef = useRef<CanvasRef>(null);
  const inputRef = useRef<WalkInput>({ strafe: 0, forward: 0 });
  const autoWalkRef = useRef<boolean>(autoWalk);
  const poseRef = useRef<CameraPose | null>(null);
  const pickRef = useRef<((x: number, y: number) => void) | null>(null);
  const handlersRef = useRef({ onStatus, onReport, onSelect });

  useEffect((): void => {
    autoWalkRef.current = autoWalk;
    handlersRef.current = { onStatus, onReport, onSelect };
  });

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

      const built: BuiltVenueScene = buildVenueScene(file);
      const world: WalkWorld = createWalkWorld(built.floor);
      const pose: CameraPose = createWalkPose(built.floor);
      const auto: AutoWalk = createAutoWalk(world, built.floor);
      const stats: FrameStats = createFrameStats();
      const camera = new THREE.PerspectiveCamera(70, viewWidth / viewHeight, 0.1, 120);
      const renderer = new THREE.WebGPURenderer({ antialias, canvas, context, device });
      poseRef.current = pose;
      pickRef.current = (x: number, y: number): void => {
        const index: number | null = pickTable(built, camera, (x / viewWidth) * 2 - 1, 1 - (y / viewHeight) * 2);
        built.setSelectedTable(index);
        handlersRef.current.onSelect(index === null ? null : (built.tables[index] ?? null));
      };

      let last = 0;
      let reportedAt = 0;
      let loggedAt = 0;
      const frame = (time: number): void => {
        if (last > 0) stats.push(time - last);
        const seconds: number = last > 0 ? Math.min((time - last) / 1000, MAX_STEP_SECONDS) : 0;
        last = time;
        if (autoWalkRef.current) stepAutoWalk(world, pose, auto, seconds);
        else stepWalk(world, pose, inputRef.current, seconds);
        applyCameraPose(camera, pose);
        renderer.render(built.scene, camera);
        context.present();

        if (time - reportedAt < REPORT_EVERY_MS) return;
        reportedAt = time;
        const report: WalkReport = {
          backend: 'webgpu-native',
          adapter,
          ...stats.read(),
          drawCalls: renderer.info.render.drawCalls,
          triangles: renderer.info.render.triangles,
          width: canvas.width,
          height: canvas.height,
        };
        handlersRef.current.onReport(report);
        if (time - loggedAt >= LOG_EVERY_MS) {
          loggedAt = time;
          console.log(`[venue3d] ${JSON.stringify(report)}`);
        }
      };
      renderer.setAnimationLoop(frame).then(
        (): void => handlersRef.current.onStatus({ kind: 'running', adapter }),
        (error: unknown): void => handlersRef.current.onStatus({ kind: 'failed', message: messageOf(error) }),
      );

      return (): void => {
        poseRef.current = null;
        pickRef.current = null;
        disposeRenderer(renderer);
        built.dispose();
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
  }, [file, antialias, backingView, maxPixelRatio]);

  const handleLook = useCallback((dx: number, dy: number): void => {
    if (poseRef.current) lookBy(poseRef.current, dx, dy);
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
          accessibilityHint="Drag to look around. Tap a table to pick it."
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
