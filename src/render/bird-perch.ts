import { filledShader } from './glsl.ts';
import type { LifeGroup } from './life-kinds.ts';
import type { Creature, Hero } from './life-motion.ts';

export const BIRD_PERCH = {
  wing: { rootX: 0.06, rootZ: 0.02, turn: 1.42, long: 0.74, narrow: 0.5, raise: 0.06, droop: 0.9 },
  stand: { lift: 0.2, lean: 0.3, neck: 0.22, tuck: -0.1, hip: -0.03, short: 0.8, plump: 1.35 },
  sit: { folded: -1, fold: 4, turn: 5, peckShare: 0.55, peck: 0.9, dips: 2, dip: 0.62 },
  flock: { apart: 0.07, spread: 0.08, calm: 3 },
} as const;

const HEAD: { readonly from: Point; readonly to: Point; readonly ring: readonly Point[] } = {
  from: [0, 0.05, 0.16],
  to: [0, 0.05, 0.42],
  ring: [[0.07, 0.065, 0.29], [0, 0.14, 0.27], [-0.07, 0.065, 0.29], [0, 0, 0.29]],
};

const LEG: { readonly x: number; readonly z: number; readonly half: number; readonly toe: number } = { x: 0.045, z: 0.03, half: 0.012, toe: 0.09 };

type Point = readonly [number, number, number];
type AddTriangle = (a: Point, b: Point, c: Point, limbs?: Point) => void;

export interface Flock {
  readonly flee: number;
  at: number;
}

const VERTEX: string = `
float birdFold = smoothstep( 0.0, 1.0, -aPose.y );
float birdReach = abs( transformed.x );
if ( limb > 0.5 ) {
  float birdAngle = limb * ( max( 0.0, aPose.y ) * uSwing * sin( aPose.x ) + uRest ) * ( 1.0 - birdFold );
  vec3 birdOpen = vec3( birdReach * cos( birdAngle ), transformed.y + birdReach * sin( birdAngle ), transformed.z );
  vec2 birdArm = vec2( birdReach - $wing.rootX$, transformed.z - $wing.rootZ$ ) * mix( vec2( 1.0 ), vec2( $wing.long$, $wing.narrow$ ), birdFold );
  float birdTurn = birdFold * $wing.turn$;
  float birdOut = birdArm.x * cos( birdTurn ) + birdArm.y * sin( birdTurn );
  vec3 birdShut = vec3( $wing.rootX$ + birdOut, transformed.y + $wing.raise$ - max( 0.0, birdOut ) * $wing.droop$, $wing.rootZ$ + birdArm.y * cos( birdTurn ) - birdArm.x * sin( birdTurn ) );
  vec3 birdLaid = mix( birdOpen, birdShut, birdFold );
  transformed = vec3( sign( transformed.x ) * birdLaid.x, birdLaid.yz );
}
if ( limb < -0.5 ) transformed = mix( vec3( transformed.x, $stand.hip$, $stand.tuck$ ), transformed, birdFold );
else {
  transformed.y += birdFold * $stand.lean$ * min( transformed.z, $stand.neck$ );
  transformed.xz *= mix( vec2( 1.0 ), vec2( $stand.plump$, $stand.short$ ), birdFold );
}
transformed.y += birdFold * $stand.lift$;
`;

export const BIRD_VERTEX: string = filledShader(VERTEX, BIRD_PERCH);

export function addBirdParts(add: AddTriangle): void {
  HEAD.ring.forEach((point: Point, index: number): void => {
    const next: Point = HEAD.ring[(index + 1) % HEAD.ring.length] ?? point;
    add(HEAD.to, next, point);
    add(HEAD.from, point, next);
  });
  const foot: number = -BIRD_PERCH.stand.lift;
  for (const side of [-1, 1]) {
    const x: number = side * LEG.x;
    add([x - LEG.half, BIRD_PERCH.stand.hip, LEG.z], [x + LEG.half, BIRD_PERCH.stand.hip, LEG.z], [x, foot, LEG.z], [0, 0, -1]);
    add([x - LEG.toe / 2, foot, LEG.z + LEG.toe], [x + LEG.toe / 2, foot, LEG.z + LEG.toe], [x, foot, LEG.z - LEG.toe / 2], [-1, -1, -1]);
  }
}

export function flockOf(group: LifeGroup, flee: number): Flock {
  return { flee: group.flee ?? flee, at: Number.NEGATIVE_INFINITY };
}

export function nerveOf(index: number, share: number): number {
  return index * BIRD_PERCH.flock.apart + share * BIRD_PERCH.flock.spread;
}

export function isStartled(bird: Creature, hero: Hero, time: number): boolean {
  const flock: Flock = bird.flock;
  const near: boolean = Math.hypot(bird.pos.x - hero.x, bird.pos.z - hero.z) < flock.flee;
  if (near && (time < flock.at || time - flock.at > BIRD_PERCH.flock.calm)) flock.at = time;
  const since: number = time - flock.at;
  return since >= bird.nerve && since <= BIRD_PERCH.flock.calm;
}

export function sit(bird: Creature, dt: number): void {
  const { folded, fold, turn }: Readonly<Record<'folded' | 'fold' | 'turn', number>> = BIRD_PERCH.sit;
  bird.flap += (folded - bird.flap) * Math.min(1, fold * dt);
  bird.yaw += Math.atan2(Math.sin(bird.angle - bird.yaw), Math.cos(bird.angle - bird.yaw)) * Math.min(1, turn * dt);
  bird.peck = Math.max(0, bird.peck - dt);
}

export function dipOf(bird: Creature): number {
  const folded: number = Math.max(0, -bird.flap);
  const swing: number = Math.sin(Math.PI * BIRD_PERCH.sit.dips * bird.peck / BIRD_PERCH.sit.peck);
  return BIRD_PERCH.sit.dip * swing * swing * folded;
}
