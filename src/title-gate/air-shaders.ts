import { GATE_HEAD, GATE_PAINT, GATE_SCENE } from './shaders.ts';

export const MIST_STREAM = { rate: 0.42, far: 0.62, octaves: 2.1, dawns: 0.7 } as const;
export const MIST_POUR = { edge: 0.5, reach: 0.85, roll: 0.32, wisp: 0.55, door: -0.08 } as const;
export const MIST_BANKS = { low: 0.12, high: 0.92, dark: 0.36, gain: 1.2 } as const;
const MIST_WHOLE: number = MIST_POUR.edge + MIST_POUR.reach + MIST_POUR.roll + MIST_POUR.wisp;

export const FLAME_VERTEX: string = `${GATE_HEAD}${GATE_SCENE}
in vec2 a_spot;
uniform vec2 u_post;
out vec2 v_spot;
void main() {
  vec3 world = vec3(u_post.x + (a_spot.x - 0.5) * 2.6, u_post.y, 0.6 + a_spot.y * 2.7);
  v_spot = a_spot;
  gl_Position = project(world);
}
`;

export const FLAME_FRAGMENT: string = `${GATE_HEAD}${GATE_SCENE}${GATE_PAINT}
in vec2 v_spot;
uniform vec2 u_post;
out vec4 o_colour;
void main() {
  float own = u_post.x * 0.13;
  vec2 at = vec2((v_spot.x - 0.5) * 3.467, v_spot.y * 1.543 - 0.434);
  float rise = u_time * 0.42;
  float sway = ((noise(vec2(own, u_time * 0.09)) - 0.5) * 0.7 + sign(u_post.x) * 0.58 * wind()) * at.y;
  float torn = (noise(vec2(at.x * 0.13 + own, at.y * 0.16 - rise)) - 0.5) * (0.25 + at.y * 1.15) + (noise(vec2(at.x * 0.31 + own, at.y * 0.36 - rise * 1.9)) - 0.5) * (0.1 + at.y * 0.55);
  float x = at.x - sway + torn * 0.55;
  float tall = 0.62 + 0.26 * noise(vec2(own + 0.4, u_time * 0.16)) + 0.1 * u_dawn - 0.22 * wind();
  float up = at.y / tall;
  float wide = 0.44 * pow(clamp(1.0 - up, 0.0, 1.0), 0.7) * smoothstep(-0.02, 0.16, at.y + 0.06);
  float body = (1.0 - smoothstep(wide * 0.15 - 0.03, wide, abs(x))) * (1.0 - smoothstep(0.35, 1.02, up + torn * 0.6));
  body *= smoothstep(0.0, 0.05, at.y) * (1.0 - smoothstep(0.8, 1.0, at.y));
  body *= 0.62 + 0.75 * noise(vec2(at.x * 0.2 + own, at.y * 0.2 - rise * 1.3));
  float core = smoothstep(0.35, 1.1, body) * (1.0 - smoothstep(0.0, 0.75, up));
  vec3 light = mix(vec3(0.75, 0.13, 0.015), vec3(1.0, 0.42, 0.08), smoothstep(0.1, 0.6, body)) * body * 2.3 + vec3(1.0, 0.72, 0.32) * core * 2.6;
  float halo = exp(-length(vec2(at.x * 1.5, (at.y - 0.24) * 1.9)) * 3.1);
  vec3 glow = FIRE * halo * 0.34 * (0.8 + 0.4 * noise(vec2(u_time * 0.21 + (u_post.x < 0.0 ? 0.0 : 0.37), u_post.x < 0.0 ? 0.0 : 0.37)));
  float kept = 1.0 - smoothstep(0.12, 0.96, length((v_spot - vec2(0.5, 0.463)) * 2.0));
  vec3 colour = pack(light * u_fire) + pack(glow * u_fire) * kept * kept;
  o_colour = vec4(colour, max(colour.r, max(colour.g, colour.b)) * smoothstep(0.2, 0.9, body) * 0.7) * (1.0 - u_clear);
}
`;

