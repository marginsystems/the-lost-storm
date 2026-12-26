import { glsl } from './glsl.ts';

export const LIGHT_SHAPE = {
  coreWidth: 0.034,
  sheathWidth: 0.12,
  haloWidth: 0.3,
  coreShare: 1.7,
  sheathShare: 0.5,
  strandShare: 0.95,
  haloShare: 0.09,
  coreWhite: 0.72,
  taper: 0.6,
  footSwell: 0.45,
  footSwellHeight: 0.28,
  footRise: 0.42,
  topFade: 1.7,
  sway: 0.045,
  swayRate: 0.5,
  strandGrain: 15,
  strandRate: 0.95,
  pulseRate: 1.5,
  motes: 7,
  moteThin: 2600,
  moteLong: 620,
  moteShare: 1.25,
  moteWhite: 0.14,
  moteDim: 0.4,
  moteBlink: 2.3,
  moteSpeed: 0.1,
  moteSpeedSpread: 0.1,
  moteSpread: 0.42,
  shadeFade: 1.4,
  poolSpread: 5.5,
  poolEdge: 0.5,
  poolDrift: 0.06,
  poolRagged: 0.55,
  poolGrain: 11,
  glintLong: 3.4,
  glintThin: 46,
  glintCross: 0.55,
  glintHeart: 70,
  glintRate: 0.42,
  glintWander: 0.24,
  glintLift: 0.24,
  glintForward: 0.7,
  glintWhite: 0.7,
  boltSegments: 9,
  boltSway: 0.42,
  boltFine: 0.22,
  boltPin: 0.2,
  boltRate: 0.8,
  boltWobble: 0.6,
  boltCore: 0.032,
  boltGlow: 0.11,
  boltGlowShare: 0.3,
  boltHaloShare: 0.07,
  boltHaloLow: 0.3,
  boltBurstChance: 0.45,
  boltBurstFor: 0.12,
  boltBurst: 1.0,
  boltHaloBurst: 0.15,
  boltQuiet: 0.15,
  boltSleeve: 0.16,
} as const;

const S = LIGHT_SHAPE;

const HASH: string = `float lightHash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}`;

const SHARED: string = `
uniform float uTime;
varying vec2 vUv;
varying vec3 vTint;
varying float vGlow;
varying float vShade;
varying float vSeed;
varying vec3 vSize;
${HASH}
float lightNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(lightHash(i), lightHash(i + vec2(1.0, 0.0)), u.x), mix(lightHash(i + vec2(0.0, 1.0)), lightHash(i + vec2(1.0, 1.0)), u.x), u.y);
}
`;

const ATTRIBUTES: string = `
attribute vec3 aTint;
attribute float aGlow;
attribute float aShade;
attribute float aSeed;
attribute vec3 aSize;
varying vec2 vUv;
varying vec3 vTint;
varying float vGlow;
varying float vShade;
varying float vSeed;
varying vec3 vSize;
`;

const PASS_ON: string = `
  vUv = uv;
  vTint = aTint;
  vGlow = aGlow;
  vShade = aShade;
  vSeed = aSeed;
  vSize = aSize;
`;

const FINISH: string = `
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
`;

const MOTES: string = `varying vec4 vMotes[${S.motes}];`;

const STANDING: string = `
  vec3 base = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
  vec3 toCamera = cameraPosition - base;
  vec2 facing = normalize(vec2(toCamera.x, toCamera.z) + vec2(0.0001, 0.0));
  vec3 right = vec3(facing.y, 0.0, -facing.x);
  vec3 world = base + right * position.x * aSize.x + vec3(0.0, (position.y + 0.5) * aSize.y, 0.0);
  gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
`;

export const STANDING_VERTEX: string = `
${ATTRIBUTES}
void main() {
${PASS_ON}
${STANDING}
}
`;

export const SHAFT_VERTEX: string = `
${ATTRIBUTES}
${HASH}
${MOTES}
uniform float uTime;
void main() {
${PASS_ON}
${STANDING}
  for (int i = 0; i < ${S.motes}; i++) {
    float fi = float(i);
    float speed = ${glsl(S.moteSpeed)} + ${glsl(S.moteSpeedSpread)} * lightHash(vec2(fi, aSeed));
    float rise = fract(lightHash(vec2(aSeed, fi * 1.3)) + uTime * speed);
    float side = (lightHash(vec2(fi * 2.1, aSeed + 3.0)) * 2.0 - 1.0) * ${glsl(S.moteSpread)} * (1.0 - 0.5 * rise) + 0.05 * sin(uTime * 1.1 + fi * 2.0);
    float size = 0.75 + 0.7 * lightHash(vec2(fi * 3.7, aSeed + 1.0));
    float blink = mix(${glsl(S.moteDim)}, 1.0, 0.5 + 0.5 * sin(uTime * ${glsl(S.moteBlink)} * (0.7 + size) + fi * 4.1));
    float alpha = blink * smoothstep(0.0, 0.14, rise) * (1.0 - smoothstep(0.4, 0.92, rise));
    vMotes[i] = vec4(side, rise * aSize.y, size * size, alpha);
  }
}
`;

