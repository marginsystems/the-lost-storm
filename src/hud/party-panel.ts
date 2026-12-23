import { key, t } from '../../sim/text/translate.ts';
import type { PlayerState } from '../../sim/world/types.ts';
import type { CopyPhase, PartyCopy } from '../copy/copy-flow.ts';
import { joinShown, returnShown } from '../copy/copy-flow.ts';
import { LINK_SET } from '../launch/link-set.ts';
import { readHeroName } from '../lobby/hero-name.ts';
import { buildInviteUrl, copyToClipboard, INVITE_LINK } from '../party/invite-link.ts';
import type { PartyFlow } from '../party/party-flow.ts';
import type { PartyInvite, PartyState } from '../party/party-model.ts';
import { firstInvite, invitedText, othersOf } from '../party/party-model.ts';
import type { PartyMember } from '../party/party-protocol.ts';
import { PARTY_LIMITS } from '../party/party-protocol.ts';
import type { TeleportFlow } from '../party/teleport-flow.ts';
import { createBrowserStore } from '../storage.ts';
import type { HudContext } from './context.ts';
import { el, label, setText } from './dom.ts';

export const PARTY_PANEL = {
  leaveMs: 520,
  offline: key('Offline'),
  leader: key('Leader'),
  down: key('Down'),
  title: key('Party'),
  inCopy: key('Party copy'),
  join: key('Join'),
  teleport: key('Teleport'),
  back: key('Return'),
  lowHpShare: 0.35,
} as const;

export interface PartyMount {
  update(now: number): void;
}

interface MemberRow {
  readonly element: HTMLElement;
  readonly name: HTMLElement;
  readonly mark: HTMLElement;
  readonly down: HTMLElement;
  readonly away: HTMLElement;
  readonly level: HTMLElement;
  readonly place: HTMLElement;
  readonly join: HTMLButtonElement;
  readonly teleport: HTMLButtonElement;
  readonly hp: HTMLElement;
  readonly hpFill: HTMLElement;
  online: boolean;
  hero: number | null;
  hpRatio: number;
  hpShown: boolean;
  isDown: boolean;
  leaving: boolean;
}

function actButton(parent: HTMLElement, text: string, className: string): HTMLButtonElement {
  const button: HTMLButtonElement = el('button', `party-act ${className}`, parent);
  button.type = 'button';
  button.textContent = text;
  return button;
}

function shownButton(button: HTMLButtonElement, shown: boolean): void {
  if (button.classList.contains('shown') === shown) return;
  button.classList.toggle('shown', shown);
  button.setAttribute('aria-hidden', String(!shown));
  button.tabIndex = shown ? 0 : -1;
}

export interface MemberVitals {
  readonly ratio: number;
  readonly low: boolean;
  readonly down: boolean;
}

export function memberVitals(inCopy: boolean, heroId: number | null, heroes: readonly PlayerState[]): MemberVitals | null {
  if (!inCopy || heroId === null) return null;
  const matched: PlayerState | undefined = heroes.find((candidate: PlayerState): boolean => candidate.id === heroId);
  if (matched === undefined) return null;
  const down: boolean = !matched.alive;
  const ratio: number = down || matched.maxLife <= 0 ? 0 : Math.max(0, Math.min(1, matched.life / matched.maxLife));
  return { ratio, low: !down && ratio <= PARTY_PANEL.lowHpShare, down };
}

export function teleportShown(online: boolean, available: boolean): boolean {
  return online && available;
}

export function placeText(context: HudContext, member: PartyMember): string {
  if (!member.online) return t(PARTY_PANEL.offline);
  if (member.zone === null) return '';
  return context.api.world.content.zones.get(member.zone)?.name ?? '';
}

export function levelText(member: PartyMember): string {
  return member.level === null ? '' : t('Level {level}', { level: member.level });
}

