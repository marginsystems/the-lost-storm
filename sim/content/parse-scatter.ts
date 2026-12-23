import type { Fields } from './read.ts';
import { choice, ContentError, fields, nonNegative, positive, textList } from './read.ts';
import type { OpenScatter, ScatterAvoid, ScatterSize, ZoneScatter } from './scatter-types.ts';
import { SCATTER_TYPES } from './scatter-types.ts';
import { cliffRule } from './parse-terrain.ts';

function scatterSize(value: unknown, where: string): ScatterSize {
  const source: Fields = fields(value, where);
  const least: number = positive(source, 'least', where);
  const most: number = positive(source, 'most', where);
  if (most < least) throw new ContentError(where, 'most must be at least least');
  return { least, most };
}

function scatterAvoid(value: unknown, where: string): ScatterAvoid {
  const source: Fields = fields(value, where);
  const props: string[] = textList(source, 'props', where);
  if (props.length === 0) throw new ContentError(`${where}.props`, 'a scatter that avoids something names at least one prop');
  return { props, reach: positive(source, 'reach', where) };
}

function openScatter(source: Fields, props: readonly string[], size: ScatterSize, where: string): OpenScatter {
  const open: OpenScatter = { type: 'open', props, count: positive(source, 'count', where), clump: positive(source, 'clump', where), spread: nonNegative(source, 'spread', where), size, clear: nonNegative(source, 'clear', where) };
  return source['avoids'] === undefined ? open : { ...open, avoids: scatterAvoid(source['avoids'], `${where}.avoids`) };
}

export function zoneScatter(value: unknown, where: string): ZoneScatter {
  const source: Fields = fields(value, where);
  const props: string[] = textList(source, 'props', where);
  if (props.length === 0) throw new ContentError(`${where}.props`, 'scatter needs at least one prop');
  const size: ScatterSize = scatterSize(source['size'], `${where}.size`);
  const type: ZoneScatter['type'] = choice(source, 'type', SCATTER_TYPES, where);
  let read: ZoneScatter;
  switch (type) {
    case 'open':
      read = openScatter(source, props, size, where);
      break;
    case 'around':
      read = { type, props, anchors: textList(source, 'anchors', where), each: positive(source, 'each', where), spread: positive(source, 'spread', where), size };
      break;
    case 'cliff':
      read = { type, props, ...cliffRule(source, where), size };
      break;
  }
  return read;
}
