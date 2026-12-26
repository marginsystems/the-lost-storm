import { CENTRED, settleFrame, type EncounterFrame } from './encounter-frame.ts';
import type { FloorTest, PassThrough } from './terrain-lift.ts';
import { rayToFloor, rayToSurface } from './terrain-lift.ts';
import type { PerspectiveCamera, Vector2 } from 'three';
import { MathUtils, Plane, Quaternion, Raycaster, Vector3 } from 'three';
import type { ElementSize } from './element-size.ts';
import type { AccentPose, CameraAccent } from './camera-accent.ts';
import { sampleAccent, stepAccent, STILL_ACCENT_POSE, stillAccent, triggerHitAccent, triggerLevelAccent } from './camera-accent.ts';
import type { CameraFall, FallPose } from './camera-fall.ts';
import { fallPose, stepFall, UPRIGHT } from './camera-fall.ts';
import { watchMotion } from './effect-kit.ts';
import { VOLLEY } from './volley-kick.ts';
export { liftAt } from './terrain-lift.ts';

export const CAMERA = {
  fov: 40,
  yawDegrees: 45,
  pitchDegrees: 45,
  vistaPitch: 36,
  vistaHeight: 3.1,
  distance: 20,
  minDistance: 12,
  maxDistance: 26,
  zoomStep: 0.0016,
  zoomRate: 16,
  followRate: 11,
  arrival: { nearer: 0.17, rate: 3.4 },
  lookHeight: -1.2,
  turnNoise: 1e-9,
} as const;

export const ADVENTURE = { distance: 17.5, pitchDegrees: 41.5, lookHeight: -0.32 } as const;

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
  update(dt: number, targetX: number, targetZ: number, targetY?: number, sample?: FollowSample, vista?: boolean, encounter?: EncounterFrame): void;
  snap(targetX: number, targetZ: number, targetY?: number): void;
  shift(byX: number, byZ: number): void;
  frame(shot: CameraShot | null): void;
  zoomBy(wheelDelta: number): void;
  holdDistance(reach: number): void;
  arrive(): void;
  addTrauma(amount: number): void;
  punch(dirX: number, dirZ: number, amount: number): void;
  levelUp(): void;
  fall(down: boolean): void;
  groundPoint(pointer: Vector2, heightOf?: (x: number, z: number) => number, through?: PassThrough | null, isFloor?: FloorTest | null): Vector3 | null;
  project(x: number, y: number, z: number, out: Vector2): boolean;
}

export function zoomTarget(wanted: number, wheelDelta: number): number {
  return Math.min(CAMERA.maxDistance, Math.max(CAMERA.minDistance, wanted * (1 + wheelDelta * CAMERA.zoomStep)));
}

function turnBetween(from: Quaternion, to: Quaternion): number {
  return Math.max(Math.abs(from.x - to.x), Math.abs(from.y - to.y), Math.abs(from.z - to.z), Math.abs(from.w - to.w));
}

