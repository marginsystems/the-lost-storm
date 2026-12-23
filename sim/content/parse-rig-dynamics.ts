import type { RigChain, RigCollider, RigDynamics } from './rig-types.ts';
import type { Fields } from './read.ts';
import { ContentError, each, fields, flag, nonNegative, numeric, positive, text, textList } from './read.ts';

export const NO_DYNAMICS: RigDynamics = { chains: [], colliders: [] };

export function chainSwing(source: Fields, where: string): Omit<RigChain, 'bones'> {
  const maxAngleDegrees: number = positive(source, 'maxAngleDegrees', where);
  if (maxAngleDegrees > 180) throw new ContentError(`${where}.maxAngleDegrees`, 'expected an angle up to 180');
  return {
    stiffness: nonNegative(source, 'stiffness', where),
    tipStiffness: nonNegative(source, 'tipStiffness', where),
    damping: nonNegative(source, 'damping', where),
    drag: nonNegative(source, 'drag', where),
    gravity: numeric(source, 'gravity', where),
    wind: nonNegative(source, 'wind', where),
    radius: nonNegative(source, 'radius', where),
    maxAngleDegrees,
    ...(source['stillWhenCovered'] === undefined ? {} : { stillWhenCovered: flag(source, 'stillWhenCovered', where) }),
    ...(source['hangs'] === undefined ? {} : { hangs: flag(source, 'hangs', where) }),
  };
}

function chain(value: unknown, where: string): RigChain {
  const source: Fields = fields(value, where);
  const bones: string[] = textList(source, 'bones', where);
  if (bones.length === 0) throw new ContentError(`${where}.bones`, 'expected at least one bone');
  return { bones, ...chainSwing(source, where) };
}

export function collider(value: unknown, where: string): RigCollider {
  const source: Fields = fields(value, where);
  return { from: text(source, 'from', where), to: text(source, 'to', where), radius: positive(source, 'radius', where) };
}

export function rigDynamics(value: unknown, where: string): RigDynamics {
  if (value === undefined) return NO_DYNAMICS;
  const source: Fields = fields(value, where);
  return {
    chains: each(source['chains'], `${where}.chains`, chain),
    colliders: source['colliders'] === undefined ? [] : each(source['colliders'], `${where}.colliders`, collider),
  };
}
