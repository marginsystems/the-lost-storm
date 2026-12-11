import type { Leaderboard } from '../backend/api.ts';
import type { RenameOutcome } from '../backend/lobby.ts';
import { el, label, retrigger, setText } from '../hud/dom.ts';
import type { Lobby } from './compact.ts';
import type { KeyValueStore } from '../backend/backend.ts';
import { keepHeroName, pendingRename, readHeroName, stepWanted } from './hero-name.ts';
import { NAME_RULES, nameMessage, nameProblem, tidyName } from './lobby-model.ts';
import type { NameProblem } from './lobby-model.ts';
import { MOOD_LINES } from './name-pool.ts';
import type { NameBody, PickedName } from './name-pool.ts';
import type { NameSuggester } from './name-suggester.ts';
import { openFill, pressAction, unreachedStep } from './name-press.ts';
import type { OpenFill, PressAction, StepState } from './name-press.ts';
import { reloadPage } from '../gpu-release.ts';
import stepCss from './name-step.css?inline';
import { key, t } from '../../sim/text/translate.ts';

export const NAME_STEP = {
  ask: key('What is your name?'),
  placeholder: key('Your name'),
  choose: key('Choose for me'),
  suggested: key('Enter to keep it, or type your own.'),
  nudgeClass: 'nudge',
  tickClass: 'tick',
  retries: 3,
} as const;

export function pickedLine(picked: PickedName): string {
  return t(picked.mood === null ? NAME_STEP.suggested : MOOD_LINES[picked.mood]);
}

export function offerLabel(name: string | null): string {
  return name === null ? t(NAME_STEP.choose) : t('Take {name}', { name });
}

export interface NameStep {
  enter(): Promise<boolean>;
}

export interface NameStepParts {
  readonly card: HTMLElement;
  readonly enter: HTMLButtonElement;
  readonly lobby: Lobby | null;
  readonly fresh: boolean;
  readonly store: KeyValueStore;
  readonly body: () => NameBody | null;
  readonly suggester: NameSuggester;
  readonly begin: () => void;
  readonly account: () => Promise<boolean>;
}

async function sendKept(lobby: Lobby, kept: string): Promise<boolean> {
  const outcome: RenameOutcome = await lobby.service.rename(kept);
  if (outcome.kind === 'named') await lobby.feed.refresh(true);
  return outcome.kind === 'named' || outcome.kind === 'invalid';
}

