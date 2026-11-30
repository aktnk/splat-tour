// Tour manifest: the published description of a tour (scenes, entrances and
// their targets). The web viewer reads it with fetch; the editor will export it.
// Plain data and validation only: no DOM or Three.js here, so an editor can
// share it.
//
// Coordinates: positions (entrance, view) are in the scene's local frame, i.e.
// before the scene transform (flips, scale) is applied, so they stay valid when
// the transform is corrected. The transform rotates by `rotation` (degrees,
// XYZ Euler) with 180 added on each flipped axis. yaw/pitch are in degrees in the world frame
// (yaw 0 looks along -Z, positive yaw turns left; positive pitch looks up).

export const MANIFEST_VERSION = 1;

export type Vec3 = [number, number, number];

export interface View {
  position: Vec3;
  yaw: number;
  pitch: number;
}

export interface SplatAsset {
  /** Path relative to assetBaseUrl (or an absolute URL). */
  url: string;
  /** Stream a .rad file with HTTP Range requests. */
  paged: boolean;
}

export interface SceneTransform {
  /** Rotation in degrees (XYZ Euler), e.g. to level a tilted capture. */
  rotation: Vec3;
  flipX: boolean;
  flipY: boolean;
  flipZ: boolean;
  scale: number;
}

export interface RenderSettings {
  exposure: number;
  focalAdjustment: number;
}

export interface CameraSettings {
  moveSpeed: number;
  fov: number;
}

export type EntranceTarget =
  | { type: "scene"; sceneId: string; arrival: View }
  | { type: "mesh"; url: string; /** Brightness of the model screen (default 1). */ exposure: number }
  | { type: "url"; url: string }
  /**
   * A viewpoint in the entrance's own scene: the camera glides there. It has
   * no icon in the scene; it is listed in the table of contents.
   */
  | { type: "view"; view: View };

export interface Entrance {
  id: string;
  position: Vec3;
  /** "exit" only changes the icon; behaviour follows the target. */
  kind: "entrance" | "exit";
  title: string;
  description: string;
  /**
   * Image chosen by the author for the popup, relative to assetBaseUrl (or an
   * absolute URL). Shown instead of autoThumbnail. Read from the former
   * `image` too.
   */
  thumbnail?: string;
  /**
   * Image made by the tools: a capture of where the entrance leads (e.g. its
   * arrival view), or the OGP image of an external web page (an absolute
   * URL). Read from the former `preview` too.
   */
  autoThumbnail?: string;
  target: EntranceTarget;
  /**
   * An invisible wall at the icon that visitors cannot pass, walking or
   * flying, so they do not wander past an entrance into the unfinished
   * edge of a scan. Entrances to another scene have one by default
   * (`false` turns it off); other icons only if given.
   */
  barrier?: Barrier | false;
}

/** The invisible wall of an entrance: upright, through the icon. */
export interface Barrier {
  /** Across, in world units. */
  width: number;
  /**
   * The direction visitors face as they walk up to it (world-frame degrees,
   * as a view's yaw); the wall stands across it. Left out: from the scene's
   * first view towards the icon.
   */
  yaw?: number;
  /** Up from the floor below the icon, in world units; walking above it (a walkway overhead) is not blocked. */
  height: number;
}

/** An invisible wall along points on the floor (at least two). */
export interface WallLine {
  points: Vec3[];
  /** Up from the lowest point, in world units; walking above it (a walkway overhead) is not blocked. */
  height: number;
}

/** Wall width when the manifest does not give one. */
export const DEFAULT_BARRIER_WIDTH = 2;
/** Wall height when the manifest does not give one: well above a jump. */
export const DEFAULT_WALL_HEIGHT = 3;

/**
 * The outer boundary of a scene: an outline through points on the ground
 * (scene-local; at least three), standing as a wall of no height limit that
 * neither walking nor flying passes, e.g. around an outdoor capture.
 */
export interface Boundary {
  points: Vec3[];
}

/**
 * A plate covering a hole in the scan (a roof, a floor, the canopy of a
 * wood): a surface through points on the hole's rim (scene-local; at least
 * three, in order around it), made of triangles between them, so it passes
 * through each point at its own height. It is solid like the scanned
 * surfaces: walked on, bumped into, and flown against.
 */
export interface Plate {
  points: Vec3[];
}

