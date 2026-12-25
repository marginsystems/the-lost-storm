import { t, tn, key } from '../../sim/text/translate.ts';
import { forkCount, PATH } from '../../sim/world/descent-path.ts';
import { reachedLevels } from '../../sim/world/run-table.ts';
import { LADDER, paceTarget, depthLevel, maxUnlockedDepth } from '../../sim/world/run-state.ts';
import { depthRoman, duration, lawLine, wardenLine } from './run-table-model.ts';
import { vowLine, vowsWaiting } from './run-vows-model.ts';
import { longestRowText } from './descent-hoard.ts';
import type { HudContext } from './context.ts';
import { el, label, setText } from './dom.ts';

const STAIR_TITLE: string = key('Take the Long Stair');
const STEPS = [
  [key('Start a free run'), key('Use the suggested depth or choose a lower one to practise. The level shown is the enemy level. Each trip draws a new floor from a ground you have reached.')],
  [key('Pick a banner'), key('Walk into one passage at each fork. Blue keeps the Warden unchanged. Red grants it the power shown above the battle. From then on you also get the pay shown beside that power: more items from the Warden and every pack leader, or more gold from every kill. The victory gold grows by {bonus}%. Crossing back keeps your first choice.')],
  [key('Call out the Warden'), key('Defeat packs to fill the bar. Follow the forks to the lamp-lit arena at the far end. If the bar is short, hunt another pack. Beat the Warden, collect the drops and take the portal home.')],
  [key('Beat the clock'), key('Finish in under {fast}, {quick}, {steady} or {limit} minutes to advance {maxSkip}, {quickSkip}, {steadySkip} or 1 depths from your starting depth. Each death costs {death} seconds. The clock runs in town. In overtime you keep your loot but unlock no new depths.')],
  [STAIR_TITLE, key('Beat the Warden in time and a stair opens at the back of the arena. It leads to a deeper floor on another ground, free and with full life. From the second Warden in a row, each one adds more items and gold to your hoard, and twice as much from Depth {deep}. The portal home wins it all. Fall, run out of time or leave a floor and the hoard is lost.')],
  [key('Spend your Storm Marks'), key('Open Storm Temper here. Choose Edge for damage or Ward for survival. You can reset for free. Push to Depth {max}. After Depth {initial}, enemies grow stronger even when their level reaches {cap}.')],
  [key('Try a custom run'), key('Customize opens familiar grounds. Choose Plain for no charge or add paid conditions. After Act IV, Clockforge targets rare gear. Break clocks for safety or spare them for bonuses. Again repeats the previous setup at its listed price.')],
] as const;

export function guideSteps(stair: boolean): readonly (typeof STEPS)[number][] {
  return STEPS.filter((step): boolean => stair || step[0] !== STAIR_TITLE);
}

function button(parent: HTMLElement, text: string, action: () => void): HTMLButtonElement {
  const node = el('button', 'rt-go', parent);
  node.type = 'button';
  node.textContent = text;
  node.addEventListener('click', action);
  return node;
}

