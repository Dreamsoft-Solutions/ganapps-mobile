import * as THREE from 'three/webgpu';
import {
  type ChairElement,
  elementsOf,
  type FloorOutlineElement,
  type ScenePoint,
  type TableElement,
  type VenueSceneFile,
  type VenueSceneFloor,
} from './venue-scene.types';

/** Wall height along the Floor outline, in metres. */
const WALL_HEIGHT = 3;
const WALL_THICKNESS = 0.15;
const TABLE_TOP_Y = 0.74;
const TABLE_TOP_THICKNESS = 0.06;
const SEAT_HEIGHT = 0.45;
const CHAIR_BACK_HEIGHT = 0.45;
const CHAIR_BACK_DEPTH = 0.06;

const PALETTE = {
  sky: 0xdfe9e4,
  floor: 0xb9c6bf,
  wall: 0xf3f6f4,
  platform: 0x1f2937,
  table: 0xffffff,
  tableSelected: 0x22c55e,
  pedestal: 0x56665f,
  chair: 0x166534,
} as const satisfies Record<string, number>;

/** What {@link buildVenueScene} hands back to a viewer. */
export interface BuiltVenueScene {
  scene: THREE.Scene;
  /** The floor the scene was built from. */
  floor: VenueSceneFloor;
  /** The Tables, in instance order: `tables[i]` is instance `i` of every mesh in `tablePickTargets`. */
  tables: TableElement[];
  /** The instanced Table meshes to raycast against for tap-to-select. */
  tablePickTargets: THREE.InstancedMesh[];
  /** Tints one Table as selected, or clears the selection with `null`. */
  setSelectedTable: (index: number | null) => void;
  /** Frees every geometry and material the scene owns. */
  dispose: () => void;
}

/** Plan rotation (clockwise degrees, `y` down) as a rotation about the world's up axis. */
function planQuaternion(rotation: number | null | undefined): THREE.Quaternion {
  return new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), (-(rotation ?? 0) * Math.PI) / 180);
}

function centreX(element: { x: number; width: number }): number {
  return element.x + element.width / 2;
}

function centreZ(element: { y: number; height: number }): number {
  return element.y + element.height / 2;
}

/**
 * Builds the whole 3D venue from a scene file: floor, walls, Platforms and the instanced Tables and Chairs.
 *
 * Plain three.js with no React and no DOM, so the app (WebGPU) and the web viewer (in a WebView) run the same
 * function on the same file. The plan's `x` maps to world `x`, the plan's `y` to world `z`, and `y` is up.
 * Tables and Chairs are four `InstancedMesh`es, so furniture costs four draw calls at any count.
 *
 * @param file - The scene file, already checked by `parseVenueScene`.
 * @param floorIndex - Which floor to build. Defaults to the first.
 * @returns The scene, its pick targets, the selection setter and `dispose`.
 * @example
 * const built = buildVenueScene(parseVenueScene(sceneJson));
 * renderer.render(built.scene, camera);
 */
