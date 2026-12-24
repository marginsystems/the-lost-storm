import type { BodyGloss, CoatEyes, CoatKind, RigCoat } from './coat-types.ts';
import { COAT_KINDS } from './coat-types.ts';
import type { Fields } from './read.ts';
import { choice, colour, ContentError, fields, nonNegative, positive, share, text, textList, triple } from './read.ts';

function coatEyes(value: unknown, where: string): CoatEyes {
  const source: Fields = fields(value, where);
  if (source['part'] !== undefined && source['at'] !== undefined) throw new ContentError(where, 'expected eyes that are a part or a place, not both');
  const placed: boolean = source['at'] !== undefined;
  return {
    color: colour(source, 'color', where),
    part: source['part'] === undefined ? null : text(source, 'part', where),
    at: placed ? triple(source, 'at', where) : null,
    size: placed ? positive(source, 'size', where) : 0,
  };
}

export function rigCoat(value: unknown, where: string): RigCoat {
  const source: Fields = fields(value, where);
  const kind: CoatKind = choice(source, 'kind', COAT_KINDS, where);
  const eyes: CoatEyes = coatEyes(source['eyes'], `${where}.eyes`);
  if (kind === 'bone' && eyes.at === null) throw new ContentError(`${where}.eyes`, 'expected a place for the sockets of a skull');
  return {
    kind,
    dull: share(source, 'dull', where),
    pale: colour(source, 'pale', where),
    depth: share(source, 'depth', where),
    marks: share(source, 'marks', where),
    rim: source['rim'] === undefined ? 0 : nonNegative(source, 'rim', where),
    bare: source['bare'] === undefined ? [] : textList(source, 'bare', where),
    eyes,
  };
}

export function bodyGloss(value: unknown, where: string): BodyGloss {
  const source: Fields = fields(value, where);
  const cloth: number = share(source, 'cloth', where);
  if (cloth <= 0) throw new ContentError(`${where}.cloth`, 'expected a number above 0');
  return { cloth, skin: share(source, 'skin', where), raw: share(source, 'raw', where), gilt: share(source, 'gilt', where) };
}
