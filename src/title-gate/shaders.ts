import { STORM_SKY } from './panorama.ts';
import { GATE_MOTION } from './motion.ts';

export const GATE_LIGHT = {
  exposure: 1.6,
  gamma: 2.2,
  gap: [0.62, 0.82, 1],
  bolt: [0.7, 0.82, 1],
  fire: [1, 0.47, 0.17],
  moon: [0.49, 0.69, 1],
  tint: { least: 0.25, most: 0.95, floor: 0.0015 },
  shed: { soft: 0.045, share: 0.7, knee: 0.9, near: 4.5, floor: 0.004, least: 0.25, most: 1.9, plain: 0.25 },
  dawn: [0.5, 0.7, 0.95],
  mistSettles: 0.55,
  sky: STORM_SKY,
  crisp: -0.5,
} as const;

const CRISP: string = GATE_LIGHT.crisp.toFixed(2);
const vector = (parts: readonly number[]): string => `vec3(${parts.map((part: number): string => part.toFixed(4)).join(', ')})`;

export const GATE_HEAD: string = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
`;

export const GATE_SCENE: string = `
uniform mat4 u_lens;
uniform vec3 u_camera;
uniform vec4 u_window;
uniform vec4 u_doorWindow;
uniform float u_time;
uniform float u_release;
uniform float u_part;
uniform float u_ring;
uniform float u_angle;
uniform float u_glow;
uniform float u_fill;
uniform float u_flash;
uniform float u_seam;
uniform float u_dawn;
uniform float u_fire;
uniform float u_bolt;
uniform float u_clear;
uniform float u_mist;
uniform vec3 u_mistColour;
uniform vec2 u_size;
uniform sampler2D u_noise;
const float REACH = 17.0;
const float EYE = 1.55;
const float PLANE = 1.2;
const float HALF = 3.5;
const float SEAL = 3.17;
const float TURN = 6.28318530718;
const float CATCH = ${GATE_MOTION.ring.lands.toFixed(3)};
const float LOW = ${(GATE_MOTION.bars.low + GATE_MOTION.bars.takes).toFixed(3)};
const float HIGH = ${(GATE_MOTION.bars.high + GATE_MOTION.bars.takes).toFixed(3)};
const vec3 GAP = ${vector(GATE_LIGHT.gap)};
const vec3 BOLT = ${vector(GATE_LIGHT.bolt)};
const vec3 FIRE = ${vector(GATE_LIGHT.fire)};
const vec3 MOON = ${vector(GATE_LIGHT.moon)};
const vec3 DAWN = ${vector(GATE_LIGHT.dawn)};
vec4 project(vec3 world) {
  return u_lens * vec4(world.x - u_camera.x, world.y - u_camera.y, world.z - u_camera.z, 1.0);
}
vec2 spot(vec4 frame, vec3 world) {
  float share = REACH / (world.y + REACH);
  return vec2((world.x * share - frame.x) / (frame.y - frame.x), (EYE + (world.z - EYE) * share - frame.z) / (frame.w - frame.z));
}
float noise(vec2 at) {
  return texture(u_noise, at).r;
}
float clouds(vec2 at) {
  return noise(at) * 0.55 + noise(at * 2.13 + 0.37) * 0.28 + noise(at * 4.41 + 0.71) * 0.17;
}
float impulse(float age, float attack, float fall) {
  return smoothstep(0.0, attack, age) * exp(-max(0.0, age - attack) * fall);
}
float wind() {
  return impulse(u_part, 0.36, 2.8);
}
vec2 cell(vec2 at, vec2 tile, vec2 tiles) {
  vec2 inset = vec2(0.002);
  return (tile + clamp(at, inset, 1.0 - inset)) / tiles;
}
float misted() {
  return smoothstep(${GATE_LIGHT.mistSettles.toFixed(2)}, 1.0, u_mist);
}
float gapWidth() {
  return HALF * (1.0 - cos(u_angle));
}
float hole(vec2 plane) {
  float away = 0.2 - u_camera.y;
  if (away < 0.02) return 1.0;
  vec2 wall = plane * away / REACH + u_camera.xz;
  return 1.0 - smoothstep(3.7, 4.0, length(vec2(wall.x, max(wall.y - 3.2, 0.0))));
}
float spill(vec3 at) {
  float share = clamp((PLANE - at.y) / (9.5 - at.y), 0.0, 1.0);
  float middle = at.x * (1.0 - share);
  float reach = HALF * share + 0.02;
  float gap = gapWidth();
  float seen = max(0.0, min(middle + reach, gap) - max(middle - reach, -gap));
  return smoothstep(0.0, 1.0, seen / (2.0 * reach));
}
`;

export const GATE_PAINT: string = `
vec3 unpack(vec3 shown) {
  return -log(1.0 - min(pow(max(shown, vec3(0.0)), vec3(${GATE_LIGHT.gamma.toFixed(1)})), vec3(0.995))) / ${GATE_LIGHT.exposure.toFixed(2)};
}
vec3 pack(vec3 light) {
  return pow(max(1.0 - exp(-${GATE_LIGHT.exposure.toFixed(2)} * max(light, vec3(0.0))), vec3(0.0)), vec3(${(1 / GATE_LIGHT.gamma).toFixed(5)}));
}
vec3 struck(vec3 light, float warm, float bolt) {
  vec3 lamp = mix(MOON, FIRE, clamp(warm, 0.0, 1.0));
  vec3 own = light / lamp + ${GATE_LIGHT.tint.floor.toFixed(4)};
  own /= max(own.r, max(own.g, own.b));
  return BOLT * bolt * bolt * u_bolt * (${GATE_LIGHT.tint.least.toFixed(2)} + ${GATE_LIGHT.tint.most.toFixed(2)} * own);
}
vec4 shown(vec3 light, float alpha) {
  float grain = (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 255.0;
  return vec4((pack(light) + grain) * alpha, alpha);
}
`;

export const PLATE_VERTEX: string = `${GATE_HEAD}${GATE_SCENE}
in vec2 a_spot;
uniform sampler2D u_depth;
uniform vec2 u_depthRange;
out vec2 v_spot;
out vec3 v_world;
void main() {
  vec2 stored = texelFetch(u_depth, ivec2(a_spot * vec2(textureSize(u_depth, 0) - 1) + 0.5), 0).rg;
  float near = (stored.r * 65280.0 + stored.g * 255.0) / 65535.0;
  float away = 1.0 / mix(u_depthRange.x, u_depthRange.y, near);
  vec2 flat_ = vec2(mix(u_window.x, u_window.y, a_spot.x), mix(u_window.z, u_window.w, a_spot.y) - EYE);
  vec3 world = vec3(flat_.x * away / REACH, away - REACH, flat_.y * away / REACH + EYE);
  v_spot = a_spot;
  v_world = world;
  gl_Position = project(world);
}
`;

const FRONT_SHARED: string = `
uniform sampler2D u_plate;
uniform sampler2D u_shares;
uniform sampler2D u_posts;
const vec2 FRONT_TILES = vec2(2.0, 2.0);
const float POST = 4.434;
vec2 postCell(vec2 plane) {
  float side = step(0.0, plane.x);
  float across = (plane.x - (side * 2.0 - 1.0) * POST) / 1.6 + 0.5;
  return vec2((clamp(across, 0.004, 0.996) + side) * 0.5, clamp((plane.y + 0.4) / 2.85, 0.004, 0.996));
}
float shed(vec2 at, vec3 light) {
  vec2 off = vec2(${GATE_LIGHT.shed.soft.toFixed(3)}) / vec2(u_window.y - u_window.x, u_window.w - u_window.z);
  float sharp = texture(u_shares, cell(at, vec2(1.0, 0.0), FRONT_TILES)).r;
  float round_ = texture(u_shares, cell(at + off, vec2(1.0, 0.0), FRONT_TILES)).r + texture(u_shares, cell(at - off, vec2(1.0, 0.0), FRONT_TILES)).r;
  round_ += texture(u_shares, cell(at + vec2(off.x, -off.y), vec2(1.0, 0.0), FRONT_TILES)).r + texture(u_shares, cell(at + vec2(-off.x, off.y), vec2(1.0, 0.0), FRONT_TILES)).r;
  float held = mix(sharp, round_ * 0.25, ${GATE_LIGHT.shed.share.toFixed(2)});
  float level = held * held;
  const vec3 EYES = vec3(0.3, 0.55, 0.15);
  float around = dot(unpack(textureLod(u_plate, at, ${GATE_LIGHT.shed.near.toFixed(1)}).rgb), EYES);
  float grain = clamp((dot(light, EYES) + ${GATE_LIGHT.shed.floor.toFixed(4)}) / (around + ${GATE_LIGHT.shed.floor.toFixed(4)}), ${GATE_LIGHT.shed.least.toFixed(2)}, ${GATE_LIGHT.shed.most.toFixed(2)});
  return level / (1.0 + level * ${GATE_LIGHT.shed.knee.toFixed(2)}) * mix(grain, 1.0, ${GATE_LIGHT.shed.plain.toFixed(2)});
}
vec3 lit(vec2 at, vec3 world, vec3 light) {
  float warm = texture(u_shares, cell(at, vec2(0.0, 0.0), FRONT_TILES)).r;
  float gap = u_dawn + u_seam > 0.001 ? shed(at, light) : 0.0;
  float bolt = texture(u_shares, cell(at, vec2(0.0, 1.0), FRONT_TILES)).r;
  float side = world.x < 0.0 ? 0.0 : 0.37;
  float flicker = u_fire * (0.86 + 0.34 * noise(vec2(u_time * 0.21 + side, side)));
  vec3 struckLight = struck(light, warm, bolt) * 1.7;
  light *= 1.0 - warm + warm * flicker;
  light += GAP * gap * 0.62 * spill(world) * u_dawn;
  float path = exp(-abs(world.x) * 0.9);
  float tide = impulse(u_part + min(world.y, 0.0) * 0.042, 0.32, 4.5);
  light += GAP * gap * (0.2 * u_seam + 1.05 * tide) * path;
  light += struckLight;
  float low = max(world.z + 0.8, 0.0);
  float drift = clouds(vec2(world.x * 0.045 + u_time * 0.006, world.y * 0.05 + world.z * 0.03 - u_time * 0.003));
  float fog = smoothstep(0.38, 0.78, drift) * exp(-low * 1.25) * 0.34;
  vec3 air = vec3(0.028, 0.045, 0.075) + BOLT * u_bolt * 0.12 + GAP * 0.4 * spill(world) * u_dawn;
  return mix(light, air, fog * smoothstep(0.6, 3.0, world.y - u_camera.y));
}
`;

export const PLATE_FRAGMENT: string = `${GATE_HEAD}${GATE_SCENE}${GATE_PAINT}${FRONT_SHARED}
in vec2 v_spot;
in vec3 v_world;
out vec4 o_colour;
void main() {
  float cover = smoothstep(0.12, 0.88, texture(u_shares, cell(v_spot, vec2(1.0, 1.0), FRONT_TILES)).r);
  if (cover < 0.004) discard;
  vec2 plane = vec2(mix(u_window.x, u_window.y, v_spot.x), mix(u_window.z, u_window.w, v_spot.y));
  vec2 aside = vec2(abs(abs(plane.x) - POST), abs(plane.y - 1.025)) / vec2(0.8, 1.425);
  float behind = (1.0 - smoothstep(0.9, 0.99, aside.x)) * (1.0 - smoothstep(0.93, 0.99, aside.y));
  vec3 painted = mix(texture(u_plate, v_spot, ${CRISP}).rgb, texture(u_posts, postCell(plane), ${CRISP}).rgb, behind);
  o_colour = shown(lit(v_spot, v_world, unpack(painted)), cover * (1.0 - smoothstep(0.8, 1.0, u_clear)));
}
`;

export const POST_VERTEX: string = `${GATE_HEAD}${GATE_SCENE}
in vec2 a_spot;
uniform vec2 u_post;
out vec2 v_plane;
out vec3 v_world;
void main() {
  float share = REACH / (u_post.y + REACH);
  vec2 plane = vec2(u_post.x * share + (a_spot.x - 0.5) * 1.6, a_spot.y * 2.85 - 0.4);
  v_plane = plane;
  v_world = vec3(plane.x / share, u_post.y, EYE + (plane.y - EYE) / share);
  gl_Position = project(v_world);
}
`;

export const POST_FRAGMENT: string = `${GATE_HEAD}${GATE_SCENE}${GATE_PAINT}${FRONT_SHARED}
in vec2 v_plane;
in vec3 v_world;
out vec4 o_colour;
void main() {
  float cut = texture(u_posts, postCell(v_plane)).a;
  if (cut < 0.004) discard;
  vec2 at = vec2((v_plane.x - u_window.x) / (u_window.y - u_window.x), (v_plane.y - u_window.z) / (u_window.w - u_window.z));
  o_colour = shown(lit(at, v_world, unpack(texture(u_plate, at, ${CRISP}).rgb)), cut * (1.0 - smoothstep(0.8, 1.0, u_clear)));
}
`;

export const FULL_VERTEX: string = `${GATE_HEAD}
in vec2 a_spot;
out vec2 v_screen;
void main() {
  v_screen = a_spot;
  gl_Position = vec4(a_spot * 2.0 - 1.0, 0.0, 1.0);
}
`;

export const SKY_FRAGMENT: string = `${GATE_HEAD}${GATE_SCENE}${GATE_PAINT}
in vec2 v_screen;
uniform sampler2D u_sky;
uniform sampler2D u_far;
uniform vec4 u_view;
out vec4 o_colour;
void main() {
  vec2 plane = vec2(mix(u_view.x, u_view.y, v_screen.x), mix(u_view.z, u_view.w, v_screen.y));
  vec2 strip = vec2((plane.x + 13.0) / 26.0, (plane.y - 5.0) / 5.6);
  vec4 far = texture(u_far, strip) * vec4(1.0, 1.0, 1.0, step(strip.y, 1.0));
  const float pitch = radians(${GATE_LIGHT.sky.pitch});
  float height = plane.y - EYE;
  float forward = REACH * cos(pitch) - height * sin(pitch);
  float up = REACH * sin(pitch) + height * cos(pitch);
  vec2 at = vec2(${GATE_LIGHT.sky.centre} + atan(plane.x, forward) / TURN, 0.5 + 2.0 * atan(up, length(vec2(plane.x, forward))) / TURN);
  at.x += ${GATE_LIGHT.sky.drift} * sin(0.098 * u_time);
  vec2 fullSize = vec2(${GATE_LIGHT.sky.width}.0, ${GATE_LIGHT.sky.height}.0);
  vec2 crop = (at - 0.5) * fullSize / vec2(textureSize(u_sky, 0)) + 0.5;
  vec3 light = unpack(texture(u_sky, crop).rgb);
  float flash = exp(-length((plane - vec2(5.2, 9.0)) * vec2(0.22, 0.32)));
  light += BOLT * u_bolt * (0.05 + flash * 0.75) * (0.35 + clouds(at * 1.7 + 0.2));
  light = mix(light, unpack(far.rgb) + BOLT * u_bolt * 0.02, far.a);
  o_colour = shown(light, 1.0 - smoothstep(0.0, 0.2, u_clear) * hole(plane - vec2(0.0, EYE)));
}
`;

export const BEYOND_FRAGMENT: string = `${GATE_HEAD}${GATE_SCENE}${GATE_PAINT}
in vec2 v_screen;
uniform vec4 u_view;
out vec4 o_colour;
void main() {
  vec2 plane = vec2(mix(u_view.x, u_view.y, v_screen.x), mix(u_view.z, u_view.w, v_screen.y) - EYE);
  float away = 5.05 - u_camera.y;
  if (away < 0.05) discard;
  vec2 at = plane * away / REACH + u_camera.xz;
  float roll = clouds(vec2(at.x * 0.05 + u_time * 0.012, at.y * 0.06 - u_time * 0.02));
  float core = exp(-length((at - vec2(0.0, 3.1)) * vec2(0.46, 0.36)));
  float wisp = clouds(vec2(at.x * 0.13 - u_time * 0.02, at.y * 0.09 + u_time * 0.015));
  vec2 screen = (v_screen - 0.5) * vec2(u_size.x / u_size.y, 1.0);
  float bank = length(screen * vec2(1.45, 0.72)) + (wisp - 0.5) * 0.35 + (roll - 0.5) * 0.45;
  float edge = clamp(bank, 0.0, 1.0);
  float parted = smoothstep(0.04 + 0.38 * edge, 0.57 + 0.43 * edge, u_clear);
  float beam = exp(-abs(at.x + (at.y - 3.1) * 0.09) * 1.35);
  vec3 light = DAWN * (0.055 + core * 0.92 + beam * 0.62) * (0.14 + roll * 0.74 + wisp * 0.88) * max(u_dawn, u_seam * 0.55);
  light += GAP * wind() * (0.22 + 0.54 * beam) * wisp;
  light = mix(light, u_mistColour, misted());
  o_colour = shown(light, (1.0 - parted) * hole(plane));
}
`;

export const PASSAGE_VERTEX: string = `${GATE_HEAD}${GATE_SCENE}
in vec2 a_spot;
uniform vec4 u_passageWindow;
uniform float u_passageEye;
out vec2 v_spot;
out vec3 v_world;
void main() {
  float round_ = abs(a_spot.x - 0.5) * 2.0;
  float side = a_spot.x < 0.5 ? -1.0 : 1.0;
  float turn = min(round_ / 0.28, 1.0) * 1.5708;
  vec2 at = vec2(sin(turn) * 3.78, 3.2 + cos(turn) * 3.78);
  if (round_ > 0.28) at = vec2(3.78, 3.2 * (1.0 - min((round_ - 0.28) / 0.32, 1.0)));
  if (round_ > 0.6) at = vec2(3.78 * (1.0 - (round_ - 0.6) / 0.4), 0.0);
  vec3 world = vec3(at.x * side, mix(PLANE, 5.05, a_spot.y), at.y);
  float share = -u_passageEye / (world.y - u_passageEye);
  v_spot = vec2((world.x * share - u_passageWindow.x) / (u_passageWindow.y - u_passageWindow.x), (EYE + (world.z - EYE) * share - u_passageWindow.z) / (u_passageWindow.w - u_passageWindow.z));
  v_world = world;
  gl_Position = project(world);
}
`;

export const PASSAGE_FRAGMENT: string = `${GATE_HEAD}${GATE_SCENE}${GATE_PAINT}
in vec2 v_spot;
in vec3 v_world;
uniform sampler2D u_passage;
out vec4 o_colour;
void main() {
  vec3 light = unpack(texture(u_passage, v_spot).rgb) * (0.04 + 0.36 * max(u_dawn, u_seam * 0.3));
  light = mix(light, DAWN * u_dawn * 0.42, 0.35 * smoothstep(1.2, 5.05, v_world.y));
  light = mix(light, u_mistColour, misted());
  o_colour = shown(light, 1.0 - smoothstep(0.35, 1.0, u_clear));
}
`;

const DOOR_SHARED: string = `
uniform float u_side;
uniform sampler2D u_relief;
const vec2 DOOR_TILES = vec2(3.0, 2.0);
const vec2 DOOR_FLAT = vec2(7.0, 6.7);
vec2 turned(vec2 flat_) {
  vec2 from = flat_ - vec2(0.0, SEAL);
  float reach = length(from);
  float inside = step(0.6, reach) * step(reach, 1.01);
  float turn = u_ring * inside;
  float c = cos(turn), s = sin(turn);
  return vec2(c * from.x - s * from.y, s * from.x + c * from.y) + vec2(0.0, SEAL);
}
vec4 part(vec2 flat_, vec2 tile) {
  return texture(u_relief, cell(vec2(flat_.x / DOOR_FLAT.x + 0.5, flat_.y / DOOR_FLAT.y), tile, DOOR_TILES));
}
float relief(vec2 flat_) {
  return part(flat_, vec2(2.0, 0.0)).r * 0.34 - 0.04;
}
vec3 swung(vec3 local) {
  float hinge = u_side * HALF;
  float c = cos(u_angle), s = sin(u_angle);
  vec2 from = vec2(local.x - hinge, local.y - PLANE);
  return vec3(hinge + from.x * c + u_side * s * from.y, PLANE - u_side * s * from.x + from.y * c, local.z);
}
`;

export const LEAF_VERTEX: string = `${GATE_HEAD}${GATE_SCENE}${DOOR_SHARED}
in vec2 a_spot;
out vec2 v_flat;
out vec3 v_world;
void main() {
  vec2 flat_ = vec2(u_side * HALF * (1.0 - a_spot.x), a_spot.y * DOOR_FLAT.y);
  float high = relief(turned(flat_));
  vec3 world = swung(vec3(flat_.x, PLANE - high, flat_.y));
  v_flat = flat_;
  v_world = world;
  gl_Position = project(world);
}
`;

const DOOR_FIRE: string = `
vec3 facing(vec3 local) {
  float c = cos(u_angle), s = sin(u_angle);
  return vec3(local.x * c + local.y * s * u_side, -local.x * s * u_side + local.y * c, local.z);
}
float flame(vec3 at, vec3 normal) {
  vec3 left = vec3(-3.98, -1.74, 2.05) - at;
  vec3 right = vec3(3.98, -1.74, 2.05) - at;
  return max(dot(normal, normalize(left)), 0.0) / dot(left, left) + max(dot(normal, normalize(right)), 0.0) / dot(right, right);
}
float flicker(vec3 at) {
  float side = at.x < 0.0 ? 0.0 : 0.37;
  return u_fire * (0.86 + 0.34 * noise(vec2(u_time * 0.21 + side, side)));
}
`;

export const LEAF_FRAGMENT: string = `${GATE_HEAD}${GATE_SCENE}${GATE_PAINT}${DOOR_SHARED}${DOOR_FIRE}
in vec2 v_flat;
in vec3 v_world;
uniform sampler2D u_doors;
out vec4 o_colour;
void main() {
  vec2 looked = turned(v_flat);
  float high = relief(looked);
  float inside = (1.0 - smoothstep(3.47, 3.52, length(vec2(v_flat.x, max(v_flat.y - 3.2, 0.0)))));
  if (inside < 0.01) discard;
  vec2 at = spot(u_doorWindow, vec3(looked.x, PLANE - high, looked.y));
  vec3 light = unpack(texture(u_doors, at, ${CRISP}).rgb);
  float warm = part(looked, vec2(0.0, 1.0)).r;
  float glow = part(looked, vec2(1.0, 1.0)).r;
  float bolt = part(looked, vec2(2.0, 1.0)).r;
  vec2 tilt = vec2(part(looked, vec2(0.0, 0.0)).r, part(looked, vec2(1.0, 0.0)).r) * 2.0 - 1.0;
  vec2 from = v_flat - vec2(0.0, SEAL);
  float reach = length(from);
  float turn = -u_ring * step(0.6, reach) * step(reach, 1.01);
  tilt = vec2(cos(turn) * tilt.x - sin(turn) * tilt.y, sin(turn) * tilt.x + cos(turn) * tilt.y);
  vec3 still = normalize(vec3(tilt.x, -sqrt(max(1.0 - dot(tilt, tilt), 0.04)), tilt.y));
  vec3 normal = facing(still);
  vec3 closed = vec3(v_flat.x, PLANE - high, v_flat.y);
  float fired = clamp((flame(v_world, normal) + 0.006) / (flame(closed, still) + 0.006), 0.0, 1.8);
  vec3 moon = normalize(vec3(-0.56, -0.72, 0.62));
  float cooled = clamp((max(dot(normal, moon), 0.0) + 0.35) / (max(dot(still, moon), 0.0) + 0.35), 0.0, 1.6);
  vec3 lit = light * ((1.0 - warm) * cooled + warm * fired * flicker(v_world));
  vec3 beyond = vec3(0.0, 9.5, 4.0) - v_world;
  vec3 view = normalize(u_camera - v_world);
  float graze = max(dot(normal, normalize(beyond)), 0.0);
  float gleam = pow(max(dot(reflect(-view, normal), normalize(beyond)), 0.0), 14.0);
  float strength = dot(light, vec3(0.333)) / (dot(light, vec3(0.333)) + 0.05);
  float open = smoothstep(0.3, 0.8, -still.y);
  lit += GAP * u_dawn * (graze * 0.38 + gleam * 0.5) * (0.2 + strength * 0.8) * open;
  float seam = abs(v_flat.x);
  float run = abs(from.y) + (from.y > 0.0 ? HIGH - LOW : 0.0) * 6.0;
  float split = smoothstep(0.0, 0.19, u_release - CATCH * 0.62 - run * 0.14);
  float leak = exp(-seam * 65.0) * 1.55 + exp(-seam * 8.0) * 0.09;
  float jag = 0.65 + 0.35 * noise(vec2(v_flat.y * 0.31, u_time * 0.35));
  float rim = 1.0 + split * (0.45 + 0.18 * sin(u_time * 4.2 - run)) + 3.2 * wind();
  lit += GAP * leak * min(u_seam, max(0.4, split)) * jag * rim;
  float pulse = 0.8 + 0.2 * sin(u_time * 1.3 + reach * 5.0);
  float around = fract(atan(from.x, from.y) / 6.2832 + 1.0);
  float channel = smoothstep(0.6, 0.66, reach) * (1.0 - smoothstep(0.96, 1.01, reach));
  float filled = u_fill >= 1.0 ? 1.0 : (1.0 - smoothstep(u_fill - 0.012, u_fill + 0.003, around)) * step(0.0005, u_fill);
  float lead = filled * exp(-max(u_fill - around, 0.0) * 34.0) * (1.0 - smoothstep(0.97, 1.0, u_fill));
  float wake = impulse(u_release - CATCH + 0.055, 0.065, 5.5);
  float centre = 1.0 - smoothstep(0.28, 0.62, reach);
  float held = channel * (filled * 0.8 + lead * 1.7) + u_flash + wake;
  held += centre * smoothstep(0.9, 1.0, u_fill) * 0.55;
  vec3 ice = vec3(0.18, 0.56, 1.0);
  lit += ice * glow * max(u_glow * rim, held) * pulse * 2.2;
  float tipped = 0.12 + strength * 0.6 + 0.32 * (1.0 + still.y);
  float pool = exp(-reach * reach * 1.7) * (u_flash + u_glow * 0.54 + wake);
  float travel = reach * 0.118 + (0.16 - high) * 0.26;
  float chase = impulse(u_release - CATCH - travel, 0.105, 8.0);
  float cut = max(dot(tilt, -from / max(reach, 0.01)), 0.0);
  float inlay = strength * (0.09 + 0.5 * cut + 0.65 * strength);
  lit += ice * (tipped * (pool * 0.45 + lead * channel * 0.5) + chase * inlay * 0.65);
  float glint = exp(-abs(from.x) * 2.0 - abs(from.y) * 47.0);
  lit += GAP * glint * (wake + u_flash) * 0.95;
  lit += struck(light, warm, bolt) * 1.5;
  o_colour = shown(lit, inside * (1.0 - smoothstep(0.8, 1.0, u_clear)));
}
`;

export const BAR_VERTEX: string = `${GATE_HEAD}${GATE_SCENE}${DOOR_SHARED}
in vec2 a_spot;
uniform vec4 u_bar;
uniform float u_slide;
out vec2 v_spot;
out vec3 v_closed;
out vec3 v_world;
void main() {
  vec2 flat_ = vec2(mix(u_bar.x, u_bar.y, a_spot.x), mix(u_bar.z, u_bar.w, a_spot.y));
  float out_ = PLANE - 0.19;
  vec2 share = vec2(REACH / (out_ + REACH));
  vec3 rest = vec3(flat_.x / share.x, out_, EYE + (flat_.y - EYE) / share.y);
  v_spot = a_spot;
  v_closed = rest + vec3(u_side * u_slide, 0.0, 0.0);
  v_world = swung(v_closed);
  gl_Position = project(v_world);
}
`;

export const BAR_FRAGMENT: string = `${GATE_HEAD}${GATE_SCENE}${GATE_PAINT}
uniform float u_side;
${DOOR_FIRE}
in vec2 v_spot;
in vec3 v_closed;
in vec3 v_world;
uniform sampler2D u_bars;
uniform vec4 u_barCell;
out vec4 o_colour;
void main() {
  vec4 bar = texture(u_bars, mix(u_barCell.xz, u_barCell.yw, v_spot), ${CRISP});
  if (bar.a < 0.01) discard;
  vec3 still = vec3(0.0, -1.0, 0.0);
  float fired = clamp((flame(v_world, facing(still)) + 0.006) / (flame(v_closed, still) + 0.006), 0.0, 1.8);
  vec3 light = unpack(bar.rgb) * (0.3 + 0.7 * fired * flicker(v_world)) * (1.0 + u_bolt * 1.4);
  float knock = impulse(u_release - (u_side < 0.0 ? LOW : HIGH) + 0.045, 0.052, 9.0);
  float ridge = smoothstep(0.018, 0.26, max(light.r, light.b));
  light += FIRE * (0.04 + ridge) * knock * 1.3;
  light += GAP * u_seam * exp(-abs(v_closed.x) * 5.0) * (0.025 + ridge * 0.62);
  o_colour = shown(light, bar.a * (1.0 - smoothstep(0.8, 1.0, u_clear)));
}
`;
