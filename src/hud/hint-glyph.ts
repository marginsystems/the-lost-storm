import type { HintDef, HintInputDef } from '../../sim/content/hints.ts';
import { t } from '../../sim/text/translate.ts';
import type { World } from '../../sim/world/types.ts';
import { BINDING, MOVE_ACTIONS } from '../settings/bindings.ts';
import type { MoveAction, ResolvedKeys } from '../settings/bindings.ts';
import { el } from './dom.ts';
import { iconSvg } from './icons.ts';
import { hintAction, keyLabel, touchLabel } from './key-labels.ts';
import type { TouchLabel } from './key-labels.ts';

export type MouseSide = 'left' | 'right';

export type HintGlyph =
  | { readonly kind: 'none' }
  | { readonly kind: 'mouse'; readonly side: MouseSide; readonly name: string }
  | { readonly kind: 'tap'; readonly name: string }
  | { readonly kind: 'keys'; readonly caps: readonly string[]; readonly held: boolean; readonly name: string }
  | { readonly kind: 'button'; readonly icon: string; readonly name: string };

const NONE: HintGlyph = { kind: 'none' };

const SVG: string = '<svg viewBox="0 0 26 34" aria-hidden="true">';

const MOUSE_BODY: string = `${SVG}<rect class="hg-shell" x="1.5" y="1.5" width="23" height="31" rx="11.5"/><path class="hg-seam" d="M13 1.5v12M1.5 13.5h23"/></svg>`;

const MOUSE_SIDES: Readonly<Record<MouseSide, string>> = {
  left: `${SVG}<path d="M12 2.6v9.9H2.6V13A10.4 10.4 0 0 1 12 2.6z"/></svg>`,
  right: `${SVG}<path d="M14 2.6v9.9h9.4V13A10.4 10.4 0 0 0 14 2.6z"/></svg>`,
};

export const FINGER: string = `${SVG}<path class="hg-shell" d="M9.2 20.4V7.6a2.3 2.3 0 0 1 4.6 0v8l6.9 1.5a3.6 3.6 0 0 1 2.8 4.1l-1 6.6a5.2 5.2 0 0 1-5.2 4.4h-3.9a6 6 0 0 1-4.7-2.3l-5-6.4a2 2 0 0 1 2.8-2.8z"/></svg>`;

const TICK: string = `${SVG}<path d="M5 17.8l5.4 5.6L21.4 11"/></svg>`;

function boundTo(keys: ResolvedKeys, name: string): string {
  const action = hintAction(name);
  return action === null ? '' : (keys.bindingsOf(action)[0] ?? '');
}

function keyGlyph(keys: ResolvedKeys, name: string, held: boolean): HintGlyph {
  const binding: string = boundTo(keys, name);
  if (binding === BINDING.leftMouse) return { kind: 'mouse', side: 'left', name: t('Click') };
  if (binding === BINDING.rightMouse) return { kind: 'mouse', side: 'right', name: t('RMB') };
  const label: string = keyLabel(keys, name);
  return label === '' ? NONE : { kind: 'keys', caps: [label], held, name: label };
}

function moveGlyph(keys: ResolvedKeys): HintGlyph {
  const caps: string[] = MOVE_ACTIONS.map((action: MoveAction): string => keys.labelOf(action)).filter((label: string): boolean => label !== '');
  return caps.length === 0 ? { kind: 'mouse', side: 'left', name: t('Click') } : { kind: 'keys', caps, held: false, name: caps.join(' ') };
}

function buttonGlyph(label: TouchLabel): HintGlyph {
  return label.kind === 'icon' ? { kind: 'button', icon: label.icon, name: label.name } : NONE;
}

export function hintGlyph(input: HintInputDef, keys: ResolvedKeys, world: World, touch: boolean): HintGlyph {
  let glyph: HintGlyph;
  switch (input.type) {
    case 'none':
      glyph = NONE;
      break;
    case 'walk':
      glyph = touch ? { kind: 'tap', name: t('Tap') } : moveGlyph(keys);
      break;
    case 'point':
      glyph = touch ? { kind: 'tap', name: t('Tap') } : { kind: 'mouse', side: 'left', name: t('Click') };
      break;
    case 'press':
    case 'hold':
      glyph = touch ? buttonGlyph(touchLabel(world, input.key)) : keyGlyph(keys, input.key, input.type === 'hold');
      break;
  }
  return glyph;
}

export function hintWords(hint: HintDef, glyph: HintGlyph): string {
  return hint.input.type === 'walk' && glyph.kind === 'keys' ? t('Walk') : t(hint.text);
}

function layer(className: string, svg: string, parent: HTMLElement): void {
  el('i', className, parent).innerHTML = svg;
}

function drawKind(root: HTMLElement, glyph: Exclude<HintGlyph, { kind: 'none' }>): void {
  switch (glyph.kind) {
    case 'mouse':
      layer('hg-body', MOUSE_BODY, root);
      layer('hg-lit', MOUSE_SIDES[glyph.side], root);
      break;
    case 'tap':
      el('i', 'hg-touch', root);
      layer('hg-body', FINGER, root);
      break;
    case 'keys':
      root.classList.toggle('held', glyph.held);
      for (const cap of glyph.caps) el('span', 'hg-face', el('span', 'hg-cap', root)).textContent = cap;
      break;
    case 'button':
      layer('hg-disc', iconSvg(glyph.icon), root);
      break;
  }
}

export function drawHintGlyph(parent: HTMLElement, glyph: HintGlyph): void {
  if (glyph.kind === 'none') return;
  const root: HTMLElement = el('span', `hint-glyph ${glyph.kind}`, parent);
  root.setAttribute('role', 'img');
  root.setAttribute('aria-label', glyph.name);
  const art: HTMLElement = el('span', 'hg-art', root);
  drawKind(art, glyph);
  layer('hg-tick', TICK, root);
}
