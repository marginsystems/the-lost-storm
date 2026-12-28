import type { IUniform } from 'three';
import type { BoxGeometry } from 'three';
import { BackSide, Color, CustomBlending, Mesh, NormalBlending, OneFactor, OneMinusSrcAlphaFactor, ShaderMaterial } from 'three';
import type { Spring } from '../hud/character-spring.ts';
import { springTo, stepSpring } from '../hud/character-spring.ts';
import type { GroundDecalUniforms } from './ground-decal.ts';
import { groundDecalBox, groundDecalFragment, groundDecalUniforms, groundDecalVertex, layOnGround, liftOffGround, sharedGeometry } from './ground-decal.ts';

export const GROUND_LIGHT = {
  hourMarks: { count: 12, inset: 0.21, length: 0.48, quarter: 0.34, halfWidth: 0.085, feather: 0.075, unlit: 0.65, lit: 3.3 },
  reachWidths: 3.2,
  minWidth: 0.12,
  fineWidth: 0.05,
  outlineScale: 1.5,
  outlineSpeed: 0.18,
  insideScale: 0.55,
  insideSpeed: 0.22,
  insideDepth: 0.55,
  wobbleBoost: 1.8,
  meanderScale: 0.45,
  meanderSpeed: 0.12,
  meanderShare: 0.8,
  innerSpread: 2.2,
  outerSpread: 0.85,
  bandBreakScale: 2.2,
  bandBreakSpeed: 0.15,
  bandBreakDepth: 0.8,
  laneBreakScale: 0.45,
  clock: { spacing: 0.74, tick: 0.052, minor: 0.38, slope: 0.34, width: 0.62, dash: 0.12, ember: 1.76, warm: 0.21, wire: 0.074, drift: 0.11 },
  notches: { count: 30, split: 0.125, depth: 0.38, width: 0.032, chipScale: 6.4, feather: 0.045 },
  cover: 0.45,
  laneSoftening: 0.6,
  peak: 0.95,
  height: 0.06,
  order: 5,
  shadeOrder: 3,
  flareRise: 0.14,
  holdRise: 0.18,
  holdFall: 0.3,
  hollowFloor: 0.3,
  fillEdge: 1.5,
  endWidth: 0.35,
  boxSlack: 0.02,
  fractures: { spokes: 12, split: 0.35, width: 0.021, reach: 0.96, edge: 0.64, hot: 0.38 },
} as const;

function smooth(t: number): number {
  const clamped: number = Math.min(1, Math.max(0, t));
  return clamped * clamped * (3 - 2 * clamped);
}

export function flare(t: number): number {
  return smooth(t / GROUND_LIGHT.flareRise) * (1 - smooth(t));
}

export function held(t: number): number {
  return smooth(t / GROUND_LIGHT.holdRise) * (1 - smooth((t - (1 - GROUND_LIGHT.holdFall)) / GROUND_LIGHT.holdFall));
}

export function spread(t: number): number {
  return 1 - (1 - t) * (1 - t) * (1 - t);
}

export type GroundLightForm =
  | { readonly kind: 'round'; readonly radius: number; readonly inner: number; readonly arc: number }
  | { readonly kind: 'lane'; readonly halfWidth: number; readonly start: number; readonly length: number };

export const GROUND_TONES = ['light', 'shade'] as const;

export type GroundTone = (typeof GROUND_TONES)[number];

export interface GroundLightLook {
  readonly fill: number;
  readonly band: number;
  readonly width: number;
  readonly wobble: number;
  readonly hollow?: number;
  readonly grain?: number;
  readonly taper?: number;
  readonly arms?: number;
  readonly pitch?: number;
  readonly point?: number;
  readonly fine?: boolean;
  readonly seed?: number;
  readonly fractures?: number;
}

export interface GroundLight {
  readonly mesh: Mesh<BoxGeometry, ShaderMaterial>;
  show(strength: number): void;
  front(share: number): void;
  tint(color: Color): void;
  step(dt: number, time: number): void;
  setNow(strength: number): void;
  pose(strength: number, time: number): void;
  readonly strength: number;
  dispose(): void;
}

