import { Matrix3, Quaternion, Vector3, type AnimationAction, type Object3D } from 'three';
import { sameFloor } from '../../sim/world/floors.ts';
import { mayStrike, type Side } from '../../sim/world/factions.ts';
import { isInvulnerable } from '../../sim/world/dash.ts';
import type { PlayerState, World } from '../../sim/world/types.ts';
import { heldBlade, type Blade, type BladeRig } from './blade-sampler.ts';
import { easeInOut } from './motion-blend.ts';
import { turnInWorld, type TurnSpare } from './root-turn.ts';
import { strideLeg, type StrideLeg } from './stride-leg.ts';
import { STRIKE_ARC, strikeArc } from './strike-arc.ts';

const REACH = {
  alignment: 0.9,
  penalty: 12,
  stand: 1.34,
  close: 1.82,
  range: 2.82,
  centre: 2.08,
  push: 0.535,
  sink: 0.067,
  incline: 0.155,
  handHeight: 1.08,
  handLift: 0.19,
  handSide: 0.24,
  extend: 0.535,
  shortened: 0.34,
  contact: 1.17,
  finish: 0.22,
  withdraw: 0.88,
  gather: 0.015,
  extension: 0.55,
  guard: {
    brace: 0.22, set: 0.89, pitch: 0.47, reach: 0.045, hold: 0.07, release: 0.16,
    full: 1.06, blend: 0.32, tucked: 0.18, outside: 0.55, cross: 0.7, rise: 0.05,
    lower: 0.6, lift: 0.12, draw: 0.1, stance: 0.88, support: 0.19, trailingLift: 0.7,
  },
  returnGuard: {
    start: 0.083, raise: 0.119, high: 0.215, lower: 0.135, link: 0.52,
    elevation: 0.72, limit: 0.94, shoulder: 0.26, elbow: 0.34,
  },
  rising: { pitch: 0.24, cross: 0.3, lift: 0.15, inside: 0.27 },
  downswing: {
    spread: 0.35, wrist: 1.15, twistRate: 36, twistLimit: 0.78,
    draw: 0.3, crest: 0.51, release: 0.874, finish: 1.12, span: 1.85, pitch: 0.095,
    drop: 0.79, limit: 0.84, shoulder: 0.09, elbow: 0.11,
  },
  response: 14,
  bodyResponse: 9,
  grasp: 0.3,
  brace: 0.155,
  cross: 0.74,
  wrist: 0.95,
  fade: 0.07,
  minimum: 0.0001,
  outside: 0.215,
  stride: 0.54,
  trailing: -0.15,
  boot: 0.166,
  balance: 0.75,
} as const;

const UP = new Vector3(0, 1, 0);

export function swordRange(world: World, player: PlayerState): number {
  const action = player.action;
  if (action === null || action.skill.delivery.type !== 'arc') return 0;
  const { direction } = action;
  const limit: number = action.skill.delivery.reach;
  let best: number = Infinity;
  let range: number = 0;
  const side: Side = { sourceId: player.id, faction: null };
  for (const actors of [world.heroes, world.monsters]) for (const foe of actors) {
    if (!foe.alive || foe.id === player.id || (foe.kind === 'monster' && (foe.yielded || foe.spawnTime > 0))) continue;
    const x: number = foe.pos.x - player.pos.x;
    const z: number = foe.pos.z - player.pos.z;
    const d: number = Math.hypot(x, z);
    if (d < REACH.minimum || d > limit + foe.radius) continue;
    const alignment: number = (direction.x * x + direction.z * z) / d;
    const score: number = d + REACH.penalty * (1 - alignment);
    if (alignment < REACH.alignment || score >= best || !sameFloor(world, player.pos, foe.pos) || isInvulnerable(foe) || !mayStrike(world, side, foe)) continue;
    best = score;
    range = d;
  }
  return range;
}

export interface SwordStep {
  readonly left: Vector3;
  readonly right: Vector3;
  weight: number;
  recoveringReverse?: boolean;
}

export interface SwordReach {
  readonly feet: SwordStep;
  start(clip: AnimationAction, windup: number, recovery: number, heave?: boolean): void;
  active(clip: AnimationAction): boolean;
  apply(dt: number, yaw: number, floor: number, distance: number, enabled: boolean, seen?: boolean, standing?: boolean): void;
  restore(): void;
  reset(): void;
}

