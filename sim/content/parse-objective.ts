import type { ObjectiveBase } from './quest-types.ts';
import type { Fields } from './read.ts';
import { ContentError, flag, nullableText, text } from './read.ts';

export function meanwhile(source: Fields, where: string): Pick<ObjectiveBase, 'meanwhile'> {
  if (source['meanwhile'] === undefined) return {};
  if (nullableText(source, 'waiting', where) === null) throw new ContentError(`${where}.meanwhile`, 'a place to go meanwhile needs a waiting line');
  return { meanwhile: text(source, 'meanwhile', where) };
}

export function leads(source: Fields, where: string): Pick<ObjectiveBase, 'leads'> {
  if (source['leads'] === undefined) return {};
  if (source['type'] !== 'reach') throw new ContentError(`${where}.leads`, 'only a place to reach can be led to');
  return { leads: flag(source, 'leads', where) };
}
