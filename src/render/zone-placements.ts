import trees from '../../data/winter-trees.json' with { type: 'json' };
import type { Content, ZoneDef, ZoneWalls } from '../../sim/content/types.ts';
import type { BarrierPiece } from '../../sim/nav/barrier.ts';
import { barrierPieces } from '../../sim/nav/barrier.ts';
import type { CliffRock } from '../../sim/nav/cliff-rocks.ts';
import { cliffRocks } from '../../sim/nav/cliff-rocks.ts';
import { wallCorners, wallEdges } from '../../sim/nav/layout.ts';
import type { EdgeRock } from './zone-edge.ts';
import { edgeRocks } from './zone-edge.ts';
import type { ScatterStone } from './zone-scatter.ts';
import { scatterStones } from './zone-scatter.ts';

export interface StaticPlacement {
  readonly prop: string;
  readonly x: number;
  readonly z: number;
  readonly yaw: number;
  readonly size: number;
  readonly castShadow: boolean;
}

const DEGREES: number = Math.PI / 180;

export function placeHash(a: number, b: number, c: number): number {
  const value: number = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453;
  return value - Math.floor(value);
}

function wallPieces(zone: ZoneDef): StaticPlacement[] {
  const walls: ZoneWalls | null = zone.walls;
  if (walls === null) return [];
  const placed: StaticPlacement[] = [];
  for (const edge of wallEdges(zone)) {
    const alongZ: boolean = edge.side === 'west' || edge.side === 'east';
    const variant: string | undefined = edge.tall ? walls.tall[Math.floor(placeHash(edge.column, edge.row, alongZ ? 7 : 9) * walls.tall.length)] : walls.low;
    if (variant !== undefined) placed.push({ prop: variant, x: edge.x, z: edge.z, yaw: alongZ ? Math.PI / 2 : 0, size: 1, castShadow: true });
  }
  for (const corner of wallCorners(zone)) placed.push({ prop: walls.corner, x: corner.x, z: corner.z, yaw: 0, size: 1, castShadow: true });
  return placed;
}

const treeHeights: Map<string, number> = new Map(trees.map(({ model, height }): [string, number] => [model, height]));

export function fadeWholeProp(model: string, occluder: boolean): boolean {
  return occluder && !treeHeights.has(model);
}

export function modelChoices(model: string): readonly string[] {
  return treeHeights.has(model) ? trees.map((tree): string => tree.model) : [model];
}

interface Appearance {
  readonly model: string;
  readonly scale: number;
}

export function appearance(model: string, scale: number, x: number, z: number): Appearance {
  const height: number | undefined = treeHeights.get(model);
  if (height === undefined) return { model, scale };
  const tree = trees[Math.floor(placeHash(x, z, 31) * trees.length)];
  if (tree === undefined) return { model, scale };
  return { model: tree.model, scale: scale * height / tree.height };
}

export function staticPlacements(content: Content, zone: ZoneDef, barrierRows: number): StaticPlacement[] {
  return [
    ...wallPieces(zone),
    ...edgeRocks(content, zone).map((rock: EdgeRock): StaticPlacement => ({ prop: rock.prop, x: rock.x, z: rock.z, yaw: rock.yaw, size: 1, castShadow: true })),
    ...barrierPieces(zone, content.props)
      .filter((piece: BarrierPiece): boolean => piece.collide || piece.row < barrierRows)
      .map((piece: BarrierPiece): StaticPlacement => ({ prop: piece.prop, x: piece.x, z: piece.z, yaw: piece.rotationDegrees * DEGREES, size: piece.size, castShadow: piece.shadow })),
    ...cliffRocks(zone, content.props).map((rock: CliffRock): StaticPlacement => ({ prop: rock.prop, x: rock.x, z: rock.z, yaw: rock.rotationDegrees * DEGREES, size: rock.size, castShadow: true })),
    ...scatterStones(content, zone).map((stone: ScatterStone): StaticPlacement => ({ prop: stone.prop, x: stone.x, z: stone.z, yaw: stone.yaw, size: stone.size, castShadow: false })),
  ];
}
