import type { IUniform, Texture, WebGLProgramParametersWithUniforms } from 'three';
import { BufferAttribute, BufferGeometry, Color, DoubleSide, InstancedMesh, Matrix4, MeshLambertMaterial, Quaternion, Vector2, Vector3 } from 'three';
import type { ShorePath, ShoreProp, ShoreRoom } from '../../sim/content/story-types.ts';
import type { PropDef } from '../../sim/content/types.ts';
import type { ReadonlyVec2, Vec2 } from '../../sim/math.ts';
import { packLamps } from '../three-kit/packed-lamps.ts';
import { glsl } from './glsl.ts';
import type { ShoreShade } from './shore-shade.ts';
import { SHORE_GUST_TIME, WIND_GLSL } from './shore-wind.ts';

export const SHORE_GRASS = {
  name: 'shore-grass',
  blades: 10,
  phoneBlades: 7,
  joints: 2,
  height: { low: 0.34, high: 0.78 },
  width: 0.017,
  spread: 0.26,
  droop: 0.42,
  most: 2400,
  phoneMost: 900,
  thinSalt: 41,
  from: 6.5,
  bend: { least: 0.35, most: 0.75, across: 7.31, along: 3.17 },
  push: { reach: 0.62, near: 0.2, far: 0.95, least: 0.05 },
  sway: { across: 5.1, along: 3.7, dip: 0.8 },
  shaded: { cast: 0.6, touch: 0.3 },
  exitClear: { x: -0.5, z: 55, radius: 3 },
  verge: { every: 0.42, near: 0.2, far: 1.7, keep: 0.62, clump: 0.31 },
  foot: { perMetre: 1.5, inside: 0.16, outside: 0.6, keep: 0.6, turns: 2.3, phase: 3.1 },
  drift: { tries: 1100, keep: 0.68, wide: 0.19 },
  sisters: { most: 4, reach: 0.42, nearest: 0.4, smaller: 0.72 },
  blade: { leanLeast: 0.35, tip: 0.002, paleLeast: 0.7, sag: 0.18, out: 0.42, up: 0.91 },
  scale: { low: 0.65, high: 1.35 },
  root: '#1d231c',
  tip: '#8b8870',
  tones: ['#ffffff', '#ccd2c0', '#e0d5bf', '#b9c3c4'],
} as const;

const GRASS_CHANCE = { step: 12.9898, salt: 78.233, spread: 43758.5453 } as const;

const GRASS_CLUMPS = {
  middle: 0.5,
  depth: 0.25,
  straight: { x: 1.7, z: 1.3, xAt: 1.3, zAt: 0.4 },
  slanted: { sum: 0.9, difference: 1.9, at: 2.6 },
} as const;

export interface GrassTuft {
  readonly x: number;
  readonly z: number;
  readonly turn: number;
  readonly scale: number;
  readonly tone: number;
}

export interface ShoreGrass {
  readonly mesh: InstancedMesh;
  thin(share: number): void;
  follow(hero: ReadonlyVec2): void;
  dispose(): void;
}

export interface GrassPlace {
  readonly path: ShorePath | null;
  readonly room: ShoreRoom;
  readonly props: readonly ShoreProp[];
  readonly defs: ReadonlyMap<string, PropDef>;
  readonly centre: (z: number) => number;
  readonly wet: (x: number, z: number) => boolean;
}

function dice(n: number, salt: number): number {
  const v: number = Math.sin(n * GRASS_CHANCE.step + salt * GRASS_CHANCE.salt) * GRASS_CHANCE.spread;
  return v - Math.floor(v);
}

function clumps(x: number, z: number, wide: number): number {
  const { middle, depth, straight, slanted } = GRASS_CLUMPS;
  const across: number = Math.sin(x * wide * straight.x + straight.xAt) * Math.sin(z * wide * straight.z + straight.zAt);
  const aslant: number = Math.sin((x + z) * wide * slanted.sum + slanted.at) * Math.sin((z - x) * wide * slanted.difference);
  return middle + depth * (across + aslant);
}

