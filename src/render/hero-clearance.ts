import { Matrix3, Quaternion, Vector3, type AnimationAction, type Object3D } from 'three';
import { heldBlade, heldExtent, type Blade, type BladeRig } from './blade-sampler.ts';
import { CLIP_FOOTWORK } from './clip-footwork.ts';
import { mageRollClearance } from './mage-roll-clearance.ts';
import { easeInOut } from './motion-blend.ts';
import { turnInWorld, type TurnSpare } from './root-turn.ts';

const ROLL = {
  launch: 0.052,
  tuck: 0.125,
  toe: 0.09,
  extension: 0.07,
  push: 0.102,
  rise: 0.07,
  shoulder: 0.404,
  back: 0.445,
  rock: 0.468,
  sit: 0.566,
  cushion: 0.139,
  tip: 0.053,
  guard: 0.046,
  scrape: 0.032,
  sweep: 0.015,
  arc: 0.31,
  end: 0.79,
  release: 0.7,
  turn: 1.05,
  minimum: 0.00001,
  left: { start: 0.197, tuck: 0.347, bend: 1.48, thigh: 0.64, gather: 0.48, curl: 2.45, drop: 0.444, upright: 0.498, sweep: 15.7 },
  right: { start: 0.14, tuck: 0.314, bend: 1.75, thigh: 0.4, gather: 0.24, curl: 2.39, drop: 0.498, upright: 0.521, sweep: 13.1 },
  overlap: 0.22,
  fold: { start: 0.388, loaded: 0.442, drop: 0.484, reach: 0.5, plant: 0.53, thigh: 0.49 },
  descent: { gather: 0.32, start: 0.355, sweep: 0.4, loaded: 0.416, release: 0.524, plant: 0.556, curled: 1.2, limit: 0.56 },
  cradle: { top: 0.36, high: 0.713, catch: 0.4, loaded: 0.432, push: 0.474, seat: 0.494, low: 0.185, end: 0.5, limit: 0.095 },
  elbow: { start: 0.35, loaded: 0.43, release: 0.452, end: 0.512, angle: -0.116 },
  lead: { start: 0.474, loaded: 0.546, release: 0.562, end: 0.607, angle: -0.425 },
  trail: { start: 0.554, loaded: 0.601, release: 0.621, end: 0.689, angle: -0.49 },
  recover: { start: 0.633, loaded: 0.725, release: 0.756, end: 0.9, angle: -0.394 },
  sword: { close: 0.75, shoulder: 0.25, forearm: 1.68 },
} as const;

const UP: Vector3 = new Vector3(0, 1, 0);

interface DiveLeg {
  tuck(phase: number, weight: number, spare: TurnSpare): void;
  restore(): void;
}

interface RollTurn {
  readonly start: number;
  readonly loaded: number;
  readonly release: number;
  readonly end: number;
  readonly angle: number;
}

function rollTurn(phase: number, motion: RollTurn): number {
  const turn: number = easeInOut((phase - motion.start) / (motion.loaded - motion.start));
  const release: number = easeInOut((phase - motion.release) / (motion.end - motion.release));
  return motion.angle * turn * (1 - release);
}

