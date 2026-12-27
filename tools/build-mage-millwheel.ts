import type { Buffer as GltfBuffer, Document, NodeIO } from '@gltf-transform/core';
import { EXTMeshoptCompression } from '@gltf-transform/extensions';
import { Matrix4, Quaternion, Vector3 } from 'three';
import { type Baked, writeMageClip } from './build-mage-idles.ts';
import { clipLocals, localsOf, placeOf, poseBody, readSkeleton, SIDES, strideBetween, worldsOf, type BodyBase, type BodyPose, type Hold, type Locals, type Posed, type Side, type Skeleton, type Step, type Worlds } from './mage-idle-rig.ts';
import { modelFiles } from './model-size.ts';

const SOURCE: string = 'public/models/characters/dawn-mage.glb';
const SPIN = { gather: 0.31, loop: 0.5, recover: 0.46, fps: 60, toeHeight: 0.014, palm: Math.atan2(0.927, 0.374) } as const;
const UP: Vector3 = new Vector3(0, 1, 0);
const ACROSS: Vector3 = new Vector3(1, 0, 0);
const LAP: number = Math.PI * 2;

type Phase = 'in' | 'loop' | 'out';

interface Stance {
  readonly base: BodyBase;
  readonly guard: Locals;
}

interface Pivot {
  readonly step: Step;
  readonly roll: Quaternion;
  readonly tip: Vector3;
}

function at(worlds: Worlds, joint: string): Matrix4 {
  const matrix: Matrix4 | undefined = worlds.get(joint);
  if (matrix === undefined) throw new Error(`Missing spin joint ${joint}`);
  return matrix;
}

function ease(value: number): number {
  const u: number = Math.min(1, Math.max(0, value));
  return u * u * (3 - 2 * u);
}

function foot(base: BodyBase, side: Side, heading: number, pitch: number, tip: Vector3, knee: number): Pivot {
  const roll: Quaternion = new Quaternion().setFromAxisAngle(ACROSS.clone().applyAxisAngle(UP, heading), pitch);
  const reach: Vector3 = placeOf(at(base.worlds, `DEF-toe.${side}`)).sub(placeOf(at(base.worlds, `DEF-foot.${side}`)));
  const ankle: Vector3 = tip.clone().sub(reach.applyAxisAngle(UP, heading).applyQuaternion(roll));
  return { step: { at: ankle, turn: heading, knee }, roll, tip };
}

function pointFeet(posed: Posed, feet: Readonly<Record<Side, Pivot>>): void {
  for (const side of SIDES) {
    const ankle: Matrix4 = at(posed.worlds, `DEF-foot.${side}`);
    const toe: Matrix4 = at(posed.worlds, `DEF-toe.${side}`);
    const position: Vector3 = placeOf(ankle);
    ankle.premultiply(new Matrix4().makeRotationFromQuaternion(feet[side].roll)).setPosition(position);
    toe.setPosition(feet[side].tip);
  }
}

function swordHand(drive: number, lift: number, gather: number): Hold {
  const fingers: Vector3 = new Vector3(-0.83 + 0.18 * gather, -0.48 - 0.23 * gather, 0.25 + 0.09 * drive).normalize();
  const blade: Vector3 = new Vector3(0.19 + 0.12 * drive, 0.02 + 0.12 * lift + 0.26 * gather, 1);
  const palm: Vector3 = blade.applyAxisAngle(fingers, -SPIN.palm);
  return {
    at: new Vector3(-0.437 + 0.09 * gather, 0.988 + 0.034 * lift - 0.063 * gather, 0.091 + 0.036 * drive),
    fingers, palm, elbow: new Vector3(-0.96, 0.18, -0.89), onHips: 0,
  };
}

function turning(base: BodyBase, phase: number, gather: number, brake: number): Posed {
  const drive: number = Math.sin(phase);
  const lift: number = Math.sin(phase - 0.45);
  const load: number = Math.cos(phase);
  const feet: Readonly<Record<Side, Pivot>> = {
    L: foot(base, 'L', 0.075 + 0.055 * drive, 0.32 + 0.04 * lift, new Vector3(0, SPIN.toeHeight, 0), -0.03),
    R: foot(base, 'R', -0.42 + 0.1 * drive, 0.61 + 0.08 * load, new Vector3(-0.196 + 0.026 * drive, 0.091 + 0.023 * lift, -0.185 - 0.034 * load), -0.14),
  };
  const body: BodyPose = {
    shift: new Vector3(-0.025 + 0.008 * drive, -0.037 - 0.014 * load - 0.062 * gather - 0.032 * brake, 0.026 + 0.009 * lift),
    hips: { roll: 0.032 * drive, yaw: -0.155 + 0.082 * Math.sin(phase + 0.44), pitch: 0.115 + 0.039 * load },
    chest: { roll: -0.091 + 0.052 * lift, yaw: -0.18 + 0.088 * drive - 0.26 * gather + 0.39 * brake, pitch: 0.025 + 0.11 * gather },
    head: { roll: 0.062, yaw: 0.45 + 0.074 * Math.sin(phase + 0.7) - 0.19 * brake, pitch: -0.113 - 0.045 * load },
    breath: 0.4 * lift, sweep: 0.58 + 0.095 * Math.sin(phase - 1.1),
    shoulders: { L: 0.065 - 0.045 * drive, R: 0.095 + 0.04 * lift },
    feet: { L: feet.L.step, R: feet.R.step },
    hands: {
      R: swordHand(drive, lift, gather),
      L: {
        at: new Vector3(0.399 - 0.047 * drive - 0.096 * gather, 1.056 - 0.054 * lift, -0.157 - 0.034 * drive),
        fingers: new Vector3(0.83, -0.24 - 0.11 * lift, -0.49), palm: new Vector3(-0.19, -0.87, 0.34),
        elbow: new Vector3(0.41, -0.78, 0.88), onHips: 0,
      },
    },
  };
  const posed: Posed = poseBody(base, body);
  if (posed.reach >= 1) throw new Error(`Unreachable spin footing: ${posed.reach}`);
  pointFeet(posed, feet);
  return posed;
}

