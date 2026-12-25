import { inSentence } from '../../sim/name-text.ts';
import { choicesOpen, STORM_KILLER } from '../../sim/world/death.ts';
import type { RespawnChoice, World } from '../../sim/world/types.ts';
import { createBrowserTimers } from '../browser-timers.ts';
import { BACKDROPS } from '../dither/backdrops.ts';
import type { DitherLayer } from '../dither/layer.ts';
import { mountDither } from '../dither/layer.ts';
import { keyLabel } from '../settings/bindings.ts';
import type { AdviceLine } from './death-advice.ts';
import { DEATH_ADVICE, fallLines } from './death-advice.ts';
import { choiceOffered } from './death-choices.ts';
import type { DeathLeaving } from './death-leaving.ts';
import { createDeathLeaving } from './death-leaving.ts';
import { el, label, setClass, setData, setText } from './dom.ts';
import { drawHintGlyph } from './hint-glyph.ts';
import type { HudApi } from './hud-api.ts';
import type { WorldStatus } from './status.ts';
import { key, t } from '../../sim/text/translate.ts';

const DEATH_PANEL: { readonly confirmKeys: readonly string[]; readonly backdropRatio: number } = {
  confirmKeys: ['Enter', 'Space'],
  backdropRatio: 1,
};

interface ChoiceButton {
  readonly choice: RespawnChoice;
  readonly text: string;
  readonly hint: string;
}

const CHOICES: readonly ChoiceButton[] = [
  { choice: 'checkpoint', text: key('Return to checkpoint'), hint: 'Enter' },
  { choice: 'town', text: key('Return to the fire'), hint: '' },
];

function causeText(world: World): string {
  const death = world.player.death;
  if (death === null) return '';
  const killer: string = death.killer === STORM_KILLER ? t(STORM_KILLER) : death.killer;
  return t('Slain by {killer} with {skill}', { killer: inSentence(killer), skill: death.skill });
}

function costText(world: World): string {
  const death = world.player.death;
  if (death === null || death.xpLost <= 0) return '';
  return t('{amount} experience lost', { amount: death.xpLost.toLocaleString('en-US') });
}

export function createDeathPanel(parent: HTMLElement, api: HudApi): WorldStatus {
  const screen: HTMLDivElement = el('div', 'death-screen', parent);
  const backdrop: DitherLayer = mountDither(screen, { className: 'death-backdrop', layers: BACKDROPS.death, eager: true, marks: 'dithered', maxRatio: DEATH_PANEL.backdropRatio });
  const panel: HTMLDivElement = el('div', 'death-panel', screen);
  label('death-title', t('You have fallen'), panel);
  const cause: HTMLDivElement = el('div', 'death-cause', panel);
  const advice: HTMLDivElement = el('div', 'death-advice', panel);
  const lessons: readonly HTMLDivElement[] = Array.from({ length: DEATH_ADVICE.runLines }, (): HTMLDivElement => el('div', 'death-lesson', advice));
  const cost: HTMLDivElement = el('div', 'death-cost', panel);
  label('death-kept', t('Your gear and gold stay with you'), panel);
  const actions: HTMLDivElement = el('div', 'death-actions', panel);
  const buttons: Map<RespawnChoice, HTMLButtonElement> = new Map<RespawnChoice, HTMLButtonElement>();
  let visible: boolean = false;
  let ready: boolean = false;

  const leaving: DeathLeaving = createDeathLeaving({
    timers: createBrowserTimers(),
    send: (choice: RespawnChoice): void => api.send({ type: 'respawn', choice }),
    show(chosen: RespawnChoice | null): void {
      screen.classList.toggle('closing', chosen !== null);
      for (const [choice, button] of buttons) button.classList.toggle('chosen', choice === chosen);
    },
  });

  const choose = (choice: RespawnChoice): void => {
    if (visible && ready) leaving.choose(choice);
  };

  api.overlays.register('death', {
    element: screen,
    show(): void {
      visible = true;
      backdrop.paint();
      screen.classList.remove('closing');
      for (const button of buttons.values()) button.classList.remove('chosen');
      screen.classList.add('visible');
    },
    hide(): void {
      visible = false;
      leaving.arrived();
      screen.classList.remove('visible');
    },
  });

  for (const entry of CHOICES) {
    const button: HTMLButtonElement = el('button', 'death-button', actions);
    button.type = 'button';
    if (entry.hint !== '' && !api.touch) {
      const name: string = keyLabel(entry.hint);
      drawHintGlyph(button, { kind: 'keys', caps: [name], held: false, name });
    }
    el('span', 'death-button-text', button).textContent = t(entry.text);
    button.addEventListener('click', (): void => {
      choose(entry.choice);
    });
    buttons.set(entry.choice, button);
  }

  window.addEventListener('keydown', (event: KeyboardEvent): void => {
    if (!visible || event.repeat || (event.target instanceof HTMLButtonElement && [...buttons.values()].includes(event.target)) || !DEATH_PANEL.confirmKeys.includes(event.code)) return;
    event.preventDefault();
    choose('checkpoint');
  });

  return {
    update(world: World): void {
      const fallen: boolean = !world.player.alive && world.player.death !== null;
      if (fallen) {
        setText(cause, causeText(world), false);
        const told: readonly AdviceLine[] = fallLines(world.content, world.player.death?.lesson ?? null);
        for (const [index, line] of lessons.entries()) {
          setText(line, told[index]?.text ?? '', false);
          setData(line, 'kind', told[index]?.kind ?? 'lesson');
          setClass(line, 'absent', told[index] === undefined);
        }
        setClass(screen, 'in-run', world.player.death?.lesson?.run !== undefined && world.player.death.lesson.run !== null);
        const lost: string = costText(world);
        setText(cost, lost, false);
        cost.classList.toggle('shown', lost !== '');
        for (const [choice, button] of buttons) setClass(button, 'absent', !choiceOffered(world, choice));
      }
      const open: boolean = fallen && choicesOpen(world);
      if (open !== ready) {
        ready = open;
        screen.classList.toggle('ready', open);
        for (const button of buttons.values()) button.disabled = !open;
      }
    },
  };
}
