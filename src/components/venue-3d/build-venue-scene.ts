/**
 * Builds the 3D venue from a saved layout: textured floor, walls and roof, Platforms, and instanced
 * Tables, Chairs, Areas and Markers.
 *
 * Plain three.js with no React and no DOM, so the dashboard, the app (WebGPU) and the app's web viewer
 * run the same code. The same file lives in ganapps-web (`src/components/layouts/venue-3d`) and
 * ganapps-mobile (`src/components/venue-3d`); change both together.
 *
 * The plan's `x` maps to world `x`, the plan's `y` to world `z`, and `y` is up.
 */
import * as THREE from 'three/webgpu';
import {
  elementAngle,
  elementCentre,
  floorRooms,
  PLATFORM_HEIGHT,
  type PlanElement,
  type PlanFloor,
  type PlanPoint,
  type PlanRoom,
  WALL_HEIGHT,
  wallSegments,
} from './venue-geometry';
import { createVenueTextures, TEXTURE_SPAN, type VenueTextures } from './venue-textures';
import type { WalkPose } from './venue-walk';

const WALL_THICKNESS = 0.15;
const TABLE_TOP_Y = 0.74;
const TABLE_TOP_THICKNESS = 0.06;
const SEAT_HEIGHT = 0.45;
const CHAIR_BACK_HEIGHT = 0.45;
const CHAIR_BACK_DEPTH = 0.06;
const AREA_THICKNESS = 0.04;
const MARKER_HEIGHT = 1.1;
/** How thick the bars of the selection box are, in metres, unless the caller asks otherwise. */
const OUTLINE_BAR = 0.05;

/** How a rentable Table or Area is selling. Elements without a state draw as plain furniture. */
export type SpotTint = 'free' | 'partly' | 'taken' | 'closed';

const PALETTE = {
  sky: 0xdfe6dc,
  plain: 0xece6d8,
  pedestal: 0x4d5a52,
  chair: 0x487425,
  platform: 0x5b4636,
  area: 0xd9ded2,
  marker: 0xa3ce02,
  grid: 0x05212d,
  outline: 0x05212d,
} as const satisfies Record<string, number>;

const TINTS = {
  free: 0xa3ce02,
  partly: 0xe3b341,
  taken: 0x9aa3a0,
  closed: 0xece6d8,
} as const satisfies Record<SpotTint, number>;

/** The textures, materials and shapes every floor of a venue shares. Make one per renderer. */
export interface VenueKit {
  textures: VenueTextures;
  /** Frees everything the kit owns. Dispose the floors built with it first. */
  dispose: () => void;
  /** @internal */
  parts: KitParts;
}

interface KitParts {
  unitBox: THREE.BoxGeometry;
  disc: THREE.CylinderGeometry;
  pedestal: THREE.CylinderGeometry;
  post: THREE.CylinderGeometry;
  ball: THREE.SphereGeometry;
  floor: THREE.MeshLambertMaterial;
  wall: THREE.MeshLambertMaterial;
  roof: THREE.MeshBasicMaterial;
  platform: THREE.MeshLambertMaterial;
  tinted: THREE.MeshLambertMaterial;
  pedestalMaterial: THREE.MeshLambertMaterial;
  chair: THREE.MeshLambertMaterial;
  marker: THREE.MeshLambertMaterial;
  grid: THREE.LineBasicMaterial;
  outline: THREE.MeshBasicMaterial;
}

/**
 * Makes the shared kit: paints the textures and creates the materials and unit shapes.
 *
 * @returns The kit
 */
