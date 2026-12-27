import type { InnerLight, RigRest, RigRestMoment, SplitCrown } from './rig-types.ts';
import type { RigActionClip, RigClips, RigPrivateBody, RigPrivateClip, RigPrivateClips, RigStrikeClip, RigContact, RigDef, RigSocket, RigStanceClips } from './types.ts';
import type { Fields } from './read.ts';
import { colour, ContentError, each, fields, flag, nullableText, numeric, positive, text, textList, triple } from './read.ts';
import { rigGaits } from './parse-gaits.ts';
import { rigCloth } from './parse-rig-cloth.ts';
import { looseBones } from './loose-bones.ts';
import { bodyGloss, rigCoat } from './parse-rig-coat.ts';
import { rigDynamics } from './parse-rig-dynamics.ts';
import { rigGather } from './rig-gather.ts';
import { rigLean } from './rig-lean.ts';
import { rigReel } from './rig-reel.ts';
import { rigTumble } from './rig-tumble.ts';

export const RIG_DEFAULTS = { skin: '#ffffff' } as const;

function impactOf(entry: Fields, where: string): number {
  const impactFraction: number = numeric(entry, 'impactFraction', where);
  if (impactFraction < 0 || impactFraction >= 1) throw new ContentError(`${where}.impactFraction`, 'expected a number from 0 up to, but not including, 1');
  return impactFraction;
}

function strikeClip(value: unknown, where: string): RigStrikeClip {
  const entry: Fields = fields(value, where);
  return { clip: text(entry, 'clip', where), impactFraction: impactOf(entry, where) };
}

function privateClip(value: unknown, where: string): RigPrivateClip | null {
  return value === undefined ? null : strikeClip(value, where);
}

function otherStrikes(entry: Fields, where: string): Pick<RigPrivateClip, 'others'> {
  if (entry['others'] === undefined) return {};
  const others: RigStrikeClip[] = each(entry['others'], `${where}.others`, strikeClip);
  if (others.length === 0) throw new ContentError(`${where}.others`, 'expected at least one clip');
  return { others };
}
function privateActions(value: unknown, where: string): Record<string, RigPrivateClip> {
  const actions: Record<string, RigPrivateClip> = {};
  if (value === undefined) return actions;
  const source: Fields = fields(value, where);
  for (const key of Object.keys(source)) {
    const at: string = `${where}.${key}`;
    actions[key] = { ...strikeClip(source[key], at), ...otherStrikes(fields(source[key], at), at) };
  }
  return actions;
}

function privateClipSet(value: unknown, where: string): RigPrivateClips {
  if (value === undefined) return { actions: {} };
  const source: Fields = fields(value, where);
  return {
    ...(source['idle'] === undefined ? {} : { idle: text(source, 'idle', where) }),
    ...(source['run'] === undefined ? {} : { run: text(source, 'run', where) }),
    ...(source['hit'] === undefined ? {} : { hit: textList(source, 'hit', where) }),
    ...(source['death'] === undefined ? {} : { death: textList(source, 'death', where) }),
    ...(source['rise'] === undefined ? {} : { rise: text(source, 'rise', where) }),
    actions: privateActions(source['actions'], `${where}.actions`),
  };
}

function jointLists(value: unknown, where: string): Readonly<Record<string, readonly string[]>> {
  const source: Fields = fields(value, where);
  const lists: Record<string, readonly string[]> = {};
  for (const key of Object.keys(source)) lists[key] = textList(source, key, where);
  return lists;
}

function splitCrown(value: unknown, where: string): SplitCrown {
  const source: Fields = fields(value, where);
  return { at: triple(source, 'at', where), reach: positive(source, 'reach', where), cells: positive(source, 'cells', where) };
}

function innerLight(value: unknown, where: string): InnerLight {
  const source: Fields = fields(value, where);
  const [from, full, low, high] = [numeric(source, 'from', where), numeric(source, 'full', where), numeric(source, 'low', where), numeric(source, 'high', where)];
  if (full <= from) throw new ContentError(`${where}.full`, 'expected a number above from');
  if (high <= low) throw new ContentError(`${where}.high`, 'expected a number above low');
  return { color: colour(source, 'color', where), paint: triple(source, 'paint', where), strength: positive(source, 'strength', where), core: positive(source, 'core', where), coreGain: positive(source, 'coreGain', where), from, full, low, high, ...(source['facets'] === undefined ? {} : { facets: positive(source, 'facets', where) }), ...(source['crown'] === undefined ? {} : { crown: splitCrown(source['crown'], `${where}.crown`) }) };
}

