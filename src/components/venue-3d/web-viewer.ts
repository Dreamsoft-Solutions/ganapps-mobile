/**
 * The web viewer: the same scene file and the same `buildVenueScene`, drawn in a browser page.
 *
 * The app shows this page in a WebView on a phone with no WebGPU adapter. `scripts/build-venue-web-viewer.mjs`
 * bundles it into `assets/venue-3d/viewer.html`; Metro never imports this file.
 */
import * as THREE from 'three/webgpu';
import {
  applyCameraPose,
  type BuiltVenueScene,
  buildVenueScene,
  type CameraPose,
  pickTable,
} from './build-venue-scene';
import { createFrameStats, type FrameStats, type WalkBackend, type WalkReport } from './frame-stats';
import sceneJson from './venue-scene.json';
import { parseVenueScene } from './venue-scene.types';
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
import type { WebViewerMessage, WebViewerOptions } from './web-viewer-messages';

declare global {
  interface Window {
    __VENUE_WALK__?: Partial<WebViewerOptions>;
    ReactNativeWebView?: { postMessage: (message: string) => void };
  }
}

const REPORT_EVERY_MS = 500;
const MAX_STEP_SECONDS = 0.1;
/** A press that moves less than this many pixels is a tap. */
const TAP_SLOP = 8;
const STICK_SIZE = 128;
const STICK_TRAVEL = 36;

function post(message: WebViewerMessage): void {
  window.ReactNativeWebView?.postMessage(JSON.stringify(message));
}

/** The GPU the WebView reports through WebGL, which is the only name a page can read. */
function describeGpu(): string {
  const gl: WebGL2RenderingContext | null = document.createElement('canvas').getContext('webgl2');
  if (!gl) return 'no WebGL2';
  const info: WEBGL_debug_renderer_info | null = gl.getExtension('WEBGL_debug_renderer_info');
  const name: unknown = info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
  return typeof name === 'string' ? name : 'unnamed GPU';
}

function makeStick(onChange: (input: WalkInput) => void): HTMLElement {
  const base: HTMLDivElement = document.createElement('div');
  const knob: HTMLDivElement = document.createElement('div');
  base.className = 'stick';
  knob.className = 'knob';
  base.append(knob);
  const move = (event: PointerEvent): void => {
    const box: DOMRect = base.getBoundingClientRect();
    const dx: number = event.clientX - (box.left + box.width / 2);
    const dy: number = event.clientY - (box.top + box.height / 2);
    const scale: number = Math.min(1, STICK_TRAVEL / Math.max(1, Math.hypot(dx, dy)));
    knob.style.transform = `translate(${dx * scale}px, ${dy * scale}px)`;
    onChange({ strafe: (dx * scale) / STICK_TRAVEL, forward: (-dy * scale) / STICK_TRAVEL });
  };
  const release = (): void => {
    knob.style.transform = '';
    onChange({ strafe: 0, forward: 0 });
  };
  base.addEventListener('pointerdown', (event: PointerEvent): void => {
    base.setPointerCapture(event.pointerId);
    move(event);
  });
  base.addEventListener('pointermove', (event: PointerEvent): void => {
    if (base.hasPointerCapture(event.pointerId)) move(event);
  });
  base.addEventListener('pointerup', release);
  base.addEventListener('pointercancel', release);
  return base;
}

