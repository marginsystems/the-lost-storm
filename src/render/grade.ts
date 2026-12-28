import type { IUniform } from 'three';
import { Color, Vector2, Vector4 } from 'three';
import type { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import type { ZoneGrade } from '../../sim/content/ambience-types.ts';
import { DEFAULT_GRADE } from '../../sim/content/parse-look.ts';
import { ditheredOutputPass } from './output-dither.ts';
import { glsl } from './glsl.ts';

export const GRADE = {
  luma: [0.2126, 0.7152, 0.0722],
  pivot: 0.18,
  floor: 0.0016,
  steel: '#91c9c9',
  copper: '#ffc187',
  steelMix: 0.82,
  copperMix: 0.72,
  blueShift: 0.7,
  protectFrom: 0.65,
  protectTo: 0.93,
  emberRecovery: 0.77,
  warmFrom: 0.12,
  warmTo: 0.55,
  least: 0.00001,
  lens: { full: 0.12, far: 1.65, falloff: 0.47, highlight: 0.6, steel: 0.13, amber: 0.18 },
} as const;

export const GRADE_CALL: string = 'gl_FragColor.rgb = CustomToneMapping( gl_FragColor.rgb );';
const MAIN: string = 'void main() {';

export interface GradeUniforms {
  readonly gradeCurve: IUniform<Vector4>;
  readonly gradeShadow: IUniform<Color>;
  readonly gradeHighlight: IUniform<Color>;
  readonly gradeSplit: IUniform<Vector2>;
}

function luma(color: Color): number {
  return color.r * GRADE.luma[0] + color.g * GRADE.luma[1] + color.b * GRADE.luma[2];
}

export function tintOf(hex: string, out: Color): Color {
  out.set(hex);
  return out.multiplyScalar(1 / Math.max(GRADE.least, luma(out)));
}

const STEEL: Color = tintOf(GRADE.steel, new Color());
const COPPER: Color = tintOf(GRADE.copper, new Color());

export function createGradeUniforms(grade: ZoneGrade = DEFAULT_GRADE): GradeUniforms {
  const uniforms: GradeUniforms = { gradeCurve: { value: new Vector4() }, gradeShadow: { value: new Color() }, gradeHighlight: { value: new Color() }, gradeSplit: { value: new Vector2() } };
  applyGrade(uniforms, grade);
  return uniforms;
}

export function applyGrade(uniforms: GradeUniforms, grade: ZoneGrade): void {
  uniforms.gradeCurve.value.set(grade.contrast, grade.saturation, grade.warmSaturation, Math.max(GRADE.least, grade.balance));
  tintOf(grade.shadowTint, uniforms.gradeShadow.value).lerp(STEEL, GRADE.steelMix);
  tintOf(grade.highlightTint, uniforms.gradeHighlight.value).lerp(COPPER, GRADE.copperMix);
  uniforms.gradeSplit.value.set(grade.shadowAmount, grade.highlightAmount);
}

export function gradeChunk(): string {
  const [r, g, b] = GRADE.luma;
  const least: string = glsl(GRADE.least);
  return [
    'uniform vec4 gradeCurve;',
    'uniform vec3 gradeShadow;',
    'uniform vec3 gradeHighlight;',
    'uniform vec2 gradeSplit;',
    'vec3 gradeLook( vec3 colour ) {',
    '  vec3 c = max( colour, vec3( 0.0 ) );',
    `  float lum = dot( c, vec3( ${glsl(r)}, ${glsl(g)}, ${glsl(b)} ) );`,
    `  float stops = log2( max( lum, ${least} ) / ${glsl(GRADE.pivot)} );`,
    `  float headroom = log2( 1.0 / ${glsl(GRADE.pivot)} );`,
    '  float bent = stops < 0.0 ? stops * gradeCurve.x : ( stops < headroom ? headroom * ( 1.0 - pow( 1.0 - stops / headroom, gradeCurve.x ) ) : stops );',
    `  float graded = ${glsl(GRADE.pivot)} * exp2( bent );`,
    `  c *= graded / max( lum, ${least} );`,
    `  float peak = max( max( c.r, max( c.g, c.b ) ), ${least} );`,
    `  float warmth = smoothstep( ${glsl(GRADE.warmFrom)}, ${glsl(GRADE.warmTo)}, ( c.r - c.b ) / peak );`,
    '  float chroma = ( peak - min( c.r, min( c.g, c.b ) ) ) / peak;',
    `  float patina = 1.0 - smoothstep( ${glsl(GRADE.protectFrom)}, ${glsl(GRADE.protectTo)}, chroma );`,
    `  float shift = max( c.b - max( c.r, c.g ), 0.0 ) * patina * ${glsl(GRADE.blueShift)};`,
    `  c.gb += vec2( ${glsl(b / g)}, -1.0 ) * shift;`,
    '  c = max( mix( vec3( graded ), c, mix( gradeCurve.y, gradeCurve.z, warmth ) ), vec3( 0.0 ) );',
    '  float shade = 1.0 - smoothstep( 0.0, gradeCurve.w, graded );',
    '  float light = smoothstep( gradeCurve.w, 1.0, graded );',
    `  c *= mix( vec3( 1.0 ), gradeShadow, shade * gradeSplit.x * ( 1.0 - warmth * ${glsl(GRADE.emberRecovery)} ) );`,
    '  c *= mix( vec3( 1.0 ), gradeHighlight, light * gradeSplit.y * warmth );',
    '  vec2 lens = 2.0 * vUv - 1.0;',
    `  float outer = smoothstep( ${glsl(GRADE.lens.full)}, ${glsl(GRADE.lens.far)}, dot(lens, lens) );`,
    `  float rolloff = outer * ${glsl(GRADE.lens.falloff)} * ( 1.0 - light * ${glsl(GRADE.lens.highlight)} );`,
    `  c = mix( c, vec3( dot( c, vec3( ${glsl(r)}, ${glsl(g)}, ${glsl(b)} ) ) ), mix( ${glsl(GRADE.lens.steel)}, ${glsl(GRADE.lens.amber)}, warmth ) * patina );`,
    '  c *= 1.0 - rolloff;',
    `  return clamp( c + ${glsl(GRADE.floor)} * shade * gradeShadow, 0.0, 1.0 );`,
    '}',
  ].join('\n');
}

export function gradeFragment(fragment: string): string {
  if (!fragment.includes(GRADE_CALL)) throw new Error('The output shader has no custom tone-mapping call to grade after');
  if (!fragment.includes(MAIN)) throw new Error('The output shader has no main to declare the grade before');
  return fragment.replace(MAIN, `${gradeChunk()}\n${MAIN}`).replace(GRADE_CALL, 'gl_FragColor.rgb = gradeLook( CustomToneMapping( gl_FragColor.rgb ) );');
}

export function gradedOutputPass(uniforms: GradeUniforms): OutputPass {
  const pass: OutputPass = ditheredOutputPass();
  pass.material.fragmentShader = gradeFragment(pass.material.fragmentShader);
  Object.assign(pass.material.uniforms, uniforms);
  return pass;
}