/** Axis-aligned box in scene-local coordinates that the camera cannot leave. */
export interface Bounds {
  min: Vec3;
  max: Vec3;
}

/**
 * Walking in a scene (walk.ts): the collision voxels splat-transform writes
 * (`--voxel-size 0.1 ... <name>.voxel.json`; its `<name>.voxel.bin` is read
 * from next to it) and the walker's size, in world units (metres when the
 * capture is to scale).
 */
export interface WalkSettings {
  /** The .voxel.json, relative to assetBaseUrl. */
  voxels: string;
  eyeHeight: number;
  /** Eye height when the visitor picks "子供". */
  childEyeHeight: number;
  radius: number;
  stepHeight: number;
  /** How high a jump reaches (0: no jumping). */
  jumpHeight: number;
  /** How the scene is entered: walking, or flying as without walk settings. */
  start: "walk" | "fly";
}

export interface Scene {
  id: string;
  title: string;
  splat: SplatAsset;
  transform: SceneTransform;
  render: RenderSettings;
  camera: CameraSettings;
  initialView: View;
  bounds?: Bounds;
  /** The outer boundary (an outline drawn on the ground), e.g. outdoors. */
  boundary?: Boundary;
  walk?: WalkSettings;
  /**
   * Invisible walls placed freely, e.g. across a gap in a scanned wall that
   * opens onto the dark outside of the scan: each a line through points on
   * the floor (scene-local), `height` tall from the lowest point. Like
   * entrance barriers, they cannot be passed walking or flying.
   */
  walls: WallLine[];
  /** Plates covering holes in the scan (roofs, floors), solid like it. */
  plates: Plate[];
  entrances: Entrance[];
}

export interface Manifest {
  version: number;
  title: string;
  /** Base for asset paths; relative values resolve against the manifest URL. */
  assetBaseUrl: string;
  startSceneId: string;
  scenes: Scene[];
}

export class ManifestError extends Error {}

type Json = Record<string, unknown>;

function fail(path: string, message: string): never {
  throw new ManifestError(`manifest ${path}: ${message}`);
}

function obj(value: unknown, path: string): Json {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    fail(path, "オブジェクトである必要があります");
  }
  return value as Json;
}

function str(value: unknown, path: string): string {
  if (typeof value !== "string" || value === "") {
    fail(path, "空でない文字列である必要があります");
  }
  return value;
}

// A web page target is shown in an iframe and as a link, so other schemes
// (javascript: in particular, which would run on the viewer's site) are
// refused. Parsed like the browser does, which ignores e.g. leading spaces.
function webPageUrl(value: unknown, path: string): string {
  const url = str(value, path);
  const { protocol } = new URL(url, "https://relative.invalid/");
  if (protocol !== "http:" && protocol !== "https:") {
    fail(path, "http:// か https:// で始まる URL（または相対パス）である必要があります");
  }
  return url;
}

// An optional image path; the former name is read when the new one is absent.
function optImage(e: Json, key: string, formerKey: string, path: string): string | undefined {
  const name = e[key] !== undefined ? key : formerKey;
  return e[name] === undefined ? undefined : imageUrl(e[name], `${path}.${name}`);
}

// Images are relative paths or http(s) URLs.
function imageUrl(value: unknown, path: string): string {
  const url = str(value, path);
  const { protocol } = new URL(url, "https://relative.invalid/");
  if (protocol !== "http:" && protocol !== "https:") {
    fail(path, "相対パスか http:// / https:// の URL である必要があります");
  }
  return url;
}

function optStr(value: unknown, path: string, fallback: string): string {
  return value === undefined ? fallback : typeof value === "string" ? value : fail(path, "文字列である必要があります");
}

function num(value: unknown, path: string, fallback?: number): number {
  if (value === undefined && fallback !== undefined) {
    return fallback;
  }
  if (typeof value !== "number" || !Number.isFinite(value)) {
    fail(path, "数値である必要があります");
  }
  return value;
}

function bool(value: unknown, path: string, fallback: boolean): boolean {
  if (value === undefined) {
    return fallback;
  }
  if (typeof value !== "boolean") {
    fail(path, "true / false である必要があります");
  }
  return value;
}

function vec3(value: unknown, path: string): Vec3 {
  if (!Array.isArray(value) || value.length !== 3) {
    fail(path, "[x, y, z] の配列である必要があります");
  }
  return [num(value[0], `${path}[0]`), num(value[1], `${path}[1]`), num(value[2], `${path}[2]`)];
}

