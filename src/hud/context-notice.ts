import type { ContextPhase, ContextSignal } from './context-phase.ts';
import { contextNoticeShown, contextPolls, contextReloadOffered, contextWaits, nextContextPhase } from './context-phase.ts';
import { el, label, setText } from './dom.ts';
import { GPU, reloadPage } from '../gpu-release.ts';
import { key, t } from '../../sim/text/translate.ts';

export const CONTEXT_NOTICE = {
  reloadOfferMs: 6000,
  restoring: key('Restoring graphics…'),
  failed: key('Graphics stopped.'),
  faulted: key('Something went wrong.'),
} as const;

export interface ContextWatch {
  readonly lost: boolean;
  fault(): void;
}

function noticeText(phase: ContextPhase): string {
  if (phase === 'faulted') return t(CONTEXT_NOTICE.faulted);
  return t(phase === 'failed' ? CONTEXT_NOTICE.failed : CONTEXT_NOTICE.restoring);
}

export function watchContext(canvas: HTMLCanvasElement, parent: HTMLElement, isLost: () => boolean, onRestored: () => void): ContextWatch {
  let phase: ContextPhase = 'live';
  let offer: number | undefined;
  let polling: boolean = false;
  const note: HTMLDivElement = el('div', 'ctx-notice', parent);
  note.setAttribute('role', 'status');
  const text: HTMLDivElement = label('ctx-text', t(CONTEXT_NOTICE.restoring), note);
  const reload: HTMLButtonElement = el('button', 'ctx-reload', note);
  reload.type = 'button';
  reload.textContent = t('Reload');
  reload.tabIndex = -1;
  reload.addEventListener('click', reloadPage);

  const show = (): void => {
    const wasShown: boolean = note.classList.contains('on');
    const shown: boolean = contextNoticeShown(phase);
    note.classList.toggle('on', shown);
    note.classList.toggle('failed', contextReloadOffered(phase));
    reload.tabIndex = contextReloadOffered(phase) ? 0 : -1;
    if (shown) setText(text, noticeText(phase), wasShown);
  };

  const poll = (): void => {
    signal({ type: 'frame', contextLost: isLost() });
    if (!contextPolls(phase)) polling = false;
    else window.requestAnimationFrame(poll);
  };

  const signal = (next: ContextSignal): void => {
    const was: ContextPhase = phase;
    phase = nextContextPhase(phase, next);
    if (phase === was) return;
    window.clearTimeout(offer);
    if (contextWaits(phase)) offer = window.setTimeout((): void => signal({ type: 'timeout' }), CONTEXT_NOTICE.reloadOfferMs);
    if (contextPolls(phase) && !polling) {
      polling = true;
      window.requestAnimationFrame(poll);
    }
    show();
  };

  canvas.addEventListener('webglcontextlost', (event: Event): void => {
    event.preventDefault();
    if (!GPU.released) signal({ type: 'lost' });
  });
  canvas.addEventListener('webglcontextrestored', (): void => {
    signal({ type: 'restored' });
    onRestored();
  });
  return {
    get lost(): boolean {
      return phase === 'lost' || phase === 'failed';
    },
    fault(): void {
      signal({ type: 'fault' });
    },
  };
}
