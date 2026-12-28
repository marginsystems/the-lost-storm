import { Quaternion, Vector3, type AnimationAction, type Object3D } from 'three';
import { angleBetween } from '../../sim/world/movement.ts';
import type { ActorPose } from './actor-pose.ts';
import type { BodyJoints } from './body-joints.ts';
import { easeInOut } from './motion-blend.ts';
import { CLIP_FOOTWORK, rollLanding } from './clip-footwork.ts';
import { turnInWorld, type TurnSpare } from './root-turn.ts';
import type { StepShape } from './stride-contact.ts';
import { strideLeg, type StrideLeg } from './stride-leg.ts';
import { stepSiblings, type StepSiblings } from './step-siblings.ts';

const STEP = {
  turnStart: 1.8,
  turnFull: 10,
  stepTime: 0.158,
  lateral: 2.5,
  cut: 0.85,
  speed: 5.4,
  launch: 0.145,
  brake: 0.275,
  absorb: 0.048,
  release: 0.092,
  startDrop: 0.078,
  brakeDrop: 0.128,
  turnDrop: 0.115,
  hipLimit: 0.168,
  sideShift: 0.088,
  drive: 0.074,
  sit: 0.082,
  tip: 0.087,
  check: 0.125,
  counter: 0.265,
  spread: 0.115,
  reach: 0.144,
  swing: 0.135,
  lift: 0.117,
  pivotSpeed: 4.4,
  pivotRate: 0.36,
  pivotWidth: 0.195,
  pivotLead: 0.113,
  pivotTravel: 0.085,
  plant: 0.26,
  gather: 0.116,
  quiet: 0.001,
} as const;

const LAND = {
  dive: { catch: 0.5, brace: 0.582, push: 0.625, rise: 0.93, drop: 0.14, tilt: 0.86 },
  tuck: { catch: 0.69, brace: 0.87, push: 0.92, rise: 1, drop: 0.62, tilt: 1.22 },
  tuckRelease: 0.345,
  knees: { start: 0.55, loaded: 0.734, bend: 0.16 },
  lead: 0.38,
  spread: 0.28,
  palm: { spread: 0.473, lead: 0.265, pad: 0.015, push: 0.593, clear: 0.654, wide: 0.54, forward: 0.24 },
  inside: { spread: 0.44, lead: 0.32, wide: 0.5, forward: 0.41 },
  reach: { start: 0.402, loaded: 0.549, release: 0.65, open: 0.488, through: 0.558, drop: 0.536, low: 0.594, out: 0.68, cross: 1.4, front: 0.742, high: 0.875 },
  draw: { start: 0.642, loaded: 0.764, leave: 0.817, spread: 0.65, front: 0.36, lift: 0.26 },
  wrist: 0.113,
  neck: 0.43,
  turn: 0.182,
  open: 0.24,
  throw: 0.155,
  recovery: 0.52,
  stepOver: 0.104,
  pace: 9,
  cross: 0.242,
  settle: 0.715,
} as const;

const TUCK = {
  shoulder: 0.478,
  back: 0.674,
  gather: 0.736,
  seat: 0.788,
  plant: 0.85,
  high: 0.962,
  low: 0.544,
  landing: 0.39,
} as const;

const REEL = {
  load: 0.234,
  release: 0.113,
  depth: 0.154,
  pitch: 0.48,
  shoulder: 0.46,
  look: 0.58,
  stagger: 0.135,
  tuck: 0.104,
  lift: 0.086,
  rise: 0.23,
  reach: 0.58,
  plant: 0.64,
} as const;

const UP: Vector3 = new Vector3(0, 1, 0);

export interface HeroStep {
  readonly shape: StepShape;
  start(animation: string, action: AnimationAction): void;
  restore(): void;
  step(actor: ActorPose, dt: number, before: number, yaw: number, active: boolean, carry: number, floor: number, visible: boolean): void;
}

export function recoverySpan(clip: string, recovery: number): number {
  return rollLanding(CLIP_FOOTWORK.get(clip)) ? Math.max(recovery, LAND.recovery) : recovery;
}

