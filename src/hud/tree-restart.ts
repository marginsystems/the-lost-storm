import { respecCost, respecState } from '../../sim/progression.ts';
import { t } from '../../sim/text/translate.ts';
import type { HudContext } from './context.ts';
import { retrigger, setText } from './dom.ts';

const RESTART = {
  confirmMs: 3200,
} as const;

export interface TreeRestart {
  sync(): void;
  due(): boolean;
}

export function createTreeRestart(restart: HTMLButtonElement, context: HudContext): TreeRestart {
  let confirmUntil: number = 0;
  const restartLabel = (): string => {
    const price: number = respecCost(context.api.world.content, context.api.world.player);
    const cost: string = price === 0 ? t('free') : t('{gold} gold', { gold: price });
    return performance.now() < confirmUntil ? t('Again to start over · {cost}', { cost }) : t('Start over · {cost}', { cost });
  };
  restart.addEventListener('click', (): void => {
    const count: number = context.api.world.player.allocated.length;
    if (count === 0) return;
    if (performance.now() >= confirmUntil) {
      confirmUntil = performance.now() + RESTART.confirmMs;
      restart.classList.add('confirm');
      setText(restart, restartLabel(), true);
      return;
    }
    confirmUntil = 0;
    restart.classList.remove('confirm');
    if (respecState(context.api.world.content, context.api.world.player) === 'no_gold') {
      retrigger(restart, 'deny');
      return;
    }
    context.api.send({ type: 'respec' });
  });
  return {
    sync(): void {
      if (performance.now() >= confirmUntil) restart.classList.remove('confirm');
      setText(restart, restartLabel(), true);
    },
    due(): boolean {
      return performance.now() >= confirmUntil && restart.classList.contains('confirm');
    },
  };
}
