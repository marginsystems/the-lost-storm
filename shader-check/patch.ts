import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
const [from, to] = process.argv.slice(2) as [string, string];
let done = 0;
for (const folder of ['models/characters', 'models/wear', 'models/monsters']) {
  let names: string[] = [];
  try { names = (readdirSync(join(from, folder), { recursive: true }) as string[]).filter((name) => name.endsWith('.glb')); } catch { continue; }
  for (const name of names) {
    const file = readFileSync(join(from, folder, name));
    const size = file.readUInt32LE(12);
    const json = JSON.parse(file.subarray(20, 20 + size).toString('utf8'));
    for (const [index, material] of (json.materials ?? []).entries()) {
      material.extensions = { ...material.extensions, KHR_materials_specular: { specularFactor: 0.5 } };
      material.doubleSided = true;
      if (index === 1) material.alphaMode = 'BLEND';
    }
    json.extensionsUsed = [...new Set([...(json.extensionsUsed ?? []), 'KHR_materials_specular'])];
    let text = Buffer.from(JSON.stringify(json));
    if (text.length % 4 !== 0) text = Buffer.concat([text, Buffer.alloc(4 - (text.length % 4), 32)]);
    const head = Buffer.from(file.subarray(0, 20));
    head.writeUInt32LE(text.length, 12);
    const rest = file.subarray(20 + size);
    head.writeUInt32LE(20 + text.length + rest.length, 8);
    const out = join(to, folder, name);
    mkdirSync(dirname(out), { recursive: true });
    writeFileSync(out, Buffer.concat([head, text, rest]));
    done += 1;
  }
}
console.log(`gave ${done} models the specular setting of the live bodies`);