function tuckHeight(phase: number): number {
  const turn: number = easeInOut((phase - TUCK.shoulder) / (TUCK.back - TUCK.shoulder));
  const sit: number = easeInOut((phase - TUCK.gather) / (TUCK.plant - TUCK.gather));
  return TUCK.high + (TUCK.low - TUCK.high) * turn + (TUCK.landing - TUCK.low) * sit;
}

function approach(value: number, goal: number, dt: number): number {
  const time: number = Math.abs(goal) > Math.abs(value) ? STEP.absorb : STEP.release;
  return value + (goal - value) * -Math.expm1(-dt / time);
}

interface Articulation {
  readonly bone: Object3D;
  readonly base: Quaternion;
}

function joint(bone: Object3D | undefined): Articulation | null {
  return bone === undefined ? null : { bone, base: new Quaternion() };
}

interface SupportingArm {
  place(offset: Vector3, weight: number, retain: number): void;
  restore(): void;
}

function supportingArm(root: Object3D, hand: Object3D | undefined): SupportingArm | null {
  const shoulder: Object3D | undefined = root.getObjectByName('upperarm_l') ?? root.getObjectByName('DEF-upper_armL');
  const elbow: Object3D | undefined = root.getObjectByName('lowerarm_l') ?? root.getObjectByName('DEF-forearmL');
  if (shoulder === undefined || elbow === undefined || hand === undefined) return null;
  const arm: StrideLeg = strideLeg(shoulder, elbow, hand);
  const links: Articulation[] = [shoulder, elbow, hand].map((bone: Object3D): Articulation => ({ bone, base: new Quaternion() }));
  return {
    place(offset: Vector3, weight: number, retain: number): void {
      if (retain > 0) for (const link of links) link.base.copy(link.bone.quaternion);
      arm.place(offset, weight);
      if (retain > 0) for (const link of links) link.bone.quaternion.slerp(link.base, retain);
    },
    restore: (): void => arm.restore(),
  };
}