function frame(stance: Stance, phase: Phase, t: number): Posed {
  const { base, guard } = stance;
  if (phase === 'loop') return turning(base, t * LAP, 0, 0);
  const gathering: boolean = phase === 'in';
  const amount: number = gathering ? t : 1 - t;
  const tension: number = Math.sin(amount * Math.PI) ** 2;
  const turn: Posed = turning(base, 0, gathering ? tension : 0, gathering ? 0 : tension);
  const share: number = ease((amount - 0.08) / 0.9);
  const footL: number = ease(amount / 0.5);
  const footR: number = ease((amount - 0.42) / 0.58);
  return strideBetween(base.skeleton, guard, localsOf(base.skeleton, turn.worlds), {
    body: share,
    sway: new Vector3(0.012 * tension, -0.036 * tension, 0.015 * tension),
    feet: { L: { share: footL, lift: 0.022 * Math.sin(Math.PI * footL) }, R: { share: footR, lift: 0.016 * Math.sin(Math.PI * footR) } },
  });
}

function bake(stance: Stance, phase: Phase, seconds: number): Baked {
  const count: number = Math.ceil(seconds * SPIN.fps);
  const times: readonly number[] = Array.from({ length: count + 1 }, (_: unknown, index: number): number => index * seconds / count);
  const gripOffsets: Set<string> = new Set();
  let reach: number = 0;
  const frames: readonly Locals[] = times.map((_at: number, index: number): Locals => {
    const sample: Posed = frame(stance, phase, index / count);
    reach = Math.max(reach, sample.reach);
    const local: Locals = localsOf(stance.base.skeleton, sample.worlds);
    for (const joint of stance.base.skeleton.joints) {
      if (joint.parent === null) continue;
      const finger = /^DEF-(?:f_|thumb|palm)/.test(joint.name) ? stance.base.fingers.R.get(joint.name) : undefined;
      const offset: Vector3 = finger?.place ?? joint.place;
      if (offset.distanceTo(joint.place) > 0.00001) gripOffsets.add(joint.name);
      local.get(joint.name)?.place.copy(offset);
    }
    return local;
  });
  return { name: `mage_millwheel_${phase}`, times, frames, reach, gripOffsets };
}

export function mageMillwheel(document: Document, skeleton: Skeleton): readonly Baked[] {
  const locals: Locals = clipLocals(document, skeleton, 'idle');
  const fist: Locals = clipLocals(document, skeleton, 'combat_idle_01');
  const guard: Locals = clipLocals(document, skeleton, 'mage_stand');
  const base: BodyBase = { skeleton, locals, worlds: worldsOf(skeleton, locals), fingers: { L: fist, R: fist } };
  const stance: Stance = { base, guard };
  return [bake(stance, 'in', SPIN.gather), bake(stance, 'loop', SPIN.loop), bake(stance, 'out', SPIN.recover)];
}

async function main(): Promise<void> {
  const io: NodeIO = await modelFiles();
  const document: Document = await io.read(process.argv[2] ?? SOURCE);
  const skeleton: Skeleton = readSkeleton(document);
  const buffer: GltfBuffer | undefined = document.getRoot().listBuffers()[0];
  if (buffer === undefined) throw new Error('No Mage buffer');
  for (const baked of mageMillwheel(document, skeleton)) {
    for (const old of document.getRoot().listAnimations()) {
      if (old.getName() !== baked.name) continue;
      for (const sampler of old.listSamplers()) {
        sampler.getInput()?.dispose();
        sampler.getOutput()?.dispose();
        sampler.dispose();
      }
      for (const channel of old.listChannels()) channel.dispose();
      old.dispose();
    }
    const keys: number = writeMageClip(document, baked, skeleton, buffer);
    console.log(`${baked.name}: ${baked.frames.length} frames, ${keys} keys, furthest leg reach ${baked.reach.toFixed(4)}`);
  }
  document.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
  await io.write(process.argv[3] ?? SOURCE, document);
}

if (import.meta.main) await main();
