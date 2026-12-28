import { Quaternion, SkinnedMesh, Vector3, type AnimationAction, type Box3, type Object3D } from 'three';
import { heldExtent, type BladeRig } from './blade-sampler.ts';
import { CLIP_FOOTWORK } from './clip-footwork.ts';
import type { HeroClearance } from './hero-clearance.ts';
import { easeInOut } from './motion-blend.ts';
import { turnInWorld, type TurnSpare } from './root-turn.ts';
import { strideLeg, type StrideLeg } from './stride-leg.ts';

const TUCK = {
  butt: 0.45,
  shaft: 0.85,
  wrist: 0.248,
  head: 0.248,
  heel: 0.069,
  pitch: 0.69,
  enter: 0.244,
  shoulder: 0.496,
  twist: 0.99,
  crest: 0.348,
  standing: 0.825,
  fold: 0.591,
  seat: 0.692,
  spread: 0.742,
  unfurl: 0.849,
  retain: 0.62,
  reverse: 0.2,
  slack: 0.12,
  trail: 0.5,
  hem: 0.721,
  sweep: 0.822,
  drape: 1.406,
  handoff: 0.3,
  minimum: 1e-6,
} as const;

const UP: Vector3 = new Vector3(0, 1, 0);

interface Staff {
  readonly holder: Object3D;
  readonly tip: Vector3;
  readonly heel: Vector3;
}

function carriedStaff(rig: BladeRig, hand: Object3D): Staff | null {
  const holder: Object3D | undefined = rig.inHands?.().find((piece: Object3D): boolean => piece.parent === hand);
  if (holder === undefined) return null;
  const box: Box3 = heldExtent(holder);
  if (box.min.y > -TUCK.butt || box.max.y < TUCK.shaft) return null;
  return { holder, tip: new Vector3(0, box.max.y, 0), heel: new Vector3(0, box.min.y, 0) };
}

