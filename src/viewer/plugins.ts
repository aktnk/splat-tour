import type * as THREE from "three";
import type { Manifest, Scene, Vec3 } from "../core/manifest";
import type { SplatView } from "./splat-view";

// Plugins: features added to the viewer from outside this package (passed
// to startTour). A plugin reads its own manifest fields (the parser keeps
// only what the viewer knows, so it gets the file's JSON as well), may load
// another splat into a scene, and puts its controls on the page; the viewer
// calls it as scenes load and unload. The manifest keeps working without the
// plugin: its fields are then unknown and ignored (listed with ?debug=1).

/** Where a splat sits in its scene's frame (inside the scene transform): a move, a turn (degrees, XYZ Euler) and a size. */
export interface SplatAlign {
  position: Vec3;
  rotation: Vec3;
  scale: number;
}

/** The splat to load for a scene in place of its own `splat`. */
export interface SplatChoice {
  /** Asset path (resolved like the manifest's own paths). */
  url: string;
  paged?: boolean;
  /** Placed this way in the scene's frame, to line up with the scene's own splat. */
  align?: SplatAlign;
  /**
   * Collision voxels made from this splat (asset path of the .voxel.json), for
   * a scene with walk settings; without it the scene's own voxels are used.
   */
  voxels?: string;
}

export interface TourPluginContext {
  readonly manifest: Manifest;
  /** The manifest file as read (JSON), for the plugin's own fields. */
  readonly manifestJson: unknown;
  /** A scene's object in the manifest file (JSON), or undefined. */
  sceneJson(sceneId: string): Record<string, unknown> | undefined;
  /** The scene shown now. */
  currentScene(): Scene;
  /** An asset path of the manifest as a URL. */
  assetUrl(path: string): string;
  /** URL query of the page (e.g. a plugin's own ?param). */
  readonly params: URLSearchParams;
  readonly three: { scene: THREE.Scene; camera: THREE.PerspectiveCamera; renderer: THREE.WebGLRenderer };
  readonly splatView: SplatView;
  /** Element for the plugin's controls (top centre; hidden on the model and web screens). */
  readonly controls: HTMLElement;
  /** Draws a frame soon (the viewer renders on demand). */
  invalidate(): void;
  /** Whether a scene is loading or a move is under way (then reloadSplat does nothing). */
  isBusy(): boolean;
  /**
   * Loads the current scene's splat again (asking sceneSplat which), keeping
   * the camera, the walk/fly mode and "初期位置": the last frame stays on
   * screen and fades out once the new splat draws.
   */
  reloadSplat(): Promise<void>;
  /** Starts fetching the beginning of a splat (asset path), so loading it later waits less. */
  prefetchSplat(path: string): void;
}

export interface TourPluginHooks {
  /** The splat to load for a scene instead of its own; undefined for its own. */
  sceneSplat?(scene: Scene): SplatChoice | undefined;
  /** After a scene (or its splat, by reloadSplat) has loaded. */
  sceneLoaded?(scene: Scene): void;
  /** Before another scene loads (not on reloadSplat). */
  sceneLeft?(scene: Scene): void;
}

export interface TourPlugin {
  name: string;
  /** Manifest fields the plugin reads, by kind ("scene", "entrance", ...), so ?debug=1 does not list them as unused. */
  manifestKeys?: Partial<Record<string, readonly string[]>>;
  setup(context: TourPluginContext): TourPluginHooks | void;
}