interface GroundUniforms extends GroundDecalUniforms {
  readonly uColor: IUniform<Color>;
  readonly uStrength: IUniform<number>;
  readonly uTime: IUniform<number>;
  readonly uSeed: IUniform<number>;
  readonly uExtent: IUniform<number>;
  readonly uRadius: IUniform<number>;
  readonly uInner: IUniform<number>;
  readonly uArc: IUniform<number>;
  readonly uLane: IUniform<number>;
  readonly uLaneSpan: IUniform<number>;
  readonly uLaneStart: IUniform<number>;
  readonly uClock: IUniform<number>;
  readonly uNotches: IUniform<number>;
  readonly uFill: IUniform<number>;
  readonly uBand: IUniform<number>;
  readonly uWidth: IUniform<number>;
  readonly uWobble: IUniform<number>;
  readonly uFront: IUniform<number>;
  readonly uShade: IUniform<number>;
  readonly uHollow: IUniform<number>;
  readonly uGrain: IUniform<number>;
  readonly uTaper: IUniform<number>;
  readonly uArms: IUniform<number>;
  readonly uPitch: IUniform<number>;
  readonly uPoint: IUniform<number>;
  readonly uFractures: IUniform<number>;
}

const glsl = (value: number): string => value.toFixed(4);

const SWAY: number = (0.5 + 0.5 * GROUND_LIGHT.meanderShare) * GROUND_LIGHT.wobbleBoost;

const LIT_BOX: readonly string[] = [
  'uniform float uStrength;',
  'uniform float uExtent;',
  'uniform float uRadius;',
  'uniform float uFront;',
  'uniform float uWidth;',
  'uniform float uWobble;',
  'uniform float uFill;',
  'uniform float uBand;',
  'uniform float uLane;',
  'uniform float uLaneSpan;',
  'uniform float uLaneStart;',
  'uniform float uArc;',
  'uniform float uPitch;',
  'float litReach() {',
  '  float w = max(uWidth, 0.001);',
  '  float reach = uRadius * mix(uFront, 1.0, uLane) * (1.0 + abs(uPitch) * uArc * 0.5);',
  `  float edge = max(uFill > 0.0 ? w * mix(${glsl(GROUND_LIGHT.fillEdge)}, 1.0, uLane) : 0.0, uBand > 0.0 ? w * ${glsl(GROUND_LIGHT.reachWidths)} : 0.0);`,
  '#ifdef HOUR_MARKS',
  '  reach = max(reach, uRadius);',
  '#endif',
  `  return reach + edge + uWobble * ${glsl(SWAY)} + ${glsl(GROUND_LIGHT.boxSlack)};`,
  '}',
  'vec4 decalBox() {',
  '  if (uStrength <= 0.0) return vec4(0.0);',
  '  float side = min(litReach(), uExtent);',
  '  float w = max(uWidth, 0.001);',
  `  float sway = uWobble * ${glsl(GROUND_LIGHT.laneSoftening * 0.5)} + ${glsl(GROUND_LIGHT.boxSlack)};`,
  '  float near = max(uLaneStart - w - sway, -uExtent);',
  `  float far = min(uLaneStart + uLaneSpan * uFront + w * ${glsl(GROUND_LIGHT.fillEdge)} + sway, uExtent);`,
  '  return (uLane > 0.5 ? vec4(-side, near, side, max(near, far)) : vec4(-side, -side, side, side)) / (2.0 * uExtent);',
  '}',
];

export const GROUND_LIGHT_VERTEX: string = groundDecalVertex(LIT_BOX);

const DECAL_BOX: BoxGeometry = sharedGeometry(groundDecalBox(0.5));

