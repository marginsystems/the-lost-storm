export const FLAME_VERTEX: string = `
attribute vec2 blade;
varying vec2 vBlade;
varying vec3 vCut;
uniform float uDrain;
uniform float uFireTime;

void main() {
  vBlade = blade;
  vCut = position;
  float age = min(1.0, 1.0 - blade.x + uDrain);
  float roll = sin(dot(position.xz, vec2(4.1, 5.7)) + uFireTime * 4.0)
             * cos(dot(position.xz, vec2(-7.5, 3.6)) - uFireTime * 7.0);
  vec3 plume = position;
  plume.y += age * (0.06 + blade.y * (0.19 + 0.22 * roll)) + 0.12 * age * age;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(plume, 1.0);
}
`;

export const FLAME_FRAGMENT: string = `
varying vec2 vBlade;
varying vec3 vCut;
uniform float uHead;
uniform float uDrain;
uniform float uGlow;
uniform float uEdge;
uniform float uFireTime;
uniform vec3 uColor;

float ash(vec2 p) {
  vec3 a = fract(vec3(p.xyx) * vec3(0.1031, 0.11369, 0.13787));
  a += dot(a, a.yzx + 19.19);
  return fract((a.x + a.y) * a.z);
}
float eddy(vec2 p) {
  vec2 b = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(ash(b), ash(b + vec2(1.0, 0.0)), f.x),
             mix(ash(b + vec2(0.0, 1.0)), ash(b + vec2(1.0, 1.0)), f.x), f.y);
}
void main() {
  float age = clamp(uHead - vBlade.x + uDrain, 0.0, 1.0);
  float span = vBlade.y / uEdge;
  vec2 wind = vec2(0.68, -0.97) * uFireTime;
  vec2 p = vCut.xz * 4.7 + vCut.y * vec2(1.9, -1.1);
  float billow = eddy(p * 0.65 + wind) - 0.5;
  vec2 curls = p + vec2(1.84, -1.25) * billow + wind;
  float fine = 1.0 - smoothstep(0.14, 0.59, length(fwidth(curls)));
  float tear = eddy(curls * 2.45 - wind);
  float rip = 0.56 * eddy(curls) + 0.28 * tear + 0.16 * mix(0.5, eddy(curls * 5.0 + wind), fine) - 0.5;
  float curl = span + rip * (0.32 + age * 0.54) - billow * age * 0.35;
  float ridge = 0.76 + 0.09 * sin(age * 8.0 + billow * 4.2);
  float body = 1.0 - smoothstep(0.04, 0.47 - 0.19 * age, abs(curl - ridge));
  float vein = 1.0 - smoothstep(0.01, 0.1 + 0.12 * age, abs(curl - 0.46 - 0.19 * age));
  float fuel = (0.83 * body + 0.42 * vein) * (1.0 - age * 0.78) + rip * 1.95 + billow * 0.49;
  float feather = max(0.10, fwidth(fuel) * 0.8);
  float cover = smoothstep(0.43 - feather, 0.43 + feather, fuel);
  float heat = smoothstep(0.36, 1.24, fuel + (tear - 0.5) * 0.33);
  vec3 coal = vec3(0.73, 0.105, 0.012);
  vec3 amber = vec3(1.35, 0.53, 0.054);
  vec3 flame = mix(coal, amber, smoothstep(0.0, 0.62, heat));
  flame = mix(flame, vec3(1.65, 1.04, 0.28), smoothstep(0.57, 1.0, heat));
  flame *= 0.94 + 0.06 * uColor;
  float rim = smoothstep(0.08, 0.34, span) * (1.0 - smoothstep(1.0, 1.19, span));
  float glow = body * (1.0 - age) * 0.22;
  float flick = smoothstep(0.24, 0.64, tear) * (1.0 - smoothstep(0.12, 0.52, age));
  float width = max(0.025, fwidth(span) * 0.7);
  float edge = 1.0 - smoothstep(0.0, width, abs(curl - 0.96));
  float veil = rim * smoothstep(0.0, 0.021, age) * (1.0 - smoothstep(0.39, 0.98, age));
  float ignition = smoothstep(0.19, 0.87, span) * (1.0 - smoothstep(0.99, 1.04, span));
  ignition *= (1.0 - smoothstep(0.0, 0.125, age)) * (0.76 + rip);
  vec3 light = flame * cover * 0.84 + coal * glow + vec3(1.16, 0.51, 0.082) * edge * flick;
  light += vec3(1.31, 0.71, 0.145) * ignition;
  gl_FragColor = vec4(light, cover * 0.55) * veil * uGlow;
}
`;
