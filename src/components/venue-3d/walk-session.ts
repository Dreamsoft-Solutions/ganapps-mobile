import * as THREE from 'three/webgpu';
import {
  applyWalkPose,
  type BuiltFloor,
  buildVenueFloor,
  createVenueKit,
  createVenueStage,
  pickElement,
  type SpotTint,
  type VenueKit,
} from './build-venue-scene';
import type { PlanFloor } from './venue-geometry';
import {
  type AutoWalk,
  canStand,
  createAutoWalk,
  createWalkPose,
  createWalkWorld,
  lookBy,
  stepAutoWalk,
  stepWalk,
  type WalkInput,
  type WalkPose,
  type WalkWorld,
} from './venue-walk';

/** How far above a spot its card floats, in metres. */
const CARD_LIFT = 0.45;
/** A frame longer than this is clamped, so a stall never throws the walker through a wall. */
const MAX_STEP_SECONDS = 0.1;
const FIELD_OF_VIEW = 70;
/** How much of a drag turns the head. A phone held upright sees a narrow slice, so the mouse's rate spins it too fast. */
const TOUCH_LOOK = 0.6;

/** One floor to walk, with how each of its rentable Tables and Areas is selling. */
export interface WalkFloor {
  floor: PlanFloor;
  /** By element id. Only these elements can be picked. */
  tints: Readonly<Record<string, SpotTint>>;
}

/** Where on the view a spot's card points, in the view's own units from its top-left corner. */
export interface WalkAnchor {
  x: number;
  y: number;
  /** `false` while the spot is behind the walker. */
  shown: boolean;
}

/** One walk through a venue: the scene, the walker and the picked spot. The host owns the renderer. */
export interface WalkSession {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  /** Swaps the floor being walked. A different floor clears the pick and starts the walker at its entrance side. */
  setFloor: (next: WalkFloor) => void;
  /** Tells the camera the view's shape. */
  resize: (width: number, height: number) => void;
  /** Turns the walker's head by a drag, in pixels. The view moves with the finger. */
  look: (dx: number, dy: number) => void;
  /**
   * Picks the rentable spot under a tap, or clears the pick when the tap misses them all.
   * `ndcX` and `ndcY` run from -1 to 1 across and up the view.
   */
  tap: (ndcX: number, ndcY: number) => string | null;
  /** Moves the walker by one frame and places the camera. Call it before drawing. */
  step: (milliseconds: number, input: WalkInput, auto: boolean) => void;
  /** The picked spot's element id. */
  picked: () => string | null;
  /** Where the picked spot's card points on a view of this size, or `null` with no pick. */
  anchor: (width: number, height: number) => WalkAnchor | null;
  /** Frees the scene. Dispose the renderer after it. */
  dispose: () => void;
}

/**
 * Starts a walk. The native canvas and the web viewer both drive one of these, so the two draw and behave the same.
 *
 * @param first - The floor to start on.
 * @returns The session.
 */
export function createWalkSession(first: WalkFloor): WalkSession {
  const scene: THREE.Scene = createVenueStage();
  const camera = new THREE.PerspectiveCamera(FIELD_OF_VIEW, 1, 0.1, 200);
  const kit: VenueKit = createVenueKit();
  const projected = new THREE.Vector3();
  let current: WalkFloor = first;
  let built: BuiltFloor | null = null;
  let world: WalkWorld = createWalkWorld(first.floor);
  let pose: WalkPose = createWalkPose(world);
  let auto: AutoWalk = createAutoWalk(world, pose);
  let picked: string | null = null;

  const build = (next: WalkFloor): void => {
    if (built) {
      scene.remove(built.group);
      built.dispose();
    }
    const kept: string | null =
      next.floor.id === current.floor.id && picked !== null && picked in next.tints ? picked : null;
    current = next;
    built = buildVenueFloor(kit, next.floor, {
      outlineBar: 0.02,
      spotStates: new Map<string, SpotTint>(Object.entries(next.tints)),
    });
    scene.add(built.group);
    world = createWalkWorld(next.floor);
    if (!canStand(world, pose.planX, pose.planY)) pose = createWalkPose(world);
    auto = createAutoWalk(world, pose);
    /** The same floor rebuilt, as when what is left changes, keeps the buyer's pick. */
    picked = kept;
    built.setSelected(kept);
    applyWalkPose(camera, pose);
  };
  build(first);

  return {
    scene,
    camera,
    setFloor: (next: WalkFloor): void => {
      /** A new floor is a new room: start again from its entrance side. */
      if (next.floor.id !== current.floor.id) pose = createWalkPose(createWalkWorld(next.floor));
      build(next);
    },
    resize: (width: number, height: number): void => {
      camera.aspect = width / Math.max(1, height);
      camera.updateProjectionMatrix();
    },
    /** The view follows the finger, as a map or a street-level photo does: dragging right brings in what is on the left. */
    look: (dx: number, dy: number): void => lookBy(pose, -dx * TOUCH_LOOK, -dy * TOUCH_LOOK),
    tap: (ndcX: number, ndcY: number): string | null => {
      if (!built) return null;
      camera.updateMatrixWorld();
      picked = pickElement(built, camera, ndcX, ndcY, (id: string): boolean => id in current.tints);
      built.setSelected(picked);
      return picked;
    },
    step: (milliseconds: number, input: WalkInput, autoWalk: boolean): void => {
      const seconds: number = Math.min(Math.max(milliseconds, 0) / 1000, MAX_STEP_SECONDS);
      if (autoWalk) stepAutoWalk(world, pose, auto, seconds);
      else stepWalk(world, pose, input, seconds);
      applyWalkPose(camera, pose);
    },
    picked: (): string | null => picked,
    anchor: (width: number, height: number): WalkAnchor | null => {
      const point: THREE.Vector3 | null = picked === null ? null : (built?.anchorOf(picked) ?? null);
      if (!point) return null;
      camera.updateMatrixWorld();
      projected.copy(point);
      projected.y += CARD_LIFT;
      projected.project(camera);
      return {
        x: (projected.x * 0.5 + 0.5) * width,
        y: (-projected.y * 0.5 + 0.5) * height,
        shown: projected.z < 1,
      };
    },
    dispose: (): void => {
      if (built) {
        scene.remove(built.group);
        built.dispose();
        built = null;
      }
      kit.dispose();
    },
  };
}