function view(value: unknown, path: string): View {
  const v = obj(value, path);
  return {
    position: vec3(v.position, `${path}.position`),
    yaw: num(v.yaw, `${path}.yaw`, 0),
    pitch: num(v.pitch, `${path}.pitch`, 0),
  };
}

function bounds(value: unknown, path: string): Bounds {
  const b = obj(value, path);
  const a = vec3(b.min, `${path}.min`);
  const c = vec3(b.max, `${path}.max`);
  // Either corner order is accepted.
  return {
    min: [Math.min(a[0], c[0]), Math.min(a[1], c[1]), Math.min(a[2], c[2])],
    max: [Math.max(a[0], c[0]), Math.max(a[1], c[1]), Math.max(a[2], c[2])],
  };
}

function boundary(value: unknown, path: string): Boundary {
  const a = obj(value, path);
  if (!Array.isArray(a.points) || a.points.length < 3) fail(`${path}.points`, "3点以上の座標の配列である必要があります");
  return { points: a.points.map((p: unknown, i: number) => vec3(p, `${path}.points[${i}]`)) };
}

function walk(value: unknown, path: string): WalkSettings {
  const w = obj(value, path);
  const voxels = imageUrl(w.voxels, `${path}.voxels`);
  if (!voxels.endsWith(".voxel.json")) {
    fail(`${path}.voxels`, "splat-transform が出力した .voxel.json を指定してください");
  }
  const start = w.start ?? "walk";
  if (start !== "walk" && start !== "fly") {
    fail(`${path}.start`, `"walk" / "fly" のいずれかである必要があります`);
  }
  return {
    voxels,
    eyeHeight: num(w.eyeHeight, `${path}.eyeHeight`, 1.6),
    childEyeHeight: num(w.childEyeHeight, `${path}.childEyeHeight`, 1.1),
    radius: num(w.radius, `${path}.radius`, 0.2),
    stepHeight: num(w.stepHeight, `${path}.stepHeight`, 0.35),
    jumpHeight: num(w.jumpHeight, `${path}.jumpHeight`, 0.5),
    start,
  };
}

/** The .voxel.bin that goes with a .voxel.json. */
export function voxelBinPath(voxels: string): string {
  return voxels.replace(/\.voxel\.json$/, ".voxel.bin");
}

function target(value: unknown, path: string): EntranceTarget {
  const t = obj(value, path);
  switch (t.type) {
    case "scene":
      return {
        type: "scene",
        sceneId: str(t.sceneId, `${path}.sceneId`),
        arrival: view(t.arrival, `${path}.arrival`),
      };
    case "mesh":
      return { type: "mesh", url: str(t.url, `${path}.url`), exposure: num(t.exposure, `${path}.exposure`, 1) };
    case "url":
      return { type: "url", url: webPageUrl(t.url, `${path}.url`) };
    case "view":
      return { type: "view", view: view(t.view, `${path}.view`) };
    default:
      return fail(`${path}.type`, `"scene" / "mesh" / "url" / "view" のいずれかである必要があります`);
  }
}

function entrance(value: unknown, path: string): Entrance {
  const e = obj(value, path);
  const kind = e.kind ?? "entrance";
  if (kind !== "entrance" && kind !== "exit") {
    fail(`${path}.kind`, `"entrance" / "exit" のいずれかである必要があります`);
  }
  const parsedTarget = target(e.target, `${path}.target`);
  return {
    id: str(e.id, `${path}.id`),
    // Viewpoints have no icon, so their position may be left out.
    position:
      e.position === undefined && parsedTarget.type === "view"
        ? parsedTarget.view.position
        : vec3(e.position, `${path}.position`),
    kind,
    title: str(e.title, `${path}.title`),
    description: optStr(e.description, `${path}.description`, ""),
    thumbnail: optImage(e, "thumbnail", "image", path),
    autoThumbnail: optImage(e, "autoThumbnail", "preview", path),
    target: parsedTarget,
    barrier: barrier(e.barrier, parsedTarget.type === "scene", `${path}.barrier`),
  };
}

