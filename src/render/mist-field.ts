import type { Vec2 } from '../../sim/math.ts';

export const MIST = {
  span: 56,
  edgeStart: 0.8,
  edgeEnd: 0.9,
  pocketStill: 2.2,
  pocketMoving: 3.6,
  pocketSoftness: 0.45,
  reachMin: 3.2,
  reachMax: 14,
  behind: 0.8,
  widthNear: 2.2,
  widthFar: 4.6,
  widthSoftness: 0.5,
  goingAbove: 0.2,
  momentumRise: 0.42,
  momentumFall: 0.75,
  channelShare: 3,
  openStiffness: 70,
  openDamping: 15,
  closeStiffness: 2.6,
  closeDamping: 3.1,
  linger: 0.7,
  dirStiffness: 13,
  dirDamping: 7.2,
  lookShare: 0.35,
  settleBelow: 0.05,
  springStep: 1 / 90,
  gustMinWait: 7,
  gustMaxWait: 14,
  gustFirstWait: 5,
  gustAbove: 0.3,
  gustReach: 21,
  gustWidth: 1.5,
  gustSpread: [0.7, 1.6],
  gustRise: 0.45,
  gustHold: 1.3,
  gustAim: 70,
  gustSwing: 25,
  eddies: 3,
  eddyEvery: 0.9,
  eddyLife: 2.6,
  eddySpin: 1.4,
  eddyRadius: 2.2,
  eddyBehind: 1.6,
  eddyTurnBoost: 2.5,
  eddyAbove: 0.25,
  wake: { lying: 0.8, peak: 7, swell: 0.42, softness: 0.85 },
  rim: { ripple: 1.3, rippleStrength: 0.3, strength: 1, width: 0.55, widthGrow: 0.12, drift: 1.6, last: 1.6 },
} as const;

const DEGREES: number = Math.PI / 180;

export interface MistField {
  readonly cells: number;
  readonly cell: number;
  readonly value: Float32Array;
  readonly speed: Float32Array;
  readonly held: Float32Array;
  readonly age: Float32Array;
  readonly bytes: Uint8Array;
}

export interface GustAim {
  readonly dir: Vec2;
  readonly aimed: boolean;
}

export interface Gust {
  readonly dir: Vec2;
  readonly aimed: boolean;
  phase: number;
  strength: number;
}

export interface Eddy {
  readonly at: Vec2;
  readonly spin: number;
  life: number;
}

export interface MistDrive {
  readonly dir: Vec2;
  readonly dirVelocity: Vec2;
  momentum: number;
  gustWait: number;
  gust: Gust | null;
  eddyWait: number;
  readonly eddies: Eddy[];
  lastDir: Vec2;
  wake: number | null;
}

export interface MistInput {
  readonly hero: Vec2;
  readonly speed: number;
  readonly maxSpeed: number;
  readonly moveDir: Vec2 | null;
  readonly look: Vec2 | null;
  readonly finds: readonly Vec2[];
  readonly wake: number | null;
  readonly dt: number;
  readonly random: () => number;
}

export function createMistField(cells: number): MistField {
  const count: number = cells * cells;
  return { cells, cell: MIST.span / cells, value: new Float32Array(count), speed: new Float32Array(count), held: new Float32Array(count), age: new Float32Array(count), bytes: new Uint8Array(count) };
}

export function createMistDrive(): MistDrive {
  return { dir: { x: 0, z: 1 }, dirVelocity: { x: 0, z: 0 }, momentum: 0, gustWait: MIST.gustFirstWait, gust: null, eddyWait: MIST.eddyEvery, eddies: [], lastDir: { x: 0, z: 1 }, wake: null };
}

function unit(x: number, z: number): Vec2 | null {
  const size: number = Math.hypot(x, z);
  return size > 1e-6 ? { x: x / size, z: z / size } : null;
}

