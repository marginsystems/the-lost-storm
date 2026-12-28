import { heldBlade } from './blade-sampler.ts';
import { bootContact, type BootContact } from './boot-contact.ts';
import { strideContact, type StrideContact } from './stride-contact.ts';
import { sharedGaits, strideSample, type StrideSample } from './stride-sample.ts';
import { easeInOut } from './motion-blend.ts';
import { createClipPlayer, type ClipPlayer, type Resume as HeldClip } from './clip-player.ts';
import { createWakeLayer, type WakeLayer } from './wake-layer.ts';
import { RIG_FINISHES } from '../../sim/content/encounter-looks.ts';
import type { AnimationAction, AnimationClip, Box3, Color, Object3D } from 'three';
import type { FlightBody } from './flight-body.ts';
import { floorBody } from './floor-rest.ts';
import { createFlightBody } from './flight-body.ts';
import { turnRoot } from './root-turn.ts';
import { wakeClipTime, type WakePose } from './wake-pose.ts';
import { MAGE_RIG } from '../../sim/mage-looks.ts';
import { clamp } from '../../sim/math.ts';
import { sweepBearing, type ActorPose, type ActorView, type SyncOptions } from './actor-pose.ts';
export type { ActorPose, ActorView, SyncOptions } from './actor-pose.ts';
export { poseOf } from './actor-pose.ts';
import type { Chance } from './actor-clips.ts';
import { bodyClip, gaitClip, idleClip, nextActionClip, restSet, standingClip } from './actor-clips.ts';
import { createStandRest, type RestCue, type StandRest } from './stand-rest.ts';
import { strideTurn, type StrideTurn } from './stride-turn.ts';
import { CLIP_FOOTWORK, rollLanding } from './clip-footwork.ts';
import { createTurnStep, TURN_STEP, type TurnStep } from './turn-step.ts';
import { angleBetween } from '../../sim/world/movement.ts';
import { bodyJoints, struckJoints, type BodyJoints } from './body-joints.ts';
import { createBodyFall, type BodyFall, type FallStart, type Tumble } from './body-fall.ts';
import type { Landing } from './fall-dust.ts';
import { createBodyRecoil, type Blow, type BodyRecoil } from './body-recoil.ts';
import type { GuardWeight } from './guard-weight.ts';
import { enemyTiming, STRIKE_ARC, strikeArc, strikeTiming, type StrikeTiming } from './strike-arc.ts';
import { createStrikePose, type StrikePose } from './strike-pose.ts';
import { createSwordReach, type SwordReach, type SwordStep } from './sword-reach.ts';
import { swordStride } from './sword-stride.ts';
import { heroClearance, type HeroClearance } from './hero-clearance.ts';
import { createSpinLean, type SpinLean } from './spin-lean.ts';
import type { ActionClip, GaitClip, RigInstance } from './character-loader.ts';
import type { ClipKind, GaitChoice, KnockPose } from './locomotion.ts';
import { chooseGait, clipKindOf, knockPose } from './locomotion.ts';
import { createBodyGlow, type BodyGlow } from './body-glow.ts';
import { createBodyShadow, type BodyShadow } from './body-shadow.ts';
import type { ContactShadowPool } from './contact-shadow.ts';
import { actorBounds } from './actor-bounds.ts';
import { createWakeGrounding, type WakeGrounding } from './wake-grounding.ts';
import type { Spring } from '../hud/character-spring.ts';
import { springTo, stepSpring } from '../hud/character-spring.ts';
import { headReader } from './head-top.ts';
import { spinBalance, type SpinBalance } from './spin-balance.ts';
import type { SpinPose } from './spin-view.ts';
import { createSpinBrake, type SpinBrake } from './spin-brake.ts';
import { continueSpin, endSpin, enterSpin, type SpinPlayback } from './spin-clips.ts';
import { createRunningLean, RUNNING_LEAN, type RunningLean } from './running-lean.ts';
import { createHeroDrive, type HeroDrive } from './hero-drive.ts';
import { createActionCarry, type ActionCarry } from './action-carry.ts';
import { strikeClock } from './strike-pace.ts';
import { heroStrike, strikeBias } from './hero-strike.ts';
import { createHeroStep, recoverySpan, type HeroStep } from './hero-step.ts';
import { ACTOR, fallAt, liftAt } from './actor-tuning.ts';
export { ACTOR, easeIn, fallAt, liftAt } from './actor-tuning.ts';

interface Resume extends HeldClip {
  readonly oneShot: number;
}

interface Glance {
  readonly from: number;
  readonly span: number;
  left: number;
}

export { easeInOut } from './motion-blend.ts';

export function actorPaceTarget(dead: boolean, held: boolean, tempo: number): number {
  if (dead) return 1;
  if (held) return ACTOR.heldPace;
  return clamp(tempo, ACTOR.heldPace, 1);
}

export function idleClipRate(rig: RigInstance, stand: AnimationClip | null): number {
  return stand === null ? rig.def.idleRate : 1;
}

