import { glsl } from './glsl.ts';

interface MemoryEdgeTuning {
  readonly falloff: number;
  readonly inward: number;
  readonly wide: number;
  readonly narrow: number;
  readonly wideDrift: number;
  readonly narrowDrift: number;
  readonly lean: number;
  readonly bend: number;
  readonly from: number;
  readonly to: number;
  readonly least: number;
}

export const MEMORY_EDGE: MemoryEdgeTuning = {
  falloff: 1.5,
  inward: 5,
  wide: 3,
  narrow: 7,
  wideDrift: 0.21,
  narrowDrift: 0.34,
  lean: 6,
  bend: 1.4,
  from: 0.25,
  to: 0.85,
  least: 0.08,
};

interface MemoryMarkTuning {
  readonly pulses: number;
  readonly pace: number;
  readonly thin: number;
  readonly arms: number;
  readonly turn: number;
  readonly lean: number;
  readonly bend: number;
  readonly from: number;
  readonly to: number;
  readonly calm: number;
}

export const MEMORY_MARK: MemoryMarkTuning = {
  pulses: 2.4,
  pace: 1.5,
  thin: 0.03,
  arms: 4,
  turn: 2.2,
  lean: 5,
  bend: 1.1,
  from: 0.3,
  to: 0.95,
  calm: 0.32,
};

export const DOME_VERTEX: string = [
  'varying vec3 vNormalView;',
  'varying vec3 vViewDir;',
  'varying float vHeight;',
  'varying float vAround;',
  'void main() {',
  '  vec4 view = modelViewMatrix * vec4(position, 1.0);',
  '  vNormalView = normalize(normalMatrix * normal);',
  '  vViewDir = normalize(-view.xyz);',
  '  vHeight = position.y;',
  '  vAround = atan(position.z, position.x);',
  '  gl_Position = projectionMatrix * view;',
  '}',
].join('\n');

export const DOME_FRAGMENT: string = [
  'uniform vec3 uTint;',
  'uniform float uStrength;',
  'uniform float uTime;',
  'uniform float uPress;',
  'uniform float uAngle;',
  'uniform float uPressGlow;',
  'uniform float uPressWidth;',
  'varying vec3 vNormalView;',
  'varying vec3 vViewDir;',
  'varying float vHeight;',
  'varying float vAround;',
  'void main() {',
  '  float facing = clamp(1.0 - abs(dot(normalize(vNormalView), normalize(vViewDir))), 0.0, 1.0);',
  '  float rim = pow(facing, 3.4);',
  '  float shimmer = 0.5 + 0.5 * sin(uTime * 2.1 + vAround * 5.0 + vHeight * 7.0);',
  '  float foot = smoothstep(0.0, 0.18, vHeight);',
  '  float gap = abs(mod(vAround - uAngle + 3.14159265, 6.2831853) - 3.14159265);',
  '  float side = exp(-(gap * gap) / max(uPressWidth, 0.001));',
  '  float low = 1.0 - smoothstep(0.0, 0.7, vHeight);',
  '  float push = uPress * side * low * (0.75 + 0.25 * sin(uTime * 9.0 - vHeight * 18.0)) * uPressGlow;',
  '  float alpha = max((rim * (0.75 + 0.25 * shimmer) + 0.02) * foot * uStrength + push * foot, 0.0);',
  '  gl_FragColor = vec4(uTint * alpha, alpha);',
  '}',
].join('\n');

export const FLOOR_VERTEX: string = ['varying vec2 vPlane;', 'void main() {', '  vPlane = position.xy;', '  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);', '}'].join('\n');

export const FLOOR_FRAGMENT: string = [
  'uniform vec3 uTint;',
  'uniform float uStrength;',
  'uniform float uTime;',
  'uniform float uMark;',
  'uniform float uPress;',
  'uniform float uAngle;',
  'uniform float uPressGlow;',
  'uniform float uPressWidth;',
  'uniform float uRadius;',
  'uniform float uShell;',
  'uniform vec2 uHero;',
  'uniform float uInside;',
  'uniform float uClearFrom;',
  'uniform float uClearTo;',
  'varying vec2 vPlane;',
  'void main() {',
  '  float d = length(vPlane);',
  '  float depth = (1.0 - d) * uRadius;',
  '  float shellOff = (depth - uShell) / max(uShell, 0.001);',
  '  float clear = smoothstep(uClearFrom, uClearTo, length(vPlane - uHero) * uRadius);',
  `  float feathered = shellOff > 0.0 ? shellOff / ${glsl(MEMORY_EDGE.inward)} : shellOff;`,
  '  float around = atan(vPlane.y, vPlane.x);',
  `  float broad = sin(around * ${glsl(MEMORY_EDGE.wide)} + uTime * ${glsl(MEMORY_EDGE.wideDrift)} + d * ${glsl(MEMORY_EDGE.lean)});`,
  `  float fine = sin(around * ${glsl(MEMORY_EDGE.narrow)} - uTime * ${glsl(MEMORY_EDGE.narrowDrift)} + broad * ${glsl(MEMORY_EDGE.bend)});`,
  `  float mist = mix(${glsl(MEMORY_EDGE.least)}, 1.0, smoothstep(${glsl(MEMORY_EDGE.from)}, ${glsl(MEMORY_EDGE.to)}, (broad + fine + 2.0) * 0.25));`,
  `  float shore = exp(-(feathered * feathered) * ${glsl(MEMORY_EDGE.falloff)}) * smoothstep(0.0, uShell * 0.5, depth) * mix(1.0, clear, uInside);`,
  '  float edge = shore * mist;',
  '  float ripple = 0.5 + 0.5 * sin(d * 18.0 - uTime * 2.6);',
  `  float wave = abs(fract(d * ${glsl(MEMORY_MARK.pulses)} + uTime * ${glsl(MEMORY_MARK.pace)}) - 0.5);`,
  `  float arm = 0.5 + 0.5 * sin(around * ${glsl(MEMORY_MARK.arms)} + d * ${glsl(MEMORY_MARK.lean)} + uTime * ${glsl(MEMORY_MARK.turn)} + broad * ${glsl(MEMORY_MARK.bend)});`,
  `  float gather = exp(-(wave * wave) / ${glsl(MEMORY_MARK.thin)}) * smoothstep(${glsl(MEMORY_MARK.from)}, ${glsl(MEMORY_MARK.to)}, arm);`,
  `  float rings = uMark * gather * (1.0 - d) * smoothstep(0.0, ${glsl(MEMORY_MARK.calm)}, d) * (1.0 - smoothstep(0.85, 1.0, d));`,
  '  float gap = abs(mod(atan(-vPlane.y, vPlane.x) - uAngle + 3.14159265, 6.2831853) - 3.14159265);',
  '  float push = uPress * exp(-(gap * gap) / max(uPressWidth, 0.001)) * shore * uPressGlow;',
  '  float alpha = max(edge * (0.8 + 0.2 * ripple) * uStrength + rings + push, 0.0);',
  '  gl_FragColor = vec4(uTint * alpha, alpha);',
  '}',
].join('\n');
