import type { FrameGate } from './frame-gate.ts';

export interface PartingView {
  readonly step: (playing: boolean, covering: boolean) => boolean;
}

export function createPartingView(): PartingView {
  let leaving: boolean = false;
  return {
    step: (playing: boolean, covering: boolean): boolean => {
      leaving = playing || (leaving && covering);
      return leaving && !playing;
    },
  };
}

export function partingGate(gate: FrameGate, parting: boolean): FrameGate {
  return parting && gate.present ? { ...gate, draw: true } : gate;
}

export function worldMoves(gate: FrameGate, parting: boolean): boolean {
  return gate.step || (parting && gate.draw);
}
