import { InstancedMesh, Mesh, Object3D, type Group } from 'three';
import type { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { Content, ZoneDef } from '../../sim/content/types.ts';
import { heightAt } from '../../sim/nav/terrain.ts';
import { warnInConsole } from '../backend/console-log.ts';
import { loadModel } from './character-loader.ts';
import { dressedProp, propDressing } from './surfaces.ts';

type Rock = readonly [x: number, z: number, yaw: number, width: number, height: number, depth: number, bury: number];

const BANK: Readonly<Record<string, readonly Rock[]>> = {
  lava_rock_face_a: [
    [1.3, -16.1, 0.79, 2.13, 1.41, 1.67, 5.02],
    [5.5, -14.4, 2.04, 1.69, 1.84, 1.74, 5.89],
    [10.7, -12.25, -0.67, 2.06, 1.52, 1.79, 6.15],
    [14.8, -8.6, 0.36, 1.57, 1.36, 1.53, 5.62],
    [15.2, -4.3, 1.97, 1.58, 1.4, 1.29, 3.74],
    [13.41, -2.57, -0.89, 1.03, 0.97, 0.82, 1.73],
    [9.46, -4.6, 0.51, 0.96, 1.15, 1.06, 2.45],
    [2.44, -8.14, 1.52, 1.04, 1.51, 1.15, 1.91],
    [-10.4, -9.3, 2.09, 1.12, 1.11, 1.25, 2.19],
    [-7.1, -7.5, 0.78, 1.32, 1.36, 1.13, 1.97],
    [-3.2, -9.4, 2.34, 1.53, 1.14, 1.39, 2.63],
    [0.7, -8.6, -0.85, 1.38, 1.45, 1.41, 2.34],
    [4.6, -8.3, 0.26, 1.17, 1.16, 1.29, 2.35],
    [7.2, -5.7, 1.76, 1.21, 1.38, 1.26, 1.94],
    [7.6, -2.45, -0.53, 1.14, 0.93, 1.08, 1.82],
    [10.6, -3.65, 2.41, 1.23, 0.94, 1.32, 2.66],
    [11.2, -7.74, 1.21, 1.56, 1.73, 1.16, 3.81],
    [7.9, -10.69, -0.21, 1.26, 1.38, 1.69, 4.28],
    [2.7, -12.6, 2.62, 1.87, 1.58, 1.47, 4.12],
    [-4.2, -13.2, 0.34, 1.74, 1.33, 1.6, 4.3],
    [-4.1, -4.3, 0.42, 1.16, 1.68, 1.04, 1.12],
    [-1.4, -5.1, -0.21, 1.18, 1.86, 0.93, 1.33],
    [1.7, -5.2, 2.84, 1.04, 1.48, 0.95, 0.92],
    [4.1, -4.2, 1.28, 0.84, 1.49, 0.81, 1.47],
    [-4.45, -1.68, 1.73, 0.91, 0.89, 0.72, 1.07],
    [4.12, -1.82, 1.39, 0.86, 0.72, 0.68, 1.13],
    [-3.12, 0.25, -0.16, 0.81, 0.5, 0.66, 1.23],
    [3.34, 0.11, 2.87, 0.65, 0.49, 0.76, 1.14],
  ],
  lava_scree: [
    [6.11, -1.24, 0.22, 0.69, 0.78, 0.71, 0.26],
    [8.75, -1.46, 2.75, 0.72, 0.56, 0.87, 0.29],
    [-2.95, 1.34, -0.6, 0.46, 0.43, 0.39, 0.16],
    [-1.64, 0.23, 1.18, 0.26, 0.41, 0.38, 0.11],
    [2.8, 0.33, 2.43, 0.38, 0.66, 0.52, 0.17],
    [4.02, 1.44, 1.89, 0.27, 0.28, 0.65, 0.09],
    [-3.46, 0.65, 0.32, 0.58, 0.66, 0.64, 0.13],
    [3.68, 0.59, -0.29, 0.53, 0.58, 0.67, 0.12],
    [-1.74, 0.93, 2.71, 0.33, 0.25, 0.43, 0.09],
    [1.84, 0.73, 0.15, 0.35, 0.24, 0.44, 0.12],
    [-3.95, 1.78, 0.03, 0.42, 0.21, 0.32, 0.08],
    [3.05, 1.65, -0.3, 0.29, 0.16, 0.39, 0.065],
  ],
};

export const FORGE_ROCKS: readonly string[] = Object.keys(BANK);

function singleMesh(object: Object3D | undefined): object is Mesh {
  return object instanceof Mesh;
}

export async function forgeBank(loader: GLTFLoader, content: Content, zone: ZoneDef, root: Group): Promise<InstancedMesh[]> {
  const meshes: InstancedMesh[] = [];
  const dressing = { ...propDressing(zone), lift: false };
  const pose = new Object3D();
  await Promise.all(Object.entries(BANK).map(async ([id, rocks]): Promise<void> => {
    const prop = content.props.get(id);
    if (!prop) return;
    const model = await loadModel(loader, prop.model).catch((error: unknown): undefined => {
      warnInConsole('Forge rock unavailable: ' + String(error));
      return undefined;
    });
    const rock = model?.scene.getObjectByProperty('isMesh', true);
    if (!singleMesh(rock) || Array.isArray(rock.material)) return;
    const material = dressedProp(content, prop.surfaces, rock.material, dressing);
    const bank: InstancedMesh = new InstancedMesh(rock.geometry, material, rocks.length);
    bank.receiveShadow = true;
    bank.castShadow = true;
    rocks.forEach(([x, z, yaw, width, height, depth, bury]: Rock, index: number): void => {
      const ground = heightAt(zone, root.position.x + x, root.position.z + z);
      pose.position.set(x, ground - root.position.y - bury, z).divide(root.scale);
      pose.rotation.y = yaw;
      pose.scale.set(width, height, depth).divide(root.scale);
      pose.updateMatrix();
      bank.setMatrixAt(index, pose.matrix);
    });
    root.add(bank);
    meshes.push(bank);
  }));
  return meshes;
}