function diveLeg(root: Object3D, hips: Object3D, side: 'l' | 'r'): DiveLeg | null {
  const thigh: Object3D | undefined = hips.getObjectByName('thigh_' + side);
  const shin: Object3D | undefined = thigh?.getObjectByName('calf_' + side);
  const foot: Object3D | undefined = shin?.getObjectByName('foot_' + side);
  if (thigh === undefined || shin === undefined || foot === undefined) return null;
  const timing = side === 'l' ? ROLL.left : ROLL.right;
  const top: Quaternion = new Quaternion();
  const lower: Quaternion = new Quaternion();
  const ankle: Quaternion = new Quaternion();
  const upperLeg: Vector3 = new Vector3();
  const calf: Vector3 = new Vector3();
  const joint: Vector3 = new Vector3();
  const forward: Vector3 = new Vector3();
  const across: Vector3 = new Vector3();
  let applied: boolean = false;
  return {
    tuck(phase: number, weight: number, spare: TurnSpare): void {
      const descent = ROLL.descent;
      if (weight <= 0 || phase <= timing.start || phase >= ROLL.trail.end) return;
      foot.updateWorldMatrix(true, false);
      joint.setFromMatrixPosition(shin.matrixWorld);
      upperLeg.setFromMatrixPosition(thigh.matrixWorld).sub(joint).negate();
      calf.setFromMatrixPosition(foot.matrixWorld).sub(joint);
      const angle: number = upperLeg.angleTo(calf);
      const fold: number = easeInOut((phase - timing.start) / (timing.tuck - timing.start));
      const gather: number = easeInOut((phase - descent.gather) / (descent.loaded - descent.gather));
      const release: number = 1 - easeInOut((phase - timing.drop) / (descent.plant - timing.drop));
      let share: number = timing.thigh * (1 - easeInOut((phase - descent.gather) / (descent.sweep - descent.gather)));
      const shortfall: number = timing.bend * fold + (timing.curl - timing.bend) * gather - angle;
      let bend: number = shortfall * easeInOut(shortfall / ROLL.overlap) * weight * release;
      let pitch: number = 0;
      if (phase > descent.start && phase < descent.plant) {
        forward.set(0, 0, 1).transformDirection(root.matrixWorld);
        across.set(1, 0, 0).transformDirection(root.matrixWorld);
        const sweep: number = easeInOut((phase - descent.start) / (descent.sweep - descent.start));
        const settle: number = 1 - easeInOut((phase - descent.release) / (descent.plant - descent.release));
        const curled: number = easeInOut((angle - ROLL.overlap) / (descent.curled - ROLL.overlap));
        const target: number = (phase - timing.upright) * timing.sweep;
        const turn: number = target - Math.atan2(upperLeg.dot(forward), upperLeg.y);
        const steer: number = curled * (1 - easeInOut((Math.abs(turn) - descent.limit) / ROLL.overlap));
        pitch = Math.max(-descent.limit, Math.min(descent.limit, turn)) * weight * sweep * settle * steer;
        if (steer < 1) {
          const free = ROLL.fold;
          const recover: number = (1 - steer) * easeInOut((phase - descent.start) / (free.start - descent.start));
          const close: number = easeInOut((phase - free.start) / (free.loaded - free.start));
          const open: number = easeInOut((phase - free.drop) / (free.plant - free.drop));
          const reach: number = easeInOut((phase - free.loaded) / (free.reach - free.loaded));
          const curl: number = Math.min(timing.gather * close * (1 - open) * curled, Math.max(0, timing.curl - angle));
          bend += (curl * weight - bend) * recover;
          share += (free.thigh * (1 - reach) - share) * recover;
        }
      }
      const twist: number = weight * (side === 'r' ? rollTurn(phase, ROLL.elbow) + rollTurn(phase, ROLL.lead) : rollTurn(phase, ROLL.trail));
      if (bend <= 0 && pitch === 0 && twist === 0) return;
      joint.crossVectors(upperLeg, calf);
      if (joint.lengthSq() <= ROLL.minimum ** 2) return;
      top.copy(thigh.quaternion);
      lower.copy(shin.quaternion);
      ankle.copy(foot.quaternion);
      applied = true;
      turnInWorld(thigh, joint.normalize(), -bend * share, spare);
      turnInWorld(shin, joint, bend, spare);
      turnInWorld(thigh, across, pitch, spare);
      if (twist !== 0) {
        foot.updateWorldMatrix(true, false);
        joint.setFromMatrixPosition(foot.matrixWorld).sub(upperLeg.setFromMatrixPosition(thigh.matrixWorld));
        if (joint.lengthSq() <= ROLL.minimum ** 2) return;
        turnInWorld(thigh, joint.normalize(), twist, spare);
        turnInWorld(foot, joint, -twist, spare);
      }
    },
    restore(): void {
      if (!applied) return;
      thigh.quaternion.copy(top);
      shin.quaternion.copy(lower);
      foot.quaternion.copy(ankle);
      applied = false;
    },
  };
}

