import { AnimationClip, type AnimationAction } from 'three';

const MOTION = {
  heldPoses: 4,
  windupBias: 0.26,
  coilBias: 1.7,
  coilFull: 0.8,
  compression: 0.083,
  rebound: 0.018,
  release: 0.105,
  settle: 0.21,
} as const;

export function easeInOut(share: number): number {
  const t: number = Math.min(1, Math.max(0, share));
  return t * t * (3 - 2 * t);
}

export function coilBias(windup: number): number {
  return MOTION.windupBias + (MOTION.coilBias - MOTION.windupBias) * Math.min(1, Math.max(0, windup) / MOTION.coilFull);
}

export function impactScale(left: number, duration: number, step: number, bias: number = MOTION.windupBias, lead: number = 0): number {
  const from: number = 1 - left / duration;
  const to: number = from + step / duration;
  const start: number = from + lead * from * (1 - from);
  const end: number = to + lead * to * (1 - to);
  return (1 + lead * (1 - from - to)) * (1 + bias * (start * start + start * end + end * end - start - end));
}

export function hitCompression(age: number): number {
  if (age >= MOTION.settle) return 0;
  if (age <= MOTION.release) return MOTION.compression - (MOTION.compression + MOTION.rebound) * easeInOut(age / MOTION.release);
  return -MOTION.rebound * (1 - easeInOut((age - MOTION.release) / (MOTION.settle - MOTION.release)));
}

export interface MotionBlend {
  enter(next: AnimationAction, duration: number, restart: boolean): void;
  advance(step: number): void;
  stride(stand: AnimationAction, amount: number): void;
}

function retire(action: AnimationAction): void {
  const sample: number = action.time;
  action.setEffectiveWeight(0).stop();
  action.time = sample;
  action.enabled = false;
}

export function motionBlend(initial: AnimationAction): MotionBlend {
  const layers: Map<AnimationAction, number> = new Map([[initial, 1]]);
  const echoes: Map<AnimationAction, AnimationAction[]> = new Map();
  let target: AnimationAction = initial;
  let stand: AnimationAction | null = null;
  let strideWeight: number = 1;
  let span: number = 0;
  let elapsed: number = 0;

  const hold = (action: AnimationAction, incoming: number): void => {
    const pool: AnimationAction[] = echoes.get(action) ?? [];
    let echo: AnimationAction | undefined;
    let held: number = Infinity;
    for (const candidate of pool) {
      const weight: number = layers.get(candidate) ?? 0;
      if (weight >= held) continue;
      echo = candidate;
      held = weight;
    }
    if (echo === undefined || (held > 0 && pool.length < MOTION.heldPoses)) {
      const clip: AnimationClip = action.getClip();
      echo = action.getMixer().clipAction(new AnimationClip(clip.name, clip.duration, clip.tracks, clip.blendMode));
      pool.push(echo);
      echoes.set(action, pool);
      held = 0;
    }
    if (incoming >= held) echo.time = action.time;
    echo.enabled = true;
    echo.paused = true;
    echo.setEffectiveWeight(held + incoming).play();
    layers.set(echo, held + incoming);
  };

  const advance = (step: number): void => {
    if (elapsed >= span && stand === null) return;
    elapsed = Math.min(span, elapsed + step);
    const portion: number = span === 0 ? 1 : easeInOut(elapsed / span);
    for (const [action, weight] of layers) {
      if (action === target) action.setEffectiveWeight(weight + (strideWeight - weight) * portion);
      else if (action === stand && strideWeight < 1) action.setEffectiveWeight(weight + (1 - strideWeight - weight) * portion);
      else if (elapsed === span) {
        retire(action);
        layers.delete(action);
      } else action.setEffectiveWeight(weight * (1 - portion));
    }
  };

  return {
    enter(next: AnimationAction, duration: number, restart: boolean): void {
      stand = null;
      strideWeight = 1;
      if (duration <= 0 || (!restart && next === target && elapsed >= span)) {
        for (const action of layers.keys()) if (action !== next) retire(action);
        layers.clear();
        layers.set(next, 1);
        next.setEffectiveWeight(1);
        span = 0;
        target = next;
        return;
      }
      for (const action of layers.keys()) layers.set(action, action.getEffectiveWeight());
      let incoming: number = layers.get(next) ?? 0;
      if (restart && incoming > 0) {
        hold(next, incoming);
        incoming = 0;
      }
      layers.set(next, incoming);
      next.setEffectiveWeight(incoming);
      target = next;
      span = duration * (1 - incoming);
      elapsed = 0;
      if (span === 0) {
        for (const action of layers.keys()) {
          if (action === target) continue;
          retire(action);
          layers.delete(action);
        }
      }
    },
    stride(idle: AnimationAction, amount: number): void {
      if (target === idle) return;
      strideWeight = amount;
      stand = amount < 1 ? idle : null;
      if (stand !== null && !layers.has(stand)) {
        layers.set(stand, 0);
        stand.enabled = true;
        stand.setEffectiveWeight(0).play();
      }
      if (stand === null && elapsed >= span && layers.delete(idle)) {
        retire(idle);
        target.setEffectiveWeight(1);
      }
    },
    advance,
  };
}