export function propReach(def: PropDef): number {
  let reach: number = def.blockRadius;
  for (const footprint of def.footprints) for (const point of footprint) reach = Math.max(reach, Math.hypot(point.x, point.z));
  return reach;
}

function allowed(place: GrassPlace, x: number, z: number): boolean {
  const { exitClear } = SHORE_GRASS;
  if (z < SHORE_GRASS.from || z > place.room.depth || Math.abs(x) > place.room.half) return false;
  if (Math.hypot(x - exitClear.x, z - exitClear.z) < exitClear.radius || place.wet(x, z)) return false;
  return place.path === null || z > place.path.length || Math.abs(x - place.centre(z)) > place.path.width / 2 - SHORE_GRASS.verge.near;
}

export function grassTufts(place: GrassPlace, most: number): GrassTuft[] {
  const found: GrassTuft[] = [];
  const add = (n: number, x: number, z: number): void => {
    const { low, high } = SHORE_GRASS.scale;
    const { most: sisters, reach: apart, nearest, smaller } = SHORE_GRASS.sisters;
    const scale: number = low + dice(n, 8) * (high - low);
    const tone: number = Math.floor(dice(n, 9) * SHORE_GRASS.tones.length);
    const count: number = 1 + Math.floor(dice(n, 10) * sisters);
    for (let index: number = 0; index < count; index += 1) {
      const angle: number = dice(n, 11 + index) * Math.PI * 2;
      const away: number = index === 0 ? 0 : apart * (nearest + (1 - nearest) * dice(n, 21 + index));
      const at: Vec2 = { x: x + Math.cos(angle) * away, z: z + Math.sin(angle) * away };
      if (allowed(place, at.x, at.z)) found.push({ x: at.x, z: at.z, turn: dice(n, 31 + index) * Math.PI * 2, scale: index === 0 ? scale : scale * smaller, tone });
    }
  };
  let n: number = 0;
  for (const prop of place.props) {
    const def: PropDef | undefined = place.defs.get(prop.prop);
    const reach: number = def === undefined ? 0 : propReach(def) * prop.scale;
    const { perMetre, inside, outside, keep, turns, phase } = SHORE_GRASS.foot;
    const count: number = Math.round(reach * Math.PI * 2 * perMetre);
    for (let index: number = 0; index < count; index += 1) {
      n += 1;
      const angle: number = dice(n, 1) * Math.PI * 2;
      if (0.5 + 0.5 * Math.sin(angle * turns + prop.x * phase + prop.z) > keep) continue;
      const away: number = reach - inside + dice(n, 2) * (inside + outside);
      add(n, prop.x + Math.cos(angle) * away, prop.z + Math.sin(angle) * away);
    }
  }
  if (place.path !== null) {
    const { every, near, far, keep, clump } = SHORE_GRASS.verge;
    for (let along: number = 0; along < place.path.length; along += every) {
      for (const side of [-1, 1]) {
        n += 1;
        const z: number = along + dice(n, 3) * every;
        if (clumps(side * 9, z, clump) < 1 - keep) continue;
        const off: number = place.path.width / 2 + near + dice(n, 4) * dice(n, 5) * (far - near);
        add(n, place.centre(z) + side * off, z);
      }
    }
  }
  const { tries, keep, wide } = SHORE_GRASS.drift;
  for (let index: number = 0; index < tries; index += 1) {
    n += 1;
    const x: number = (dice(n, 1) * 2 - 1) * place.room.half;
    const z: number = SHORE_GRASS.from + dice(n, 2) * (place.room.depth - SHORE_GRASS.from);
    if (clumps(x, z, wide) > keep) add(n, x, z);
  }
  if (found.length <= most) return found;
  const step: number = found.length / most;
  return Array.from({ length: most }, (_unused: unknown, index: number): GrassTuft | undefined => found[Math.floor(index * step)]).filter((tuft): tuft is GrassTuft => tuft !== undefined);
}

