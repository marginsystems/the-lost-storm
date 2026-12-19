import raw from '../../data/road-gates.json' with { type: 'json' };
import { choice, fields } from './read.ts';

const STYLES = ['sun', 'lock', 'thorn', 'sift', 'parish'] as const;
export type GateStyle = (typeof STYLES)[number];

export function readRoadGates(value: unknown): ReadonlyMap<string, GateStyle> {
  const source = fields(value, 'road gates');
  const styles: Map<string, GateStyle> = new Map<string, GateStyle>();
  for (const id of Object.keys(source)) styles.set(id, choice(source, id, STYLES, 'road gates'));
  return styles;
}

export const ROAD_GATES: ReadonlyMap<string, GateStyle> = readRoadGates(raw);
