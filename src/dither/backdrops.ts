import type { ColourStop, RadialLayer, RadialSize, Rgba } from './paint.ts';
import { rgba } from './paint.ts';

export interface Backdrops {
  readonly title: readonly RadialLayer[];
  readonly edge: readonly RadialLayer[];
  readonly voidEdge: readonly RadialLayer[];
  readonly voidLit: readonly RadialLayer[];
  readonly wakeSoft: readonly RadialLayer[];
  readonly hurt: readonly RadialLayer[];
  readonly death: readonly RadialLayer[];
  readonly thresholdBloom: readonly RadialLayer[];
}

const FAR: RadialSize = { kind: 'farthest-corner' };

function stop(at: number, colour: Rgba): ColourStop {
  return { at, colour };
}

function centred(stops: readonly ColourStop[]): RadialLayer {
  return { centre: { x: 0.5, y: 0.5 }, size: FAR, stops };
}

export const BACKDROPS: Backdrops = {
  title: [{ centre: { x: 0.5, y: 0.58 }, size: FAR, stops: [stop(0, rgba(17, 27, 42, 1)), stop(0.36, rgba(9, 14, 23, 1)), stop(0.72, rgba(4, 6, 10, 1))] }],
  edge: [centred([stop(0.52, rgba(0, 0, 0, 0)), stop(1, rgba(2, 4, 8, 0.62))])],
  voidEdge: [centred([stop(0.4, rgba(40, 44, 50, 0)), stop(1, rgba(40, 44, 50, 0.38))])],
  voidLit: [centred([stop(0.3, rgba(34, 38, 46, 0)), stop(1, rgba(34, 38, 46, 0.66))])],
  wakeSoft: [{ centre: { x: 0.5, y: 0.52 }, size: FAR, stops: [stop(0.36, rgba(26, 38, 56, 0)), stop(0.47, rgba(26, 38, 56, 0.03)), stop(0.58, rgba(25, 37, 55, 0.1)), stop(0.69, rgba(23, 34, 51, 0.21)), stop(0.8, rgba(20, 31, 47, 0.34)), stop(0.9, rgba(16, 26, 41, 0.46)), stop(1, rgba(12, 21, 35, 0.57))] }],
  hurt: [centred([stop(0.68, rgba(108, 46, 40, 0)), stop(0.86, rgba(108, 46, 40, 0.16)), stop(1, rgba(120, 52, 44, 0.34))])],
  death: [centred([stop(0, rgba(8, 2, 4, 0)), stop(1, rgba(8, 2, 4, 0.55))])],
  thresholdBloom: [
    { centre: { x: 0.5, y: 0.5 }, size: { kind: 'fixed', rx: 0.46, ry: 0.38 }, stops: [stop(0, rgba(150, 220, 255, 0.14)), stop(0.2, rgba(150, 220, 255, 0.108)), stop(0.4, rgba(150, 220, 255, 0.066)), stop(0.6, rgba(150, 220, 255, 0.031)), stop(0.8, rgba(150, 220, 255, 0.009)), stop(1, rgba(150, 220, 255, 0))] },
  ],
};
