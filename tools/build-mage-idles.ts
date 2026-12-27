import type { Accessor, Animation, AnimationChannel, AnimationSampler, Buffer as GltfBuffer, Document, Node } from '@gltf-transform/core';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression } from '@gltf-transform/extensions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import { statSync } from 'node:fs';
import { Quaternion, Vector3 } from 'three';
import { bodyPose, MOVES, READY, SETTLE, SETTLES, settleStride, STANDS, type Carry, type Move, type Settle, type Stand } from './mage-idle-moves.ts';
import { clipLocals, clipNamed, localsOf, plantedOn, poseBody, readSkeleton, strideBetween, worldsOf, type BodyBase, type Joint, type Local, type Locals, type Posed, type Skeleton } from './mage-idle-rig.ts';

const CONFIG = {
  model: 'public/models/characters/dawn-mage.glb',
  restFps: 10,
  momentFps: 20,
  looseTurn: 0.0016,
  looseFinger: 0.006,
  looseMove: 0.0004,
  shortScale: 32767,
  body: 'idle',
  fist: 'combat_idle_01',
  crossbow: 'mage_crossbow_rest',
  hips: 'DEF-spine',
  legs: /^DEF-(?:thigh|shin|foot|toe)\./,
  level: 1e-6,
} as const;

type Track = readonly (readonly number[])[];

export interface Baked {
  readonly name: string;
  readonly times: readonly number[];
  readonly frames: readonly Locals[];
  readonly reach: number;
  readonly gripOffsets?: ReadonlySet<string>;
}

function basesFor(document: Document, skeleton: Skeleton): Readonly<Record<Carry, BodyBase>> {
  const relaxed: Locals = clipLocals(document, skeleton, CONFIG.body);
  const fist: Locals = clipLocals(document, skeleton, CONFIG.fist);
  const crossbow: Locals = clipLocals(document, skeleton, CONFIG.crossbow);
  const made = (locals: Locals, right: Locals): BodyBase => ({ skeleton, locals, worlds: worldsOf(skeleton, locals), fingers: { L: locals, R: right } });
  return { weapon: made(relaxed, fist), bare: made(relaxed, relaxed), crossbow: made(crossbow, crossbow) };
}

function clockOf(seconds: number, fps: number): readonly number[] {
  const count: number = Math.round(seconds * fps);
  return Array.from({ length: count + 1 }, (_: unknown, index: number): number => (index * seconds) / count);
}

function bake(base: BodyBase, move: Move): Baked {
  const times: readonly number[] = clockOf(move.seconds, move.loops ? CONFIG.restFps : CONFIG.momentFps);
  let reach: number = 0;
  const frames: readonly Locals[] = times.map((at: number): Locals => {
    const posed: Posed = poseBody(base, bodyPose(move, at));
    reach = Math.max(reach, posed.reach);
    return localsOf(base.skeleton, posed.worlds);
  });
  return { name: move.name, times, frames, reach };
}

function bakeSettle(document: Document, base: BodyBase, settle: Settle): Baked {
  const { skeleton } = base;
  const from: Locals = clipLocals(document, skeleton, settle.from);
  const loop: Move | undefined = MOVES.find((move: Move): boolean => move.loops && move.carry === settle.carry);
  if (loop === undefined) throw new Error(`No resting loop for ${settle.name}`);
  const to: Locals = localsOf(skeleton, poseBody(base, bodyPose(loop, 0)).worlds);
  const times: readonly number[] = clockOf(SETTLE.seconds, CONFIG.momentFps);
  let reach: number = 0;
  const frames: readonly Locals[] = times.map((at: number): Locals => {
    const posed: Posed = strideBetween(skeleton, from, to, settleStride(at));
    reach = Math.max(reach, posed.reach);
    return localsOf(skeleton, posed.worlds);
  });
  return { name: settle.name, times, frames, reach };
}

function lengthOf(clip: Animation): number {
  return Math.max(...clip.listSamplers().map((sampler: AnimationSampler): number => sampler.getInput()?.getMax([])[0] ?? 0));
}

function localIn(locals: Locals, joint: string): Local {
  const local: Local | undefined = locals.get(joint);
  if (local === undefined) throw new Error(`Missing joint ${joint}`);
  return local;
}

function turnTrack(frames: readonly Locals[], joint: string): Track {
  let last: Quaternion | null = null;
  return frames.map((locals: Locals): readonly number[] => {
    const turn: Quaternion = localIn(locals, joint).turn.clone();
    if (last !== null && last.dot(turn) < 0) turn.set(-turn.x, -turn.y, -turn.z, -turn.w);
    last = turn;
    return turn.toArray();
  });
}

