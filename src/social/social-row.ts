import { key, t } from '../../sim/text/translate.ts';
import { el, setText } from '../hud/dom.ts';
import type { Person, ZoneNames } from './social-model.ts';
import { personPlace, SOCIAL } from './social-model.ts';

export const SOCIAL_ROW = { leaveMs: 600, removeText: key('Remove friend?') } as const;

const CROSS: string = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><path d="M4.5 4.5 11.5 11.5M11.5 4.5 4.5 11.5"/></svg>';

export interface RowActions {
  pick(person: Person, anchor: HTMLElement): void;
  message(name: string): void;
  teleport(name: string): void;
  canTeleport(): boolean;
  accept(name: string): void;
  remove(name: string): void;
}

export interface SocialRow {
  readonly element: HTMLLIElement;
  update(person: Person): void;
}

function action(parent: HTMLElement, text: string, spoken: string, run: () => void): HTMLButtonElement {
  const button: HTMLButtonElement = el('button', 'social-action', parent);
  button.type = 'button';
  button.textContent = text;
  button.setAttribute('aria-label', spoken);
  button.addEventListener('click', run);
  return button;
}

function reachable(button: HTMLButtonElement, on: boolean): void {
  button.classList.toggle('away', !on);
  button.disabled = !on;
}

export function createSocialRow(first: Person, withActions: boolean, zoneName: ZoneNames, actions: RowActions): SocialRow {
  let person: Person = first;
  const { name } = first;
  const element: HTMLLIElement = el('li', `social-row ${first.kind}`, null);
  const line: HTMLDivElement = el('div', 'social-row-inner', element);
  const who: HTMLButtonElement = el('button', 'social-person', line);
  who.type = 'button';
  el('span', 'social-dot', who);
  const identity: HTMLSpanElement = el('span', 'social-identity', who);
  const nameLine: HTMLSpanElement = el('span', 'social-name-line', identity);
  el('span', 'social-name', nameLine).textContent = name;
  const tag: HTMLSpanElement = el('span', 'social-tag', nameLine);
  const place: HTMLSpanElement = el('span', 'social-place', identity);
  who.addEventListener('click', (): void => actions.pick(person, who));

  const side: HTMLDivElement = el('div', 'social-side', line);
  const main: HTMLDivElement = el('div', 'social-actions', side);
  const reach: HTMLButtonElement[] = [];
  let teleport: HTMLButtonElement | null = null;
  if (withActions && first.kind === 'friend') {
    teleport = action(main, t('Teleport'), t('Teleport to {name}', { name }), (): void => actions.teleport(name));
    reach.push(action(main, t('Message'), t('Message {name}', { name }), (): void => actions.message(name)));
    const ask: HTMLDivElement = el('div', 'social-actions social-confirm', side);
    const asking = (on: boolean): void => {
      element.classList.toggle('confirming', on);
      main.inert = on;
      ask.inert = !on;
    };
    el('span', 'social-ask', ask).textContent = t(SOCIAL_ROW.removeText);
    action(ask, t('Remove'), t('Remove {name}', { name }), (): void => {
      asking(false);
      actions.remove(name);
    });
    action(ask, t('Keep'), t('Keep {name}', { name }), (): void => asking(false));
    const drop: HTMLButtonElement = el('button', 'social-drop', main);
    drop.type = 'button';
    drop.innerHTML = CROSS;
    drop.setAttribute('aria-label', t('Remove {name}', { name }));
    drop.addEventListener('click', (): void => asking(true));
    asking(false);
  }
  if (first.kind === 'incoming') {
    action(main, t('Accept'), t('Accept {name}', { name }), (): void => actions.accept(name)).classList.add('lead');
    action(main, t('Decline'), t('Decline {name}', { name }), (): void => actions.remove(name));
  }
  if (first.kind === 'outgoing') action(main, t('Cancel'), t('Cancel the request to {name}', { name }), (): void => actions.remove(name));

  const update = (next: Person): void => {
    person = next;
    element.classList.toggle('online', next.online);
    element.classList.toggle('you', next.kind === 'you');
    element.classList.toggle('friend', next.kind === 'friend');
    setText(tag, next.kind === 'you' ? t(SOCIAL.you) : next.kind === 'friend' && !withActions ? t(SOCIAL.friend) : '', true);
    setText(place, personPlace(next, zoneName), true);
    for (const button of reach) reachable(button, next.online);
    if (teleport !== null) reachable(teleport, next.online && actions.canTeleport());
  };
  update(first);
  return { element, update };
}
