import type { Rng } from '../rng.ts';
import { TECHNIQUES } from '../world/company-combat.ts';
import { ECHO_POLICY, type EchoOption } from './echo-contract.ts';

const STYLES = Object.values(TECHNIQUES);
const TRIAL = {
  speed: 7.2, delay: 0.2, flight: 16, exposure: 4, blocked: 0.6, sight: 16, trials: 5,
  discount: 1.25, movement: 0.065, continuity: 0.08, crowd: 0.16, overlap: 0.23,
  hit: 0.65, guard: 0.83, finish: 0.86, interrupt: 0.79, flank: 0.42, isolate: 0.45,
} as const;

export function sampleOption(rng: Rng): EchoOption {
  const style = STYLES[rng.int(0, STYLES.length - 1)];
  if (style === undefined) throw new Error('No weapon technique');
  const attack = rng.chance(0.2);
  const gap = rng.range(0, attack ? style.reach : rng.chance(0.5) ? style.reach + 1 : TRIAL.sight);
  return {
    style, gap, attack, move: !attack && rng.chance(0.65), clear: attack || rng.chance(0.8),
    cooldown: attack || rng.chance(0.45) ? 0 : rng.range(0, style.every),
    life: rng.next(), heroThreat: rng.next(), casting: rng.chance(0.3), flank: rng.next(),
    extraHits: style.missile === undefined && gap <= style.reach ? rng.int(0, 3) : 0,
    claimed: rng.int(0, 3), space: rng.next(), heroDistance: rng.range(0, 10), held: rng.chance(0.5),
  };
}

export function trialReturns(o: EchoOption, rng: Rng): readonly number[] {
  const s = o.style;
  let damage = 0;
  let exposure = 0;
  let kills = 0;
  let disruption = 0;
  for (let i = 0; i < TRIAL.trials; i += 1) {
    const velocity = rng.range(-2, 3);
    const travel = Math.max(0, o.gap - s.reach) / (TRIAL.speed + velocity);
    const delay = o.attack ? 0 : Math.max(o.cooldown, TRIAL.delay + travel) + (o.clear ? 0 : TRIAL.blocked);
    const flight = s.missile === undefined ? 0 : Math.min(s.reach, o.gap) / TRIAL.flight;
    const impact = delay + s.windup + flight;
    const projected = o.gap - velocity * impact - travel * TRIAL.speed;
    const connects = s.missile === undefined ? projected <= s.reach + 0.3 : rng.next() > flight * 0.25;
    const credit = Math.exp(-TRIAL.discount * delay);
    const dealt = connects ? s.force * rng.range(0.2, 0.55) : 0;
    damage += credit * dealt * (1 + o.extraHits * s.arc / ECHO_POLICY.circle);
    kills += dealt >= o.life ? credit : 0;
    disruption += connects && o.casting && impact < rng.range(0.3, 1.4) ? credit : 0;
    exposure += Math.max(0, 1 - Math.max(0, o.gap - velocity * o.cooldown) / TRIAL.exposure);
  }
  const pressure = damage / TRIAL.trials;
  const common = pressure + (o.attack ? TRIAL.hit : 0) + (o.held ? TRIAL.continuity : 0)
    - (o.move ? TRIAL.movement : 0) - TRIAL.crowd * o.claimed / 3 + TRIAL.overlap * o.space
    - (s.missile === undefined ? 0.05 : 0.88) * exposure / TRIAL.trials
    - Math.max(0, o.gap - s.reach) * 0.24 - (o.clear ? 0 : 0.75);
  return [
    common + TRIAL.guard * o.heroThreat - o.heroDistance * 0.042,
    common + TRIAL.finish * kills / TRIAL.trials + 0.22 * (1 - o.life),
    common + TRIAL.interrupt * disruption / TRIAL.trials + (o.casting ? 0.36 : 0),
    common + TRIAL.flank * o.flank - TRIAL.isolate * Math.min(1, o.claimed),
  ];
}
