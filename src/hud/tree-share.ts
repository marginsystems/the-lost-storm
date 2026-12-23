import { characterSheet } from '../../sim/character-sheet.ts';
import type { CharacterSheet } from '../../sim/character-sheet.ts';
import type { Content } from '../../sim/content/types.ts';
import type { PlayerState, World } from '../../sim/world/types.ts';
import { LINK_SET } from '../launch/link-set.ts';
import { readHeroName } from '../lobby/hero-name.ts';
import { copyToClipboard, createSessionStore, INVITE_LINK, stripSearchParam } from '../party/invite-link.ts';
import { createBrowserStore } from '../storage.ts';
import type { BuildCardStats } from './build-card.ts';
import { downloadBuildCard } from './build-card.ts';
import type { BuildSummary, SharedBuild } from './build-share.ts';
import { BUILD_SHARE, buildShareUrl, captureSharedBuild, readStoredBuild, summarizeBuild } from './build-share.ts';
import { el, label, setText } from './dom.ts';
import { forgetSharedBuild } from './title-build-line.ts';
import shareCss from './tree-share.css?inline';
import { t, tn } from '../../sim/text/translate.ts';

export const TREE_SHARE = {
  styleId: 'tree-share-style',
  feedbackMs: 2000,
} as const;

export interface TreeShareNode {
  readonly id: string;
  readonly button: HTMLButtonElement;
}

export interface TreeShareView {
  refresh(): void;
}

function siteLabel(): string {
  const raw: string | null = LINK_SET.share;
  if (raw === null) return 'The Lost Storm';
  try {
    return new URL(raw).host;
  } catch {
    return 'The Lost Storm';
  }
}

export function currentBuildOf(world: World): SharedBuild {
  const player: PlayerState = world.player;
  return {
    name: readHeroName(createBrowserStore()),
    hero: player.hero,
    level: player.level,
    allocated: [...player.allocated],
    bar: [...player.bar],
  };
}

export function currentStatsOf(world: World): BuildCardStats {
  const sheet: CharacterSheet = characterSheet(world.content, world.player, world.setAside === null ? world.run.temper : undefined, world.setAside === null ? world.player.flags : null);
  const weapon = world.player.equipped.weapon;
  return {
    life: sheet.figures.maxLife.total,
    dps: sheet.skills[0]?.perSecond ?? 0,
    armour: sheet.figures.armour.total,
    weaponName: weapon === null ? null : (world.content.itemBases.get(weapon.base)?.name ?? null),
  };
}

function ensureStyle(): void {
  if (document.getElementById(TREE_SHARE.styleId) !== null) return;
  const style: HTMLStyleElement = el('style', '', document.head);
  style.id = TREE_SHARE.styleId;
  style.textContent = shareCss;
}

export function attachBuildShareButtons(container: HTMLElement, getWorld: () => World): void {
  ensureStyle();
  const bar: HTMLDivElement = el('div', 'chart-share-bar', container);
  if (LINK_SET.share !== null) {
    const copyBtn: HTMLButtonElement = el('button', 'chart-share-btn', bar);
    copyBtn.type = 'button';
    copyBtn.textContent = t('Copy build');
    copyBtn.setAttribute('aria-label', t('Copy a shareable link to your build'));
    let resetCopy: number = 0;
    const copyBuild = async (): Promise<void> => {
      const world: World = getWorld();
      const url: string | null = buildShareUrl(LINK_SET.share, world.content, currentBuildOf(world));
      if (url === null || !(await copyToClipboard(url))) return;
      setText(copyBtn, t('Build copied'), true);
      copyBtn.classList.add('done');
      window.clearTimeout(resetCopy);
      resetCopy = window.setTimeout((): void => {
        setText(copyBtn, t('Copy build'), true);
        copyBtn.classList.remove('done');
      }, INVITE_LINK.copiedMs);
    };
    copyBtn.addEventListener('click', (event: MouseEvent): void => {
      event.stopPropagation();
      void copyBuild();
    });
  }
  const cardBtn: HTMLButtonElement = el('button', 'chart-share-btn', bar);
  cardBtn.type = 'button';
  cardBtn.textContent = t('Build card');
  cardBtn.setAttribute('aria-label', t('Download a PNG image card of your build'));
  let resetCard: number = 0;
  cardBtn.addEventListener('click', (event: MouseEvent): void => {
    event.stopPropagation();
    const world: World = getWorld();
    if (!downloadBuildCard(world.content, currentBuildOf(world), currentStatsOf(world), siteLabel())) return;
    setText(cardBtn, t('Card saved'), true);
    cardBtn.classList.add('done');
    window.clearTimeout(resetCard);
    resetCard = window.setTimeout((): void => {
      setText(cardBtn, t('Build card'), true);
      cardBtn.classList.remove('done');
    }, TREE_SHARE.feedbackMs);
  });
}

export function attachTreeShare(head: HTMLElement, viewport: HTMLElement, content: Content, getWorld: () => World, nodes: readonly TreeShareNode[]): TreeShareView {
  ensureStyle();
  const closeButton: Element | null = head.querySelector('.chart-close');
  const holder: HTMLDivElement = el('div', 'chart-share-host', null);
  attachBuildShareButtons(holder, getWorld);
  if (closeButton !== null) head.insertBefore(holder, closeButton);
  else head.appendChild(holder);

  const session = createSessionStore();
  const captured: SharedBuild | null = captureSharedBuild(window.location.search, content, session);
  const storedBuild: string | null = session.read(BUILD_SHARE.storageKey);
  if (captured !== null && storedBuild !== null && session.write(BUILD_SHARE.storageKey, storedBuild)) stripSearchParam(BUILD_SHARE.param);

  const pill: HTMLDivElement = el('div', 'tree-guide-pill', viewport);
  pill.setAttribute('role', 'status');
  pill.addEventListener('pointerdown', (event: PointerEvent): void => event.stopPropagation());
  const text: HTMLSpanElement = label('tree-guide-text', '', pill);
  const clear: HTMLButtonElement = el('button', 'tree-guide-clear', pill);
  clear.type = 'button';
  clear.textContent = t('Clear');

  const applyGuide = (): void => {
    const shared: SharedBuild | null = readStoredBuild(content, session);
    if (shared === null || shared.allocated.length === 0) {
      if (pill.hidden === true) return;
      pill.hidden = true;
      for (const node of nodes) node.button.classList.remove('shared-target');
      return;
    }
    const taken: ReadonlySet<string> = new Set<string>(getWorld().player.allocated);
    const targets: ReadonlySet<string> = new Set<string>(shared.allocated);
    let matched: number = 0;
    for (const id of targets) if (taken.has(id)) matched += 1;
    const summary: BuildSummary = summarizeBuild(content, shared);
    setText(text, tn('Shared build: {title} ({matched}/{count} node)', 'Shared build: {title} ({matched}/{count} nodes)', targets.size, { title: summary.title, matched }), pill.hidden !== true);
    pill.hidden = false;
    for (const node of nodes) node.button.classList.toggle('shared-target', targets.has(node.id) && !taken.has(node.id));
  };

  clear.addEventListener('click', (event: MouseEvent): void => {
    event.stopPropagation();
    forgetSharedBuild(session);
    applyGuide();
  });

  applyGuide();
  return { refresh: applyGuide };
}
