import { GATE_AT_REST, GATE_UNFILLED, crossedAt, fillFlash, fillStep, filledTo, gatePose, passed, passing, settled, springTo, strainReached, thinning } from './motion.ts';
import type { GateFill, GatePose, GateTimes } from './motion.ts';
import type { GateBeat, GateColour, GateOrder } from './orders.ts';
import type { GateMoment } from './renderer.ts';

export const GATE_PLAYER = {
  longestStep: 0.05,
  attendRate: 7,
  fire: { takes: 0.9 },
  storm: { first: 5.5, every: 13, spread: 9, flashes: [0, 0.11, 0.34], powers: [0.7, 1, 0.45], fade: 7 },
} as const;

export interface GatePlayerParts {
  readonly draw: (moment: GateMoment) => void;
  readonly say: (beat: GateBeat) => void;
  readonly chance: () => number;
}

export interface GatePlayer {
  order(order: Exclude<GateOrder, { readonly kind: 'size' }>): void;
  frame(step: number): void;
}

interface Attention {
  level: number;
  speed: number;
  target: number;
}

export function boltLight(age: number): number {
  const { flashes, powers, fade } = GATE_PLAYER.storm;
  return flashes.reduce((sum: number, at: number, index: number): number => {
    const since: number = age - at;
    return since < 0 ? sum : sum + (powers[index] ?? 0) * Math.min(1, since / 0.02) * Math.exp(-fade * since);
  }, 0);
}

export function createGatePlayer(parts: GatePlayerParts): GatePlayer {
  const attention: Attention = { level: 0, speed: 0, target: 0 };
  let now: number = 0;
  let times: GateTimes = GATE_AT_REST;
  let colour: GateColour = [0, 0, 0];
  let fill: GateFill = GATE_UNFILLED;
  let share: number = 0;
  let told: boolean = false;
  let strike: number = GATE_PLAYER.storm.first;
  let said: ReadonlySet<GateBeat> = new Set();
  const say = (beat: GateBeat, due: boolean): void => {
    if (!due || said.has(beat)) return;
    said = new Set([...said, beat]);
    parts.say(beat);
  };
  const begin = (next: GateTimes): void => {
    times = next;
    said = new Set(said.has('drawn') ? ['drawn'] : []);
  };
  const lean = (step: number): void => {
    const pull: number = GATE_PLAYER.attendRate;
    attention.speed += (pull * pull * (attention.target - attention.level) - 2 * pull * attention.speed) * step;
    attention.level = Math.min(1, Math.max(0, attention.level + attention.speed * step));
  };
  const storm = (): number => {
    const age: number = now - strike;
    if (age > 1.5) strike = now + GATE_PLAYER.storm.every + parts.chance() * GATE_PLAYER.storm.spread;
    return age < 0 ? 0 : boltLight(age);
  };
  return {
    order(order: Exclude<GateOrder, { readonly kind: 'size' }>): void {
      switch (order.kind) {
        case 'attend':
          attention.target = order.held ? 1 : 0;
          break;
        case 'load':
          share = Math.max(share, order.share);
          if (!told && (share < 1 || order.restored === true || said.has('drawn'))) fill = filledTo(share);
          told = true;
          break;
        case 'press':
          colour = order.colour;
          begin({ ...GATE_AT_REST, pressed: now, ending: order.ending });
          break;
        case 'part':
          times = { ...times, parted: now };
          break;
        case 'thin':
          times = { ...times, thinned: Math.max(now, crossedAt(times) ?? now) };
          break;
        case 'back':
          begin({ ...GATE_AT_REST, returned: now });
          break;
        case 'rest':
          begin(GATE_AT_REST);
          break;
      }
    },
    frame(step: number): void {
      const moved: number = Math.min(GATE_PLAYER.longestStep, Math.max(0, step));
      now += moved;
      lean(moved);
      fill = fillStep(fill, share, now, moved);
      const pose: GatePose = gatePose(times, now, attention.level);
      parts.draw({
        pose,
        time: now,
        fire: springTo(now, 1 / GATE_PLAYER.fire.takes * 4),
        bolt: storm(),
        fill: fill.level,
        flash: fillFlash(fill, now),
        sinceRelease: times.pressed === null ? null : now - times.pressed,
        sincePart: times.parted === null ? null : now - times.parted,
        mistAlone: times.thinned === null || now < times.thinned ? null : thinning(now - times.thinned),
        mistColour: colour,
      });
      say('drawn', true);
      say('turned', times.returned !== null);
      say('strained', strainReached(times, now));
      say('passing', passing(times, now));
      say('passed', passed(times, now));
      if (settled(times, now)) {
        say('settled', true);
        if (times.returned !== null) begin(GATE_AT_REST);
      }
    },
  };
}
