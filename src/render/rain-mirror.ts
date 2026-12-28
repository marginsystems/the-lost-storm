import type { Camera, IUniform, Object3D, Scene, Texture, WebGLRenderer } from 'three';
import { Color, Frustum, HalfFloatType, Matrix4, PerspectiveCamera, Plane, Vector3, Vector4, WebGLRenderTarget } from 'three';
import { isDryRun } from '../three-kit/dry-draw.ts';
import { drawReflectedProps } from './prop-instances.ts';
import { clearRainSteps, PUDDLES } from './rain-steps.ts';
import { drawReflectedCells } from './still-cells.ts';

export const RAIN_MIRROR = {
  clip: 0.012,
  near: 0.05,
  parallel: 0.00001,
  reuseSeconds: 0.1,
  reuseDistance: 0.5,
  reuseTurn: 0.99995,
  unreflectedLayer: 1,
} as const;

export function skipRainMirror(object: Object3D): void {
  object.traverse((node: Object3D): void => {
    node.layers.set(RAIN_MIRROR.unreflectedLayer);
  });
}

interface ReflectedFloor {
  readonly root: Object3D;
  readonly receivers: readonly Object3D[];
  readonly height: number;
  readonly rain: number;
  readonly clouds?: Object3D | undefined;
}

const floors: WeakMap<Scene, ReflectedFloor> = new WeakMap<Scene, ReflectedFloor>();

export function reflectFloor(scene: Scene, floor: ReflectedFloor, wet: number): () => void {
  clearRainSteps();
  if (wet <= PUDDLES.wetFrom) floors.delete(scene);
  else floors.set(scene, floor);
  return (): void => {
    if (floors.get(scene) === floor) floors.delete(scene);
  };
}

interface RainMirrorUniforms {
  readonly uRainMirror: IUniform<Texture | null>;
  readonly uRainLens: IUniform<Matrix4>;
  readonly uRainLevel: IUniform<number>;
  readonly uRainOn: IUniform<number>;
  readonly uRainFall: IUniform<number>;
}

export const RAIN_MIRROR_UNIFORMS: RainMirrorUniforms = {
  uRainMirror: { value: null },
  uRainLens: { value: new Matrix4() },
  uRainLevel: { value: 0 },
  uRainOn: { value: 0 },
  uRainFall: { value: 0 },
};

export interface RainMirror {
  readonly camera: PerspectiveCamera;
  readonly target: WebGLRenderTarget;
  aim(eye: PerspectiveCamera, level: number): boolean;
  draw(renderer: MirrorRenderer, scene: Scene, viewer: Camera, into: WebGLRenderTarget, mobileStep?: number): void;
  dispose(): void;
}

export interface MirrorRenderer {
  readonly shadowMap: Pick<WebGLRenderer['shadowMap'], 'autoUpdate' | 'needsUpdate'>;
  getClearColor(out: Color): Color;
  getClearAlpha(): number;
  setClearColor(color: Color, alpha: number): void;
  setRenderTarget(target: WebGLRenderTarget): void;
  render(scene: Scene, camera: Camera): void;
}