export function createVenueKit(): VenueKit {
  const textures = createVenueTextures();
  const unitBox = new THREE.BoxGeometry(1, 1, 1);
  const parts: KitParts = {
    unitBox,
    disc: new THREE.CylinderGeometry(0.5, 0.5, 1, 28),
    pedestal: new THREE.CylinderGeometry(0.3, 0.5, 1, 12),
    post: new THREE.CylinderGeometry(0.04, 0.04, 1, 8),
    ball: new THREE.SphereGeometry(0.16, 14, 10),
    floor: new THREE.MeshLambertMaterial({
      map: textures.floor,
      side: THREE.DoubleSide,
    }),
    wall: new THREE.MeshLambertMaterial({ map: textures.wall }),
    /** Unlit: no light in the scene shines up, and a roof should not read as the darkest surface. */
    roof: new THREE.MeshBasicMaterial({ map: textures.roof, color: 0xf2f2ee }),
    platform: new THREE.MeshLambertMaterial({
      map: textures.floor,
      color: PALETTE.platform,
    }),
    tinted: new THREE.MeshLambertMaterial({ color: 0xffffff }),
    pedestalMaterial: new THREE.MeshLambertMaterial({
      color: PALETTE.pedestal,
    }),
    chair: new THREE.MeshLambertMaterial({ color: PALETTE.chair }),
    marker: new THREE.MeshLambertMaterial({ color: PALETTE.marker }),
    grid: new THREE.LineBasicMaterial({
      color: PALETTE.grid,
      transparent: true,
      opacity: 0.28,
    }),
    outline: new THREE.MeshBasicMaterial({ color: PALETTE.outline }),
  };
  return {
    textures,
    parts,
    dispose: (): void => {
      textures.dispose();
      for (const part of Object.values(parts)) part.dispose();
    },
  };
}

/**
 * Makes an empty scene with the venue's lights.
 *
 * @param sky - The background colour, or `null` for a see-through background
 * @returns The scene
 */
export function createVenueStage(sky: number | null = PALETTE.sky): THREE.Scene {
  const scene = new THREE.Scene();
  if (sky !== null) scene.background = new THREE.Color(sky);
  scene.add(new THREE.HemisphereLight(0xffffff, 0xe2e3da, 1.9));
  const sun = new THREE.DirectionalLight(0xffffff, 1.2);
  sun.position.set(12, 30, 8);
  scene.add(sun);
  return scene;
}

/** What {@link buildVenueFloor} takes besides the floor. */
export interface BuildFloorOptions {
  /** How each rentable element is selling, by element id. */
  spotStates?: ReadonlyMap<string, SpotTint>;
  /** Wall height in metres. The builder lowers the walls of the floor being edited. */
  wallHeight?: number;
  /** Draws a 1 m grid over the floor. */
  grid?: boolean;
  /** How thick the selection box's bars are, in metres. Seen from the walk they want to be thinner. */
  outlineBar?: number;
}

/** One floor, built. Add `group` to a scene and move it up to stack floors. */
export interface BuiltFloor {
  group: THREE.Group;
  floor: PlanFloor;
  /** The roof over the floor. Hide it to look in from above. */
  roof: THREE.Mesh;
  /** The meshes to raycast against; see {@link pickElement}. */
  pickTargets: THREE.Object3D[];
  /** Boxes one element in the selection colour, or clears the box with `null`. */
  setSelected: (id: string | null) => void;
  /** The point just above an element, in the group's own space, for a label or pop-up. */
  anchorOf: (id: string) => THREE.Vector3 | null;
  /** Frees the floor's own geometry. The kit stays usable. */
  dispose: () => void;
}

const UP = new THREE.Vector3(0, 1, 0);

/** Plan rotation (clockwise radians, `y` down) as a rotation about the world's up axis. */
function planQuaternion(angle: number): THREE.Quaternion {
  return new THREE.Quaternion().setFromAxisAngle(UP, -angle);
}

