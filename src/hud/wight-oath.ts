import { t } from '../../sim/text/translate.ts';
import { canTakeOath, lampsMatch, WIGHT } from '../../sim/world/wight-oath.ts';
import type { HudContext } from './context.ts';
import { el } from './dom.ts';

export function createOath(root: HTMLElement, context: HudContext): () => void {
  const panel: HTMLDivElement = el('div', 'cold-lamps', root);
  panel.addEventListener('pointerdown', (event: PointerEvent): void => event.stopPropagation());
  panel.addEventListener('click', (event: MouseEvent): void => event.stopPropagation());
  const title: HTMLElement = el('strong', '', panel);
  title.textContent = t('Three Cold Lamps');
  const prompt: HTMLDivElement = el('div', '', panel);
  prompt.setAttribute('aria-live', 'polite');
  const actions: HTMLDivElement = el('div', 'lamp-actions', panel);
  const button = (label: string, act: () => void): HTMLButtonElement => {
    const control: HTMLButtonElement = el('button', '', actions);
    control.type = 'button';
    control.textContent = label;
    control.addEventListener('click', act);
    return control;
  };
  const decline = (): void => context.api.send({ type: 'dialogue_close' });
  const attempt = (retry: boolean): void => {
    const order: string[] = [];
    const labels = { east: t('East'), west: t('West'), north: t('North') };
    const clue: string = t('Kindle the lamps in reverse. The first saw sunrise. The last faced north.');
    prompt.textContent = retry ? t('The lamps went dark. Try again. {clue}', { clue }) : clue;
    actions.replaceChildren();
    for (const lamp of WIGHT.lamps) {
      const control: HTMLButtonElement = button(labels[lamp], (): void => {
        control.disabled = true;
        order.push(lamp);
        control.textContent = t('{number} · {lamp}', { number: order.length, lamp: labels[lamp] });
        if (order.length < WIGHT.lamps.length) return;
        if (!lampsMatch(order)) {
          attempt(true);
          return;
        }
        prompt.textContent = t('Become a skeletal Wight forever? You keep your gear, skills and level. You can never return to human form.');
        actions.replaceChildren();
        button(t('Not now'), decline);
        button(t('Become a Wight'), (): void => context.api.send({ type: 'wight_oath', lamps: order }));
      });
    }
  };
  return (): void => {
    panel.hidden = !canTakeOath(context.api.world);
    if (panel.hidden) return;
    prompt.textContent = t('Wick can teach you the rite until you reach level 50 or free Thread.');
    actions.replaceChildren();
    button(t('Try the rite'), (): void => attempt(false));
    button(t('Not now'), decline);
  };
}
