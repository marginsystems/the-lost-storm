import { filledShader } from './glsl.ts';

export const WAKE_GROUND_LOOK = {
  at: { x: 27.1, z: -8.8 },
  clearing: { x: 1.65, z: 1.2, across: 0.065, down: 0.11, from: 0.33, to: 1.12, fray: 0.48 },
  noise: { fine: 1.7, frag: 0.9, fragShift: 31, broad: 0.36, broadShift: 7.5 },
  slab: { across: 0.4, along: 0.2, gain: 0.72, grey: 0.8, flatFrom: 0.86, flatGain: 9, calm: 3, dark: 0.8, light: 1.15 },
  way: { half: 1.1, soft: 0.35, sway: 0.8, ragged: 1.3, grain: 0.25, endFrom: 4, endTo: 8, endFray: 3, strewn: 0.42, strewnFrom: 0.45, strewnTo: 0.8, bite: 1.5, blend: 0.35, seam: 0.55 },
  shard: { metres: 1.15, from: 0.42, to: 0.6, gain: 0.75, high: 0.3 },
  earth: { gain: 0.75, mud: 0.8, wet: 0.6, fine: 0.7, frag: 0.7, wetFrom: 0.3, wetTo: 0.67 },
  light: { base: 0.95, relief: 2.6, least: 0.1 },
  pool: { right: 0.75, down: 1.9, wide: 4.2, deep: 1.9, sideRight: -3.9, sideDown: 4.4, sideWide: 1.3, sideDeep: 0.6, gain: 0.8, frag: 0.62, fine: 0.5, wild: 0.3, wildFrom: 0.62, stand: 0.33, silt: 0.07, shift: 0.02, edge: 0.09, rim: 0.25, rimDark: 0.55, bed: 0.25, shallow: 0.55, deepAt: 0.3 },
  sky: { mirror: 0.6, height: 8, scale: 0.5, drift: 0.035, from: 0.33, to: 0.73, sheen: 0.03, ripple: 0.05, rippleCell: 5, rippleRate: 0.6 },
  arch: { pillar: 1.24, half: 0.2, crown: 0.09, haunch: 0.84, spring: 1.54, gapFrom: 0.4, gapTo: 1.1, stump: 2.05, soft: 0.03, course: 0.2, joint: 0.09, mortar: 0.5, dim: 0.7, bright: 1.25 },
} as const;