export interface HeroClearance {
  start(action: AnimationAction | null): void;
  apply(floor: number, visible: boolean): void;
  restore(): void;
}

export function heroClearance(rig: BladeRig, scale: number): HeroClearance | null {
  const hips: Object3D | undefined = rig.model.getObjectByName('pelvis');
  if (hips === undefined) return mageRollClearance(rig, scale);
  const hand: Object3D | undefined = hips.getObjectByName('hand_r');
  const left: Object3D | undefined = hips.getObjectByName('ball_l');
  const right: Object3D | undefined = hips.getObjectByName('ball_r');
  if (hips.parent === null || hand === undefined || left === undefined || right === undefined) return null;
  const parent: Object3D = hips.parent;
  const lead: DiveLeg | null = diveLeg(rig.root, hips, 'r');
  const trail: DiveLeg | null = diveLeg(rig.root, hips, 'l');
  const forearm: Object3D | null = hand.parent;
  const shoulder: Object3D | null = forearm?.parent ?? null;
  const upper: Quaternion = new Quaternion();
  const lower: Quaternion = new Quaternion();
  const base: Vector3 = new Vector3();
  const wrist: Quaternion = new Quaternion();
  const tip: Vector3 = new Vector3();
  const pivot: Vector3 = new Vector3();
  const axis: Vector3 = new Vector3();
  const inverse: Matrix3 = new Matrix3();
  const spare: TurnSpare = { q: new Quaternion(), turn: new Quaternion(), v: new Vector3() };
  let action: AnimationAction | null = null;
  let dive: AnimationAction | null = null;
  let rolling: boolean = false;
  let blade: Blade | null = null;
  let turned: boolean = false;
  let applied: boolean = false;
  const turnArm = (phase: number, strength: number): void => {
    if (blade === null || blade.holder.parent !== hand || !blade.holder.visible) return;
    if (forearm?.name !== 'lowerarm_r' || shoulder?.name !== 'upperarm_r') return;
    const arc = ROLL.sword;
    const open: number = easeInOut((phase - ROLL.launch) / (ROLL.left.tuck - ROLL.launch));
    const weight: number = strength * open * (1 - easeInOut((phase - ROLL.sit) / (arc.close - ROLL.sit)));
    const spread: number = strength * rollTurn(phase, ROLL.recover);
    if (weight <= 0 && spread === 0) return;
    upper.copy(shoulder.quaternion);
    lower.copy(forearm.quaternion);
    shoulder.rotateY(arc.shoulder * weight);
    forearm.rotateY(arc.forearm * weight);
    if (spread !== 0) {
      axis.set(0, 0, 1).transformDirection(rig.root.matrixWorld);
      turnInWorld(shoulder, axis, spread, spare);
    }
    turned = true;
  };
  return {
    start(next: AnimationAction | null): void {
      const name: string = next?.getClip().name ?? '';
      rolling = CLIP_FOOTWORK.get(name) === 'dive';
      action = rolling || name.startsWith('Sword_') ? next : null;
      const held: Blade | null = action === null ? null : heldBlade(rig);
      if (rolling) dive = held !== null && held.hilt.y > 0 && heldExtent(held.holder).min.y >= -held.hilt.y ? action : null;
      else if (held === null || held.holder !== blade?.holder) dive = null;
      blade = held;
    },
    restore(): void {
      if (!applied) return;
      lead?.restore();
      trail?.restore();
      hips.position.copy(base);
      hand.quaternion.copy(wrist);
      if (turned) {
        shoulder?.quaternion.copy(upper);
        forearm?.quaternion.copy(lower);
        turned = false;
      }
      applied = false;
    },
    apply(floor: number, visible: boolean): void {
      if (action === null) return;
      const landing: AnimationAction | null = rolling ? action : dive?.enabled === true ? dive : null;
      const phase: number = landing === null ? 1 : landing.time / Math.max(Number.EPSILON, landing.getClip().duration);
      if (!action.enabled || (rolling && phase >= ROLL.recover.end)) {
        action = null;
        dive = null;
        blade = null;
        return;
      }
      if (!visible) return;
      const weight: number = landing?.getEffectiveWeight() ?? 0;
      if (!rolling && weight <= 0 && action.getEffectiveWeight() <= 0) return;
      base.copy(hips.position);
      wrist.copy(hand.quaternion);
      applied = true;
      if (landing !== null) {
        lead?.tuck(phase, weight, spare);
        trail?.tuck(phase, weight, spare);
        if (landing === dive) turnArm(phase, weight);
      }
      if (rolling && phase >= ROLL.end) return;
      const cushion: number = easeInOut((phase - ROLL.shoulder) / (ROLL.back - ROLL.shoulder)) * (1 - easeInOut((phase - ROLL.rock) / (ROLL.sit - ROLL.rock)));
      let lift: number = cushion * ROLL.cushion * scale * weight;
      const cradle = ROLL.cradle;
      if (phase > cradle.catch && phase < cradle.end && weight > 0) {
        const support: number = easeInOut((phase - cradle.catch) / (cradle.loaded - cradle.catch)) * (1 - easeInOut((phase - cradle.push) / (cradle.end - cradle.push)));
        const height: number = cradle.high + (cradle.low - cradle.high) * easeInOut((phase - cradle.top) / (cradle.seat - cradle.top));
        const gap: number = floor + height * scale - hips.getWorldPosition(pivot).y - lift;
        lift += Math.max(0, Math.min(cradle.limit * scale, gap)) * support * weight;
      }
      if (rolling && phase < ROLL.tuck) {
        const low: number = Math.min(left.getWorldPosition(pivot).y, right.getWorldPosition(pivot).y);
        const launch: number = easeInOut(phase / ROLL.launch);
        const push: number = easeInOut((phase - ROLL.extension) / (ROLL.push - ROLL.extension));
        lift += Math.max(0, floor + scale * (ROLL.toe * launch + ROLL.rise * push) - low);
      }
      if (lift > 0) {
        parent.updateWorldMatrix(true, false);
        inverse.setFromMatrix4(parent.matrixWorld).invert();
        hips.position.add(axis.set(0, lift, 0).applyMatrix3(inverse));
      }
      if (blade === null || blade.holder.parent !== hand) return;
      blade.holder.updateWorldMatrix(true, false);
      tip.copy(blade.tip).applyMatrix4(blade.holder.matrixWorld);
      const guard: number = easeInOut((floor - tip.y) / (ROLL.arc * scale));
      const swing: number = ROLL.scrape + ROLL.sweep * guard;
      const roll: number = ROLL.tip + ROLL.guard * guard;
      const limit: number = floor + (rolling ? roll : swing + (roll - swing) * weight) * scale;
      if (tip.y >= limit) return;
      const room: number = easeInOut((tip.y - floor) / (ROLL.scrape * scale));
      pivot.setFromMatrixPosition(hand.matrixWorld);
      tip.sub(pivot);
      const length: number = tip.length();
      axis.crossVectors(tip, UP);
      if (length < ROLL.minimum || axis.lengthSq() < ROLL.minimum) return;
      const pitch: number = Math.asin(Math.min(1, (limit - pivot.y) / length)) - Math.asin(tip.y / length);
      const release: number = (rolling ? weight : 1) - weight * room * easeInOut((phase - ROLL.release) / (ROLL.end - ROLL.release));
      turnInWorld(hand, axis.normalize(), Math.min(ROLL.turn, pitch) * release, spare);
    },
  };
}
