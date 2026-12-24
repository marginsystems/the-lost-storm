import { key, t } from '../../sim/text/translate.ts';
import type { World } from '../../sim/world/types.ts';
import type { HudContext } from './context.ts';
import { el, label, setClass, setText } from './dom.ts';
import type { VowChoice, VowTierView } from './run-vows-model.ts';
import { vowTiers } from './run-vows-model.ts';

const VOWS = {
  title: key('Deep Vows'),
  intro: key('One vow for each tier, free to change here. Vows work only inside a Descent.'),
} as const;

interface TierCard {
  readonly card: HTMLElement;
  readonly heading: HTMLElement;
  readonly choices: ReadonlyMap<string, HTMLButtonElement>;
}

export interface VowList {
  render(world: World): void;
}

export function createVowList(parent: HTMLElement, context: HudContext, refresh: () => void): VowList {
  const section: HTMLDivElement = el('div', 'rt-vows', parent);
  label('rt-vows-title', t(VOWS.title), section);
  label('rt-temper-intro', t(VOWS.intro), section);
  const cards: Map<string, TierCard> = new Map<string, TierCard>();

  const choiceButton = (choice: VowChoice, holder: HTMLElement): HTMLButtonElement => {
    const button: HTMLButtonElement = el('button', 'rt-vow', holder);
    button.type = 'button';
    label('rt-vow-name', choice.name, button);
    label('rt-vow-text', choice.text, button);
    button.addEventListener('click', (): void => {
      context.api.send({ type: 'swear', vow: choice.id });
      refresh();
    });
    return button;
  };

  const tierCard = (tier: VowTierView): TierCard => {
    const held: TierCard | undefined = cards.get(tier.id);
    if (held !== undefined) return held;
    const card: HTMLDivElement = el('div', 'rt-vow-tier', section);
    const heading: HTMLDivElement = label('rt-vow-heading', '', card);
    const built: TierCard = { card, heading, choices: new Map<string, HTMLButtonElement>(tier.choices.map((choice: VowChoice): [string, HTMLButtonElement] => [choice.id, choiceButton(choice, card)])) };
    cards.set(tier.id, built);
    return built;
  };

  return {
    render(world: World): void {
      const tiers: readonly VowTierView[] = vowTiers(world);
      setClass(section, 'open', tiers.some((tier: VowTierView): boolean => tier.open));
      for (const tier of tiers) {
        const card: TierCard = tierCard(tier);
        setText(card.heading, tier.heading, true);
        setClass(card.card, 'locked', !tier.open);
        for (const choice of tier.choices) {
          const button: HTMLButtonElement | undefined = card.choices.get(choice.id);
          if (button === undefined) continue;
          button.disabled = !tier.open;
          button.setAttribute('aria-pressed', String(choice.sworn));
          setClass(button, 'sworn', choice.sworn);
        }
      }
    },
  };
}