export function tuftGeometry(blades: number): BufferGeometry {
  const { joints, height, width, spread, droop, blade: shape } = SHORE_GRASS;
  const positions: number[] = [];
  const normals: number[] = [];
  const colors: number[] = [];
  const shares: number[] = [];
  const index: number[] = [];
  const root: Color = new Color(SHORE_GRASS.root);
  const tip: Color = new Color(SHORE_GRASS.tip);
  for (let blade: number = 0; blade < blades; blade += 1) {
    const angle: number = (blade / blades) * Math.PI * 2 + dice(blade, 1);
    const out: number = Math.sqrt(dice(blade, 2));
    const tall: number = height.low + dice(blade, 3) * (height.high - height.low);
    const lean: number = droop * (shape.leanLeast + out * (1 - shape.leanLeast)) * tall;
    const start: number = positions.length / 3;
    for (let joint: number = 0; joint <= joints; joint += 1) {
      const share: number = joint / joints;
      const away: number = out * spread * 0.5 + lean * share * share;
      const half: number = width * (1 - share * share) + shape.tip;
      const shade: Color = root.clone().lerp(tip, share * (shape.paleLeast + (1 - shape.paleLeast) * dice(blade, 4)));
      for (const side of joint === joints ? [0] : [-1, 1]) {
        positions.push(Math.cos(angle) * away - Math.sin(angle) * half * side, tall * share * (1 - shape.sag * share), Math.sin(angle) * away + Math.cos(angle) * half * side);
        normals.push(Math.cos(angle) * shape.out, shape.up, Math.sin(angle) * shape.out);
        colors.push(shade.r, shade.g, shade.b);
        shares.push(share);
      }
      if (joint === joints) index.push(start + joint * 2 - 2, start + joint * 2, start + joint * 2 - 1);
      else if (joint > 0) index.push(start + joint * 2 - 2, start + joint * 2, start + joint * 2 - 1, start + joint * 2 - 1, start + joint * 2, start + joint * 2 + 1);
    }
  }
  const geometry: BufferGeometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  geometry.setAttribute('normal', new BufferAttribute(new Float32Array(normals), 3));
  geometry.setAttribute('color', new BufferAttribute(new Float32Array(colors), 3));
  geometry.setAttribute('aShare', new BufferAttribute(new Float32Array(shares), 1));
  geometry.setIndex(index);
  return geometry;
}

const HEAD: string = `
attribute float aShare;
uniform vec2 uGrassHero;
uniform sampler2D uShade;
uniform vec4 uShadeArea;
${WIND_GLSL}`;

const PROJECT: string = `
vec2 tuftAt = instanceMatrix[ 3 ].xz;
vec4 mvPosition = instanceMatrix * vec4( transformed, 1.0 );
vec2 fromHero = tuftAt - uGrassHero;
float heroNear = 1.0 - smoothstep( ${glsl(SHORE_GRASS.push.near)}, ${glsl(SHORE_GRASS.push.far)}, length( fromHero ) );
float yields = mix( ${glsl(SHORE_GRASS.bend.least)}, ${glsl(SHORE_GRASS.bend.most)}, fract( tuftAt.x * ${glsl(SHORE_GRASS.bend.across)} + tuftAt.y * ${glsl(SHORE_GRASS.bend.along)} ) );
vec2 bend = windLean( tuftAt, tuftAt.x * ${glsl(SHORE_GRASS.sway.across)} + tuftAt.y * ${glsl(SHORE_GRASS.sway.along)} ) * yields + fromHero / max( length( fromHero ), ${glsl(SHORE_GRASS.push.least)} ) * heroNear * ${glsl(SHORE_GRASS.push.reach)};
bend *= aShare * aShare;
mvPosition.xz += bend;
mvPosition.y -= dot( bend, bend ) * ${glsl(SHORE_GRASS.sway.dip)};
mvPosition = modelViewMatrix * mvPosition;
gl_Position = projectionMatrix * mvPosition;
vec2 tuftShade = textureLod( uShade, ( tuftAt - uShadeArea.xy ) * uShadeArea.zw, 1.0 ).rg;
vColor.rgb *= ( 1.0 - ${glsl(SHORE_GRASS.shaded.cast)} * tuftShade.r ) * ( 1.0 - ${glsl(SHORE_GRASS.shaded.touch)} * tuftShade.g );
`;

