import { indexedPages } from './crawl.ts';
import { absolute, SITE } from './head.ts';
import { LLMS_PATH } from './llms.ts';

export const INDEXNOW_KEY: string = 'f4573ab2a0d691d5fe89778ec24c91fd';

export const INDEXNOW_ENDPOINT: string = 'https://api.indexnow.org/indexnow';

export interface IndexNowBody {
  readonly host: string;
  readonly key: string;
  readonly keyLocation: string;
  readonly urlList: readonly string[];
}

export function indexNowKeyPath(key: string = INDEXNOW_KEY): string {
  return `/${key}.txt`;
}

export function indexNowBody(paths: readonly string[] = [...indexedPages(), LLMS_PATH]): IndexNowBody {
  return {
    host: new URL(SITE.origin).host,
    key: INDEXNOW_KEY,
    keyLocation: absolute(indexNowKeyPath()),
    urlList: paths.map(absolute),
  };
}