export function createRainMirror(samples: number): RainMirror {
  const camera: PerspectiveCamera = new PerspectiveCamera();
  const target: WebGLRenderTarget = new WebGLRenderTarget(1, 1, { type: HalfFloatType, samples, resolveDepthBuffer: false });
  const uniforms: RainMirrorUniforms = RAIN_MIRROR_UNIFORMS;
  const aimAt: Vector3 = new Vector3();
  const plane: Plane = new Plane();
  const cut: Vector4 = new Vector4();
  const corner: Vector4 = new Vector4();
  const held: Color = new Color();
  const empty: Color = new Color(0);
  const hidden: Object3D[] = [];
  const lens: Matrix4 = new Matrix4();
  const main: Frustum = new Frustum();
  const from: Vector3 = new Vector3();
  const turn = camera.quaternion.clone();
  let reuseFor: number | null = null;
  let reflectedHeight: number = 0;
  let mask: number = 0;
  const aim = (eye: PerspectiveCamera, level: number): boolean => {
    eye.getWorldPosition(camera.position);
    if (camera.position.y <= level + RAIN_MIRROR.near) return false;
    camera.position.y = 2 * level - camera.position.y;
    eye.getWorldDirection(aimAt);
    aimAt.y *= -1;
    camera.up.setFromMatrixColumn(eye.matrixWorld, 1);
    camera.up.x *= -1;
    camera.up.z *= -1;
    camera.lookAt(aimAt.add(camera.position));
    camera.updateMatrixWorld();
    camera.layers.mask = eye.layers.mask;
    camera.layers.disable(RAIN_MIRROR.unreflectedLayer);
    camera.near = eye.near;
    camera.far = eye.far;
    camera.fov = eye.fov;
    camera.aspect = eye.aspect;
    camera.projectionMatrix.copy(eye.projectionMatrix);
    plane.setComponents(0, 1, 0, -level - RAIN_MIRROR.clip).applyMatrix4(camera.matrixWorldInverse);
    cut.set(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant);
    corner.set(Math.sign(cut.x), Math.sign(cut.y), 1, 1).applyMatrix4(eye.projectionMatrixInverse);
    const dot: number = cut.dot(corner);
    if (dot <= RAIN_MIRROR.parallel) return false;
    cut.multiplyScalar(2 / dot);
    const projection = camera.projectionMatrix.elements;
    projection[2] = cut.x;
    projection[6] = cut.y;
    projection[10] = cut.z + 1;
    projection[14] = cut.w;
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    return true;
  };
  const reflect = (renderer: MirrorRenderer, scene: Scene, floor: ReflectedFloor, into: WebGLRenderTarget): void => {
    const background: Scene['background'] = scene.background;
    const alpha: number = renderer.getClearAlpha();
    renderer.getClearColor(held);
    try {
      for (const object of floor.receivers) {
        if (!object.visible) continue;
        hidden.push(object);
        object.visible = false;
      }
      if (floor.clouds !== undefined) floor.clouds.visible = true;
      scene.background = null;
      renderer.setClearColor(empty, 0);
      target.setSize(into.width, into.height);
      renderer.setRenderTarget(target);
      drawReflectedCells(scene, camera, (): void => renderer.render(scene, camera));
    } finally {
      for (const object of hidden) object.visible = true;
      hidden.length = 0;
      if (floor.clouds !== undefined) floor.clouds.visible = false;
      scene.background = background;
      renderer.setClearColor(held, alpha);
      renderer.setRenderTarget(into);
    }
  };
  const reset = (): void => {
    uniforms.uRainOn.value = 0;
    uniforms.uRainMirror.value = null;
    uniforms.uRainFall.value = 0;
  };
  return {
    camera,
    target,
    aim,
    draw(renderer: MirrorRenderer, scene: Scene, viewer: Camera, into: WebGLRenderTarget, mobileStep: number = 0): void {
      reset();
      const floor: ReflectedFloor | undefined = floors.get(scene);
      if (floor === undefined) target.setSize(1, 1);
      if (floor === undefined || !floor.root.visible || floor.root.parent !== scene || !(viewer instanceof PerspectiveCamera) || isDryRun(renderer) || !aim(viewer, floor.height)) {
        reuseFor = null;
        renderer.render(scene, viewer);
        return;
      }
      const reuse: boolean = mobileStep > 0 && mobileStep < RAIN_MIRROR.reuseSeconds && reuseFor === floor.root.id && reflectedHeight === floor.height
        && target.width === into.width && target.height === into.height && mask === camera.layers.mask
        && from.distanceToSquared(camera.position) <= RAIN_MIRROR.reuseDistance ** 2 && Math.abs(turn.dot(camera.quaternion)) >= RAIN_MIRROR.reuseTurn;
      reuseFor = null;
      if (!reuse) {
        if (mobileStep > 0) {
          main.setFromProjectionMatrix(lens.multiplyMatrices(viewer.projectionMatrix, viewer.matrixWorldInverse), viewer.coordinateSystem, viewer.reversedDepth);
          drawReflectedProps(scene, main, (): void => reflect(renderer, scene, floor, into));
        } else reflect(renderer, scene, floor, into);
        lens.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
        from.copy(camera.position);
        turn.copy(camera.quaternion);
        mask = camera.layers.mask;
        reflectedHeight = floor.height;
        if (mobileStep > 0) reuseFor = floor.root.id;
      }
      uniforms.uRainLens.value.copy(lens);
      uniforms.uRainLevel.value = floor.height;
      uniforms.uRainFall.value = floor.rain;
      uniforms.uRainMirror.value = target.texture;
      uniforms.uRainOn.value = 1;
      const { autoUpdate, needsUpdate } = renderer.shadowMap;
      const { matrixWorldAutoUpdate } = scene;
      try {
        if (!reuse) scene.matrixWorldAutoUpdate = false;
        renderer.shadowMap.autoUpdate = false;
        renderer.shadowMap.needsUpdate = false;
        renderer.render(scene, viewer);
      } finally {
        scene.matrixWorldAutoUpdate = matrixWorldAutoUpdate;
        renderer.shadowMap.autoUpdate = autoUpdate;
        renderer.shadowMap.needsUpdate = needsUpdate;
        reset();
      }
    },
    dispose(): void {
      if (uniforms.uRainMirror.value === target.texture) reset();
      target.dispose();
    },
  };
}
