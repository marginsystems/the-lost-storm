import type { Color, IUniform } from 'three';
import { BufferAttribute, BufferGeometry, Color as Tone, DoubleSide, MathUtils, Mesh, ShaderMaterial, Vector3 } from 'three';
import { sharedGeometry } from './ground-decal.ts';
import { SOLID_FRAGMENT, SOLID_VERTEX } from './shot-bodies.ts';

export const ROOT_CLAWS = {
  claws: 7,
  steps: 15,
  sides: 6,
  foot: 0.52,
  footDepth: 0.14,
  bowOut: 0.72,
  bowUp: 0.62,
  tipIn: 0.13,
  tipUp: 0.42,
  swirl: 0.75,
  girth: 0.082,
  tipGirth: 0.002,
  thinning: 0.72,
  uneven: 0.3,
  lean: 0.34,
  kink: 0.034,
  kinkRate: 13,
  toneLeast: 0.3,
  thornToneLeast: 0.6,
  ridge: 0.34,
  chipped: 0.2,
  crevice: 0.34,
  emberFrom: 0.86,
  thorns: [0.34, 0.52, 0.68],
  thornSteps: 3,
  thornSides: 4,
  thornLong: 0.17,
  thornShortest: 0.55,
  thornOut: 0.5,
  thornUp: 0.75,
  thornBend: 0.4,
  thornFade: 1.2,
  thornCrevice: 0.6,
  thornGirth: 0.62,
  thornSweep: 0.7,
  gloss: 5,
  shine: 0.03,
  rim: 0.05,
  grain: 1.25,
} as const;

const BARK: Color = new Tone(0x2a201b);
const HORN: Color = new Tone(0x6b5746);
const EMBER: Color = new Tone(1.9, 0.72, 0.24);

interface Limb {
  readonly seed: number;
  readonly steps: number;
  readonly sides: number;
  readonly crevice: number;
  readonly spine: (share: number, into: Vector3) => Vector3;
  readonly girth: (share: number) => number;
  readonly tone: (share: number, seed: number, into: Tone) => Tone;
}

interface Shell {
  readonly positions: number[];
  readonly albedo: number[];
  readonly crevice: number[];
  readonly indices: number[];
}

function scattered(seed: number): number {
  const raw: number = Math.sin(seed * 127.1 + 311.7) * 43758.5453;
  return raw - Math.floor(raw);
}

function swayed(seed: number): number {
  return scattered(seed) * 2 - 1;
}

function bowed(from: number, bend: number, to: number, share: number): number {
  const left: number = 1 - share;
  return left * left * from + 2 * left * share * bend + share * share * to;
}

function clawSpine(claw: number, share: number, into: Vector3): Vector3 {
  const tall: number = 1 + swayed(claw + 0.3) * ROOT_CLAWS.uneven;
  const loose: number = Math.sin(share * Math.PI);
  const kink: number = ROOT_CLAWS.kink * loose;
  const angle: number = ((claw + swayed(claw + 5.1) * ROOT_CLAWS.lean) / ROOT_CLAWS.claws) * Math.PI * 2 + ROOT_CLAWS.swirl * share * share + kink * 2 * Math.sin(share * ROOT_CLAWS.kinkRate + claw * 2.3);
  const out: number = bowed(ROOT_CLAWS.foot, ROOT_CLAWS.bowOut, ROOT_CLAWS.tipIn, share) + kink * Math.sin(share * ROOT_CLAWS.kinkRate * 1.4 + claw * 4.7);
  const up: number = bowed(-ROOT_CLAWS.footDepth, ROOT_CLAWS.bowUp, ROOT_CLAWS.tipUp, share) * tall + kink * Math.sin(share * ROOT_CLAWS.kinkRate * 0.8 + claw * 1.9);
  return into.set(Math.cos(angle) * out, up, Math.sin(angle) * out);
}

function clawGirth(share: number): number {
  return ROOT_CLAWS.tipGirth + (ROOT_CLAWS.girth - ROOT_CLAWS.tipGirth) * (1 - share ** ROOT_CLAWS.thinning);
}

function clawTone(share: number, seed: number, into: Tone): Tone {
  const ember: number = Math.max(0, (share - ROOT_CLAWS.emberFrom) / (1 - ROOT_CLAWS.emberFrom));
  return into.copy(BARK).lerp(HORN, share * MathUtils.lerp(ROOT_CLAWS.toneLeast, 1, scattered(seed))).lerp(EMBER, ember * ember);
}

function thornTone(share: number, seed: number, into: Tone): Tone {
  return into.copy(BARK).lerp(HORN, share * MathUtils.lerp(ROOT_CLAWS.thornToneLeast, 1, scattered(seed)));
}

