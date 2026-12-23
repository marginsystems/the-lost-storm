import { BufferAttribute, type BufferGeometry, Color, IcosahedronGeometry, Vector3 } from 'three';

export const SHOT_STONE = {
  detail: 6,
  cuts: 15,
  turn: Math.PI * (3 - Math.sqrt(5)),
  near: 0.64,
  far: 0.92,
  knock: 0.5,
  round: 1.06,
  squash: 0.84,
  wear: 0.055,
  shadeLeast: 0.72,
  under: 0.62,
} as const;

const STONE_TONES = {
  dark: new Color(0x2e2b2a),
  face: new Color(0x5e5952),
  worn: new Color(0x9b9287),
} as const;

interface Cut {
  readonly facing: Vector3;
  readonly depth: number;
  readonly tone: number;
}

interface Spot {
  readonly reach: number;
  readonly edge: number;
  readonly tone: number;
}

function chance(seed: number): number {
  const raw: number = Math.sin(seed * 127.1 + 311.7) * 43758.5453;
  return raw - Math.floor(raw);
}

function cutAt(index: number): Cut {
  const up: number = 1 - (2 * (index + 0.5)) / SHOT_STONE.cuts;
  const flat: number = Math.sqrt(1 - up * up);
  const turn: number = index * SHOT_STONE.turn;
  const facing: Vector3 = new Vector3(Math.cos(turn) * flat, up, Math.sin(turn) * flat);
  facing.x += (chance(index + 1) - 0.5) * SHOT_STONE.knock;
  facing.y += (chance(index + 41) - 0.5) * SHOT_STONE.knock;
  facing.z += (chance(index + 83) - 0.5) * SHOT_STONE.knock;
  return { facing: facing.normalize(), depth: SHOT_STONE.near + (SHOT_STONE.far - SHOT_STONE.near) * chance(index + 7), tone: chance(index + 23) };
}

function spotOn(cuts: readonly Cut[], toward: Vector3): Spot {
  let reach: number = SHOT_STONE.round;
  let next: number = Infinity;
  let tone: number = 1;
  for (const cut of cuts) {
    const along: number = toward.dot(cut.facing);
    const at: number = along > 0 ? cut.depth / along : Infinity;
    if (at < reach) {
      next = reach;
      reach = at;
      tone = cut.tone;
    } else if (at < next) next = at;
  }
  return { reach, edge: next - reach, tone };
}

export function stoneShape(size: number): BufferGeometry {
  const cuts: readonly Cut[] = Array.from({ length: SHOT_STONE.cuts }, (_none: unknown, index: number): Cut => cutAt(index));
  const rock: BufferGeometry = new IcosahedronGeometry(1, SHOT_STONE.detail);
  const position = rock.getAttribute('position');
  const albedo: Float32Array = new Float32Array(position.count * 3);
  const crevice: Float32Array = new Float32Array(position.count);
  const toward: Vector3 = new Vector3();
  const tone: Color = new Color();
  for (let index: number = 0; index < position.count; index += 1) {
    toward.set(position.getX(index), position.getY(index), position.getZ(index)).normalize();
    const spot: Spot = spotOn(cuts, toward);
    const long: number = spot.reach * size;
    position.setXYZ(index, toward.x * long, toward.y * long * SHOT_STONE.squash, toward.z * long);
    const worn: number = Math.max(0, 1 - spot.edge / SHOT_STONE.wear);
    tone.copy(STONE_TONES.dark).lerp(STONE_TONES.face, SHOT_STONE.shadeLeast * spot.tone + 1 - SHOT_STONE.shadeLeast).lerp(STONE_TONES.worn, worn * worn);
    tone.toArray(albedo, index * 3);
    crevice[index] = SHOT_STONE.under + (1 - SHOT_STONE.under) * Math.min(1, spot.reach);
  }
  rock.computeVertexNormals();
  rock.setAttribute('albedo', new BufferAttribute(albedo, 3));
  rock.setAttribute('crevice', new BufferAttribute(crevice, 1));
  rock.deleteAttribute('uv');
  return rock;
}