const NORMAL: string = `
vec3 normal = normalize( vNormal );
vec3 nonPerturbedNormal = normal;
`;

export function patchGrass(shader: Pick<WebGLProgramParametersWithUniforms, 'vertexShader' | 'fragmentShader'>): void {
  shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_begin>', NORMAL);
  shader.vertexShader = shader.vertexShader.replace('#include <common>', `#include <common>\n${HEAD}`).replace('#include <project_vertex>', PROJECT);
}

export function thinnable(tufts: readonly GrassTuft[]): GrassTuft[] {
  return tufts
    .map((tuft: GrassTuft, index: number): readonly [number, GrassTuft] => [dice(index, SHORE_GRASS.thinSalt), tuft])
    .toSorted(([a]: readonly [number, GrassTuft], [b]: readonly [number, GrassTuft]): number => a - b)
    .map(([, tuft]: readonly [number, GrassTuft]): GrassTuft => tuft);
}

export function createShoreGrass(place: GrassPlace, shade: ShoreShade, phone: boolean): ShoreGrass {
  const tufts: GrassTuft[] = thinnable(grassTufts(place, phone ? SHORE_GRASS.phoneMost : SHORE_GRASS.most));
  const geometry: BufferGeometry = tuftGeometry(phone ? SHORE_GRASS.phoneBlades : SHORE_GRASS.blades);
  const hero: IUniform<Vector2> = { value: new Vector2(0, -1000) };
  const material: MeshLambertMaterial = new MeshLambertMaterial({ vertexColors: true, side: DoubleSide });
  const uniforms: Record<string, IUniform<number> | IUniform<Vector2> | IUniform<Texture> | ShoreShade['uniforms']['uShadeArea']> = { uWindTime: SHORE_GUST_TIME, uGrassHero: hero, ...shade.uniforms };
  material.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms): void => {
    Object.assign(shader.uniforms, uniforms);
    patchGrass(shader);
    packLamps(shader);
  };
  material.customProgramCacheKey = (): string => SHORE_GRASS.name;
  const mesh: InstancedMesh = new InstancedMesh(geometry, material, tufts.length);
  mesh.name = SHORE_GRASS.name;
  const up: Vector3 = new Vector3(0, 1, 0);
  const tones: readonly Color[] = SHORE_GRASS.tones.map((tone: string): Color => new Color(tone));
  tufts.forEach((tuft: GrassTuft, at: number): void => {
    mesh.setMatrixAt(at, new Matrix4().compose(new Vector3(tuft.x, 0, tuft.z), new Quaternion().setFromAxisAngle(up, tuft.turn), new Vector3(tuft.scale, tuft.scale, tuft.scale)));
    const tone: Color | undefined = tones[tuft.tone];
    if (tone !== undefined) mesh.setColorAt(at, tone);
  });
  mesh.computeBoundingSphere();
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  return {
    mesh,
    thin(share: number): void {
      mesh.count = Math.round(tufts.length * Math.min(1, share));
    },
    follow(at: ReadonlyVec2): void {
      hero.value.set(at.x, at.z);
    },
    dispose(): void {
      mesh.dispose();
      geometry.dispose();
      material.dispose();
    },
  };
}