const NOTCHED_BAND: readonly string[] = [
  '  float groove = 0.0;',
  '  if (uNotches > 0.0) {',
  '#ifdef STUDIO_FLOOR',
  '    vec2 stone = vSpot;',
  '#else',
  '    vec2 stone = vDecalCentre + vDecalAxes.xy * local.x + vDecalAxes.zw * local.y;',
  '#endif',
  `    float grain = groundNoise(stone * ${glsl(GROUND_LIGHT.notches.chipScale)});`,
  `    float feather = min(${glsl(GROUND_LIGHT.notches.feather)}, fwidth(r) * 0.6) + w * 0.19;`,
  '    float chip = (grain - 0.5) * w * 0.72;',
  '    float seam = soft(w * 0.34, feather, abs(off + chip));',
  '    float wear = smoothstep(0.16, 0.76, mix(grain, broken, 0.55));',
  '    if (uFill > 0.0) {',
  `      float spacing = ${glsl(Math.PI * 2 / GROUND_LIGHT.notches.count)};`,
  '      float hand = around / spacing;',
  '      float offset = abs(hand - floor(hand + 0.5));',
  `      float split = (uNotches - 1.0) * ${glsl(GROUND_LIGHT.notches.split)};`,
  `      float depth = ${glsl(GROUND_LIGHT.notches.depth)} * mix(0.46, 1.0, broken) / sqrt(uNotches);`,
  '      float inset = -off - chip;',
  '      float cut = abs((offset - split) * spacing * r + chip + wobble);',
  `      float tooth = soft(${glsl(GROUND_LIGHT.notches.width)}, feather, cut) * soft(depth, w, inset) * smoothstep(-w, w, inset);`,
  '      float side = uArc < 6.28 ? soft(w * 0.44, feather, abs((uArc * 0.5 - angle) * r - chip)) * roundFill : 0.0;',
  '      side *= smoothstep(0.12, 0.6, r / max(reach, w));',
  '      groove = sector * roundBand * (1.0 - seam) * (0.64 + 0.44 * wear) * uStrength * floorShare;',
  '      band = sector * (roundBand * 0.34 + (seam * 1.23 + tooth * 1.42 + side * 0.74) * mix(0.42, 1.34, wear));',
  '    } else {',
  '      band = sector * (roundBand * 0.18 + seam * mix(0.47, 1.55, wear));',
  '    }',
  '  }',
];