function wallLines(value: unknown, path: string): WallLine[] {
  if (value === undefined) return [];
  if (!Array.isArray(value)) fail(path, "配列である必要があります");
  return value.map((item, i) => {
    const line = obj(item, `${path}[${i}]`);
    if (!Array.isArray(line.points) || line.points.length < 2) {
      fail(`${path}[${i}].points`, "2点以上の座標の配列である必要があります");
    }
    const height = num(line.height, `${path}[${i}].height`, DEFAULT_WALL_HEIGHT);
    if (height <= 0) fail(`${path}[${i}].height`, "正の数である必要があります");
    return { points: line.points.map((p: unknown, j: number) => vec3(p, `${path}[${i}].points[${j}]`)), height };
  });
}

function plates(value: unknown, path: string): Plate[] {
  if (value === undefined) return [];
  if (!Array.isArray(value)) fail(path, "配列である必要があります");
  return value.map((item, i) => {
    const plate = obj(item, `${path}[${i}]`);
    if (!Array.isArray(plate.points) || plate.points.length < 3) {
      fail(`${path}[${i}].points`, "3点以上の座標の配列である必要があります");
    }
    return { points: plate.points.map((p: unknown, j: number) => vec3(p, `${path}[${i}].points[${j}]`)) };
  });
}

function barrier(value: unknown, byDefault: boolean, path: string): Barrier | false | undefined {
  if (value === false || value === null) return false;
  const defaults = { width: DEFAULT_BARRIER_WIDTH, height: DEFAULT_WALL_HEIGHT };
  if (value === undefined) return byDefault ? defaults : undefined;
  if (value === true) return defaults;
  const b = obj(value, path);
  const width = num(b.width, `${path}.width`, DEFAULT_BARRIER_WIDTH);
  if (width <= 0) fail(`${path}.width`, "正の数である必要があります");
  const height = num(b.height, `${path}.height`, DEFAULT_WALL_HEIGHT);
  if (height <= 0) fail(`${path}.height`, "正の数である必要があります");
  return b.yaw === undefined ? { width, height } : { width, height, yaw: num(b.yaw, `${path}.yaw`) };
}

function scene(value: unknown, path: string): Scene {
  const s = obj(value, path);
  const splat = obj(s.splat, `${path}.splat`);
  const transform = s.transform === undefined ? {} : obj(s.transform, `${path}.transform`);
  const render = s.render === undefined ? {} : obj(s.render, `${path}.render`);
  const camera = s.camera === undefined ? {} : obj(s.camera, `${path}.camera`);
  const entrances = s.entrances ?? [];
  if (!Array.isArray(entrances)) {
    fail(`${path}.entrances`, "配列である必要があります");
  }
  const splatUrl = str(splat.url, `${path}.splat.url`);
  return {
    id: str(s.id, `${path}.id`),
    title: str(s.title, `${path}.title`),
    splat: {
      url: splatUrl,
      paged: bool(splat.paged, `${path}.splat.paged`, splatUrl.toLowerCase().endsWith(".rad")),
    },
    transform: {
      rotation: transform.rotation === undefined ? [0, 0, 0] : vec3(transform.rotation, `${path}.transform.rotation`),
      flipX: bool(transform.flipX, `${path}.transform.flipX`, false),
      flipY: bool(transform.flipY, `${path}.transform.flipY`, false),
      flipZ: bool(transform.flipZ, `${path}.transform.flipZ`, false),
      scale: num(transform.scale, `${path}.transform.scale`, 1),
    },
    render: {
      exposure: num(render.exposure, `${path}.render.exposure`, 1),
      focalAdjustment: num(render.focalAdjustment, `${path}.render.focalAdjustment`, 1),
    },
    camera: {
      moveSpeed: num(camera.moveSpeed, `${path}.camera.moveSpeed`, 1),
      fov: num(camera.fov, `${path}.camera.fov`, 60),
    },
    initialView:
      s.initialView === undefined
        ? { position: [0, 0, 0], yaw: 0, pitch: 0 }
        : view(s.initialView, `${path}.initialView`),
    bounds: s.bounds === undefined ? undefined : bounds(s.bounds, `${path}.bounds`),
    boundary: s.boundary === undefined ? undefined : boundary(s.boundary, `${path}.boundary`),
    walk: s.walk === undefined ? undefined : walk(s.walk, `${path}.walk`),
    walls: wallLines(s.walls, `${path}.walls`),
    plates: plates(s.plates, `${path}.plates`),
    entrances: entrances.map((e, i) => entrance(e, `${path}.entrances[${i}]`)),
  };
}