export function createNameStep(parts: NameStepParts): NameStep {
  const { card, enter, lobby } = parts;
  const style: HTMLStyleElement = document.createElement('style');
  style.textContent = stepCss;
  card.append(style);
  const step: HTMLFormElement = el('form', 'name-step', null);
  step.dataset['state'] = 'closed';
  step.noValidate = true;
  const inner: HTMLDivElement = el('div', 'name-step-inner', step);
  const note: HTMLDivElement = label('name-step-note', t(NAME_STEP.ask), inner);
  note.setAttribute('aria-live', 'polite');
  const row: HTMLDivElement = el('div', 'name-step-row', inner);
  const field: HTMLInputElement = el('input', 'name-step-field', row);
  field.type = 'text';
  field.maxLength = NAME_RULES.max;
  field.placeholder = t(NAME_STEP.placeholder);
  field.autocomplete = 'off';
  field.spellcheck = false;
  field.enterKeyHint = 'go';
  field.tabIndex = -1;
  field.setAttribute('aria-label', t(NAME_STEP.ask));
  const choose: HTMLButtonElement = el('button', 'name-step-choose', row);
  choose.type = 'button';
  choose.textContent = t(NAME_STEP.choose);
  choose.tabIndex = -1;
  enter.before(step);
  const { suggester } = parts;
  let state: StepState = 'closed';
  let limited: boolean = false;
  let warned: boolean = false;
  let offer: string | null = null;

  const setState = (next: StepState): void => {
    state = next;
    step.dataset['state'] = next;
    step.toggleAttribute('aria-busy', next === 'busy');
    enter.disabled = next === 'busy';
    choose.disabled = next === 'busy' || limited;
    const reachable: number = next === 'open' || next === 'busy' ? 0 : -1;
    field.tabIndex = reachable;
    choose.tabIndex = reachable;
  };

  const tell = (text: string, problem: boolean): void => {
    note.classList.toggle('problem', problem);
    setText(note, text, true);
  };

  const needed = (): boolean => stepWanted(parts.fresh, lobby === null ? null : lobby.feed.current(), lobby !== null && lobby.service.hasAccount());

  const nudge = (): void => {
    field.classList.remove(NAME_STEP.nudgeClass);
    void field.offsetWidth;
    field.classList.add(NAME_STEP.nudgeClass);
  };

  const hold = (): void => {
    field.focus({ preventScroll: true });
    field.select();
    nudge();
  };

  const refuse = (problem: NameProblem): boolean => {
    setState('open');
    tell(nameMessage(problem), true);
    hold();
    return false;
  };

  const showOffer = (name: string | null): void => {
    offer = name;
    choose.classList.toggle('offer', name !== null);
    setText(choose, offerLabel(name), true);
  };

  const swapField = (value: string): void => {
    warned = false;
    field.value = value;
    retrigger(field, NAME_STEP.tickClass);
  };

  const suggest = (): boolean => {
    const picked: PickedName | null = suggester.pick(parts.body());
    if (picked === null) return refuse('name_taken');
    showOffer(null);
    swapField(picked.name);
    tell(pickedLine(picked), false);
    hold();
    return false;
  };

  const offerNear = async (wanted: string): Promise<void> => {
    const near: PickedName | null = await suggester.near(wanted);
    if (near === null || state !== 'open' || tidyName(field.value) !== wanted) return;
    showOffer(near.name);
  };

  const finish = (): boolean => {
    setState('done');
    return true;
  };

  const unreached = (): boolean => {
    if (unreachedStep(warned) === 'keep') return finish();
    warned = true;
    return refuse('unreached');
  };

  const taken = async (wanted: string, retries: number): Promise<boolean> => {
    if (suggester.suggested(wanted) && retries < NAME_STEP.retries) {
      const next: PickedName | null = await suggester.next(parts.body());
      if (next !== null) {
        swapField(next.name);
        tell(pickedLine(next), false);
        return name(next.name, retries + 1);
      }
    }
    refuse('name_taken');
    void offerNear(wanted);
    return false;
  };

  const name = async (raw: string, retries: number): Promise<boolean> => {
    const wanted: string = tidyName(raw);
    const local: NameProblem | null = nameProblem(wanted);
    if (local !== null) return refuse(local);
    keepHeroName(parts.store, wanted);
    if (lobby === null) return finish();
    setState('busy');
    if (!lobby.service.hasAccount() && !(await parts.account().catch((): boolean => false))) return unreached();
    const outcome: RenameOutcome = await lobby.service.rename(wanted);
    if (outcome.kind === 'unavailable') return unreached();
    if (outcome.kind === 'invalid') {
      suggester.refuse(wanted);
      return outcome.reason === 'name_taken' ? taken(wanted, retries) : refuse(outcome.reason);
    }
    if (outcome.kind === 'limited') {
      limited = true;
      return refuse('limited');
    }
    await lobby.feed.refresh(true);
    return finish();
  };

  let sentKept: boolean = false;
  lobby?.feed.subscribe((board: Leaderboard | null): void => {
    const kept: string | null = pendingRename(readHeroName(parts.store), board, lobby.service.hasAccount());
    if (kept === null || sentKept || state === 'open' || state === 'busy') return;
    sentKept = true;
    void sendKept(lobby, kept).then((settled: boolean): boolean => {
      sentKept = settled;
      return settled;
    });
  });

  step.addEventListener('submit', (event: SubmitEvent): void => {
    event.preventDefault();
    enter.click();
  });
  choose.addEventListener('click', (): void => {
    if (state !== 'open') return;
    const taking: string | null = offer;
    if (taking === null) {
      suggest();
      return;
    }
    showOffer(null);
    swapField(taking);
    enter.click();
  });
  for (const kind of ['keydown', 'keyup'] as const) {
    field.addEventListener(kind, (event: KeyboardEvent): void => {
      event.stopPropagation();
    });
  }
  field.addEventListener('animationend', (): void => {
    field.classList.remove(NAME_STEP.nudgeClass);
  });
  field.addEventListener('input', (): void => {
    warned = false;
    if (offer !== null) showOffer(null);
    if (note.textContent !== t(NAME_STEP.ask)) tell(t(NAME_STEP.ask), false);
  });

  return {
    async enter(): Promise<boolean> {
      const action: PressAction = pressAction({ state, value: field.value, needed: state === 'closed' && needed(), limited });
      if (action === 'wait') return false;
      if (action === 'begin') return true;
      if (action === 'suggest') return suggest();
      if (action === 'submit') return name(field.value, 0);
      setState('open');
      void suggester.warm(parts.body());
      const fill: OpenFill = openFill(readHeroName(parts.store), (): PickedName | null => suggester.pick(parts.body()));
      switch (fill.kind) {
        case 'kept':
          field.value = fill.name;
          field.focus({ preventScroll: true });
          break;
        case 'suggested':
          swapField(fill.picked.name);
          tell(pickedLine(fill.picked), false);
          field.focus({ preventScroll: true });
          field.select();
          break;
        case 'empty':
          field.value = '';
          field.focus({ preventScroll: true });
          break;
      }
      return false;
    },
  };
}

export interface EnterWiring {
  readonly enter: HTMLButtonElement;
  readonly step: NameStep;
  readonly straight: () => boolean;
  readonly failed: () => boolean;
  readonly begin: () => void;
}

export function wireEnter(wiring: EnterWiring): void {
  const press = async (): Promise<void> => {
    if (wiring.straight() || (await wiring.step.enter())) wiring.begin();
  };
  wiring.enter.addEventListener('click', (): void => {
    if (wiring.failed()) reloadPage();
    else void press();
  });
}
