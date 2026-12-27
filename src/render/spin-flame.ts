export const FLAME_VERTEX: string = `
attribute vec2 blade;
varying vec2 vBlade;
varying vec3 vCut;
void main() {
  vBlade = blade;
  vCut = position;
  float age = 1.0 - vBlade.x;
  vCut.y += age * (0.11 + 0.13 * vBlade.y);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(vCut, 1.0);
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
  return mix(mix(ash(b), ash(b + vec2(1, 0)), f.x),
             mix(ash(b + vec2(0, 1)), ash(b + vec2(1, 1)), f.x), f.y);
}
void main() {
  float age = clamp(uHead - vBlade.x + uDrain, 0.0, 1.0);
  float span = vBlade.y / uEdge;
  vec2 p = vCut.xz * 4.65 + vCut.y * vec2(1.9, -1.1);
  vec2 wind = vec2(0.39, -0.57) * uFireTime;
  float billow = eddy(p * 0.63 + wind);
  vec2 curls = p + vec2(1.4, -1.05) * billow + wind;
  float fine = 1.0 - smoothstep(0.15, 0.65, length(fwidth(curls)));
  float rip = 0.59 * eddy(curls) + 0.29 * eddy(curls * 2.5 - wind) +
              0.12 * mix(0.5, eddy(curls * 5.0 + wind), fine);
  float peel = sin(age * 6.6 + billow * 4.0) * 0.09;
  float wave = span + (rip - 0.5) * (0.25 + age * 0.35) + age * peel;
  float outer = 1.0 - smoothstep(0.94, 1.14, wave);
  float inner = smoothstep(0.01 + age * 0.52, 0.44 + age * 0.39, wave);
  float rim = smoothstep(0.0, 0.14, span) * (1.0 - smoothstep(1.04, 1.19, span));
  float plume = inner * outer * (1.0 - age);
  float fuel = 0.89 * plume + (rip - 0.51) * 1.75 + 0.42 * (billow - 0.5);
  float feather = max(0.16, fwidth(fuel) * 0.87);
  float cover = smoothstep(0.39 - feather, 0.39 + feather, fuel);
  float sparks = smoothstep(0.49, 0.88, rip) * smoothstep(0.0, 0.6, plume);
  float heat = smoothstep(0.13, 1.13, fuel);
  vec3 coal = vec3(0.73, 0.16, 0.021);
  vec3 amber = vec3(1.41, 0.67, 0.12);
  vec3 flame = mix(coal, amber, smoothstep(0.03, 0.64, heat));
  flame = mix(flame, vec3(1.85, 1.27, 0.56), smoothstep(0.54, 1.0, heat));
  flame *= 0.94 + 0.06 * uColor;
  float pixel = max(0.014, fwidth(span) * 0.68);
  float edge = exp(-pow(abs(span - 0.97) / pixel, 2.0)) * (1.0 - smoothstep(0.0, 0.41, age));
  float blade = exp(-age * 19.0) * inner * outer;
  float veil = rim * (1.0 - smoothstep(0.32, 0.96, age)) * smoothstep(0.0, 0.036, 1.0 - vBlade.x + uDrain);
  vec3 light = flame * (cover * 0.85 + sparks * 0.39) + coal * plume * 0.2 + vec3(1.35, 0.83, 0.39) * (edge + blade * 0.52);
  gl_FragColor = vec4(light, cover * 0.53) * veil * uGlow;
}
`;
