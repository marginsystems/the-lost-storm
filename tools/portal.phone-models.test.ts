import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PHONE_COPIED, phoneCopyOf } from '../src/mobile/phone-models.ts';
import type { PortalTarget } from './portal.ts';
import { CRAZYGAMES, GAMEPIX, OFFLINE, PORTAL_TARGETS, shipsInPortal } from './portal.ts';

const MAGE: string = 'models/characters/dawn-mage.glb';
const MAN: string = 'models/characters/man.glb';

function ships(path: string, target: PortalTarget): boolean {
  return shipsInPortal(path, target.leftOut, target.keptIn ?? []);
}

void test('a phone copy ships in a portal build exactly when its original does', (): void => {
  assert.equal(ships(phoneCopyOf(MAGE), CRAZYGAMES), false);
  assert.equal(ships(phoneCopyOf(MAN), CRAZYGAMES), true);
  assert.equal(ships(phoneCopyOf(MAGE), GAMEPIX), true);
  for (const target of PORTAL_TARGETS.filter((each: PortalTarget): boolean => each !== OFFLINE)) {
    for (const path of PHONE_COPIED) assert.equal(ships(phoneCopyOf(path), target), ships(path, target), `${target.mode}: ${path}`);
  }
});

void test('the one-page offline game carries no phone copies and asks for none', (): void => {
  for (const path of PHONE_COPIED) assert.equal(ships(phoneCopyOf(path), OFFLINE), false);
  assert.equal(OFFLINE.swaps['src/mobile/phone-models.ts'], 'src/mobile/phone-models-offline.ts');
});