const HEAD: string = `
uniform sampler2D uWakeStone;
uniform sampler2D uWakeStoneBump;
uniform sampler2D uWakeEarth;
uniform vec2 uWakeMetres;
uniform vec2 uWakeWay;
uniform vec2 uWakeSun;
uniform float uWakeTime;
float wakeBand( float at, float from ) {
  return smoothstep( from - $arch.soft$, from + $arch.soft$, at );
}
float wakeArch( vec2 at ) {
  float pillar = ( 1.0 - wakeBand( abs( abs( at.x ) - $arch.pillar$ ), $arch.half$ ) ) * ( 1.0 - wakeBand( at.y, $arch.spring$ ) );
  vec2 above = at - vec2( 0.0, $arch.spring$ );
  float block = ( floor( above.y / $arch.course$ ) + 0.5 ) * $arch.course$;
  float back = max( 1.0 - wakeBand( length( above ), $arch.pillar$ + $arch.crown$ ), wakeBand( abs( above.x ), $arch.haunch$ ) * ( 1.0 - wakeBand( length( vec2( above.x, block ) ), $arch.pillar$ + $arch.half$ ) ) );
  float ring = wakeBand( length( above ), $arch.pillar$ - $arch.half$ ) * back * step( 0.0, above.y );
  float gap = wakeBand( at.x, $arch.gapFrom$ ) * ( 1.0 - wakeBand( at.x, $arch.gapTo$ ) * ( 1.0 - wakeBand( at.y, $arch.stump$ ) ) );
  return max( pillar, ring * ( 1.0 - gap ) );
}
vec3 wakeMasonry( vec2 at ) {
  float course = at.y / $arch.course$;
  float inside = abs( fract( course ) - 0.5 );
  float tone = mix( $arch.dim$, $arch.bright$, voidNoise( vec2( floor( course ) * 7.3, at.x > 0.0 ? 5.5 : 1.5 ) ) );
  return vec3( 0.12, 0.132, 0.15 ) * tone * ( 1.0 + $arch.mortar$ * smoothstep( 0.5 - $arch.joint$, 0.5, inside ) );
}
float wakeLuma( vec3 tone ) {
  return dot( tone, vec3( 0.3, 0.59, 0.11 ) );
}
float wakeLit( vec3 bump ) {
  return max( $light.least$, $light.base$ + $light.relief$ * dot( bump.xy * 2.0 - 1.0, uWakeSun ) );
}
float wakePlace( vec2 seen, vec2 from, vec2 size ) {
  return 1.0 - length( ( seen - from ) / size );
}
vec3 wakeSky( vec2 at ) {
  float cloud = smoothstep( $sky.from$, $sky.to$, voidFbm( at * $sky.scale$ + vec2( uWakeTime * $sky.drift$, 3.0 ) ) );
  return mix( vec3( 0.03, 0.043, 0.065 ), vec3( 0.36, 0.43, 0.52 ), cloud );
}
vec3 wakeGround( vec2 fromArch, vec3 point ) {
  vec2 at = vec2( dot( fromArch, vec2( uWakeWay.y, - uWakeWay.x ) ), dot( fromArch, uWakeWay ) );
  vec2 spot = fromArch + vec2( $at.x$, $at.z$ );
  float fine = voidNoise( spot * $noise.fine$ );
  float frag = voidNoise( spot * $noise.frag$ + $noise.fragShift$ );
  float broad = voidNoise( spot * $noise.broad$ + $noise.broadShift$ );
  float wet = smoothstep( $earth.wetFrom$, $earth.wetTo$, broad );

  vec2 slabUv = vec2( at.x + $slab.across$, - at.y - $slab.along$ ) / uWakeMetres.x;
  vec3 slab = texture2D( uWakeStone, slabUv ).rgb;
  vec3 slabBump = texture2D( uWakeStoneBump, slabUv ).xyz;
  float slabHigh = clamp( ( slabBump.z - $slab.flatFrom$ ) * $slab.flatGain$, 0.0, 1.0 ) * 0.65 + clamp( wakeLuma( slab ) * 5.0, 0.0, 1.0 ) * 0.35;
  float aside = abs( at.x + ( broad - 0.5 ) * $way.sway$ ) + ( frag - 0.5 ) * $way.ragged$ + ( fine - 0.5 ) * $way.grain$;
  float way = ( 1.0 - smoothstep( $way.half$ - $way.soft$, $way.half$ + $way.soft$, aside ) ) * ( 1.0 - smoothstep( $way.endFrom$, $way.endTo$, at.y + ( broad - 0.5 ) * $way.endFray$ ) );
  way = max( way, $way.strewn$ * smoothstep( $way.strewnFrom$, $way.strewnTo$, broad ) );
  float paved = clamp( ( way * ( 1.0 + $way.bite$ ) - ( 1.0 - slabHigh ) * $way.bite$ - 0.02 ) / $way.blend$, 0.0, 1.0 );
  vec3 stone = mix( slab, vec3( wakeLuma( slab ) ), $slab.grey$ ) * vec3( 0.84, 0.98, 1.2 ) * $slab.gain$ * wakeLit( slabBump ) * mix( $slab.dark$, $slab.light$, broad );

  vec2 shardUv = vec2( at.x, - at.y ) / $shard.metres$;
  vec3 shardBump = texture2D( uWakeStoneBump, shardUv ).xyz;
  float shardHigh = clamp( ( shardBump.z - $slab.flatFrom$ ) * $slab.flatGain$, 0.0, 1.0 );
  float shards = smoothstep( $shard.from$, $shard.to$, frag * 0.6 + fine * 0.4 + ( shardHigh - 0.5 ) * $shard.high$ );
  vec3 mud = texture2D( uWakeEarth, vec2( spot.x, - spot.y ) / uWakeMetres.y ).rgb * $earth.mud$;
  vec3 earth = mix( mud, vec3( wakeLuma( texture2D( uWakeStone, shardUv ).rgb ) * wakeLit( shardBump ) * $shard.gain$ ), shards );
  earth *= vec3( 0.84, 0.98, 1.2 ) * $earth.gain$ * ( 0.8 + ( fine - 0.5 ) * $earth.fine$ + ( frag - 0.5 ) * $earth.frag$ ) * mix( 1.0, $earth.wet$, wet );
  earth += vec3( 0.008, 0.01, 0.014 );
  vec3 ground = mix( earth * ( 1.0 - $way.seam$ * way * ( 1.0 - paved ) ), stone, paved );

  vec2 seen = vec2( fromArch.x - fromArch.y, fromArch.x + fromArch.y ) * 0.70710678;
  float place = max( wakePlace( seen, vec2( $pool.right$, $pool.down$ ), vec2( $pool.wide$, $pool.deep$ ) ), wakePlace( seen, vec2( $pool.sideRight$, $pool.sideDown$ ), vec2( $pool.sideWide$, $pool.sideDeep$ ) ) );
  float calmHigh = clamp( ( texture2D( uWakeStoneBump, slabUv, $slab.calm$ ).z - $slab.flatFrom$ ) * $slab.flatGain$, 0.0, 1.0 );
  float calmPaved = clamp( ( way * ( 1.0 + $way.bite$ ) - ( 1.0 - calmHigh ) * $way.bite$ - 0.02 ) / $way.blend$, 0.0, 1.0 );
  float stands = calmPaved * calmHigh * $pool.stand$ + ( 1.0 - calmPaved ) * $pool.silt$;
  float level = clamp( place, -0.5, 0.4 ) * $pool.gain$ + ( frag - 0.5 ) * $pool.frag$ + ( fine - 0.5 ) * $pool.fine$ + ( broad - $pool.wildFrom$ ) * $pool.wild$ - stands + $pool.shift$;
  float pool = smoothstep( 0.0, $pool.edge$, level );
  ground *= mix( 1.0, $pool.rimDark$, smoothstep( - $pool.rim$, 0.0, level ) );
  if ( pool > 0.0 ) {
    vec3 eye = normalize( point - cameraPosition );
    float reach = at.y / max( - dot( eye.xz, uWakeWay ), 0.05 );
    vec2 met = fromArch + eye.xz * reach;
    float ripple = ( voidNoise( spot * $sky.rippleCell$ + uWakeTime * $sky.rippleRate$ ) - 0.5 ) * $sky.ripple$;
    vec2 archAt = vec2( dot( met, vec2( uWakeWay.y, - uWakeWay.x ) ) + ripple, - eye.y * reach + ripple );
    float arch = at.y > 0.0 ? wakeArch( archAt ) : 0.0;
    float mirror = $sky.mirror$ * mix( $pool.shallow$, 1.0, smoothstep( 0.0, $pool.deepAt$, level ) );
    ground = mix( ground, ground * $pool.bed$ + mix( wakeSky( spot + eye.xz * $sky.height$ + ripple ), wakeMasonry( archAt ), arch ) * mirror, pool );
  }
  return ground + vec3( 0.36, 0.43, 0.52 ) * $sky.sheen$ * 0.5 * ( 1.0 - pool ) * paved * ( 0.4 + 0.6 * wet );
}
`;

const COVER: string = `
  if (uWakeLightAt.z > 0.0 && uWakeMetres.x > 0.0) {
    vec2 fromArch = vWorld.xz - uWakeLightAt.xy;
    vec2 threshold = fromArch - vec2($clearing.x$, $clearing.z$);
    vec2 clearingAxes = vec2(threshold.x - threshold.y, threshold.x + threshold.y) * vec2($clearing.across$, $clearing.down$);
    float bare = (1.0 - smoothstep($clearing.from$, $clearing.to$, length(clearingAxes) + (warp - 0.5) * $clearing.fray$)) * uWakeLightAt.z;
    if (bare > 0.0) color = mix(color, wakeGround(fromArch, vWorld), bare);
  }
`;

export const WAKE_GROUND_HEAD: string = filledShader(HEAD, WAKE_GROUND_LOOK);
export const WAKE_GROUND_COVER: string = filledShader(COVER, WAKE_GROUND_LOOK);
