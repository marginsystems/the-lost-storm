import { ShaderChunk } from 'three';
import { glsl } from './glsl.ts';

interface FaceLightTuning {
  readonly from: number;
  readonly to: number;
  readonly loop: string;
  readonly read: string;
  readonly face: string;
}

export const FACE_LIGHT: FaceLightTuning = {
  from: 0.02,
  to: 0.3,
  loop: 'DirectionalLight directionalLight;',
  read: 'getDirectionalLightInfo( directionalLight, directLight );',
  face: 'vec3 faceLightNormal = normalize( cross( dFdx( vViewPosition ), dFdy( vViewPosition ) ) );',
};

export function faceLitLights(chunk: string = ShaderChunk.lights_fragment_begin): string {
  if (!chunk.includes(FACE_LIGHT.loop) || !chunk.includes(FACE_LIGHT.read)) throw new Error('The lights chunk has no directional light loop to soften on faces that turn away');
  return chunk
    .replace(FACE_LIGHT.loop, `${FACE_LIGHT.face}\n\t${FACE_LIGHT.loop}`)
    .replace(FACE_LIGHT.read, `${FACE_LIGHT.read}\n\t\tdirectLight.color *= receiveShadow ? smoothstep( ${glsl(FACE_LIGHT.from)}, ${glsl(FACE_LIGHT.to)}, dot( faceLightNormal, directLight.direction ) ) : 1.0;`);
}