export function buildVenueScene(file: VenueSceneFile, floorIndex = 0): BuiltVenueScene {
  const floor: VenueSceneFloor | undefined = file.floors[floorIndex];
  if (!floor) throw new Error(`The scene file has no floor ${floorIndex}`);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(PALETTE.sky);
  const owned: { dispose: () => void }[] = [];
  const own = <T extends { dispose: () => void }>(resource: T): T => {
    owned.push(resource);
    return resource;
  };
  const lambert = (color: number, side: THREE.Side = THREE.FrontSide): THREE.MeshLambertMaterial =>
    own(new THREE.MeshLambertMaterial({ color, side }));

  scene.add(new THREE.HemisphereLight(0xffffff, 0x6b7a72, 1.6));
  const sun = new THREE.DirectionalLight(0xffffff, 1.4);
  sun.position.set(floor.width * 0.3, 20, floor.height * 0.2);
  scene.add(sun);

  const outline: FloorOutlineElement | undefined = elementsOf(floor, 'FLOOR_OUTLINE')[0];
  const points: readonly ScenePoint[] = outline?.points ?? [
    [0, 0],
    [floor.width, 0],
    [floor.width, floor.height],
    [0, floor.height],
  ];

  /** ShapeGeometry lies in XY facing +Z; turning it onto XZ leaves it facing down, hence DoubleSide. */
  const shape = new THREE.Shape(points.map(([x, y]: ScenePoint): THREE.Vector2 => new THREE.Vector2(x, y)));
  const ground = new THREE.Mesh(
    own(new THREE.ShapeGeometry(shape).rotateX(Math.PI / 2)),
    lambert(PALETTE.floor, THREE.DoubleSide),
  );
  scene.add(ground);

  const position = new THREE.Vector3();
  const scale = new THREE.Vector3();
  const matrix = new THREE.Matrix4();
  const unitBox = own(new THREE.BoxGeometry(1, 1, 1));

  const walls = own(new THREE.InstancedMesh(unitBox, lambert(PALETTE.wall), points.length));
  points.forEach(([x, y]: ScenePoint, index: number): void => {
    const [nextX, nextY]: ScenePoint = points[(index + 1) % points.length] ?? [x, y];
    const quaternion = new THREE.Quaternion().setFromAxisAngle(
      new THREE.Vector3(0, 1, 0),
      -Math.atan2(nextY - y, nextX - x),
    );
    position.set((x + nextX) / 2, WALL_HEIGHT / 2, (y + nextY) / 2);
    scale.set(Math.hypot(nextX - x, nextY - y) + WALL_THICKNESS, WALL_HEIGHT, WALL_THICKNESS);
    walls.setMatrixAt(index, matrix.compose(position, quaternion, scale));
  });
  scene.add(walls);

  const platformMaterial = lambert(PALETTE.platform);
  for (const platform of elementsOf(floor, 'PLATFORM')) {
    const mesh = new THREE.Mesh(unitBox, platformMaterial);
    mesh.position.set(centreX(platform), platform.elevation / 2, centreZ(platform));
    mesh.quaternion.copy(planQuaternion(platform.rotation));
    mesh.scale.set(platform.width, platform.elevation, platform.height);
    scene.add(mesh);
  }

  const tables: TableElement[] = elementsOf(floor, 'TABLE');
  const tableCount: number = Math.max(tables.length, 1);
  const tops = own(
    new THREE.InstancedMesh(
      own(new THREE.CylinderGeometry(0.5, 0.5, TABLE_TOP_THICKNESS, 24)),
      lambert(0xffffff),
      tableCount,
    ),
  );
  const pedestals = own(
    new THREE.InstancedMesh(
      own(new THREE.CylinderGeometry(0.07, 0.22, TABLE_TOP_Y, 10)),
      lambert(PALETTE.pedestal),
      tableCount,
    ),
  );
  const tableColor = new THREE.Color(PALETTE.table);
  const selectedColor = new THREE.Color(PALETTE.tableSelected);
  tables.forEach((table: TableElement, index: number): void => {
    const quaternion: THREE.Quaternion = planQuaternion(table.rotation);
    position.set(centreX(table), TABLE_TOP_Y + TABLE_TOP_THICKNESS / 2, centreZ(table));
    tops.setMatrixAt(index, matrix.compose(position, quaternion, scale.set(table.width, 1, table.height)));
    tops.setColorAt(index, tableColor);
    position.setY(TABLE_TOP_Y / 2);
    pedestals.setMatrixAt(index, matrix.compose(position, quaternion, scale.set(1, 1, 1)));
  });
  tops.count = tables.length;
  pedestals.count = tables.length;
  scene.add(tops, pedestals);

  const chairs: ChairElement[] = elementsOf(floor, 'CHAIR');
  const chairCount: number = Math.max(chairs.length, 1);
  const chairMaterial = lambert(PALETTE.chair);
  const seats = own(new THREE.InstancedMesh(unitBox, chairMaterial, chairCount));
  const backs = own(new THREE.InstancedMesh(unitBox, chairMaterial, chairCount));
  const backOffset = new THREE.Vector3();
  chairs.forEach((chair: ChairElement, index: number): void => {
    const quaternion: THREE.Quaternion = planQuaternion(chair.rotation);
    position.set(centreX(chair), SEAT_HEIGHT / 2, centreZ(chair));
    seats.setMatrixAt(index, matrix.compose(position, quaternion, scale.set(chair.width, SEAT_HEIGHT, chair.height)));
    /** The back sits on the side away from where the chair faces: down the plan (+z) before rotation. */
    backOffset.set(0, 0, chair.height / 2 - CHAIR_BACK_DEPTH / 2).applyQuaternion(quaternion);
    position.add(backOffset).setY(SEAT_HEIGHT + CHAIR_BACK_HEIGHT / 2);
    backs.setMatrixAt(
      index,
      matrix.compose(position, quaternion, scale.set(chair.width, CHAIR_BACK_HEIGHT, CHAIR_BACK_DEPTH)),
    );
  });
  seats.count = chairs.length;
  backs.count = chairs.length;
  scene.add(seats, backs);

  let selected: number | null = null;
  const setSelectedTable = (index: number | null): void => {
    if (selected !== null) tops.setColorAt(selected, tableColor);
    selected = index !== null && index >= 0 && index < tables.length ? index : null;
    if (selected !== null) tops.setColorAt(selected, selectedColor);
    if (tops.instanceColor) tops.instanceColor.needsUpdate = true;
  };

  return {
    scene,
    floor,
    tables,
    tablePickTargets: [tops, pedestals],
    setSelectedTable,
    dispose: (): void => {
      for (const resource of owned) resource.dispose();
    },
  };
}

/** A walker's eye, in world space: `planX`/`planY` on the plan, `eye` metres above the floor, angles in radians. */
export interface CameraPose {
  planX: number;
  planY: number;
  eye: number;
  /** Clockwise from up the plan. */
  yaw: number;
  /** Positive looks up. */
  pitch: number;
}

/**
 * Places a camera at a walker's eye.
 *
 * @param camera - The camera to move.
 * @param pose - Where the walker stands and looks.
 */
export function applyCameraPose(camera: THREE.PerspectiveCamera, pose: CameraPose): void {
  camera.position.set(pose.planX, pose.eye, pose.planY);
  /** three's camera looks down -z at rest, which is up the plan; yaw turns it clockwise seen from above. */
  camera.rotation.set(pose.pitch, -pose.yaw, 0, 'YXZ');
}

/**
 * Finds the Table under a tap.
 *
 * @param built - The built scene.
 * @param camera - The camera the frame was drawn with.
 * @param ndcX - Tap position across the view, -1 (left) to 1 (right).
 * @param ndcY - Tap position up the view, -1 (bottom) to 1 (top).
 * @returns The index into `built.tables`, or `null` when the tap missed every Table.
 */
export function pickTable(
  built: BuiltVenueScene,
  camera: THREE.PerspectiveCamera,
  ndcX: number,
  ndcY: number,
): number | null {
  const raycaster = new THREE.Raycaster();
  raycaster.setFromCamera(new THREE.Vector2(ndcX, ndcY), camera);
  const hit: THREE.Intersection | undefined = raycaster.intersectObjects(built.tablePickTargets, false)[0];
  return hit?.instanceId ?? null;
}
