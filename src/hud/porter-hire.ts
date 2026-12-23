import type { World } from '../../sim/world/types.ts';
import type { HudContext } from './context.ts';
import { el, label, retrigger, setClass, setText } from './dom.ts';
import { isShort } from './gold-short.ts';
import { iconSvg } from './icons.ts';
import type { PurseCount } from './purse-count.ts';
import { createPurseCount } from './purse-count.ts';
import { t } from '../../sim/text/translate.ts';

const PORTER_HIRE = {
  minuteMs: 60000,
} as const;

export interface PorterDuty {
  readonly minutes: number | null;
  readonly short: boolean;
}

export function porterDuty(until: number, now: number, gold: number, price: number): PorterDuty {
  const minutes: number | null = until > now ? Math.ceil((until - now) / PORTER_HIRE.minuteMs) : null;
  return { minutes, short: minutes === null && isShort(price, gold) };
}

export interface PorterHire {
  show(world: World): void;
}

export function createPorterHire(panel: HTMLElement, head: HTMLElement, context: HudContext): PorterHire {
  const { price } = context.api.world.content.trade.porter;
  const purse: HTMLDivElement = el('div', 'trade-gold', head);
  el('span', 'gold-icon', purse).innerHTML = iconSvg('coin');
  const gold: PurseCount = createPurseCount(purse, el('span', 'gold-text', purse), true);
  const hire: HTMLButtonElement = el('button', 'porter-hire', panel);
  hire.type = 'button';
  hire.textContent = t('Hire for 1 hour · {price} gold', { price });
  hire.addEventListener('click', (): void => {
    if (hire.classList.contains('short')) {
      retrigger(hire, 'deny');
      gold.refuse();
    }
    context.api.send({ type: 'trade', action: { type: 'hire_porter' } });
  });
  const status: HTMLDivElement = label('trade-role', '', panel);
  label('trade-role', t('Collects equipment allowed by your loot filter.'), panel);

  return {
    show(world: World): void {
      const change: number = gold.show(Math.round(world.player.gold), panel.classList.contains('open'));
      if (change !== 0) context.api.playCoins(change > 0);
      const { minutes, short }: PorterDuty = porterDuty(world.porterUntil, world.now, world.player.gold, price);
      setClass(hire, 'away', minutes !== null);
      setClass(hire, 'short', short);
      hire.disabled = minutes !== null;
      setText(status, minutes === null ? t('Off duty') : t('On duty · {minutes} min left', { minutes }), true);
    },
  };
}