/** Scales a box's texture coordinates so each face repeats by the given amounts along its own axes. */
function scaleBoxUvs(geometry: THREE.BoxGeometry, x: number, y: number, z: number): THREE.BoxGeometry {
  const uv = geometry.getAttribute('uv');
  /** BoxGeometry lists its faces as +x, -x, +y, -y, +z, -z, four corners each. */
  const scales: ReadonlyArray<readonly [number, number]> = [
    [z, y],
    [z, y],
    [x, z],
    [x, z],
    [x, y],
    [x, y],
  ];
  for (let i = 0; i < uv.count; i += 1) {
    const [u, v] = scales[Math.floor(i / 4)] as readonly [number, number];
    uv.setXY(i, uv.getX(i) * u, uv.getY(i) * v);
  }
  return geometry;
}

function roomsGeometry(rooms: ReadonlyArray<PlanRoom>, span: number): THREE.ShapeGeometry {
  const shapes = rooms.map(
    (room: PlanRoom): THREE.Shape =>
      new THREE.Shape(room.polygon.map(([x, y]: PlanPoint): THREE.Vector2 => new THREE.Vector2(x, y))),
  );
  /** ShapeGeometry lies in XY facing +Z with its coordinates as UVs; turned onto XZ it faces down. */
  const geometry = new THREE.ShapeGeometry(shapes);
  const uv = geometry.getAttribute('uv');
  for (let i = 0; i < uv.count; i += 1) {
    uv.setXY(i, uv.getX(i) / span, uv.getY(i) / span);
  }
  return geometry.rotateX(Math.PI / 2);
}

function gridGeometry(floor: PlanFloor): THREE.BufferGeometry {
  const points: number[] = [];
  for (let x = 0; x <= floor.width + 1e-6; x += 1) {
    points.push(x, 0, 0, x, 0, floor.height);
  }
  for (let y = 0; y <= floor.height + 1e-6; y += 1) {
    points.push(0, 0, y, floor.width, 0, y);
  }
  return new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
}

/** How tall each kind stands, for the selection box and the label anchor. */
function heightOf(element: PlanElement, wallHeight: number): number {
  switch (element.kind) {
    case 'TABLE':
      return TABLE_TOP_Y + TABLE_TOP_THICKNESS;
    case 'CHAIR':
      return SEAT_HEIGHT + CHAIR_BACK_HEIGHT;
    case 'AREA':
      return AREA_THICKNESS;
    case 'PLATFORM':
      return PLATFORM_HEIGHT;
    case 'FLOOR_OUTLINE':
      return wallHeight;
    case 'MARKER':
      return MARKER_HEIGHT + 0.16;
  }
}

/**
 * Builds one floor of a venue.
 *
 * Tables, Chairs, Areas and Markers are `InstancedMesh`es, so furniture costs seven draw calls at any
 * count. Walls follow each Floor outline, or the floor's own rectangle when it has none.
 *
 * @param kit - The shared kit from {@link createVenueKit}
 * @param floor - The floor to build
 * @param options - Spot states, wall height and the grid
 * @returns The built floor
 * @example
 * const kit = createVenueKit();
 * const scene = createVenueStage();
 * const built = buildVenueFloor(kit, layout.floors[0]);
 * scene.add(built.group);
 */
