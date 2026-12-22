import { ShaderChunk } from 'three';
import { GUARDED_CALL } from './dark-lights.ts';

export const POINT_LIGHT_LOOP = {
  start: '#pragma unroll_loop_start\n\tfor ( int i = 0; i < NUM_POINT_LIGHTS; i ++ ) {',
  end: '#pragma unroll_loop_end',
  mark: '#if NUM_POINT_LIGHT_SHADOWS == 0',
} as const;

const LOOP: string = `${POINT_LIGHT_LOOP.mark}

	for ( int i = 0; i < NUM_POINT_LIGHTS; i ++ ) {

		if ( pointLights[ i ].color == vec3( 0.0 ) ) continue;
		pointLight = pointLights[ i ];
		getPointLightInfo( pointLight, geometryPosition, directLight );
		${GUARDED_CALL}

	}

	#else

	`;

export function loopPointLights(chunk: string): string {
  if (chunk.includes(POINT_LIGHT_LOOP.mark)) return chunk;
  if (!chunk.includes(GUARDED_CALL)) throw new Error('Skip dark lights before the point lights are looped');
  const start: number = chunk.indexOf(POINT_LIGHT_LOOP.start);
  const end: number = chunk.indexOf(POINT_LIGHT_LOOP.end, start);
  if (start === -1 || end === -1) throw new Error('The lights chunk has no point light loop to replace');
  const after: number = end + POINT_LIGHT_LOOP.end.length;
  return `${chunk.slice(0, start)}${LOOP}${chunk.slice(start, after)}\n\n\t#endif${chunk.slice(after)}`;
}

export function installPointLightLoop(): void {
  ShaderChunk.lights_fragment_begin = loopPointLights(ShaderChunk.lights_fragment_begin);
}
