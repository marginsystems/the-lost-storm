import { SOLID_LIGHT_DECLARE, SOLID_LIGHT_READ } from './solid-light.ts';

export const CHIP_FACETS = {
  room: 1.3,
  spin: 13,
  corners: 5,
  nearest: 0.42,
  farthest: 0.84,
  uneven: 0.7,
  edge: 0.08,
  ridge: 0.5,
  tilt: 0.78,
  front: 0.5,
  key: 1.25,
  shrinkFrom: 0.78,
  seeds: 16,
  dustKey: 0.4,
  dustGain: 1.3,
  dustFrom: 0.15,
  dustFull: 0.3,
} as const;

const TURN: string = (Math.PI * 2).toFixed(4);
const SECTOR: string = ((Math.PI * 2) / CHIP_FACETS.corners).toFixed(4);

export const CHIP_VERTEX: string = `
vec2 chipTurn(float seed, float age) {
  float angle = seed * ${TURN} + (fract(seed * 7.31) - 0.5) * ${(CHIP_FACETS.spin * 2).toFixed(1)} * age;
  return vec2(cos(angle), sin(angle));
}
vec2 chipCorner(vec2 at, vec2 turn, float share) {
  float left = 1.0 - smoothstep(${CHIP_FACETS.shrinkFrom.toFixed(2)}, 1.0, share);
  return vec2(turn.x * at.x - turn.y * at.y, turn.y * at.x + turn.x * at.y) * left * ${CHIP_FACETS.room.toFixed(2)};
}
`;

export const CHIP_FRAGMENT: string = `
${SOLID_LIGHT_DECLARE}
float chipShape(vec2 at, float seed) {
  float inside = 1.0;
  for (int i = 0; i < ${CHIP_FACETS.corners}; i += 1) {
    float corner = float(i);
    float angle = (corner + ${CHIP_FACETS.uneven.toFixed(2)} * hash(vec2(seed, corner))) * ${SECTOR};
    float reach = mix(${CHIP_FACETS.nearest.toFixed(2)}, ${CHIP_FACETS.farthest.toFixed(2)}, hash(vec2(corner, seed + 3.0)));
    inside = min(inside, reach - dot(at, vec2(cos(angle), sin(angle))));
  }
  return smoothstep(0.0, ${CHIP_FACETS.edge.toFixed(2)}, inside);
}
vec3 chipLight(vec2 at, vec2 turn, float seed) {
  ${SOLID_LIGHT_READ}
  float ridge = hash(vec2(seed, 9.0)) * ${TURN};
  vec2 across = vec2(cos(ridge), sin(ridge));
  float side = dot(at, across) > (hash(vec2(seed, 5.0)) - 0.5) * ${CHIP_FACETS.ridge.toFixed(2)} ? 1.0 : -1.0;
  vec2 lean = across * side * ${CHIP_FACETS.tilt.toFixed(2)};
  vec3 facing = normalize(vec3(turn.x * lean.x - turn.y * lean.y, turn.y * lean.x + turn.x * lean.y, ${CHIP_FACETS.front.toFixed(2)}));
  float lit = max(0.0, dot(facing, normalize(vec3(-0.5, 0.75, 0.42))));
  return mix(groundLight, skyLight, 0.5 + 0.5 * facing.y) + keyLight * lit * ${CHIP_FACETS.key.toFixed(2)};
}
vec3 dustLight(float cover) {
  ${SOLID_LIGHT_READ}
  vec3 lit = (skyLight + keyLight * ${CHIP_FACETS.dustKey.toFixed(2)}) * ${CHIP_FACETS.dustGain.toFixed(2)};
  return mix(vec3(1.0), lit, smoothstep(${CHIP_FACETS.dustFrom.toFixed(2)}, ${CHIP_FACETS.dustFull.toFixed(2)}, cover));
}
`;
