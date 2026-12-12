import type { CameraPose } from './build-venue-scene';
import {
  elementsOf,
  type PlatformElement,
  type ScenePoint,
  type VenueSceneElement,
  type VenueSceneFloor,
} from './venue-scene.types';

/** The walker's body radius, in metres. */
const WALKER_RADIUS = 0.3;
const EYE_HEIGHT = 1.6;
const WALK_SPEED = 2.4;
/** Radians of turn per pixel dragged. */
const LOOK_SENSITIVITY = 0.005;
const MAX_PITCH = 1.2;
/** How fast the eye follows a step onto or off a Platform, per second. */
const EYE_FOLLOW = 8;
const AUTO_TURN_SPEED = 1.8;
const AUTO_ARRIVE_DISTANCE = 0.4;

/** A round obstacle on the plan. */
interface Disc {
  x: number;
  y: number;
  radius: number;
}

/** What the walker can collide with on one floor. */
export interface WalkWorld {
  outline: readonly ScenePoint[];
  discs: readonly Disc[];
  platforms: readonly PlatformElement[];
}

/** Joystick input: `strafe` right and `forward`, each from -1 to 1. */
export interface WalkInput {
  strafe: number;
  forward: number;
}

/** A scripted lap for repeatable frame-rate runs: the corners to walk to and the one being walked to. */
export interface AutoWalk {
  waypoints: readonly ScenePoint[];
  next: number;
}

function discOf(element: VenueSceneElement): Disc {
  return {
    x: element.x + element.width / 2,
    y: element.y + element.height / 2,
    radius: Math.max(element.width, element.height) / 2,
  };
}

/**
 * Collects a floor's collision shapes: the Floor outline as a polygon and each Table and Chair as a disc.
 *
 * @param floor - The floor to walk on.
 * @returns The floor's collision world.
 */
export function createWalkWorld(floor: VenueSceneFloor): WalkWorld {
  const outline: readonly ScenePoint[] = elementsOf(floor, 'FLOOR_OUTLINE')[0]?.points ?? [
    [0, 0],
    [floor.width, 0],
    [floor.width, floor.height],
    [0, floor.height],
  ];
  return {
    outline,
    discs: [...elementsOf(floor, 'TABLE'), ...elementsOf(floor, 'CHAIR')].map(discOf),
    platforms: elementsOf(floor, 'PLATFORM'),
  };
}

/**
 * Stands the walker at the floor's spawn point.
 *
 * @param floor - The floor to walk on.
 * @returns The starting pose.
 */
export function createWalkPose(floor: VenueSceneFloor): CameraPose {
  return {
    planX: floor.spawn.x,
    planY: floor.spawn.y,
    eye: EYE_HEIGHT,
    yaw: (floor.spawn.heading * Math.PI) / 180,
    pitch: 0,
  };
}

function insidePolygon(points: readonly ScenePoint[], x: number, y: number): boolean {
  let inside = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i, i += 1) {
    const [ax, ay]: ScenePoint = points[i] ?? [0, 0];
    const [bx, by]: ScenePoint = points[j] ?? [0, 0];
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) inside = !inside;
  }
  return inside;
}

function distanceToSegment(x: number, y: number, [ax, ay]: ScenePoint, [bx, by]: ScenePoint): number {
  const dx: number = bx - ax;
  const dy: number = by - ay;
  const lengthSquared: number = dx * dx + dy * dy;
  const t: number = lengthSquared === 0 ? 0 : Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / lengthSquared));
  return Math.hypot(x - (ax + t * dx), y - (ay + t * dy));
}

/**
 * Says whether the walker's body fits at a point: inside the Floor outline, clear of its walls and of every
 * Table and Chair.
 *
 * @param world - The floor's collision world.
 * @param x - Plan x, in metres.
 * @param y - Plan y, in metres.
 * @returns `true` when the walker can stand there.
 */
export function canStand(world: WalkWorld, x: number, y: number): boolean {
  if (!insidePolygon(world.outline, x, y)) return false;
  for (let i = 0; i < world.outline.length; i += 1) {
    const a: ScenePoint | undefined = world.outline[i];
    const b: ScenePoint | undefined = world.outline[(i + 1) % world.outline.length];
    if (a && b && distanceToSegment(x, y, a, b) < WALKER_RADIUS) return false;
  }
  for (const disc of world.discs) {
    const reach: number = disc.radius + WALKER_RADIUS;
    const dx: number = x - disc.x;
    const dy: number = y - disc.y;
    if (dx * dx + dy * dy < reach * reach) return false;
  }
  return true;
}

