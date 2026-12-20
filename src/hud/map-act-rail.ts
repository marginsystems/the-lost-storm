import { actOf } from '../../sim/content/atlas.ts';
import type { ActDef, MapPlace, ZoneDef } from '../../sim/content/types.ts';
import { actHasTeleport, shownActs } from '../../sim/world/atlas.ts';
import type { World } from '../../sim/world/types.ts';
import { canTeleport, onWaypoint } from '../../sim/world/waypoints.ts';
import { t } from '../../sim/text/translate.ts';
import { drawNode } from './atlas-nodes.ts';
import type { NodeParts } from './atlas-nodes.ts';
import type { HudContext } from './context.ts';
import { el, setAttr } from './dom.ts';
import { svg } from './svg.ts';

const RAIL = {
  townIconSize: 60,
} as const;

interface ActTab {
  readonly act: ActDef;
  readonly button: HTMLButtonElement;
}

export interface MapActRail {
  sync(): void;
}

function actsKey(acts: readonly ActDef[]): string {
  return acts.map((act: ActDef): string => act.id).join('|');
}

export function createMapActRail(rail: HTMLElement, context: HudContext, close: () => void, shown: () => ActDef | null, showAct: (act: ActDef) => void): MapActRail {
  const world: World = context.api.world;
  const actList: HTMLDivElement = el('div', 'atlas-acts hidden', rail);
  actList.setAttribute('role', 'tablist');
  actList.setAttribute('aria-label', t('Acts'));
  const townZone: ZoneDef | undefined = world.content.zones.get(world.content.world.town);
  const townButton: HTMLButtonElement = el('button', 'atlas-town hidden', rail);
  townButton.type = 'button';
  const townIcon: SVGSVGElement = svg('svg', '', townButton, { viewBox: `${-RAIL.townIconSize / 2} ${-RAIL.townIconSize / 2} ${RAIL.townIconSize} ${RAIL.townIconSize}`, 'aria-hidden': 'true' });
  const townNode: NodeParts = drawNode(townIcon, 'town', true, 0, 0);
  townNode.group.setAttribute('class', 'atlas-node town visited found');
  const townLabel: HTMLSpanElement = el('span', '', townButton);
  townLabel.textContent = townZone?.name ?? t('Hideout');
  rail.addEventListener('pointerdown', (event: PointerEvent): void => event.stopPropagation());

  let actTabs: ActTab[] = [];
  let actsShown: string = '';

  const sync = (): void => {
    const acts: ActDef[] = shownActs(world);
    const actIds: string = actsKey(acts);
    if (actIds !== actsShown) {
      actsShown = actIds;
      actList.replaceChildren();
      actTabs = acts.map((act: ActDef): ActTab => {
        const button: HTMLButtonElement = el('button', 'atlas-act-tab', actList);
        button.type = 'button';
        button.setAttribute('role', 'tab');
        el('span', 'atlas-act-dot', button);
        const name: HTMLSpanElement = el('span', '', button);
        name.textContent = act.title;
        button.addEventListener('click', (event: MouseEvent): void => {
          event.stopPropagation();
          if (shown() === act) return;
          context.api.playUi('click');
          showAct(act);
        });
        return { act, button };
      });
    }
    actList.classList.toggle('hidden', acts.length <= 1);
    const viewed: ActDef | null = shown();
    const current: ActDef | undefined = actOf(world.content, world.zone.id);
    const standing: boolean = onWaypoint(world);
    for (const tab of actTabs) {
      const active: boolean = viewed === tab.act;
      const here: boolean = current === tab.act;
      const travel: boolean = standing && actHasTeleport(world, tab.act);
      tab.button.classList.toggle('active', active);
      tab.button.classList.toggle('here', here);
      tab.button.classList.toggle('travel', travel);
      setAttr(tab.button, 'aria-selected', active ? 'true' : 'false');
    }
    const homeHere: boolean = townZone === undefined || world.zone.id === townZone.id || (viewed?.atlas.places.some((place: MapPlace): boolean => place.zone === townZone.id) ?? false);
    const homeKnown: boolean = townZone !== undefined && (world.player.waypoints.includes(townZone.id) || world.player.visited.includes(townZone.id));
    const showTown: boolean = !homeHere && homeKnown;
    const travelTown: boolean = townZone !== undefined && canTeleport(world, townZone.id);
    townButton.classList.toggle('hidden', !showTown);
    townButton.classList.toggle('travel', travelTown);
    townNode.group.classList.toggle('travel', travelTown);
    townNode.group.classList.toggle('found', townZone !== undefined && world.player.waypoints.includes(townZone.id));
    if (townZone !== undefined) {
      const homeAct: ActDef | undefined = actOf(world.content, townZone.id);
      setAttr(townButton, 'aria-label', travelTown ? t('Travel to {place}', { place: townZone.name }) : t('View {place}', { place: homeAct?.title ?? townZone.name }));
    }
  };

  townButton.addEventListener('click', (event: MouseEvent): void => {
    event.stopPropagation();
    if (townZone === undefined) return;
    if (canTeleport(world, townZone.id)) {
      context.api.playUi('click');
      context.api.send({ type: 'teleport', zone: townZone.id });
      close();
      return;
    }
    const homeAct: ActDef | undefined = actOf(world.content, townZone.id);
    if (homeAct === undefined || shown() === homeAct) return;
    context.api.playUi('click');
    showAct(homeAct);
  });

  return { sync };
}
