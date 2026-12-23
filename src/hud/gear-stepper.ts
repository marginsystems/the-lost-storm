import { el, setAttr, setClass } from './dom.ts';

interface Step {
  readonly word: HTMLElement;
  readonly pip: HTMLElement;
}

export interface GearStepper {
  show(words: readonly string[], at: number, name: string): void;
  offer(open: boolean): void;
}

export function sameWords(before: readonly string[], after: readonly string[]): boolean {
  return before.length === after.length && before.every((word: string, index: number): boolean => word === after[index]);
}

export function createGearStepper(parent: HTMLElement, next: () => void): GearStepper {
  const button: HTMLButtonElement = el('button', 'trade-sort gear-focus', parent);
  button.type = 'button';
  const words: HTMLSpanElement = el('span', 'gear-words', button);
  const pips: HTMLSpanElement = el('span', 'gear-pips', button);
  let shown: readonly string[] = [];
  let steps: readonly Step[] = [];
  button.addEventListener('click', next);
  return {
    show(options: readonly string[], at: number, name: string): void {
      if (!sameWords(shown, options)) {
        shown = options;
        words.replaceChildren();
        pips.replaceChildren();
        steps = options.map((option: string): Step => {
          const word: HTMLSpanElement = el('span', 'gear-word', words);
          word.textContent = option;
          return { word, pip: el('span', 'gear-pip', pips) };
        });
      }
      steps.forEach((step: Step, index: number): void => {
        setClass(step.word, 'on', index === at);
        setClass(step.pip, 'on', index === at);
      });
      setAttr(button, 'aria-label', name);
    },
    offer(open: boolean): void {
      button.inert = !open;
      setClass(button, 'away', !open);
    },
  };
}