export function mageRollClearance(rig: BladeRig, scale: number): HeroClearance | null {
  const hips: Object3D | undefined = rig.model.getObjectByName('DEF-spine');
  const arm: Object3D | undefined = rig.model.getObjectByName('DEF-upper_armR');
  const elbow: Object3D | undefined = arm?.getObjectByName('DEF-forearmR');
  const hand: Object3D | undefined = elbow?.getObjectByName('DEF-handR');
  if (hips === undefined || arm === undefined || elbow === undefined || hand === undefined) return null;
  const coat: Object3D | undefined = rig.model.getObjectByName('mantle_leather');
  const cloth: number[] | undefined = coat instanceof SkinnedMesh ? coat.morphTargetInfluences : undefined;
  const reach: StrideLeg = strideLeg(arm, elbow, hand);
  const forearm: Quaternion = new Quaternion();
  const wrist: Quaternion = new Quaternion();
  const axis: Vector3 = new Vector3();
  const pivot: Vector3 = new Vector3();
  const end: Vector3 = new Vector3();
  const spare: TurnSpare = { q: new Quaternion(), turn: new Quaternion(), v: new Vector3() };
  let action: AnimationAction | null = null;
  let staff: Staff | null = null;
  let sweep: number | undefined;
  let fold: number | undefined;
  let gathered: boolean = false;
  let trailing: boolean = false;
  let applied: boolean = false;
  return {
    start(next: AnimationAction | null): void {
      const rolling: boolean = next !== null && CLIP_FOOTWORK.get(next.getClip().name) === 'tuck';
      trailing = next !== null && !rolling && gathered;
      gathered = false;
      action = rolling || trailing ? next : null;
      staff = rolling ? carriedStaff(rig, hand) : null;
    },
    restore(): void {
      if (sweep !== undefined && cloth !== undefined) cloth[0] = sweep;
      sweep = undefined;
      if (fold !== undefined && cloth !== undefined) cloth[2] = fold;
      fold = undefined;
      if (!applied) return;
      elbow.quaternion.copy(forearm);
      hand.quaternion.copy(wrist);
      reach.restore();
      applied = false;
    },
    apply(floor: number, visible: boolean): void {
      gathered = false;
      if (!visible || action === null || !action.enabled || action.getEffectiveWeight() <= 0) {
        if (trailing) action = null;
        return;
      }
      const progress: number = action.time / Math.max(Number.EPSILON, action.getClip().duration);
      const phase: number = trailing ? 1 : progress;
      if (phase <= TUCK.enter) return;
      const weight: number = action.getEffectiveWeight();
      const height: number = (hips.getWorldPosition(pivot).y - floor) / scale;
      const rise: number = 1 - easeInOut((height - TUCK.crest) / (TUCK.standing - TUCK.crest));
      if (trailing && (rise === 0 || progress >= TUCK.handoff)) {
        action = null;
        return;
      }
      const landing: number = easeInOut((phase - TUCK.hem) / (TUCK.sweep - TUCK.hem));
      if (phase > TUCK.fold && cloth !== undefined && cloth[0] !== undefined && (cloth[0] !== 0 || cloth[1] !== 0)) {
        sweep = cloth[0];
        let wind: number = sweep;
        if (cloth[2] !== undefined) {
          const gather: number = easeInOut((phase - TUCK.fold) / (TUCK.seat - TUCK.fold));
          const release: number = easeInOut((phase - TUCK.spread) / (TUCK.unfurl - TUCK.spread));
          const reverse: number = Math.max(0, -(cloth[1] ?? 0));
          const retain: number = Math.min(1, TUCK.retain + TUCK.reverse * reverse);
          const spread: number = gather * (1 - release * (1 - retain * rise));
          wind -= Math.max(0, sweep - TUCK.slack) * gather * (2 - gather) * (1 - landing);
          fold = cloth[2];
          cloth[2] += Math.max(0, spread - fold) * weight;
          gathered = !trailing && landing > 0 && cloth[2] > fold;
        }
        const drape: number = cloth[2] === undefined ? TUCK.drape : TUCK.trail;
        cloth[0] += (Math.max(wind, drape * landing * rise) - sweep) * weight;
        gathered ||= !trailing && cloth[0] > sweep;
      }
      if (staff === null || staff.holder.parent !== hand || !staff.holder.visible) return;
      const turn: number = easeInOut((phase - TUCK.enter) / (TUCK.shoulder - TUCK.enter));
      const carry: number = 1 - landing * (1 - rise);
      const lift: number = floor + scale * TUCK.wrist - hand.getWorldPosition(pivot).y;
      if (lift > 0) reach.place(axis.set(0, lift, 0), weight);
      forearm.copy(elbow.quaternion);
      wrist.copy(hand.quaternion);
      applied = true;
      hand.getWorldPosition(pivot);
      axis.setFromMatrixPosition(elbow.matrixWorld).sub(pivot);
      if (axis.lengthSq() > TUCK.minimum) turnInWorld(elbow, axis.normalize(), turn * carry * TUCK.twist * weight, spare);
      staff.holder.updateWorldMatrix(true, false);
      end.copy(staff.tip).applyMatrix4(staff.holder.matrixWorld);
      const tip: number = end.y - TUCK.head * scale;
      axis.copy(staff.heel).applyMatrix4(staff.holder.matrixWorld);
      const heel: number = axis.y - TUCK.heel * scale;
      if (Math.min(tip, heel) >= floor) return;
      if (heel < tip) end.copy(axis);
      const limit: number = floor + (heel < tip ? TUCK.heel : TUCK.head) * scale;
      end.sub(pivot.setFromMatrixPosition(hand.matrixWorld));
      const length: number = end.length();
      axis.crossVectors(end, UP);
      if (length < TUCK.minimum || axis.lengthSq() < TUCK.minimum) return;
      const angle: number = Math.asin(Math.min(1, (limit - pivot.y) / length)) - Math.asin(end.y / length);
      turnInWorld(hand, axis.normalize(), Math.min(TUCK.pitch, angle) * weight, spare);
    },
  };
}
