import type { Camera, IUniform, Object3D, Scene, Texture, WebGLRenderer } from 'three';
import { Color, Frustum, HalfFloatType, Matrix4, PerspectiveCamera, Plane, Vector3, Vector4, WebGLRenderTarget } from 'three';
import type { Spring } from '../hud/character-spring.ts';
import { stepSpring } from '../hud/character-spring.ts';
import type { Reflections } from '../settings/settings.ts';
import { isDryRun } from '../three-kit/dry-draw.ts';
import type { MirrorSight } from '../three-kit/seen-instances.ts';
import { drawReflectedProps } from './prop-instances.ts';
import { clearRainSteps, PUDDLES } from './rain-steps.ts';
import type { SceneRelief } from './render-scale.ts';
import { drawReflectedCells } from './still-cells.ts';

export const RAIN_MIRROR = {
  sizes: [1, 0.5],
  cloudSize: 0.25,
  clip: 0.012,
  near: 0.05,
  parallel: 0.00001,
  reuseSeconds: 0.1,
  reuseDistance: 0.5,
  reuseTurn: 0.99995,
  faintest: 0.004,
  retries: 2,
  unreflectedLayer: 1,
} as const;

export function skipRainMirror(object: Object3D): void {
  object.traverse((node: Object3D): void => {
    node.layers.set(RAIN_MIRROR.unreflectedLayer);
  });
}

export interface CloudCover {
  lay(share: number): void;
}

interface ReflectedFloor {
  readonly root: Object3D;
  readonly receivers: readonly Object3D[];
  readonly height: number;
  readonly rain: number;
  readonly clouds?: Object3D | undefined;
  readonly cover?: CloudCover | undefined;
}

interface Showing {
  kind: Reflections;
  wet: boolean;
  given: number;
  retries: number;
  readonly share: Spring;
}

const floors: WeakMap<Scene, ReflectedFloor> = new WeakMap<Scene, ReflectedFloor>();
const showing: Showing = { kind: 'world', wet: false, given: 0, retries: 0, share: { value: 1, velocity: 0, target: 1 } };

function giveAll(): void {
  showing.given = 0;
  showing.retries = 0;
}

function tryAgain(): boolean {
  if (showing.given === 0 || showing.retries >= RAIN_MIRROR.retries) return false;
  showing.given -= 1;
  showing.retries += 1;
  return true;
}

export function drawReflections(kind: Reflections): void {
  if (kind === showing.kind) return;
  showing.kind = kind;
  giveAll();
}

export const REFLECTION_RELIEF: SceneRelief = {
  give(): boolean {
    if (!showing.wet || showing.kind === 'clouds' || showing.given >= RAIN_MIRROR.sizes.length) return false;
    showing.given += 1;
    return true;
  },
  takeBack: tryAgain,
  restore: giveAll,
};

export function easeReflections(dt: number): void {
  const { share, wet } = showing;
  share.target = showing.given >= RAIN_MIRROR.sizes.length || showing.kind === 'clouds' ? 0 : 1;
  if (wet) stepSpring(share, dt);
  if (wet && (share.target > 0 || share.value > RAIN_MIRROR.faintest)) return;
  share.value = share.target;
  share.velocity = 0;
}

function standsIn(scene: Scene, floor: ReflectedFloor | undefined): floor is ReflectedFloor {
  return floor !== undefined && floor.root.visible && floor.root.parent === scene;
}

function hasClouds(floor: ReflectedFloor | undefined): boolean {
  return floor?.clouds !== undefined && floor.clouds.parent !== null;
}

export function mirrorSight(scene: Scene): MirrorSight | undefined {
  const floor: ReflectedFloor | undefined = floors.get(scene);
  return standsIn(scene, floor) && showing.share.value > RAIN_MIRROR.faintest ? { level: floor.height, unseen: RAIN_MIRROR.unreflectedLayer } : undefined;
}

export function reflectFloor(scene: Scene, floor: ReflectedFloor, wet: number): () => void {
  clearRainSteps();
  tryAgain();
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
  readonly uRainShow: IUniform<number>;
  readonly uRainFall: IUniform<number>;
}

export const RAIN_MIRROR_UNIFORMS: RainMirrorUniforms = {
  uRainMirror: { value: null },
  uRainLens: { value: new Matrix4() },
  uRainLevel: { value: 0 },
  uRainOn: { value: 0 },
  uRainShow: { value: 0 },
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
  render(scene: Object3D, camera: Camera): void;
}

