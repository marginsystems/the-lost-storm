import { default as PictureWorker } from './picture-worker.ts?worker&inline';

export function launchPictureWorker(): Worker {
  return new PictureWorker();
}
