/**
 * The first-person walk over a venue floor: where the walker can stand, and how a frame of input moves them.
 *
 * The same file lives in ganapps-web (`src/components/layouts/venue-3d`) and ganapps-mobile
 * (`src/components/venue-3d`); change both together. It has no three.js and no DOM, so it runs anywhere.
 */
import {
  distanceToSegment,
  floorRooms,
  PLATFORM_HEIGHT,
  type PlanElement,
  type PlanFloor,
  type PlanPoint,
  type PlanRoom,
  pointInPolygon,
  roomBounds,
  toElementFrame,
  type WallSegment,
  wallSegments,
} from './venue-geometry';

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

/** A walker's eye: `planX`/`planY` on the plan, `eye` metres above the floor, angles in radians. */
export interface WalkPose {
  planX: number;
  planY: number;
  eye: number;
  /** Clockwise from up the plan. */
  yaw: number;
  /** Positive looks up. */
  pitch: number;
}

/** What the walker can collide with on one floor. */
export interface WalkWorld {
  rooms: ReadonlyArray<PlanRoom>;
  walls: ReadonlyArray<WallSegment>;
  /** Tables and Chairs, each blocking as the ellipse the 2D layout draws. */
  blockers: ReadonlyArray<PlanElement>;
  platforms: ReadonlyArray<PlanElement>;
}

/** Joystick or keyboard input: `strafe` right and `forward`, each from -1 to 1. */
export interface WalkInput {
  strafe: number;
  forward: number;
}

/** A scripted lap for repeatable frame-rate runs: the corners to walk to and the one being walked to. */
export interface AutoWalk {
  waypoints: ReadonlyArray<PlanPoint>;
  next: number;
}

/**
 * Collects a floor's collision shapes: its rooms and walls, each Table and Chair, and its Platforms.
 *
 * @param floor - The floor to walk on
 * @returns The floor's collision world
 */
export function createWalkWorld(floor: PlanFloor): WalkWorld {
  const rooms = floorRooms(floor);
  return {
    rooms,
    walls: wallSegments(rooms),
    blockers: floor.elements.filter(
      (element: PlanElement): boolean => element.kind === 'TABLE' || element.kind === 'CHAIR',
    ),
    platforms: floor.elements.filter((element: PlanElement): boolean => element.kind === 'PLATFORM'),
  };
}

/**
 * Says whether the walker's body fits at a point: inside a room, clear of the walls and of every Table
 * and Chair.
 *
 * @param world - The floor's collision world
 * @param x - Plan x, in metres
 * @param y - Plan y, in metres
 * @returns `true` when the walker can stand there
 */
export function canStand(world: WalkWorld, x: number, y: number): boolean {
  if (!world.rooms.some((room: PlanRoom): boolean => pointInPolygon(room.polygon, x, y))) {
    return false;
  }
  for (const wall of world.walls) {
    if (distanceToSegment(x, y, wall.from, wall.to) < WALKER_RADIUS) {
      return false;
    }
  }
  for (const blocker of world.blockers) {
    const [localX, localY] = toElementFrame(blocker, x, y);
    const reachX = blocker.width / 2 + WALKER_RADIUS;
    const reachY = blocker.height / 2 + WALKER_RADIUS;
    if ((localX / reachX) ** 2 + (localY / reachY) ** 2 < 1) return false;
  }
  return true;
}

/**
 * Stands the walker on the floor: at `spawn` when given and free, else at the free spot nearest the
 * middle of the floor's lower edge, looking up the plan.
 *
 * @param world - The floor's collision world
 * @param spawn - A preferred start, with its heading in degrees clockwise from up the plan
 * @returns The starting pose
 */
export function createWalkPose(world: WalkWorld, spawn?: { x: number; y: number; heading: number }): WalkPose {
  const pose = (x: number, y: number, heading: number): WalkPose => ({
    planX: x,
    planY: y,
    eye: EYE_HEIGHT,
    yaw: (heading * Math.PI) / 180,
    pitch: 0,
  });
  if (spawn && canStand(world, spawn.x, spawn.y)) {
    return pose(spawn.x, spawn.y, spawn.heading);
  }
  const bounds = roomBounds(world.rooms);
  const targetX = (bounds.minX + bounds.maxX) / 2;
  const targetY = bounds.maxY - 1.2;
  let best: PlanPoint | null = null;
  let bestDistance = Number.POSITIVE_INFINITY;
  for (let x = bounds.minX; x <= bounds.maxX; x += 0.5) {
    for (let y = bounds.minY; y <= bounds.maxY; y += 0.5) {
      const distance = Math.hypot(x - targetX, y - targetY);
      if (distance < bestDistance && canStand(world, x, y)) {
        best = [x, y];
        bestDistance = distance;
      }
    }
  }
  return pose(best?.[0] ?? targetX, best?.[1] ?? targetY, 0);
}

