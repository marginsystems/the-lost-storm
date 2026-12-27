import { TextureLoader } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { GLTFLoaderPlugin, GLTFParser } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { appleTouchDevice } from '../mobile/apple-touch.ts';
import { createEmbeddedImages, sha256Hex } from '../three-kit/embedded-images.ts';
import type { EmbeddedImages } from '../three-kit/embedded-images.ts';
import { realNumbers } from '../three-kit/real-numbers.ts';

export function createModelLoader(): GLTFLoader {
  const images: EmbeddedImages = createEmbeddedImages(sha256Hex);
  const sharedImages = (parser: GLTFParser): GLTFLoaderPlugin => {
    if (appleTouchDevice()) {
      const { manager, crossOrigin, requestHeader } = parser.options;
      parser.textureLoader = new TextureLoader(manager).setCrossOrigin(crossOrigin).setRequestHeader(requestHeader);
    }
    return images.plugin(parser);
  };
  return new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).register(sharedImages).register(realNumbers);
}
