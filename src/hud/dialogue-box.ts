import type { NpcDef } from '../../sim/content/types.ts';
import { canReplay } from '../../sim/world/dialogue.ts';
import type { WorldEvent } from '../../sim/world/types.ts';
import type { HudContext } from './context.ts';
import { el, retrigger, setAttr, setText } from './dom.ts';
import { promptText, use } from './prompts.ts';
import { key, t } from '../../sim/text/translate.ts';

const DIALOGUE_BOX = {
  next: key('continue'),
  last: key('close'),
  again: key('Hear it again'),
  swapMs: 260,
  voicedFloorMs: 300,
  voiceBeatMs: 450,
  readMinMs: 2200,
  readMaxMs: 7000,
  readPerCharMs: 52,
} as const;

export function dialogueHint(last: boolean, touch: boolean): string {
  return promptText(touch, use(t(last ? DIALOGUE_BOX.last : DIALOGUE_BOX.next)));
}

export function autoAdvanceDelayMs(line: string, voicedMs: number): number {
  if (voicedMs >= DIALOGUE_BOX.voicedFloorMs) return DIALOGUE_BOX.voiceBeatMs;
  const reading: number = Math.min(DIALOGUE_BOX.readMaxMs, Math.max(DIALOGUE_BOX.readMinMs, line.length * DIALOGUE_BOX.readPerCharMs));
  return Math.max(0, reading - voicedMs);
}

type LineEvent = Extract<WorldEvent, { readonly type: 'dialogue_line' }>;

export interface DialogueBox {
  readonly element: HTMLElement;
  show(event: LineEvent): void;
  close(event: ClosedEvent): void;
}

type ClosedEvent = Extract<WorldEvent, { readonly type: 'dialogue_closed' }>;

export function skipsVoice(event: ClosedEvent): boolean {
  return event.finished;
}