function mirrored(pixels: number, whole: boolean): number {
  const size: number = whole ? RAIN_MIRROR.sizes[Math.min(showing.given, RAIN_MIRROR.sizes.length - 1)] ?? 1 : RAIN_MIRROR.cloudSize;
  return Math.max(1, Math.round(pixels * size));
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
  const reflectClouds = (renderer: MirrorRenderer, { clouds }: ReflectedFloor, into: WebGLRenderTarget): void => {
    if (clouds === undefined) return;
    try {
      clouds.visible = true;
      target.setSize(mirrored(into.width, false), mirrored(into.height, false));
      renderer.setRenderTarget(target);
      renderer.render(clouds, camera);
    } finally {
      clouds.visible = false;
      renderer.setRenderTarget(into);
    }
  };
  const reflect = (renderer: MirrorRenderer, scene: Scene, floor: ReflectedFloor, into: WebGLRenderTarget, show: number): void => {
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
      floor.cover?.lay(1 - show);
      scene.background = null;
      renderer.setClearColor(empty, 0);
      target.setSize(mirrored(into.width, true), mirrored(into.height, true));
      renderer.setRenderTarget(target);
      drawReflectedCells(scene, camera, (): void => renderer.render(scene, camera));
    } finally {
      for (const object of hidden) object.visible = true;
      hidden.length = 0;
      if (floor.clouds !== undefined) floor.clouds.visible = false;
      floor.cover?.lay(0);
      scene.background = background;
      renderer.setClearColor(held, alpha);
      renderer.setRenderTarget(into);
    }
  };
  const reset = (): void => {
    uniforms.uRainOn.value = 0;
    uniforms.uRainShow.value = 0;
    uniforms.uRainMirror.value = null;
    uniforms.uRainFall.value = 0;
  };
  const soak = (floor: ReflectedFloor): void => {
    uniforms.uRainLevel.value = floor.height;
    uniforms.uRainFall.value = floor.rain;
    uniforms.uRainOn.value = 1;
  };
  const drawPlain = (renderer: MirrorRenderer, scene: Scene, viewer: Camera): void => {
    reuseFor = null;
    try {
      renderer.render(scene, viewer);
    } finally {
      reset();
    }
  };
  return {
    camera,
    target,
    aim,
    draw(renderer: MirrorRenderer, scene: Scene, viewer: Camera, into: WebGLRenderTarget, mobileStep: number = 0): void {
      reset();
      const floor: ReflectedFloor | undefined = floors.get(scene);
      const show: number = Math.min(1, showing.share.value);
      const whole: boolean = show > RAIN_MIRROR.faintest;
      const clouded: boolean = hasClouds(floor);
      if (floor === undefined || !(whole || clouded)) target.setSize(1, 1);
      if (isDryRun(renderer)) {
        drawPlain(renderer, scene, viewer);
        return;
      }
      showing.wet = standsIn(scene, floor);
      if (!standsIn(scene, floor)) {
        drawPlain(renderer, scene, viewer);
        return;
      }
      if (!(whole || clouded) || !(viewer instanceof PerspectiveCamera) || !aim(viewer, floor.height)) {
        soak(floor);
        drawPlain(renderer, scene, viewer);
        return;
      }
      const reuse: boolean = mobileStep > 0 && mobileStep < RAIN_MIRROR.reuseSeconds && reuseFor === floor.root.id && reflectedHeight === floor.height
        && target.width === mirrored(into.width, whole) && target.height === mirrored(into.height, whole) && mask === camera.layers.mask
        && from.distanceToSquared(camera.position) <= RAIN_MIRROR.reuseDistance ** 2 && Math.abs(turn.dot(camera.quaternion)) >= RAIN_MIRROR.reuseTurn;
      reuseFor = null;
      if (!reuse) {
        main.setFromProjectionMatrix(lens.multiplyMatrices(viewer.projectionMatrix, viewer.matrixWorldInverse), viewer.coordinateSystem, viewer.reversedDepth);
        if (whole) drawReflectedProps(scene, main, (): void => reflect(renderer, scene, floor, into, show));
        else reflectClouds(renderer, floor, into);
        lens.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
        from.copy(camera.position);
        turn.copy(camera.quaternion);
        mask = camera.layers.mask;
        reflectedHeight = floor.height;
        if (mobileStep > 0) reuseFor = floor.root.id;
      }
      soak(floor);
      uniforms.uRainLens.value.copy(lens);
      uniforms.uRainMirror.value = target.texture;
      uniforms.uRainShow.value = clouded ? 1 : show;
      const { autoUpdate, needsUpdate } = renderer.shadowMap;
      const { matrixWorldAutoUpdate } = scene;
      try {
        if (whole) {
          if (!reuse) scene.matrixWorldAutoUpdate = false;
          renderer.shadowMap.autoUpdate = false;
          renderer.shadowMap.needsUpdate = false;
        }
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
