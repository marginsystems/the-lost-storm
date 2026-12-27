import { BufferGeometry, Color, Float32BufferAttribute, Mesh, MeshStandardMaterial, Vector3 } from 'three';
import type { Material } from 'three';
import { withBoxUvs } from './box-uv.ts';
import type { Dresser } from './character-library.ts';

type Station = readonly [distance: number, offset: number, halfWidth: number, halfDepth: number];
type Place = (distance: number, offset: number, depth: number) => Vector3;
export type Section = readonly Station[];

const FINISH = {
  surface: { fitting: 'dark_steel' },
  gain: 1.67,
  metalness: 0.68,
  roughness: 0.72,
  normal: 0.23,
  tile: 1.65,
  glass: 0.52,
  coal: 0.81,
  glint: 0.28,
} as const;

const METAL = {
  black: new Color('#25303a'),
  iron: new Color('#596572'),
  edge: new Color('#9fabb0'),
  brass: new Color('#b87f46'),
  gold: new Color('#e8c287'),
  glass: new Color('#80c8d8'),
  spark: new Color('#dbf5eb'),
  coal: new Color('#f38742'),
} as const;

type Alloy = keyof typeof METAL;
type Cut = readonly [rim: Alloy, face: Alloy, lip: Alloy, vein: Alloy, back: Alloy];

const CUTS = {
  damascene: ['gold', 'black', 'brass', 'iron', 'edge'],
  storm: ['brass', 'iron', 'black', 'glass', 'edge'],
  burning: ['edge', 'black', 'brass', 'coal', 'brass'],
  gilt: ['gold', 'brass', 'gold', 'black', 'brass'],
  lens: ['brass', 'glass', 'glass', 'spark', 'gold'],
  ember: ['brass', 'coal', 'coal', 'gold', 'gold'],
} as const satisfies Readonly<Record<string, Cut>>;

const FACETS = [
  [1, 0, 0], [0.73, 0.78, 1], [0.26, 1, 2], [0.14, 0.86, 3], [-0.14, 0.86, 2], [-0.26, 1, 1], [-0.73, 0.78, 4],
  [-1, 0, 4], [-0.73, -0.78, 1], [-0.26, -1, 2], [-0.14, -0.86, 3], [0.14, -0.86, 2], [0.26, -1, 1], [0.73, -0.78, 0],
] as const;

interface Facet {
  readonly vertex: Vector3;
  readonly trim: Alloy;
}

function heat(alloy: Alloy): number {
  if (alloy === 'glass') return FINISH.glass;
  if (alloy === 'coal') return FINISH.coal;
  return alloy === 'spark' ? FINISH.glint : 0;
}

function forgedMetal(dresser: Dresser): MeshStandardMaterial {
  const source: MeshStandardMaterial = new MeshStandardMaterial({ name: 'fitting' });
  const surface: Material = dresser(FINISH.surface, source);
  const made: MeshStandardMaterial = surface instanceof MeshStandardMaterial ? surface.clone() : source;
  made.name = 'weapon_fittings';
  made.vertexColors = true;
  made.color.setScalar(FINISH.gain);
  made.metalness = FINISH.metalness;
  made.roughness = FINISH.roughness;
  made.normalScale.setScalar(FINISH.normal);
  made.userData['weaponInlay'] = true;
  return made;
}

export class WeaponForge {
  private readonly points: number[] = [];
  private readonly colours: number[] = [];
  private readonly light: number[] = [];

  private face(a: Vector3, b: Vector3, c: Vector3, alloy: Alloy, reverse: boolean): void {
    const colour: Color = METAL[alloy];
    const brightness: number = heat(alloy);
    for (const p of reverse ? [a, c, b] : [a, b, c]) {
      this.points.push(p.x, p.y, p.z);
      this.colours.push(colour.r, colour.g, colour.b);
      this.light.push(brightness);
    }
  }

  forge(place: Place, stations: Section, cut: keyof typeof CUTS): void {
    const origin: Vector3 = place(0, 0, 0);
    const reverse: boolean = place(1, 0, 0).sub(origin).cross(place(0, 1, 0).sub(origin)).dot(place(0, 0, 1).sub(origin)) < 0;
    const tones: Cut = CUTS[cut];
    let last: Facet[] | null = null;
    for (const [index, [along, offset, width, depth]] of stations.entries()) {
      const centre: Vector3 = place(along, offset, 0);
      const row: Facet[] = FACETS.map(([u, z, finish]): Facet => ({ vertex: place(along, offset + u * width, z * depth), trim: tones[finish] }));
      for (const [i, { vertex: a, trim }] of row.entries()) {
        const next: number = (i + 1) % row.length;
        const b: Vector3 | undefined = row[next]?.vertex;
        if (b === undefined) continue;
        if (last === null) this.face(a, centre, b, tones[0], reverse);
        if (index === stations.length - 1) this.face(a, b, centre, tones[0], reverse);
        const c: Vector3 | undefined = last?.[next]?.vertex;
        const d: Vector3 | undefined = last?.[i]?.vertex;
        if (c === undefined || d === undefined) continue;
        this.face(d, c, b, trim, reverse);
        this.face(b, a, d, trim, reverse);
      }
      last = row;
    }
  }

  mesh(dresser: Dresser): Mesh<BufferGeometry, MeshStandardMaterial> {
    const geometry: BufferGeometry = new BufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute(this.points, 3));
    geometry.setAttribute('color', new Float32BufferAttribute(this.colours, 3));
    geometry.setAttribute('inlayHeat', new Float32BufferAttribute(this.light, 1));
    geometry.computeVertexNormals();
    geometry.computeBoundingBox();
    const mesh = new Mesh(withBoxUvs(geometry, new Vector3().setScalar(FINISH.tile)), forgedMetal(dresser));
    mesh.name = 'weapon_fittings';
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return mesh;
  }
}
