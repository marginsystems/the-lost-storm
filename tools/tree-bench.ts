export interface TreeTiming {
  readonly phase: string;
  readonly worstMs: number;
  readonly p95Ms: number;
  readonly stalls: number;
}

export function treeTiming(phase: string, gaps: readonly number[]): TreeTiming {
  if (gaps.length === 0) throw new Error('Missing tree frame samples');
  const ordered: number[] = gaps.toSorted((a: number, b: number): number => a - b);
  return {
    phase,
    worstMs: ordered.at(-1) ?? 0,
    p95Ms: ordered[Math.ceil(ordered.length * 0.95) - 1] ?? 0,
    stalls: ordered.filter((gap: number): boolean => gap >= 100).length,
  };
}

function frame(): Promise<number> {
  return new Promise<number>((resolve: (now: number) => void): number => requestAnimationFrame(resolve));
}

const toggle = (button: HTMLButtonElement): ((index: number) => void) => (index: number): void => {
  if (index === 0) button.click();
};

function checkHover(viewport: HTMLElement, board: HTMLElement, box: DOMRect): void {
  const target: HTMLElement | undefined = Array.from(board.querySelectorAll<HTMLElement>('.tree-socket.locked')).find((button: HTMLElement): boolean => {
    const rect: DOMRect = button.getBoundingClientRect();
    return rect.left > box.left && rect.right < box.right && rect.top > box.top && rect.bottom < box.bottom;
  });
  if (target === undefined) throw new Error('No visible locked skill for the hover check');
  const rect: DOMRect = target.getBoundingClientRect();
  const clientX: number = rect.left + rect.width / 2;
  const clientY: number = rect.top + rect.height / 2;
  viewport.dispatchEvent(new WheelEvent('wheel', { deltaY: 0, clientX, clientY, cancelable: true }));
  viewport.dispatchEvent(new PointerEvent('pointermove', { pointerType: 'mouse', clientX, clientY }));
  if (!target.classList.contains('route') || !viewport.classList.contains('routing')) throw new Error('The route waited for the tooltip after wheel input');
  viewport.dispatchEvent(new PointerEvent('pointerleave', { pointerType: 'mouse' }));
  if (viewport.classList.contains('routing')) throw new Error('The route survived pointer exit');
}

export async function benchTree(): Promise<readonly TreeTiming[]> {
  if (new URLSearchParams(location.search).get('mute') !== '1') throw new Error('Launch the dev page with ?mute=1');
  const open: HTMLButtonElement | null = document.querySelector('.hud-menu-btn[data-hud-part="chart"]');
  const close: HTMLButtonElement | null = document.querySelector('.tree-panel .chart-close');
  const viewport: HTMLElement | null = document.querySelector('.tree-viewport');
  const board: HTMLElement | null = document.querySelector('.tree-board');
  if (open === null || close === null || viewport === null || board === null || document.querySelector('.tree-panel.open') !== null) throw new Error('Start in play with the tree closed');
  const timings: TreeTiming[] = [];
  const sample = async (phase: string, frames: number, act: (index: number) => void): Promise<void> => {
    const gaps: number[] = [];
    const step = async (index: number, last: number): Promise<void> => {
      if (index >= frames) return;
      if (document.hidden) throw new Error('Keep the benchmark tab visible');
      act(index);
      const now: number = await frame();
      gaps.push(now - last);
      await step(index + 1, now);
    };
    await step(0, await frame());
    timings.push(treeTiming(phase, gaps));
  };
  await sample('first open', 72, toggle(open));
  if (document.querySelector('.tree-panel.open .tree-detail') === null || board.querySelector('.tree-links, .tree-socket-glyph') !== null) throw new Error('Detailed canvas missing or full board mounted');
  await sample('close', 72, toggle(close));
  if (document.querySelector('.tree-panel.open') !== null) throw new Error('Tree did not close');
  await sample('reopen', 72, toggle(open));
  const box: DOMRect = viewport.getBoundingClientRect();
  checkHover(viewport, board, box);
  const origin: string = board.style.transform;
  const modes: Set<boolean> = new Set<boolean>();
  await sample('wheel', 240, (index: number): void => {
    const deltaY: number = Math.floor(index / 60) % 2 === 0 ? 38 : -38;
    viewport.dispatchEvent(new WheelEvent('wheel', { deltaY, clientX: box.left + box.width * 0.45, clientY: box.top + box.height / 2, cancelable: true }));
    modes.add(viewport.classList.contains('far'));
  });
  if (modes.size !== 2 || viewport.classList.contains('far') || board.style.transform === origin) throw new Error('Zoom did not cross both overview thresholds');
  const panOrigin: string = board.style.transform;
  let previous: string = panOrigin;
  let changes: number = 0;
  await sample('pan', 120, (index: number): void => {
    const type: string = index === 0 ? 'pointerdown' : index === 119 ? 'pointerup' : 'pointermove';
    const offset: number = Math.min(index, 119 - index);
    viewport.dispatchEvent(new PointerEvent(type, { pointerId: 71, pointerType: 'mouse', clientX: box.left + box.width / 2 + offset * 4, clientY: box.top + box.height / 2 + offset * 2, buttons: type === 'pointerup' ? 0 : 1 }));
    if (board.style.transform !== previous) changes += 1;
    previous = board.style.transform;
  });
  if (changes < 90 || viewport.classList.contains('dragging')) throw new Error('Pan did not track the pointer');
  console.table(timings);
  if (timings.some((entry: TreeTiming): boolean => entry.stalls > 0 || entry.p95Ms > 34)) throw new Error(`Tree frame budget exceeded: ${JSON.stringify(timings)}`);
  return timings;
}
