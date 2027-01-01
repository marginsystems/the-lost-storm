import { ShaderChunk } from 'three';
import { FAR_LIGHT } from './far-light.ts';
import { glsl } from './glsl.ts';

interface FaceLightTuning {
  readonly from: number;
  readonly to: number;
  readonly head: string;
  readonly read: string;
  readonly lamp: string;
  readonly face: string;
  readonly single: string;
}

export const FACE_LIGHT: FaceLightTuning = {
  from: 0.02,
  to: 0.3,
  head: 'IncidentLight directLight;',
  read: 'getDirectionalLightInfo( directionalLight, directLight );',
  lamp: 'getPointLightInfo( pointLight, geometryPosition, directLight );',
  face: 'vec3 faceLightNormal = normalize( cross( dFdx( vViewPosition ), dFdy( vViewPosition ) ) );',
  single: '#if NUM_DIR_LIGHTS == 1',
};

function fade(turnsAway: string, towards: string): string {
  return `${turnsAway} ? smoothstep( ${glsl(FACE_LIGHT.from)}, ${glsl(FACE_LIGHT.to)}, dot( faceLightNormal, ${towards} ) ) : 1.0`;
}

function faded(turnsAway: string): string {
  return `directLight.color *= ${fade(turnsAway, 'directLight.direction')};`;
}

const FADED_FIRST: string = `${FACE_LIGHT.single}\nfloat faceFade = ${fade('receiveShadow', 'directionalLights[ 0 ].direction')};\n#endif`;
const FADED_LATER: string = `${FACE_LIGHT.single}\n\t\tdirectLight.color *= faceFade;\n\t\t#else\n\t\t${faded('receiveShadow')}\n\t\t#endif`;

export function faceLitLights(chunk: string = ShaderChunk.lights_fragment_begin, farLamps: boolean = true): string {
  if (![FACE_LIGHT.head, FACE_LIGHT.read, FACE_LIGHT.lamp].every((part: string): boolean => chunk.includes(part))) throw new Error('The lights chunk has no directional light loop to soften on faces that turn away');
  if (!farLamps) return chunk.replace(FACE_LIGHT.head, `${FACE_LIGHT.head}\n${FACE_LIGHT.face}\n${FADED_FIRST}`).replace(FACE_LIGHT.read, `${FACE_LIGHT.read}\n\t\t${FADED_LATER}`);
  return chunk
    .replace(FACE_LIGHT.head, `${FACE_LIGHT.head}\n${FACE_LIGHT.face}`)
    .replaceAll(FACE_LIGHT.lamp, `${FACE_LIGHT.lamp}\n\t\t${faded(`receiveShadow && ${FAR_LIGHT.far}`)}`)
    .replace(FACE_LIGHT.read, `${FACE_LIGHT.read}\n\t\t${faded('receiveShadow')}`);
}
