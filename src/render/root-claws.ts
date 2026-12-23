import type { Color, IUniform } from 'three';
import { BufferAttribute, BufferGeometry, Color as Tone, DoubleSide, Mesh, ShaderMaterial, Vector3 } from 'three';
import { sharedGeometry } from './ground-decal.ts';
import { SOLID_FRAGMENT, SOLID_VERTEX } from './shot-bodies.ts';

export const ROOT_CLAWS = {
  claws: 6,
  steps: 11,
  sides: 7,
  foot: 0.5,
  footDepth: 0.12,
  bowOut: 0.7,
  bowUp: 0.66,
  tipIn: 0.14,
  tipUp: 0.5,
  swirl: 0.75,
  girth: 0.07,
  tipGirth: 0.006,
  knuckle: 0.2,
  knuckles: 3,
  uneven: 0.26,
  lean: 0.3,
  tipFrom: 0.72,
  crevice: 0.4,
  gloss: 26,
  shine: 0.42,
  rim: 0.55,
} as const;

const BARK: Color = new Tone(0x17110f);
const HORN: Color = new Tone(0x4a3a30);
const POINT: Color = new Tone(0xb59a72);

function scattered(seed: number): number {
  const raw: number = Math.sin(seed * 127.1 + 311.7) * 43758.5453;
  return raw - Math.floor(raw);
}

function bowed(from: number, bend: number, to: number, share: number): number {
  const left: number = 1 - share;
  return left * left * from + 2 * left * share * bend + share * share * to;
}

function spine(claw: number, share: number, into: Vector3): Vector3 {
  const tall: number = 1 + (scattered(claw + 0.3) - 0.5) * 2 * ROOT_CLAWS.uneven;
  const angle: number = ((claw + (scattered(claw + 5.1) - 0.5) * ROOT_CLAWS.lean * 2) / ROOT_CLAWS.claws) * Math.PI * 2 + ROOT_CLAWS.swirl * share * share;
  const out: number = bowed(ROOT_CLAWS.foot, ROOT_CLAWS.bowOut, ROOT_CLAWS.tipIn, share);
  return into.set(Math.cos(angle) * out, bowed(-ROOT_CLAWS.footDepth, ROOT_CLAWS.bowUp, ROOT_CLAWS.tipUp, share) * tall, Math.sin(angle) * out);
}

function girthAt(share: number): number {
  const swell: number = 1 + ROOT_CLAWS.knuckle * Math.sin(share * Math.PI * 2 * ROOT_CLAWS.knuckles);
  return (ROOT_CLAWS.girth + (ROOT_CLAWS.tipGirth - ROOT_CLAWS.girth) * share ** 1.2) * swell;
}

function toneAt(share: number, seed: number, into: Tone): Tone {
  const point: number = Math.max(0, (share - ROOT_CLAWS.tipFrom) / (1 - ROOT_CLAWS.tipFrom));
  return into.copy(BARK).lerp(HORN, share * (0.55 + 0.45 * scattered(seed))).lerp(POINT, point);
}

export function clawGeometry(): BufferGeometry {
  const { claws, steps, sides } = ROOT_CLAWS;
  const positions: number[] = [];
  const normals: number[] = [];
  const albedo: number[] = [];
  const crevice: number[] = [];
  const indices: number[] = [];
  const at: Vector3 = new Vector3();
  const next: Vector3 = new Vector3();
  const along: Vector3 = new Vector3();
  const side: Vector3 = new Vector3();
  const up: Vector3 = new Vector3();
  const out: Vector3 = new Vector3();
  const tone: Tone = new Tone();
  for (let claw: number = 0; claw < claws; claw += 1) {
    for (let step: number = 0; step <= steps; step += 1) {
      const share: number = step / steps;
      spine(claw, share, at);
      along.copy(spine(claw, Math.min(1, share + 0.5 / steps), next)).sub(spine(claw, Math.max(0, share - 0.5 / steps), out)).normalize();
      side.set(-at.z, 0, at.x).normalize();
      up.crossVectors(along, side).normalize();
      side.crossVectors(up, along).normalize();
      const first: number = positions.length / 3;
      for (let turn: number = 0; turn < sides; turn += 1) {
        const angle: number = (turn / sides) * Math.PI * 2;
        out.copy(side).multiplyScalar(Math.cos(angle)).addScaledVector(up, Math.sin(angle));
        const girth: number = girthAt(share);
        positions.push(at.x + out.x * girth, at.y + out.y * girth, at.z + out.z * girth);
        normals.push(out.x, out.y, out.z);
        toneAt(share, claw * 31 + step * 7 + turn, tone).toArray(albedo, albedo.length);
        crevice.push(ROOT_CLAWS.crevice + (1 - ROOT_CLAWS.crevice) * share);
        if (step === steps) continue;
        const beside: number = (turn + 1) % sides;
        indices.push(first + turn, first + beside, first + sides + turn, first + beside, first + sides + beside, first + sides + turn);
      }
    }
  }
  const geometry: BufferGeometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  geometry.setAttribute('normal', new BufferAttribute(new Float32Array(normals), 3));
  geometry.setAttribute('albedo', new BufferAttribute(new Float32Array(albedo), 3));
  geometry.setAttribute('crevice', new BufferAttribute(new Float32Array(crevice), 1));
  geometry.setIndex(indices);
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
    uniforms: { uTint: color, uGloss: { value: ROOT_CLAWS.gloss }, uShine: { value: ROOT_CLAWS.shine }, uRim: { value: ROOT_CLAWS.rim } },
  });
  const mesh: Mesh<BufferGeometry, ShaderMaterial> = new Mesh(CLAWS, material);
  mesh.frustumCulled = false;
  return mesh;
}
