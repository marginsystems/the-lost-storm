import type { Content } from '../../sim/content/types.ts';
import { chartRoute } from './chart-model.ts';
import type { TreeFar } from './tree-far.ts';
import type { LinkView } from './tree-links.ts';

export interface TreeRouteParts {
  readonly content: Content;
  readonly viewport: HTMLElement;
  readonly links: readonly LinkView[];
  readonly far: Pick<TreeFar, 'route'>;
  readonly held: () => readonly string[];
  readonly buttonOf: (id: string) => HTMLElement | null;
}

export interface TreeRoute {
  show(target: string | null): number;
  stale(): void;
}

export function createTreeRoute({ content, viewport, links, far, held, buttonOf }: TreeRouteParts): TreeRoute {
  let shown: string | null | undefined = null;
  let highlighted: ReadonlySet<string> = new Set<string>();
  return {
    show(target: string | null): number {
      if (target === shown) return highlighted.size;
      shown = target;
      const allocated: readonly string[] = held();
      const route: ReadonlySet<string> = new Set<string>(target === null ? [] : chartRoute(content, allocated, target));
      viewport.classList.toggle('routing', route.size > 0);
      for (const id of highlighted) if (!route.has(id)) buttonOf(id)?.classList.remove('route');
      for (const id of route) if (!highlighted.has(id)) buttonOf(id)?.classList.add('route');
      highlighted = route;
      far.route(route);
      for (const link of links) {
        const onRoute: boolean = (route.has(link.from) || allocated.includes(link.from)) && (route.has(link.to) || allocated.includes(link.to)) && (route.has(link.from) || route.has(link.to));
        link.track.classList.toggle('route', onRoute);
      }
      return route.size;
    },
    stale(): void {
      if (shown !== null) shown = undefined;
    },
  };
}