export function buildVenueFloor(kit: VenueKit, floor: PlanFloor, options: BuildFloorOptions = {}): BuiltFloor {
  const { parts } = kit;
  const wallHeight = options.wallHeight ?? WALL_HEIGHT;
  const barSize = options.outlineBar ?? OUTLINE_BAR;
  const group = new THREE.Group();
  const owned: { dispose: () => void }[] = [];
  const own = <T extends { dispose: () => void }>(resource: T): T => {
    owned.push(resource);
    return resource;
  };
  const pickTargets: THREE.Object3D[] = [];
  const pickable = <T extends THREE.Object3D>(target: T, ids: string[]): T => {
    target.userData = { elementIds: ids };
    pickTargets.push(target);
    return target;
  };
  const ofKind = (kind: PlanElement['kind']): PlanElement[] =>
    floor.elements.filter((element: PlanElement): boolean => element.kind === kind);
  const idsOf = (elements: PlanElement[]): string[] => elements.map((element: PlanElement): string => element.id);

  const rooms = floorRooms(floor);
  group.add(new THREE.Mesh(own(roomsGeometry(rooms, TEXTURE_SPAN.floor)), parts.floor));
  const roof = new THREE.Mesh(own(roomsGeometry(rooms, TEXTURE_SPAN.roof)), parts.roof);
  roof.position.y = WALL_HEIGHT;
  group.add(roof);

  if (options.grid) {
    const grid = new THREE.LineSegments(own(gridGeometry(floor)), parts.grid);
    grid.position.y = 0.012;
    group.add(grid);
  }

  for (const wall of wallSegments(rooms)) {
    const dx = wall.to[0] - wall.from[0];
    const dy = wall.to[1] - wall.from[1];
    const length = Math.hypot(dx, dy) + WALL_THICKNESS;
    const mesh = new THREE.Mesh(
      own(
        scaleBoxUvs(
          new THREE.BoxGeometry(length, wallHeight, WALL_THICKNESS),
          length / TEXTURE_SPAN.wall,
          wallHeight / WALL_HEIGHT,
          WALL_THICKNESS / TEXTURE_SPAN.wall,
        ),
      ),
      parts.wall,
    );
    mesh.position.set((wall.from[0] + wall.to[0]) / 2, wallHeight / 2, (wall.from[1] + wall.to[1]) / 2);
    mesh.quaternion.copy(planQuaternion(Math.atan2(dy, dx)));
    group.add(wall.elementId === null ? mesh : pickable(mesh, [wall.elementId]));
  }

  for (const platform of ofKind('PLATFORM')) {
    const [cx, cy] = elementCentre(platform);
    const mesh = new THREE.Mesh(
      own(
        scaleBoxUvs(
          new THREE.BoxGeometry(platform.width, PLATFORM_HEIGHT, platform.height),
          platform.width / TEXTURE_SPAN.floor,
          PLATFORM_HEIGHT / TEXTURE_SPAN.floor,
          platform.height / TEXTURE_SPAN.floor,
        ),
      ),
      parts.platform,
    );
    mesh.position.set(cx, PLATFORM_HEIGHT / 2, cy);
    mesh.quaternion.copy(planQuaternion(elementAngle(platform)));
    group.add(pickable(mesh, [platform.id]));
  }

  const position = new THREE.Vector3();
  const scale = new THREE.Vector3();
  const matrix = new THREE.Matrix4();
  const color = new THREE.Color();
  const instanced = (
    geometry: THREE.BufferGeometry,
    material: THREE.Material,
    elements: PlanElement[],
    place: (current: THREE.InstancedMesh, element: PlanElement, index: number) => void,
  ): void => {
    if (elements.length === 0) return;
    const mesh = own(new THREE.InstancedMesh(geometry, material, elements.length));
    elements.forEach((element: PlanElement, index: number): void => place(mesh, element, index));
    group.add(pickable(mesh, idsOf(elements)));
  };
  const tintOf = (element: PlanElement, plain: number): THREE.Color =>
    color.setHex(element.rentable ? TINTS[options.spotStates?.get(element.id) ?? 'closed'] : plain);

  const tables = ofKind('TABLE');
  instanced(parts.disc, parts.tinted, tables, (current, table, index): void => {
    const [cx, cy] = elementCentre(table);
    position.set(cx, TABLE_TOP_Y + TABLE_TOP_THICKNESS / 2, cy);
    scale.set(table.width, TABLE_TOP_THICKNESS, table.height);
    current.setMatrixAt(index, matrix.compose(position, planQuaternion(elementAngle(table)), scale));
    current.setColorAt(index, tintOf(table, PALETTE.plain));
  });
  instanced(parts.pedestal, parts.pedestalMaterial, tables, (current, table, index): void => {
    const [cx, cy] = elementCentre(table);
    const foot = Math.min(table.width, table.height) * 0.45;
    position.set(cx, TABLE_TOP_Y / 2, cy);
    current.setMatrixAt(index, matrix.compose(position, planQuaternion(0), scale.set(foot, TABLE_TOP_Y, foot)));
  });

  const chairs = ofKind('CHAIR');
  /** A Chair at a Table faces it; any other Chair faces up the plan, turned by its rotation. */
  const chairAngle = (chair: PlanElement): number => {
    const table = chair.tableId ? tables.find(({ id }: PlanElement): boolean => id === chair.tableId) : undefined;
    if (!table) return elementAngle(chair);
    const [cx, cy] = elementCentre(chair);
    const [tx, ty] = elementCentre(table);
    return Math.atan2(tx - cx, -(ty - cy));
  };
  instanced(parts.unitBox, parts.chair, chairs, (current, chair, index): void => {
    const [cx, cy] = elementCentre(chair);
    position.set(cx, SEAT_HEIGHT / 2, cy);
    current.setMatrixAt(
      index,
      matrix.compose(position, planQuaternion(chairAngle(chair)), scale.set(chair.width, SEAT_HEIGHT, chair.height)),
    );
  });
  const backOffset = new THREE.Vector3();
  instanced(parts.unitBox, parts.chair, chairs, (current, chair, index): void => {
    const [cx, cy] = elementCentre(chair);
    const quaternion = planQuaternion(chairAngle(chair));
    /** The back sits on the side away from where the Chair faces: down the plan before rotation. */
    backOffset.set(0, 0, chair.height / 2 - CHAIR_BACK_DEPTH / 2).applyQuaternion(quaternion);
    position
      .set(cx, 0, cy)
      .add(backOffset)
      .setY(SEAT_HEIGHT + CHAIR_BACK_HEIGHT / 2);
    current.setMatrixAt(
      index,
      matrix.compose(position, quaternion, scale.set(chair.width, CHAIR_BACK_HEIGHT, CHAIR_BACK_DEPTH)),
    );
  });

  instanced(parts.unitBox, parts.tinted, ofKind('AREA'), (current, area, index): void => {
    const [cx, cy] = elementCentre(area);
    position.set(cx, AREA_THICKNESS / 2, cy);
    current.setMatrixAt(
      index,
      matrix.compose(position, planQuaternion(elementAngle(area)), scale.set(area.width, AREA_THICKNESS, area.height)),
    );
    current.setColorAt(index, tintOf(area, PALETTE.area));
  });

  const markers = ofKind('MARKER');
  instanced(parts.post, parts.pedestalMaterial, markers, (current, marker, index): void => {
    const [cx, cy] = elementCentre(marker);
    position.set(cx, MARKER_HEIGHT / 2, cy);
    current.setMatrixAt(index, matrix.compose(position, planQuaternion(0), scale.set(1, MARKER_HEIGHT, 1)));
  });
  instanced(parts.ball, parts.marker, markers, (current, marker, index): void => {
    const [cx, cy] = elementCentre(marker);
    position.set(cx, MARKER_HEIGHT, cy);
    current.setMatrixAt(index, matrix.compose(position, planQuaternion(0), scale.set(1, 1, 1)));
  });

  /** The selection box: twelve bars of even thickness, which thin lines cannot give at any zoom. */
  const outline = own(new THREE.InstancedMesh(parts.unitBox, parts.outline, 12));
  outline.visible = false;
  group.add(outline);
  const frame = (element: PlanElement): void => {
    const [cx, cy] = elementCentre(element);
    const quaternion = planQuaternion(elementAngle(element));
    const wide = element.width + 0.1;
    const deep = element.height + 0.1;
    const tall = heightOf(element, wallHeight) + 0.05;
    const offset = new THREE.Vector3();
    let index = 0;
    const bar = (x: number, y: number, z: number, sx: number, sy: number, sz: number): void => {
      offset.set(x, 0, z).applyQuaternion(quaternion);
      position.set(cx + offset.x, y, cy + offset.z);
      outline.setMatrixAt(index, matrix.compose(position, quaternion, scale.set(sx, sy, sz)));
      index += 1;
    };
    for (const y of [barSize / 2, tall]) {
      for (const side of [-1, 1]) {
        bar(0, y, (side * deep) / 2, wide + barSize, barSize, barSize);
        bar((side * wide) / 2, y, 0, barSize, barSize, deep + barSize);
      }
    }
    for (const sideX of [-1, 1]) {
      for (const sideZ of [-1, 1]) {
        bar((sideX * wide) / 2, tall / 2, (sideZ * deep) / 2, barSize, tall, barSize);
      }
    }
    outline.instanceMatrix.needsUpdate = true;
  };

  const find = (id: string): PlanElement | undefined =>
    floor.elements.find((element: PlanElement): boolean => element.id === id);

  return {
    group,
    floor,
    roof,
    pickTargets,
    setSelected: (id: string | null): void => {
      const element = id === null ? undefined : find(id);
      outline.visible = element !== undefined;
      if (element) frame(element);
    },
    anchorOf: (id: string): THREE.Vector3 | null => {
      const element = find(id);
      if (!element) return null;
      const [cx, cy] = elementCentre(element);
      return new THREE.Vector3(cx, heightOf(element, wallHeight), cy);
    },
    dispose: (): void => {
      for (const resource of owned) resource.dispose();
    },
  };
}