export const FLOOR_VERTEX: string = `
${ATTRIBUTES}
void main() {
${PASS_ON}
  vec3 base = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
  vec3 world = base + vec3(position.x * aSize.x, 0.0, position.y * aSize.x);
  gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
}
`;

export const GLINT_VERTEX: string = `
${ATTRIBUTES}
varying float vTwinkle;
float glintHash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}
uniform float uTime;
void main() {
${PASS_ON}
  float clock = uTime * ${glsl(S.glintRate)} + aSeed * 13.0;
  float epoch = floor(clock);
  float phase = fract(clock);
  vTwinkle = smoothstep(0.0, 0.16, phase) * (1.0 - smoothstep(0.16, 0.62, phase));
  float steady = step(0.5, aSize.z);
  vec2 wander = (vec2(glintHash(vec2(epoch, aSeed)), glintHash(vec2(aSeed, epoch + 3.0))) * 2.0 - 1.0) * ${glsl(S.glintWander)} * (1.0 - steady);
  vec3 base = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz + vec3(wander.x, ${glsl(S.glintLift)}, wander.y);
  vec4 seen = viewMatrix * vec4(base, 1.0);
  seen.xy += position.xy * aSize.xy * mix(0.55 + 0.45 * vTwinkle, 1.0, steady * 0.5);
  seen.z += ${glsl(S.glintForward)};
  gl_Position = projectionMatrix * seen;
}
`;

export const SHAFT_FRAGMENT: string = `
${SHARED}
${MOTES}
float lineOf(float x, float width) {
  float k = x / width;
  return exp(-k * k);
}
void main() {
  float h = vUv.y;
  float y = h * vSize.y;
  float across = vUv.x * 2.0 - 1.0;
  float sway = (lightNoise(vec2(vSeed * 9.0, y * 0.6 - uTime * ${glsl(S.swayRate)})) - 0.5) * ${glsl(S.sway)} * smoothstep(0.0, 1.2, y);
  float x = across * 0.5 * vSize.x - sway;
  float swell = 1.0 + ${glsl(S.footSwell)} * exp(-y / ${glsl(S.footSwellHeight)});
  float slim = mix(1.0, ${glsl(S.taper)}, h) * swell;
  float core = lineOf(x, ${glsl(S.coreWidth)} * slim) * vSize.z;
  float sheath = lineOf(x, ${glsl(S.sheathWidth)} * slim);
  float halo = lineOf(x, ${glsl(S.haloWidth)});
  float edge = 1.0 - smoothstep(0.72, 1.0, abs(across));
  float strands = lightNoise(vec2(x * ${glsl(S.strandGrain)} / slim + vSeed * 17.0, y * 0.5 - uTime * ${glsl(S.strandRate)}));
  strands = smoothstep(0.35, 0.95, strands);
  float pulse = 0.72 + 0.56 * lightNoise(vec2(vSeed * 5.0, y * 1.1 - uTime * ${glsl(S.pulseRate)}));
  float foot = smoothstep(0.0, ${glsl(S.footRise)}, y);
  float fade = pow(1.0 - h, ${glsl(S.topFade)}) * foot;
  float motes = 0.0;
  vec2 point = vec2(across * 0.5 * vSize.x, y);
  for (int i = 0; i < ${S.motes}; i++) {
    vec4 mote = vMotes[i];
    vec2 d = point - mote.xy;
    motes += exp(-(d.x * d.x * ${glsl(S.moteThin)} + d.y * d.y * ${glsl(S.moteLong)}) / mote.z) * mote.w;
  }
  float body = sheath * (${glsl(S.sheathShare)} * max(vSize.z, 0.35) + ${glsl(S.strandShare)} * strands * max(vSize.z, 0.25)) + halo * ${glsl(S.haloShare)};
  vec3 hot = mix(vTint, vec3(1.0), ${glsl(S.coreWhite)});
  vec3 light = (vTint * body * pulse + hot * core * ${glsl(S.coreShare)} * pulse) * fade * edge + mix(vTint, vec3(1.0), ${glsl(S.moteWhite)}) * motes * ${glsl(S.moteShare)} * edge;
  float shade = halo * exp(-h * ${glsl(S.shadeFade)}) * fade * edge * vShade;
  gl_FragColor = vec4(light * vGlow, clamp(shade, 0.0, 1.0));
${FINISH}
}
`;

