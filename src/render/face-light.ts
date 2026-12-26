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
}

export const FACE_LIGHT: FaceLightTuning = {
  from: 0.02,
  to: 0.3,
  head: 'IncidentLight directLight;',
  read: 'getDirectionalLightInfo( directionalLight, directLight );',
  lamp: 'getPointLightInfo( pointLight, geometryPosition, directLight );',
  face: 'vec3 faceLightNormal = normalize( cross( dFdx( vViewPosition ), dFdy( vViewPosition ) ) );',
};

function faded(turnsAway: string): string {
  return `directLight.color *= ${turnsAway} ? smoothstep( ${glsl(FACE_LIGHT.from)}, ${glsl(FACE_LIGHT.to)}, dot( faceLightNormal, directLight.direction ) ) : 1.0;`;
}

export function faceLitLights(chunk: string = ShaderChunk.lights_fragment_begin): string {
  if (![FACE_LIGHT.head, FACE_LIGHT.read, FACE_LIGHT.lamp].every((part: string): boolean => chunk.includes(part))) throw new Error('The lights chunk has no directional light loop to soften on faces that turn away');
  return chunk
    .replace(FACE_LIGHT.head, `${FACE_LIGHT.head}\n${FACE_LIGHT.face}`)
    .replaceAll(FACE_LIGHT.lamp, `${FACE_LIGHT.lamp}\n\t\t${faded(`receiveShadow && ${FAR_LIGHT.far}`)}`)
    .replace(FACE_LIGHT.read, `${FACE_LIGHT.read}\n\t\t${faded('receiveShadow')}`);
}