export const MOTE_VERTEX: string = `${GATE_HEAD}${GATE_SCENE}
in vec4 a_seed;
uniform int u_kind;
uniform float u_since;
uniform float u_scale;
out float v_power;
out vec3 v_tint;
void main() {
  vec3 world = vec3(0.0);
  float size = 0.02;
  v_power = 0.0;
  v_tint = FIRE;
  if (u_kind == 0) {
    float life = 1.6 + a_seed.w * 2.2;
    float age = fract(u_time / life + a_seed.z);
    float side = a_seed.x < 0.5 ? -1.0 : 1.0;
    float turn = a_seed.y * 6.2832;
    world = vec3(side * 3.98 + cos(turn) * 0.24 * (1.0 + age * 1.6) + sin(age * 7.0 + a_seed.w * 9.0) * 0.12, -1.74 + sin(turn) * 0.24, 1.7 + age * (1.3 + a_seed.w * 1.9));
    world.x += side * age * wind() * 1.4;
    size = mix(0.036, 0.013, age);
    v_power = smoothstep(0.0, 0.12, age) * pow(max(1.0 - age, 0.0), 1.4) * step(0.45, a_seed.y) * u_fire * 1.6;
    v_tint = mix(vec3(1.0, 0.62, 0.22), vec3(1.0, 0.24, 0.05), age);
  } else if (u_kind == 3) {
    float side = a_seed.x < 0.5 ? -1.0 : 1.0;
    float age = u_since - (side < 0.0 ? LOW : HIGH) - a_seed.y * 0.06;
    float life = 0.24 + a_seed.z * 0.48;
    if (age > 0.0 && age < life) {
      float lift = a_seed.w * 3.4 - 0.8;
      float speed = 1.1 + abs(a_seed.x - 0.5) * 6.0;
      float high = side < 0.0 ? 1.18 : 5.13;
      world = vec3(side * (1.4 + speed * age), 0.78 - age * (0.5 + 2.0 * a_seed.y), high + lift * age - 4.9 * age * age);
      size = mix(0.026, 0.088, a_seed.y) * (1.0 - age / life);
      v_tint = mix(vec3(1.0, 0.78, 0.42), vec3(1.0, 0.25, 0.03), age / life);
      v_power = 1.9 * (1.0 - smoothstep(0.1, 1.0, age / life));
    }
  } else if (u_kind == 4) {
    float age = fract(a_seed.x + u_time * (0.22 + 0.19 * a_seed.w));
    float push = smoothstep(0.0, 1.16, u_since);
    float turn = a_seed.y * TURN + age * 2.6 + u_ring + push * 0.75;
    float radius = mix(1.26 + 1.3 * a_seed.z, 0.46, age) + push * (1.0 + 2.6 * a_seed.w);
    float depth = 0.58 - (1.0 - age) * 2.6 * a_seed.z - push * (1.2 + 4.2 * a_seed.z);
    world = vec3(sin(turn) * radius, depth, SEAL + cos(turn) * radius);
    float caught = smoothstep(0.04, 0.38, age) * (1.0 - smoothstep(0.72, 1.0, age));
    float light = 0.21 * u_fill + 0.56 * u_glow + 0.62 * u_flash + 0.54 * wind();
    v_power = caught * light * (0.24 + 0.76 * a_seed.w) * smoothstep(0.7, 3.0, depth - u_camera.y);
    size = mix(0.018, 0.071, a_seed.w) * (1.0 + 0.7 * push);
    v_tint = mix(vec3(0.29, 0.66, 1.0), vec3(0.95, 0.91, 0.78), a_seed.z);
  } else {
    float wait = a_seed.w * 0.5;
    float age = u_since - wait;
    float fade = 0.9 + a_seed.z * 1.5;
    if (age > 0.0 && age < fade) {
      float share = age / fade;
      if (u_kind == 1) {
        float turn = (a_seed.x - 0.5) * 3.0;
        world = vec3(sin(turn) * 3.6, 0.7 + a_seed.y * 0.7, 3.2 + cos(turn) * 3.6);
        world.z -= 0.35 * age + 1.1 * age * age * (0.4 + a_seed.y * 0.6);
        world.x += (a_seed.z - 0.5) * age * 0.3;
        size = mix(0.012, 0.07, a_seed.y * a_seed.y) * (1.0 + share * 2.2);
        v_power = 0.16;
      } else {
        world = vec3((a_seed.x - 0.5) * 6.4, 1.0 - age * (1.6 + a_seed.y * 2.6) * exp(-share), 0.06 + a_seed.z * 0.5 * share + a_seed.y * 0.3 * age);
        size = mix(0.1, 0.42, a_seed.y) * (0.6 + share * 1.8);
        v_power = 0.07;
      }
      v_power *= smoothstep(0.0, 0.1, share) * pow(max(1.0 - share, 0.0), 1.5);
      v_tint = mix(vec3(0.34, 0.3, 0.28), GAP * 1.5, u_dawn * 0.8);
    }
  }
  v_power *= 1.0 - u_clear;
  gl_Position = v_power > 0.0 ? project(world) : vec4(2.0, 2.0, 2.0, 1.0);
  gl_PointSize = clamp(size * u_scale / max(gl_Position.w, 0.4), 1.5, 220.0);
}
`;

