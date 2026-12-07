import type { IndexNowBody } from './indexnow.ts';
import { INDEXNOW_ENDPOINT, indexNowBody } from './indexnow.ts';

const body: IndexNowBody = indexNowBody();
const keyFile: Response = await fetch(body.keyLocation);
const served: string = keyFile.ok ? (await keyFile.text()).trim() : '';
if (served !== body.key) {
  console.error(`${body.keyLocation} does not serve the IndexNow key yet (status ${keyFile.status}); deploy first`);
  process.exit(1);
}
const answer: Response = await fetch(INDEXNOW_ENDPOINT, { method: 'POST', headers: { 'Content-Type': 'application/json; charset=utf-8' }, body: JSON.stringify(body) });
console.log(`IndexNow answered ${answer.status} for ${body.urlList.length} addresses`);
process.exit(answer.ok ? 0 : 1);
