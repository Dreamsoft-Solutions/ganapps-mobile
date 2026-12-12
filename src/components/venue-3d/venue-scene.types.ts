/**
 * The 3D scene file of a venue layout (spike, ganapps-home#328).
 *
 * It is the 2D layout's element model (`VenueElement` in `ticketing.types.ts`: `x`/`y` are the top-left corner
 * in metres, `y` runs down the plan, `rotation` is clockwise degrees about the centre) plus what 3D needs: the
 * Floor outline's polygon and a Platform's elevation. The web builder and both viewers read this one shape.
 */

/** A point on the plan, `[x, y]` in metres. */
export type ScenePoint = readonly [number, number];

interface SceneElementBase {
  id: string;
  label?: string | null;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation?: number | null;
}

/** The custom shape of the place. `points` is the wall line, in order. */
export interface FloorOutlineElement extends SceneElementBase {
  kind: 'FLOOR_OUTLINE';
  points: readonly ScenePoint[];
}

/** A raised level. `elevation` is its height above the floor, in metres. */
export interface PlatformElement extends SceneElementBase {
  kind: 'PLATFORM';
  elevation: number;
}

/** A Table a buyer can pick. */
export interface TableElement extends SceneElementBase {
  kind: 'TABLE';
  rentable?: boolean | null;
}

/** A Chair. It faces up the plan (`-y`) before `rotation`. */
export interface ChairElement extends SceneElementBase {
  kind: 'CHAIR';
  tableId?: string | null;
}

/** Every element the 3D spike draws. */
export type VenueSceneElement = FloorOutlineElement | PlatformElement | TableElement | ChairElement;

/** The kinds the 3D spike draws. */
export type VenueSceneKind = VenueSceneElement['kind'];

/** The element type for one kind, such as `SceneElementOf<'TABLE'>`. */
export type SceneElementOf<K extends VenueSceneKind> = Extract<VenueSceneElement, { kind: K }>;

/** Where the walker starts: a point on the plan and a heading in clockwise degrees, 0 facing up the plan. */
export interface SceneSpawn {
  x: number;
  y: number;
  heading: number;
}

/** One floor of the venue. */
export interface VenueSceneFloor {
  id: string;
  name: string;
  width: number;
  height: number;
  spawn: SceneSpawn;
  elements: VenueSceneElement[];
}

/** The scene file. */
export interface VenueSceneFile {
  version: 1;
  units: 'm';
  floors: VenueSceneFloor[];
}

const SCENE_KINDS: readonly VenueSceneKind[] = ['FLOOR_OUTLINE', 'PLATFORM', 'TABLE', 'CHAIR'];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function isScenePoint(value: unknown): value is ScenePoint {
  return Array.isArray(value) && value.length === 2 && isFiniteNumber(value[0]) && isFiniteNumber(value[1]);
}

function isSceneElement(value: unknown): value is VenueSceneElement {
  if (!isRecord(value) || typeof value.id !== 'string') return false;
  if (!SCENE_KINDS.some((kind: VenueSceneKind): boolean => kind === value.kind)) return false;
  if (![value.x, value.y, value.width, value.height].every(isFiniteNumber)) return false;
  if (value.kind === 'FLOOR_OUTLINE') {
    return Array.isArray(value.points) && value.points.length >= 3 && value.points.every(isScenePoint);
  }
  return value.kind !== 'PLATFORM' || isFiniteNumber(value.elevation);
}

function isSceneFloor(value: unknown): value is VenueSceneFloor {
  if (!isRecord(value) || typeof value.id !== 'string' || typeof value.name !== 'string') return false;
  const spawn: unknown = value.spawn;
  if (!isRecord(spawn) || ![spawn.x, spawn.y, spawn.heading].every(isFiniteNumber)) return false;
  return (
    isFiniteNumber(value.width) &&
    isFiniteNumber(value.height) &&
    Array.isArray(value.elements) &&
    value.elements.every(isSceneElement)
  );
}

/**
 * Checks an unknown value against the scene file shape.
 *
 * @param input - Parsed JSON from the scene file.
 * @returns The same value, typed.
 * @throws Error when the value is not a version 1 scene file with at least one floor.
 * @example
 * const file = parseVenueScene(JSON.parse(text));
 */
export function parseVenueScene(input: unknown): VenueSceneFile {
  if (
    !isRecord(input) ||
    input.version !== 1 ||
    input.units !== 'm' ||
    !Array.isArray(input.floors) ||
    input.floors.length === 0 ||
    !input.floors.every(isSceneFloor)
  ) {
    throw new Error('Not a version 1 venue scene file');
  }
  return { version: 1, units: 'm', floors: input.floors };
}

/**
 * Picks the elements of one kind from a floor.
 *
 * @param floor - The floor to read.
 * @param kind - The element kind wanted.
 * @returns The floor's elements of that kind, in file order.
 */
export function elementsOf<K extends VenueSceneKind>(floor: VenueSceneFloor, kind: K): SceneElementOf<K>[] {
  return floor.elements.filter((element: VenueSceneElement): element is SceneElementOf<K> => element.kind === kind);
}
