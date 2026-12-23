import type { Accessor, Document, Node, Skin } from '@gltf-transform/core';

export const DRAPE_RIG = {
  hips: 'DEF-spine',
  heads: [0.88, 0.74, 0.6, 0.46],
  hem: 0.3,
  waist: 0.915,
  free: 0.83,
  reach: 0.12,
  spread: 0.09,
  centre: -0.006,
  blend: 0.42,
  influences: 4,
} as const;

export interface DrapeChain {
  readonly name: string;
  readonly degrees: number;
}

export type Shares = ReadonlyMap<string, number>;

export const DRAPE_CHAINS: readonly DrapeChain[] = [
  { name: 'DEF-drape_front', degrees: 0 },
  { name: 'DEF-drape_side.L', degrees: 96 },
  { name: 'DEF-drape_back.L', degrees: 152 },
  { name: 'DEF-drape_back.R', degrees: 208 },
  { name: 'DEF-drape_side.R', degrees: 264 },
];

export function drapeBone(chain: string, link: number): string {
  return `${chain}.00${link + 1}`;
}

export function drapeBones(chain: DrapeChain): readonly string[] {
  return DRAPE_RIG.heads.map((_: number, link: number): string => drapeBone(chain.name, link));
}

function required<T>(value: T | null | undefined, what: string): T {
  if (value === null || value === undefined) throw new Error(`Missing ${what}`);
  return value;
}

function headAt(chain: DrapeChain, link: number): readonly [number, number, number] {
  const height: number = DRAPE_RIG.heads[link] ?? 0;
  const first: number = DRAPE_RIG.heads[0];
  const out: number = DRAPE_RIG.reach + (DRAPE_RIG.spread * (first - height)) / (first - DRAPE_RIG.hem);
  const turn: number = (chain.degrees * Math.PI) / 180;
  return [Math.sin(turn) * out, height, DRAPE_RIG.centre + Math.cos(turn) * out];
}

function addBone(document: Document, skin: Skin, parent: Node, name: string, at: readonly [number, number, number]): Node {
  const inverses: Accessor = required(skin.getInverseBindMatrices(), 'inverse bind matrices');
  const parentJoint: number = skin.listJoints().indexOf(parent);
  if (parentJoint < 0) throw new Error(`${parent.getName()} is not a joint`);
  const bind: number[] = inverses.getElement(parentJoint, []);
  const local: number[] = [0, 1, 2].map((row: number): number =>
    (bind[row] ?? 0) * at[0] + (bind[4 + row] ?? 0) * at[1] + (bind[8 + row] ?? 0) * at[2] + (bind[12 + row] ?? 0));
  const node: Node = document.createNode(name).setTranslation([local[0] ?? 0, local[1] ?? 0, local[2] ?? 0]);
  parent.addChild(node);
  const count: number = inverses.getCount();
  const grown: Float32Array = new Float32Array((count + 1) * 16);
  for (let index: number = 0; index < count; index += 1) grown.set(inverses.getElement(index, []), index * 16);
  grown.set(bind.map((value: number, cell: number): number => (cell >= 12 && cell < 15 ? value - (local[cell - 12] ?? 0) : value)), count * 16);
  inverses.setArray(grown);
  skin.addJoint(node);
  return node;
}

export function addDrapeBones(document: Document): boolean {
  const skin: Skin = required(document.getRoot().listSkins()[0], 'mage skin');
  const joints: ReadonlySet<string> = new Set(skin.listJoints().map((joint: Node): string => joint.getName()));
  if (DRAPE_CHAINS.every((chain: DrapeChain): boolean => drapeBones(chain).every((bone: string): boolean => joints.has(bone)))) return false;
  const hips: Node = required(skin.listJoints().find((joint: Node): boolean => joint.getName() === DRAPE_RIG.hips), DRAPE_RIG.hips);
  for (const chain of DRAPE_CHAINS) {
    let parent: Node = hips;
    drapeBones(chain).forEach((bone: string, link: number): void => {
      parent = addBone(document, skin, parent, bone, headAt(chain, link));
    });
  }
  return true;
}

function smooth(from: number, to: number, value: number): number {
  const t: number = Math.min(1, Math.max(0, (value - from) / (to - from)));
  return t * t * (3 - 2 * t);
}

function aroundShares(degrees: number, chains: readonly DrapeChain[]): readonly (readonly [DrapeChain, number])[] {
  const turned: number = ((degrees % 360) + 360) % 360;
  const only: DrapeChain | undefined = chains[0];
  if (chains.length === 1 && only !== undefined) return [[only, 1]];
  const after: number = chains.findIndex((chain: DrapeChain): boolean => chain.degrees >= turned);
  const next: DrapeChain | undefined = chains[after < 0 ? chains.length - 1 : after];
  const last: DrapeChain | undefined = chains[after < 0 ? chains.length - 1 : Math.max(0, after - 1)];
  if (next === undefined || last === undefined) throw new Error('A drape needs a chain');
  if (next === last) return [[next, 1]];
  const share: number = smooth(last.degrees, next.degrees, turned);
  return [[last, 1 - share], [next, share]];
}

function alongShares(height: number): readonly (readonly [number, number])[] {
  const { heads, blend } = DRAPE_RIG;
  const step: number = heads[0] - heads[1];
  const down: number = Math.min(heads.length - 1e-6, Math.max(0, (heads[0] - height) / step));
  const link: number = Math.floor(down);
  const inside: number = down - link;
  if (inside < blend && link > 0) {
    const share: number = 0.5 + (0.5 * inside) / blend;
    return [[link - 1, 1 - share], [link, share]];
  }
  if (inside > 1 - blend && link < heads.length - 1) {
    const share: number = (0.5 * (inside - 1 + blend)) / blend;
    return [[link, 1 - share], [link + 1, share]];
  }
  return [[link, 1]];
}

export function drapeShares(degrees: number, height: number, chains: readonly DrapeChain[], worn: () => Shares): Shares {
  const loose: number = 1 - smooth(DRAPE_RIG.free, DRAPE_RIG.waist, height);
  const shares: Map<string, number> = new Map<string, number>();
  if (loose < 1) for (const [joint, share] of worn()) shares.set(joint, share * (1 - loose));
  if (loose === 0) return shares;
  for (const [chain, around] of aroundShares(degrees, chains)) {
    for (const [link, along] of alongShares(height)) {
      const joint: string = drapeBone(chain.name, link);
      shares.set(joint, (shares.get(joint) ?? 0) + around * along * loose);
    }
  }
  return shares;
}

export function strongest(shares: Shares): readonly (readonly [string, number])[] {
  const kept: (readonly [string, number])[] = [...shares].filter(([, share]: readonly [string, number]): boolean => share > 1e-4)
    .toSorted((first: readonly [string, number], second: readonly [string, number]): number => second[1] - first[1]).slice(0, DRAPE_RIG.influences);
  const total: number = kept.reduce((sum: number, [, share]: readonly [string, number]): number => sum + share, 0);
  if (total <= 0) throw new Error('A drape vertex has no joint');
  return kept.map(([joint, share]: readonly [string, number]): readonly [string, number] => [joint, share / total]);
}
