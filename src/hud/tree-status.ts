import type { Content, SkillTreeNodeDef, SpecialtyDef } from '../../sim/content/types.ts';
import { joinBlock } from '../../sim/progression.ts';
import { closingSpecialties } from '../../sim/specialty.ts';
import type { JoinBlock, RefundBlock } from '../../sim/progression.ts';
import { promptText, use } from './prompts.ts';
import { key, t, tn } from '../../sim/text/translate.ts';

export const TREE_NODE_COST: number = 1;

export type TreeNodeStatus =
  | { readonly kind: 'allocated' }
  | { readonly kind: 'available' }
  | { readonly kind: 'no_points' }
  | { readonly kind: 'locked'; readonly needs: JoinBlock }
  | { readonly kind: 'closed'; readonly chosen: readonly string[] };

export function treeStateKey(allocated: readonly string[], skillPoints: number, group: string | null): string {
  return JSON.stringify([allocated, skillPoints > 0, group]);
}

export function treeNodeStatus(content: Content, allocated: readonly string[], skillPoints: number, node: SkillTreeNodeDef, trunk?: readonly string[]): TreeNodeStatus {
  if (allocated.includes(node.id)) return { kind: 'allocated' };
  const closing: readonly SpecialtyDef[] = closingSpecialties(content, allocated, node);
  if (closing.length > 0) return { kind: 'closed', chosen: closing.map((entry: SpecialtyDef): string => entry.name) };
  const needs: JoinBlock | null = joinBlock(content, allocated, node, trunk);
  if (needs !== null) return { kind: 'locked', needs };
  return skillPoints > 0 ? { kind: 'available' } : { kind: 'no_points' };
}

export function costLine(): string {
  return tn('Cost {count} skill point', 'Cost {count} skill points', TREE_NODE_COST);
}

const SETTLED_LINES: Readonly<Record<Exclude<TreeNodeStatus['kind'], 'locked' | 'closed'>, string>> = {
  allocated: key('Allocated'),
  available: key('allocate'),
  no_points: key('No skill points to spend'),
};

const LOCKED_LINES: Readonly<Record<JoinBlock, string>> = {
  begin: key('Begin at a starting place first'),
  connect: key('Connect to a place you hold'),
  branch: key('Only your largest group of places can grow'),
};

function spokenList(names: readonly string[]): string {
  if (names.length <= 1) return names.join('');
  return t('{first} and {last}', { first: names.slice(0, -1).join(', '), last: names[names.length - 1] ?? '' });
}

export function closedLine(chosen: readonly string[]): string {
  return t('Closed · you follow {names} · give one up to follow this', { names: spokenList(chosen) });
}

export function statusLine(status: TreeNodeStatus, touch: boolean): string {
  if (status.kind === 'locked') return t(LOCKED_LINES[status.needs]);
  if (status.kind === 'closed') return closedLine(status.chosen);
  if (status.kind === 'available') return promptText(touch, use(t(SETTLED_LINES.available)));
  return t(SETTLED_LINES[status.kind]);
}

const TAKEN_LINES: Readonly<Record<RefundBlock, string>> = {
  not_held: key('Taken'),
  split: key('Taken · giving it back would cut off places beyond it'),
  root: key('Taken · everything you hold grows from here'),
};

export function takenLine(block: RefundBlock | null): string {
  return block === null ? t('Taken') : t(TAKEN_LINES[block]);
}

export function lockedLine(status: TreeNodeStatus, steps: number, touch: boolean): string {
  const line: string = statusLine(status, touch);
  return steps > 0 && status.kind !== 'closed' ? tn('{line} · {count} point along the lit route', '{line} · {count} points along the lit route', steps * TREE_NODE_COST, { line }) : line;
}

export function pointsPrompt(points: number, held: number): string {
  if (held === 0) return t('Choose where you begin');
  return tn('{count} point: choose a place', '{count} points: choose a place', points);
}
