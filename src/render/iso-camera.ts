import type { FloorTest, PassThrough } from './terrain-lift.ts';
import { rayToFloor, rayToSurface } from './terrain-lift.ts';
import type { PerspectiveCamera, Vector2 } from 'three';
import { MathUtils, Plane, Raycaster, Vector3 } from 'three';
import type { ElementSize } from './element-size.ts';
import type { Shake } from './shake.ts';
import { addPunch, addTrauma, settleShake, shakeStrength, stillShake } from './shake.ts';
export { liftAt } from './terrain-lift.ts';

export const CAMERA = {
  fov: 30,
  yawDegrees: 45,
  pitchDegrees: 50,
  vistaPitch: 31,
  vistaHeight: 3.1,
  distance: 28,
  minDistance: 9,
  maxDistance: 32,
  zoomStep: 0.0016,
  zoomRate: 16,
  followRate: 11,
  lookHeight: 1.1,
  shakeDistance: 0.85,
  shakeRoll: 0.018,
  shakeFrequency: 31,
} as const;

export interface ShotPose {
  readonly distance: number;
  readonly pitchDegrees: number;
  readonly yawDegrees: number;
  readonly lookHeight: number;
  readonly fitWidth: number;
}

export interface CameraShot {
  readonly pose: ShotPose;
  readonly blend: number;
  readonly swayX: number;
  readonly swayY: number;
}

type FollowSample = 'motion' | 'step' | 'framing';

export interface IsoCamera {
  update(dt: number, targetX: number, targetZ: number, targetY?: number, sample?: FollowSample, vista?: boolean): void;
  snap(targetX: number, targetZ: number, targetY?: number): void;
  shift(byX: number, byZ: number): void;
  frame(shot: CameraShot | null): void;
  zoomBy(wheelDelta: number): void;
  holdDistance(reach: number): void;
  addTrauma(amount: number): void;
  punch(dirX: number, dirZ: number, amount: number): void;
  groundPoint(pointer: Vector2, heightOf?: (x: number, z: number) => number, through?: PassThrough | null, isFloor?: FloorTest | null): Vector3 | null;
  project(x: number, y: number, z: number, out: Vector2): boolean;
}

function noise(time: number, seed: number): number {
  return Math.sin(time * 1.0 + seed * 12.9) * 0.5 + Math.sin(time * 2.3 + seed * 78.2) * 0.3 + Math.sin(time * 4.1 + seed * 37.7) * 0.2;
}

export function zoomTarget(wanted: number, wheelDelta: number): number {
  return Math.min(CAMERA.maxDistance, Math.max(CAMERA.minDistance, wanted * (1 + wheelDelta * CAMERA.zoomStep)));
}