export const MOTE_FRAGMENT: string = `${GATE_HEAD}
in float v_power;
in vec3 v_tint;
uniform int u_kind;
out vec4 o_colour;
void main() {
  float away = length(gl_PointCoord - 0.5) * 2.0;
  bool luminous = u_kind == 0 || u_kind >= 3;
  float soft = luminous ? exp(-away * away * 5.0) - 0.007 : pow(max(1.0 - away, 0.0), 1.6);
  if (soft <= 0.0) discard;
  float power = soft * v_power;
  o_colour = vec4(v_tint * power, luminous ? 0.0 : power * 0.5);
}
`;

export const RAIN_VERTEX: string = `${GATE_HEAD}${GATE_SCENE}
in vec2 a_spot;
in vec4 a_seed;
out float v_power;
out vec2 v_spot;
void main() {
  float y = mix(-15.2, 0.0, pow(a_seed.z, 0.6));
  float away = y + REACH;
  float reach = away * 0.72;
  float speed = 9.0 + a_seed.w * 3.5;
  float fall = fract(a_seed.y + u_time * speed / 16.0);
  vec3 low = vec3((a_seed.x * 2.0 - 1.0) * reach, y, 13.0 - fall * 16.0);
  float tall = 0.42 + a_seed.w * 0.3;
  float wide = 0.0022 + away * 0.00028;
  float blast = wind() * smoothstep(-9.0, 0.0, y) * tanh(low.x * 0.6);
  low.x += blast * (0.4 + fall);
  vec3 world = low + vec3((a_spot.x - 0.5) * wide * 2.0 + a_spot.y * tall * 0.07, 0.0, a_spot.y * tall);
  float fired = exp(-length(vec2(abs(world.x) - 3.98, world.z - 2.0)) * 0.55);
  v_power = 0.05 + fired * 0.16 * u_fire + u_bolt * 0.22 + u_dawn * 0.1 * exp(-abs(world.x) * 0.5);
  v_power *= 1.0 - u_clear;
  v_spot = a_spot;
  gl_Position = project(world);
}
`;

export const RAIN_FRAGMENT: string = `${GATE_HEAD}
in float v_power;
in vec2 v_spot;
out vec4 o_colour;
void main() {
  float power = v_power * smoothstep(0.0, 0.5, v_spot.x) * (1.0 - smoothstep(0.5, 1.0, v_spot.x)) * smoothstep(0.0, 0.3, v_spot.y) * (1.0 - smoothstep(0.4, 1.0, v_spot.y));
  o_colour = vec4(vec3(0.72, 0.82, 1.0) * power, 0.0);
}
`;

export const SHAFT_FRAGMENT: string = `${GATE_HEAD}${GATE_SCENE}${GATE_PAINT}
in vec2 v_screen;
uniform vec4 u_view;
out vec4 o_colour;
void main() {
  vec2 plane = vec2(mix(u_view.x, u_view.y, v_screen.x), mix(u_view.z, u_view.w, v_screen.y) - EYE) / REACH;
  float sum = 0.0;
  float start = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
  for (int index = 0; index < 10; index += 1) {
    float y = PLANE - 0.1 - (float(index) + start) * 0.75;
    float ahead = step(0.3, y - u_camera.y);
    float away = max(y - u_camera.y, 0.3);
    vec3 at = vec3(plane.x * away + u_camera.x, y, plane.y * away + u_camera.z);
    float tall = 3.2 + sqrt(max(HALF * HALF - at.x * at.x, 0.0)) + (at.y - PLANE) * 0.2;
    float dusty = 0.45 + 1.1 * noise(vec2(at.x * 0.11 + u_time * 0.013, at.z * 0.09 + at.y * 0.05 - u_time * 0.03));
    sum += ahead * spill(at) * (1.0 - smoothstep(tall - 1.0, tall + 0.9, at.z)) * dusty * exp((at.y - PLANE) * 0.2);
  }
  float rays = 0.62 + 0.66 * noise(vec2(plane.x * 4.0 - plane.y * 0.72, u_time * 0.045));
  float bright = rays * (0.017 * u_dawn + 0.026 * wind());
  vec3 light = pack(GAP * sum * bright * (1.0 - smoothstep(0.0, 0.72, u_clear)) * (1.0 - u_mist));
  o_colour = vec4(light, dot(light, vec3(0.3333)));
}
`;