export const GROUND_LIGHT_FRAGMENT: string = [
  'uniform vec3 uColor;',
  'uniform float uTime;',
  'uniform float uSeed;',
  'uniform float uInner;',
  'uniform float uShade;',
  'uniform float uHollow;',
  'uniform float uGrain;',
  'uniform float uTaper;',
  'uniform float uArms;',
  'uniform float uPoint;',
  'uniform float uFractures;',
  'uniform float uClock;',
  'uniform float uNotches;',
  ...groundDecalFragment(LIT_BOX),
  'float groundHash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }',
  'float groundNoise(vec2 p) { vec2 i = floor(p); vec2 f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);',
  '  return mix(mix(groundHash(i), groundHash(i + vec2(1.0, 0.0)), u.x), mix(groundHash(i + vec2(0.0, 1.0)), groundHash(i + vec2(1.0, 1.0)), u.x), u.y); }',
  'float groundFbm(vec2 p) { return groundNoise(p) * 0.55 + groundNoise(p * 2.07 + 17.3) * 0.3 + groundNoise(p * 4.13 + 41.9) * 0.15; }',
  'float soft(float edge, float width, float x) { return 1.0 - smoothstep(edge - width, edge + width, x); }',
  'void main() {',
  '  vec2 local;',
  '  vec3 p;',
  '  vec2 rel;',
  '  vec3 facing;',
  '  decalSurface(local, p, rel, facing);',
  '  vec2 vSpot = local * 2.0 * uExtent;',
  '  float r = length(vSpot);',
  '  if (uLane <= 0.5 && r > litReach()) discard;',
  '  float w = max(uWidth, 0.001);',
  '  float around = atan(vSpot.x, vSpot.y);',
  `  float slice = ${glsl(Math.PI * 2)} / max(uArms, 1.0);`,
  '  float turned = uArms > 1.0 ? mod(around + slice * 0.5, slice) - slice * 0.5 : around;',
  '  float angle = abs(turned);',
  '  float ends = uTaper > 0.0 ? 1.0 - smoothstep(1.0 - uTaper, 1.0, angle / max(uArc * 0.5, 0.001)) : 1.0;',
  '  float sector = uArc >= 6.28 ? 1.0 : soft(uArc * 0.5, w / max(r, w), angle) * ends;',
  '#ifndef HOUR_MARKS',
  '  if (uLane == 0.0 && sector == 0.0) discard;',
  '#endif',
  '  float floorShare = floorShareAt(p, rel, facing);',
  '  if (floorShare <= 0.0) discard;',
  '  vec2 scaled = vSpot / max(uRadius, 0.5);',
  `  float outline = (uWobble > 0.0 || uFractures > 0.0) ? groundFbm(scaled * ${glsl(GROUND_LIGHT.outlineScale)} + vec2(uSeed, uTime * ${glsl(GROUND_LIGHT.outlineSpeed)})) - 0.5 : 0.0;`,
  `  float inside = uGrain == 0.0 ? 0.0 : groundFbm(vSpot * ${glsl(GROUND_LIGHT.insideScale)} + vec2(uSeed * 1.7 + uTime * ${glsl(GROUND_LIGHT.insideSpeed)}, -uTime * ${glsl(GROUND_LIGHT.insideSpeed * 0.6)}));`,
  '  float reach = uRadius * uFront * (1.0 + uPitch * turned - uPoint * abs(turned));',
  `  float meander = uWobble > 0.0 ? groundFbm(vSpot * ${glsl(GROUND_LIGHT.meanderScale)} + vec2(uSeed * 0.7, uTime * ${glsl(GROUND_LIGHT.meanderSpeed)})) - 0.5 : 0.0;`,
  `  float wobble = (outline + meander * ${glsl(GROUND_LIGHT.meanderShare)}) * uWobble * ${glsl(GROUND_LIGHT.wobbleBoost)};`,
  '  float at = r + wobble;',
  '  float across = abs(vSpot.x) + wobble;',
  `  float along = vSpot.y + outline * uWobble * ${glsl(GROUND_LIGHT.laneSoftening)};`,
  `  float roundFill = soft(reach, w * ${glsl(GROUND_LIGHT.fillEdge)}, at) * (1.0 - soft(uInner, w, at));`,
  '  float off = at - reach;',
  `  float spreadW = w * (off < 0.0 ? ${glsl(GROUND_LIGHT.innerSpread)} : ${glsl(GROUND_LIGHT.outerSpread)}) * mix(${glsl(GROUND_LIGHT.endWidth)}, 1.0, ends);`,
  '  float roundBand = exp(-(off * off) / (spreadW * spreadW));',
  '  float laneSide = soft(uRadius, w, across);',
  `  float laneEnds = (1.0 - soft(uLaneStart, w, along)) * soft(uLaneStart + uLaneSpan * uFront, w * ${glsl(GROUND_LIGHT.fillEdge)}, along);`,
  '  float laneFill = laneSide * laneEnds;',
  '  float laneBand = exp(-((across - uRadius) * (across - uRadius)) / (w * w)) * laneEnds;',
  `  float centre = mix(1.0, ${glsl(GROUND_LIGHT.hollowFloor)} + ${glsl(1 - GROUND_LIGHT.hollowFloor)} * smoothstep(0.0, max(reach, 0.001), at), uHollow * (1.0 - uLane));`,
  '  float fill = mix(roundFill * sector, laneFill, uLane) * centre;',
  `  vec2 breakAt = mix(scaled * ${glsl(GROUND_LIGHT.bandBreakScale)}, vec2(vSpot.y * ${glsl(GROUND_LIGHT.laneBreakScale)}, uSeed), uLane);`,
  `  float broken = uBand > 0.0 ? smoothstep(0.2, 0.8, groundFbm(breakAt + vec2(uSeed * 0.3, uTime * ${glsl(GROUND_LIGHT.bandBreakSpeed)}))) : 0.0;`,
  `  float band = mix(roundBand * sector, laneBand, uLane) * mix(1.0, broken * 1.5, ${glsl(GROUND_LIGHT.bandBreakDepth)});`,
  ...NOTCHED_BAND,
  '#ifdef HOUR_MARKS',
  `  float hours = ${glsl(GROUND_LIGHT.hourMarks.count)};`,
  `  float spacing = ${glsl(Math.PI * 2)} / hours;`,
  '  float hand = atan(-vSpot.x, -vSpot.y) / spacing;',
  '  float mark = floor(hand + 0.5);',
  '  float quarter = 1.0 - step(0.5, mod(mark, hours * 0.25));',
  `  float tip = uRadius - ${glsl(GROUND_LIGHT.hourMarks.inset)};`,
  `  float root = tip - ${glsl(GROUND_LIGHT.hourMarks.length)} - quarter * ${glsl(GROUND_LIGHT.hourMarks.quarter)};`,
  `  float feather = ${glsl(GROUND_LIGHT.hourMarks.feather)};`,
  `  float stroke = soft(${glsl(GROUND_LIGHT.hourMarks.halfWidth)}, feather, abs(hand - mark) * spacing * r);`,
  '  stroke *= soft(tip, feather, at) * (1.0 - soft(root, feather, at));',
  '  float hour = mod(mark - 1.0, hours) + 1.0;',
  '  float elapsed = smoothstep(hour - 1.0, hour, uFront * hours);',
  `  band += stroke * mix(${glsl(GROUND_LIGHT.hourMarks.unlit)}, ${glsl(GROUND_LIGHT.hourMarks.lit)}, elapsed);`,
  '#endif',
  '  float life = 1.0 - uGrain * inside;',
  '  float glow = max((fill * uFill + band * uBand) * life * uStrength * floorShare, 0.0);',
  '  if (glow <= 0.001 && uFractures <= 0.0) discard;',
  '  vec3 lit = uColor * glow;',
  '  if (uClock >= 0.0) {',
  '    float laneDepth = clamp((along - uLaneStart) / max(uLaneSpan, w), 0.0, 1.0);',
  `    float teeth = (along - uLaneStart + abs(vSpot.x) * ${glsl(GROUND_LIGHT.clock.slope)}) / ${glsl(GROUND_LIGHT.clock.spacing)};`,
  '    float cut = abs(fract(teeth) - 0.5);',
  '    float major = 1.0 - step(0.5, mod(floor(teeth), 3.0));',
  `    float stroke = ${glsl(GROUND_LIGHT.clock.tick)} + min(0.05, fwidth(teeth) * 0.5);`,
  `    float reachIn = uRadius * (${glsl(GROUND_LIGHT.clock.width)} - 0.27 * major);`,
  '    float graduation = soft(stroke, stroke, cut) * smoothstep(reachIn - w, reachIn + w, across);',
  `    graduation *= mix(${glsl(GROUND_LIGHT.clock.minor)}, 1.0, major);`,
  `    float pulse = 1.0 - smoothstep(0.0, ${glsl(GROUND_LIGHT.clock.dash)}, abs(laneDepth - uClock));`,
  `    float wire = soft(0.0, ${glsl(GROUND_LIGHT.clock.wire)}, abs(vSpot.x + meander * ${glsl(GROUND_LIGHT.clock.drift)}));`,
  '    float temper = mix(0.47, 1.0, smoothstep(0.04, 0.44, cut));',
  '    float body = mix(0.73, 1.0, smoothstep(0.26, 0.86, across / max(uRadius, w)));',
  '    glow *= mix(body, temper, smoothstep(uRadius - w, uRadius + w, across));',
  `    float bright = (graduation + wire * (0.42 + pulse)) * laneFill * (0.58 + 0.42 * life) * uStrength * floorShare * ${glsl(GROUND_LIGHT.clock.ember)};`,
  `    lit = uColor * glow + mix(uColor, vec3(1.0, 0.59, 0.13), ${glsl(GROUND_LIGHT.clock.warm)} + pulse * 0.38) * bright;`,
  '    glow += bright;',
  '  }',
  '  if (uFractures > 0.0) {',
  '    float fracture;',
  '    if (uLane > 0.5) {',
  '      float brokenLine = abs(vSpot.x + outline * uRadius);',
  '      float glint = 1.0 - smoothstep(0.0, uRadius * 0.54, brokenLine);',
  '      fracture = glint * laneFill * smoothstep(0.36, 0.85, groundNoise(vSpot * vec2(3.0, 13.0) + uSeed));',
  '    } else {',
  '      float ratio = r / max(reach, 0.001);',
  `      float hand = (around + uSeed) * ${glsl(GROUND_LIGHT.fractures.spokes / (2 * Math.PI))};`,
  '      float chips = groundNoise(vSpot * 7.0 + uSeed) - 0.5;',
  '      float shift = outline * 0.42 + chips * 0.12;',
  '      float spoke = abs(fract(hand + shift + 0.5) - 0.5);',
  `      float branch = abs(spoke - abs(ratio - ${glsl(GROUND_LIGHT.fractures.edge)}) * 0.89);`,
  `      float width = ${glsl(GROUND_LIGHT.fractures.width)} + min(0.07, 0.55 * fwidth(ratio));`,
  '      float spine = 1.0 - smoothstep(0.0, width, spoke * ratio);',
  '      float spur = (1.0 - smoothstep(0.0, width, branch * ratio)) * smoothstep(0.47, 0.77, ratio);',
  `      float lip = abs(ratio + shift * 0.28 - ${glsl(GROUND_LIGHT.fractures.reach)});`,
  '      float edge = (1.0 - smoothstep(0.0, width * 1.9, lip)) * smoothstep(0.08, 0.42, spoke);',
  '      float mask = smoothstep(0.19, 0.46, ratio) * (1.0 - smoothstep(0.91, 1.01, ratio));',
  `      fracture = (spine + spur * ${glsl(GROUND_LIGHT.fractures.split)} + edge) * mask * sector * smoothstep(0.16, 0.7, inside + chips * 0.48);`,
  '    }',
  '    float heat = fracture * uFractures * floorShare * uStrength;',
  `    lit += mix(uColor, vec3(1.0), ${glsl(GROUND_LIGHT.fractures.hot)}) * heat;`,
  '    glow += heat;',
  '  }',
  `  lit /= max(1.0, max(lit.r, max(lit.g, lit.b)) / ${glsl(GROUND_LIGHT.peak)});`,
  `  gl_FragColor = uShade > 0.5 ? vec4(uColor, clamp(glow, 0.0, 1.0)) : vec4(lit, clamp(glow * ${glsl(GROUND_LIGHT.cover)} + groove, 0.0, 1.0));`,
  '}',
].join('\n');

