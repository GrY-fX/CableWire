/** Positioned, framework-free description of what to draw. Units are millimetres. */
export type SceneNode =
  | {
      kind: 'group';
      transform?: string;
      classes?: string[];
      children: SceneNode[];
      /** Drawn on screen only (e.g. a hidden frame shown faintly as a guide). */
      screenOnly?: boolean;
    }
  | { kind: 'path'; d: string; filled?: boolean; classes?: string[]; screenOnly?: boolean }
  | { kind: 'circle'; cx: number; cy: number; r: number; filled?: boolean; classes?: string[] }
  | {
      kind: 'text';
      x: number;
      y: number;
      text: string;
      size: number;
      anchor: 'start' | 'middle' | 'end';
      /** Clockwise rotation in degrees around (x, y). */
      angle?: number;
      classes?: string[];
    }
  | {
      kind: 'image';
      x: number;
      y: number;
      width: number;
      height: number;
      /** A `data:` URL. */
      href: string;
      transform?: string;
      classes?: string[];
      /** On screen: opacity (prints are opaque), or not drawn at all. */
      screenOpacity?: number;
      screenHidden?: boolean;
    };

/**
 * Drawing order, bottom to top: a sheet's background, the masks hiding parts of it,
 * then the drawing; `overlay` holds editing aids (previews, handles).
 */
export type Layer =
  'background' | 'masks' | 'frame' | 'wires' | 'elements' | 'junctions' | 'overlay';
export const LAYERS: readonly Layer[] = [
  'background',
  'masks',
  'frame',
  'wires',
  'elements',
  'junctions',
  'overlay',
];

/** A top-level drawable with a stable key (`frame`, `element:<id>`, `wire:<id>`, `junction:<id>`). */
export interface SceneItem {
  key: string;
  layer: Layer;
  node: SceneNode;
}

export interface Scene {
  width: number;
  height: number;
  items: SceneItem[];
}
