import { ShaderChunk } from 'three';
import { CAUSEWAY_LIMIT } from '../../sim/content/causeways.ts';
import { SHAFT } from './causeway.ts';
import { FACE_LIGHT } from './face-light.ts';
import { glsl } from './glsl.ts';
import { HERO_GLINT } from './hero-glint.ts';

export const SHAFT_HEAD: string = `
float shaftVisibility = 1.0;
uniform vec3 uShaft;
uniform float uRelief;
uniform int uShaftCount;
uniform vec4 uShaftPool[ ${CAUSEWAY_LIMIT.shafts} ];
`;

const SHADOW = `
#if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0 && UNROLLED_LOOP_INDEX == 0
shaftVisibility = clamp(dot(directLight.color, vec3(1.)) / max(0.0001, dot(directionalLight.color, vec3(1.))), 0., 1.);
#endif
`;

export function shadowShafts(source: string): string {
  if (!source.includes(SHAFT_HEAD) || source.includes(SHADOW)) return source;
  const lit: string = source.replace('#include <lights_fragment_begin>', ShaderChunk.lights_fragment_begin);
  const sun: number = lit.indexOf(FACE_LIGHT.read);
  if (sun < 0) return source;
  const end: number = lit.indexOf('#pragma unroll_loop_end', sun);
  const at: number = lit.indexOf(HERO_GLINT.lit, sun);
  if (at < 0 || at >= end) return source;
  return lit.slice(0, at) + SHADOW + lit.slice(at);
}

function shaftSight(actor: boolean): string {
  return `
float gapRay = 0.;
float gapSoft = 0.;${actor ? '\nfloat gapHold = 0.;' : ''}
if (uShaftCount > 0) {
  vec3 gapPoint = ${actor ? 'zoneLightWorld' : 'landPoint'};
  vec3 gapSurface = ${actor ? 'inverseTransformDirection(normal, viewMatrix)' : 'landNormal'};
  vec2 gapAt = gapPoint.xz - gapPoint.y * vec2(${glsl(SHAFT.leanX)}, ${glsl(SHAFT.leanZ)});
  float gapOpen = 0.;
  float gapDiffuse = 0.;
  for (int i = 0; i < ${CAUSEWAY_LIMIT.shafts}; ++i) {
    if (i >= uShaftCount) break;
    vec4 hole = uShaftPool[i];
    vec2 gap = gapAt - hole.xy;
    float gapRadius = dot(gap, gap) * hole.z;
    float cloud = 1. - smoothstep(0.07, 1.16, gapRadius${actor ? '' : ' + (landBreak - 0.5) * 0.47'});
    gapOpen = max(gapOpen, hole.w * cloud);
    gapDiffuse = max(gapDiffuse, hole.w * (1. - smoothstep(0.03, 1.9, gapRadius)));
  }
  vec3 gapNormal = normalize(vec3(${glsl(SHAFT.leanX)}, 1., ${glsl(SHAFT.leanZ)}));
  float gapFacing = max(0., dot(gapSurface, gapNormal));
  gapRay = gapOpen * gapFacing${actor ? '' : ' * (0.84 + 0.32 * landGrain)'};
  gapSoft = 0.23 * gapDiffuse * (0.55 + 0.45 * max(0., gapSurface.y));${actor ? '\n  gapHold = 0.55 * inversesqrt(max(1., gapOpen));' : ''}
}
`;
}

function shaftLight(actor: boolean): string {
  return `
if (uShaftCount > 0) {
  gapRay *= 0.065 + 0.935 * shaftVisibility;
  vec3 gapLight = uShaft * uRelief${actor ? ' * gapHold' : ''};
  reflectedLight.directDiffuse += gapLight * (material.diffuseContribution + vec3(0.016)) * gapRay * 1.4;
  reflectedLight.indirectDiffuse += gapLight * material.diffuseContribution * gapSoft * (0.85 + 0.15 * shaftVisibility);
  reflectedLight.indirectSpecular *= 1. + gapLight * min(1., gapRay) * 0.95;
}
`;
}

export const SHAFT_SIGHT: string = shaftSight(false);
export const SHAFT_LIGHT: string = shaftLight(false);
export const MOVING_SHAFT_LIGHT: string = shaftSight(true) + shaftLight(true);

export const COURSE_HEAD: string = `
uniform int uRoadCount;
uniform vec4 uRoadSpan[ ${CAUSEWAY_LIMIT.lanes} ];
uniform vec4 uRoadDress[ ${CAUSEWAY_LIMIT.lanes} ];
uniform vec3 uRoadMetal;
`;

