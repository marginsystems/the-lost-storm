import type { TreeDetail } from './tree-detail.ts';
import { createChartOverview, overviewWanted, placeMark } from './chart-overview.ts';
import type { ChartOverview, OverviewLink, OverviewPlace, OverviewView, PlaceMark } from './chart-overview.ts';
import { durationMs } from './overlays.ts';
import type { TreeNodeStatus } from './tree-status.ts';

export const TREE_FAR = {
  fadeFallbackMs: 520,
  fadeToken: '--spring-smooth-ms',
} as const;

export type FarChange = 'none' | 'left' | 'entered';

export interface TreeFar {
  prime(): void;
  detailed(): boolean;
  isFar(): boolean;
  status(id: string, kind: TreeNodeStatus['kind']): void;
  route(route: ReadonlySet<string>): void;
  remark(): void;
  move(view: OverviewView): FarChange;
  rest(): void;
}

export function createTreeFar(viewport: HTMLElement, board: HTMLElement, places: readonly OverviewPlace[], links: readonly OverviewLink[], detail: TreeDetail): TreeFar {
  const overview: ChartOverview | null = createChartOverview(viewport, board, places, links);
  const near: ChartOverview | null = createChartOverview(viewport, board, places, links, detail);
  const kinds: Map<string, TreeNodeStatus['kind']> = new Map<string, TreeNodeStatus['kind']>();
  const marks: Map<string, PlaceMark> = new Map<string, PlaceMark>();
  let routed: ReadonlySet<string> = new Set<string>();
  let shownRoute: string = '';
  let revision: number = 0;
  let far: boolean = false;
  let fadeUntil: number = 0;
  let fadeMs: number | null = null;
  let lastView: OverviewView | null = null;

  const draw = (): void => {
    if (lastView === null) return;
    const active: ChartOverview | null = far ? overview : near;
    const fading: ChartOverview | null = far ? near : overview;
    active?.draw(lastView, marks, revision);
    if (performance.now() < fadeUntil) fading?.follow(lastView);
  };
  const remark = (): void => {
    for (const [id, kind] of kinds) marks.set(id, placeMark(kind, routed.has(id)));
    revision += 1;
    draw();
  };

  return {
    prime(): void {
      if (lastView === null || far || near === null) return;
      const scale: number = 0.35;
      const ratio: number = scale / lastView.scale;
      overview?.draw({ scale, cornerX: lastView.cornerX * ratio + viewport.clientWidth * (1 - ratio) / 2, cornerY: lastView.cornerY * ratio + viewport.clientHeight * (1 - ratio) / 2 }, marks, revision);
    },
    detailed: (): boolean => near !== null,
    isFar: (): boolean => far,
    status(id: string, kind: TreeNodeStatus['kind']): void {
      kinds.set(id, kind);
    },
    route(route: ReadonlySet<string>): void {
      const key: string = [...route].join(' ');
      if (key === shownRoute) return;
      shownRoute = key;
      routed = route;
      remark();
    },
    remark,
    rest(): void {
      lastView = null;
      overview?.rest();
      near?.rest();
    },
    move(view: OverviewView): FarChange {
      lastView = view;
      const wanted: boolean = overview !== null && overviewWanted(view.scale, far);
      const change: FarChange = wanted === far ? 'none' : wanted ? 'entered' : 'left';
      if (change !== 'none') {
        far = wanted;
        viewport.classList.toggle('far', far);
        fadeMs ??= durationMs(getComputedStyle(viewport).getPropertyValue(TREE_FAR.fadeToken)) ?? TREE_FAR.fadeFallbackMs;
        fadeUntil = performance.now() + fadeMs;
      }
      draw();
      return change;
    },
  };
}
