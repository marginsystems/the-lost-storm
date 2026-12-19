import { key, t } from '../../sim/text/translate.ts';
import { HOST } from '../host.ts';

export const FIXED_ACTIONS = ['inventory', 'character', 'tree', 'map', 'minimap', 'ladder', 'social', 'flask1', 'flask2', 'flask3', 'flask4', 'flask5', 'pause', 'frameRate', 'names'] as const;
export type FixedAction = (typeof FIXED_ACTIONS)[number];
export const FLASK_ACTIONS: readonly FixedAction[] = ['flask1', 'flask2', 'flask3', 'flask4', 'flask5'];
export type SkillAction = 'primary' | `skill:${number}`;
export const MOVE_ACTIONS = ['moveUp', 'moveLeft', 'moveDown', 'moveRight'] as const;
export type MoveAction = (typeof MOVE_ACTIONS)[number];
export type ActionId = FixedAction | SkillAction | MoveAction;

export const MOVEMENTS = ['click', 'keys'] as const;
export type Movement = (typeof MOVEMENTS)[number];
export const DEFAULT_MOVEMENT: Movement = 'click';

export type ActionGroup = 'Movement' | 'Combat' | 'Flasks' | 'Panels' | 'System';
export const ACTION_GROUPS: readonly ActionGroup[] = ['Movement', 'Combat', 'Flasks', 'Panels', 'System'];

export interface ActionDef {
  readonly id: ActionId;
  readonly label: string;
  readonly group: ActionGroup;
  readonly defaults: readonly string[];
  readonly locked: boolean;
}

export interface SlotDefault {
  readonly name: string;
  readonly bindings: readonly string[];
}

export type Overrides = Readonly<Record<string, readonly string[]>>;

export interface ResolvedKeys {
  readonly table: readonly ActionDef[];
  actionOf(binding: string): ActionId | null;
  bindingsOf(action: ActionId): readonly string[];
  labelOf(action: ActionId): string;
}

export type RebindResult =
  | { readonly kind: 'ok'; readonly overrides: Overrides }
  | { readonly kind: 'conflict'; readonly with: ActionDef }
  | { readonly kind: 'refused'; readonly reason: string };

export const BINDING = {
  leftMouse: 'mouse_left',
  rightMouse: 'mouse_right',
  escape: 'Escape',
  maxLength: 24,
} as const;

export const PRIMARY_LABELS: Readonly<Record<Movement, string>> = { click: key('Move / attack'), keys: key('Attack') };

export const GROUP_LABELS: Readonly<Record<ActionGroup, string>> = { Movement: key('Movement'), Combat: key('Combat'), Flasks: key('Flasks'), Panels: key('Panels'), System: key('System') };

interface MoveDef {
  readonly id: MoveAction;
  readonly label: string;
  readonly code: string;
}

const MOVE_DEFS: readonly MoveDef[] = [
  { id: 'moveUp', label: key('Move up'), code: 'KeyW' },
  { id: 'moveLeft', label: key('Move left'), code: 'KeyA' },
  { id: 'moveDown', label: key('Move down'), code: 'KeyS' },
  { id: 'moveRight', label: key('Move right'), code: 'KeyD' },
];

const MOVE_CODES: ReadonlySet<string> = new Set<string>(MOVE_DEFS.map((def: MoveDef): string => def.code));

const RESERVED: ReadonlySet<string> = new Set<string>([BINDING.leftMouse, 'ShiftLeft', 'ShiftRight', 'Enter', 'NumpadEnter']);

