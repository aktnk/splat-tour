import * as THREE from "three";
import { SplatMesh, type SparkRenderer } from "@sparkjsdev/spark";
import type { Bounds, Scene, Vec3, View } from "../core/manifest";
import type { SplatAlign } from "./plugins";

// Owns the splat of the current scene. The splat and everything positioned in
// scene-local coordinates (entrance markers) live under `root`, which carries
// the scene transform, so a flip or scale moves them together.

const DEG = Math.PI / 180;

/** A splat file's bytes as a stream (Spark reads it piece by piece). */
export interface SplatStream {
  stream: ReadableStream<Uint8Array>;
  /** The file's size in bytes. */
  length: number;
}

export interface SplatView {
  root: THREE.Group;
  getMesh(): SplatMesh | null;
  /**
   * Replaces the current splat; resolves once it is initialized. `paged` and
   * `align` (its place in the scene's frame, for a plugin's other splat of
   * the scene) default to the scene's own splat. With `stream`, the file's
   * bytes are read from it instead of fetched (`url` then only names the
   * file, for its format), e.g. to read a large file in pieces.
   */
  load(scene: Scene, url: string, options?: { paged?: boolean; align?: SplatAlign; stream?: SplatStream }): Promise<void>;
  /**
   * True until the loaded splat has produced visible splats; for a streamed
   * (paged) splat, until its first chunk, the coarse levels, has arrived.
   */
  isLoading(): boolean;
  /** True while streamed chunks are being fetched or uploaded. */
  isStreaming(): boolean;
  applyView(view: View): void;
  /** Overrides the scene rotation (degrees, XYZ Euler), e.g. to preview floor alignment. */
  setRotation(degrees: Vec3): void;
  currentView(): View;
  /** Keeps the camera inside the scene's bounds; true if it had to move it. */
  clampCamera(bounds: Bounds | undefined): boolean;
  toLocal(world: THREE.Vector3): Vec3;
}

/** The scene rotation in degrees (XYZ Euler), with 180 added per flip. */
function sceneRotation(s: Scene): Vec3 {
  const { rotation, flipX, flipY, flipZ } = s.transform;
  return [rotation[0] + (flipX ? 180 : 0), rotation[1] + (flipY ? 180 : 0), rotation[2] + (flipZ ? 180 : 0)];
}

/** Scene-local to world for a scene, as SplatView.root carries it once the scene is loaded. */
export function sceneMatrix(s: Scene): THREE.Matrix4 {
  const [x, y, z] = sceneRotation(s);
  return new THREE.Matrix4().compose(
    new THREE.Vector3(),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(x * DEG, y * DEG, z * DEG, "XYZ")),
    new THREE.Vector3().setScalar(s.transform.scale),
  );
}

export function setupSplatView(
  scene: THREE.Scene,
  camera: THREE.PerspectiveCamera,
  sparkRenderer: SparkRenderer,
): SplatView {
  const root = new THREE.Group();
  scene.add(root);
  let mesh: SplatMesh | null = null;

  function applyTransform(s: Scene): void {
    setRotation(sceneRotation(s));
    root.scale.setScalar(s.transform.scale);
    root.updateMatrixWorld(true);
  }

  function setRotation(degrees: Vec3): void {
    root.rotation.set(degrees[0] * DEG, degrees[1] * DEG, degrees[2] * DEG, "XYZ");
    root.updateMatrixWorld(true);
  }

  const view: SplatView = {
    root,
    getMesh() {
      return mesh;
    },
    async load(s: Scene, url: string, options = {}) {
      if (mesh) {
        root.remove(mesh);
        mesh.dispose();
        mesh = null;
      }
      applyTransform(s);
      sparkRenderer.focalAdjustment = s.render.focalAdjustment;
      camera.fov = s.camera.fov;
      camera.updateProjectionMatrix();

      const next = options.stream
        ? new SplatMesh({ stream: options.stream.stream, streamLength: options.stream.length, fileName: url })
        : new SplatMesh({ url, paged: options.paged ?? s.splat.paged });
      next.recolor.setScalar(s.render.exposure);
      const align = options.align;
      if (align) {
        next.position.set(...align.position);
        next.rotation.set(align.rotation[0] * DEG, align.rotation[1] * DEG, align.rotation[2] * DEG, "XYZ");
        next.scale.setScalar(align.scale);
        next.updateMatrixWorld(true);
      }
      mesh = next;
      root.add(next);
      await next.initialized;
    },
    isLoading() {
      if (mesh === null) return false;
      if (!mesh.isInitialized || sparkRenderer.activeSplats === 0) return true;
      const pager = sparkRenderer.pager;
      // Streamed: the header alone draws nothing; chunk 0 holds the coarse levels.
      if (mesh.paged && pager) return pager.splatsChunkToPage.get(mesh.paged)?.[0] == null;
      return false;
    },
    isStreaming() {
      const pager = sparkRenderer.pager;
      return pager !== undefined && (pager.fetchers.length > 0 || pager.fetched.length > 0);
    },
    setRotation,
    applyView(v: View) {
      camera.position.copy(root.localToWorld(new THREE.Vector3(...v.position)));
      camera.quaternion.setFromEuler(new THREE.Euler(v.pitch * DEG, v.yaw * DEG, 0, "YXZ"));
    },
    currentView() {
      const euler = new THREE.Euler().setFromQuaternion(camera.quaternion, "YXZ");
      return {
        position: view.toLocal(camera.position),
        yaw: Math.round((euler.y / DEG) * 10) / 10,
        pitch: Math.round((euler.x / DEG) * 10) / 10,
      };
    },
    clampCamera(b: Bounds | undefined) {
      if (!b) {
        return false;
      }
      const local = root.worldToLocal(camera.position.clone());
      const clamped = local.clone().clamp(new THREE.Vector3(...b.min), new THREE.Vector3(...b.max));
      if (clamped.equals(local)) {
        return false;
      }
      camera.position.copy(root.localToWorld(clamped));
      return true;
    },
    toLocal(world: THREE.Vector3) {
      const local = root.worldToLocal(world.clone());
      const round = (n: number) => Math.round(n * 1000) / 1000;
      return [round(local.x), round(local.y), round(local.z)];
    },
  };
  return view;
}
