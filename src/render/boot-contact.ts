import { type Object3D, Vector3 } from 'three';
import type { ActorPose, ActorView, SyncOptions } from './actor-pose.ts';
import { guardFootwork, type GuardFootwork } from './guard-footwork.ts';
import { easeInOut } from './motion-blend.ts';
import { soleHeight } from './stride-contact.ts';
import { strideLeg, type StrideLeg } from './stride-leg.ts';

const FOOT = {
  tread: 0.006,
  hold: 0.108,
  air: 0.18,
  limit: 0.16,
  equal: 0.034,
  speed: 2.6,
  stride: 5.4,
  release: 0.065,
  ground: 0.038,
  lost: 0.72,
} as const;

interface Boot {
  readonly thigh: Object3D;
  readonly knee: Object3D;
  readonly ankle: Object3D;
  readonly toe: Object3D;
  readonly leg: StrideLeg;
  readonly previous: Vector3;
  travel: number;
}

function boot(root: Object3D, side: string): Boot | null {
  const thigh = root.getObjectByName('thigh_' + side);
  const knee = thigh?.getObjectByName('calf_' + side);
  const ankle = knee?.getObjectByName('foot_' + side);
  const toe = ankle?.getObjectByName('ball_' + side);
  if (!thigh || !knee || !ankle || !toe || toe.parent !== ankle || toe.position.y <= 0) return null;
  return { thigh, knee, ankle, toe, leg: strideLeg(thigh, knee, ankle), previous: new Vector3(), travel: 0 };
}

function soleLift(above: number, nearest: number, pressure: number, sweep: number): number {
  const weight: number = above <= 0 ? 1 : pressure * (1 - easeInOut((above - nearest) / FOOT.equal));
  const rise: number = Math.max(sweep * FOOT.release - above, -above * weight);
  return Math.min(FOOT.limit, rise);
}

export interface BootContact {
  apply(floor: number, braced: boolean, dt: number, guard?: ActorPose): void;
  reset(): void;
  restore(): void;
}

export function bootContact(root: Object3D, scale: number): BootContact | null {
  if (!(scale > 0)) return null;
  const left = boot(root, 'l');
  const right = boot(root, 'r');
  if (!left || !right) return null;
  const offset = new Vector3();
  const pole = new Vector3();
  const at = new Vector3();
  let started: boolean = false;
  let stance: GuardFootwork | undefined;
  const moving = (foot: Boot, dt: number): number => {
    at.setFromMatrixPosition(foot.ankle.matrixWorld).setY(0);
    const drift: number = at.distanceTo(foot.previous) / scale;
    foot.previous.copy(at);
    if (!started || drift > FOOT.lost) foot.travel = 0;
    else if (dt > 0) foot.travel = easeInOut((drift / dt - FOOT.speed) / (FOOT.stride - FOOT.speed));
    return foot.travel;
  };
  const load = (foot: Boot, rise: number, step?: Vector3): void => {
    offset.set(0, scale * rise, 0);
    if (step !== undefined) offset.add(step);
    if (offset.lengthSq() > 0) foot.leg.place(offset, 1, pole);
  };
  return {
    reset(): void {
      started = false;
      stance?.reset();
    },
    apply(floor: number, braced: boolean, dt: number, guard?: ActorPose): void {
      left.toe.updateWorldMatrix(true, false);
      right.toe.updateWorldMatrix(true, false);
      const a: number = (soleHeight(left.ankle, left.toe) - floor) / scale - FOOT.tread;
      const b: number = (soleHeight(right.ankle, right.toe) - floor) / scale - FOOT.tread;
      const nearest: number = Math.min(a, b);
      const pressure: number = braced ? 1 - easeInOut((nearest - FOOT.hold) / (FOOT.air - FOOT.hold)) : 0;
      pole.set(Math.sin(root.rotation.y), 0, Math.cos(root.rotation.y));
      const l: number = moving(left, dt);
      const r: number = moving(right, dt);
      const off: number = braced ? 0 : 1 - easeInOut(nearest / FOOT.ground);
      const liftLeft: number = soleLift(a, nearest, pressure, Math.max(0, l - r) * off);
      const liftRight: number = soleLift(b, nearest, pressure, Math.max(0, r - l) * off);
      if (guard?.motion === 'still') {
        stance ??= guardFootwork(root, left, right, scale);
        stance.step(a + liftLeft, b + liftRight, liftLeft, liftRight, dt, guard.leap);
      } else stance?.reset();
      load(left, liftLeft, stance?.left);
      load(right, liftRight, stance?.right);
      started = true;
    },
    restore(): void {
      left.leg.restore();
      right.leg.restore();
      stance?.restore();
    },
  };
}

export function plantedGuard(view: ActorView, scale: number, transfer: boolean = false): ActorView {
  const boots: BootContact | null = bootContact(view.rig.root, scale);
  if (boots === null) return view;
  let down: boolean = false;
  return {
    ...view,
    sync(dt: number, actor: ActorPose, options: SyncOptions): void {
      boots.restore();
      view.sync(dt, actor, options);
      if (down || options.reducePhysiqueMotion === true || !options.seen || options.rise < 1 || (options.sink ?? 0) !== 0 || actor.deadTime > 0 || actor.flightTime !== undefined || (actor.leap ?? 0) > 0) {
        boots.reset();
        return;
      }
      boots.apply(options.floor, actor.motion !== 'stride' && actor.motion !== 'rising', dt, transfer ? actor : undefined);
    },
    die(thrown: boolean = false): void {
      boots.restore();
      boots.reset();
      down = true;
      view.die(thrown);
    },
    revive(): void {
      boots.restore();
      boots.reset();
      down = false;
      view.revive();
    },
  };
}