function gaitTransition(rig: RigInstance, previous: AnimationAction, played: AnimationClip | null, choice: GaitChoice | null, weighted: boolean): number {
  if (!weighted) return ACTOR.locomotionFade;
  if (choice === null && previous.getClip() === played) {
    previous.timeScale = Math.min(previous.timeScale, ACTOR.plantRate);
    return ACTOR.plantFade;
  }
  if (choice !== null && standingClip(rig, previous.getClip())) return ACTOR.pushOffFade;
  return ACTOR.locomotionFade;
}

interface CalmStep {
  readonly dt: number;
  readonly still: boolean;
}

interface StridePlayer {
  begin(): void;
  play(actor: ActorPose, weighted: boolean, recovering: boolean, stand: AnimationClip | null, pace: number, turning: number, calm: CalmStep | null): void;
  jog(): number;
}

function stridePlayer(rig: RigInstance, clips: ClipPlayer, scale: number, grounded: boolean, chance: Chance): StridePlayer {
  const rest: StandRest = createStandRest(chance, false);
  let rested: boolean = false;
  let lastWeight: number = 0;
  let gaitIndex: number = -1;
  let jogging: AnimationAction | undefined;
  let playedGait: AnimationClip | null = null;
  const play = (actor: ActorPose, weighted: boolean, recovering: boolean, stand: AnimationClip | null, pace: number, turning: number, calm: CalmStep | null): void => {
    const gaitSpeed: number = Math.max(actor.gait, turning * TURN_STEP.gait);
    const held: GaitClip | undefined = rig.clips.gaits[gaitIndex];
    const finishing: boolean = weighted && grounded && actor.stoppingIn !== undefined && actor.stoppingIn < ACTOR.plantFade * 2;
    const choice: GaitChoice | null = finishing && held !== undefined && held.clip.name === 'Jog_Fwd_Loop' && actor.gait > 0
      ? { index: gaitIndex, rate: actor.gait / (held.groundSpeed * scale) }
      : chooseGait(rig.clips.gaits, scale, gaitSpeed, gaitIndex);
    const gait: GaitClip | undefined = choice === null ? undefined : rig.clips.gaits[choice.index];
    const fade: number = recovering ? ACTOR.recoverFade : gaitTransition(rig, clips.current(), playedGait, choice, weighted);
    if (choice === null || gait === undefined) {
      lastWeight = 0;
      rested = calm !== null;
      const cue: RestCue | null = calm === null ? null : rest.step(calm.dt, { set: restSet(rig), holding: rig.holding, still: calm.still });
      if (cue === null) clips.play(stand ?? idleClip(rig), fade, idleClipRate(rig, stand), false, false);
      else clips.play(cue.clip, cue.fade, 1, cue.once, false);
      return;
    }
    const next: AnimationClip = gaitClip(rig, gait);
    const keepPhase: boolean = next !== playedGait && clips.current().getClip() === playedGait
      && (weighted || ((rig.def.gaits[gaitIndex]?.stride ?? 0) > 0 && (rig.def.gaits[choice.index]?.stride ?? 0) > 0));
    gaitIndex = choice.index;
    playedGait = next;
    const short: number = rig.clips.gaits.length === 1 ? ACTOR.shortStride : next.name === 'Jog_Fwd_Loop' ? ACTOR.jogStride : ACTOR.walkStride;
    const target: number = weighted && grounded ? Math.min(1, gaitSpeed / short) : 1;
    if (actor.plant === undefined) lastWeight = target;
    const amount: number = Math.max(target, lastWeight * (actor.plant ?? 0));
    const rate: number = (choice.rate / amount) * (1 + turning * (grounded ? ACTOR.pivotBoost : TURN_STEP.quicken - 1));
    clips.play(next, fade, rate / (weighted && grounded ? pace : 1), false, false, keepPhase);
    if (grounded && next.name === 'Jog_Fwd_Loop') jogging = clips.current();
    if (grounded) clips.stride(stand ?? idleClip(rig), amount);
  };
  const begin = (): void => {
    if (!rested) rest.reset();
    rested = false;
  };
  return { begin, play, jog: (): number => jogging?.getEffectiveWeight() ?? 0 };
}

function primeClips(rig: RigInstance, fall: BodyFall): void {
  fall.prepare();
  for (const clip of rig.clips.death) rig.mixer.clipAction(clip);
  for (const clip of rig.clips.hit) rig.mixer.clipAction(clip);
  if (rig.clips.rise !== null) rig.mixer.clipAction(rig.clips.rise);
}

function viewResources(rig: RigInstance, shadow: BodyShadow, grounded: WakeGrounding, flight: FlightBody, glow: BodyGlow, fall: BodyFall): Pick<ActorView, 'setHover' | 'prime' | 'landed' | 'bounds' | 'setShadowOpacity' | 'detach' | 'dispose'> {
  return {
    setHover: (hovered: boolean): void => glow.hover(hovered),
    prime: (): void => primeClips(rig, fall),
    landed: (): Landing | null => fall.landed(),
    bounds(out: Box3): void {
      actorBounds(rig.root, out);
    },
    setShadowOpacity: (amount: number): void => shadow.shade(amount),
    detach(): void {
      shadow.detach();
      grounded.hide();
      rig.root.removeFromParent();
    },
    dispose(): void {
      flight.dispose();
      shadow.dispose();
      grounded.detach();
      shadow.detach();
      rig.root.removeFromParent();
      rig.dispose();
    },
  };
}

