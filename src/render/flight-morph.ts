export const FLIGHT_MORPH = {
  span: 0.32,
  maxStep: 0.05,
  heatEnd: 0.42,
  heatPeak: 1.6,
  collapseStart: 0.3,
  collapseEnd: 0.8,
  bodyFloor: 0.02,
  formStart: 0.06,
  emberIn: 0.4,
  unfoldStart: 0.5,
  liftStart: 0.28,
  chestShare: 0.58,
} as const;

export interface FlightMorph {
  shift: number;
}

export interface MorphLook {
  readonly heat: number;
  readonly body: number;
  readonly bodyShown: boolean;
  readonly birdShown: boolean;
  readonly form: number;
  readonly ember: number;
  readonly unfold: number;
  readonly lift: number;
}

function clampUnit(value: number): number {
  return Math.min(1, Math.max(0, value));
}

function smooth(from: number, to: number, value: number): number {
  const share: number = clampUnit((value - from) / (to - from));
  return share * share * (3 - 2 * share);
}

export function createFlightMorph(): FlightMorph {
  return { shift: 0 };
}

export function stepFlightMorph(morph: FlightMorph, flying: boolean, dt: number): void {
  const step: number = Math.min(FLIGHT_MORPH.maxStep, Math.max(0, dt)) / FLIGHT_MORPH.span;
  morph.shift = flying ? Math.min(1, morph.shift + step) : Math.max(0, morph.shift - step);
}

export function morphLook(shift: number): MorphLook {
  const share: number = clampUnit(shift);
  const collapse: number = smooth(FLIGHT_MORPH.collapseStart, FLIGHT_MORPH.collapseEnd, share);
  return {
    heat: FLIGHT_MORPH.heatPeak * smooth(0, FLIGHT_MORPH.heatEnd, share),
    body: 1 - (1 - FLIGHT_MORPH.bodyFloor) * collapse,
    bodyShown: share < FLIGHT_MORPH.collapseEnd,
    birdShown: share > 0,
    form: clampUnit((share - FLIGHT_MORPH.formStart) / (1 - FLIGHT_MORPH.formStart)),
    ember: smooth(0, FLIGHT_MORPH.emberIn, share),
    unfold: smooth(FLIGHT_MORPH.unfoldStart, 1, share),
    lift: smooth(FLIGHT_MORPH.liftStart, 1, share),
  };
}
