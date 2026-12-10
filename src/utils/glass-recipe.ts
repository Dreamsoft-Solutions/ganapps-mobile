import { Colors } from '@/constants/theme';
import { mix } from '@/utils/color-mix';

/** A gradient stop: a color and its position along the gradient, from 0 to 1. */
export interface GradientStop {
  color: string;
  at: number;
}

/** A linear gradient as CSS states it: an angle in degrees (0 points up) and its stops. */
export interface LinearLayer {
  angle: number;
  stops: GradientStop[];
}

/**
 * A radial gradient as CSS states it (`radial-gradient(W% H% at X% Y%, ...)`): the ellipse's size and centre
 * as fractions of the box, and its stops.
 */
export interface RadialLayer {
  width: number;
  height: number;
  x: number;
  y: number;
  stops: GradientStop[];
}

/** Every gradient the Glass material draws, shared by the Solid tier (CSS) and the live tier (Skia). */
export interface GlassRecipe {
  /** The ice-to-mint wash over the body. */
  tint: LinearLayer;
  /** The specular sweep falling on the top-left. */
  sweep: RadialLayer;
  /** The mint light rising from the bottom-right. */
  mintReturn: RadialLayer;
}

/**
 * Builds the Ganapps Glass recipe for a theme. `Glass` turns it into CSS gradients and `GlassMaterial` into
 * Skia shaders, so a change here reaches both tiers.
 *
 * @param theme - The theme in effect.
 * @param fullSweep - `true` for `regular` glass; denser panes dim the sweep to 45%.
 * @returns The tint, sweep and mint return.
 */
export function glassRecipe(theme: 'light' | 'dark', fullSweep: boolean): GlassRecipe {
  const colors = Colors[theme];
  const specular: string = fullSweep ? colors['glass-highlight'] : mix(colors['glass-highlight'], 45);
  return {
    tint: {
      angle: 140,
      stops: [
        { color: mix(colors['glass-ice'], 14), at: 0 },
        { color: mix(colors.mint, 6), at: 0.42 },
        { color: mix(colors['glass-ice'], 8), at: 1 },
      ],
    },
    sweep: {
      width: 1.2,
      height: 0.8,
      x: 0.08,
      y: 0,
      stops: [
        { color: specular, at: 0 },
        { color: 'transparent', at: 0.4 },
      ],
    },
    mintReturn: {
      width: 0.9,
      height: 0.7,
      x: 1,
      y: 1.2,
      stops: [
        { color: mix(colors.mint, 22), at: 0 },
        { color: 'transparent', at: 0.55 },
      ],
    },
  };
}

/**
 * A fraction as a whole CSS percentage; rounding keeps float noise like 26.000000000000004 out of the CSS.
 */
function percent(fraction: number): string {
  return `${Math.round(fraction * 100)}%`;
}

/**
 * Writes a {@link LinearLayer} as a CSS `linear-gradient()`.
 *
 * @param layer - The gradient.
 * @returns The CSS value.
 */
export function linearCss(layer: LinearLayer): string {
  const stops: string = layer.stops.map((stop: GradientStop): string => `${stop.color} ${percent(stop.at)}`).join(', ');
  return `linear-gradient(${layer.angle}deg, ${stops})`;
}

/**
 * Writes a {@link RadialLayer} as a CSS `radial-gradient()`.
 *
 * @param layer - The gradient.
 * @returns The CSS value.
 */
export function radialCss(layer: RadialLayer): string {
  const stops: string = layer.stops.map((stop: GradientStop): string => `${stop.color} ${percent(stop.at)}`).join(', ');
  return `radial-gradient(${percent(layer.width)} ${percent(layer.height)} at ${percent(layer.x)} ${percent(layer.y)}, ${stops})`;
}

/** The dark Solid tier's surface: a white sheen falling from the top edge, and the 1dp light on that edge. */
export interface DarkSheen {
  /** CSS gradient over `glass-fill-solid`. */
  image: string;
  /** Inset shadow for the lit top edge. */
  edge: string;
}

/**
 * The dark-mode surface for Glass off the map and for fields: neutral `glass-highlight` light from above,
 * with no mint, so dark panes and fields read as one material the way light mode's white bevels do. Light
 * mode and the live and native tiers never use it.
 *
 * @returns The sheen gradient and the lit edge.
 */
export function darkSheen(): DarkSheen {
  const highlight: string = Colors.dark['glass-highlight'];
  /** 1%, not 0: `mix` turns a 0 alpha into transparent black, which would grey the gradient's middle. */
  const fade: string = mix(highlight, 1);
  return {
    image: `linear-gradient(180deg, ${mix(highlight, 38)} 0%, ${fade} 65%)`,
    edge: `inset 0 1px 0 ${mix(highlight, 50)}`,
  };
}

/** A dark surface's style: the sheen on `glass-fill-solid`, ready to spread into a `style`. */
export interface DarkSheenSurface {
  backgroundColor: string;
  experimental_backgroundImage: string;
  boxShadow: string;
}

/**
 * The soft sheen as a whole surface style, for dark-mode cards, list groups and fields.
 *
 * @param extra - Shadow layers drawn after the lit edge, such as a drop or a focus halo.
 * @returns The fill, the sheen and the shadow.
 * @example
 * <View style={theme === 'dark' ? darkSheenSurface([Shadows.dark.sm]) : undefined} />
 */
export function darkSheenSurface(extra: readonly string[] = []): DarkSheenSurface {
  const sheen: DarkSheen = darkSheen();
  return {
    backgroundColor: Colors.dark['glass-fill-solid'],
    experimental_backgroundImage: sheen.image,
    boxShadow: [sheen.edge, ...extra].join(', '),
  };
}
