import { flashEdge } from './ghost-material.ts';
import { moonEdge } from './moon-edge.ts';
import { SHADOW_BODY, shadowRim } from './shadow-shade.ts';

export const CHARACTER = {
  hoverBoost: 0.5,
  hoverPower: 3,
  glowBoost: 2.4,
  strikeTint: 0.53,
  metalFrom: 0.5,
  matteRoughness: 0.86,
  heroAnisotropy: 16,
  specularVariance: 0.16,
  specularLimit: 0.12,
  rimPower: 3.6,
  rimAlbedoMix: 0.56,
  featherFrom: 0.2,
  featherTo: 0.8,
  rankEdgeFrom: 0.64,
  rankEdgeTo: 0.78,
} as const;

export const EMISSIVE_MAP: string = '#include <emissivemap_fragment>';

export const CHARACTER_SHADE: string = [
  EMISSIVE_MAP,
  'float edgeFacing = clamp( 1.0 - dot( normal, normalize( vViewPosition ) ), 0.0, 1.0 );',
  ...SHADOW_BODY,
  `vec3 rimTint = mix( vec3( 1.0 ), diffuseColor.rgb, ${CHARACTER.rimAlbedoMix.toFixed(2)} );`,
  `totalEmissiveRadiance += rimTint * ${moonEdge('normal', 'edgeFacing')} * (1.0 - uWakeLamps);`,
  `totalEmissiveRadiance += ${flashEdge('edgeFacing', 'diffuseColor.rgb')} + uRim * rimTint * pow( edgeFacing, ${CHARACTER.rimPower.toFixed(2)} ) * (1.0 - uWakeLamps) + uHover * pow( edgeFacing, ${CHARACTER.hoverPower.toFixed(2)} ) + ${shadowRim('edgeFacing')} + uRankRim * smoothstep( ${CHARACTER.rankEdgeFrom.toFixed(2)}, ${CHARACTER.rankEdgeTo.toFixed(2)}, edgeFacing );`,
].join('\n');

export const CHARACTER_FEATHER: string = `diffuseColor.a = smoothstep( ${CHARACTER.featherFrom.toFixed(2)}, ${CHARACTER.featherTo.toFixed(2)}, diffuseColor.a );\nif ( diffuseColor.a <= 0.0 ) discard;`;