function privateBody(value: unknown, where: string): RigPrivateBody {
  const source: Fields = fields(value, where);
  return {
    model: text(source, 'model', where),
    ...(source['scale'] === undefined ? {} : { scale: positive(source, 'scale', where) }),
    ...(source['yawOffsetDegrees'] === undefined ? {} : { yawOffsetDegrees: numeric(source, 'yawOffsetDegrees', where) }),
    ...(source['height'] === undefined ? {} : { height: positive(source, 'height', where) }),
    ...(source['lift'] === undefined ? {} : { lift: lift(source, where) }),
    ...(source['kneels'] === undefined ? {} : { kneels: flag(source, 'kneels', where) }),
    ...(source['innerLight'] === undefined ? {} : { innerLight: innerLight(source['innerLight'], `${where}.innerLight`) }),
    ...(source['gloss'] === undefined ? {} : { gloss: bodyGloss(source['gloss'], `${where}.gloss`) }),
    ...(source['cloth'] === undefined ? {} : { cloth: rigCloth(source['cloth'], `${where}.cloth`) }),
    ...(source['gaits'] === undefined ? {} : { gaits: rigGaits(source['gaits'], `${where}.gaits`) }),
    clips: privateClipSet(source['clips'], `${where}.clips`),
  };
}

function actionClips(value: unknown, where: string): Record<string, RigActionClip> {
  const actionFields: Fields = fields(value, where);
  const actions: Record<string, RigActionClip> = {};
  for (const key of Object.keys(actionFields)) {
    const entry: Fields = fields(actionFields[key], `${where}.${key}`);
    actions[key] = { clip: text(entry, 'clip', `${where}.${key}`), impactFraction: impactOf(entry, `${where}.${key}`), private: privateClip(entry['private'], `${where}.${key}.private`), ...(entry['whileLoading'] === undefined ? {} : { whileLoading: text(entry, 'whileLoading', `${where}.${key}`) }) };
  }
  for (const [key, action] of Object.entries(actions)) {
    if (action.whileLoading === undefined) continue;
    const substitute: RigActionClip | undefined = actions[action.whileLoading];
    if (substitute === undefined || substitute.whileLoading !== undefined) throw new Error(`${where}.${key}.whileLoading must name a fully loaded action`);
  }
  return actions;
}

function socketSet(value: unknown, where: string): Record<string, RigSocket> {
  const sockets: Record<string, RigSocket> = {};
  if (value === undefined) return sockets;
  const source: Fields = fields(value, where);
  for (const key of Object.keys(source)) sockets[key] = rigSocket(source[key], `${where}.${key}`);
  return sockets;
}

function restMoment(value: unknown, where: string): RigRestMoment {
  const source: Fields = fields(value, where);
  return { clip: text(source, 'clip', where), free: source['free'] === undefined ? [] : textList(source, 'free', where) };
}

function restClips(source: Fields, where: string): { readonly rest?: RigRest } {
  if (source['rest'] === undefined) return {};
  const at: string = `${where}.rest`;
  const rest: Fields = fields(source['rest'], at);
  return { rest: { enter: text(rest, 'enter', at), loop: text(rest, 'loop', at), moments: each(rest['moments'], `${at}.moments`, restMoment) } };
}

function checkFreeSockets(clips: RigClips, sockets: Readonly<Record<string, RigSocket>>, where: string): void {
  const unarmed: readonly RigStanceClips[] = clips.unarmed === null ? [] : [clips.unarmed];
  for (const set of [{ rest: clips.rest, sockets: {} }, ...unarmed, ...Object.values(clips.stances)]) {
    for (const moment of set.rest?.moments ?? []) {
      const unknown: string | undefined = moment.free.find((socket: string): boolean => !(socket in sockets) && !(socket in set.sockets));
      if (unknown !== undefined) throw new ContentError(`${where}.clips`, `the moment ${moment.clip} wants the socket ${unknown} free, but the rig has no such socket`);
    }
  }
}

function stanceClips(value: unknown, where: string): RigStanceClips {
  const source: Fields = fields(value, where);
  const run: Pick<RigStanceClips, 'run'> = source['run'] === undefined ? {} : { run: text(source, 'run', where) };
  const overrides: Pick<RigStanceClips, 'actionClipOverrides'> = source['actionClipOverrides'] === undefined ? {} : {
    actionClipOverrides: clipOverrides(source['actionClipOverrides'], `${where}.actionClipOverrides`),
  };
  return { idle: text(source, 'idle', where), ...restClips(source, where), ...run, ...overrides, actions: actionClips(source['actions'], `${where}.actions`), sockets: socketSet(source['sockets'], `${where}.sockets`) };
}

function clipOverrides(value: unknown, where: string): Record<string, string> {
  const source: Fields = fields(value, where);
  return Object.fromEntries(Object.keys(source).map((key: string): [string, string] => [key, text(source, key, where)]));
}

function unarmedClips(value: unknown, where: string): RigStanceClips | null {
  return value === undefined || value === null ? null : stanceClips(value, where);
}

function stanceSets(value: unknown, where: string): Record<string, RigStanceClips> {
  const stances: Record<string, RigStanceClips> = {};
  if (value === undefined) return stances;
  const source: Fields = fields(value, where);
  for (const key of Object.keys(source)) stances[key] = stanceClips(source[key], `${where}.${key}`);
  return stances;
}