function platformLift(world: WalkWorld, x: number, y: number): number {
  for (const platform of world.platforms) {
    const [localX, localY] = toElementFrame(platform, x, y);
    if (Math.abs(localX) <= platform.width / 2 && Math.abs(localY) <= platform.height / 2) {
      return PLATFORM_HEIGHT;
    }
  }
  return 0;
}

/**
 * Moves the walker for one frame. Each axis is tried on its own, so a blocked walker slides along the
 * wall or the furniture instead of stopping. Stepping onto a Platform raises the eye.
 *
 * @param world - The floor's collision world
 * @param pose - The walker, changed in place
 * @param input - Joystick or keyboard input
 * @param seconds - Time since the last frame
 */
export function stepWalk(world: WalkWorld, pose: WalkPose, input: WalkInput, seconds: number): void {
  const length = Math.hypot(input.strafe, input.forward);
  if (length > 0.001) {
    const gain = (WALK_SPEED * seconds) / Math.max(1, length);
    const sin = Math.sin(pose.yaw);
    const cos = Math.cos(pose.yaw);
    /** Forward is (sin, -cos) on the plan and right is (cos, sin): yaw runs clockwise from up the plan. */
    const dx = (input.forward * sin + input.strafe * cos) * gain;
    const dy = (-input.forward * cos + input.strafe * sin) * gain;
    if (canStand(world, pose.planX + dx, pose.planY)) pose.planX += dx;
    if (canStand(world, pose.planX, pose.planY + dy)) pose.planY += dy;
  }
  const targetEye = EYE_HEIGHT + platformLift(world, pose.planX, pose.planY);
  pose.eye += (targetEye - pose.eye) * Math.min(1, EYE_FOLLOW * seconds);
}

/**
 * Turns the walker's head by a drag.
 *
 * @param pose - The walker, changed in place
 * @param dx - Pixels dragged right
 * @param dy - Pixels dragged down
 */
export function lookBy(pose: WalkPose, dx: number, dy: number): void {
  pose.yaw += dx * LOOK_SENSITIVITY;
  pose.pitch = Math.min(MAX_PITCH, Math.max(-MAX_PITCH, pose.pitch - dy * LOOK_SENSITIVITY));
}

/**
 * Plans a lap around the floor and through its middle, kept to points the walker can stand on.
 *
 * @param world - The floor's collision world
 * @param start - Where the lap begins
 * @returns The lap, starting at its first corner
 */
export function createAutoWalk(world: WalkWorld, start: WalkPose): AutoWalk {
  const bounds = roomBounds(world.rooms);
  const inset = 1.25;
  const left = bounds.minX + inset;
  const right = bounds.maxX - inset;
  const depth = bounds.maxY - bounds.minY;
  const candidates: PlanPoint[] = [
    [start.planX, start.planY],
    [left, start.planY],
    [left, bounds.minY + depth * 0.4],
    [right, bounds.minY + depth * 0.4],
    [right, bounds.minY + depth * (2 / 3)],
    [left, bounds.minY + depth * (2 / 3)],
    [left, start.planY],
  ];
  return {
    waypoints: candidates.filter(([x, y]: PlanPoint): boolean => canStand(world, x, y)),
    next: 0,
  };
}

/**
 * Walks one frame of the scripted lap: turns toward the next corner at a fixed rate and walks forward.
 *
 * @param world - The floor's collision world
 * @param pose - The walker, changed in place
 * @param auto - The lap, advanced in place when a corner is reached
 * @param seconds - Time since the last frame
 */
export function stepAutoWalk(world: WalkWorld, pose: WalkPose, auto: AutoWalk, seconds: number): void {
  const target = auto.waypoints[auto.next];
  if (!target) return;
  const dx = target[0] - pose.planX;
  const dy = target[1] - pose.planY;
  if (Math.hypot(dx, dy) < AUTO_ARRIVE_DISTANCE) {
    auto.next = (auto.next + 1) % auto.waypoints.length;
    return;
  }
  const wanted = Math.atan2(dx, -dy);
  const turn = Math.atan2(Math.sin(wanted - pose.yaw), Math.cos(wanted - pose.yaw));
  const maxTurn = AUTO_TURN_SPEED * seconds;
  pose.yaw += Math.min(maxTurn, Math.max(-maxTurn, turn));
  pose.pitch += (-0.12 - pose.pitch) * Math.min(1, 4 * seconds);
  /** Turn on the spot first, so the lap never cuts a corner into the furniture. */
  stepWalk(world, pose, { strafe: 0, forward: Math.abs(turn) < 0.5 ? 1 : 0 }, seconds);
}
