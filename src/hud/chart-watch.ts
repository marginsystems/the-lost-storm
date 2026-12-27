import { t } from '../../sim/text/translate.ts';
import type { World, WorldEvent } from '../../sim/world/types.ts';
import type { ChartTime } from '../chart-time.ts';
import { blowsOn, edgeOf, type Blows, type EdgePlace } from '../hurt-edge.ts';
import type { IsoCamera } from '../render/iso-camera.ts';
import { el, label, replay, setClass, setText } from './dom.ts';

const WATCH = { centre: 50, critical: 0.33 } as const;

export interface ChartWatch {
  readonly element: HTMLElement;
  show(mode: ChartTime, world: World, events: readonly WorldEvent[], camera: Pick<IsoCamera, 'project'>, gentle: boolean): void;
}

export function dangerBearing(hits: readonly Blows[], world: World, camera: Pick<IsoCamera, 'project'>): number | null {
  const hit: Blows | undefined = hits.find((blow: Blows): boolean => blow.x !== 0 || blow.z !== 0);
  if (hit === undefined) return null;
  const place: EdgePlace = edgeOf(hit, world.player.pos, camera);
  return Math.atan2(place.y - WATCH.centre, place.x - WATCH.centre);
}

export function createChartWatch(): ChartWatch {
  const element: HTMLDivElement = el('div', 'chart-watch', null);
  const state: HTMLDivElement = label('chart-clock', t('Paused'), element);
  const gauge: HTMLDivElement = el('div', 'chart-life', element);
  const bar: HTMLDivElement = el('div', 'chart-life-fill', gauge);
  const amount: HTMLDivElement = label('chart-life-value', '', gauge);
  const arrow: HTMLDivElement = el('div', 'chart-watch-arrow', element);
  arrow.setAttribute('aria-hidden', 'true');
  let mode: ChartTime = 'closed';
  let life: number = -1;
  let max: number = -1;
  return {
    element,
    show(next: ChartTime, world: World, events: readonly WorldEvent[], camera: Pick<IsoCamera, 'project'>, gentle: boolean): void {
      if (next !== mode) {
        mode = next;
        element.classList.toggle('live', next === 'live');
        setText(state, next === 'live' ? t('Live') : t('Paused'), true);
        arrow.classList.remove('incoming');
        element.classList.remove('struck');
        life = -1;
      }
      if (mode !== 'live') return;
      const { player } = world;
      if (life !== player.life || max !== player.maxLife) {
        life = player.life;
        max = player.maxLife;
        const fraction: number = Math.min(1, Math.max(0, life / Math.max(1, max)));
        setClass(element, 'critical', fraction < WATCH.critical);
        bar.style.transform = `scaleX(${fraction})`;
        setText(amount, t('{life} / {max}', { life: Math.ceil(Math.max(0, life)), max: Math.ceil(max) }), false);
        gauge.setAttribute('aria-label', t('Life {amount}', { amount: amount.textContent }));
      }
      if (events.length === 0) return;
      const hits: readonly Blows[] = blowsOn(events, player.id);
      if (hits.length === 0) return;
      const turn: number | null = dangerBearing(hits, world, camera);
      if (turn !== null) {
        arrow.style.rotate = `${turn}rad`;
        replay(arrow, 'incoming');
      }
      if (!gentle) replay(element, 'struck');
    },
  };
}