function missTurn(from: readonly number[], to: readonly number[], share: number, was: readonly number[]): number {
  const mixed: Quaternion = new Quaternion().fromArray(from).slerp(new Quaternion().fromArray(to), share);
  return mixed.angleTo(new Quaternion().fromArray(was));
}

function missMove(from: readonly number[], to: readonly number[], share: number, was: readonly number[]): number {
  return new Vector3().fromArray(from).lerp(new Vector3().fromArray(to), share).distanceTo(new Vector3().fromArray(was));
}

type Miss = (from: readonly number[], to: readonly number[], share: number, was: readonly number[]) => number;

function rowAt(track: Track, index: number): readonly number[] {
  const row: readonly number[] | undefined = track[index];
  if (row === undefined) throw new Error('Missing key');
  return row;
}

function keptKeys(track: Track, times: readonly number[], loose: number, miss: Miss): readonly number[] {
  const kept: Set<number> = new Set<number>([0, track.length - 1]);
  const split = (from: number, to: number): void => {
    let worst: number = loose;
    let at: number = -1;
    const start: number = times[from] ?? 0;
    const span: number = (times[to] ?? 0) - start;
    for (let index: number = from + 1; index < to; index += 1) {
      const off: number = miss(rowAt(track, from), rowAt(track, to), ((times[index] ?? 0) - start) / span, rowAt(track, index));
      if (off > worst) {
        worst = off;
        at = index;
      }
    }
    if (at < 0) return;
    kept.add(at);
    split(from, at);
    split(at, to);
  };
  split(0, track.length - 1);
  return [...kept].toSorted((first: number, second: number): number => first - second);
}

function retire(document: Document, accessor: Accessor | null): void {
  if (accessor?.listParents().every((parent: unknown): boolean => parent === document.getRoot()) === true) accessor.dispose();
}

function resample(document: Document, channel: AnimationChannel, input: Accessor, output: Accessor): void {
  const old: AnimationSampler | null = channel.getSampler();
  const clip: Animation | undefined = document.getRoot().listAnimations().find((entry: Animation): boolean => entry.listChannels().includes(channel));
  const sampler: AnimationSampler = document.createAnimationSampler().setInput(input).setOutput(output).setInterpolation('LINEAR');
  clip?.addSampler(sampler);
  channel.setSampler(sampler);
  const [was, from]: readonly (Accessor | null)[] = [old?.getOutput() ?? null, old?.getInput() ?? null];
  old?.dispose();
  retire(document, was ?? null);
  retire(document, from ?? null);
}

function replant(document: Document, base: BodyBase, stand: Stand, buffer: GltfBuffer): number {
  const { skeleton } = base;
  const clip: Animation = clipNamed(document, stand.name);
  const gap: number = stand.hips - localIn(clipLocals(document, skeleton, stand.name), CONFIG.hips).place.y;
  const lift: number = Math.abs(gap) < CONFIG.level ? 0 : gap;
  const times: readonly number[] = clockOf(lengthOf(clip), CONFIG.restFps);
  let reach: number = 0;
  const frames: readonly Locals[] = times.map((at: number): Locals => {
    const posed: Posed = plantedOn(base, clipLocals(document, skeleton, stand.name, at), lift, READY);
    reach = Math.max(reach, posed.reach);
    return localsOf(skeleton, posed.worlds);
  });
  const roots: ReadonlySet<string> = new Set<string>(skeleton.joints.filter((joint: Joint): boolean => joint.parent === null).map((joint: Joint): string => joint.name));
  for (const channel of clip.listChannels()) {
    const name: string = channel.getTargetNode()?.getName() ?? '';
    const [input, output] = [channel.getSampler()?.getInput() ?? null, channel.getSampler()?.getOutput() ?? null];
    if (input === null || output === null) continue;
    if (channel.getTargetPath() === 'translation' && roots.has(name)) {
      const raised: Float32Array<ArrayBuffer> = new Float32Array(Array.from({ length: output.getCount() }, (_: unknown, key: number): readonly number[] => output.getElement(key, []).map((value: number, axis: number): number => (axis === 1 ? value + lift : value))).flat());
      resample(document, channel, input, document.createAccessor().setType('VEC3').setArray(raised).setBuffer(buffer));
    } else if (channel.getTargetPath() === 'rotation' && CONFIG.legs.test(name)) {
      const track: Track = turnTrack(frames, name);
      const keys: readonly number[] = keptKeys(track, times, CONFIG.looseTurn, missTurn);
      const clock: Accessor = document.createAccessor().setType('SCALAR').setArray(new Float32Array(keys.map((key: number): number => times[key] ?? 0))).setBuffer(buffer);
      resample(document, channel, clock, document.createAccessor().setType('VEC4').setArray(shorts(keys.flatMap((key: number): readonly number[] => rowAt(track, key)))).setNormalized(true).setBuffer(buffer));
    }
  }
  return reach;
}

