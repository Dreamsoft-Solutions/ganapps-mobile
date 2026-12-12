/**
 * The venue's surface textures, painted in code so no image has to be decoded: a plank floor, a
 * panelled wall and a tiled roof.
 *
 * The same file lives in ganapps-web (`src/components/layouts/venue-3d`) and ganapps-mobile
 * (`src/components/venue-3d`); change both together.
 */
import * as THREE from 'three/webgpu';

type Rgb = readonly [number, number, number];

const SIZE = 256;

/** How many metres one repeat of each texture covers. */
export const TEXTURE_SPAN = {
  floor: 2.4,
  wall: 1.2,
  roof: 1.2,
} as const satisfies Record<string, number>;

/** A repeatable 0 to 1 value for a pixel, so every device paints the same texture. */
function noise(x: number, y: number): number {
  let h = Math.imul(x, 374761393) + Math.imul(y, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

function shade([r, g, b]: Rgb, by: number): Rgb {
  return [r * by, g * by, b * by];
}

type TextureName = keyof typeof TEXTURE_SPAN;

/**
 * The painted pixels, kept for as long as the page or app lives. A venue view that opens again wraps the same
 * pixels in a new texture, so opening and closing it does not paint, or hold, another copy.
 */
const painted = new Map<TextureName, Uint8Array>();

function pixelsOf(name: TextureName, pixel: (x: number, y: number) => Rgb): Uint8Array {
  const kept: Uint8Array | undefined = painted.get(name);
  if (kept) return kept;
  const data = new Uint8Array(SIZE * SIZE * 4);
  for (let y = 0; y < SIZE; y += 1) {
    for (let x = 0; x < SIZE; x += 1) {
      const [r, g, b] = pixel(x, y);
      const at = (y * SIZE + x) * 4;
      data[at] = Math.max(0, Math.min(255, r));
      data[at + 1] = Math.max(0, Math.min(255, g));
      data[at + 2] = Math.max(0, Math.min(255, b));
      data[at + 3] = 255;
    }
  }
  painted.set(name, data);
  return data;
}

function paint(name: TextureName, pixel: (x: number, y: number) => Rgb): THREE.DataTexture {
  const data: Uint8Array = pixelsOf(name, pixel);
  const texture = new THREE.DataTexture(data, SIZE, SIZE, THREE.RGBAFormat);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 4;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

/** Oak planks 30 cm wide and 1.2 m long, laid in staggered rows. */
function paintFloor(): THREE.DataTexture {
  const oak: Rgb = [201, 170, 128];
  const row = SIZE / 8;
  const plank = SIZE / 2;
  return paint('floor', (x: number, y: number): Rgb => {
    const rowIndex = Math.floor(y / row);
    const shifted = x + (rowIndex % 2) * (plank / 2) + rowIndex * 23;
    const plankIndex = Math.floor(shifted / plank);
    if (y % row === 0 || shifted % plank === 0) return shade(oak, 0.74);
    const tone = 0.95 + noise(plankIndex, rowIndex) * 0.1;
    const grain = 0.97 + noise(Math.floor(x / 9), y) * 0.06;
    return shade(oak, tone * grain);
  });
}

/**
 * A wall three metres tall from bottom to top of the texture: a dark skirting board, sage panelling to
 * one metre with a rail above it, then plaster.
 */
function paintWall(): THREE.DataTexture {
  const skirting: Rgb = [22, 49, 56];
  const panel: Rgb = [140, 166, 118];
  const rail: Rgb = [96, 124, 80];
  const plaster: Rgb = [242, 240, 230];
  const perMetre = SIZE / 3;
  return paint('wall', (x: number, y: number): Rgb => {
    const speck = 0.975 + noise(x, y) * 0.05;
    if (y < perMetre * 0.1) return skirting;
    if (y < perMetre) {
      const groove = x % (SIZE / 4) < 2;
      return shade(panel, groove ? 0.78 : speck);
    }
    if (y < perMetre * 1.07) return rail;
    return shade(plaster, speck);
  });
}

/** Roof tiles 60 cm square with a thin grid between them and a light speckle. */
function paintRoof(): THREE.DataTexture {
  const tile: Rgb = [233, 231, 222];
  const cell = SIZE / 2;
  return paint('roof', (x: number, y: number): Rgb => {
    if (x % cell < 2 || y % cell < 2) return shade(tile, 0.8);
    return shade(tile, noise(x, y) < 0.05 ? 0.86 : 1);
  });
}

/** The textures a venue scene draws with. */
export interface VenueTextures {
  floor: THREE.DataTexture;
  wall: THREE.DataTexture;
  roof: THREE.DataTexture;
  /** Frees the three textures. The painted pixels stay for the next call. */
  dispose: () => void;
}

/**
 * Makes the venue's textures. Each is 256 pixels square, so the three together take under a megabyte
 * of memory before mipmaps. The pixels are painted once and shared by every call.
 *
 * @returns The textures and their `dispose`
 */
export function createVenueTextures(): VenueTextures {
  const floor = paintFloor();
  const wall = paintWall();
  const roof = paintRoof();
  return {
    floor,
    wall,
    roof,
    dispose: (): void => {
      floor.dispose();
      wall.dispose();
      roof.dispose();
    },
  };
}