function platformElevation(world: WalkWorld, x: number, y: number): number {
  let elevation = 0;
  for (const platform of world.platforms) {
    const angle: number = (-(platform.rotation ?? 0) * Math.PI) / 180;
    const dx: number = x - (platform.x + platform.width / 2);
    const dy: number = y - (platform.y + platform.height / 2);
    const localX: number = dx * Math.cos(angle) - dy * Math.sin(angle);
    const localY: number = dx * Math.sin(angle) + dy * Math.cos(angle);
    if (Math.abs(localX) <= platform.width / 2 && Math.abs(localY) <= platform.height / 2) {
      elevation = Math.max(elevation, platform.elevation);
    }
  }
  return elevation;
}

/**
 * Moves the walker for one frame. Each axis is tried on its own, so a blocked walker slides along the wall or
 * the furniture instead of stopping. Stepping onto a Platform raises the eye.
 *
 * @param world - The floor's collision world.
 * @param pose - The walker, changed in place.
 * @param input - Joystick input.
 * @param seconds - Time since the last frame.
 */
export function stepWalk(world: WalkWorld, pose: CameraPose, input: WalkInput, seconds: number): void {
  const length: number = Math.hypot(input.strafe, input.forward);
  if (length > 0.001) {
    const gain: number = (WALK_SPEED * seconds) / Math.max(1, length);
    const sin: number = Math.sin(pose.yaw);
    const cos: number = Math.cos(pose.yaw);
    /** Forward is (sin, -cos) on the plan and right is (cos, sin): yaw runs clockwise from up the plan. */
    const dx: number = (input.forward * sin + input.strafe * cos) * gain;
    const dy: number = (-input.forward * cos + input.strafe * sin) * gain;
    if (canStand(world, pose.planX + dx, pose.planY)) pose.planX += dx;
    if (canStand(world, pose.planX, pose.planY + dy)) pose.planY += dy;
  }
  const targetEye: number = EYE_HEIGHT + platformElevation(world, pose.planX, pose.planY);
  pose.eye += (targetEye - pose.eye) * Math.min(1, EYE_FOLLOW * seconds);
}

/**
 * Turns the walker's head by a drag.
 *
 * @param pose - The walker, changed in place.
 * @param dx - Pixels dragged right.
 * @param dy - Pixels dragged down.
 */
export function lookBy(pose: CameraPose, dx: number, dy: number): void {
  pose.yaw += dx * LOOK_SENSITIVITY;
  pose.pitch = Math.min(MAX_PITCH, Math.max(-MAX_PITCH, pose.pitch - dy * LOOK_SENSITIVITY));
}

/**
 * Plans a lap around the floor's bounding box and through its middle, kept to points the walker can stand on.
 *
 * @param world - The floor's collision world.
 * @param floor - The floor to walk on.
 * @returns The lap, starting at its first corner.
 */
export function createAutoWalk(world: WalkWorld, floor: VenueSceneFloor): AutoWalk {
  const inset = 1.25;
  const candidates: ScenePoint[] = [
    [floor.spawn.x, floor.spawn.y],
    [inset, floor.spawn.y],
    [inset, floor.height * 0.4],
    [floor.width - inset, floor.height * 0.4],
    [floor.width - inset, floor.height * (2 / 3)],
    [inset, floor.height * (2 / 3)],
    [inset, floor.spawn.y],
  ];
  return {
    waypoints: candidates.filter(([x, y]: ScenePoint): boolean => canStand(world, x, y)),
    next: 0,
  };
}

/**
 * Walks one frame of the scripted lap: turns toward the next corner at a fixed rate and walks forward.
 *
 * @param world - The floor's collision world.
 * @param pose - The walker, changed in place.
 * @param auto - The lap, advanced in place when a corner is reached.
 * @param seconds - Time since the last frame.
 */
export function stepAutoWalk(world: WalkWorld, pose: CameraPose, auto: AutoWalk, seconds: number): void {
  const target: ScenePoint | undefined = auto.waypoints[auto.next];
  if (!target) return;
  const dx: number = target[0] - pose.planX;
  const dy: number = target[1] - pose.planY;
  if (Math.hypot(dx, dy) < AUTO_ARRIVE_DISTANCE) {
    auto.next = (auto.next + 1) % auto.waypoints.length;
    return;
  }
  const wanted: number = Math.atan2(dx, -dy);
  const turn: number = Math.atan2(Math.sin(wanted - pose.yaw), Math.cos(wanted - pose.yaw));
  const maxTurn: number = AUTO_TURN_SPEED * seconds;
  pose.yaw += Math.min(maxTurn, Math.max(-maxTurn, turn));
  pose.pitch += (-0.12 - pose.pitch) * Math.min(1, 4 * seconds);
  /** Turn on the spot first, so the lap never cuts a corner into the furniture. */
  stepWalk(world, pose, { strafe: 0, forward: Math.abs(turn) < 0.5 ? 1 : 0 }, seconds);
}
