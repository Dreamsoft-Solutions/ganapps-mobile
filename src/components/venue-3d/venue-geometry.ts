/**
 * Plan geometry of a venue floor, shared by the 3D scene and the walk.
 *
 * The same file lives in ganapps-web (`src/components/layouts/venue-3d`) and ganapps-mobile
 * (`src/components/venue-3d`); change both together. Coordinates follow the 2D layout: metres, `x` to
 * the right, `y` down the plan, `rotation` clockwise in degrees about the element's centre.
 */

export type PlanPoint = readonly [number, number];

export type PlanElementKind = 'TABLE' | 'CHAIR' | 'AREA' | 'PLATFORM' | 'FLOOR_OUTLINE' | 'MARKER';

/** One placed element, as the layout API returns it. */
export interface PlanElement {
  id: string;
  kind: PlanElementKind;
  label?: string | null;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation?: number | null;
  rentable?: boolean | null;
  tableId?: string | null;
  /** A custom outline in plan coordinates; without it the element is its rotated rectangle. */
  points?: ReadonlyArray<PlanPoint> | null;
}

/** One floor, as the layout API returns it. */
export interface PlanFloor {
  id: string;
  name: string;
  position: number;
  width: number;
  height: number;
  elements: ReadonlyArray<PlanElement>;
}

/** A closed room outline and the Floor outline element it came from (none for the floor's own rectangle). */
export interface PlanRoom {
  elementId: string | null;
  polygon: ReadonlyArray<PlanPoint>;
}

/** One straight piece of wall. */
export interface WallSegment {
  elementId: string | null;
  from: PlanPoint;
  to: PlanPoint;
}

const EPSILON = 1e-6;

/** How high a Platform stands above its floor, in metres. The layout stores no height yet. */
export const PLATFORM_HEIGHT = 0.5;
/** Wall height in the walk, in metres. */
export const WALL_HEIGHT = 3;
/** How far apart stacked floors stand, in metres: a wall and the slab above it. */
export const FLOOR_GAP = 3.2;

/**
 * The centre of an element on the plan.
 *
 * @param element - The element
 * @returns Its centre in metres
 */
export function elementCentre(element: PlanElement): PlanPoint {
  return [element.x + element.width / 2, element.y + element.height / 2];
}

/**
 * An element's rotation in radians, clockwise on the plan.
 *
 * @param element - The element
 * @returns The angle in radians
 */
export function elementAngle(element: PlanElement): number {
  return ((element.rotation ?? 0) * Math.PI) / 180;
}

/**
 * Maps a plan point into an element's own frame, where the element is an unrotated box about the origin.
 *
 * @param element - The element
 * @param x - Plan x in metres
 * @param y - Plan y in metres
 * @returns The point relative to the element's centre and rotation
 */
export function toElementFrame(element: PlanElement, x: number, y: number): PlanPoint {
  const [cx, cy] = elementCentre(element);
  const angle = elementAngle(element);
  const dx = x - cx;
  const dy = y - cy;
  return [dx * Math.cos(angle) + dy * Math.sin(angle), -dx * Math.sin(angle) + dy * Math.cos(angle)];
}

/**
 * The four corners of an element's rotated rectangle.
 *
 * @param element - The element
 * @returns The corners in plan order
 */
export function elementCorners(element: PlanElement): PlanPoint[] {
  const [cx, cy] = elementCentre(element);
  const angle = elementAngle(element);
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const hw = element.width / 2;
  const hh = element.height / 2;
  const local: PlanPoint[] = [
    [-hw, -hh],
    [hw, -hh],
    [hw, hh],
    [-hw, hh],
  ];
  return local.map(([lx, ly]): PlanPoint => [cx + lx * cos - ly * sin, cy + lx * sin + ly * cos]);
}

/**
 * Whether a plan point is inside a polygon.
 *
 * @param polygon - The polygon's points
 * @param x - Plan x
 * @param y - Plan y
 * @returns True when the point is inside
 */
export function pointInPolygon(polygon: ReadonlyArray<PlanPoint>, x: number, y: number): boolean {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i, i += 1) {
    const [xi, yi] = polygon[i] as PlanPoint;
    const [xj, yj] = polygon[j] as PlanPoint;
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) {
      inside = !inside;
    }
  }
  return inside;
}

/**
 * The distance from a plan point to a segment.
 *
 * @param x - Plan x
 * @param y - Plan y
 * @param from - Segment start
 * @param to - Segment end
 * @returns The distance in metres
 */
export function distanceToSegment(x: number, y: number, from: PlanPoint, to: PlanPoint): number {
  const dx = to[0] - from[0];
  const dy = to[1] - from[1];
  const lengthSquared = dx * dx + dy * dy;
  const t =
    lengthSquared === 0 ? 0 : Math.max(0, Math.min(1, ((x - from[0]) * dx + (y - from[1]) * dy) / lengthSquared));
  return Math.hypot(x - (from[0] + t * dx), y - (from[1] + t * dy));
}

