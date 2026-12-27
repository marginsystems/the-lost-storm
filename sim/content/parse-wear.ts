import { wearModel } from '../wear.ts';
import { dressing } from './parse-props.ts';
import { choice, choiceList, colour, ContentError, type Fields, fields, flag, positive, share, text, textList } from './read.ts';
import { WEAR_REGIONS, type WearAccent, type WearableDef, type WearMark, type WearOverlay } from './wear-types.ts';

function wearMark(value: unknown, where: string): WearMark {
  const source: Fields = fields(value, where);
  const u: number = share(source, 'u', where);
  const v: number = share(source, 'v', where);
  const halfWidth: number = positive(source, 'halfWidth', where);
  const halfHeight: number = positive(source, 'halfHeight', where);
  if (u - halfWidth < 0 || u + halfWidth > 1 || v - halfHeight < 0 || v + halfHeight > 1) throw new ContentError(where, 'the mark must fit inside the texture');
  return { u, v, halfWidth, halfHeight };
}

function wearAccent(value: unknown, where: string): WearAccent {
  const source: Fields = fields(value, where);
  return { material: text(source, 'material', where), color: colour(source, 'color', where), strength: positive(source, 'strength', where), mark: source['mark'] === undefined ? null : wearMark(source['mark'], `${where}.mark`) };
}

function wearPieceTints(value: unknown, where: string): Readonly<Record<string, string>> {
  const source: Fields = fields(value, where);
  return Object.fromEntries(Object.keys(source).map((piece: string): [string, string] => [piece, colour(source, piece, where)]));
}

function wearFrameTints(value: unknown, where: string): ReadonlyMap<string, Readonly<Record<string, string>>> {
  return new Map(Object.entries(fields(value, where)).map(([frame, tints]: [string, unknown]): [string, Readonly<Record<string, string>>] =>
    [frame, wearPieceTints(tints, `${where}.${frame}`)]));
}

function wearOverlay(value: unknown, where: string, garment: string, base: readonly string[]): WearOverlay {
  const source: Fields = fields(value, where);
  const frame: string = text(source, 'frame', where);
  const model: string = text(source, 'model', where);
  const pieces: string[] = textList(source, 'pieces', where);
  const replaces: string[] = source['replaces'] === undefined ? [] : textList(source, 'replaces', where);
  if (model.trim() === '') throw new ContentError(`${where}.model`, 'expected a model path');
  if (pieces.length === 0 || pieces.some((name: string): boolean => name.trim() === '') || new Set(pieces).size !== pieces.length) throw new ContentError(`${where}.pieces`, 'expected one or more distinct piece names');
  if (new Set(replaces).size !== replaces.length || replaces.some((name: string): boolean => !base.includes(name))) throw new ContentError(`${where}.replaces`, 'expected distinct base pieces');
  if (replaces.length > 0 && base.every((name: string): boolean => replaces.includes(name)) && wearModel({ model: garment }, frame) !== wearModel({ model }, frame)) throw new ContentError(`${where}.replaces`, 'an overlay from a different model must keep a base piece');
  return { frame, model, pieces, replaces, ...(source['dyes'] === undefined ? {} : { dyes: wearPieceTints(source['dyes'], `${where}.dyes`) }) };
}

export function wearable(value: unknown, where: string): WearableDef {
  const source: Fields = fields(value, where);
  const model: string = text(source, 'model', where);
  const pieces: string[] = source['pieces'] === undefined ? [] : textList(source, 'pieces', where);
  return {
    id: text(source, 'id', where),
    model,
    pieces,
    ...(source['overlay'] === undefined ? {} : { overlay: wearOverlay(source['overlay'], `${where}.overlay`, model, pieces) }),
    region: choice(source, 'region', WEAR_REGIONS, where),
    ...(source['frames'] === undefined ? {} : { frames: textList(source, 'frames', where) }),
    covers: source['covers'] === undefined ? [] : choiceList(source, 'covers', WEAR_REGIONS, where),
    ...(source['skirtCut'] === undefined ? {} : { skirtCut: choice(source, 'skirtCut', ['mini', 'uniform'] as const, where) }),
    ...(source['showsFringe'] === undefined ? {} : { showsFringe: flag(source, 'showsFringe', where) }),
    fit: source['fit'] === undefined ? null : text(source, 'fit', where),
    fits: dressing(source['fits'], `${where}.fits`),
    surfaces: dressing(source['surfaces'], `${where}.surfaces`),
    tint: text(source, 'tint', where),
    hides: textList(source, 'hides', where),
    ...(source['pieceTints'] === undefined ? {} : { pieceTints: wearPieceTints(source['pieceTints'], `${where}.pieceTints`) }),
    ...(source['pieceTintsByFrame'] === undefined ? {} : { pieceTintsByFrame: wearFrameTints(source['pieceTintsByFrame'], `${where}.pieceTintsByFrame`) }),
    wakeLamps: source['wakeLamps'] === undefined ? 1 : share(source, 'wakeLamps', where),
    iconWith: source['iconWith'] === undefined ? [] : textList(source, 'iconWith', where),
    ...(source['accent'] === undefined ? {} : { accent: wearAccent(source['accent'], `${where}.accent`) }),
  };
}