function shorts(values: readonly number[]): Int16Array<ArrayBuffer> {
  return new Int16Array(values.map((value: number): number => Math.round(value * CONFIG.shortScale)));
}

export function writeMageClip(document: Document, baked: Baked, skeleton: Skeleton, buffer: GltfBuffer): number {
  const clip: Animation = document.createAnimation(baked.name);
  const clocks: Map<string, Accessor> = new Map<string, Accessor>();
  const clock = (keys: readonly number[]): Accessor => {
    const known: Accessor | undefined = clocks.get(keys.join());
    if (known !== undefined) return known;
    const made: Accessor = document.createAccessor().setType('SCALAR').setArray(new Float32Array(keys.map((key: number): number => baked.times[key] ?? 0))).setBuffer(buffer);
    clocks.set(keys.join(), made);
    return made;
  };
  let total: number = 0;
  const add = (node: Node, path: 'rotation' | 'translation', track: Track, loose: number): void => {
    const turning: boolean = path === 'rotation';
    const keys: readonly number[] = keptKeys(track, baked.times, loose, turning ? missTurn : missMove);
    const values: readonly number[] = keys.flatMap((key: number): readonly number[] => rowAt(track, key));
    const output: Accessor = document.createAccessor().setType(turning ? 'VEC4' : 'VEC3')
      .setArray(turning ? shorts(values) : new Float32Array(values)).setNormalized(turning).setBuffer(buffer);
    const sampler: AnimationSampler = document.createAnimationSampler().setInput(clock(keys)).setOutput(output).setInterpolation('LINEAR');
    clip.addSampler(sampler).addChannel(document.createAnimationChannel().setTargetNode(node).setTargetPath(path).setSampler(sampler));
    total += keys.length;
  };
  for (const joint of skeleton.joints) {
    const node: Node | undefined = skeleton.nodes.get(joint.name);
    if (node === undefined) continue;
    const finger: boolean = /^DEF-(?:f_|thumb|palm)/.test(joint.name);
    add(node, 'rotation', turnTrack(baked.frames, joint.name), finger ? CONFIG.looseFinger : CONFIG.looseTurn);
    if (joint.parent === null || baked.gripOffsets?.has(joint.name) === true) add(node, 'translation', baked.frames.map((locals: Locals): readonly number[] => localIn(locals, joint.name).place.toArray()), CONFIG.looseMove);
  }
  return total;
}

function removeOld(document: Document): void {
  const names: ReadonlySet<string> = new Set<string>([...MOVES, ...SETTLES].map((clip: Move | Settle): string => clip.name));
  for (const clip of document.getRoot().listAnimations()) {
    if (!names.has(clip.getName())) continue;
    for (const sampler of clip.listSamplers()) {
      sampler.getInput()?.dispose();
      sampler.getOutput()?.dispose();
      sampler.dispose();
    }
    for (const channel of clip.listChannels()) channel.dispose();
    clip.dispose();
  }
}

async function main(): Promise<void> {
  const source: string = process.argv[2] ?? CONFIG.model;
  const target: string = process.argv[3] ?? source;
  await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready]);
  const io: NodeIO = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
  const before: number = statSync(source).size;
  const document: Document = await io.read(source);
  removeOld(document);
  const buffer: GltfBuffer | undefined = document.getRoot().listBuffers()[0];
  if (buffer === undefined) throw new Error('The model has no buffer');
  const skeleton: Skeleton = readSkeleton(document);
  const bases: Readonly<Record<Carry, BodyBase>> = basesFor(document, skeleton);
  for (const stand of STANDS) process.stdout.write(`${stand.name}: both feet planted, furthest leg reach ${replant(document, bases.weapon, stand, buffer).toFixed(3)}\n`);
  const settles: readonly Baked[] = SETTLES.map((settle: Settle): Baked => bakeSettle(document, bases[settle.carry], settle));
  for (const baked of [...settles, ...MOVES.map((move: Move): Baked => bake(bases[move.carry], move))]) {
    const keys: number = writeMageClip(document, baked, skeleton, buffer);
    process.stdout.write(`${baked.name}: ${baked.frames.length} frames, ${keys} keys, furthest leg reach ${baked.reach.toFixed(3)}\n`);
  }
  document.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
  await io.write(target, document);
  process.stdout.write(`Rebuilt ${target}: ${Math.round(before / 1024)} KB -> ${Math.round(statSync(target).size / 1024)} KB\n`);
}

if (import.meta.main) await main();
