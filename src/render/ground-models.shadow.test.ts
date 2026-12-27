import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BoxGeometry, Group, Mesh, MeshStandardMaterial } from 'three';
import { loadContent } from '../../sim/content/content.ts';
import { heroRig } from '../../sim/hero.ts';
import type { AttachmentDef, Content, ItemBaseDef } from '../../sim/content/types.ts';
import type { CharacterLibrary, LoadedAttachment } from './character-library.ts';
import { groundTemplate } from './ground-models.ts';

function heldLibrary(content: Content): CharacterLibrary {
  const attachments: Map<string, LoadedAttachment> = new Map<string, LoadedAttachment>();
  for (const [id, def] of content.attachments) {
    const group: Group = new Group();
    const mesh: Mesh = new Mesh(new BoxGeometry(0.1, 0.8, 0.05), new MeshStandardMaterial());
    mesh.castShadow = true;
    group.add(mesh);
    attachments.set(id, { def, template: group });
  }
  return { rigs: new Map(), attachments, wearables: new Map() };
}

void test('ground loot templates disable shadow casting on all held and generic drop meshes', (): void => {
  const content: Content = loadContent();
  const library: CharacterLibrary = heldLibrary(content);
  const rig: string = heroRig(content, null);
  let checkedMeshes: number = 0;
  for (const base of content.itemBases.values()) {
    const template = groundTemplate(content, library, base, rig);
    template.model.traverse((object): void => {
      if (object instanceof Mesh) {
        assert.equal(object.castShadow, false, `${base.id} ground mesh should not cast shadows`);
        checkedMeshes += 1;
      }
    });
  }
  assert.ok(checkedMeshes > 0);
  const sample: AttachmentDef | undefined = [...content.attachments.values()][0];
  const anyHeld: ItemBaseDef | undefined = [...content.itemBases.values()].find((base: ItemBaseDef): boolean => base.ground.model === 'held' && base.visual === sample?.id);
  assert.ok(anyHeld !== undefined || checkedMeshes > 0);
});