export function createDialogueBox(root: HTMLElement, context: HudContext): DialogueBox {
  const element: HTMLDivElement = el('div', 'hud-dialogue', root);
  const head: HTMLDivElement = el('div', 'dialogue-head', element);
  const name: HTMLDivElement = el('div', 'dialogue-name', head);
  const title: HTMLDivElement = el('div', 'dialogue-title', head);
  const dismiss: HTMLButtonElement = el('button', 'dialogue-close', head);
  dismiss.type = 'button';
  dismiss.tabIndex = -1;
  dismiss.textContent = '\u00d7';
  dismiss.setAttribute('aria-label', t('Close dialogue'));
  const text: HTMLDivElement = el('div', 'dialogue-text', element);
  const foot: HTMLDivElement = el('div', 'dialogue-foot', element);
  const nav: HTMLDivElement = el('div', 'dialogue-nav', foot);
  const count: HTMLDivElement = el('div', 'dialogue-count', nav);
  const lines: HTMLDivElement = el('div', 'dialogue-lines', nav);
  const again: HTMLButtonElement = el('button', 'dialogue-again', foot);
  const hint: HTMLDivElement = el('div', 'dialogue-hint', foot);
  again.type = 'button';
  again.tabIndex = -1;
  again.textContent = t(DIALOGUE_BOX.again);
  let open: boolean = false;
  let swap: number | null = null;
  let auto: number | null = null;
  let turn: number = 0;
  let lineButtons: HTMLButtonElement[] = [];

  const clearTimers = (): void => {
    if (swap !== null) window.clearTimeout(swap);
    swap = null;
    if (auto !== null) window.clearTimeout(auto);
    auto = null;
  };

  const write = (line: string): void => {
    text.textContent = line;
    text.classList.remove('leaving');
    retrigger(text, 'line');
  };

  const syncLines = (current: number, total: number): void => {
    setText(count, `${current + 1} / ${total}`, false);
    lines.classList.toggle('hidden', total <= 1);
    if (lineButtons.length !== total) {
      lines.replaceChildren();
      lineButtons = Array.from({ length: total }, (_: unknown, index: number): HTMLButtonElement => {
        const button: HTMLButtonElement = el('button', 'dialogue-step', lines);
        button.type = 'button';
        button.tabIndex = -1;
        button.textContent = String(index + 1);
        button.setAttribute('aria-label', t('Line {number}', { number: index + 1 }));
        button.addEventListener('pointerdown', (event: PointerEvent): void => {
          event.stopPropagation();
          event.preventDefault();
        });
        button.addEventListener('click', (event: MouseEvent): void => {
          event.stopPropagation();
          touched = false;
          if (!open) return;
          context.api.playUi('click');
          context.api.send({ type: 'dialogue_jump', index });
        });
        return button;
      });
    }
    lineButtons.forEach((button: HTMLButtonElement, index: number): void => {
      const active: boolean = index === current;
      button.classList.toggle('active', active);
      setAttr(button, 'aria-current', active ? 'step' : 'false');
    });
  };

  let touched: boolean = false;
  element.addEventListener('pointerdown', (event: PointerEvent): void => {
    event.stopPropagation();
    touched = event.pointerType === 'touch';
    if (touched) return;
    event.preventDefault();
    if (event.button === 0 && open) context.api.send({ type: 'advance' });
  });
  element.addEventListener('click', (): void => {
    if (!touched) return;
    touched = false;
    if (open) context.api.send({ type: 'advance' });
  });

  dismiss.addEventListener('pointerdown', (event: PointerEvent): void => {
    event.stopPropagation();
    event.preventDefault();
  });
  dismiss.addEventListener('click', (event: MouseEvent): void => {
    event.stopPropagation();
    touched = false;
    if (!open) return;
    context.api.voice.stop();
    context.api.send({ type: 'dialogue_close' });
  });

  again.addEventListener('pointerdown', (event: PointerEvent): void => {
    event.stopPropagation();
    event.preventDefault();
  });
  again.addEventListener('click', (event: MouseEvent): void => {
    event.stopPropagation();
    touched = false;
    if (open && again.classList.contains('shown')) context.api.send({ type: 'replay' });
  });

  const queueAdvance = async (spoken: Promise<void>, lineText: string, startedAt: number, currentTurn: number): Promise<void> => {
    await spoken;
    if (!open || turn !== currentTurn) return;
    const waitMs: number = autoAdvanceDelayMs(lineText, performance.now() - startedAt);
    auto = window.setTimeout((): void => {
      auto = null;
      if (!open || turn !== currentTurn) return;
      context.api.send({ type: 'advance' });
    }, waitMs);
  };

  return {
    element,
    show(event: LineEvent): void {
      const world = context.api.world;
      const speaker: NpcDef | undefined = world.content.npcs.get(event.line.speaker);
      const total: number = world.dialogue?.talk.lines.length ?? event.index + 1;
      const nameChanged: boolean = setText(name, speaker?.name ?? event.line.speaker, false);
      const titleChanged: boolean = setText(title, speaker?.title ?? '', false);
      syncLines(event.index, total);
      setText(hint, dialogueHint(event.last, context.api.touch), false);
      again.classList.toggle('shown', canReplay(world));
      clearTimers();
      turn += 1;
      const currentTurn: number = turn;
      if (open) {
        text.classList.add('leaving');
        swap = window.setTimeout((): void => {
          swap = null;
          write(event.line.text);
        }, DIALOGUE_BOX.swapMs);
      } else {
        write(event.line.text);
      }
      if (open) {
        retrigger(foot, 'tick');
        if (nameChanged || titleChanged) retrigger(head, 'tick');
      }
      if (!open) {
        open = true;
        element.classList.add('open');
      }
      const startedAt: number = performance.now();
      const spoken: Promise<void> = context.api.voice.play(event.line);
      if (event.last) return;
      void queueAdvance(spoken, event.line.text, startedAt, currentTurn);
    },
    close(event: ClosedEvent): void {
      if (!open) return;
      open = false;
      turn += 1;
      clearTimers();
      element.classList.remove('open');
      again.classList.remove('shown');
      if (skipsVoice(event)) context.api.voice.stop();
    },
  };
}
