import type { IUniform } from 'three';
import { Vector2 } from 'three';
import type { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

const VARYING: string = 'varying vec2 vUv;';
const SAMPLE: string = 'gl_FragColor = texture2D( tDiffuse, vUv );';

const EDGE_FILTER: string = `
uniform vec2 wakeEdgeTexel;
uniform float wakeEdgeStrength;

float wakeEdgeLight( vec3 color ) {
  float light = dot( max( vec3( 0.0 ), color ), vec3( 0.2126, 0.7152, 0.0722 ) );
  return light / ( 1.0 + light );
}

vec3 wakeEdgeFilter( vec2 uv, vec3 center ) {
  if ( wakeEdgeStrength <= 0.0 ) return center;
  vec2 region = ( uv * 2.0 - 1.0 ) * vec2( 1.9, 1.55 );
  float profile = 1.0 - smoothstep( 0.45, 1.0, dot( region, region ) );
  if ( profile <= 0.0 ) return center;

  vec3 left = texture2D( tDiffuse, uv - vec2( wakeEdgeTexel.x, 0.0 ) ).rgb;
  vec3 right = texture2D( tDiffuse, uv + vec2( wakeEdgeTexel.x, 0.0 ) ).rgb;
  vec3 down = texture2D( tDiffuse, uv - vec2( 0.0, wakeEdgeTexel.y ) ).rgb;
  vec3 up = texture2D( tDiffuse, uv + vec2( 0.0, wakeEdgeTexel.y ) ).rgb;
  vec2 gradient = vec2( wakeEdgeLight( right ) - wakeEdgeLight( left ), wakeEdgeLight( up ) - wakeEdgeLight( down ) );
  vec2 axes = abs( gradient );
  float across = max( axes.x, axes.y );
  if ( across < 0.035 ) return center;
  float diagonal = min( axes.x, axes.y ) / across;
  if ( diagonal < 0.12 ) return center;

  vec2 along = normalize( vec2( -gradient.y, gradient.x ) ) * wakeEdgeTexel * 0.68;
  vec3 filtered = ( texture2D( tDiffuse, uv - along ).rgb + texture2D( tDiffuse, uv + along ).rgb ) * 0.5;
  vec3 lo = min( center, min( min( left, right ), min( down, up ) ) );
  vec3 hi = max( center, max( max( left, right ), max( down, up ) ) );
  float weight = 0.42 * wakeEdgeStrength * profile * smoothstep( 0.035, 0.09, across ) * smoothstep( 0.12, 0.45, diagonal );
  return mix( center, clamp( filtered, lo, hi ), weight );
}
`;

export interface OpeningEdgeAntialias {
  output(pass: OutputPass): OutputPass;
  show(amount: number): void;
}

export function createOpeningEdgeAntialias(): OpeningEdgeAntialias {
  const strength: IUniform<number> = { value: 0 };
  return {
    output(pass: OutputPass): OutputPass {
      const fragment: string = pass.material.fragmentShader;
      if (!fragment.includes(VARYING) || !fragment.includes(SAMPLE)) throw new Error('Cannot locate the opening edge filter shader anchors');
      const texel: Vector2 = new Vector2(1, 1);
      pass.uniforms['wakeEdgeTexel'] = { value: texel };
      pass.uniforms['wakeEdgeStrength'] = strength;
      pass.material.fragmentShader = fragment.replace(VARYING, `${VARYING}\n${EDGE_FILTER}`).replace(SAMPLE, `${SAMPLE}\n    gl_FragColor.rgb = wakeEdgeFilter( vUv, gl_FragColor.rgb );`);
      pass.setSize = (width: number, height: number): void => {
        texel.set(1 / Math.max(1, width), 1 / Math.max(1, height));
      };
      return pass;
    },
    show(amount: number): void {
      strength.value = Math.min(1, Math.max(0, amount));
    },
  };
}