function widthOf(look: GroundLightLook): number {
  return Math.max(look.width, look.fine === true ? GROUND_LIGHT.fineWidth : GROUND_LIGHT.minWidth);
}

export function groundLightExtent(form: GroundLightForm, look: GroundLightLook): number {
  const margin: number = widthOf(look) * GROUND_LIGHT.reachWidths + look.wobble * GROUND_LIGHT.wobbleBoost;
  const reach: number = form.kind === 'round' ? form.radius * (1 + Math.abs(look.pitch ?? 0) * form.arc * 0.5) : Math.max(form.halfWidth, Math.abs(form.start), form.start + form.length);
  return reach + margin;
}

export function groundLightMaterial(color: Color, form: GroundLightForm, look: GroundLightLook, tone: GroundTone): ShaderMaterial {
  const lane: boolean = form.kind === 'lane';
  const uniforms: GroundUniforms = {
    ...groundDecalUniforms(0.5),
    uColor: { value: color.clone() },
    uStrength: { value: 0 },
    uTime: { value: 0 },
    uSeed: { value: look.seed ?? Math.random() * 40 },
    uExtent: { value: groundLightExtent(form, look) },
    uRadius: { value: form.kind === 'round' ? form.radius : form.halfWidth },
    uInner: { value: form.kind === 'round' ? form.inner : 0 },
    uArc: { value: form.kind === 'round' ? form.arc : Math.PI * 2 },
    uLane: { value: lane ? 1 : 0 },
    uLaneSpan: { value: form.kind === 'lane' ? form.length : 0 },
    uLaneStart: { value: form.kind === 'lane' ? form.start : 0 },
    uClock: { value: -1 },
    uNotches: { value: 0 },
    uFill: { value: look.fill },
    uBand: { value: look.band },
    uWidth: { value: widthOf(look) },
    uWobble: { value: look.wobble },
    uFront: { value: 1 },
    uShade: { value: tone === 'shade' ? 1 : 0 },
    uHollow: { value: look.hollow ?? 0 },
    uGrain: { value: look.grain ?? GROUND_LIGHT.insideDepth },
    uTaper: { value: look.taper ?? 0 },
    uArms: { value: look.arms ?? 1 },
    uPitch: { value: look.pitch ?? 0 },
    uPoint: { value: look.point ?? 0 },
    uFractures: { value: look.fractures ?? 0 },
  };
  return new ShaderMaterial({ uniforms, vertexShader: GROUND_LIGHT_VERTEX, fragmentShader: GROUND_LIGHT_FRAGMENT, transparent: true, depthWrite: false, blending: tone === 'shade' ? NormalBlending : CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor, side: BackSide, depthTest: false, forceSinglePass: true });
}

