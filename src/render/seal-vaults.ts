import type { Group } from 'three';
import type { ZoneDef } from '../../sim/content/types.ts';
import { VAULT_RADIUS, type Vault } from '../../sim/content/regalia.ts';
import { Goldsmith, releaseInlay, type Inlay } from './inlay.ts';
import { kilnLock, kilnWall, type KilnLock } from './kiln-lock.ts';
import { liftAt } from './terrain-lift.ts';

interface Door {
  readonly at: { readonly x: number; readonly z: number };
  readonly seal: string;
  readonly form: Vault;
  readonly lock: KilnLock | null;
  readonly panels: Inlay[];
  progress: number | null;
}

interface VaultView {
  update(flags: Readonly<Record<string, string>>, dt: number): void;
  dispose(): void;
}

const LIGHT: Readonly<Record<Vault, string>> = { kiln: '#ff7729', glacier: '#85e8ff', sluice: '#65dfbe', folio: '#edb9ff' };

function panel(form: Vault): Inlay {
  const g: Goldsmith = new Goldsmith();
  const light: string = LIGHT[form];
  switch (form) {
    case 'kiln':
      kilnWall(g);
      break;
    case 'glacier':
      g.gem('#3c699c', 0, 0.76, 0, 0.85, 1.67, 0.16);
      g.gem(light, 0.16, 1.18, 0.24, 0.39, 1.41, -0.21);
      g.gem('#bbfaff', -0.33, 0.44, 0.32, 0.32, 1.06, 0.37);
      break;
    case 'sluice':
      g.bar('#27454a', 0, 0.89, 0, 1.12, 1.78, 0.21);
      for (const x of [-0.46, 0, 0.46]) g.bar('#997447', x, 1.01, 0.12, 0.12, 2.02, 0.15);
      for (const y of [0.38, 1.53]) g.bar('#64503b', 0, y, 0.2, 1.14, 0.14, 0.11);
      g.gem(light, 0, 1, 0.24, 0.2, 0.38);
      break;
    case 'folio':
      g.bar('#503453', 0, 1, 0, 1.02, 2, 0.2);
      g.bar('#efcd97', 0, 1, 0.11, 0.89, 1.83, 0.06);
      for (const y of [0.37, 0.55, 1.45, 1.63]) g.bar('#694755', 0, y, 0.15, 0.59, 0.07, 0.025);
      g.gem('#68254e', 0, 1, 0.18, 0.36, 0.36);
      g.gem(light, 0, 1, 0.4, 0.11, 0.19);
      g.bar('#cba167', 0, 1, -0.11, 0.88, 1.81, 0.035);
      g.bar('#4a2746', 0, 1, -0.14, 0.77, 1.7, 0.03);
      g.gem(light, 0, 1, -0.17, 0.22, 0.54);
      break;
  }
  const mesh: Inlay = g.finish();
  mesh.material.emissive.set(light);
  return mesh;
}

export function shapeDoor(form: Vault, mesh: Inlay, index: number, progress: number): void {
  const t: number = progress * progress * (3 - 2 * progress);
  const angle: number = index * Math.PI / 4 + (form === 'kiln' ? t * 0.54 : 0);
  const radius: number = VAULT_RADIUS - 0.26 + t * (form === 'glacier' ? 0.72 : 0.29);
  mesh.position.x = Math.sin(angle) * radius;
  mesh.position.z = Math.cos(angle) * radius;
  mesh.rotation.set(form === 'folio' ? t * 1.51 : 0, angle, form === 'glacier' ? (index % 2 === 0 ? 1 : -1) * t * 0.63 : 0, 'YXZ');
  mesh.scale.set(1 - 0.21 * t, form === 'folio' ? 1 - 0.59 * t : 1 - 0.93 * t, form === 'folio' ? 1 - 0.7 * t : 1);
  mesh.material.emissiveIntensity = (form === 'kiln' ? 0 : 0.09) + 0.57 * Math.sin(t * Math.PI);
}

export function createVaults(zone: ZoneDef, group: Group): VaultView {
  const doors: Door[] = [];
  for (const prop of zone.props) {
    if (prop.vault === undefined) continue;
    const { form, seal } = prop.vault;
    const panels: Inlay[] = [];
    for (let i: number = 0; i < 8; i++) {
      const mesh: Inlay = panel(form);
      shapeDoor(form, mesh, i, 0);
      mesh.position.x += prop.x;
      mesh.position.z += prop.z;
      mesh.position.y = liftAt(zone, mesh.position.x, mesh.position.z);
      group.add(mesh);
      panels.push(mesh);
    }
    const lock = form === 'kiln' ? kilnLock(group, prop.x, liftAt(zone, prop.x, prop.z), prop.z) : null;
    doors.push({ lock, at: prop, form, seal, panels, progress: null });
  }
  return {
    update(flags, dt): void {
      for (const door of doors) {
        const target: number = flags[door.seal] === 'yes' ? 1 : 0;
        const t: number = door.progress === null || target === 0 ? target : Math.min(1, door.progress + dt / 0.95);
        if (door.progress !== target || target === 0) door.lock?.update(t, dt);
        if (door.progress === target) continue;
        door.panels.forEach((mesh: Inlay, index: number): void => {
          const at = door.at;
          shapeDoor(door.form, mesh, index, t);
          mesh.position.x += at.x;
          mesh.position.z += at.z;
          mesh.position.y = liftAt(zone, mesh.position.x, mesh.position.z) + (door.form === 'glacier' ? Math.sin(t * Math.PI) * 0.46 : 0);
        });
        door.progress = t;
      }
    },
    dispose(): void {
      for (const door of doors) {
        door.lock?.dispose();
        door.panels.forEach(releaseInlay);
      }
    },
  };
}