/** Validates raw JSON and fills defaults. Throws ManifestError with the offending path. */
export function parseManifest(value: unknown): Manifest {
  const m = obj(value, "(root)");
  const version = num(m.version, "version");
  if (version !== MANIFEST_VERSION) {
    fail("version", `${MANIFEST_VERSION} のみ対応しています（${version}）`);
  }
  if (!Array.isArray(m.scenes) || m.scenes.length === 0) {
    fail("scenes", "1つ以上のシーンが必要です");
  }
  const scenes = m.scenes.map((s, i) => scene(s, `scenes[${i}]`));
  const manifest: Manifest = {
    version,
    title: str(m.title, "title"),
    assetBaseUrl: optStr(m.assetBaseUrl, "assetBaseUrl", "./"),
    startSceneId: str(m.startSceneId, "startSceneId"),
    scenes,
  };

  const ids = new Set<string>();
  for (const s of scenes) {
    if (ids.has(s.id)) fail("scenes", `シーン id "${s.id}" が重複しています`);
    ids.add(s.id);
  }
  if (!ids.has(manifest.startSceneId)) {
    fail("startSceneId", `シーン "${manifest.startSceneId}" がありません`);
  }
  for (const s of scenes) {
    const entranceIds = new Set<string>();
    for (const e of s.entrances) {
      if (entranceIds.has(e.id)) fail(`scenes(${s.id}).entrances`, `入口 id "${e.id}" が重複しています`);
      entranceIds.add(e.id);
      if (e.target.type === "scene" && !ids.has(e.target.sceneId)) {
        fail(`scenes(${s.id}).entrances(${e.id}).target.sceneId`, `シーン "${e.target.sceneId}" がありません`);
      }
    }
  }
  return manifest;
}

export function findScene(manifest: Manifest, id: string): Scene {
  const found = manifest.scenes.find((s) => s.id === id);
  if (!found) {
    throw new ManifestError(`シーン "${id}" がありません`);
  }
  return found;
}

/** Where an entrance leads, for labels: the target scene's title, or the kind of content. */
export function entranceTargetLabel(manifest: Manifest, entrance: Entrance): string {
  const { target } = entrance;
  if (target.type === "scene") {
    return manifest.scenes.find((s) => s.id === target.sceneId)?.title ?? target.sceneId;
  }
  if (target.type === "view") return "この場所からの眺め";
  return target.type === "mesh" ? "3Dモデル" : "Webページ";
}

/**
 * Resolves an asset path: absolute URLs pass through, others resolve against
 * assetBaseUrl, which itself resolves against the (absolute) manifest URL.
 */
export function resolveAssetUrl(manifest: Manifest, manifestUrl: string, path: string): string {
  const base = new URL(manifest.assetBaseUrl, manifestUrl);
  if (!base.pathname.endsWith("/")) {
    base.pathname += "/";
  }
  return new URL(path, base).href;
}

/** Whether a web page target is on another site (an absolute URL), not in the tour's own folder. */
export function isExternalPage(target: EntranceTarget): boolean {
  return target.type === "url" && /^[a-z][a-z0-9+.-]*:|^\/\//i.test(target.url.trim());
}

/**
 * The image an entrance's popup shows, if any: the author's thumbnail before
 * the automatic one. An external web page shows only its OGP image (the
 * automatic one), a page of the tour's own site only the author's.
 */
export function entranceThumbnail(entrance: Entrance): string | undefined {
  if (isExternalPage(entrance.target)) return entrance.autoThumbnail;
  if (entrance.target.type === "url") return entrance.thumbnail;
  return entrance.thumbnail ?? entrance.autoThumbnail;
}

// Unknown fields: the parser ignores what it does not read, so a misspelt
// name ("wall" for "walls") silently does nothing. manifestWarnings lists
// them, with the known name they most look like. Names starting with "_" or
// "$" (comments, "$schema") are left alone.

