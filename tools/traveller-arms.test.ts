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

function extent(piece: Ornament): readonly [number, number] {
  const x: readonly number[] = piece.cut.positions.filter((_value: number, i: number): boolean => i % 3 === 0);
  return [Math.min(...x), Math.max(...x)];
}

void test('a short leather yoke, a flexible mail sleeve and three low overlapping steel plates follow the shoulder', (): void => {
  const arm: Soup = sleeve(0.056);
  const hide = side(armCraft('Ranger_Arms', arm, 'leather'));
  const mail = side(armCraft('Ranger_Arms', arm, 'mail'));
  const plate = side(armCraft('Ranger_Arms', arm, 'plate'));
  assert.ok(peak(plate) < 1.54 && peak(mail) < 1.535 && peak(hide) < 1.535);
  assert.ok(hide.every(({ cut, pin }: Ornament): boolean => cut.material === 'strap' && pin === undefined));
  assert.ok(mail.every(({ cut, pin }: Ornament): boolean => cut.material === 'links' && pin === undefined));
  assert.ok(hide[0] && extent(hide[0])[1] < 0.26);
  assert.ok(mail[0] && extent(mail[0])[1] > 0.32);
  assert.equal(plate[0]?.cut.material, 'lining');
  const firstLame: number = plate.findIndex(({ pin }: Ornament): boolean => pin !== undefined);
  assert.ok(firstLame > 0);
  const rigid = plate.slice(firstLame);
  const steel = rigid.filter(({ cut }: Ornament): boolean => cut.material === 'steel' && cut.positions.length > 3 * 100);
  assert.equal(steel.length, 3);
  const anchor = steel[0]?.pin;
  assert.ok(anchor);
  for (const { pin } of rigid) assert.deepEqual(pin, anchor);
  const [last, middle, cap] = steel;
  assert.ok(last && middle && cap);
  assert.ok(extent(last)[1] < 0.30);
  assert.ok(extent(last)[0] < extent(middle)[1] && extent(middle)[0] < extent(cap)[1]);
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
      assert.ok(half.every(({ cut }: Ornament): boolean => ['lining', 'strap', 'links', 'steel'].includes(cut.material)));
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

void test('the steel tube tapers into a separate cuff and the hand flexes independently at the wrist', (): void => {
  const arm: Soup = sleeve(0.037);
  const pieces = side(armCraft('Ranger_Bracers', arm, 'plate'));
  const [tube, cuff, leather] = pieces.filter(({ cut, pin }: Ornament): boolean => pin === undefined && cut.positions.length > 3 * 100);
  assert.ok(tube && cuff && leather);
  assert.equal(tube.cut.material, 'steel');
  assert.equal(cuff.cut.material, 'steel');
  assert.equal(leather.cut.material, 'strap');
  assert.ok(extent(tube)[1] > extent(cuff)[0]);
  assert.ok(peak([tube]) > peak([cuff]) + 0.01 && peak([tube]) < 1.51);
  assert.ok(extent(leather)[0] < extent(cuff)[1] && extent(leather)[1] > 0.73);
  const hand = pieces.filter(({ pin }: Ornament): boolean => pin !== undefined && pin.x > 0.67);
  assert.ok(hand.length > 0);
  for (const piece of hand) {
    assert.deepEqual(piece.pin, hand[0]?.pin);
    assert.equal(piece.cut.material, 'steel');
    assert.ok(extent(piece)[1] < 0.72);
  }
  const mail = side(armCraft('Ranger_Bracers', arm, 'mail'));
  const hide = side(armCraft('Warden_Bracers', arm, 'leather'));
  assert.ok(mail[0]?.cut.material === 'links' && mail.some(({ cut }: Ornament): boolean => cut.material === 'strap'));
  assert.ok(hide.every(({ cut }: Ornament): boolean => cut.material === 'strap'));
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
  assert.ok(room > seam.distanceTo(origin) + 0.003);
  assert.ok(seam.y > 1.50);
  for (const x of [0.408, 0.61]) {
    const point = new Vector3(x, 1.5, -0.065);
    assert.deepEqual(fitShortSleeve(point), point);
  }
});

void test('bracer buckles tuck below the vambrace and the knuckle corners stop short of the grip', (): void => {
  const stud = new Vector3(0.53, 1.515, -0.075);
  const folded: Vector3 = fitBracer(stud);
  assert.ok(folded.y < 1.5 && folded.y > 1.494);
  assert.deepEqual(fitBracer(new Vector3(-stud.x, stud.y, stud.z)), new Vector3(-folded.x, folded.y, folded.z));
  const corner = new Vector3(0.753, 1.498, -0.03);
  assert.ok(fitBracer(corner).x < corner.x - 0.025);
  const centre = new Vector3(0.753, 1.498, -0.065);
  assert.ok(fitBracer(centre).x < 0.74 && fitBracer(centre).y < 1.473);
  assert.ok(fitBracer(centre).y > fitBracer(corner).y);
  const grip = new Vector3(0.703, 1.427, -0.065);
  assert.deepEqual(fitBracer(grip), grip);
});