function rigClips(value: unknown, where: string): RigClips {
  const source: Fields = fields(value, where);
  const actions: Record<string, RigActionClip> = actionClips(source['actions'], `${where}.actions`);
  const hit: string[] = source['hit'] === undefined ? [] : textList(source, 'hit', where);
  const death: string[] = source['death'] === undefined ? [] : textList(source, 'death', where);
  return { idle: text(source, 'idle', where), ...restClips(source, where), run: text(source, 'run', where), hit, death, rise: source['rise'] === undefined ? null : nullableText(source, 'rise', where), actions, unarmed: unarmedClips(source['unarmed'], `${where}.unarmed`), stances: stanceSets(source['stances'], `${where}.stances`) };
}

function rigSocket(value: unknown, where: string): RigSocket {
  const source: Fields = fields(value, where);
  return { bone: text(source, 'bone', where), position: triple(source, 'position', where), rotationDegrees: triple(source, 'rotationDegrees', where), scale: numeric(source, 'scale', where) };
}

function rigContact(value: unknown, where: string): RigContact {
  const source: Fields = fields(value, where);
  return { bone: text(source, 'bone', where), radius: positive(source, 'radius', where) };
}

function lift(source: Fields, where: string): number {
  const metres: number = numeric(source, 'lift', where);
  if (metres < 0) throw new ContentError(`${where}.lift`, 'expected a height of zero or more');
  return metres;
}

function checkedBody(body: RigPrivateBody, clips: RigClips, where: string): RigPrivateBody {
  const unknown: string | undefined = Object.keys(body.clips.actions).find((key: string): boolean => clips.actions[key] === undefined);
  if (unknown !== undefined) throw new ContentError(`${where}.clips.actions.${unknown}`, 'a private body can only replace an action its public rig has');
  return body;
}

export function rig(value: unknown, where: string): RigDef {
  const source: Fields = fields(value, where);
  const gestures: Fields | undefined = source['gestureSet'] === undefined ? undefined : fields(source['gestureSet'], `${where}.gestureSet`);
  const clips: RigClips = rigClips(source['clips'], `${where}.clips`);
  const sockets: Record<string, RigSocket> = socketSet(fields(source['sockets'], `${where}.sockets`), `${where}.sockets`);
  checkFreeSockets(clips, sockets, where);
  const bodyParts: Readonly<Record<string, readonly string[]>> = jointLists(source['bodyParts'], `${where}.bodyParts`);
  return {
    id: text(source, 'id', where),
    url: text(source, 'url', where),
    clipFolder: text(source, 'clipFolder', where),
    ...(gestures === undefined ? {} : { gestureSet: { folder: text(gestures, 'folder', `${where}.gestureSet`), clips: textList(gestures, 'clips', `${where}.gestureSet`) } }),
    frame: source['frame'] === undefined ? '' : text(source, 'frame', where),
    ...(source['pictureFrame'] === undefined ? {} : { pictureFrame: text(source, 'pictureFrame', where) }),
    ...(source['preloadWear'] === undefined ? {} : { preloadWear: flag(source, 'preloadWear', where) }),
    scale: numeric(source, 'scale', where),
    yawOffsetDegrees: numeric(source, 'yawOffsetDegrees', where),
    height: numeric(source, 'height', where),
    rootMotionBone: nullableText(source, 'rootMotionBone', where),
    gaits: rigGaits(source['gaits'], `${where}.gaits`),
    ...(source['lean'] === undefined ? {} : { lean: rigLean(source['lean'], `${where}.lean`) }),
    idleRate: source['idleRate'] === undefined ? 1 : numeric(source, 'idleRate', where),
    ...(source['gather'] === undefined ? {} : { gather: rigGather(source['gather'], `${where}.gather`) }),
    clips,
    sockets,
    ...(source['reel'] === undefined ? {} : { reel: rigReel(source['reel'], `${where}.reel`) }),
    hiddenNodes: textList(source, 'hiddenNodes', where),
    bodyParts,
    ...(source['flex'] === undefined ? {} : { flex: jointLists(source['flex'], `${where}.flex`) }),
    ...(source['coat'] === undefined ? {} : { coat: rigCoat(source['coat'], `${where}.coat`) }),
    ...(source['loose'] === undefined ? {} : { loose: looseBones(source['loose'], `${where}.loose`) }),
    ...(source['tumble'] === undefined ? {} : { tumble: rigTumble(source['tumble'], `${where}.tumble`) }),
    base: source['base'] === undefined ? [] : textList(source, 'base', where),
    contacts: source['contacts'] === undefined ? [] : each(source['contacts'], `${where}.contacts`, rigContact),
    dynamics: rigDynamics(source['dynamics'], `${where}.dynamics`),
    lift: source['lift'] === undefined ? 0 : lift(source, where),
    skin: source['skin'] === undefined ? RIG_DEFAULTS.skin : colour(source, 'skin', where),
    ...(source['private'] === undefined ? {} : { private: checkedBody(privateBody(source['private'], `${where}.private`), clips, `${where}.private`) }),
  };
}