async function main(): Promise<void> {
  const options: WebViewerOptions = { autoWalk: false, forceWebGL: true, maxPixelRatio: 3, ...window.__VENUE_WALK__ };
  const canvas: HTMLCanvasElement = document.createElement('canvas');
  document.body.append(canvas);

  const built: BuiltVenueScene = buildVenueScene(parseVenueScene(sceneJson));
  const world: WalkWorld = createWalkWorld(built.floor);
  const pose: CameraPose = createWalkPose(built.floor);
  const auto: AutoWalk = createAutoWalk(world, built.floor);
  const stats: FrameStats = createFrameStats();
  const input: WalkInput = { strafe: 0, forward: 0 };
  document.body.append(
    makeStick((next: WalkInput): void => {
      input.strafe = next.strafe;
      input.forward = next.forward;
    }),
  );

  const camera = new THREE.PerspectiveCamera(70, window.innerWidth / window.innerHeight, 0.1, 120);
  const renderer = new THREE.WebGPURenderer({ antialias: true, canvas, forceWebGL: options.forceWebGL });
  const resize = (): void => {
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, options.maxPixelRatio));
    renderer.setSize(window.innerWidth, window.innerHeight);
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
  };
  resize();
  window.addEventListener('resize', resize);
  await renderer.init();
  const backend: WalkBackend =
    'isWebGPUBackend' in renderer.backend && renderer.backend.isWebGPUBackend === true
      ? 'webview-webgpu'
      : 'webview-webgl2';
  const adapter: string = describeGpu();

  let pressX = 0;
  let pressY = 0;
  let dragged = false;
  canvas.addEventListener('pointerdown', (event: PointerEvent): void => {
    canvas.setPointerCapture(event.pointerId);
    pressX = event.clientX;
    pressY = event.clientY;
    dragged = false;
  });
  canvas.addEventListener('pointermove', (event: PointerEvent): void => {
    if (!canvas.hasPointerCapture(event.pointerId)) return;
    if (Math.hypot(event.clientX - pressX, event.clientY - pressY) > TAP_SLOP) dragged = true;
    if (dragged) lookBy(pose, event.movementX, event.movementY);
  });
  canvas.addEventListener('pointerup', (event: PointerEvent): void => {
    if (dragged) return;
    const index: number | null = pickTable(
      built,
      camera,
      (event.clientX / window.innerWidth) * 2 - 1,
      1 - (event.clientY / window.innerHeight) * 2,
    );
    built.setSelectedTable(index);
    post({ type: 'select', label: index === null ? null : (built.tables[index]?.label ?? null) });
  });

  let last = 0;
  let reportedAt = 0;
  await renderer.setAnimationLoop((time: number): void => {
    if (last > 0) stats.push(time - last);
    const seconds: number = last > 0 ? Math.min((time - last) / 1000, MAX_STEP_SECONDS) : 0;
    last = time;
    if (options.autoWalk) stepAutoWalk(world, pose, auto, seconds);
    else stepWalk(world, pose, input, seconds);
    applyCameraPose(camera, pose);
    renderer.render(built.scene, camera);

    if (time - reportedAt < REPORT_EVERY_MS) return;
    reportedAt = time;
    const size: THREE.Vector2 = renderer.getDrawingBufferSize(new THREE.Vector2());
    const report: WalkReport = {
      backend,
      adapter,
      ...stats.read(),
      drawCalls: renderer.info.render.drawCalls,
      triangles: renderer.info.render.triangles,
      width: size.x,
      height: size.y,
    };
    post({ type: 'report', report });
  });
}

const style: HTMLStyleElement = document.createElement('style');
style.textContent = `
  html, body { margin: 0; height: 100%; overflow: hidden; background: #dfe9e4; touch-action: none; user-select: none; }
  canvas { display: block; width: 100%; height: 100%; touch-action: none; }
  .stick { position: fixed; left: 24px; bottom: 32px; width: ${STICK_SIZE}px; height: ${STICK_SIZE}px;
    border-radius: 50%; border: 1px solid #d5ded9; background: rgba(255, 255, 255, 0.7);
    display: flex; align-items: center; justify-content: center; touch-action: none; }
  .knob { width: 56px; height: 56px; border-radius: 50%; background: #22c55e; pointer-events: none; }
`;
document.head.append(style);

main().catch((error: unknown): void => {
  post({ type: 'failed', message: error instanceof Error ? error.message : String(error) });
});
