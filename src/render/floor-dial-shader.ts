import { glsl } from './glsl.ts';

export interface DialStroke {
  readonly fromX: number;
  readonly fromY: number;
  readonly toX: number;
  readonly toY: number;
}

export interface DialNumeral {
  readonly start: number;
  readonly count: number;
}

interface DialTuning {
  readonly numerals: readonly string[];
  readonly thinAdvance: number;
  readonly wideAdvance: number;
  readonly lean: number;
  readonly rings: readonly (readonly [number, number])[];
  readonly courses: readonly [number, number, number];
  readonly numeralAt: number;
  readonly numeralHalf: number;
  readonly numeralStroke: number;
  readonly tickFrom: number;
  readonly tickTo: number;
  readonly tickHalf: number;
  readonly petal: number;
  readonly petalHalf: number;
  readonly hourReach: number;
  readonly minuteReach: number;
  readonly handTail: number;
  readonly handWide: number;
  readonly handTip: number;
  readonly joint: number;
  readonly groove: number;
  readonly slabShade: number;
  readonly slabTilt: number;
  readonly chip: number;
  readonly chipScale: number;
  readonly wearScale: number;
  readonly wearFrom: number;
  readonly wearTo: number;
  readonly metalRough: number;
  readonly metalness: number;
  readonly relief: number;
  readonly reliefMost: number;
  readonly detailFrom: number;
  readonly detailTo: number;
  readonly hours: number;
  readonly minutes: number;
  readonly outerSlabs: number;
  readonly majorTick: number;
  readonly lostInner: number;
  readonly edgeBreak: number;
  readonly edgeSoft: number;
  readonly goneFrom: number;
  readonly goneTo: number;
  readonly goneBreak: number;
  readonly cutSoft: number;
  readonly jointFrom: number;
  readonly rimShade: number;
  readonly seamDark: number;
  readonly emptyShade: number;
  readonly emptyRough: number;
  readonly patinaScale: number;
  readonly patinaFrom: number;
  readonly patinaTo: number;
  readonly patina: number;
  readonly patinaRough: number;
  readonly metalLow: number;
  readonly metalGrain: number;
  readonly metalFlat: number;
}