function thornOf(claw: number, share: number, order: number): Limb {
  const root: Vector3 = clawSpine(claw, share, new Vector3());
  const along: Vector3 = clawSpine(claw, share + 1 / ROOT_CLAWS.steps, new Vector3()).sub(root).normalize();
  const away: Vector3 = new Vector3(root.x, 0, root.z).normalize();
  const beside: Vector3 = new Vector3(-away.z, 0, away.x).multiplyScalar(swayed(claw * 3.7 + order));
  const point: Vector3 = away.multiplyScalar(ROOT_CLAWS.thornOut).add(beside).add(new Vector3(0, ROOT_CLAWS.thornUp, 0)).addScaledVector(along, ROOT_CLAWS.thornSweep).normalize();
  const long: number = ROOT_CLAWS.thornLong * MathUtils.lerp(ROOT_CLAWS.thornShortest, 1, scattered(claw * 5.3 + order)) * (ROOT_CLAWS.thornFade - share);
  const thick: number = clawGirth(share) * ROOT_CLAWS.thornGirth;
  return {
    seed: claw * 97 + order * 41 + 500,
    steps: ROOT_CLAWS.thornSteps,
    sides: ROOT_CLAWS.thornSides,
    crevice: ROOT_CLAWS.thornCrevice,
    spine: (reach: number, into: Vector3): Vector3 => into.copy(root).addScaledVector(point, reach * long).addScaledVector(along, reach * reach * long * ROOT_CLAWS.thornBend),
    girth: (reach: number): number => ROOT_CLAWS.tipGirth + (thick - ROOT_CLAWS.tipGirth) * (1 - reach),
    tone: thornTone,
  };
}

function clawOf(claw: number): Limb {
  return {
    seed: claw * 31,
    steps: ROOT_CLAWS.steps,
    sides: ROOT_CLAWS.sides,
    crevice: ROOT_CLAWS.crevice,
    spine: (share: number, into: Vector3): Vector3 => clawSpine(claw, share, into),
    girth: clawGirth,
    tone: clawTone,
  };
}

function grow(limb: Limb, shell: Shell): void {
  const { steps, sides, seed } = limb;
  const at: Vector3 = new Vector3();
  const ahead: Vector3 = new Vector3();
  const behind: Vector3 = new Vector3();
  const side: Vector3 = new Vector3();
  const up: Vector3 = new Vector3();
  const tone: Tone = new Tone();
  for (let step: number = 0; step <= steps; step += 1) {
    const share: number = step / steps;
    limb.spine(share, at);
    limb.spine(Math.min(1, share + 0.5 / steps), ahead).sub(limb.spine(Math.max(0, share - 0.5 / steps), behind)).normalize();
    side.set(-at.z, 0, at.x).normalize();
    up.crossVectors(ahead, side).normalize();
    side.crossVectors(up, ahead).normalize();
    const first: number = shell.positions.length / 3;
    for (let turn: number = 0; turn < sides; turn += 1) {
      const angle: number = (turn / sides) * Math.PI * 2;
      const rough: number = 1 + swayed(seed + turn * 3.1) * ROOT_CLAWS.ridge + swayed(seed + step * 7.7 + turn * 1.3) * ROOT_CLAWS.chipped;
      const girth: number = limb.girth(share) * rough;
      const across: number = Math.cos(angle) * girth;
      const over: number = Math.sin(angle) * girth;
      shell.positions.push(at.x + side.x * across + up.x * over, at.y + side.y * across + up.y * over, at.z + side.z * across + up.z * over);
      limb.tone(share, seed + step * 7 + turn, tone).toArray(shell.albedo, shell.albedo.length);
      shell.crevice.push(limb.crevice + (1 - limb.crevice) * share);
      if (step === steps) continue;
      const beside: number = (turn + 1) % sides;
      shell.indices.push(first + turn, first + beside, first + sides + turn, first + beside, first + sides + beside, first + sides + turn);
    }
  }
}

export function clawGeometry(): BufferGeometry {
  const shell: Shell = { positions: [], albedo: [], crevice: [], indices: [] };
  for (let claw: number = 0; claw < ROOT_CLAWS.claws; claw += 1) {
    grow(clawOf(claw), shell);
    for (const [order, share] of ROOT_CLAWS.thorns.entries()) grow(thornOf(claw, share, order), shell);
  }
  const geometry: BufferGeometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(shell.positions), 3));
  geometry.setAttribute('albedo', new BufferAttribute(new Float32Array(shell.albedo), 3));
  geometry.setAttribute('crevice', new BufferAttribute(new Float32Array(shell.crevice), 1));
  geometry.setIndex(shell.indices);
  geometry.computeVertexNormals();
  return geometry;
}

const CLAWS: BufferGeometry = sharedGeometry(clawGeometry());

export function createRootClaws(tint: Color): Mesh<BufferGeometry, ShaderMaterial> {
  const color: IUniform<Color> = { value: tint.clone() };
  const material: ShaderMaterial = new ShaderMaterial({
    vertexShader: SOLID_VERTEX,
    fragmentShader: SOLID_FRAGMENT,
    side: DoubleSide,
    forceSinglePass: true,
    uniforms: { uTint: color, uGloss: { value: ROOT_CLAWS.gloss }, uShine: { value: ROOT_CLAWS.shine }, uRim: { value: ROOT_CLAWS.rim }, uGrain: { value: ROOT_CLAWS.grain } },
  });
  const mesh: Mesh<BufferGeometry, ShaderMaterial> = new Mesh(CLAWS, material);
  mesh.frustumCulled = false;
  return mesh;
}
