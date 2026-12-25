import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { GLTFLoaderPlugin, GLTFParser } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { createEmbeddedImages, sha256Hex } from '../three-kit/embedded-images.ts';
import type { EmbeddedImages } from '../three-kit/embedded-images.ts';
import { realNumbers } from '../three-kit/real-numbers.ts';

export function createModelLoader(): GLTFLoader {
  const images: EmbeddedImages = createEmbeddedImages(sha256Hex);
  return new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).register((parser: GLTFParser): GLTFLoaderPlugin => images.plugin(parser)).register(realNumbers);
}
