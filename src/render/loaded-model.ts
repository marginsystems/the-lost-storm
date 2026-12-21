import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';

export type LoadedModel = Pick<GLTF, 'scene' | 'animations'>;

export function loadedModel(model: LoadedModel): LoadedModel {
  return { scene: model.scene, animations: model.animations };
}
