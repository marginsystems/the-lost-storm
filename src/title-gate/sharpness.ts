export const GATE_SHARPNESS = {
  scales: [1, 0.8, 0.64, 0.5],
  slowMs: 24,
  slowFrames: 24,
  fastFrames: 150,
  hitch: 3,
  longestMs: 100,
  blend: 0.08,
  helped: 0.85,
  tries: 2,
  givesUp: 2,
} as const;

export interface GateSharpness {
  scale(): number;
  frame(stepMs: number): boolean;
}

interface Trial {
  readonly level: number;
  readonly mean: number;
}

export function createGateSharpness(): GateSharpness {
  const last: number = GATE_SHARPNESS.scales.length - 1;
  let level: number = 0;
  let sharpest: number = 0;
  let slow: number = 0;
  let fast: number = 0;
  let mean: number = 0;
  let raised: boolean = false;
  let failed: number = 0;
  let trial: Trial | null = null;
  const go = (next: number): boolean => {
    const moved: boolean = next !== level;
    level = next;
    slow = 0;
    fast = 0;
    return moved;
  };
  const lower = (): boolean => {
    if (raised) sharpest = Math.min(last, level + 1);
    raised = false;
    if (trial === null || mean < trial.mean * GATE_SHARPNESS.helped) trial = { level, mean };
    if (level - trial.level < GATE_SHARPNESS.tries && level < last) return go(level + 1);
    const back: number = trial.level;
    trial = null;
    if (back !== level) failed += 1;
    return go(back);
  };
  const higher = (): boolean => {
    trial = null;
    raised = level > sharpest;
    return go(Math.max(sharpest, level - 1));
  };
  return {
    scale: (): number => GATE_SHARPNESS.scales[level] ?? 1,
    frame(stepMs: number): boolean {
      const step: number = Math.min(stepMs, GATE_SHARPNESS.longestMs);
      const late: boolean = step > GATE_SHARPNESS.slowMs;
      mean = mean === 0 ? step : mean + (step - mean) * GATE_SHARPNESS.blend;
      slow = late ? slow + 1 : Math.max(0, slow - 1);
      fast = late ? Math.max(0, fast - GATE_SHARPNESS.fastFrames / GATE_SHARPNESS.hitch) : fast + 1;
      if (slow > GATE_SHARPNESS.slowFrames) return failed < GATE_SHARPNESS.givesUp ? lower() : go(level);
      if (fast > GATE_SHARPNESS.fastFrames) return higher();
      return false;
    },
  };
}
