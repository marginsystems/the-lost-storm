import { el, label } from '../hud/dom.ts';
import { copyToClipboard, INVITE_LINK } from '../party/invite-link.ts';
import { COMMUNITY_NUDGE, NUDGE_COPY } from './community-nudge.ts';
import type { NudgeId } from './community-nudge.ts';
import nudgeCss from './community-nudge.css?inline';
import { t } from '../../sim/text/translate.ts';

export interface CommunityNudgeHooks {
  readonly inviteUrl: () => string | null;
  readonly discordHref: string | null;
  readonly onDismiss: () => void;
}

export interface CommunityNudgeView {
  show(id: NudgeId | null): void;
}

function ensureStyles(): void {
  if (document.getElementById(COMMUNITY_NUDGE.styleId) !== null) return;
  const style: HTMLStyleElement = el('style', '', document.head);
  style.id = COMMUNITY_NUDGE.styleId;
  style.textContent = nudgeCss;
}

function discordLink(actions: HTMLElement, href: string): HTMLAnchorElement {
  const discord: HTMLAnchorElement = el('a', 'community-nudge-btn secondary', actions);
  discord.href = href;
  discord.target = '_blank';
  discord.rel = 'noopener';
  return discord;
}

export function createCommunityNudgeView(hud: HTMLElement, hooks: CommunityNudgeHooks): CommunityNudgeView {
  ensureStyles();
  const root: HTMLElement = el('aside', 'community-nudge', hud);
  root.setAttribute('role', 'status');
  root.dataset['shown'] = COMMUNITY_NUDGE.off;
  root.inert = true;

  const head: HTMLDivElement = el('div', 'community-nudge-head', root);
  const title: HTMLSpanElement = label('community-nudge-title', '', head);
  const close: HTMLButtonElement = el('button', 'community-nudge-close', head);
  close.type = 'button';
  close.textContent = '×';
  close.addEventListener('click', (): void => hooks.onDismiss());

  const body: HTMLParagraphElement = el('p', 'community-nudge-body', root);
  const actions: HTMLDivElement = el('div', 'community-nudge-actions', root);

  const inviteBtn: HTMLButtonElement = el('button', 'community-nudge-btn', actions);
  inviteBtn.type = 'button';
  let resetTimer: number = 0;
  const copyInvite = async (): Promise<void> => {
    const url: string | null = hooks.inviteUrl();
    if (url === null || !(await copyToClipboard(url))) return;
    inviteBtn.textContent = t('Invite link copied');
    inviteBtn.classList.add('copied');
    window.clearTimeout(resetTimer);
    resetTimer = window.setTimeout((): void => {
      inviteBtn.textContent = t('Invite a friend');
      inviteBtn.classList.remove('copied');
    }, INVITE_LINK.copiedMs);
  };
  inviteBtn.addEventListener('click', (): void => {
    void copyInvite();
  });

  const discord: HTMLAnchorElement | null = hooks.discordHref === null ? null : discordLink(actions, hooks.discordHref);

  let current: NudgeId | null = null;
  return {
    show(id: NudgeId | null): void {
      if (id === current) return;
      current = id;
      const canInvite: boolean = hooks.inviteUrl() !== null;
      inviteBtn.hidden = !canInvite;
      if (id === null || (!canInvite && hooks.discordHref === null)) {
        root.dataset['shown'] = COMMUNITY_NUDGE.off;
        root.inert = true;
        return;
      }
      close.setAttribute('aria-label', t('Dismiss'));
      if (discord !== null) discord.textContent = t('Join Discord');
      title.textContent = t(NUDGE_COPY[id].title);
      body.textContent = t(NUDGE_COPY[id].body);
      inviteBtn.textContent = t('Invite a friend');
      inviteBtn.classList.remove('copied');
      root.dataset['shown'] = COMMUNITY_NUDGE.on;
      root.inert = false;
    },
  };
}