const KNOWN_KEYS: Record<string, readonly string[]> = {
  manifest: ["version", "title", "startSceneId", "assetBaseUrl", "scenes"],
  scene: ["id", "title", "splat", "transform", "render", "camera", "initialView", "bounds", "boundary", "walk", "walls", "plates", "entrances"],
  splat: ["url", "paged"],
  transform: ["rotation", "flipX", "flipY", "flipZ", "scale"],
  render: ["exposure", "focalAdjustment"],
  camera: ["moveSpeed", "fov"],
  view: ["position", "yaw", "pitch"],
  bounds: ["min", "max"],
  boundary: ["points"],
  walk: ["voxels", "eyeHeight", "childEyeHeight", "radius", "stepHeight", "jumpHeight", "start"],
  wall: ["points", "height"],
  plate: ["points"],
  entrance: ["id", "position", "kind", "title", "description", "thumbnail", "image", "autoThumbnail", "preview", "target", "barrier"],
  barrier: ["width", "yaw", "height"],
  "target.scene": ["type", "sceneId", "arrival"],
  "target.mesh": ["type", "url", "exposure"],
  "target.url": ["type", "url"],
  "target.view": ["type", "view"],
};

/** Edit distance with swapped neighbours counting as one edit, for "did you mean". */
function distance(a: string, b: string): number {
  const d: number[][] = Array.from({ length: a.length + 1 }, (_, i) =>
    Array.from({ length: b.length + 1 }, (_, j) => (i === 0 ? j : j === 0 ? i : 0)),
  );
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
      }
    }
  }
  return d[a.length][b.length];
}

function isObject(value: unknown): value is Json {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Fields of a manifest (as read from the file) that the viewer does not
 * use, e.g. misspelt ones, as messages with their path. Empty when all are
 * known; never throws (the manifest may be invalid too). `extraKeys` adds
 * fields read by viewer plugins, by kind ("scene", "entrance", ...).
 */
export function manifestWarnings(value: unknown, extraKeys: Partial<Record<string, readonly string[]>> = {}): string[] {
  const warnings: string[] = [];
  const check = (o: unknown, kind: string, path: string) => {
    if (!isObject(o)) return;
    // Fields read by plugins (extraKeys) count as known.
    const known = [...KNOWN_KEYS[kind], ...(extraKeys[kind] ?? [])];
    for (const key of Object.keys(o)) {
      if (known.includes(key) || key.startsWith("_") || key.startsWith("$")) continue;
      const lower = key.toLowerCase();
      const guess =
        known.find((k) => k.toLowerCase() === lower) ??
        known
          .map((k) => ({ k, d: distance(lower, k.toLowerCase()), prefix: k.toLowerCase().startsWith(lower) }))
          .filter(({ d }) => d <= Math.max(1, Math.floor(key.length / 4)))
          // Closest first; on a tie, a name that starts with what was typed ("wall" → "walls").
          .sort((x, y) => x.d - y.d || Number(y.prefix) - Number(x.prefix))[0]?.k;
      const where = path ? `${path}.${key}` : key;
      warnings.push(guess ? `${where} は使われていません（${guess} の間違いではありませんか）` : `${where} は使われていません`);
    }
  };
  const each = (list: unknown, f: (item: unknown, path: string) => void, path: string) => {
    if (Array.isArray(list)) list.forEach((item, i) => f(item, `${path}[${i}]`));
  };
  check(value, "manifest", "");
  if (!isObject(value)) return warnings;
  each(
    value.scenes,
    (s, sp) => {
      check(s, "scene", sp);
      if (!isObject(s)) return;
      for (const kind of ["splat", "transform", "render", "camera", "bounds", "boundary", "walk"] as const) check(s[kind], kind, `${sp}.${kind}`);
      check(s.initialView, "view", `${sp}.initialView`);
      each(s.walls, (w, wp) => check(w, "wall", wp), `${sp}.walls`);
      each(s.plates, (w, wp) => check(w, "plate", wp), `${sp}.plates`);
      each(
        s.entrances,
        (e, ep) => {
          check(e, "entrance", ep);
          if (!isObject(e)) return;
          if (isObject(e.barrier)) check(e.barrier, "barrier", `${ep}.barrier`);
          const t = e.target;
          if (isObject(t) && typeof t.type === "string" && KNOWN_KEYS[`target.${t.type}`]) {
            check(t, `target.${t.type}`, `${ep}.target`);
            check(t.arrival, "view", `${ep}.target.arrival`);
            check(t.view, "view", `${ep}.target.view`);
          }
        },
        `${sp}.entrances`,
      );
    },
    "scenes",
  );
  return warnings;
}