function setUniform(material: ShaderMaterial, name: string, value: number): void {
  const uniform: IUniform<unknown> | undefined = material.uniforms[name];
  if (uniform !== undefined) uniform.value = value;
}

export function markHours(light: GroundLight): void {
  light.mesh.material.defines['HOUR_MARKS'] = 1;
}

export function createGroundLight(color: Color, form: GroundLightForm, look: GroundLightLook, tone: GroundTone = 'light'): GroundLight {
  const material: ShaderMaterial = groundLightMaterial(color, form, look, tone);
  const mesh: Mesh<BoxGeometry, ShaderMaterial> = new Mesh(DECAL_BOX, material);
  mesh.rotation.x = -Math.PI / 2;
  mesh.scale.setScalar(groundLightExtent(form, look) * 2);
  mesh.renderOrder = tone === 'shade' ? GROUND_LIGHT.shadeOrder : GROUND_LIGHT.order;
  layOnGround(mesh);
  const level: Spring = { value: 0, velocity: 0, target: 0 };
  return {
    mesh,
    get strength(): number {
      return level.value;
    },
    show(strength: number): void {
      springTo(level, strength);
    },
    setNow(strength: number): void {
      level.value = strength;
      level.target = strength;
      level.velocity = 0;
      setUniform(material, 'uStrength', strength);
    },
    pose(strength: number, time: number): void {
      setUniform(material, 'uStrength', Math.max(0, strength));
      setUniform(material, 'uTime', time);
    },
    front(share: number): void {
      setUniform(material, 'uFront', share);
    },
    tint(next: Color): void {
      const uniform: IUniform<unknown> | undefined = material.uniforms['uColor'];
      if (uniform !== undefined && uniform.value instanceof Color) uniform.value.copy(next);
    },
    step(dt: number, time: number): void {
      stepSpring(level, dt);
      setUniform(material, 'uStrength', Math.max(0, level.value));
      setUniform(material, 'uTime', time);
    },
    dispose(): void {
      liftOffGround(mesh);
      material.dispose();
      mesh.removeFromParent();
    },
  };
}