export const RUSH_FRAGMENT: string = `${GATE_HEAD}${GATE_SCENE}
in vec2 v_screen;
uniform vec4 u_view;
uniform float u_rush;
uniform sampler2D u_frame;
out vec4 o_colour;
void main() {
  vec2 ahead = vec2(-u_view.x / (u_view.y - u_view.x), (EYE - u_view.z) / (u_view.w - u_view.z));
  float early = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  float shutter = u_rush * mix(0.14, 0.64, smoothstep(0.12, 0.64, length(v_screen - 0.5)));
  vec4 sum = vec4(0.0);
  for (int at = 0; at < 14; at++) {
    float along = (float(at) + early) / 14.0 - 0.5;
    sum += texture(u_frame, mix(ahead, v_screen, 1.0 + along * shutter));
  }
  o_colour = sum / 14.0;
}
`;

export const MIST_FRAGMENT: string = `${GATE_HEAD}${GATE_SCENE}${GATE_PAINT}
in vec2 v_screen;
uniform vec4 u_view;
uniform float u_thin;
uniform float u_waited;
out vec4 o_colour;
float streamed(vec2 at) {
  float sum = 0.0;
  float power = 0.0;
  for (int layer = 0; layer < 2; layer++) {
    float age = u_time * ${MIST_STREAM.rate.toFixed(3)} + float(layer) * 0.5;
    float share = fract(age);
    float weight = 1.0 - abs(2.0 * share - 1.0);
    vec2 shift = vec2(0.37, 0.61) * floor(age) + float(layer) * 0.29;
    sum += (clouds(at * ${MIST_STREAM.far.toFixed(3)} * exp2(-${MIST_STREAM.octaves.toFixed(3)} * share) + shift) - 0.5) * weight;
    power += weight * weight;
  }
  return clamp(0.5 + sum / sqrt(power), 0.0, 1.0);
}
float poured(vec2 at, float roll, float wisp) {
  vec2 door = vec2(0.0, ${MIST_POUR.door.toFixed(3)});
  float reach = length(at - door) / length(vec2(0.5 * u_size.x / u_size.y, 0.5) - door);
  float held = reach * ${MIST_POUR.reach.toFixed(3)} + smoothstep(0.25, 0.75, roll) * ${MIST_POUR.roll.toFixed(3)} + wisp * ${MIST_POUR.wisp.toFixed(3)};
  return smoothstep(0.0, ${MIST_POUR.edge.toFixed(3)}, u_mist * ${MIST_WHOLE.toFixed(3)} - held);
}
void main() {
  vec2 at = (v_screen - 0.5) * vec2(u_size.x / u_size.y, 1.0);
  float settled = u_thin >= 0.0 ? 1.0 : misted();
  float roll = clouds(at * 0.16 + vec2(u_time * 0.02, -u_time * 0.013));
  float wisp = streamed(at);
  float kept = 1.0 - smoothstep(0.0, 0.5, u_thin * 1.7 - max(roll * 0.6 + wisp * 0.35 - 0.25, 0.0) - length(at) * 0.25);
  vec3 bright = DAWN * (0.5 + 0.7 * exp(-dot(at, at) * 2.4));
  float banks = ${MIST_BANKS.dark.toFixed(3)} + ${MIST_BANKS.gain.toFixed(3)} * smoothstep(${MIST_BANKS.low.toFixed(3)}, ${MIST_BANKS.high.toFixed(3)}, wisp) * (0.6 + roll);
  vec3 light = mix(bright, u_mistColour * (0.86 + (0.4 + ${MIST_STREAM.dawns.toFixed(3)} * (1.0 - exp(-u_waited))) * exp(-dot(at, at) * 2.0)), settled) * mix(0.72 + 0.62 * wisp * (0.6 + roll), banks, settled);
  float alpha = u_thin >= 0.0 ? kept : poured(at, roll, wisp);
  o_colour = shown(light, alpha);
}
`;
