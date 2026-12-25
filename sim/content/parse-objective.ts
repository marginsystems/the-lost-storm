import type { ObjectiveBase, ObjectiveDef, QuestDef } from './quest-types.ts';
import type { Fields } from './read.ts';
import { ContentError, fields, flag, nullableText, positive, text } from './read.ts';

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

function wholeNumber(source: Fields, key: string, where: string): number {
  const value: number = positive(source, key, where);
  if (!Number.isInteger(value)) throw new ContentError(`${where}.${key}`, 'expected a whole number');
  return value;
}

export function repeated(source: Fields, objective: ObjectiveDef, where: string): readonly ObjectiveDef[] {
  if (source['times'] === undefined) return [objective];
  if (objective.type !== 'moment') throw new ContentError(`${where}.times`, 'only moments are counted');
  const times: number = wholeNumber(source, 'times', where);
  return Array.from({ length: times }, (_: unknown, index: number): ObjectiveDef => (index === times - 1 ? objective : { ...objective, id: `${objective.id}_${index + 1}`, sets: {}, gift: null }));
}

export function toward(source: Fields, where: string): Pick<QuestDef, 'toward'> {
  if (source['toward'] === undefined) return {};
  const at: string = `${where}.toward`;
  const road: Fields = fields(source['toward'], at);
  return { toward: { quest: text(road, 'quest', at), from: wholeNumber(road, 'from', at) } };
}