interface PlaybackTiming {
  readonly armedBoss: boolean;
  readonly sword: SwordReach | null;
  readonly posed: boolean;
  readonly animation: string;
  readonly windup: number;
  readonly recovery: number;
  readonly coiled: boolean;
  readonly heroTiming: boolean;
  readonly carrying: boolean;
  readonly linked: boolean;
  readonly blade: RigInstance | null;
}

function playAction(clips: ClipPlayer, entry: ActionClip, playback: PlaybackTiming): number {
  const { heroTiming, windup, recovery, coiled, carrying, blade, animation, armedBoss, posed, sword, linked } = playback;
  const timed: boolean = entry.impactTime > 0 && windup > 0;
  const tail: number = heroTiming ? ACTOR.heroTail : ACTOR.actionTail;
  const fade: number = timed ? Math.min(heroTiming ? ACTOR.heroBlend : ACTOR.actionFade, windup) : ACTOR.actionFade;
  const rate: number = timed ? Math.min(entry.impactTime / windup, ACTOR.maxActionSpeed) : 1;
  const settle: number = heroTiming ? recoverySpan(entry.clip.name, recovery + tail) : recovery + tail;
  const fitted: boolean = timed && !coiled && posed && sword !== null && blade !== null && animation.startsWith('attack') && heldBlade(blade) !== null;
  const swing: StrikeTiming = strikeTiming(entry, windup, recovery, settle - recovery, fade, heroTiming ? animation : undefined, fitted);
  const timing: StrikeTiming = coiled && timed ? enemyTiming(swing, entry.clip.name, windup, armedBoss) : swing;
  clips.play(entry.clip, carrying ? 0 : timed ? timing.fade : fade, rate, true, true);
  if (timed && rate === ACTOR.maxActionSpeed) clips.current().time = Math.max(0, entry.impactTime - rate * windup);
  const lead: number | undefined = timed && !coiled ? timing.heaveLead ?? timing.combo?.lead : undefined;
  const clock = !timed || blade === null || (posed && lead === undefined) ? undefined : strikeClock(blade, entry, clips.current().time, linked && lead === undefined, timing.combo !== undefined);
  const bias: number | undefined = timing.bias ?? (linked && clock !== undefined ? 0 : heroTiming && !posed ? strikeBias(heroStrike(animation), rate, ACTOR.maxActionSpeed) : undefined);
  if (timed) clips.followWith({
    duration: windup, rate, left: windup, speed: clamp(timing.follow, ACTOR.minFollowSpeed, ACTOR.maxActionSpeed),
    ...(bias === undefined ? {} : { bias }),
    ...(clock === undefined ? {} : { clock }),
    ...(lead === undefined ? {} : { lead }),
  });
  sword?.start(clips.current(), windup, recovery, timing.heaveLead !== undefined && lead !== undefined);
  return windup + settle + (timing.combo?.guard ?? 0);
}

interface StrideBody {
  clearanceFor(action: AnimationAction | null): void;
  restore(): void;
  start(animation: string, windup: number, recovery: number, action: AnimationAction, posed: boolean, leavingSpin: boolean, heave: boolean): void;
  lean(actor: ActorPose, dt: number, step: number, before: number, yaw: number, enabled: boolean, hero: boolean, transfer: AnimationAction | null, seen: boolean): void;
  plant(actor: ActorPose, dt: number, floor: number, walking: boolean, jog: number, feet?: SwordStep): void;
}

function createStrideBody(rig: RigInstance, joints: BodyJoints, heroTiming: boolean, scale: number): StrideBody {
  const root: Object3D = rig.root;
  const clearance: HeroClearance | null = heroTiming ? heroClearance(rig, scale) : null;
  const drive: HeroDrive | null = heroTiming ? createHeroDrive(joints) : null;
  const stepper: HeroStep | null = heroTiming ? createHeroStep(root, joints, scale) : null;
  const advance = heroTiming ? swordStride(root, scale) : null;
  let runningLean: RunningLean | undefined;
  let contacts: StrideContact | undefined;
  let supported: number = 0;
  let carry: number = 0;
  let outgoing: number = 0;
  let struck: boolean = false;
  let standing: boolean = false;
  return {
    clearanceFor(action: AnimationAction | null): void {
      clearance?.start(action);
    },
    restore(): void {
      advance?.restore();
      contacts?.restore();
      clearance?.restore();
      stepper?.restore();
      drive?.restore();
      runningLean?.restore();
    },
    start(animation: string, windup: number, recovery: number, action: AnimationAction, posed: boolean, leavingSpin: boolean, heave: boolean): void {
      drive?.start(animation, windup, recovery, leavingSpin, posed);
      stepper?.start(animation, action);
      advance?.start(action, windup, heave && !leavingSpin);
      clearance?.start(action);
      carry = supported;
    },
    lean(actor: ActorPose, dt: number, step: number, before: number, yaw: number, enabled: boolean, hero: boolean, transfer: AnimationAction | null, seen: boolean): void {
      advance?.track(hero && seen ? transfer : null, step);
      if (!seen && drive !== null) {
        drive.step(step, yaw, 0, false, transfer !== null, false);
        return;
      }
      const running: boolean = enabled && actor.motion === 'stride' && actor.gait >= RUNNING_LEAN.minSpeed;
      if (running && runningLean === undefined && joints.upperChest !== undefined) runningLean = createRunningLean(joints.upperChest);
      outgoing = !hero || transfer === null ? 0 : 1 - transfer.getEffectiveWeight();
      runningLean?.apply(enabled, actor.gait, before, yaw, dt, actor.stoppingIn, outgoing);
      drive?.step(step, yaw, angleBetween(before, yaw), hero && enabled, transfer !== null, hero);
      stepper?.step(actor, step, before, yaw, hero && enabled, outgoing, root.position.y, hero);
      clearance?.apply(root.position.y, hero);
      struck = hero && actor.knockTime > 0;
      standing = hero && enabled && actor.motion === 'still' && actor.gait === 0;
    },
    plant(actor: ActorPose, dt: number, floor: number, walking: boolean, jog: number, feet?: SwordStep): void {
      if (struck || standing || (walking && actor.gait > 0) || (stepper?.shape.plant ?? 0) > 0 || (feet?.weight ?? 0) > 0) contacts ??= strideContact(root, scale, heroTiming);
      supported = walking ? Math.max(actor.plant ?? 0, easeInOut(actor.gait / ACTOR.plantRelease)) : carry * outgoing;
      contacts?.apply(floor, dt, struck ? 1 : supported, supported * jog, stepper?.shape, feet, standing);
      advance?.apply(floor, actor.arcLeft, feet);
    },
  };
}