export const GLINT_FRAGMENT: string = `
${SHARED}
varying float vTwinkle;
float ray(vec2 p) {
  return exp(-abs(p.x) * ${glsl(S.glintLong)} - abs(p.y) * ${glsl(S.glintThin)} * (0.6 + abs(p.x)));
}
void main() {
  vec2 p = vUv * 2.0 - 1.0;
  float d = length(p);
  float star = ray(p) + ray(p.yx) * ${glsl(S.glintCross)} + exp(-d * d * ${glsl(S.glintHeart)});
  star *= 1.0 - smoothstep(0.55, 1.0, d);
  float beat = mix(vTwinkle, 0.75 + 0.25 * sin(uTime * 2.3 + vSeed * 9.0), step(0.5, vSize.z));
  gl_FragColor = vec4(mix(vTint, vec3(1.0), ${glsl(S.glintWhite)}) * star * beat * vGlow, 0.0);
${FINISH}
}
`;

export const POOL_FRAGMENT: string = `
${SHARED}
void main() {
  vec2 p = vUv * 2.0 - 1.0;
  float d = length(p);
  vec2 way = p / max(d, 0.001);
  float ragged = lightNoise(way * 1.9 + vec2(vSeed * 21.0, uTime * ${glsl(S.poolDrift)})) - 0.5;
  float reach = d * (1.0 + ragged * ${glsl(S.poolRagged)} * smoothstep(0.1, 0.7, d));
  float glow = exp(-reach * reach * ${glsl(S.poolSpread)}) * (1.0 - smoothstep(${glsl(S.poolEdge)}, 1.0, d));
  float grain = lightNoise(p * ${glsl(S.poolGrain)} * 0.5 + vSeed * 9.0) * 0.6 + lightNoise(p * ${glsl(S.poolGrain)} - vec2(uTime * ${glsl(S.poolDrift)}, vSeed * 4.0)) * 0.4;
  float light = glow * mix(0.45, 1.35, grain);
  gl_FragColor = vec4(vTint * light * vGlow, clamp(glow * vShade, 0.0, 1.0));
${FINISH}
}
`;

export const BOLT_FRAGMENT: string = `
${SHARED}
float boltOffset(float k, float epoch, float salt) {
  float pin = smoothstep(0.0, ${glsl(S.boltPin)}, k / ${glsl(S.boltSegments)});
  return (lightHash(vec2(k + salt, epoch + vSeed * 31.0)) * 2.0 - 1.0) * pin;
}
void main() {
  float across = vUv.x * 2.0 - 1.0;
  float h = vUv.y;
  float clock = uTime * ${glsl(S.boltRate)} + ${glsl(S.boltWobble)} * sin(uTime * 0.37 + vSeed * 6.28) + vSeed * 11.0;
  float epoch = floor(clock);
  float phase = fract(clock);
  float fy = h * ${glsl(S.boltSegments)};
  float k = floor(fy);
  float f = fract(fy);
  float a0 = boltOffset(k, epoch, 0.0) * ${glsl(S.boltSway)};
  float a1 = boltOffset(k + 1.0, epoch, 0.0) * ${glsl(S.boltSway)};
  float fineY = h * ${glsl(S.boltSegments * 3)};
  float kf = floor(fineY);
  float b0 = boltOffset(kf / 3.0, epoch, 7.0) * ${glsl(S.boltFine)};
  float b1 = boltOffset((kf + 1.0) / 3.0, epoch, 7.0) * ${glsl(S.boltFine)};
  float centre = mix(a0, a1, f) + mix(b0, b1, fract(fineY)) * ${glsl(S.boltSway)};
  float slope = (a1 - a0) * 0.5 * vSize.x / (vSize.y / ${glsl(S.boltSegments)});
  float d = abs((across - centre) * 0.5 * vSize.x) / sqrt(1.0 + slope * slope);
  float core = exp(-pow(d / ${glsl(S.boltCore)}, 2.0));
  float line = exp(-pow(d / ${glsl(S.boltGlow)}, 2.0)) * ${glsl(S.boltGlowShare)};
  float top = 1.0 - smoothstep(0.7, 1.0, h);
  float rim = (1.0 - across * across) * (1.0 - across * across) * top;
  float halo = exp(-(across * across * 4.0 + pow((h - ${glsl(S.boltHaloLow)}) / 0.4, 2.0))) * rim * ${glsl(S.boltHaloShare)};
  float foot = smoothstep(0.0, 0.04, h);
  float quiet = 1.0 - ${glsl(S.boltQuiet)} + ${glsl(S.boltQuiet)} * sin(uTime * 1.3 + vSeed * 5.0);
  float burst = step(${glsl(S.boltBurstChance)}, lightHash(vec2(epoch, vSeed))) * (1.0 - smoothstep(0.0, ${glsl(S.boltBurstFor)}, phase)) * ${glsl(S.boltBurst)};
  float light = (core * 1.6 + line) * (quiet + burst) * top * foot + halo * (0.8 + ${glsl(S.boltHaloBurst)} * burst);
  gl_FragColor = vec4(vTint * light * vGlow, clamp((exp(-pow(d / ${glsl(S.boltSleeve)}, 2.0)) * top * foot + halo * 6.0) * vShade, 0.0, 1.0));
${FINISH}
}
`;
