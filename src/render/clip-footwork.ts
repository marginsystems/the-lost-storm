import steps from '../../data/clip-footwork.json' with { type: 'json' };
import { choice, fields } from '../../sim/content/read.ts';

const STYLES = ['dive', 'tuck', 'gather'] as const;
type Footwork = (typeof STYLES)[number];

export function readFootwork(raw: unknown): ReadonlyMap<string, Footwork> {
  const source = fields(raw, 'clip-footwork');
  const clips = new Map<string, Footwork>();
  for (const name of Object.keys(source)) clips.set(name, choice(source, name, STYLES, 'clip-footwork'));
  return clips;
}

export const CLIP_FOOTWORK: ReadonlyMap<string, Footwork> = readFootwork(steps);

export function rollLanding(style: Footwork | undefined): style is 'dive' | 'tuck' {
  return style === 'dive' || style === 'tuck';
}