function clamp(v: number, limit: number): number {
  return Math.min(limit, Math.max(-limit, v));
}

interface SwingJoint {
  readonly bone: Object3D;
  readonly from: Quaternion;
  readonly goal: Quaternion;
}

function swingJoint(bone: Object3D): SwingJoint {
  return { bone, from: new Quaternion(), goal: new Quaternion() };
}

function guideSwing(chain: readonly SwingJoint[], dt: number, remaining: number, inverse: Quaternion, fullBody: boolean = false): void {
  if (remaining <= 0) {
    for (const joint of chain) joint.bone.getWorldQuaternion(joint.from);
    return;
  }
  const fraction: number = remaining / (remaining + dt);
  const carry: number = fullBody ? Math.exp(-dt * REACH.bodyResponse) * fraction : Math.exp(-dt * REACH.response) * Math.sqrt(fraction);
  for (const joint of chain) joint.bone.getWorldQuaternion(joint.goal);
  for (const { bone, from, goal } of chain) {
    from.slerp(goal, 1 - carry);
    if (bone.parent !== null) bone.quaternion.copy(bone.parent.getWorldQuaternion(inverse).invert()).multiply(from);
  }
}

export function createSwordReach(rig: BladeRig, scale: number): SwordReach | null {
  const hips: Object3D | undefined = rig.model.getObjectByName('pelvis');
  const spine: Object3D | undefined = hips?.getObjectByName('spine_01');
  const shoulder: Object3D | undefined = spine?.getObjectByName('upperarm_r');
  const elbow: Object3D | undefined = shoulder?.getObjectByName('lowerarm_r');
  const hand: Object3D | undefined = elbow?.getObjectByName('hand_r');
  if (hips === undefined || hips.parent === null || spine === undefined || shoulder === undefined || elbow === undefined || hand === undefined) return null;
  const parent: Object3D = hips.parent;
  const arm: StrideLeg = strideLeg(shoulder, elbow, hand);
  const chain: readonly SwingJoint[] = [swingJoint(shoulder), swingJoint(elbow), swingJoint(hand)];
  const bodyChain: readonly SwingJoint[] = [swingJoint(hips), swingJoint(spine), ...chain];
  const base: Vector3 = new Vector3();
  const waist: Quaternion = new Quaternion();
  const opening: Quaternion = new Quaternion();
  const turn: Quaternion = new Quaternion();
  const upper: Quaternion = new Quaternion();
  const lower: Quaternion = new Quaternion();
  const wrist: Quaternion = new Quaternion();
  const gripTurn: Quaternion = new Quaternion();
  const aim: Quaternion = new Quaternion();
  const spare: TurnSpare = { q: new Quaternion(), turn: new Quaternion(), v: new Vector3() };
  const inverse: Matrix3 = new Matrix3();
  const front: Vector3 = new Vector3();
  const side: Vector3 = new Vector3();
  const pivot: Vector3 = new Vector3();
  const source: Vector3 = new Vector3();
  const target: Vector3 = new Vector3();
  const delta: Vector3 = new Vector3();
  const feet: SwordStep = { left: new Vector3(), right: new Vector3(), weight: 0 };
  let grip: Blade | null = null;
  let action: AnimationAction | null = null;
  let applied: boolean = false;
  let guided: boolean = false;
  let overhead: boolean = false;
  let height: number = 0;
  let openingHeight: number = 0;
  let visible: boolean = false;
  let wind: number = 0;
  let tail: number = 0;
  let age: number = 0;
  let range: number = 0;
  let carry: number = 0;
  let effort: number = 0;
  let left: boolean = false;
  let reverse: boolean = false;
  const reset = (): void => {
    action = null;
    grip = null;
    overhead = false;
    feet.weight = carry = effort = height = openingHeight = 0;
    feet.recoveringReverse = false;
  };
  const descend = (blade: Blade, before: number, sweep: number): void => {
    const arc = REACH.downswing;
    const load: number = 1 - easeInOut((before - arc.draw) / (1 - arc.draw));
    const lift: number = 1 - easeInOut((before - arc.crest) / (1 - arc.crest));
    const guide: number = sweep * (1 - easeInOut((before - arc.release) / (1 - arc.release)));
    const heading: number = arc.finish - arc.span * load;
    const slope: number = arc.pitch + arc.drop * lift;
    hand.getWorldPosition(pivot);
    blade.holder.updateWorldMatrix(true, false);
    source.copy(blade.tip).applyMatrix4(blade.holder.matrixWorld).sub(pivot).normalize();
    target.copy(front).multiplyScalar(Math.cos(heading)).addScaledVector(side, Math.sin(heading)).setY(Math.tan(slope)).normalize();
    aim.setFromUnitVectors(source, target);
    const correction: number = 2 * Math.acos(Math.min(1, Math.abs(aim.w)));
    if (correction <= REACH.minimum) return;
    const rotation: number = Math.min(arc.limit, correction) * guide;
    delta.set(aim.x, aim.y, aim.z).normalize();
    turnInWorld(shoulder, delta, rotation * arc.shoulder, spare);
    turnInWorld(elbow, delta, rotation * arc.elbow, spare);
    turnInWorld(hand, delta, rotation * (1 - arc.shoulder - arc.elbow), spare);
  };
  const raise = (blade: Blade): void => {
    if (height <= REACH.minimum) return;
    const guard = REACH.returnGuard;
    hand.getWorldPosition(pivot);
    blade.holder.updateWorldMatrix(true, false);
    source.copy(blade.tip).applyMatrix4(blade.holder.matrixWorld).sub(pivot).normalize();
    const lift: number = guard.elevation - Math.asin(clamp(source.y, 1));
    delta.crossVectors(source, UP);
    if (lift <= 0 || delta.lengthSq() <= REACH.minimum ** 2) return;
    if (!guided) {
      upper.copy(shoulder.quaternion);
      lower.copy(elbow.quaternion);
      guided = true;
    }
    const rotation: number = height * Math.min(guard.limit, lift);
    delta.normalize();
    turnInWorld(shoulder, delta, rotation * guard.shoulder, spare);
    turnInWorld(elbow, delta, rotation * guard.elbow, spare);
    turnInWorld(hand, delta, rotation * (1 - guard.shoulder - guard.elbow), spare);
  };
  return {
    feet,
    active: (clip: AnimationAction): boolean => action === clip && !overhead,
    reset,
    start(clip: AnimationAction, windup: number, recovery: number, heave: boolean = false): void {
      const name: string = clip.getClip().name;
      if (overhead || heave) reset();
      if (windup <= 0 || (!heave && !['Sword_Combo_A', 'Sword_Combo_B', 'Sword_Combo_C'].includes(name))) {
        reset();
        return;
      }
      const blade: Blade | null = heldBlade(rig);
      if (blade === null || blade.holder.parent !== hand) {
        reset();
        return;
      }
      action = clip;
      overhead = heave;
      grip = blade;
      carry = effort;
      wind = windup;
      tail = Math.min(REACH.finish, Math.max(REACH.fade, recovery * REACH.withdraw));
      age = range = 0;
      left = strikeArc(name) === STRIKE_ARC.finish;
      openingHeight = left && reverse && visible ? height : 0;
      height = openingHeight;
      reverse = !heave && strikeArc(name) === STRIKE_ARC.reverse;
      feet.recoveringReverse = false;
      opening.copy(hips.quaternion);
      guideSwing(overhead || left ? bodyChain : chain, 0, 0, spare.q);
      if (left) hand.getWorldQuaternion(gripTurn);
      visible = true;
    },
    restore(): void {
      if (!applied) return;
      hand.quaternion.copy(wrist);
      arm.restore();
      if (guided) {
        shoulder.quaternion.copy(upper);
        elbow.quaternion.copy(lower);
        guided = false;
      }
      spine.quaternion.copy(waist);
      hips.position.copy(base);
      hips.quaternion.copy(turn);
      applied = false;
    },
    apply(dt: number, yaw: number, floor: number, distance: number, enabled: boolean, seen: boolean = true, standing: boolean = false): void {
      if (action === null || grip === null) return;
      age += dt;
      const guard = REACH.guard;
      const lift = REACH.returnGuard;
      const settle: number = reverse ? Math.max(tail, guard.hold + guard.release, lift.high + lift.lower) : tail;
      const returning: boolean = standing && reverse && age - wind >= tail && height > 0;
      if (!enabled || (!action.enabled && !returning) || grip.holder.parent !== hand || age >= wind + settle || (overhead && age >= wind - REACH.minimum)) {
        reset();
        return;
      }
      if (range === 0 && distance > 0) range = distance / scale;
      if (!seen) {
        visible = false;
        return;
      }
      if (overhead) {
        base.copy(hips.position);
        turn.copy(hips.quaternion);
        waist.copy(spine.quaternion);
        upper.copy(shoulder.quaternion);
        lower.copy(elbow.quaternion);
        wrist.copy(hand.quaternion);
        guideSwing(bodyChain, dt, visible ? wind - age : 0, spare.q, true);
        applied = guided = visible = true;
        return;
      }
      const before: number = age / wind;
      feet.recoveringReverse = reverse && age > wind;
      const after: number = (age - wind) / tail;
      height = reverse
        ? easeInOut((age - wind - lift.start) / lift.raise) * (1 - easeInOut((age - wind - lift.high) / lift.lower))
        : openingHeight * (1 - easeInOut(before / lift.link));
      const stretch: number = easeInOut((range - REACH.stand) / (REACH.range - REACH.stand));
      const drive: number = easeInOut((before - REACH.gather) / (1 - REACH.gather));
      const recover: number = 1 - easeInOut(after);
      const weight: number = action.enabled ? action.getEffectiveWeight() : 0;
      const handover: number = 1 - easeInOut(age / Math.min(REACH.fade, wind));
      const release: number = before < 1 ? 1 : weight;
      effort = carry * handover + (1 - carry * handover) * stretch * drive * recover * release;
      const point: number = weight * easeInOut(before / REACH.extension) * recover;
      const span: number = grip.tip.length() * grip.size * rig.model.scale.x;
      const fold: number = range > 0 ? point * easeInOut((span + guard.full - range) / guard.blend) : 0;
      const rising: number = reverse || left ? 0 : fold;
      const sweep: number = left ? fold : 0;
      const descent: number = sweep * easeInOut((before - REACH.cross) / (1 - REACH.cross));
      const brace: number = reverse ? weight * easeInOut((before - guard.brace) / (guard.set - guard.brace)) * (1 - easeInOut((age - wind - guard.hold) / guard.release)) : 0;
      feet.weight = Math.max(effort, REACH.balance * drive * recover * weight);
      if (Math.max(point, feet.weight, brace, height) < REACH.minimum) return;
      applied = true;
      base.copy(hips.position);
      turn.copy(hips.quaternion);
      if (left) hips.quaternion.slerp(opening, 1 - easeInOut((before - REACH.brace) / (REACH.cross - REACH.brace)));
      waist.copy(spine.quaternion);
      wrist.copy(hand.quaternion);
      front.set(Math.sin(yaw), 0, Math.cos(yaw));
      side.set(front.z, 0, -front.x);
      parent.updateWorldMatrix(true, false);
      inverse.setFromMatrix4(parent.matrixWorld).invert();
      delta.copy(front).multiplyScalar(REACH.push).setY(-REACH.sink).multiplyScalar(effort * scale);
      const crouch: number = reverse ? guard.stance - (hips.getWorldPosition(pivot).y - floor) / scale : 0;
      const support: number = Math.min(guard.support * weight, Math.max(0, crouch)) * recover * scale;
      delta.y += support;
      hips.position.add(delta.applyMatrix3(inverse));
      turnInWorld(spine, side, REACH.incline * effort - guard.pitch * (brace + descent) - REACH.rising.pitch * rising, spare);
      const ahead: number = REACH.stride + REACH.push * stretch;
      feet.left.copy(rig.root.position).addScaledVector(front, (left ? ahead : REACH.trailing) * scale).addScaledVector(side, REACH.outside * scale);
      feet.right.copy(rig.root.position).addScaledVector(front, (left ? REACH.trailing : ahead) * scale).addScaledVector(side, -REACH.outside * scale);
      const step: number = Math.sin(Math.PI * drive) + Math.sin(Math.PI * recover);
      const follow: boolean = reverse && after > 0;
      const liftingLeft: boolean = left || follow;
      const rest: number = -support * (1 - feet.weight);
      (liftingLeft ? feet.left : feet.right).y = rest + step * scale * REACH.boot * release * (follow ? guard.trailingLift : 1);
      (liftingLeft ? feet.right : feet.left).y = rest;
      if (point < REACH.minimum) {
        raise(grip);
        return;
      }
      shoulder.getWorldPosition(pivot);
      const across: number = delta.subVectors(rig.root.position, pivot).dot(side);
      const extend: number = REACH.shortened + (REACH.extend - REACH.shortened) * easeInOut((range - REACH.stand) / (REACH.close - REACH.stand));
      const loading: number = 1 - easeInOut((before - guard.lower) / (1 - guard.lower));
      const draw: number = reverse ? fold * loading : 0;
      const gather: number = rising * loading;
      const reach: number = extend + (reverse ? guard.reach : 0);
      const pull: number = (extend + guard.reach - guard.tucked) * (reverse ? fold : descent) + (extend - guard.tucked) * rising;
      const outside: number = guard.outside * fold + guard.draw * draw + REACH.downswing.spread * (sweep - descent);
      target.copy(pivot).addScaledVector(front, scale * (reach - pull));
      target.addScaledVector(side, clamp(across, scale * REACH.handSide) - scale * (outside - REACH.rising.inside * gather));
      target.y += clamp(floor + scale * REACH.handHeight - pivot.y, scale * REACH.handLift) + scale * (guard.lift * draw + REACH.rising.lift * gather);
      hand.getWorldPosition(source);
      upper.copy(shoulder.quaternion);
      lower.copy(elbow.quaternion);
      arm.place(delta.subVectors(target, source), point);
      shoulder.quaternion.slerp(upper, 1 - point);
      elbow.quaternion.slerp(lower, 1 - point);
      hand.quaternion.slerp(wrist, REACH.grasp);
      hand.getWorldPosition(pivot);
      grip.holder.updateWorldMatrix(true, false);
      source.copy(grip.tip).applyMatrix4(grip.holder.matrixWorld).sub(pivot).normalize();
      target.copy(rig.root.position).addScaledVector(front, Math.max(REACH.centre, range) * scale);
      target.addScaledVector(side, scale * (guard.cross * (fold - rising) + REACH.rising.cross * rising));
      target.y = floor + scale * (REACH.contact + guard.rise * fold);
      target.sub(pivot).normalize();
      aim.setFromUnitVectors(source, target);
      const angle: number = 2 * Math.acos(Math.min(1, Math.abs(aim.w)));
      if (angle > REACH.minimum) {
        delta.set(aim.x, aim.y, aim.z).normalize();
        const limit: number = REACH.wrist + sweep * (REACH.downswing.wrist - REACH.wrist);
        turnInWorld(hand, delta, Math.min(limit, angle) * point, spare);
      }
      const crossing: boolean = age >= wind - REACH.minimum && age - dt < wind - REACH.minimum;
      const remaining: number = age < wind ? wind - age : wind + tail - age;
      const finish: boolean = left && before < 1;
      guideSwing(finish ? bodyChain : chain, dt, visible && !crossing ? remaining : 0, spare.q, finish);
      guided = true;
      raise(grip);
      if (left) {
        if (sweep > 0 && visible && !crossing && before < 1) descend(grip, before, sweep);
        if (visible) {
          hand.getWorldQuaternion(aim).multiply(gripTurn.invert());
          grip.holder.updateWorldMatrix(true, false);
          hand.getWorldPosition(pivot);
          source.copy(grip.tip).applyMatrix4(grip.holder.matrixWorld).sub(pivot).normalize();
          const axial: number = source.dot(delta.set(aim.x, aim.y, aim.z));
          const twist: number = 2 * Math.atan2(aim.w < 0 ? -axial : axial, Math.abs(aim.w));
          const excess: number = twist - clamp(twist, dt * REACH.downswing.twistRate);
          turnInWorld(hand, source, clamp(-excess, point * REACH.downswing.twistLimit), spare);
        }
        hand.getWorldQuaternion(gripTurn);
      }
      visible = true;
    },
  };
}
