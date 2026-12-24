import type { IUniform } from 'three';
import { Vector4 } from 'three';
import type { InnerLight } from '../../sim/content/rig-types.ts';

export const SPLIT_CROWN = {
  fade: 0.86,
  jitter: 0.62,
  wobble: { pitch: 55, reach: [0.3, -0.26, 0.22] },
  open: { pitch: 13, from: 0.53, to: 0.83 },
  width: { shut: 0.035, open: 0.1, core: 0.35 },
  lip: { spread: 1.5, soft: 0.12 },
  grain: 90,
  plate: { keep: 0.8, ash: [0.055, 0.045, 0.037], dark: 0.45, light: 0.9, worn: 1.1 },
  tilt: 0.5,
  rough: 0.7,
  glow: 1.05,
  halo: 0.05,
  back: 0.35,
  front: [-0.12, 0.1],
  seed: [3.1, 1.7, 2.3],
  finest: 0.8,
} as const;

export interface CrownUniforms {
  readonly uCrown: IUniform<Vector4>;
  readonly uCrownCells: IUniform<number>;
}

export function crownUniforms(light: InnerLight | undefined): CrownUniforms {
  const crown: InnerLight['crown'] = light?.crown;
  if (crown === undefined) return { uCrown: { value: new Vector4(0, 0, 0, 0) }, uCrownCells: { value: 1 } };
  return { uCrown: { value: new Vector4(...crown.at, crown.reach) }, uCrownCells: { value: crown.cells } };
}

function glsl(value: number): string {
  return value.toFixed(3);
}

function vec3(values: readonly number[]): string {
  return `vec3(${values.map(glsl).join(', ')})`;
}

const { wobble, open, width, lip, plate, front } = SPLIT_CROWN;

export const CROWN_DECLARE: string = [
  'uniform vec4 uCrown;',
  'uniform float uCrownCells;',
  'float crownSplit(vec3 at, out vec3 shard) {',
  '  vec3 corner = floor(at - 0.5);',
  '  float nearest = 9.0;',
  '  float next = 9.0;',
  '  shard = corner;',
  '  for (float x = 0.0; x < 2.0; x += 1.0) {',
  '    for (float y = 0.0; y < 2.0; y += 1.0) {',
  '      for (float z = 0.0; z < 2.0; z += 1.0) {',
  '        vec3 cell = corner + vec3(x, y, z);',
  `        vec3 seat = 0.5 + (vec3(woundHash(cell), woundHash(cell + vec3(5.0, 3.0, 0.0)), woundHash(cell + vec3(11.0, 0.0, 0.0))) - 0.5) * ${glsl(SPLIT_CROWN.jitter)};`,
  '        float away = length(cell + seat - at);',
  '        if (away < nearest) {',
  '          next = nearest;',
  '          nearest = away;',
  '          shard = cell;',
  '        } else {',
  '          next = min(next, away);',
  '        }',
  '      }',
  '    }',
  '  }',
  '  return next - nearest;',
  '}',
].join('\n');

export const CROWN_SHADE: string = [
  '  float crownPixel = length(fwidth(vDread)) * uCrownCells;',
  `  float crownOn = uCrown.w > 0.0 ? 1.0 - smoothstep(uCrown.w * ${glsl(SPLIT_CROWN.fade)}, uCrown.w, length(vDread - uCrown.xyz)) : 0.0;`,
  '  if (crownOn > 0.0) {',
  `    float crownWobble = woundNoise(vDread * ${glsl(wobble.pitch)}) - 0.5;`,
  '    vec3 crownShard;',
  `    float crownGap = crownSplit(vDread * uCrownCells + crownWobble * ${vec3(wobble.reach)} + uWoundCore.w * ${vec3(SPLIT_CROWN.seed)}, crownShard);`,
  `    float crownOpen = smoothstep(${glsl(open.from)}, ${glsl(open.to)}, woundNoise(vDread * ${glsl(open.pitch)} + 5.0 + uWoundCore.w));`,
  `    float crownWidth = ${glsl(width.shut)} + ${glsl(width.open)} * crownOpen;`,
  `    float crownDrawn = max(crownWidth, crownPixel * ${glsl(SPLIT_CROWN.finest)});`,
  '    float crownThin = crownWidth / crownDrawn;',
  `    float crownCrack = (1.0 - smoothstep(crownDrawn * ${glsl(width.core)}, crownDrawn, crownGap)) * crownThin;`,
  `    float crownLip = (1.0 - smoothstep(crownDrawn, crownDrawn * ${glsl(lip.spread)} + ${glsl(lip.soft)}, crownGap)) * crownThin;`,
  '    float crownWorn = max(0.0, crownLip - crownCrack) * (1.0 - crownOpen * 0.8);',
  `    float crownShade = (${glsl(plate.dark)} + ${glsl(plate.light)} * woundHash(crownShard + vec3(3.0, 0.0, 0.0))) * (0.6 + 0.8 * woundNoise(vDread * ${glsl(SPLIT_CROWN.grain)}));`,
  `    vec3 crownSkin = (diffuseColor.rgb * ${glsl(plate.keep)} + ${vec3(plate.ash)}) * crownShade * (1.0 - 0.85 * crownCrack) * (1.0 + ${glsl(plate.worn)} * crownWorn);`,
  '    diffuseColor.rgb = mix(diffuseColor.rgb, crownSkin, crownOn);',
  `    roughnessFactor = mix(roughnessFactor, ${glsl(SPLIT_CROWN.rough)}, crownOn);`,
  `    normal = normalize(normal + vec3(woundHash(crownShard + vec3(9.0, 0.0, 0.0)) - 0.5, woundHash(crownShard + vec3(0.0, 9.0, 0.0)) - 0.5, 0.0) * (${glsl(SPLIT_CROWN.tilt)} * crownOn));`,
  `    float crownFront = mix(${glsl(SPLIT_CROWN.back)}, 1.0, smoothstep(${glsl(front[0])}, ${glsl(front[1])}, vDread.z - uCrown.z));`,
  `    totalEmissiveRadiance += uInnerColor * ((crownCrack * ${glsl(SPLIT_CROWN.glow)} + crownLip * ${glsl(SPLIT_CROWN.halo)}) * crownOpen * crownOn * crownFront * uInnerLevel * vInnerBreath);`,
  '  }',
].join('\n');
