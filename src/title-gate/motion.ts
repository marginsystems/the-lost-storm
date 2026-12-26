export const GATE_MOTION = {
  attention: { rate: 7, angle: 0.012, glow: 0.7, seam: 0.4 },
  ring: { at: 0.05, rate: 9, damping: 0.82, turn: Math.PI / 2, lands: 0.42 },
  bars: { low: 0.36, high: 0.46, takes: 0.32, power: 1.8, bounce: 0.05, bounceRate: 13, bounceSpeed: 20 },
  strain: { at: 0.84, holds: 0.22, rate: 5, angle: 0.026, tremble: 0.0016, tremors: [31, 47] },
  swing: { rate: 3.1, angle: 1.4 },
  walk: { after: 0.26, rate: 2.7, from: -17, to: 1.4 },
  cross: { passes: { lobby: 0.58, mist: 0.74 }, takes: { lobby: 1.7, mist: 1.02 }, clearFrom: 0.48, clearTo: 1.48, mistFrom: 0.16, mistTo: 1 },
  thin: { takes: 1.2, slows: 1.6 },
  rush: { farShutter: 0.012, nearShutter: 0.026, farEye: -14, nearEye: -6.5, nearest: 1.6, arch: 0.2, most: 0.085 },
  back: { takes: 1.7, walkRate: 3.6, swingAfter: 0.12, swingRate: 4.2, clearTo: 0.55, barsAfter: 1.05, ringAfter: 1.1, ringRate: 9 },
  fill: { rate: 8, finishRate: 12, fullFrom: 0.996, flash: 2.5, kindle: 0.1 },
  focus: { take: 0.96, closer: 0.042, release: 0.85 },
  light: { eye: 0.55, seam: 1, dawn: 1, swell: 0.75 },
  shake: { fade: 9, across: 38, up: 53, ring: 0.02, bar: 0.012, part: 0.034 },
} as const;

export type GateEnding = 'lobby' | 'mist';

export interface GateTimes {
  readonly pressed: number | null;
  readonly parted: number | null;
  readonly thinned: number | null;
  readonly returned: number | null;
  readonly ending: GateEnding;
}

export interface GateImpact {
  readonly at: number;
  readonly power: number;
}

export interface GatePose {
  readonly ring: number;
  readonly low: number;
  readonly high: number;
  readonly angle: number;
  readonly eye: number;
  readonly rush: number;
  readonly across: number;
  readonly up: number;
  readonly glow: number;
  readonly seam: number;
  readonly dawn: number;
  readonly clear: number;
  readonly mist: number;
}

export const GATE_AT_REST: GateTimes = { pressed: null, parted: null, thinned: null, returned: null, ending: 'lobby' };

export function clamp(value: number, low: number = 0, high: number = 1): number {
  return Math.min(high, Math.max(low, value));
}

export function ease(from: number, to: number, value: number): number {
  const share: number = clamp((value - from) / (to - from));
  return share * share * (3 - 2 * share);
}

export function thinning(age: number): number {
  const { takes, slows } = GATE_MOTION.thin;
  return 1 - (1 - clamp(age / takes)) ** slows;
}

export function springTo(age: number, rate: number, damping: number = 1): number {
  if (age <= 0) return 0;
  const fade: number = Math.exp(-damping * rate * age);
  if (damping >= 1) return 1 - (1 + rate * age) * fade;
  const swing: number = rate * Math.sqrt(1 - damping * damping);
  return 1 - fade * (Math.cos(swing * age) + ((damping * rate) / swing) * Math.sin(swing * age));
}

export interface GateFill {
  readonly level: number;
  readonly speed: number;
  readonly fullAt: number | null;
}

export const GATE_UNFILLED: GateFill = { level: 0, speed: 0, fullAt: null };

export function filledTo(share: number): GateFill {
  return { level: share, speed: 0, fullAt: share >= 1 ? Number.NEGATIVE_INFINITY : null };
}

export function fillStep(fill: GateFill, target: number, now: number, step: number): GateFill {
  const { rate, finishRate, fullFrom } = GATE_MOTION.fill;
  const pull: number = target >= 1 ? finishRate : rate;
  const distance: number = fill.level - target;
  const drift: number = fill.speed + pull * distance;
  const decay: number = Math.exp(-pull * step);
  const speed: number = Math.max(0, (fill.speed - pull * drift * step) * decay);
  const level: number = Math.max(fill.level, Math.min(target, target + (distance + drift * step) * decay));
  if (target < 1 || level < fullFrom) return { level, speed, fullAt: null };
  return { level: 1, speed: 0, fullAt: fill.fullAt ?? now };
}

export function fillFlash(fill: GateFill, now: number): number {
  if (fill.fullAt === null) return 0;
  const { flash, kindle } = GATE_MOTION.fill;
  const age: number = now - fill.fullAt;
  return ease(0, kindle, age) * Math.exp(-flash * Math.max(0, age - kindle));
}

export function gateFocus(pressed: number | null, parted: number | null): number {
  if (pressed === null) return 1;
  const { take, closer, release } = GATE_MOTION.focus;
  return 1 + closer * ease(0, take, pressed) * (1 - ease(0, release, parted ?? 0));
}

export function barSlide(age: number): number {
  const { takes, power, bounce, bounceRate, bounceSpeed } = GATE_MOTION.bars;
  if (age <= 0) return 0;
  if (age < takes) return (age / takes) ** power;
  const after: number = age - takes;
  return 1 - bounce * Math.exp(-bounceRate * after) * Math.abs(Math.sin(bounceSpeed * after));
}

