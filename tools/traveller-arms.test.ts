import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CylinderGeometry, Vector3 } from 'three';
import { outermost, type Soup } from './mage-cloth-shape.ts';
import { armCraft, fitBracer, fitShortSleeve } from './traveller-arms.ts';
import type { Ornament } from './traveller-regalia.ts';

function sleeve(radius: number): Soup {
  const cylinder: CylinderGeometry = new CylinderGeometry(radius, radius, 0.62, 32, 1, true);
  const positions = cylinder.rotateZ(Math.PI / 2).translate(0.42, 1.453, -0.068).toNonIndexed().getAttribute('position');
  return { corners: Float64Array.from(positions.array) };
}

function side(pieces: readonly Ornament[]): readonly Ornament[] {
  return pieces.slice(0, pieces.length / 2);
}

function peak(pieces: readonly Ornament[]): number {
  return Math.max(...pieces.map(({ cut }: Ornament): number => Math.max(...cut.positions.filter((_p: number, i: number): boolean => i % 3 === 1))));
}

void test('the shoulder silhouette builds from close leather to linked mail and three overlapping lames', (): void => {
  const arm: Soup = sleeve(0.056);
  const hide = side(armCraft('Ranger_Arms', arm, 'leather'));
  const mail = side(armCraft('Ranger_Arms', arm, 'mail'));
  const plate = side(armCraft('Ranger_Arms', arm, 'plate'));
  assert.ok(peak(hide) < peak(mail) && peak(mail) < peak(plate));
  assert.ok(mail.some(({ cut }: Ornament): boolean => cut.material === 'links'));
  assert.equal(hide[0]?.cut.material, 'strap');
  assert.equal(mail[0]?.cut.material, 'steel');
  assert.equal(plate[0]?.cut.material, 'steel');
  const firstLame: number = plate.findIndex(({ pin }: Ornament): boolean => pin !== undefined);
  assert.ok(firstLame > 0);
  const rigid = plate.slice(firstLame);
  const steel = rigid.filter(({ cut }: Ornament): boolean => cut.material === 'steel' && cut.positions.length > 3 * 100);
  assert.equal(steel.length, 3);
  const anchor = steel[0]?.pin;
  assert.ok(anchor);
  for (const { pin } of rigid) assert.deepEqual(pin, anchor);
  assert.ok(peak(armCraft('Ranger_Arms', sleeve(0.085), 'plate')) > peak(plate));
  assert.deepEqual(armCraft('Ranger_Arms', arm, 'cloth'), []);
  assert.throws((): void => void armCraft('Ranger_Arms', { corners: new Float64Array() }, 'plate'), /Cannot locate sleeve/);
});

void test('each arm has mirrored, skinnable plates clear of the neck and weapon hand', (): void => {
  const arm: Soup = sleeve(0.052);
  for (const name of ['Ranger_Arms', 'Ranger_Bracers', 'Warden_Bracers']) {
    const shoulder: boolean = name === 'Ranger_Arms';
    for (const kind of ['leather', 'mail', 'plate'] as const) {
      if (name === 'Warden_Bracers' && kind !== 'leather') continue;
      const pieces: Ornament[] = armCraft(name, arm, kind);
      const half = side(pieces);
      assert.ok(half.length > 0);
      assert.equal(half.some(({ cut }: Ornament): boolean => cut.material === 'jewel'), kind === 'plate' || !shoulder);
      for (const [i, { cut, pin }] of half.entries()) {
        const opposite = pieces[i + half.length];
        assert.ok(opposite);
        assert.ok(cut.positions.length > 0 && cut.positions.every(Number.isFinite));
        assert.ok(cut.normals.every(Number.isFinite) && cut.uvs.every(Number.isFinite));
        assert.equal(cut.positions.length, cut.normals.length);
        assert.equal(cut.positions.length * 2, cut.uvs.length * 3);
        assert.ok(cut.indices.length > 0 && cut.indices.every((index: number): boolean => index >= 0 && index * 3 < cut.positions.length));
        assert.ok(cut.positions.every((value: number, index: number): boolean => index % 3 !== 0 || (shoulder ? value > 0.14 && value < 0.35 : value > 0.46 && value < 0.75)));
        assert.deepEqual(opposite.cut.positions, cut.positions.map((value: number, index: number): number => index % 3 === 0 ? -value : value));
        if (pin !== undefined) assert.deepEqual(opposite.pin, new Vector3(-pin.x, pin.y, pin.z));
      }
    }
  }
});

void test('the rolled shirt cuff clears the inside of the leather guard without narrowing the elbow or wrist', (): void => {
  const skin = sleeve(0.052);
  const [cuff] = armCraft('Ranger_Bracers', skin, 'leather');
  assert.ok(cuff);
  const { indices, positions } = cuff.cut;
  const wrap: Soup = { corners: Float64Array.from(indices.flatMap((index: number): number[] => positions.slice(index * 3, index * 3 + 3))) };
  const seam: Vector3 = fitShortSleeve(new Vector3(0.519, 1.513, -0.077));
  const origin = new Vector3(seam.x, 1.451, seam.z);
  const room: number = outermost(wrap, origin, new Vector3(0, 1, 0), 0.1);
  assert.ok(room > seam.distanceTo(origin) + 0.005);
  assert.ok(seam.y > 1.50);
  for (const x of [0.408, 0.61]) {
    const point = new Vector3(x, 1.5, -0.065);
    assert.deepEqual(fitShortSleeve(point), point);
  }
});

void test('bracer buckles tuck below the splints and the knuckle corners stop short of the grip', (): void => {
  const stud = new Vector3(0.53, 1.515, -0.075);
  const folded: Vector3 = fitBracer(stud);
  assert.ok(folded.y < 1.508 && folded.y > 1.5);
  assert.deepEqual(fitBracer(new Vector3(-stud.x, stud.y, stud.z)), new Vector3(-folded.x, folded.y, folded.z));
  const corner = new Vector3(0.753, 1.498, -0.03);
  assert.ok(fitBracer(corner).x < corner.x - 0.012);
  const centre = new Vector3(0.753, 1.498, -0.065);
  assert.deepEqual(fitBracer(centre), centre);
});