function smooth(edge0: number, edge1: number, value: number): number {
  const t: number = Math.min(1, Math.max(0, (value - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function mix(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function going(input: Pick<MistInput, 'speed' | 'maxSpeed'>): number {
  return Math.min(1, Math.max(0, input.speed / Math.max(input.maxSpeed, 1e-3)));
}

export function wantedDir(drive: Pick<MistDrive, 'dir'>, input: Pick<MistInput, 'moveDir' | 'look'>): Vec2 {
  const move: Vec2 | null = input.moveDir;
  const look: Vec2 | null = input.look;
  if (move === null) return drive.dir;
  if (look === null) return move;
  return unit(move.x * (1 - MIST.lookShare) + look.x * MIST.lookShare, move.z * (1 - MIST.lookShare) + look.z * MIST.lookShare) ?? move;
}

function swing(drive: MistDrive, target: Vec2, dt: number): void {
  const steps: number = Math.max(1, Math.ceil(dt / MIST.springStep));
  const step: number = dt / steps;
  let x: number = drive.dir.x;
  let z: number = drive.dir.z;
  let vx: number = drive.dirVelocity.x;
  let vz: number = drive.dirVelocity.z;
  for (let index: number = 0; index < steps; index += 1) {
    vx += ((target.x - x) * MIST.dirStiffness - vx * MIST.dirDamping) * step;
    vz += ((target.z - z) * MIST.dirStiffness - vz * MIST.dirDamping) * step;
    x += vx * step;
    z += vz * step;
  }
  const dir: Vec2 = unit(x, z) ?? drive.dir;
  drive.dir.x = dir.x;
  drive.dir.z = dir.z;
  drive.dirVelocity.x = vx;
  drive.dirVelocity.z = vz;
}

export function stepMomentum(momentum: number, pace: number, dt: number): number {
  const next: number = pace > MIST.goingAbove ? momentum + MIST.momentumRise * pace * dt : momentum - MIST.momentumFall * dt;
  return Math.min(1, Math.max(0, next));
}

function rotate(dir: Vec2, angle: number): Vec2 {
  const c: number = Math.cos(angle);
  const s: number = Math.sin(angle);
  return { x: dir.x * c - dir.z * s, z: dir.x * s + dir.z * c };
}

export function gustAim(dir: Vec2, hero: Vec2, finds: readonly Vec2[], random: () => number): GustAim {
  const ahead: Vec2[] = finds.flatMap((find: Vec2): Vec2[] => {
    const toward: Vec2 | null = unit(find.x - hero.x, find.z - hero.z);
    return toward !== null && toward.x * dir.x + toward.z * dir.z >= Math.cos(MIST.gustAim * DEGREES) ? [toward] : [];
  });
  const found: Vec2 | undefined = ahead[0];
  return found === undefined ? { dir: rotate(dir, (random() * 2 - 1) * MIST.gustSwing * DEGREES), aimed: false } : { dir: found, aimed: true };
}

function stepGust(drive: MistDrive, input: MistInput): void {
  const gust: Gust | null = drive.gust;
  if (gust !== null) {
    gust.phase += input.dt;
    gust.strength = gust.phase < MIST.gustRise ? smooth(0, MIST.gustRise, gust.phase) : gust.phase < MIST.gustRise + MIST.gustHold ? 1 : 0;
    if (gust.strength <= 0) drive.gust = null;
    return;
  }
  if (drive.momentum < MIST.gustAbove) return;
  drive.gustWait -= input.dt;
  if (drive.gustWait > 0) return;
  drive.gustWait = mix(MIST.gustMinWait, MIST.gustMaxWait, input.random());
  drive.gust = { ...gustAim(drive.dir, input.hero, input.finds, input.random), phase: 0, strength: 0 };
}

function stepEddies(drive: MistDrive, input: MistInput, pace: number): void {
  let kept: number = 0;
  for (const eddy of drive.eddies) {
    eddy.life -= input.dt / MIST.eddyLife;
    if (eddy.life > 0) {
      drive.eddies[kept] = eddy;
      kept += 1;
    }
  }
  drive.eddies.length = kept;
  const turn: number = drive.lastDir.x * drive.dir.z - drive.lastDir.z * drive.dir.x;
  drive.lastDir.x = drive.dir.x;
  drive.lastDir.z = drive.dir.z;
  if (pace < MIST.eddyAbove || drive.eddies.length >= MIST.eddies) return;
  drive.eddyWait -= input.dt * pace * (1 + Math.abs(turn) * MIST.eddyTurnBoost / Math.max(input.dt, 1e-3));
  if (drive.eddyWait > 0) return;
  drive.eddyWait = MIST.eddyEvery;
  const side: number = turn === 0 ? (input.random() < 0.5 ? -1 : 1) : Math.sign(turn);
  const at: Vec2 = { x: input.hero.x - drive.dir.x * MIST.eddyBehind - drive.dir.z * side * 0.6, z: input.hero.z - drive.dir.z * MIST.eddyBehind + drive.dir.x * side * 0.6 };
  drive.eddies.push({ at, spin: side * MIST.eddySpin * mix(0.6, 1, pace), life: 1 });
}

export function stepDrive(drive: MistDrive, input: MistInput): void {
  drive.wake = input.wake;
  const pace: number = going(input);
  drive.momentum = stepMomentum(drive.momentum, pace, input.dt);
  const wanted: Vec2 = wantedDir(drive, input);
  if (drive.momentum < MIST.settleBelow) {
    drive.dir.x = wanted.x;
    drive.dir.z = wanted.z;
    drive.dirVelocity.x = 0;
    drive.dirVelocity.z = 0;
  } else swing(drive, wanted, input.dt);
  stepGust(drive, input);
  stepEddies(drive, input, pace);
}

export function wakePocket(front: number): number {
  const { lying, peak, swell } = MIST.wake;
  const out: number = 1 - (1 - smooth(0, swell, front)) ** 2;
  return lying + (peak - lying) * out - (peak - MIST.pocketStill) * smooth(swell, 1, front);
}

type ClearingDrive = Pick<MistDrive, 'dir' | 'momentum' | 'gust' | 'wake'>;

interface ClearingBasis {
  readonly dir: Vec2;
  readonly pocket: number;
  readonly softness: number;
  readonly reach: number;
  readonly widthScale: number;
  readonly channelScale: number;
  readonly gust: Gust | null;
  readonly furthest: number;
}

function clearingBasis(drive: ClearingDrive): ClearingBasis {
  const m: number = drive.momentum;
  const pocket: number = drive.wake === null ? mix(MIST.pocketStill, MIST.pocketMoving, m) : wakePocket(drive.wake);
  const softness: number = drive.wake === null ? MIST.pocketSoftness : mix(MIST.wake.softness, MIST.pocketSoftness, smooth(MIST.wake.swell, 1, drive.wake));
  const reach: number = mix(MIST.reachMin, MIST.reachMax, m);
  const gust: Gust | null = drive.gust !== null && drive.gust.strength > 0 ? drive.gust : null;
  const widthScale: number = mix(0.55, 1, m);
  const channelScale: number = Math.min(1, m * MIST.channelShare);
  const channelEnd: number = channelScale > 0 ? Math.hypot(reach, MIST.widthFar * widthScale) : 0;
  const gustEnd: number = gust === null ? 0 : Math.hypot(MIST.gustReach, MIST.gustWidth * MIST.gustSpread[1]);
  return { dir: drive.dir, pocket, softness, reach, widthScale, channelScale, gust, furthest: Math.max(pocket, channelEnd, gustEnd) };
}

function clearingFrom(basis: ClearingBasis, dx: number, dz: number): number {
  const { dir, pocket, softness, reach } = basis;
  const around: number = 1 - smooth(pocket * (1 - softness), pocket, Math.hypot(dx, dz));
  const along: number = dx * dir.x + dz * dir.z;
  const across: number = Math.abs(dz * dir.x - dx * dir.z);
  const width: number = mix(MIST.widthNear, MIST.widthFar, Math.min(1, Math.max(0, along / reach))) * basis.widthScale;
  const lane: number = smooth(-MIST.behind, 0, along) * (1 - smooth(reach * 0.65, reach, along)) * (1 - smooth(width * (1 - MIST.widthSoftness), width, across));
  const channel: number = lane * basis.channelScale;
  const gust: Gust | null = basis.gust;
  let glimpse: number = 0;
  if (gust !== null) {
    const g: number = dx * gust.dir.x + dz * gust.dir.z;
    const off: number = Math.abs(dz * gust.dir.x - dx * gust.dir.z);
    const w: number = MIST.gustWidth * mix(...MIST.gustSpread, Math.min(1, Math.max(0, g / MIST.gustReach)));
    glimpse = gust.strength * smooth(0, 2, g) * (1 - smooth(MIST.gustReach * 0.75, MIST.gustReach, g)) * (1 - smooth(w * 0.4, w, off));
  }
  return Math.max(around, channel, glimpse);
}

export function clearing(drive: ClearingDrive, dx: number, dz: number): number {
  return clearingFrom(clearingBasis(drive), dx, dz);
}

function wrapped(offset: number, span: number): number {
  return offset - span * Math.round(offset / span);
}

function relax(field: MistField, index: number, goal: number, dt: number): void {
  const value: number = field.value[index] ?? 0;
  let speed: number = field.speed[index] ?? 0;
  const opening: boolean = goal > value;
  const stiffness: number = opening ? MIST.openStiffness : MIST.closeStiffness;
  const damping: number = opening ? MIST.openDamping : MIST.closeDamping;
  speed += ((goal - value) * stiffness - speed * damping) * dt;
  const next: number = Math.min(1, Math.max(0, value + speed * dt));
  field.value[index] = next;
  field.speed[index] = next <= 0 || next >= 1 ? 0 : speed;
  field.bytes[index] = Math.round(next * 255);
}

export function stepField(field: MistField, drive: MistDrive, hero: Vec2, dt: number): number {
  const basis: ClearingBasis = clearingBasis(drive);
  const reached: number = basis.furthest * basis.furthest;
  let worked: number = 0;
  const half: number = MIST.span / 2;
  const steps: number = Math.max(1, Math.ceil(dt / MIST.springStep));
  const step: number = dt / steps;
  for (let row: number = 0; row < field.cells; row += 1) {
    const dz: number = wrapped((row + 0.5) * field.cell - hero.z, MIST.span);
    for (let col: number = 0; col < field.cells; col += 1) {
      const index: number = row * field.cells + col;
      const dx: number = wrapped((col + 0.5) * field.cell - hero.x, MIST.span);
      const edge: number = Math.max(Math.abs(dx), Math.abs(dz)) / half;
      if (edge >= MIST.edgeEnd) {
        field.value[index] = 0;
        field.speed[index] = 0;
        field.held[index] = 0;
        field.bytes[index] = 0;
        continue;
      }
      const beyond: boolean = dx * dx + dz * dz > reached;
      const held: number = field.held[index] ?? 0;
      if (beyond && held === 0 && field.value[index] === 0) continue;
      worked += 1;
      const stamp: number = beyond ? 0 : clearingFrom(basis, dx, dz) * (1 - smooth(MIST.edgeStart, MIST.edgeEnd, edge));
      const age: number = field.age[index] ?? 0;
      if (stamp >= held) {
        field.held[index] = stamp;
        field.age[index] = 0;
      } else {
        field.age[index] = age + dt;
        if (age + dt > MIST.linger) field.held[index] = stamp;
      }
      const goal: number = field.held[index] ?? stamp;
      for (let sub: number = 0; sub < steps; sub += 1) relax(field, index, goal, step);
    }
  }
  return worked;
}

export function sampleField(field: MistField, at: Vec2): number {
  const col: number = Math.floor((((at.x % MIST.span) + MIST.span) % MIST.span) / field.cell);
  const row: number = Math.floor((((at.z % MIST.span) + MIST.span) % MIST.span) / field.cell);
  return field.value[row * field.cells + col] ?? 0;
}

export interface WakeRim {
  readonly radius: number;
  readonly strength: number;
  readonly width: number;
}

export function wakeRim(stir: number, front: number): WakeRim {
  const { ripple, rippleStrength, strength, width, widthGrow, drift, last } = MIST.rim;
  if (front > 0) {
    const radius: number = wakePocket(Math.min(front, MIST.wake.swell)) + drift * smooth(MIST.wake.swell, 1, front);
    return { radius, strength: strength * Math.sin(Math.PI * Math.min(1, front / (MIST.wake.swell * last))), width: width + radius * widthGrow };
  }
  const stirred: number = Math.min(1, Math.max(0, stir));
  return { radius: MIST.wake.lying + ripple * smooth(0, 1, stirred), strength: rippleStrength * Math.sin(Math.PI * stirred), width };
}