export const COURSE_FINISH: string = `
if (uRoadCount > 0) {
  float roadPixel = max(0.006, length(fwidth(landPoint.xz)) * 0.43);
  float roadEdge = -8.;
  float roadRun = 0.;
  float roadWidth = 0.;
  float roadSide = 0.;
  vec2 roadAxis = vec2(1., 0.);
  for (int i = 0; i < ${CAUSEWAY_LIMIT.lanes}; ++i) {
    if (i >= uRoadCount) break;
    vec4 span = uRoadSpan[i];
    vec4 cut = uRoadDress[i];
    vec2 delta = landPoint.xz - span.xy;
    vec2 axis = span.zw;
    vec2 side = vec2(-axis.y, axis.x);
    float run = dot(delta, axis);
    float turn = clamp(run, 0., cut.x) * cut.w;
    float path = dot(delta, side) - cut.z * sin(turn);
    float edge = min(min(run, cut.x - run), cut.y - abs(path));
    if (edge > roadEdge) {
      roadEdge = edge;
      roadRun = run;
      roadSide = path;
      roadWidth = cut.y;
      roadAxis = normalize(axis + side * cut.z * cut.w * cos(turn));
    }
  }
  if (roadEdge > -0.92) {
    float roadAcross = abs(roadSide);
    float nearEdge = roadWidth - roadAcross;
    float chip = landGrain - 0.5;
    float brine = groundNoise(landPoint.xz * 1.37 + 14.9);
    float scuff = groundNoise(landPoint.xz * 6.5 + 3.7);
    float fine = 1. - smoothstep(0.045, 0.13, roadPixel);
    float grit = (brine - 0.5) * 0.21 + chip * 0.1 + (scuff - 0.5) * 0.035;
    float edgeWear = smoothstep(-0.62, -0.08, roadEdge + 1.4 * grit) * landFlat;
    float hold = smoothstep(-0.02, 0.13 + roadPixel, roadEdge + grit) * landFlat;
    float sideCourse = 1. - step(0.39, nearEdge);
    float across = roadSide / (roadWidth - 0.39);
    float row = floor(across * 1.5 + 0.5);
    float course = roadRun + row * 0.37;
    float at = mix(course, roadRun, sideCourse);
    float cell = mix(1.48, 0.74, sideCourse);
    float seed = groundHash(vec2(row + sideCourse * 5., floor(at / cell)));
    float missing = (1. - smoothstep(0.12, 0.18, seed)) * (1. - smoothstep(0.2, 0.66, brine + chip));
    float slab = hold * (1. - missing);
    float transverse = abs(mod(at + cell * 0.5, cell) - cell * 0.5);
    float lengthwise = abs(abs(across) - 0.333) * (roadWidth - 0.39);
    float along = min(abs(nearEdge - 0.39), lengthwise);
    float edge = min(min(transverse, along), nearEdge) + 0.045 * chip;
    float groove = (1. - smoothstep(0.004, 0.034 + roadPixel, edge)) * fine;
    float dent = 1. - smoothstep(0., 0.084 + roadPixel, edge);
    float band = nearEdge - 0.23;
    float clasp = abs(mod(roadRun + 0.74, 1.48) - 0.74);
    float plate = abs(band) + clasp * 0.7 - 0.124;
    float track = min(abs(band) - 0.04, abs(band - 0.107) - 0.014);
    float line = min(track, plate) + 0.022 * chip;
    float brass = 1. - smoothstep(-roadPixel, 0.012 + roadPixel, line);
    float socket = 1. - smoothstep(0.014, 0.068 + roadPixel, line);
    float tarnish = smoothstep(0.51, 0.83, brine - 0.32 * chip);
    float stud = 1. - smoothstep(0.015, 0.039 + roadPixel, length(vec2(band, clasp)));
    float metal = brass * slab * (1. - smoothstep(0.13, 0.37, 0.39 - scuff + 0.13 * chip)) * (0.6 + 0.4 * fine);
    vec3 bronze = mix(uRoadMetal, vec3(0.067, 0.128, 0.124), tarnish);
    vec3 worn = diffuseColor.rgb * (0.52 + seed * 0.32) + vec3(0.017, 0.023, 0.027) * (0.5 + brine);
    worn *= 1. - min(0.92, groove * 0.76 + dent * 0.23 + socket * 0.62);
    diffuseColor.rgb *= 1. - edgeWear * (0.18 + 0.4 * brine);
    diffuseColor.rgb = mix(diffuseColor.rgb, worn, slab);
    diffuseColor.rgb = mix(diffuseColor.rgb, bronze * (0.52 + 0.78 * scuff + 0.9 * stud), metal);
    metalnessFactor = mix(metalnessFactor, 0.68, metal);
    roughnessFactor = mix(roughnessFactor, 0.38 + 0.29 * scuff, slab * (1. - dent) * 0.49);
    roughnessFactor = mix(roughnessFactor, 0.31 + 0.16 * tarnish + chip * 0.08, metal);
    float lip = (1. - smoothstep(0., roadPixel + 0.039, abs(track))) * sign(band) * metal;
    float bevel = sign(nearEdge - 0.39) * (1. - smoothstep(0., 0.087 + roadPixel, along));
    vec2 raised = vec2(-roadAxis.y, roadAxis.x) * sign(roadSide) * (0.3 * lip + 0.22 * bevel);
    vec3 offset = mat3(viewMatrix) * vec3(raised.x, 0., raised.y);
    normal = normalize(mix(normal, nonPerturbedNormal, 0.67 * metal) + offset * fine * slab);
  }
}
`;
