import type { EdgeFade } from './auction-layout.ts';
import { edgeFade } from './auction-layout.ts';
import { setClass } from './dom.ts';

export interface ScrollFade {
  update(): void;
}

export function watchScrollFade(scroller: HTMLElement): ScrollFade {
  scroller.classList.add('hud-scroll');
  const panel: Element | null = scroller.closest('.hud-panel');
  const shown = (): boolean => panel === null || panel.classList.contains('open');
  const update = (): void => {
    if (!shown()) return;
    const fade: EdgeFade = edgeFade(scroller.scrollTop, scroller.clientHeight, scroller.scrollHeight);
    setClass(scroller, 'fade-top', fade.top);
    setClass(scroller, 'fade-bottom', fade.bottom);
    setClass(scroller, 'scrolls', fade.top || fade.bottom);
  };
  scroller.addEventListener('scroll', update, { passive: true });
  observePanelSize(scroller, update, true);
  return { update };
}

export function observePanelSize(target: HTMLElement, update: () => void, children: boolean = false): void {
  const panel: Element | null = target.closest('.hud-panel');
  const watcher: ResizeObserver = new ResizeObserver(update);
  let watching: boolean = false;
  const sync = (): void => {
    const active: boolean = panel === null || panel.classList.contains('open');
    if (active === watching) return;
    watching = active;
    if (!active) {
      watcher.disconnect();
      return;
    }
    watcher.observe(target);
    if (children) for (const child of target.children) watcher.observe(child);
  };
  if (panel !== null) new MutationObserver(sync).observe(panel, { attributeFilter: ['class'] });
  sync();
}
