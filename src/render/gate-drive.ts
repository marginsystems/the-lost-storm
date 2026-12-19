import type { Group } from 'three';
import type { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { loadModel } from './character-loader.ts';
import { gateModels, type GateSite, type GateStyle } from './gate-sites.ts';
import { SWING, swingAngle } from './gate-swing.ts';

const TEETH: Readonly<Record<GateStyle, number>> = { sun: 24, thorn: 22, lock: 26, sift: 20, parish: 21 };

export type GatePose = (travel: number) => void;

export function mountDrive(frame: Group, span: number, style: GateStyle, parts: readonly Group[]): GatePose {
  const [panel, post, output, input, compound, motor] = parts;
  if (!panel || !post || !output || !input || !compound || !motor) throw Error('Incomplete gate drive');
  const pivot: number = span / 2 - SWING.inset;
  const driven: number = TEETH[style];
  const driver: number = SWING.upperTeeth - driven;
  const ends: GatePose[] = [];
  for (const side of [-1, 1]) {
    const mount = (source: Group, x: number, y: number, z: number): Group => {
      const part: Group = source.clone();
      part.position.set(side * (pivot + x), y, z);
      frame.add(part);
      return part;
    };
    const leaf: Group = mount(panel, 0, 0, 0);
    leaf.scale.x = (pivot - SWING.tip) / SWING.stock;
    mount(post, SWING.centre, 0, 0).scale.x = side;
    const crown: Group = mount(output, 0, SWING.lower, 0);
    const pinion: Group = mount(input, SWING.centre, SWING.lower, 0);
    const arbor: Group = mount(compound, SWING.centre, SWING.upper, 0);
    const ratchet: Group = mount(motor, SWING.centre, SWING.upper, SWING.offset);
    ends.push((travel: number): void => {
      const hinge: number = -side * travel * swingAngle(span);
      const shaft: number = -hinge * SWING.crown / SWING.pinion;
      leaf.rotation.y = (side === 1 ? Math.PI : 0) + hinge;
      crown.rotation.y = hinge;
      pinion.rotation.y = Math.PI / SWING.pinion + shaft;
      arbor.rotation.y = shaft - Math.PI / 2;
      ratchet.rotation.y = Math.PI / 2 + Math.PI / driver - shaft * driven / driver;
    });
  }
  const pose = (travel: number): void => {
    for (const end of ends) end(travel);
  };
  pose(0);
  return pose;
}

export async function loadDrive(loader: GLTFLoader, frame: Group, site: GateSite): Promise<GatePose> {
  const parts: Group[] = await Promise.all(gateModels(site.style).map(async (path: string): Promise<Group> => (await loadModel(loader, path)).scene));
  return mountDrive(frame, site.width, site.style, parts);
}
