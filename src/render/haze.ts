import type { Camera, IUniform, Scene, Texture } from 'three';
import { Color, Matrix4, Vector3, Vector4 } from 'three';
import type { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import type { ZoneHaze } from '../../sim/content/ambience-types.ts';
import { glsl } from './glsl.ts';
import { lampAir, lightTheAir, LAMP_SCATTER, type LampAir } from './lamp-haze.ts';

export const HAZE = {
  flowX: 0.32,
  flowZ: 0.18,
  detail: 2.3,
  detailShift: 7.1,
  detailFlow: -1.4,
  broad: 0.65,
  clearInner: 0.45,
  clearSoft: 0.001,
  litLeast: 0.00001,
  hashA: [127.1, 311.7],
  hashB: 43758.5453,
} as const;

export const HAZE_ANCHOR: string = '#ifdef LINEAR_TONE_MAPPING';
const MAIN: string = 'void main() {';

export interface HazeUniforms extends LampAir {
  readonly hazeDepth: IUniform<Texture | null>;
  readonly hazeUnproject: IUniform<Matrix4>;
  readonly hazeEye: IUniform<Vector3>;
  readonly hazeShape: IUniform<Vector4>;
  readonly hazeClear: IUniform<Vector4>;
  readonly hazeDrift: IUniform<Vector4>;
  readonly hazeColour: IUniform<Color>;
}

export interface Haze {
  readonly uniforms: HazeUniforms;
  patch(pass: OutputPass): OutputPass;
  setZone(haze: ZoneHaze): void;
  follow(x: number, z: number, floor: number): void;
  setFlash(toward: Color, amount: number): void;
  frame(camera: Camera, depth: Texture | null, seconds: number, scene?: Scene): void;
}

export function hazeChunk(): string {
  return [
    'uniform sampler2D hazeDepth;',
    'uniform mat4 hazeUnproject;',
    'uniform vec3 hazeEye;',
    'uniform vec4 hazeShape;',
    'uniform vec4 hazeClear;',
    'uniform vec4 hazeDrift;',
    'uniform vec3 hazeColour;',
    LAMP_SCATTER,
    'float hazeHash( vec2 p ) {',
    `  return fract( sin( dot( p, vec2( ${glsl(HAZE.hashA[0])}, ${glsl(HAZE.hashA[1])} ) ) ) * ${glsl(HAZE.hashB)} );`,
    '}',
    'float hazeNoise( vec2 p ) {',
    '  vec2 i = floor( p );',
    '  vec2 f = fract( p );',
    '  f = f * f * ( 3.0 - 2.0 * f );',
    '  return mix( mix( hazeHash( i ), hazeHash( i + vec2( 1.0, 0.0 ) ), f.x ), mix( hazeHash( i + vec2( 0.0, 1.0 ) ), hazeHash( i + vec2( 1.0, 1.0 ) ), f.x ), f.y );',
    '}',
    'vec3 hazeLayer( vec3 colour ) {',
    '  if ( hazeShape.z <= 0.0 ) return colour;',
    '  float depth = texture2D( hazeDepth, vUv ).x;',
    '  if ( depth >= 1.0 ) return colour;',
    '  vec4 world = hazeUnproject * vec4( vUv * 2.0 - 1.0, depth * 2.0 - 1.0, 1.0 );',
    '  world.xyz /= world.w;',
    '  float rise = clamp( ( hazeShape.x - world.y ) / hazeShape.y, 0.0, 1.0 );',
    '  float bed = hazeShape.x - hazeShape.y;',
    '  vec3 eye = hazeEye;',
    '  vec3 surface = world.xyz;',
    '  if ( world.y < bed && eye.y > bed ) world.xyz = mix( eye.xyz, world.xyz, ( eye.y - bed ) / ( eye.y - world.y ) );',
    '  float clear = smoothstep( hazeClear.z, hazeClear.w, distance( world.xz, hazeClear.xy ) );',
    '  float peak = max( colour.r, max( colour.g, colour.b ) );',
    `  float shown = hazeDrift.w > 0.0 ? clamp( peak / max( hazeDrift.w, ${glsl(HAZE.litLeast)} ), 0.0, 1.0 ) : 1.0;`,
    '  vec3 energy = lampEnergy( eye, surface );',
    '  if ( min( rise, min( clear, shown ) ) == 0.0 && energy == vec3( 0.0 ) ) return colour;',
    `  vec2 at = world.xz * hazeDrift.y + hazeShape.w * vec2( ${glsl(HAZE.flowX)}, ${glsl(HAZE.flowZ)} ) * hazeDrift.y;`,
    `  float wisps = mix( hazeNoise( at * ${glsl(HAZE.detail)} + ${glsl(HAZE.detailShift)} + hazeShape.w * ${glsl(HAZE.detailFlow)} * hazeDrift.y ), hazeNoise( at ), ${glsl(HAZE.broad)} );`,
    '  float amount = hazeShape.z * rise * mix( 1.0, wisps, hazeDrift.x ) * clear * shown;',
    '  vec3 scattered = lampScatter( energy, wisps ) * hazeShape.z;',
    '  return mix( colour, hazeColour + hazeDrift.z * colour, amount ) + scattered;',
    '}',
  ].join('\n');
}

export function hazeFragment(fragment: string): string {
  if (!fragment.includes(HAZE_ANCHOR)) throw new Error('The output shader has no tone-mapping block to lay the haze before');
  if (!fragment.includes(MAIN)) throw new Error('The output shader has no main to declare the haze before');
  return fragment.replace(MAIN, `${hazeChunk()}\n${MAIN}`).replace(HAZE_ANCHOR, `gl_FragColor.rgb = hazeLayer( gl_FragColor.rgb );\n${HAZE_ANCHOR}`);
}

export function createHaze(): Haze {
  const uniforms: HazeUniforms = {
    ...lampAir(),
    hazeDepth: { value: null },
    hazeUnproject: { value: new Matrix4() },
    hazeEye: { value: new Vector3() },
    hazeShape: { value: new Vector4() },
    hazeClear: { value: new Vector4() },
    hazeDrift: { value: new Vector4() },
    hazeColour: { value: new Color() },
  };
  const base: Color = new Color();
  let height: number = 0;
  let density: number = 0;
  return {
    uniforms,
    patch(pass: OutputPass): OutputPass {
      pass.material.fragmentShader = hazeFragment(pass.material.fragmentShader);
      Object.assign(pass.material.uniforms, uniforms);
      return pass;
    },
    setZone(haze: ZoneHaze): void {
      base.set(haze.color);
      uniforms.hazeColour.value.copy(base);
      height = haze.height;
      uniforms.hazeShape.value.y = haze.depth;
      density = haze.density;
      const inner: number = haze.clear * HAZE.clearInner;
      uniforms.hazeClear.value.z = inner;
      uniforms.hazeClear.value.w = inner + Math.max(HAZE.clearSoft, haze.clear - inner);
      uniforms.hazeDrift.value.set(haze.drift, 1 / haze.scale, haze.glow, haze.lit);
    },
    follow(x: number, z: number, floor: number): void {
      uniforms.hazeShape.value.x = floor + height;
      uniforms.hazeClear.value.x = x;
      uniforms.hazeClear.value.y = z;
    },
    setFlash(toward: Color, amount: number): void {
      uniforms.hazeColour.value.copy(base).lerp(toward, Math.min(1, Math.max(0, amount)));
    },
    frame(camera: Camera, depth: Texture | null, seconds: number, scene?: Scene): void {
      lightTheAir(uniforms, uniforms.hazeShape.value.x - height, scene);
      uniforms.hazeDepth.value = depth;
      uniforms.hazeShape.value.z = depth === null ? 0 : density;
      uniforms.hazeShape.value.w = seconds;
      camera.updateMatrixWorld();
      camera.getWorldPosition(uniforms.hazeEye.value);
      uniforms.hazeUnproject.value.multiplyMatrices(camera.matrixWorld, camera.projectionMatrixInverse);
    },
  };
}
