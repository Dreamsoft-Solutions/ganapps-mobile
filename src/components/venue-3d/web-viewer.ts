/**
 * The web viewer: the same floor and the same walk session as the native canvas, drawn in a browser page.
 *
 * The app shows this page in a WebView on a phone with no WebGPU adapter. `scripts/build-venue-web-viewer.mjs`
 * bundles it into `assets/venue-3d/viewer.html`; Metro never imports this file.
 */
import * as THREE from 'three/webgpu';
import { createFrameStats, type FrameStats, type WalkBackend, type WalkReport } from './frame-stats';
import type { WalkInput } from './venue-walk';
import { createWalkSession, type WalkAnchor, type WalkFloor, type WalkSession } from './walk-session';
import type { WebViewerMessage, WebViewerOptions } from './web-viewer-messages';

declare global {
  interface Window {
    /** Starts the page with the app's options. The app calls it through `injectJavaScript` after `hello`. */
    __venueStart?: (options: WebViewerOptions) => void;
    /** Swaps the floor, or refreshes how its spots are selling. The app calls it through `injectJavaScript`. */
    __venueSetFloor?: (walk: WalkFloor) => void;
    ReactNativeWebView?: { postMessage: (message: string) => void };
  }
}

const REPORT_EVERY_MS = 500;
/** A press that moves less than this many pixels is a tap. */
const TAP_SLOP = 8;
const STICK_SIZE = 128;
const STICK_TRAVEL = 36;
/** The card is not moved for less than this many pixels. */
const ANCHOR_SLOP = 0.25;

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

/**
 * Asks the app for its options and waits for them. A script injected before the page loads is not reliable on
 * Android: once the page is cached it can run after this file does, so the page asks instead.
 */
function optionsFromApp(): Promise<WebViewerOptions> {
  return new Promise<WebViewerOptions>((resolve: (options: WebViewerOptions) => void): void => {
    window.__venueStart = resolve;
    post({ type: 'hello' });
  });
}

async function main(): Promise<void> {
  const options: WebViewerOptions = await optionsFromApp();
  const canvas: HTMLCanvasElement = document.createElement('canvas');
  document.body.append(canvas);

  const session: WalkSession = createWalkSession(options.walk);
  const stats: FrameStats = createFrameStats();
  const input: WalkInput = { strafe: 0, forward: 0 };
  document.body.append(
    makeStick((next: WalkInput): void => {
      input.strafe = next.strafe;
      input.forward = next.forward;
    }),
  );

  const renderer = new THREE.WebGPURenderer({ antialias: true, canvas, forceWebGL: options.forceWebGL });
  const resize = (): void => {
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, options.maxPixelRatio));
    renderer.setSize(window.innerWidth, window.innerHeight);
    session.resize(window.innerWidth, window.innerHeight);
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
    if (dragged) session.look(event.movementX, event.movementY);
  });
  canvas.addEventListener('pointerup', (event: PointerEvent): void => {
    if (dragged) return;
    const elementId: string | null = session.tap(
      (event.clientX / window.innerWidth) * 2 - 1,
      1 - (event.clientY / window.innerHeight) * 2,
    );
    post({ type: 'select', elementId });
  });

  window.__venueSetFloor = (walk: WalkFloor): void => {
    const before: string | null = session.picked();
    session.setFloor(walk);
    if (session.picked() !== before) post({ type: 'select', elementId: session.picked() });
  };

  let last = 0;
  let reportedAt = 0;
  let sent: WalkAnchor | null = null;
  let ready = false;
  await renderer.setAnimationLoop((time: number): void => {
    if (last > 0) stats.push(time - last);
    session.step(last > 0 ? time - last : 0, input, options.autoWalk);
    last = time;
    renderer.render(session.scene, session.camera);
    if (!ready) {
      ready = true;
      post({ type: 'ready' });
    }

    /** The card is the app's own view over this page, so it is told where the spot is. */
    const spot: WalkAnchor | null = session.anchor(window.innerWidth, window.innerHeight);
    if (spot) {
      /** Each message crosses to the app's JS thread: send one only when the card has to move. */
      const moved: boolean =
        sent === null ||
        sent.shown !== spot.shown ||
        Math.abs(sent.x - spot.x) > ANCHOR_SLOP ||
        Math.abs(sent.y - spot.y) > ANCHOR_SLOP;
      if (moved) {
        sent = spot;
        post({ type: 'anchor', ...spot });
      }
    } else if (sent !== null) {
      sent = null;
      post({ type: 'anchor', x: 0, y: 0, shown: false });
    }

    if (!options.report || time - reportedAt < REPORT_EVERY_MS) return;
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
  html, body { margin: 0; height: 100%; overflow: hidden; background: #dfe6dc; touch-action: none; user-select: none; }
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