const FIXED_DEFS: readonly (Omit<ActionDef, 'locked'> & { readonly group: ActionGroup })[] = [
  { id: 'flask1', label: key('Flask 1'), group: 'Flasks', defaults: ['Digit1'] },
  { id: 'flask2', label: key('Flask 2'), group: 'Flasks', defaults: ['Digit2'] },
  { id: 'flask3', label: key('Flask 3'), group: 'Flasks', defaults: ['Digit3'] },
  { id: 'flask4', label: key('Flask 4'), group: 'Flasks', defaults: ['Digit4'] },
  { id: 'flask5', label: key('Flask 5'), group: 'Flasks', defaults: ['Digit5'] },
  { id: 'inventory', label: key('Inventory'), group: 'Panels', defaults: ['KeyI'] },
  { id: 'character', label: key('Character'), group: 'Panels', defaults: ['KeyC'] },
  { id: 'tree', label: key('Skill Tree'), group: 'Panels', defaults: ['KeyT'] },
  { id: 'map', label: key('Waypoint map'), group: 'Panels', defaults: ['KeyU'] },
  { id: 'minimap', label: key('Zone map'), group: 'Panels', defaults: ['KeyM', 'Tab'] },
  { id: 'ladder', label: key('Ladder'), group: 'Panels', defaults: ['KeyL'] },
  { id: 'social', label: key('Players'), group: 'Panels', defaults: ['KeyO'] },
  { id: 'pause', label: key('Menu'), group: 'System', defaults: [BINDING.escape, ...HOST.menuKeys] },
  { id: 'frameRate', label: key('Frame rate'), group: 'System', defaults: ['F3'] },
  { id: 'names', label: key('Show item names'), group: 'System', defaults: ['AltLeft', 'AltRight'] },
];

export function isSkillAction(action: ActionId): boolean {
  return action === 'primary' || action.startsWith('skill:');
}

export function flaskAction(slot: number): FixedAction | null {
  return FLASK_ACTIONS[slot] ?? null;
}

export function slotAction(slot: number): SkillAction {
  return slot === 0 ? 'primary' : `skill:${slot}`;
}

export interface Shipped {
  readonly flasks: number;
  readonly ladder: boolean;
}

function shipped(def: ActionDef, build: Shipped): boolean {
  if (def.id === 'ladder' || def.id === 'social') return build.ladder;
  const index: number = FLASK_ACTIONS.findIndex((action: FixedAction): boolean => action === def.id);
  return index < 0 || index < build.flasks;
}

export function actionTable(slots: readonly SlotDefault[], build: Shipped, movement: Movement = DEFAULT_MOVEMENT): readonly ActionDef[] {
  const byKeys: boolean = movement === 'keys';
  const moves: ActionDef[] = MOVE_DEFS.map((def: MoveDef): ActionDef => ({ id: def.id, label: t(def.label), group: 'Movement', defaults: byKeys ? [def.code] : [], locked: !byKeys }));
  const skills: ActionDef[] = slots.map(
    (slot: SlotDefault, index: number): ActionDef =>
      index === 0
        ? { id: 'primary', label: t(PRIMARY_LABELS[movement]), group: 'Combat', defaults: [BINDING.leftMouse], locked: true }
        : { id: slotAction(index), label: slot.name, group: 'Combat', defaults: byKeys ? slot.bindings.filter((code: string): boolean => !MOVE_CODES.has(code)) : slot.bindings, locked: false },
  );
  const fixed: ActionDef[] = FIXED_DEFS.map((def): ActionDef => Object.assign({ locked: false }, def, { label: t(def.label) })).filter((def: ActionDef): boolean => shipped(def, build));
  const combat: ActionDef[] = [...skills, ...fixed.filter((def: ActionDef): boolean => def.group === 'Combat')];
  return [...moves, ...combat, ...fixed.filter((def: ActionDef): boolean => def.group !== 'Combat')];
}

export function freeMoveKeys(overrides: Overrides): Overrides {
  const kept: [string, readonly string[]][] = Object.entries(overrides).map(([action, codes]: [string, readonly string[]]): [string, readonly string[]] => [action, codes.filter((code: string): boolean => !MOVE_CODES.has(code))]);
  return Object.fromEntries(kept.filter(([, codes]: [string, readonly string[]]): boolean => codes.length > 0));
}

export function isBindingCode(value: string): boolean {
  return value.length > 0 && value.length <= BINDING.maxLength && /^[A-Za-z0-9_]+$/.test(value);
}

function bindingsFrom(def: ActionDef, overrides: Overrides): readonly string[] {
  if (def.locked) return def.defaults;
  const own: readonly string[] | undefined = overrides[def.id];
  if (own !== undefined) return own;
  const claimed: ReadonlySet<string> = new Set<string>(Object.values(overrides).flat());
  return def.defaults.filter((code: string): boolean => !claimed.has(code));
}

function collisions(table: readonly ActionDef[], overrides: Overrides): number {
  const seen: Set<string> = new Set<string>();
  let count = 0;
  for (const def of table) {
    for (const code of bindingsFrom(def, overrides)) {
      if (seen.has(code)) count += 1;
      seen.add(code);
    }
  }
  return count;
}