export function createIsoCamera(camera: PerspectiveCamera, size: ElementSize): IsoCamera {
  const offset: Vector3 = new Vector3();
  const right: Vector3 = new Vector3();
  const focus: Vector3 = new Vector3();
  const previousTarget: Vector3 = new Vector3();
  const ground: Plane = new Plane(new Vector3(0, 1, 0), 0);
  const raycaster: Raycaster = new Raycaster();
  const hit: Vector3 = new Vector3();
  const projected: Vector3 = new Vector3();
  let distance: number = CAMERA.distance;
  let wantedDistance: number = CAMERA.distance;
  let shaking: Shake = stillShake();
  let zoomVelocity: number = 0;
  let time: number = 0;
  let followingFraming: boolean = false;
  let shot: CameraShot | null = null;
  let lookHeight: number = CAMERA.lookHeight;
  let swayX: number = 0;
  let swayY: number = 0;

  const aim = (yawDegrees: number, pitchDegrees: number): void => {
    const yaw: number = (yawDegrees * Math.PI) / 180;
    const pitch: number = (pitchDegrees * Math.PI) / 180;
    offset.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));
    right.set(Math.cos(yaw), 0, -Math.sin(yaw));
  };

  let scenic: boolean = false;
  const pose = (): number => {
    const blend: number = scenic ? MathUtils.smoothstep(shot === null ? distance : wantedDistance, CAMERA.distance, CAMERA.maxDistance) : 0;
    const pitch: number = MathUtils.lerp(CAMERA.pitchDegrees, CAMERA.vistaPitch, blend);
    const height: number = MathUtils.lerp(CAMERA.lookHeight, CAMERA.vistaHeight, blend);
    if (shot === null) {
      aim(CAMERA.yawDegrees, pitch);
      lookHeight = height;
      swayX = 0;
      swayY = 0;
      return distance;
    }
    const t: number = shot.blend;
    aim(shot.pose.yawDegrees + (CAMERA.yawDegrees - shot.pose.yawDegrees) * t, shot.pose.pitchDegrees + (pitch - shot.pose.pitchDegrees) * t);
    lookHeight = shot.pose.lookHeight + (height - shot.pose.lookHeight) * t;
    swayX = shot.swayX;
    swayY = shot.swayY;
    const halfWide: number = Math.atan(Math.tan((camera.fov * Math.PI) / 360) * camera.aspect);
    const close: number = Math.max(shot.pose.distance, shot.pose.fitWidth / (2 * Math.tan(halfWide)));
    return Math.exp(Math.log(close) + (Math.log(wantedDistance) - Math.log(close)) * t);
  };
  camera.fov = CAMERA.fov;
  camera.updateProjectionMatrix();

  const place = (): void => {
    const reach: number = pose();
    const shake: number = shakeStrength(shaking);
    const punchX: number = shaking.punch.x;
    const punchZ: number = shaking.punch.z;
    const shakeX: number = noise(time * CAMERA.shakeFrequency, 1) * shake * CAMERA.shakeDistance + swayX;
    const shakeY: number = noise(time * CAMERA.shakeFrequency, 2) * shake * CAMERA.shakeDistance + swayY;
    const lookX: number = focus.x + punchX + right.x * shakeX;
    const lookY: number = focus.y + lookHeight + shakeY;
    const lookZ: number = focus.z + punchZ + right.z * shakeX;
    camera.position.set(lookX + offset.x * reach, lookY + offset.y * reach, lookZ + offset.z * reach);
    camera.up.set(0, 1, 0);
    camera.lookAt(lookX, lookY, lookZ);
    camera.rotateZ(noise(time * CAMERA.shakeFrequency, 3) * shake * CAMERA.shakeRoll);
    camera.updateMatrixWorld();
  };

  return {
    update(dt: number, targetX: number, targetZ: number, targetY: number = 0, sample: FollowSample = 'motion', vista: boolean = false): void {
      scenic = vista;
      time += dt;
      const followSpan: number = CAMERA.followRate * dt;
      const follow: number = -Math.expm1(-followSpan);
      const motionWeight: number = followSpan > 0 ? 1 - follow / followSpan : 0;
      const framed: boolean = sample === 'framing';
      const cut: boolean = sample === 'step' || framed !== followingFraming;
      const travelWeight: number = cut ? follow : motionWeight;
      followingFraming = framed;
      focus.lerp(previousTarget, follow);
      focus.x += (targetX - previousTarget.x) * travelWeight;
      focus.y += (targetY - previousTarget.y) * travelWeight;
      focus.z += (targetZ - previousTarget.z) * travelWeight;
      previousTarget.set(targetX, targetY, targetZ);
      const offsetDistance: number = distance - wantedDistance;
      const speed: number = zoomVelocity + CAMERA.zoomRate * offsetDistance;
      const decay: number = Math.exp(-CAMERA.zoomRate * dt);
      distance = wantedDistance + (offsetDistance + speed * dt) * decay;
      zoomVelocity = (zoomVelocity - CAMERA.zoomRate * speed * dt) * decay;
      shaking = settleShake(shaking, dt);
      place();
    },
    snap(targetX: number, targetZ: number, targetY: number = 0): void {
      focus.set(targetX, targetY, targetZ);
      previousTarget.copy(focus);
      followingFraming = false;
      place();
    },
    shift(byX: number, byZ: number): void {
      focus.x += byX;
      focus.z += byZ;
      previousTarget.x += byX;
      previousTarget.z += byZ;
      place();
    },
    frame(next: CameraShot | null): void {
      if (next === null && shot !== null) {
        distance = wantedDistance;
        zoomVelocity = 0;
      }
      shot = next;
      place();
    },
    zoomBy(wheelDelta: number): void {
      wantedDistance = zoomTarget(wantedDistance, wheelDelta);
    },
    holdDistance(reach: number): void {
      wantedDistance = reach;
      distance = reach;
      zoomVelocity = 0;
    },
    addTrauma(amount: number): void {
      shaking = addTrauma(shaking, amount);
    },
    punch(dirX: number, dirZ: number, amount: number): void {
      shaking = addPunch(shaking, dirX, dirZ, amount);
    },
    groundPoint(pointer: Vector2, heightOf?: (x: number, z: number) => number, through: PassThrough | null = null, isFloor: FloorTest | null = null): Vector3 | null {
      raycaster.setFromCamera(pointer, camera);
      if (heightOf !== undefined) return isFloor === null ? rayToSurface(raycaster.ray, heightOf, hit, through) : rayToFloor(raycaster.ray, heightOf, isFloor, hit, through);
      return raycaster.ray.intersectPlane(ground, hit) === null ? null : hit;
    },
    project(x: number, y: number, z: number, out: Vector2): boolean {
      projected.set(x, y, z).project(camera);
      out.set((projected.x * 0.5 + 0.5) * size.width, (-projected.y * 0.5 + 0.5) * size.height);
      return projected.z > -1 && projected.z < 1;
    },
  };
}