export function createHeroStep(root: Object3D, joints: BodyJoints, scale: number): HeroStep | null {
  const hips: Object3D | undefined = root.getObjectByName('pelvis') ?? root.getObjectByName('DEF-spine');
  if (hips === undefined || hips.parent === null) return null;
  const parent: Object3D = hips.parent;
  const waist: Articulation | null = joint(hips.getObjectByName('DEF-spine001') ?? joints.chest[0]);
  const chest: Articulation | null = joint(joints.upperChest === waist?.bone ? undefined : joints.upperChest);
  const head: Articulation | null = joint(joints.head);
  const hand: Object3D | undefined = root.getObjectByName('hand_l') ?? root.getObjectByName('DEF-handL');
  const arm: SupportingArm | null = supportingArm(root, hand);
  const fingers: Object3D[] = [];
  if (hand !== undefined) {
    for (const name of ['index', 'middle', 'ring', 'pinky']) {
      const tip = hand.getObjectByName(name + '_04_leaf_l') ?? hand.getObjectByName(name + '_03_l');
      if (tip !== undefined) fingers.push(tip);
    }
  }
  const branches: StepSiblings | null = stepSiblings(hips, joints.upperChest ?? hips, joints.head ?? hips);
  const jointsToPose: readonly (Articulation | null)[] = [waist, chest, head];
  const base: Vector3 = new Vector3();
  const side: Vector3 = new Vector3();
  const front: Vector3 = new Vector3();
  const target: Vector3 = new Vector3();
  const palm: Vector3 = new Vector3();
  const press: Vector3 = new Vector3();
  const digit: Vector3 = new Vector3();
  const spare: TurnSpare = { q: new Quaternion(), turn: new Quaternion(), v: new Vector3() };
  const shape = { left: new Vector3(), right: new Vector3(), leftMark: new Vector3(), rightMark: new Vector3(), compact: 0, plant: 0, brace: 0, stepOver: 0, gather: 0 };
  let applied: boolean = false;
  let roll: AnimationAction | null = null;
  let release: number = 0;
  let key: typeof LAND.dive | typeof LAND.tuck = LAND.dive;
  let strike: AnimationAction | null = null;
  let gather: boolean = false;
  let anchored: boolean = false;
  let rate: number = 0;
  let trailing: number = 0;
  let stride: number = 0;
  let speed: number = 0;
  let push: number = 0;
  let brake: number = 0;
  let pivot: number = 0;
  let slide: number = 0;
  let compact: number = 0;
  let reel: number = 0;
  let heel: number = 0;
  let glance: number = 0;
  let lastX: number = 0;
  let lastZ: number = 0;
  const transfer = (actor: ActorPose, dt: number, turned: number, active: boolean, carry: number): void => {
    const dx: number = actor.pos.x - lastX;
    const dz: number = actor.pos.z - lastZ;
    lastX = actor.pos.x;
    lastZ = actor.pos.z;
    if (dt <= 0) return;
    if (!active || Math.hypot(dx, dz) > STEP.cut) {
      if (carry === 0) {
        push = brake = pivot = slide = stride = compact = 0;
        speed = active ? actor.gait : 0;
      }
      return;
    }
    const fast: number = Math.max(speed, actor.gait);
    const launch: number = Math.max(0, actor.gait - speed) / STEP.speed;
    const halt: number = Math.max(0, speed - actor.gait) / STEP.speed;
    const remaining: number = 1 - easeInOut((actor.stoppingIn ?? Infinity) / STEP.brake);
    push = approach(push, Math.min(1, launch * STEP.launch / dt), dt);
    brake = approach(brake, Math.min(1, Math.max(halt * STEP.brake / dt, remaining * fast / STEP.speed)), dt);
    speed = actor.gait;
    const angular: number = easeInOut((Math.abs(turned) / dt - STEP.turnStart) / (STEP.turnFull - STEP.turnStart));
    pivot = approach(pivot, Math.sign(turned) * angular, dt);
    const shuffle: number = easeInOut(angular / STEP.pivotRate) * (1 - easeInOut(speed / STEP.pivotSpeed));
    compact = approach(compact, shuffle, dt);
    const across: number = (dx * side.x + dz * side.z) / (dt * STEP.lateral);
    slide = approach(slide, Math.min(1, Math.max(-1, across)), dt);
    if (Math.max(Math.abs(pivot), Math.abs(slide)) > STEP.quiet) stride = (stride + dt / STEP.stepTime) % 2;
    else stride = 0;
  };

  return {
    shape,
    start(animation: string, action: AnimationAction): void {
      const style = CLIP_FOOTWORK.get(action.getClip().name);
      if (rollLanding(style)) {
        key = LAND[style];
        roll = action;
        release = 0;
        anchored = false;
        rate = trailing = 0;
      } else if (style === 'gather' || animation.startsWith('attack') || animation.startsWith('cast') || animation.startsWith('slam') || animation === 'sweep') {
        strike = action;
        gather = style === 'gather';
      }
    },
    restore(): void {
      if (!applied) return;
      arm?.restore();
      branches?.restore();
      hips.position.copy(base);
      for (const link of jointsToPose) if (link !== null) link.bone.quaternion.copy(link.base);
      applied = false;
    },
    step(actor: ActorPose, dt: number, before: number, yaw: number, active: boolean, carry: number, floor: number, visible: boolean): void {
      side.set(Math.cos(yaw), 0, -Math.sin(yaw));
      front.set(-side.z, 0, side.x);
      transfer(actor, dt, angleBetween(before, yaw), active, carry);
      if (!visible || roll?.enabled !== true) roll = null;
      if (!visible || strike?.enabled !== true) strike = null;
      const phase: number = roll === null ? 0 : roll.time / Math.max(Number.EPSILON, roll.getClip().duration);
      const catchWeight: number = easeInOut((phase - key.catch) / (key.brace - key.catch));
      const stand: number = Math.max(0, (phase - key.push) / (key.rise - key.push));
      release = key === LAND.tuck ? Math.min(stand, release + dt / LAND.tuckRelease) : stand;
      const rise: number = 1 - easeInOut(release);
      const weight: number = roll?.getEffectiveWeight() ?? 0;
      const brace: number = weight * catchWeight * rise;
      if (!visible) reel = heel = glance = 0;
      else if (actor.recoilBearing !== undefined) {
        reel = Math.min(1, reel + dt / REEL.load);
        heel = easeInOut(reel / REEL.rise) * (1 - easeInOut((reel - REEL.rise) / (REEL.reach - REEL.rise)));
        const turnBack: number = angleBetween(yaw, actor.recoilBearing);
        glance = approach(glance, Math.min(REEL.shoulder, Math.max(-REEL.shoulder, turnBack)), dt);
      } else {
        reel = Math.max(0, reel - dt / REEL.release);
        heel = Math.max(0, heel - dt / STEP.absorb);
        glance = reel > 0 ? approach(glance, 0, dt) : 0;
      }
      const load: number = easeInOut(reel);
      const gain: number = active ? 1 : carry;
      const turn: number = pivot * gain;
      const across: number = slide * gain;
      const step: number = Math.max(Math.abs(turn), Math.abs(across));
      shape.compact = compact * gain < STEP.quiet ? 0 : compact * gain;
      const mass: number = Math.max(step, push * gain, brake * gain, shape.compact);
      shape.left.setScalar(0);
      shape.right.setScalar(0);
      shape.plant = Math.max(load, brace, easeInOut(mass / STEP.plant), strike?.getEffectiveWeight() ?? 0);
      shape.gather = !actor.busy && actor.motion === 'still' && strike !== null && gather
        ? Math.sin(Math.PI * strike.getEffectiveWeight()) * STEP.gather * scale : 0;
      shape.brace = brace;
      if (dt > 0) rate = angleBetween(before, yaw) / dt;
      const lift: number = easeInOut((phase - key.brace) / (key.push - key.brace));
      const spin: number = Math.min(1, Math.max(-1, rate / LAND.pace));
      if (release <= 0) trailing = spin;
      const pass: number = easeInOut(release / LAND.cross);
      const follow: number = Math.sin(Math.PI * Math.min(1, Math.max(0, release - LAND.cross) / (LAND.settle - LAND.cross)));
      shape.stepOver = (spin * (1 - pass) - trailing * follow) * lift * brace * LAND.stepOver * scale;
      const tuck: number = key === LAND.tuck && phase > TUCK.shoulder && phase < TUCK.plant
        ? weight * (1 - easeInOut((phase - TUCK.seat) / (TUCK.plant - TUCK.seat))) : 0;
      const diving: boolean = key === LAND.dive && fingers.length > 0;
      const inside: number = diving ? easeInOut(-trailing) : 0;
      const guide = LAND.reach;
      const extend: number = easeInOut((phase - guide.start) / (guide.loaded - guide.start));
      const catchArm: number = inside * (1 - easeInOut((phase - guide.loaded) / (guide.release - guide.loaded)));
      const support: number = Math.max(brace, weight * catchArm * extend);
      const shift: boolean = Math.max(mass, brace, load, Math.abs(glance), tuck) >= STEP.quiet;
      if (!shift && support < STEP.quiet) return;
      const bend: number = key === LAND.dive && brace > 0
        ? LAND.knees.bend * easeInOut((phase - LAND.knees.start) / (LAND.knees.loaded - LAND.knees.start)) : 0;
      const drop: number = (Math.min(STEP.hipLimit, (push * STEP.startDrop + brake * STEP.brakeDrop) * gain + step * STEP.turnDrop) + (key.drop + bend) * brace + load * REEL.depth) * scale;
      const reach: number = (push * STEP.drive - brake * STEP.sit) * gain + LAND.throw * brace;
      base.copy(hips.position);
      branches?.sample();
      if (shift) {
        hips.getWorldPosition(target).addScaledVector(side, (turn + across) * STEP.sideShift * scale).addScaledVector(front, reach * scale);
        target.y -= drop;
        if (tuck > 0) target.y -= Math.max(0, target.y - floor - tuckHeight(phase) * scale) * tuck;
        hips.position.copy(parent.worldToLocal(target));
      }
      for (const link of jointsToPose) if (link !== null) link.base.copy(link.bone.quaternion);
      const lean: number = !shift ? 0 : key === LAND.dive ? weight * easeInOut((phase - key.catch) / (key.push - key.catch)) * rise : brace;
      const pitch: number = (push * STEP.tip - brake * STEP.check) * gain + key.tilt * lean + load * REEL.pitch;
      const twist: number = -turn * STEP.counter + lean * LAND.turn + glance;
      if (waist !== null) {
        turnInWorld(waist.bone, UP, twist, spare);
        turnInWorld(waist.bone, side, pitch * (chest === null ? 1 : 1 - LAND.open), spare);
      }
      if (chest !== null) turnInWorld(chest.bone, side, pitch * LAND.open, spare);
      if (head !== null) {
        turnInWorld(head.bone, side, -pitch * LAND.neck, spare);
        if (glance !== 0) turnInWorld(head.bone, UP, glance * REEL.look, spare);
      }
      branches?.follow();
      const beat: number = Math.sin(Math.PI * stride);
      const advance: number = Math.cos(Math.PI * stride);
      const sweep: number = (turn * STEP.swing + across * STEP.reach) * scale;
      const wide: number = step * STEP.spread * scale;
      if (shape.compact > 0) {
        const lead: number = STEP.pivotTravel * advance * turn;
        shape.leftMark.copy(root.position).addScaledVector(side, STEP.pivotWidth * scale).addScaledVector(front, (STEP.pivotLead - lead) * scale);
        shape.rightMark.copy(root.position).addScaledVector(side, -STEP.pivotWidth * scale).addScaledVector(front, (STEP.pivotLead + lead) * scale);
      }
      shape.left.copy(side).multiplyScalar(wide - sweep * advance);
      shape.right.copy(side).multiplyScalar(-wide + sweep * advance);
      const split: number = (load * REEL.stagger - turn * STEP.reach) * scale;
      shape.left.addScaledVector(front, split);
      shape.right.addScaledVector(front, -split);
      shape.left.y = drop + load * REEL.tuck * scale;
      shape.right.y = drop + (heel * REEL.lift - easeInOut((reel - REEL.plant) / (1 - REEL.plant)) * REEL.depth) * scale;
      shape.stepOver += beat * step * STEP.lift * scale;
      if (support > 0 && arm !== null && hand !== undefined) {
        const mark = diving ? LAND.palm : LAND;
        if (!anchored) {
          const forward: number = mark.lead + inside * LAND.inside.lead;
          const spread: number = mark.spread - inside * LAND.inside.spread;
          palm.copy(root.position).addScaledVector(side, spread * scale).addScaledVector(front, forward * scale);
          palm.y = floor + LAND.wrist * scale;
          anchored = phase >= key.brace;
        }
        hand.getWorldPosition(target);
        press.copy(palm);
        if (diving) {
          const grip = LAND.palm;
          const rising: number = easeInOut((phase - grip.push) / (grip.clear - grip.push));
          const forward: number = grip.forward + inside * LAND.inside.forward;
          const spread: number = grip.wide - inside * LAND.inside.wide;
          press.copy(root.position).addScaledVector(side, spread * scale).addScaledVector(front, forward * scale).lerp(palm, 1 - rising);
          press.y = palm.y;
          if (inside > 0) {
            const draw = LAND.draw;
            const drawBack: number = inside * easeInOut((phase - draw.start) / (draw.loaded - draw.start)) * (1 - easeInOut((phase - draw.leave) / (key.rise - draw.leave)));
            const over: number = inside * (1 - easeInOut((phase - guide.drop) / (guide.low - guide.drop)));
            const arc: number = guide.out - guide.cross * easeInOut((phase - guide.open) / (guide.through - guide.open));
            press.addScaledVector(side, (draw.spread * drawBack + arc * over) * scale);
            press.addScaledVector(front, (draw.front * drawBack + guide.front * over) * scale);
            press.y += (draw.lift * drawBack + guide.high * over) * scale;
          }
          for (const finger of fingers) press.y = Math.max(press.y, floor + target.y - finger.getWorldPosition(digit).y + grip.pad * scale);
        }
        arm.place(target.subVectors(press, target), support, catchArm * (1 - extend));
      }
      branches?.grip();
      applied = true;
    },
  };
}