export function startPane(parent: HTMLElement, context: HudContext, temper: () => void, help: () => void): { reset: () => void; render: (marks: number) => void } {
  const pane = el('div', 'rt-pane path-start', parent);
  const hero = el('div', 'path-hero', pane);
  const tag = label('rt-section-tag', t('New route every run'), hero);
  const longest = label('path-muted', '', hero);
  const row = el('div', 'path-level', hero);
  let depth: number = 0;
  let ground: string | null = null;
  let available = 0;
  const down = button(row, '‹', (): void => { depth -= 1; render(available); });
  down.setAttribute('aria-label', t('Lower depth'));
  const title = label('rt-depth-title', '', row);
  const up = button(row, '›', (): void => { depth += 1; render(available); });
  up.setAttribute('aria-label', t('Raise depth'));
  const destination = label('path-muted', '', hero);
  const foe = label('path-muted', '', hero);
  const law = label('path-muted', '', hero);
  const vow = label('path-muted', '', hero);
  const aim = label('path-aim', '', pane);
  label('path-blue', t('Blue banner · Safer Warden'), pane);
  const bonus = Math.round(PATH.gold * 100);
  label('path-red', t('Red banner · Stronger Warden, more items or gold for the rest of the run, +{bonus}% victory gold', { bonus }), pane);
  const go = button(pane, t('Start Descent · Free'), (): void => {
    if (ground === null || go.disabled) return;
    context.api.send({ type: 'set_out', setup: { zone: ground, depth, pins: [], route: { seed: 0, choices: [] } } });
  });
  go.classList.add('path-launch');
  const marksBtn = button(pane, '', temper);
  marksBtn.classList.add('path-marks');
  button(pane, t('How to play'), help);
  const reset = (): void => { depth = 0; ground = null; };
  const render = (marks: number): void => {
    available = marks;
    const world = context.api.world;
    const table = world.content.runTable;
    const max = maxUnlockedDepth(world.content, world.run);
    const levels = reachedLevels(world);
    if (ground === null || !levels.some((zone): boolean => zone.id === ground)) {
      const alternatives = levels.filter((zone): boolean => zone.id !== world.run.last?.zone);
      const pool = alternatives.length > 0 ? alternatives : levels;
      ground = pool[world.rng.state() % Math.max(1, pool.length)]?.id ?? null;
    }
    depth = depth === 0 ? max : Math.max(1, Math.min(depth, max));
    down.disabled = depth <= 1;
    up.disabled = depth >= max;
    go.disabled = ground === null || world.player.level < table.minLevel;
    const zone = ground === null ? undefined : world.content.zones.get(ground);
    setText(title, t('Depth {depth} · Level {level}', { depth: depthRoman(depth), level: depthLevel(table.depths, depth) }), false);
    setText(destination, zone === undefined ? t('Unlock a Descent ground waypoint first.') : t('{zone} · {count} forks', { zone: zone.name, count: forkCount(depth) }), false);
    setText(foe, wardenLine(world.content, { zone: ground, depth, pins: [] }), false);
    setText(law, lawLine(world.content, depth), false);
    setText(vow, vowLine(world, depth), false);
    const record: string = longestRowText(world.run.longest);
    setText(longest, record, false);
    tag.hidden = record !== '';
    const target = paceTarget(table.depths, depth, 0);
    const limit = duration(LADDER.limit);
    const goal = depth === table.depths.max
      ? t('Depth {max} · Beat the final Warden in under {limit}.', { max: depth, limit })
      : target <= max
        ? t('Beat the Warden for loot. You already have Depth {max} unlocked.', { max: depthRoman(max) })
        : t('Beat the Warden in under {limit}. Fast clears can reach Depth {target}.', { limit, target: depthRoman(target) });
    setText(aim, goal, false);
    const vowsLeft: number = vowsWaiting(world);
    marksBtn.hidden = marks === 0 && vowsLeft === 0;
    setText(marksBtn, vowsLeft > 0 ? tn('Choose your vow · {count} waiting', 'Choose your vows · {count} waiting', vowsLeft) : t('Spend Storm Marks · {marks}', { marks }), false);
  };
  return { reset, render };
}

export function guidePane(parent: HTMLElement, context: HudContext, done: () => void): () => void {
  const pane = el('div', 'rt-pane path-guide', parent);
  pane.setAttribute('aria-live', 'polite');
  const number = label('rt-section-tag', '', pane);
  const heading = label('rt-depth-title', '', pane);
  const body = label('path-copy', '', pane);
  const deep: number | undefined = context.api.world.content.runTable.stair?.deepFrom;
  const steps = guideSteps(deep !== undefined);
  let index = 0;
  const back = button(pane, t('Back'), (): void => show(index - 1));
  const next = button(pane, '', (): void => {
    if (index === steps.length - 1) done();
    else show(index + 1);
  });
  const show = (page: number): void => {
    index = page;
    const step = steps[index] ?? STEPS[0];
    number.textContent = t('How to play · {step} of {total}', { step: page + 1, total: steps.length });
    heading.textContent = t(step[0]);
    body.textContent = t(step[1], {
      fast: LADDER.fast / 60, quick: LADDER.quick / 60, steady: LADDER.steady / 60, limit: LADDER.limit / 60,
      maxSkip: LADDER.maxSkip, quickSkip: LADDER.quickSkip, steadySkip: LADDER.steadySkip, death: LADDER.death, bonus: Math.round(PATH.gold * 100),
      max: context.api.world.content.runTable.depths.max, deep: deep ?? 0, initial: depthRoman(LADDER.initial), cap: LADDER.levelCap,
    });
    back.disabled = page === 0;
    next.textContent = page === steps.length - 1 ? t('Ready to play') : t('Next');
  };
  return (): void => show(0);
}