/**
 * Places a camera at a walker's eye.
 *
 * @param camera - The camera to move
 * @param pose - Where the walker stands and looks
 * @param floorY - How high the walker's floor stands in the scene
 */
export function applyWalkPose(camera: THREE.PerspectiveCamera, pose: WalkPose, floorY = 0): void {
  camera.position.set(pose.planX, floorY + pose.eye, pose.planY);
  /** three's camera looks down -z at rest, which is up the plan; yaw turns it clockwise seen from above. */
  camera.rotation.set(pose.pitch, -pose.yaw, 0, 'YXZ');
}

const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();

/**
 * Finds the element under a pointer.
 *
 * @param built - The built floor
 * @param camera - The camera the frame was drawn with
 * @param ndcX - Pointer position across the view, -1 (left) to 1 (right)
 * @param ndcY - Pointer position up the view, -1 (bottom) to 1 (top)
 * @param accept - Limits the hit to some elements, such as the spots on sale
 * @returns The element's id, or `null` when the pointer is over none
 */
export function pickElement(
  built: BuiltFloor,
  camera: THREE.Camera,
  ndcX: number,
  ndcY: number,
  accept?: (id: string) => boolean,
): string | null {
  built.group.updateMatrixWorld(true);
  raycaster.setFromCamera(pointer.set(ndcX, ndcY), camera);
  for (const hit of raycaster.intersectObjects(built.pickTargets, false)) {
    const ids: unknown = hit.object.userData.elementIds;
    const id: unknown = Array.isArray(ids) ? ids[hit.instanceId ?? 0] : undefined;
    if (typeof id === 'string' && (!accept || accept(id))) return id;
  }
  return null;
}

/**
 * Finds where a pointer meets a floor's plane.
 *
 * @param camera - The camera the frame was drawn with
 * @param ndcX - Pointer position across the view, -1 (left) to 1 (right)
 * @param ndcY - Pointer position up the view, -1 (bottom) to 1 (top)
 * @param floorY - How high the floor stands in the scene
 * @returns The plan point in metres, or `null` when the pointer looks away from the floor
 */
export function pointOnFloor(camera: THREE.Camera, ndcX: number, ndcY: number, floorY = 0): PlanPoint | null {
  raycaster.setFromCamera(pointer.set(ndcX, ndcY), camera);
  const hit = raycaster.ray.intersectPlane(new THREE.Plane(UP, -floorY), new THREE.Vector3());
  return hit ? [hit.x, hit.z] : null;
}
