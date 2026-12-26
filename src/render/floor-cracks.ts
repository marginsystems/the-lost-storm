export const FLOOR_CRACKS = {
  lanes: 9,
  plates: 4.2,
  lipX: 0.018,
  lipY: 0.022,
  lip: 0.55,
} as const;

const glsl = (value: number): string => value.toFixed(4);

export const FLOOR_CRACKS_GLSL: string = `
float cracked(vec2 p) {
  vec2 q = p + (vec2(decalNoise(p * 13.0 + uSeed), decalNoise(p * 13.0 - uSeed)) - 0.5) * 0.05;
  float far = length(q);
  if (far > 1.1) return 0.0;
  float growth = 1.0 - smoothstep(uGrown - 0.1, uGrown + 0.02, far * 0.92);
  if (growth == 0.0) return 0.0;
  vec2 grid = q * ${glsl(FLOOR_CRACKS.plates)} + uSeed;
  vec2 cell = floor(grid);
  float near = 8.0;
  vec2 mine = vec2(0.0);
  float own = 0.0;
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec2 at = cell + vec2(float(i), float(j));
    vec2 off = at + 0.5 + (vec2(decalHash(at), decalHash(at + 7.1)) - 0.5) * 0.9 - grid;
    float away = length(off);
    if (away >= near) continue;
    near = away;
    mine = off;
    own = decalHash(at + 3.3);
  }
  float seam = 8.0;
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec2 at = cell + vec2(float(i), float(j));
    vec2 off = at + 0.5 + (vec2(decalHash(at), decalHash(at + 7.1)) - 0.5) * 0.9 - grid;
    vec2 between = off - mine;
    float span = length(between);
    if (span > 0.001) seam = min(seam, dot((off + mine) * 0.5, between) / span);
  }
  float open = 1.0 - smoothstep(0.05, 0.6, far);
  float broken = (1.0 - smoothstep(0.01, 0.012 + 0.085 * open, seam)) * (1.0 - smoothstep(0.4, 0.62, far + (own - 0.5) * 0.44));
  float lane = (atan(q.x, q.y) / 6.2831853 + 0.5) * ${glsl(FLOOR_CRACKS.lanes)};
  float id = floor(lane);
  float bends = far * 5.5;
  float bend = floor(bends);
  float jag = mix(decalHash(vec2(bend + 0.5, id + uSeed.x)), decalHash(vec2(bend + 1.5, id + uSeed.x)), fract(bends)) - 0.5;
  float middle = 0.5 + (decalHash(vec2(id + 1.3, uSeed.x)) - 0.5) * 0.4 + jag * 0.42;
  float reach = mix(0.5, 1.02, decalHash(vec2(id + 5.7, uSeed.y)));
  float wide = mix(0.022, 0.003, min(1.0, far / reach));
  float across = abs(fract(lane) - middle) * 6.2831853 * far / ${glsl(FLOOR_CRACKS.lanes)};
  float ray = (1.0 - smoothstep(wide * 0.45, wide, across)) * (1.0 - smoothstep(reach * 0.75, reach, far)) * smoothstep(0.12, 0.3, far) * step(0.38, decalHash(vec2(id + 9.1, uSeed.x)));
  float sunk = (1.0 - smoothstep(0.1, 0.5, far)) * 0.62 * own * own;
  return max(max(broken, ray), sunk) * growth;
}
float crackLip(vec2 p, float here) {
  return max(0.0, cracked(p - vec2(${glsl(FLOOR_CRACKS.lipX)}, ${glsl(FLOOR_CRACKS.lipY)})) - here) * ${glsl(FLOOR_CRACKS.lip)};
}
`;