function distanceToPolygon(polygon: ReadonlyArray<PlanPoint>, x: number, y: number): number {
  let best = Number.POSITIVE_INFINITY;
  for (let i = 0; i < polygon.length; i += 1) {
    const from = polygon[i] as PlanPoint;
    const to = polygon[(i + 1) % polygon.length] as PlanPoint;
    best = Math.min(best, distanceToSegment(x, y, from, to));
  }
  return best;
}

/**
 * The rooms of a floor: one per Floor outline, or the floor's own rectangle when it has none.
 *
 * @param floor - The floor
 * @returns The rooms to wall in
 */
export function floorRooms(floor: PlanFloor): PlanRoom[] {
  const rooms: PlanRoom[] = floor.elements
    .filter((element: PlanElement): boolean => element.kind === 'FLOOR_OUTLINE')
    .map((element: PlanElement): PlanRoom => {
      const custom = element.points ?? [];
      return {
        elementId: element.id,
        polygon: custom.length >= 3 ? custom : elementCorners(element),
      };
    });
  if (rooms.length > 0) return rooms;
  return [
    {
      elementId: null,
      polygon: [
        [0, 0],
        [floor.width, 0],
        [floor.width, floor.height],
        [0, floor.height],
      ],
    },
  ];
}

/** Where segment a-b crosses segment c-d, as a fraction along a-b, or null when they do not cross. */
function crossing(a: PlanPoint, b: PlanPoint, c: PlanPoint, d: PlanPoint): number | null {
  const rx = b[0] - a[0];
  const ry = b[1] - a[1];
  const sx = d[0] - c[0];
  const sy = d[1] - c[1];
  const denominator = rx * sy - ry * sx;
  if (Math.abs(denominator) < EPSILON) return null;
  const t = ((c[0] - a[0]) * sy - (c[1] - a[1]) * sx) / denominator;
  const u = ((c[0] - a[0]) * ry - (c[1] - a[1]) * rx) / denominator;
  return t > EPSILON && t < 1 - EPSILON && u >= 0 && u <= 1 ? t : null;
}

/**
 * The walls of a set of rooms. Where two rooms overlap, the wall pieces inside the other room are left
 * out, so overlapping outlines join into one space.
 *
 * @param rooms - The rooms from {@link floorRooms}
 * @returns The wall pieces to draw and collide with
 */
export function wallSegments(rooms: ReadonlyArray<PlanRoom>): WallSegment[] {
  const walls: WallSegment[] = [];
  rooms.forEach((room: PlanRoom, roomIndex: number): void => {
    const others = rooms.filter((_other: PlanRoom, index: number): boolean => index !== roomIndex);
    for (let i = 0; i < room.polygon.length; i += 1) {
      const from = room.polygon[i] as PlanPoint;
      const to = room.polygon[(i + 1) % room.polygon.length] as PlanPoint;
      const cuts: number[] = [0, 1];
      for (const other of others) {
        for (let j = 0; j < other.polygon.length; j += 1) {
          const t = crossing(
            from,
            to,
            other.polygon[j] as PlanPoint,
            other.polygon[(j + 1) % other.polygon.length] as PlanPoint,
          );
          if (t !== null) cuts.push(t);
        }
      }
      cuts.sort((left: number, right: number): number => left - right);
      for (let k = 0; k + 1 < cuts.length; k += 1) {
        const start = cuts[k] as number;
        const end = cuts[k + 1] as number;
        if (end - start < 1e-4) continue;
        const middle = (start + end) / 2;
        const mx = from[0] + (to[0] - from[0]) * middle;
        const my = from[1] + (to[1] - from[1]) * middle;
        const swallowed = others.some(
          (other: PlanRoom): boolean =>
            pointInPolygon(other.polygon, mx, my) && distanceToPolygon(other.polygon, mx, my) > 1e-3,
        );
        if (swallowed) continue;
        walls.push({
          elementId: room.elementId,
          from: [from[0] + (to[0] - from[0]) * start, from[1] + (to[1] - from[1]) * start],
          to: [from[0] + (to[0] - from[0]) * end, from[1] + (to[1] - from[1]) * end],
        });
      }
    }
  });
  return walls;
}

/**
 * The plan bounds of a set of rooms.
 *
 * @param rooms - The rooms
 * @returns The smallest box that holds them
 */
export function roomBounds(rooms: ReadonlyArray<PlanRoom>): {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
} {
  const points = rooms.flatMap((room: PlanRoom): ReadonlyArray<PlanPoint> => room.polygon);
  const xs = points.map(([x]: PlanPoint): number => x);
  const ys = points.map(([, y]: PlanPoint): number => y);
  return {
    minX: Math.min(...xs),
    minY: Math.min(...ys),
    maxX: Math.max(...xs),
    maxY: Math.max(...ys),
  };
}
