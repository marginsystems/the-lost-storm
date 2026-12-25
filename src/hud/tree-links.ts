import type { Content, SkillTreeNodeDef } from '../../sim/content/types.ts';
import type { ChartPoint } from './chart-model.ts';
import { pathTint } from './chart-model.ts';
import type { OverviewLink } from './chart-overview.ts';
import { line } from './chart-parts.ts';
import { boltPoints } from './chart-storm.ts';

export const TREE_LINKS = {
  svgNamespace: 'http://www.w3.org/2000/svg',
  trackTintShare: '55%',
  trackGrey: '#3c4148',
} as const;

export interface LinkView {
  readonly path: SVGPolylineElement;
  readonly track: SVGPolylineElement;
  readonly from: string;
  readonly to: string;
}

export interface TreeLinks {
  mount(svg: SVGSVGElement): readonly LinkView[];
  readonly far: readonly OverviewLink[];
}

export function showLinks(links: readonly LinkView[], held: readonly string[], closed: ReadonlySet<string>): void {
  for (const link of links) {
    const fromTaken: boolean = held.includes(link.from);
    const toTaken: boolean = held.includes(link.to);
    const shut: boolean = closed.has(link.from) || closed.has(link.to);
    link.path.classList.toggle('lit', fromTaken && toTaken);
    link.path.classList.toggle('open', fromTaken !== toTaken);
    link.path.classList.toggle('closed', shut);
    link.track.classList.toggle('closed', shut);
  }
}

export function buildTreeLinks(content: Content, centreOf: (node: SkillTreeNodeDef) => ChartPoint, eye: ChartPoint, unit: number): TreeLinks {
  const nodes: readonly SkillTreeNodeDef[] = content.skillTree;
  const byId: ReadonlyMap<string, SkillTreeNodeDef> = new Map<string, SkillTreeNodeDef>(nodes.map((node: SkillTreeNodeDef): [string, SkillTreeNodeDef] => [node.id, node]));
  const far: (OverviewLink & { readonly ring: string })[] = [];
  for (const node of nodes) {
    for (const requiredId of node.requires) {
      const from: SkillTreeNodeDef | undefined = byId.get(requiredId);
      if (from === undefined) continue;
      const shared: boolean = from.common !== null || node.common !== null;
      const tint: string = shared ? content.chart.common.tint : pathTint(content, node.path === from.path ? node.path : from.path);
      const trackTint: string = `color-mix(in srgb, ${tint} ${TREE_LINKS.trackTintShare}, ${TREE_LINKS.trackGrey})`;
      const bolt: ChartPoint[] = boltPoints(centreOf(from), centreOf(node), eye, `${requiredId}>${node.id}`, unit);
      const ring: string = from.path === node.path && !shared ? '' : ' ring';
      const xs: number[] = bolt.map((point: ChartPoint): number => point.x);
      const ys: number[] = bolt.map((point: ChartPoint): number => point.y);
      far.push({ bounds: { left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys) }, from: requiredId, to: node.id, points: bolt, tint, trackTint, ring });
    }
  }
  return {
    far,
    mount(svg: SVGSVGElement): readonly LinkView[] {
      const shades: SVGGElement = document.createElementNS(TREE_LINKS.svgNamespace, 'g');
      shades.setAttribute('class', 'tree-shades');
      svg.appendChild(shades);
      return far.map(({ from, to, points, tint, trackTint, ring }): LinkView => {
        line(shades, points, `tree-shade${ring}`, tint);
        const track: SVGPolylineElement = line(svg, points, `tree-track${ring}`, trackTint);
        return { track, path: line(svg, points, `tree-flow${ring}`, tint), from, to };
      });
    },
  };
}
