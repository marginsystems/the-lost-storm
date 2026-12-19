import type { Accessor, Document, Mesh, Primitive } from '@gltf-transform/core';

function surface(document: Document, name: string): Primitive {
  const part: Primitive | undefined = document.getRoot().listMeshes().find((mesh: Mesh): boolean => mesh.getName() === name)?.listPrimitives()[0];
  if (part === undefined) throw new Error(`Missing mage mesh ${name}`);
  return part;
}

function locations(part: Primitive): Map<string, number[]> {
  const points: Accessor | null = part.getAttribute('POSITION');
  if (points === null) throw new Error('Missing hair positions');
  const groups = new Map<string, number[]>();
  for (let i: number = 0; i < points.getCount(); i += 1) {
    const key: string = points.getElement(i, []).map((value: number): number => Math.round(value * 100000)).join(',');
    const group: number[] = groups.get(key) ?? [];
    group.push(i);
    groups.set(key, group);
  }
  return groups;
}

export function joinMageHair(document: Document): void {
  const length: Primitive = surface(document, 'hair');
  const crown: Primitive = surface(document, 'hair_crown');
  const roots: Map<string, number[]> = locations(length);
  let joined: number = 0;
  for (const [key, top] of locations(crown)) {
    const bottom: number[] | undefined = roots.get(key);
    const anchor: number | undefined = bottom?.[0];
    if (bottom === undefined || anchor === undefined) continue;
    const align = (from: Accessor | null, to: Accessor | null): void => {
      if (from === null || to === null) return;
      const value: number[] = from.getElement(anchor, []);
      for (const i of top) to.setElement(i, value);
      for (const i of bottom) from.setElement(i, value);
    };
    for (const field of ['JOINTS_0', 'WEIGHTS_0', 'NORMAL']) align(length.getAttribute(field), crown.getAttribute(field));
    for (const [index, target] of crown.listTargets().entries()) {
      const other = length.listTargets()[index];
      if (other === undefined) throw new Error('Missing matching hair style');
      for (const field of ['POSITION', 'NORMAL']) align(other.getAttribute(field), target.getAttribute(field));
    }
    joined += 1;
  }
  if (joined === 0) throw new Error('No shared mage hair roots');
}
