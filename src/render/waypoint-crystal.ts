import { filledShader } from './glsl.ts';
import type { GlowEdit, ShaderText } from './place-carving.ts';

const CRYSTAL = {
  setting: {
    waist: 0.055,
    half: 0.023,
    climb: 0.62,
    wire: 0.011,
    roughness: 0.33,
    metalness: 0.84,
    least: 0.001,
    dim: 0.045,
    red: 0.74,
    green: 0.34,
    blue: 0.105,
    cut: 0.038,
  },
  facet: {
    dark: 0.25,
    light: 1.36,
    rim: 0.64,
    glint: 0.21,
    from: 0.72,
    to: 0.98,
    x: -0.8,
    y: 0.55,
    z: 0.28,
  },
} as const;

const SETTING: string = filledShader(`
vec3 shard = vCrystal;
float seat = abs( shard.y - $setting.waist$ );
float wire = abs( seat - $setting.climb$ * abs( abs( shard.x ) - abs( shard.z ) ) );
float edge = min( seat - $setting.half$, wire - $setting.wire$ );
float pixel = max( length( fwidth( shard ) ), $setting.least$ );
float fillet = 1.0 - smoothstep( -pixel, pixel, edge );
fillet *= 1.0 - smoothstep( $setting.cut$, $setting.cut$ * 2.0, pixel );
float face = clamp( dot( normal, normalize( vViewPosition ) ), 0.0, 1.0 );
float shine = 0.5 + 0.5 * dot( normal, normalize( vec3( $facet.x$, $facet.y$, $facet.z$ ) ) );
float border = ( 1.0 - face ) * ( 1.0 - face );
float spark = smoothstep( $facet.from$, $facet.to$, shine );
vec3 light = totalEmissiveRadiance;
float peak = max( max( light.r, light.g ), light.b );
vec3 pane = light * mix( $facet.dark$, $facet.light$, shine ) + vec3( peak * ( $facet.rim$ * border + $facet.glint$ * spark ) );
vec3 bronze = vec3( $setting.red$, $setting.green$, $setting.blue$ );
totalEmissiveRadiance = mix( pane, bronze * peak * $setting.dim$, fillet );
diffuseColor.rgb = mix( diffuseColor.rgb, bronze, fillet );
metalnessFactor = mix( metalnessFactor, $setting.metalness$, fillet );
roughnessFactor = mix( roughnessFactor, $setting.roughness$, fillet );
`, CRYSTAL);

const LOCAL: string = '#include <common>\nvarying vec3 vCrystal;';

export const SOCKETED_CRYSTAL: GlowEdit = {
  key: 'socketed-crystal',
  apply(shader: ShaderText): void {
    shader.vertexShader = shader.vertexShader.replace('#include <common>', LOCAL).replace('#include <begin_vertex>', '#include <begin_vertex>\nvCrystal = position;');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', LOCAL).replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n{${SETTING}}\n`);
  },
};