export function createIsoCamera(camera: PerspectiveCamera, size: ElementSize, reducedMotion?: () => boolean, profile: 'wide' | 'adventure' = 'wide'): IsoCamera {
  const motion = reducedMotion === undefined ? watchMotion() : null;
  const isReduced = (): boolean => (reducedMotion === undefined ? motion?.reduced === true : reducedMotion());
  const offset: Vector3 = new Vector3();
  const right: Vector3 = new Vector3();
  const focus: Vector3 = new Vector3();
  const previousTarget: Vector3 = new Vector3();
  const ground: Plane = new Plane(new Vector3(0, 1, 0), 0);
  const raycaster: Raycaster = new Raycaster();
  const hit: Vector3 = new Vector3();
  const projected: Vector3 = new Vector3();
  const heldTurn: Quaternion = new Quaternion();
  let distance: number = profile === 'adventure' ? ADVENTURE.distance : CAMERA.distance;
  let wantedDistance: number = distance;
  let accent: CameraAccent = stillAccent();
  let fallen: CameraFall = UPRIGHT;
  let zoomVelocity: number = 0;
  let near: number = 0;
  let nearVelocity: number = 0;
  let followingFraming: boolean = false;
  let framingWeight: number = 0;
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

  let room: EncounterFrame = CENTRED;
  let scenic: boolean = false;
  const pose = (): number => {
    const zoom: number = shot === null ? distance : wantedDistance;
    const nearView: number = profile === 'adventure' ? (1 - framingWeight) * (1 - MathUtils.smoothstep(zoom, ADVENTURE.distance, CAMERA.distance)) : 0;
    const blend: number = scenic ? MathUtils.smoothstep(zoom, CAMERA.distance, CAMERA.maxDistance) : 0;
    const pitch: number = MathUtils.lerp(MathUtils.lerp(CAMERA.pitchDegrees, ADVENTURE.pitchDegrees, nearView), CAMERA.vistaPitch, blend);
    const height: number = MathUtils.lerp(MathUtils.lerp(CAMERA.lookHeight, ADVENTURE.lookHeight, nearView), CAMERA.vistaHeight, blend);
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
    const poseAccent: AccentPose = shot !== null || isReduced() ? STILL_ACCENT_POSE : sampleAccent(accent);
    const lean: FallPose = fallPose(shot !== null || isReduced() ? UPRIGHT : fallen);
    const arriving: number = 1 - CAMERA.arrival.nearer * near;
    const follow: EncounterFrame = shot === null && !isReduced() ? room : CENTRED;
    const framed: number = pose();
    const reach: number = Math.max(framed, Math.min(CAMERA.maxDistance, framed * (1 + follow.widen))) * poseAccent.zoomScale * lean.zoomScale * arriving;
    const lookX: number = focus.x + follow.x + poseAccent.shiftX + right.x * swayX;
    const lookY: number = focus.y + lookHeight + poseAccent.liftY + swayY - lean.lower;
    const lookZ: number = focus.z + follow.z + poseAccent.shiftZ + right.z * swayX;
    camera.position.set(lookX + offset.x * reach, lookY + offset.y * reach, lookZ + offset.z * reach);
    camera.up.set(0, 1, 0);
    camera.lookAt(lookX, lookY, lookZ);
    if (turnBetween(heldTurn, camera.quaternion) > CAMERA.turnNoise) heldTurn.copy(camera.quaternion);
    else camera.quaternion.copy(heldTurn);
    camera.updateMatrixWorld();
  };

  return {
    update(dt: number, targetX: number, targetZ: number, targetY: number = 0, sample: FollowSample = 'motion', vista: boolean = false, encounter: EncounterFrame = CENTRED): void {
      room = sample !== 'step' && shot === null && !isReduced() ? settleFrame(room, sample === 'framing' ? CENTRED : encounter, dt) : CENTRED;
      scenic = vista;
      const followSpan: number = CAMERA.followRate * dt;
      const follow: number = -Math.expm1(-followSpan);
      const motionWeight: number = followSpan > 0 ? 1 - follow / followSpan : 0;
      const framed: boolean = sample === 'framing';
      const cut: boolean = sample === 'step' || framed !== followingFraming;
      const travelWeight: number = cut ? follow : motionWeight;
      followingFraming = framed;
      framingWeight += ((framed ? 1 : 0) - framingWeight) * follow;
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
      const pull: number = nearVelocity + CAMERA.arrival.rate * near;
      const settle: number = Math.exp(-CAMERA.arrival.rate * dt);
      near = (near + pull * dt) * settle;
      nearVelocity = (nearVelocity - CAMERA.arrival.rate * pull * dt) * settle;
      accent = isReduced() ? stillAccent() : stepAccent(accent, dt);
      fallen = stepFall(fallen, dt);
      place();
    },
    snap(targetX: number, targetZ: number, targetY: number = 0): void {
      room = CENTRED;
      focus.set(targetX, targetY, targetZ);
      previousTarget.copy(focus);
      followingFraming = false;
      framingWeight = 0;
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
      room = CENTRED;
      shot = next;
      if (next !== null) {
        near = 0;
        nearVelocity = 0;
      }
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
    arrive(): void {
      if (shot !== null || isReduced()) return;
      near = 1;
      nearVelocity = 0;
    },
    addTrauma(amount: number): void {
      if (isReduced()) return;
      accent = triggerHitAccent(accent, amount);
    },
    punch(dirX: number, dirZ: number, amount: number): void {
      if (isReduced()) return;
      accent = triggerHitAccent(accent, amount / VOLLEY.ceiling, dirX, dirZ);
    },
    levelUp(): void {
      if (isReduced()) return;
      accent = triggerLevelAccent(accent);
    },
    fall(down: boolean): void {
      if (fallen.down !== down) fallen = { ...fallen, down };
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