function poseTime(dt: number, actor: ActorPose, wall: number | undefined, charging: boolean, clips: ClipPlayer, pace: number): number {
  return (charging && wall !== undefined && wall > dt && actor.busy && !actor.held && clips.following() !== null ? wall : dt) * pace;
}

function restorePose(recoil: BodyRecoil, body: StrideBody, strike: StrikePose | null, sword: SwordReach | null, carry: ActionCarry | null, boots: BootContact | null, coast: SpinBrake, balance: SpinBalance | null, dt?: number): void {
  boots?.restore();
  if (dt === undefined) recoil.restore();
  else recoil.step(dt);
  body.restore();
  sword?.restore();
  strike?.restore();
  carry?.restore();
  coast.restore();
  balance?.restore();
}

export function createActorView(rig: RigInstance, scale: number, facing: number, hoverTint: number = ACTOR.hostileHover, chance: Chance = Math.random, heroTiming: boolean = rig.def.id === MAGE_RIG, stood: number = 0, shadows?: ContactShadowPool, armedBoss: boolean = false, weight?: GuardWeight | null): ActorView {
  const boots: BootContact | null = heroTiming ? bootContact(rig.root, scale) : null;
  const sample: StrideSample = strideSample();
  let carry: ActionCarry | null = null;
  const steering: StrideTurn = strideTurn(scale);
  const clips: ClipPlayer = createClipPlayer(rig, idleClip(rig), (): void => restorePose(recoil, body, strike, sword, carry, boots, coast, balance), stood);
  let oneShot: number = 0;
  let coiling: boolean = false;
  let dead: boolean = false;
  let fading: boolean = false;
  let clock: number = 0;
  let lying: boolean = false;
  let woke: WakePose | null = null;
  let settled: boolean = false;
  const flight: FlightBody = createFlightBody(rig.root, rig.model, rig.def.height * rig.def.scale + rig.def.lift);
  let heat: number = 0;
  let risen: boolean = false;
  const joints: BodyJoints = bodyJoints(rig.root, rig.def.bodyParts);
  const { head, hips } = joints;
  const body: StrideBody = createStrideBody(rig, joints, heroTiming, scale);
  const recoil: BodyRecoil = createBodyRecoil(struckJoints(rig.root, rig.def.flex, joints), weight);
  const strike: StrikePose | null = createStrikePose(joints, scale, stood);
  const sword: SwordReach | null = heroTiming ? createSwordReach(rig, scale) : null;
  const fall: BodyFall = createBodyFall(rig.root, rig.clips.death, hips ?? null, head ?? null, rig.inHands, floorBody(rig.root, rig.def));
  let balance: SpinBalance | null = null;
  let centring: boolean = false;
  let spinPose: AnimationAction | null = null;
  let playback: SpinPlayback | null = null;
  const grounded: WakeGrounding = createWakeGrounding(rig.root, rig.def.contacts);
  const wakeLayer: WakeLayer = createWakeLayer(rig.root, joints, grounded);
  const fixedYaw: number | null = RIG_FINISHES.get(rig.def.id)?.fixedYaw ?? null;
  let yaw: number = fixedYaw ?? facing;
  let turned: number = 0;
  let spinning: boolean = false;
  let bearing: number | null = null;
  const coast: SpinBrake = createSpinBrake(rig, (): void => steering.settle());
  const lean: SpinLean = createSpinLean();
  const turnStep: TurnStep = createTurnStep();
  const compatible: boolean = sharedGaits(rig.def);
  const stride: StridePlayer = stridePlayer(rig, clips, scale, heroTiming || compatible, chance);
  let lastKind: ClipKind = 'idle';
  let knockSpan: number = 0;
  let knockLeft: number = 0;
  let recovering: boolean = false;
  let acting: AnimationAction | null = null;
  let glance: Glance | null = null;
  let flinchLeft: number = 0;
  let resume: Resume | null = null;
  let gestureClip: AnimationClip | null = null;
  let stand: AnimationClip | null = null;
  let standArmed: boolean = false;
  const pace: Spring = { value: 1, velocity: 0, target: 1 };
  const glow: BodyGlow = createBodyGlow(rig, hoverTint);
  rig.root.scale.setScalar(scale);
  rig.root.rotation.order = 'YXZ';
  rig.root.rotation.y = yaw;
  const shadow: BodyShadow = createBodyShadow(rig.root, shadows);
  const letGo = (): void => {
    steering.attack(0);
    carry?.reset();
    coast.cancel();
    oneShot = flinchLeft = 0;
    resume = glance = acting = null;
    restorePose(recoil, body, strike, sword, carry, boots, coast, balance);
    boots?.reset();
    body.clearanceFor(null);
    sword?.reset();
    strike?.reset();
  };

  const react = (span: number): void => {
    if (rig.clips.hit.length === 0) return;
    sword?.reset();
    body.clearanceFor(null);
    coast.cancel();
    const clip: AnimationClip = bodyClip(rig, 'hit', chance);
    const length: number = Math.max(ACTOR.hitTime, span);
    clips.play(clip, coiling && acting !== null ? ACTOR.breakFade : ACTOR.hitFade, clip.duration > 0 ? clamp(clip.duration / length, ACTOR.minHitSpeed, ACTOR.hitSpeed) : ACTOR.hitSpeed, true, true);
    oneShot = length;
    recovering = true;
    acting = null;
  };

  const unflinch = (): void => {
    const back: Resume | null = resume;
    resume = null;
    flinchLeft = 0;
    recovering = true;
    oneShot = 0;
    if (back === null || dead) return;
    clips.resume(back, ACTOR.recoverFade);
    body.clearanceFor(back.action);
    acting = back.action;
    oneShot = back.oneShot;
    recovering = false;
  };

  return {
    rig,
    height: (rig.def.height * rig.def.scale + rig.def.lift) * scale,
    headRise: headReader(rig.root, head ?? null, (rig.def.height * rig.def.scale + rig.def.lift) * scale),
    face(heading: number): void {
      yaw = fixedYaw ?? heading;
      rig.root.rotation.y = yaw;
    },
    sync(dt: number, source: ActorPose, options: SyncOptions): void {
      stride.begin();
      const eligible: boolean = compatible && options.sharedStride === true && options.seen && options.rise >= 1 && (options.sink ?? 0) === 0
        && !dead && !lying && !spinning && woke === null && !source.held && source.flightTime === undefined && (source.motion === 'stride' || source.motion === 'still' || source.motion === 'knocked');
      const shared: boolean = eligible && options.striking !== true && oneShot <= 0 && flinchLeft <= 0 && source.knockTime <= 0;
      const walking: boolean = (shared || (heroTiming && options.runningLean !== undefined)) && !dead && !lying && !spinning && !source.busy && !source.held && (source.motion === 'stride' || source.motion === 'still');
      const hero: boolean = heroTiming && options.runningLean !== undefined && options.reducePhysiqueMotion !== true;
      const heldAction: boolean = heroTiming && source.held && source.busy && acting === clips.current() && !spinning && !lying && !dead && source.flightTime === undefined;
      const actionDt: number = heldAction ? 0 : dt;
      const striking: boolean = heroTiming && acting !== null && acting !== spinPose && source.busy && !dead && !lying && !spinning && (!source.held || heldAction) && (source.motion === 'stride' || source.motion === 'still');
      const actor: ActorPose = sample(source, actionDt, walking, shared || hero, eligible || (hero && striking) ? steering.release() : 0);
      const weighted: boolean = options.runningLean === true || (walking && shared);
      restorePose(recoil, body, strike, sword, carry, boots, coast, balance, dt);
      const beforeYaw: number = yaw;
      heat = flight.step(dt, actor.flightTime !== undefined && !dead, angleBetween(beforeYaw, actor.facing));
      rig.root.position.set(actor.pos.x, options.floor, actor.pos.z);
      let turnX: number = 0;
      let turnY: number = rig.root.rotation.y;
      let turnZ: number = 0;
      centring = false;
      clock += dt;
      if (fading) {
        const gone: number = fallAt(actor.deadTime);
        rig.root.position.y = options.floor + liftAt(rig.def.lift, scale, actor.deadTime, clock) - gone * ACTOR.fallDepth * rig.def.height * rig.def.scale * scale;
        rig.setFade(1 - gone);
        shadow.shade(1 - gone);
        settled = gone >= 1;
      } else if (dead) {
        const tumble: Tumble | null = fall.step(dt, clips.current());
        rig.root.position.y = options.floor + liftAt(rig.def.lift, scale, actor.deadTime, clock) + (tumble?.lift ?? 0);
        if (tumble !== null) [turnX, turnY, turnZ] = tumble.turn;
        settled = actor.deadTime >= ACTOR.settleTime && !clips.current().isRunning();
      } else if (lying) {
        rig.root.position.y = options.floor;
        turnY = yaw;
      } else {
        rig.root.position.y = options.floor - (1 - options.rise) * ACTOR.riseDepth + liftAt(rig.def.lift, scale, null, clock);
        if (coast.active && (glance !== null || (actor.motion !== 'still' && actor.motion !== 'stride') || flinchLeft > 0 || actor.knockTime > 0)) coast.cancel();
        if (spinning && bearing !== null) yaw = bearing;
        else if (coast.active) yaw = coast.turn(yaw, actor.facing, dt * pace.value);
        else if (glance === null) yaw = steering.advance(yaw, actor, options, walking && (hero || (shared && actor.gait > 0)), actionDt * pace.value);
        else {
          glance.left = Math.max(0, glance.left - dt);
          yaw = glance.from + angleBetween(glance.from, actor.facing) * easeInOut(1 - glance.left / glance.span);
          if (glance.left <= 0) glance = null;
        }
        turnY = fixedYaw ?? (yaw + turned);
        centring = balance?.shift(spinPose, turnY) === true;
        if (!spinning && balance?.empty() === true) spinPose = null;
        const kind: ClipKind = clipKindOf(actor.motion);
        if (flinchLeft > 0 && kind === 'knock') {
          flinchLeft = 0;
          resume = null;
        }
        if (flinchLeft > 0) {
          flinchLeft -= dt * pace.value;
          if (flinchLeft <= 0) unflinch();
        } else if (oneShot > 0) {
          oneShot -= actionDt * pace.value;
          if (!coast.active && !actor.busy && kind === 'gait') oneShot = 0;
        }
        if (kind === 'knock') {
          if (lastKind !== 'knock' || actor.knockTime > knockLeft) {
            knockSpan = actor.knockTime;
            react(actor.knockTime);
          }
          knockLeft = actor.knockTime;
          oneShot = Math.max(oneShot, actor.knockTime);
        } else knockSpan = 0;
        const knocked: KnockPose = knockPose(knockSpan, actor.knockTime);
        rig.root.position.y += knocked.lift;
        lean.step(dt, spinning);
        turnStep.step(dt, angleBetween(beforeYaw, yaw), walking && !coast.active && heroTiming && oneShot <= 0 && flinchLeft <= 0);
        turnX = -knocked.lean + lean.pitch(turnY) + turnStep.pitch;
        turnZ = lean.roll(turnY) + turnStep.roll;
        lastKind = kind;
        if (oneShot <= 0 && flinchLeft <= 0) {
          const calm: boolean = stand === null && kind === 'idle' && !actor.busy && !actor.held && actor.flightTime === undefined && !spinning && glance === null;
          const gait: ActorPose = coast.active && walking && source.gait > actor.gait ? source : actor;
          stride.play(gait, weighted, recovering, stand, pace.value, turnStep.share, calm ? { dt: dt * pace.value, still: options.reducePhysiqueMotion === true } : null);
          acting = null;
          recovering = false;
        }
      }
      const sink: number = options.sink ?? 0;
      rig.root.position.y -= sink;
      turnRoot(rig.root, turnX + recoil.pitch(turnY), turnY, turnZ + recoil.roll(turnY));
      springTo(pace, actorPaceTarget(dead, actor.held, actor.tempo ?? 1));
      stepSpring(pace, actionDt);
      pace.value = clamp(pace.value, ACTOR.heldPace, 1);
      const squash: number = glow.step(dt, actor.held && !dead, options.wallDt);
      const widen: number = 1 / Math.sqrt(1 - squash);
      const grow: number = 0.35 + 0.65 * options.rise;
      rig.root.scale.set(scale * grow * widen, scale * grow * (1 - squash), scale * grow * widen);
      const parent: Object3D | null = rig.root.parent;
      shadow.follow(parent, rig.def.lift > 0 ? options.floor : rig.root.position.y + sink, scale * grow);
      glow.paint(dt, dead, heat);
      wakeLayer.undo();
      const posing: boolean = lying || woke !== null;
      const sweeping: boolean = armedBoss && coiling && acting === clips.current() && strikeArc(acting.getClip().name) === STRIKE_ARC.sweep;
      const arcLeft: number | undefined = sweeping || (sword?.active(clips.current()) === true && acting === clips.current()) ? actor.arcLeft : undefined;
      if (sweeping && arcLeft === 0) clips.recover(idleClip(rig), STRIKE_ARC.boss.uncoil, STRIKE_ARC.boss.recover);
      const step: number | null = settled && !posing ? null : clips.take(poseTime(actionDt, actor, options.wallDt, coiling && acting !== null, clips, pace.value), posing || options.seen, arcLeft);
      if (step !== null && actor.beat !== null && !actor.held && rig.def.idleRate > 0 && flinchLeft <= 0 && acting === null && clips.current().getClip() === idleClip(rig)) clips.onBeat(actor.beat - step);
      clips.advance(step);
      const braking: boolean = coast.active && !dead;
      balance?.step(step ?? 0, turned, spinning && !dead && acting === spinPose, braking);
      if (!spinning && !dead && (braking || coast.transferring())) yaw = coast.settle(yaw, beforeYaw, dt * pace.value, actor.pos, actor.gait > 0);
      balance?.feet(step ?? 0, options.floor);
      carry?.step(step ?? 0, !dead && !posing && (braking || acting === clips.current()));
      if (!spinning && !centring) carry?.place(rig.root);
      const aim: number = sweeping ? sweepBearing(actor, options.look, yaw) : 0;
      strike?.apply(step ?? 0, yaw, actor.leap, options.reducePhysiqueMotion !== true && !dead && !posing && !spinning, acting !== null && acting === clips.current(), options.seen, aim);
      sword?.apply(step ?? 0, yaw, options.floor, options.swordRange ?? 0, hero && !dead && !posing && !spinning, options.seen, clips.current().getClip() === idleClip(rig));
      const movingSecondary: boolean = options.seen && !dead && !posing && !actor.held && !spinning && actor.flightTime === undefined;
      const sourcePose: boolean = actor.busy || acting !== null || oneShot > 0 || flinchLeft > 0;
      rig.stepSecondaryMotion?.(dt, actor.gait, movingSecondary ? angleBetween(beforeYaw, yaw) : null, options.reducePhysiqueMotion, sourcePose, dead);
      const canLean: boolean = weighted && !dead && !posing && !spinning && !braking && !centring && glance === null
        && !actor.busy && !actor.held && actor.flightTime === undefined && (oneShot <= 0 || (recovering && actor.nextStep !== undefined)) && flinchLeft <= 0 && (actor.motion === 'stride' || actor.motion === 'still');
      const posingHero: boolean = hero && (movingSecondary || heldAction);
      body.lean(actor, actionDt, step ?? 0, beforeYaw, yaw, canLean, posingHero, striking && acting === clips.current() ? acting : null, options.seen);
      if (posingHero && acting === clips.current() && CLIP_FOOTWORK.get(acting.getClip().name) === 'dive') carry?.rememberPose();
      if (!posing) recoil.apply(turnY);
      if (centring) balance?.follow();
      if (spinning) coast.remember(actor.pos, turned, dt);
      if (!heroTiming || options.seen) body.plant(actor, actionDt, options.floor, walking && (canLean || (braking && oneShot <= 0)), stride.jog(), sword?.feet);
      if (weight && movingSecondary && actor.motion === 'still' && actor.leap === undefined && options.reducePhysiqueMotion !== true) weight.apply(options.floor, arcLeft);
      if (boots && hero && options.seen && !dead && !lying && !posing && !spinning && !centring && !braking && actor.motion !== 'dash' && actor.flightTime === undefined && (actor.leap ?? 0) <= 0 && options.rise >= 1 && sink === 0) boots.apply(options.floor, actor.motion !== 'stride', actionDt);
      else boots?.reset();
      rig.stepWear(dt);
      if (dead) fall.meetFloor(dt, options.floor - sink, settled);
      rig.showWeapon?.(clips.current().getClip() !== gestureClip && (standArmed || clips.current().getClip() !== stand));
      if (!lying || woke === null) grounded.hide();
      else {
        wakeLayer.apply(woke);
        if (!risen && woke.kneeling !== true) grounded.rest(woke.share, options.floor);
        rig.root.updateMatrixWorld(true);
        grounded.place(rig.root.visible ? parent : null, options.floor, scale * grow, risen ? 1 : woke.share);
      }
    },
    spin(pose: SpinPose): void {
      const animation: string | null = pose.animation;
      const turn: number = pose.turn;
      bearing = pose.bearing ?? null;
      lean.aim(pose.lean, pose.leanAt);
      if (animation === null || dead) {
        if (!spinning) return;
        carry?.releaseGather();
        if (!dead && turned > 0 && spinPose !== null && acting === spinPose) coast.start(turned);
        yaw = (yaw + turned) % (2 * Math.PI);
        turned = 0;
        spinning = false;
        const handedOver: boolean = spinPose !== clips.current();
        const plant: number | null = dead || handedOver ? null : endSpin(rig, clips, playback, ACTOR.spinFade);
        playback = null;
        if (handedOver) return;
        if (plant !== null) acting = spinPose = clips.current();
        oneShot = plant ?? Math.min(oneShot, ACTOR.actionTail);
        recovering = true;
        return;
      }
      coast.cancel();
      turned = turn;
      oneShot = Math.max(oneShot, ACTOR.actionTail);
      if (spinning && playback !== null && (spinPose === null || clips.current() === spinPose)) {
        const loop: AnimationAction | null = continueSpin(rig, clips, playback, pose);
        if (loop !== null) acting = spinPose = loop;
        return;
      }
      spinning = true;
      coast.prepare();
      balance ??= spinBalance(rig, hips, scale);
      const sweep: number = acting === clips.current() && strikeArc(acting.getClip().name) === STRIKE_ARC.sweep ? clips.following()?.duration ?? 0 : 0;
      playback = enterSpin(rig, clips, pose, animation, ACTOR.spinFade, ACTOR.spinPose);
      if (sweep > 0 && sweep <= ACTOR.spinFade && playback.sequence?.clips.weightTransfer === true) carry?.gather(sweep);
      balance.begin(playback);
      acting = spinPose = playback.action;
    },
    startAction(animation: string, windup: number, recovery: number, coiled: boolean = false): boolean {
      const entry: ActionClip | undefined = nextActionClip(rig, animation);
      if (dead || entry === undefined) return false;
      const posed: boolean = strike !== null && strikeArc(entry.clip.name) !== null;
      const rolling: boolean = heroTiming && rollLanding(CLIP_FOOTWORK.get(entry.clip.name));
      const turning: boolean = spinning || coast.active;
      const leavingSpin: boolean = turning || coast.transferring();
      if (compatible) steering.attack(windup, turning ? coast.velocity : 0, rolling);
      coast.cancel();
      if (heroTiming) recovering = rolling || leavingSpin;
      if (heroTiming) carry ??= createActionCarry(rig);
      const blade: RigInstance | null = heroTiming && (animation === 'sweep' || animation.startsWith('attack') || animation.startsWith('slam')) ? rig : null;
      const chain: boolean = !leavingSpin && !coiled && animation !== 'sweep' && entry.impactTime > 0 && windup <= ACTOR.linkWindow;
      const fittedChain: boolean = chain && sword !== null && posed && blade !== null;
      const carrying: boolean = carry?.begin(fittedChain ? 0 : windup, leavingSpin ? coast.offset() : undefined, chain) === true;
      oneShot = playAction(clips, entry, { animation, windup, recovery, coiled, heroTiming, carrying, linked: chain && carrying, blade, posed, armedBoss, sword });
      strike?.start(entry.clip.name, windup, recovery, coiled);
      body.start(animation, windup, recovery, clips.current(), posed, leavingSpin, heroTiming && animation === 'slam_millrace' && clips.following()?.lead !== undefined);
      balance?.remove(clips.current());
      if (clips.current() === spinPose) spinPose = null;
      acting = clips.current();
      coiling = coiled;
      flinchLeft = 0;
      resume = null;
      return true;
    },
    gesture(clip: AnimationClip | null, hold: AnimationClip | null, armed: boolean): void {
      stand = hold;
      standArmed = armed;
      gestureClip = clip;
      if (clip === null && hold === null && acting !== null) return;
      acting = null;
      recovering = true;
      oneShot = clip === null || dead ? 0 : Math.max(0, clip.duration - ACTOR.recoverFade);
      if (clip !== null && !dead) clips.play(clip, ACTOR.recoverFade, 1, true, true);
    },
    interrupt: (): void => (dead ? undefined : react(0)),
    hit(color: Color, strength: number, stagger: boolean, blow: Blow | null = null): void {
      glow.hit(color, strength, blow);
      fall.blame(blow);
      if (blow !== null) recoil.strike(blow);
      if (!dead && stagger) react(0);
    },
    startle: (from: Blow): void => (dead || lying ? undefined : recoil.rear(from)),
    glance(span: number): void {
      if (!dead && !lying && span > 0) glance = { from: yaw, span, left: span };
    },
    flinch(span: number): void {
      const clip: AnimationClip | undefined = rig.clips.hit[0];
      if (dead || lying || span <= 0 || clip === undefined) return;
      if (flinchLeft <= 0) resume = acting !== null && clips.current() === acting && oneShot > 0 ? { action: acting, time: acting.time, speed: acting.timeScale, oneShot, follow: clips.following() } : null;
      body.clearanceFor(null);
      clips.play(clip, ACTOR.flinchFade, clip.duration > 0 ? clamp(clip.duration / span, ACTOR.minHitSpeed, ACTOR.hitSpeed) : ACTOR.hitSpeed, true, true);
      acting = null;
      flinchLeft = span;
    },
    die(thrown: boolean = false): void {
      if (dead) return;
      dead = true;
      letGo();
      fading = rig.clips.death.length === 0;
      if (fading) {
        clips.freeze(true);
        return;
      }
      const down: FallStart | null = thrown ? fall.begin(rig.root.rotation.y, rig.def.height * rig.def.scale * scale, chance) : null;
      clips.play(down?.clip ?? bodyClip(rig, 'death', chance), ACTOR.deathFade, ACTOR.deathSpeed, true, true);
      if (down !== null) clips.current().time = down.time;
    },
    standDown(): void {
      letGo();
      clips.play(idleClip(rig), ACTOR.standFade, rig.def.idleRate, false, true);
    },
    revive(): void {
      dead = false;
      glow.unpunch();
      recoil.reset();
      fall.reset();
      letGo();
      if (fading) {
        fading = false;
        clips.freeze(false);
        rig.setFade(1);
        shadow.shade(1);
      }
      settled = false;
      clips.drop();
      clips.play(idleClip(rig), ACTOR.locomotionFade, rig.def.idleRate, false, true);
    },
    wake(pose: WakePose | null): void {
      const clip: AnimationClip | null = rig.clips.rise;
      woke = pose;
      if (pose === null || clip === null || dead) {
        if (lying && !risen && clips.current().getClip() === clip) clips.play(idleClip(rig), ACTOR.standFade, 1, false, true);
        lying = false;
        risen = false;
        return;
      }
      if (!lying) {
        clips.play(clip, 0, 0, true, true);
        lying = true;
        risen = false;
      }
      if (!risen) {
        clips.current().time = wakeClipTime(clip.duration, pose.share, rig.def.clips);
        if (pose.standing) {
          clips.play(idleClip(rig), ACTOR.standFade, 1, false, true);
          risen = true;
        }
      }
    },
    atRest: (): boolean => settled && fall.resting() && rig.def.dynamics.chains.length === 0,
    ...viewResources(rig, shadow, grounded, flight, glow, fall),
  };
}