function allowed(def: ActionDef, list: readonly string[]): boolean {
  return list.every((code: string): boolean => isBindingCode(code) && !RESERVED.has(code) && (code !== BINDING.escape || def.id === 'pause') && (code !== BINDING.rightMouse || isSkillAction(def.id)));
}

export function sanitizeOverrides(table: readonly ActionDef[], raw: Overrides): Overrides {
  let kept: Overrides = {};
  for (const def of table) {
    const list: readonly string[] | undefined = raw[def.id];
    if (def.locked || list === undefined || list.length === 0 || !allowed(def, list)) continue;
    const next: Overrides = { ...kept, [def.id]: list };
    if (collisions(table, next) <= collisions(table, kept)) kept = next;
  }
  return kept;
}

export function resolveKeys(table: readonly ActionDef[], overrides: Overrides): ResolvedKeys {
  const byCode: Map<string, ActionId> = new Map<string, ActionId>();
  const byAction: Map<ActionId, readonly string[]> = new Map<ActionId, readonly string[]>();
  for (const def of table) {
    const list: readonly string[] = bindingsFrom(def, overrides);
    byAction.set(def.id, list);
    for (const code of list) byCode.set(code, def.id);
  }
  return {
    table,
    actionOf(binding: string): ActionId | null {
      return byCode.get(binding) ?? null;
    },
    bindingsOf(action: ActionId): readonly string[] {
      return byAction.get(action) ?? [];
    },
    labelOf(action: ActionId): string {
      const first: string | undefined = byAction.get(action)?.[0];
      return first === undefined ? '' : keyLabel(first);
    },
  };
}

const SPOKEN: ReadonlyMap<string, string> = new Map<string, string>([
  [BINDING.leftMouse, key('LMB')],
  [BINDING.rightMouse, key('RMB')],
  ['mouse_middle', key('MMB')],
  ['Escape', key('Esc')],
  ['Space', key('Space')],
  ['ArrowUp', key('Up')],
  ['ArrowDown', key('Down')],
  ['ArrowLeft', key('Left')],
  ['ArrowRight', key('Right')],
  ['AltLeft', key('Alt')],
  ['AltRight', key('Alt')],
]);

const SYMBOLS: ReadonlyMap<string, string> = new Map<string, string>([
  ['Backquote', '`'],
  ['Minus', '-'],
  ['Equal', '='],
  ['BracketLeft', '['],
  ['BracketRight', ']'],
  ['Semicolon', ';'],
  ['Quote', "'"],
  ['Comma', ','],
  ['Period', '.'],
  ['Slash', '/'],
  ['Backslash', '\\'],
]);

export function keyLabel(code: string): string {
  const spoken: string | undefined = SPOKEN.get(code);
  if (spoken !== undefined) return t(spoken);
  const symbol: string | undefined = SYMBOLS.get(code);
  if (symbol !== undefined) return symbol;
  if (code.startsWith('Key') || code.startsWith('Digit')) return code.replace(/^(Key|Digit)/, '');
  if (code.startsWith('Numpad')) return t('Num {key}', { key: code.slice('Numpad'.length) });
  return code;
}

export function rebind(table: readonly ActionDef[], overrides: Overrides, action: ActionId, code: string): RebindResult {
  const target: ActionDef | undefined = table.find((def: ActionDef): boolean => def.id === action);
  if (target === undefined || target.locked) return { kind: 'refused', reason: t('That action cannot be rebound.') };
  if (!isBindingCode(code)) return { kind: 'refused', reason: t('That key cannot be used.') };
  if (RESERVED.has(code)) return { kind: 'refused', reason: t('{key} is reserved.', { key: keyLabel(code) }) };
  if (code === BINDING.rightMouse && !isSkillAction(action)) return { kind: 'refused', reason: t('Only skills can use the right mouse button.') };
  if (code === BINDING.escape && action !== 'pause') return { kind: 'refused', reason: t('Esc is reserved for closing panels and the menu.') };
  const owner: ActionDef | undefined = table.find((def: ActionDef): boolean => def.id !== action && bindingsFrom(def, overrides).includes(code));
  if (owner !== undefined) return { kind: 'conflict', with: owner };
  return { kind: 'ok', overrides: { ...overrides, [action]: [code] } };
}

export function slotName(slot: number): string {
  return slot === 0 ? t('Move / attack') : t('Skill slot {slot}', { slot });
}