export const DIAL: DialTuning = {
  numerals: ['XII', 'I', 'II', 'III', 'IIII', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'],
  thinAdvance: 0.5,
  wideAdvance: 1.06,
  lean: 0.44,
  rings: [[0.975, 0.0075], [0.885, 0.0045], [0.605, 0.006], [0.275, 0.0065]],
  courses: [0.275, 0.605, 0.885],
  numeralAt: 0.745,
  numeralHalf: 0.082,
  numeralStroke: 0.095,
  tickFrom: 0.905,
  tickTo: 0.95,
  tickHalf: 0.0035,
  petal: 0.1375,
  petalHalf: 0.0032,
  hourReach: 0.41,
  minuteReach: 0.585,
  handTail: 0.09,
  handWide: 0.02,
  handTip: 0.006,
  joint: 0.022,
  groove: 0.035,
  slabShade: 0.3,
  slabTilt: 0.05,
  chip: 0.16,
  chipScale: 1.9,
  wearScale: 1.15,
  wearFrom: 0.56,
  wearTo: 0.64,
  metalRough: 0.38,
  metalness: 0.72,
  relief: 0.012,
  reliefMost: 0.55,
  detailFrom: 0.05,
  detailTo: 0.16,
  hours: 12,
  minutes: 60,
  outerSlabs: 24,
  majorTick: 1.6,
  lostInner: 0.555,
  edgeBreak: 2,
  edgeSoft: 0.05,
  goneFrom: 0.2,
  goneTo: 0.45,
  goneBreak: 1.6,
  cutSoft: 0.004,
  jointFrom: 0.4,
  rimShade: 0.55,
  seamDark: 0.72,
  emptyShade: 0.22,
  emptyRough: 0.16,
  patinaScale: 3.1,
  patinaFrom: 0.42,
  patinaTo: 0.7,
  patina: 0.55,
  patinaRough: 0.3,
  metalLow: 0.3,
  metalGrain: 1.1,
  metalFlat: 0.7,
};

const TURN: number = Math.PI * 2;
const FAR: number = 9;

function glyphStrokes(glyph: string, x: number): readonly DialStroke[] {
  if (glyph === 'I') return [{ fromX: x, fromY: -1, toX: x, toY: 1 }];
  if (glyph === 'V') return [{ fromX: x - DIAL.lean, fromY: 1, toX: x, toY: -1 }, { fromX: x + DIAL.lean, fromY: 1, toX: x, toY: -1 }];
  return [{ fromX: x - DIAL.lean, fromY: 1, toX: x + DIAL.lean, toY: -1 }, { fromX: x + DIAL.lean, fromY: 1, toX: x - DIAL.lean, toY: -1 }];
}

function advance(glyph: string): number {
  return glyph === 'I' ? DIAL.thinAdvance : DIAL.wideAdvance;
}

export function numeralStrokes(numeral: string): readonly DialStroke[] {
  const glyphs: string[] = numeral.split('');
  const width: number = glyphs.reduce((sum: number, glyph: string): number => sum + advance(glyph), 0);
  let left: number = -width / 2;
  return glyphs.flatMap((glyph: string): readonly DialStroke[] => {
    const x: number = left + advance(glyph) / 2;
    left += advance(glyph);
    return glyphStrokes(glyph, x);
  });
}

export function dialStrokes(): { readonly strokes: readonly DialStroke[]; readonly numerals: readonly DialNumeral[] } {
  const strokes: DialStroke[] = [];
  const numerals: DialNumeral[] = DIAL.numerals.map((numeral: string): DialNumeral => {
    const start: number = strokes.length;
    strokes.push(...numeralStrokes(numeral));
    return { start, count: strokes.length - start };
  });
  return { strokes, numerals };
}

export function dialHead(): string {
  const { strokes, numerals } = dialStrokes();
  const most: number = Math.max(...numerals.map((numeral: DialNumeral): number => numeral.count));
  return `
uniform vec3 uDialPlace;
uniform vec2 uDialUp;
uniform vec4 uDialHands;
uniform vec3 uDialMetal;
uniform vec3 uDialPatina;
uniform float uDialLost;
uniform vec4 uDialStrokes[ ${strokes.length} ];
uniform vec2 uDialNumerals[ ${numerals.length} ];
float dialBar( vec2 p, vec2 a, vec2 b ) {
  vec2 along = b - a;
  return length( p - a - along * clamp( dot( p - a, along ) / dot( along, along ), 0.0, 1.0 ) );
}
float dialHand( vec2 p, vec2 way, float reach ) {
  float along = dot( p, way );
  float held = clamp( along, ${glsl(-DIAL.handTail)}, reach );
  return length( p - way * held ) - mix( ${glsl(DIAL.handWide)}, ${glsl(DIAL.handTip)}, smoothstep( 0.0, reach, held ) );
}
float dialNumeral( vec2 p, int hour ) {
  vec2 numeral = uDialNumerals[ hour ];
  float nearest = ${glsl(FAR)};
  for ( int at = 0; at < ${most}; at ++ ) {
    if ( float( at ) >= numeral.y ) break;
    vec4 stroke = uDialStrokes[ int( numeral.x ) + at ];
    nearest = min( nearest, dialBar( p, stroke.xy, stroke.zw ) );
  }
  return nearest - ${glsl(DIAL.numeralStroke)};
}
float dialSpoke( float turn, float count, float r ) {
  float arc = ${glsl(TURN)} / count;
  return abs( sin( ( fract( turn / arc ) - 0.5 ) * arc ) ) * r;
}
struct DialProfile { float inlay; float empty; float edge; float height; };
DialProfile dialProfile( vec3 field, float pixel ) {
  float cut = 1.0 - smoothstep( -pixel * 0.5, pixel * 0.5 + ${glsl(DIAL.cutSoft)}, field.x );
  float seam = 1.0 - smoothstep( ${glsl(DIAL.joint * DIAL.jointFrom)}, ${glsl(DIAL.joint)} + pixel, field.y );
  float rim = ( 1.0 - smoothstep( 0.0, ${glsl(DIAL.groove)} + pixel, abs( field.x ) ) ) * ${glsl(DIAL.rimShade)};
  float empty = cut * field.z;
  float edge = max( seam, rim );
  return DialProfile( cut * ( 1.0 - field.z ), empty, edge, -max( edge, empty ) );
}
float dialRise( vec3 field, vec3 span, float pixel ) {
  return dialProfile( field + 0.5 * span, pixel ).height - dialProfile( field - 0.5 * span, pixel ).height;
}
`;
}

export function dialBody(): string {
  const [inner, middle, outer] = DIAL.courses;
  const rings: string = DIAL.rings.map(([at, half]: readonly [number, number]): string => `dialMetal = min( dialMetal, abs( dialR - ${glsl(at)} ) - ${glsl(half)} );`).join('\n');
  return `
vec2 dialFrom = ( vGroundXZ - uDialPlace.xy ) / uDialPlace.z;
vec2 dialP = vec2( dot( dialFrom, vec2( -uDialUp.y, uDialUp.x ) ), dot( dialFrom, uDialUp ) );
float dialR = length( dialP );
float dialTurn = atan( dialP.x, dialP.y );
float dialSector = floor( dialTurn / ${glsl(TURN / DIAL.hours)} + 0.5 );
float dialLocal = dialTurn - dialSector * ${glsl(TURN / DIAL.hours)};
vec2 dialQ = dialR * vec2( sin( dialLocal ), cos( dialLocal ) );
vec2 dialMirror = dialR * vec2( sin( ${glsl(TURN / DIAL.hours)} - abs( dialLocal ) ), cos( ${glsl(TURN / DIAL.hours)} - abs( dialLocal ) ) );
float dialPixel = max( fwidth( vGroundXZ.x ), fwidth( vGroundXZ.y ) );
float dialMetal = ${glsl(FAR)};
${rings}
if ( dialR > ${glsl(DIAL.numeralAt - DIAL.numeralHalf * 1.5)} && dialR < ${glsl(DIAL.numeralAt + DIAL.numeralHalf * 1.5)} ) dialMetal = min( dialMetal, dialNumeral( ( dialQ - vec2( 0.0, ${glsl(DIAL.numeralAt)} ) ) / ${glsl(DIAL.numeralHalf)}, int( mod( dialSector + ${glsl(DIAL.hours)}, ${glsl(DIAL.hours)} ) ) ) * ${glsl(DIAL.numeralHalf)} );
if ( dialR > ${glsl(outer)} ) {
  float tickStep = ${glsl(TURN / DIAL.minutes)};
  float tick = dialTurn - floor( dialTurn / tickStep + 0.5 ) * tickStep;
  vec2 tickAt = dialR * vec2( sin( tick ), cos( tick ) );
  float major = step( abs( dialLocal ), tickStep * 0.5 );
  dialMetal = min( dialMetal, dialBar( tickAt, vec2( 0.0, ${glsl(DIAL.tickFrom)} ), vec2( 0.0, ${glsl(DIAL.tickTo)} ) ) - ${glsl(DIAL.tickHalf)} * ( 1.0 + ${glsl(DIAL.majorTick)} * major ) );
}
if ( dialR < ${glsl(inner)} ) dialMetal = min( dialMetal, min( abs( length( dialQ - vec2( 0.0, ${glsl(DIAL.petal)} ) ) - ${glsl(DIAL.petal)} ), abs( length( dialMirror - vec2( 0.0, ${glsl(DIAL.petal)} ) ) - ${glsl(DIAL.petal)} ) ) - ${glsl(DIAL.petalHalf)} );
float dialHandAt = min( dialHand( dialP, uDialHands.xy, ${glsl(DIAL.hourReach)} ), dialHand( dialP, uDialHands.zw, ${glsl(DIAL.minuteReach)} ) );
dialMetal = min( dialMetal, dialHandAt ) * uDialPlace.z;
float dialCourse = step( ${glsl(inner)}, dialR ) + step( ${glsl(middle)}, dialR ) + step( ${glsl(outer)}, dialR );
float dialCount = dialCourse > 2.5 ? ${glsl(DIAL.outerSlabs)} : ${glsl(DIAL.hours)};
float dialShift = dialCourse > 1.5 && dialCourse < 2.5 ? ${glsl(TURN / DIAL.outerSlabs)} : 0.0;
float dialSlab = floor( mod( ( dialTurn + dialShift ) / ${glsl(TURN)} * dialCount + dialCount, dialCount ) );
float dialJoint = dialCourse < 0.5 ? ${glsl(FAR)} : ( dialR * ${glsl(TURN / 2)} / dialCount - dialSpoke( dialTurn + dialShift, dialCount, dialR ) ) * uDialPlace.z;
vec2 dialSeed = vec2( dialSlab + 3.1, dialCourse * 7.3 + 1.7 );
float dialHash = groundHash( dialSeed );
float dialGrain = groundFbm( vGroundXZ * ${glsl(DIAL.chipScale)} + 5.1 );
float dialGone = dialCourse > 0.5 ? step( dialHash, uDialLost * mix( ${glsl(DIAL.lostInner)}, 1.0, ( dialCourse - 1.0 ) / ${glsl(DIAL.courses.length - 1)} ) ) : 0.0;
float dialEdge = min( ( 1.0 - dialR ) * uDialPlace.z, ${glsl(FAR)} ) - ${glsl(DIAL.chip * DIAL.edgeBreak)} * dialGrain;
float dialHold = smoothstep( 0.0, ${glsl(DIAL.edgeSoft)} + dialPixel, dialEdge ) * ( 1.0 - dialGone * smoothstep( ${glsl(DIAL.chip * DIAL.goneFrom)}, ${glsl(DIAL.chip * DIAL.goneTo)}, dialJoint + ( dialGrain - 0.5 ) * ${glsl(DIAL.chip * DIAL.goneBreak)} ) );
float dialWear = smoothstep( ${glsl(DIAL.wearFrom)}, ${glsl(DIAL.wearTo)}, groundFbm( vGroundXZ * ${glsl(DIAL.wearScale)} + 23.7 ) );
vec3 dialField = vec3( dialMetal, dialJoint, dialWear );
DialProfile dialSurface = dialProfile( dialField, dialPixel );
float dialInlay = dialSurface.inlay;
float dialEmpty = dialSurface.empty;
float dialGreen = smoothstep( ${glsl(DIAL.patinaFrom)}, ${glsl(DIAL.patinaTo)}, groundFbm( vGroundXZ * ${glsl(DIAL.patinaScale)} + 61.0 ) );
diffuseColor.rgb *= 1.0 + ( groundHash( dialSeed + 11.0 ) - 0.5 ) * ${glsl(DIAL.slabShade * 2)};
diffuseColor.rgb *= 1.0 - ${glsl(DIAL.seamDark)} * dialSurface.edge;
diffuseColor.rgb = mix( diffuseColor.rgb, diffuseColor.rgb * ${glsl(DIAL.emptyShade)}, dialEmpty );
diffuseColor.rgb = mix( diffuseColor.rgb, mix( uDialMetal, uDialPatina, dialGreen * ${glsl(DIAL.patina)} ) * ( ${glsl(DIAL.metalLow)} + ${glsl(DIAL.metalGrain)} * dialGrain ), dialInlay );
diffuseColor.a *= dialHold;
roughnessFactor = mix( roughnessFactor, ${glsl(DIAL.metalRough)} + ${glsl(DIAL.patinaRough)} * dialGreen, dialInlay );
roughnessFactor = mix( roughnessFactor, ${glsl(DIAL.emptyRough)}, dialEmpty );
`;
}

export function dialNormal(): string {
  return `
vec2 dialAcross = dFdx( vGroundXZ );
vec2 dialDown = dFdy( vGroundXZ );
float dialArea = dialAcross.x * dialDown.y - dialAcross.y * dialDown.x;
float dialRiseX = dialRise( dialField, dFdx( dialField ), dialPixel );
float dialRiseY = dialRise( dialField, dFdy( dialField ), dialPixel );
vec2 dialSlope = vec2( dialDown.y * dialRiseX - dialAcross.y * dialRiseY, dialAcross.x * dialRiseY - dialDown.x * dialRiseX ) / ( abs( dialArea ) < 1e-7 ? 1e-7 : dialArea );
dialSlope = clamp( dialSlope * ${glsl(DIAL.relief)}, ${glsl(-DIAL.reliefMost)}, ${glsl(DIAL.reliefMost)} ) * ( 1.0 - smoothstep( ${glsl(DIAL.detailFrom)}, ${glsl(DIAL.detailTo)}, dialPixel ) );
dialSlope += ( vec2( groundHash( dialSeed + 23.0 ), groundHash( dialSeed + 37.0 ) ) - 0.5 ) * ${glsl(DIAL.slabTilt * 2)};
normal = normalize( mix( normal, nonPerturbedNormal, dialInlay * ${glsl(DIAL.metalFlat)} ) - ( viewMatrix * vec4( dialSlope.x, 0.0, dialSlope.y, 0.0 ) ).xyz );
`;
}
