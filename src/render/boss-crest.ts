import { forgeMantle } from './boss-mantle.ts';
import type { MonsterDef } from '../../sim/content/types.ts';
import type { ActorView } from './actor-pose.ts';
import { Goldsmith, releaseInlay, type Inlay } from './inlay.ts';

type Design = NonNullable<MonsterDef['crest']>;
const BRONZE: string = '#80502b';
const NIGHT: string = '#262235';

export function forgeCrest({ form, metal, gem }: Design): Inlay {
  const g: Goldsmith = new Goldsmith();
  switch (form) {
    case 'bell':
      g.socket(BRONZE, 0, 0, 0, 0.23, 0.42, 0.57);
      g.socket(metal, 0, -0.3, 0, 0.42, 0.57, 0.13);
      g.socket(metal, 0, 0.24, 0, 0.26, 0.29, 0.07);
      g.gem(gem, 0, -0.43, 0, 0.15, 0.23);
      g.gem(gem, 0, 0.35, 0, 0.11, 0.17);
      break;
    case 'scales':
      g.bar(metal, 0, 0.16, 0, 1.56, 0.09, 0.12, 0.16);
      for (const s of [-1, 1]) {
        g.bar(BRONZE, s * 0.66, s * 0.1 - 0.07, 0, 0.04, 0.48, 0.04);
        g.socket(metal, s * 0.66, s * 0.1 - 0.31, 0, 0.29, 0.12, 0.13);
        g.gem(gem, s * 0.66, s * 0.1 - 0.41, 0, 0.09, 0.18);
      }
      g.gem(gem, 0, 0.19, 0, 0.14, 0.36);
      break;
    case 'snowflake':
    case 'sun':
      for (let i: number = 0; i < 12; i++) {
        const a: number = i * Math.PI / 6;
        const long: boolean = i % 2 === 0;
        g.gem(long ? gem : metal, -0.43 * Math.sin(a), 0.43 * Math.cos(a), 0, form === 'sun' ? 0.115 : 0.06, long ? 0.39 : 0.18, a);
      }
      if (form === 'sun') g.gem(BRONZE, 0, 0, 0, 0.41, 0.41);
      g.gem(gem, 0, 0, 0, 0.22, form === 'sun' ? 0.54 : 0.25);
      break;
    case 'candle':
    case 'pipes':
      for (let i: number = -2; i <= 2; i++) {
        const h: number = form === 'pipes' ? 0.9 - Math.abs(i) * 0.2 : 0.4 + (i % 2 === 0 ? 0.26 : 0);
        const x: number = i * 0.28;
        g.socket(form === 'pipes' ? BRONZE : metal, x, h / 2 - 0.39, 0, 0.095, 0.11, h);
        g.socket(metal, x, h - 0.39, 0, 0.15, 0.13, 0.08);
        if (form === 'candle') g.gem(gem, x, h - 0.2, 0, 0.08, 0.19, -0.15);
        else g.socket(gem, x, h - 0.34, 0, 0.09, 0.09, 0.03);
      }
      g.bar(metal, 0, -0.36, 0, 1.53, 0.12, 0.25);
      break;
    case 'keys':
      for (const s of [-1, 1]) {
        g.bar(metal, 0, 0, s * 0.06, 0.1, 1.39, 0.1, s * 0.8);
        g.gem(gem, -s * 0.47, 0.46, 0, 0.21, 0.22);
        for (const d of [0.28, 0.45]) g.bar(BRONZE, s * (d + 0.08), 0.08 - d, 0, 0.29, 0.09, 0.22, s * 0.8);
      }
      break;
    case 'anchor':
      g.bar(metal, 0, 0, 0, 0.14, 1.1, 0.15);
      g.bar(metal, 0, 0.23, 0, 0.83, 0.11, 0.12);
      for (const s of [-1, 1]) {
        g.bar(metal, s * 0.31, -0.36, 0, 0.75, 0.14, 0.15, s * 0.48);
        g.gem(gem, s * 0.6, -0.16, 0, 0.16, 0.32, s * -0.32);
      }
      g.gem(gem, 0, 0.53, 0, 0.2, 0.19);
      break;
    case 'quill':
      g.bar(metal, 0, 0, 0, 0.07, 1.68, 0.07, -0.58);
      for (let i: number = 0; i < 6; i++) {
        for (const s of [-1, 1]) g.gem(s > 0 ? metal : gem, 0.1 * i - 0.14 + s * 0.14, 0.15 * i - 0.17, 0, 0.094, 0.25, -0.62 - s * 0.72);
      }
      break;
    case 'bolt':
      for (const s of [-1, 1]) {
        g.gem(gem, s * 0.12, s * 0.29, 0, 0.2, 0.56, -0.62);
        g.gem(metal, s * 0.54, 0, 0, 0.08, 0.42, -0.62);
      }
      g.bar(metal, 0, 0, 0, 0.64, 0.12, 0.2);
      break;
    case 'nautilus':
      for (let i: number = 0; i < 21; i++) {
        const a: number = i * 0.48;
        const r: number = 0.07 + i * 0.031;
        g.gem(i % 3 === 0 ? gem : metal, r * Math.cos(a), r * Math.sin(a), -r * 0.3, 0.05 + r * 0.23, 0.1 + r * 0.26, a);
      }
      break;
    case 'mirror':
      for (const s of [-1, 1]) {
        g.gem(metal, s * 0.37, 0, 0, 0.37, 0.7, s * -0.22);
        g.gem(NIGHT, s * 0.37, 0, 0.12, 0.3, 0.54, s * -0.22);
        g.gem(gem, s * 0.37, 0, 0.32, 0.13, 0.34, s * -0.22);
      }
      break;
  }
  const mesh: Inlay = g.finish();
  mesh.material.emissive.set(gem);
  return mesh;
}

export function crowned(view: ActorView, design: Design, scale: number): ActorView {
  const crown: Inlay = forgeCrest(design);
  const height: number = view.height / scale;
  const size: number = Math.min(1.35, Math.max(0.82, view.height * 0.41)) / scale;
  const mantle: Inlay = forgeMantle(design);
  view.rig.root.add(crown, mantle);
  let age: number = 0;
  return {
    ...view,
    sync(dt, actor, options): void {
      view.sync(dt, actor, options);
      age += dt;
      const phase: number = options.reducePhysiqueMotion === true ? 0 : Math.sin(age * 2.5);
      mantle.position.y = height * 0.65 + phase * size * 0.05;
      mantle.scale.setScalar(size * 1.15 * Math.max(0, 1 - actor.deadTime * 2));
      mantle.rotation.y = phase * 0.08;
      mantle.material.emissiveIntensity = actor.busy ? 0.49 : 0.12;
      mantle.visible = actor.deadTime < 0.5;
      crown.position.y = height + size * (0.63 + phase * 0.09);
      crown.rotation.y = -view.rig.root.rotation.y + phase * 0.26;
      crown.rotation.z = phase * 0.11;
      crown.material.emissiveIntensity = actor.busy ? 0.53 : 0.17 + phase * 0.05;
      crown.scale.setScalar(size * 0.81 * Math.max(0, 1 - actor.deadTime * 2));
      crown.visible = actor.deadTime < 0.5;
    },
    dispose(): void {
      releaseInlay(mantle);
      releaseInlay(crown);
      view.dispose();
    },
  };
}