export function gateImpacts(times: GateTimes): readonly GateImpact[] {
  const { ring, bars, shake } = GATE_MOTION;
  const locks: readonly GateImpact[] = times.pressed === null ? [] : [
    { at: times.pressed + ring.lands, power: shake.ring },
    { at: times.pressed + bars.low + bars.takes, power: shake.bar },
    { at: times.pressed + bars.high + bars.takes, power: shake.bar },
  ];
  return times.parted === null ? locks : [...locks, { at: times.parted, power: shake.part }];
}

function sway(times: GateTimes, now: number): readonly [number, number] {
  const { fade, across, up } = GATE_MOTION.shake;
  return gateImpacts(times).reduce<readonly [number, number]>((sum: readonly [number, number], hit: GateImpact): readonly [number, number] => {
    const age: number = now - hit.at;
    if (age <= 0) return sum;
    const power: number = hit.power * Math.exp(-fade * age);
    return [sum[0] + power * 0.5 * Math.sin(across * age), sum[1] + power * Math.sin(up * age)];
  }, [0, 0]);
}

function restingPose(attention: number): GatePose {
  const { attention: held, walk } = GATE_MOTION;
  return { ring: 0, low: 0, high: 0, angle: held.angle * attention, eye: walk.from, rush: 0, across: 0, up: 0, glow: held.glow * attention, seam: held.seam * attention, dawn: 0, clear: 0, mist: 0 };
}

export function rushOf(age: number, rate: number, eye: number): number {
  const { walk, rush } = GATE_MOTION;
  if (age <= 0) return 0;
  const speed: number = (walk.to - walk.from) * rate * rate * age * Math.exp(-rate * age);
  const shutter: number = rush.farShutter + (rush.nearShutter - rush.farShutter) * ease(rush.farEye, rush.nearEye, eye);
  return Math.min(rush.most, (shutter * speed) / Math.max(rush.nearest, Math.abs(rush.arch - eye)));
}

function returningPose(age: number, attention: number): GatePose {
  const { back, swing, walk, ring } = GATE_MOTION;
  const rest: GatePose = restingPose(attention);
  const home: number = springTo(age, back.walkRate);
  const shut: number = springTo(age - back.swingAfter, back.swingRate);
  const barred: number = 1 - barSlide(age - back.barsAfter);
  const eye: number = walk.to + (walk.from - walk.to) * home;
  return {
    ...rest,
    ring: ring.turn * (1 - springTo(age - back.ringAfter, back.ringRate, ring.damping)),
    low: barred,
    high: barred,
    angle: swing.angle * (1 - shut) + rest.angle * shut,
    eye,
    rush: rushOf(age, back.walkRate, eye),
    glow: Math.max(rest.glow, 1 - springTo(age - back.ringAfter, back.ringRate)),
    seam: Math.max(rest.seam, 1 - shut),
    dawn: 1 - shut,
    clear: 1 - ease(0, back.clearTo, age),
  };
}

function strainAt(age: number): number {
  const { strain } = GATE_MOTION;
  const pressed: number = springTo(age, strain.rate);
  const [slow, fast] = strain.tremors;
  return strain.angle * pressed + strain.tremble * pressed * Math.sin(slow * age) * Math.sin(fast * age);
}

export function gatePose(times: GateTimes, now: number, attention: number): GatePose {
  if (times.returned !== null) return returningPose(now - times.returned, attention);
  const rest: GatePose = restingPose(attention);
  if (times.pressed === null) return rest;
  const { ring, bars, strain, swing, walk, cross, light } = GATE_MOTION;
  const age: number = now - times.pressed;
  const parted: number = times.parted === null ? 0 : Math.max(0, now - times.parted);
  const opening: number = springTo(parted, swing.rate);
  const [across, up] = sway(times, now);
  const straining: number = Math.max(rest.angle, strainAt(age - strain.at));
  const released: number = ease(0, strain.at, age);
  const thinned: number = times.thinned === null ? 0 : thinning(now - times.thinned);
  const eye: number = walk.from + (walk.to - walk.from) * springTo(parted - walk.after, walk.rate);
  const misty: number = times.ending === 'mist' ? clamp((parted - cross.mistFrom) / (cross.mistTo - cross.mistFrom)) : 0;
  return {
    ring: ring.turn * springTo(age - ring.at, ring.rate, ring.damping),
    low: barSlide(age - bars.low),
    high: barSlide(age - bars.high),
    angle: straining + (swing.angle - straining) * opening,
    eye,
    rush: rushOf(parted - walk.after, walk.rate, eye),
    across,
    up,
    glow: Math.max(rest.glow, light.eye + (1 - light.eye) * released),
    seam: Math.max(rest.seam, released * light.seam),
    dawn: light.dawn * ease(0, light.swell, parted),
    clear: Math.max(times.ending === 'lobby' ? ease(cross.clearFrom, cross.clearTo, parted) : 0, thinned),
    mist: misty * (1 - thinned),
  };
}

export function strainReached(times: GateTimes, now: number): boolean {
  const { at, holds } = GATE_MOTION.strain;
  return times.pressed !== null && now - times.pressed >= at + holds;
}

export function passing(times: GateTimes, now: number): boolean {
  return times.parted !== null && now - times.parted >= GATE_MOTION.cross.passes[times.ending];
}

export function crossedAt(times: GateTimes): number | null {
  return times.parted === null ? null : times.parted + GATE_MOTION.cross.takes[times.ending];
}

export function passed(times: GateTimes, now: number): boolean {
  const at: number | null = crossedAt(times);
  return at !== null && now >= at;
}

export function settled(times: GateTimes, now: number): boolean {
  if (times.returned !== null) return now - times.returned >= GATE_MOTION.back.takes;
  return times.thinned !== null && now - times.thinned >= GATE_MOTION.thin.takes;
}