export function mountParty(
  parent: HTMLElement,
  context: HudContext,
  flow: PartyFlow,
  copy: PartyCopy | null,
  track: (element: HTMLElement) => void,
  teleport: Pick<TeleportFlow, 'available' | 'ask'> | null = null,
): PartyMount {
  const frame: HTMLDivElement = el('div', 'party-frame', parent);
  const head: HTMLDivElement = el('div', 'party-head', frame);
  const title: HTMLDivElement = label('party-title', t(PARTY_PANEL.title), head);
  const acts: HTMLDivElement = el('div', 'party-acts', head);
  let copyReset: number = 0;
  const inviteBtn: HTMLButtonElement | null = LINK_SET.share === null ? null : actButton(acts, t('Invite'), 'party-copy-link');
  const copyPartyInvite = async (): Promise<void> => {
    if (inviteBtn === null) return;
    const url: string | null = buildInviteUrl(LINK_SET.share, readHeroName(createBrowserStore()));
    if (url === null || !(await copyToClipboard(url))) return;
    setText(inviteBtn, t('Copied'), true);
    window.clearTimeout(copyReset);
    copyReset = window.setTimeout((): void => {
      setText(inviteBtn, t('Invite'), true);
    }, INVITE_LINK.copiedMs);
  };
  inviteBtn?.addEventListener('click', (): void => {
    void copyPartyInvite();
  });
  const back: HTMLButtonElement = actButton(acts, t(PARTY_PANEL.back), 'party-return');
  back.setAttribute('aria-hidden', 'true');
  back.tabIndex = -1;
  back.addEventListener('click', (): void => {
    copy?.leave();
  });
  const leave: HTMLButtonElement = actButton(acts, t('Leave'), 'party-leave');
  leave.addEventListener('click', (): void => {
    flow.leave();
  });
  const list: HTMLDivElement = el('div', 'party-members', frame);
  track(frame);

  const card: HTMLDivElement = el('div', 'party-invite', parent);
  const cardText: HTMLDivElement = label('party-invite-text', '', card);
  const time: HTMLDivElement = el('div', 'party-invite-time', card);
  const fill: HTMLDivElement = el('div', 'party-invite-fill', time);
  const actions: HTMLDivElement = el('div', 'party-invite-actions', card);
  const accept: HTMLButtonElement = actButton(actions, t('Join'), 'party-accept');
  const decline: HTMLButtonElement = actButton(actions, t('Decline'), 'party-decline');
  track(card);

  const rows: Map<string, MemberRow> = new Map<string, MemberRow>();
  let shownInvite: { readonly invite: PartyInvite; readonly at: number } | null = null;
  let seen: PartyState | null = null;

  accept.addEventListener('click', (): void => {
    if (shownInvite !== null) flow.answer(shownInvite.invite.id, true);
  });
  decline.addEventListener('click', (): void => {
    if (shownInvite !== null) flow.answer(shownInvite.invite.id, false);
  });

  const rowFor = (member: PartyMember): MemberRow => {
    const element: HTMLDivElement = el('div', 'party-member', list);
    const inner: HTMLDivElement = el('div', 'party-member-inner', element);
    const top: HTMLDivElement = el('div', 'party-member-top', inner);
    const name: HTMLDivElement = label('party-name', member.name, top);
    const mark: HTMLDivElement = label('party-mark', t(PARTY_PANEL.leader), top);
    const down: HTMLDivElement = label('party-down', t(PARTY_PANEL.down), top);
    down.setAttribute('aria-hidden', 'true');
    const away: HTMLDivElement = label('party-away', t(PARTY_PANEL.offline), top);
    const bottom: HTMLDivElement = el('div', 'party-member-bottom', inner);
    const level: HTMLDivElement = label('party-level', '', bottom);
    const place: HTMLDivElement = label('party-place', '', bottom);
    const hp: HTMLDivElement = el('div', 'party-hp', inner);
    const hpFill: HTMLDivElement = el('div', 'party-hp-fill', hp);
    const rowActs: HTMLDivElement = el('div', 'party-row-acts', top);
    const tp: HTMLButtonElement = actButton(rowActs, t(PARTY_PANEL.teleport), 'party-tp');
    tp.setAttribute('aria-hidden', 'true');
    tp.tabIndex = -1;
    tp.addEventListener('click', (): void => {
      teleport?.ask(member.name);
    });
    const join: HTMLButtonElement = actButton(rowActs, t(PARTY_PANEL.join), 'party-join');
    join.setAttribute('aria-hidden', 'true');
    join.tabIndex = -1;
    join.addEventListener('click', (): void => {
      void copy?.enter();
    });
    const row: MemberRow = {
      element,
      name,
      mark,
      down,
      away,
      level,
      place,
      join,
      teleport: tp,
      hp,
      hpFill,
      online: member.online,
      hero: member.hero ?? null,
      hpRatio: -1,
      hpShown: false,
      isDown: false,
      leaving: false,
    };
    element.getBoundingClientRect();
    element.classList.add('shown');
    return row;
  };

  const showVitals = (): void => {
    const inCopy: boolean = copy?.phase().kind === 'in';
    const heroes: readonly PlayerState[] = context.api.world.heroes;
    const canTp: boolean = teleport?.available() === true;
    for (const row of rows.values()) {
      shownButton(row.teleport, teleportShown(row.online, canTp));
      const vitals: MemberVitals | null = memberVitals(inCopy, row.hero, heroes);
      if (vitals === null) {
        if (row.hpShown) {
          row.hpShown = false;
          row.hpRatio = -1;
          row.hp.classList.remove('shown');
        }
        if (row.isDown) {
          row.isDown = false;
          row.element.classList.remove('down');
          row.down.classList.remove('shown');
          row.down.setAttribute('aria-hidden', 'true');
        }
        continue;
      }
      if (!row.hpShown) {
        row.hpShown = true;
        row.hp.classList.add('shown');
      }
      if (Math.abs(vitals.ratio - row.hpRatio) > 0.002) {
        row.hpRatio = vitals.ratio;
        row.hpFill.style.transform = `scaleX(${String(vitals.ratio)})`;
      }
      row.hp.classList.toggle('low', vitals.low);
      if (row.isDown !== vitals.down) {
        row.isDown = vitals.down;
        row.element.classList.toggle('down', vitals.down);
        row.down.classList.toggle('shown', vitals.down);
        row.down.setAttribute('aria-hidden', String(!vitals.down));
      }
    }
  };

  const showMembers = (state: PartyState): void => {
    const others: readonly PartyMember[] = othersOf(state);
    const names: ReadonlySet<string> = new Set<string>(others.map((member: PartyMember): string => member.name));
    for (const [name, row] of rows) {
      if (names.has(name) || row.leaving) continue;
      row.leaving = true;
      row.element.classList.remove('shown');
      window.setTimeout((): void => {
        if (!row.leaving) return;
        row.element.remove();
        if (rows.get(name) === row) rows.delete(name);
      }, PARTY_PANEL.leaveMs);
    }
    for (const member of others) {
      let row: MemberRow | undefined = rows.get(member.name);
      if (row === undefined || row.leaving) {
        row?.element.remove();
        row = rowFor(member);
        rows.set(member.name, row);
      }
      row.online = member.online;
      row.hero = member.hero ?? null;
      row.element.classList.toggle('offline', !member.online);
      row.mark.classList.toggle('shown', member.leader);
      row.mark.setAttribute('aria-hidden', String(!member.leader));
      row.away.setAttribute('aria-hidden', String(member.online));
      setText(row.level, levelText(member), true);
      setText(row.place, placeText(context, member), true);
    }
    if (inviteBtn !== null) inviteBtn.hidden = state.members.length >= PARTY_LIMITS.size;
    frame.classList.toggle('shown', others.length > 0);
    showCopy();
    showVitals();
  };

  const showCopy = (): void => {
    const phase: CopyPhase = copy?.phase() ?? { kind: 'off' };
    const available: boolean = copy?.available() ?? false;
    for (const row of rows.values()) shownButton(row.join, joinShown(phase, available, row.online));
    shownButton(back, returnShown(phase));
    setText(title, phase.kind === 'in' ? t(PARTY_PANEL.inCopy) : t(PARTY_PANEL.title), true);
  };
  copy?.subscribe(showCopy);

  const showInvite = (state: PartyState, now: number): void => {
    const invite: PartyInvite | null = firstInvite(state);
    card.classList.toggle('shown', invite !== null);
    if (invite === null) {
      shownInvite = null;
      return;
    }
    if (shownInvite?.invite.id !== invite.id) {
      shownInvite = { invite, at: now };
      setText(cardText, invitedText(invite), true);
    }
    const total: number = Math.max(1, invite.expiresAt - shownInvite.at);
    fill.style.transform = `scaleX(${String(Math.max(0, Math.min(1, (invite.expiresAt - now) / total)))})`;
  };

  return {
    update(now: number): void {
      flow.expire(now);
      const state: PartyState = flow.state();
      if (state !== seen) {
        seen = state;
        showMembers(state);
      } else {
        showCopy();
        showVitals();
      }
      showInvite(state, now);
    },
  };
}
