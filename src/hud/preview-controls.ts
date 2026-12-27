import { t } from '../../sim/text/translate.ts';
import { el, setText } from './dom.ts';
import type { PreviewOptions } from './tree-preview.ts';

export interface PreviewControls {
  options(): PreviewOptions;
  still(): boolean;
  restart(): void;
  rest(): void;
}

export function actionButton(parent: HTMLElement, name: string, text: string, run: () => void): HTMLButtonElement {
  const button: HTMLButtonElement = el('button', name, parent);
  button.type = 'button';
  button.textContent = text;
  button.addEventListener('click', (event: MouseEvent): void => {
    event.stopPropagation();
    run();
  });
  return button;
}

export function createPreviewControls(parent: HTMLElement): PreviewControls {
  const root: HTMLDivElement = el('div', 'cast-controls', parent);
  const reduced: MediaQueryList = window.matchMedia('(prefers-reduced-motion: reduce)');
  let moving: boolean = false;
  let options: PreviewOptions = { speed: 'slow', targets: 'single', replay: 0 };
  const restart = (): void => {
    options = { ...options, replay: (options.replay ?? 0) + 1 };
  };
  const targets: HTMLButtonElement = actionButton(root, 'cast-targets', t('Single'), (): void => {
    options = { ...options, targets: options.targets === 'single' ? 'group' : 'single' };
    refresh();
  });
  const speed: HTMLButtonElement = actionButton(root, 'cast-speed', t('Slow'), (): void => {
    options = { ...options, speed: options.speed === 'slow' ? 'normal' : 'slow' };
    refresh();
  });
  const repeat: HTMLButtonElement = actionButton(root, 'cast-replay', t('Replay'), (): void => {
    if (reduced.matches) moving = !moving;
    restart();
    refresh();
  });
  const refresh = (): void => {
    const single: boolean = options.targets === 'single';
    const slow: boolean = options.speed === 'slow';
    setText(targets, single ? t('Single') : t('Group'), !reduced.matches);
    setText(speed, slow ? t('Slow') : t('Normal'), !reduced.matches);
    setText(repeat, reduced.matches ? moving ? t('Still') : t('Play') : t('Replay'), false);
    targets.setAttribute('aria-label', single ? t('Show a group of enemies') : t('Show a single enemy'));
    speed.setAttribute('aria-label', slow ? t('Play at normal speed') : t('Play in slow motion'));
    speed.classList.toggle('normal', !slow);
    targets.classList.toggle('group', !single);
  };
  const rest = (): void => {
    moving = false;
    refresh();
  };
  reduced.addEventListener('change', rest);
  refresh();
  return { options: (): PreviewOptions => options, restart, rest, still: (): boolean => reduced.matches && !moving };
}
