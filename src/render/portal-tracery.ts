import { filledShader } from './glsl.ts';

const TRACERY = {
  frame: {
    width: 0.032,
    wire: 0.009,
    rim: 0.76,
    point: 0.22,
    lancet: 0.36,
    inset: 0.39,
    sill: 0.46,
    taper: 0.4,
  },
  rose: {
    centre: 0.245,
    radius: 0.37,
    period: 0.3,
    petal: 0.48,
    eye: 0.225,
    teeth: 18,
    toothDepth: 0.054,
    toothSoft: 0.4,
  },
  brass: {
    red: 0.78,
    green: 0.36,
    blue: 0.115,
    glint: 0.36,
    bevel: 0.55,
    grainX: 3,
    grainY: 11,
    iron: 0.024,
    least: 0.001,
    fade: 0.085,
  },
} as const;

export const PORTAL_TRACERY: string = filledShader(`
float lancet( vec2 p, float width ) {
  return abs( length( vec2( abs( p.x ) + $frame.point$, max( p.y, 0.0 ) ) ) - width - $frame.point$ );
}
float clockRose( vec2 p, float time, float pixel ) {
  vec2 q = ( p - vec2( 0.0, $rose.centre$ ) ) / $rose.radius$;
  float radial = length( q );
  float phase = time * $rose.period$;
  vec2 axis = vec2( cos( phase ), sin( phase ) );
  vec2 fold = abs( vec2( dot( q, axis ), dot( q, vec2( -axis.y, axis.x ) ) ) );
  float toward = max( fold.x, dot( fold, vec2( 0.5, 0.8660254 ) ) );
  float fromEye = sqrt( max( dot( q, q ) + $rose.petal$ * $rose.petal$ - 2.0 * $rose.petal$ * toward, 0.0 ) );
  float flower = min( abs( fromEye - $rose.eye$ ), abs( radial - $rose.eye$ ) );
  float fine = 1.0 - smoothstep( $frame.width$, $brass.fade$, pixel );
  float angle = atan( q.y, q.x == 0.0 ? $brass.least$ : q.x ) + phase;
  float tooth = smoothstep( -$rose.toothSoft$, $rose.toothSoft$, cos( angle * $rose.teeth$ ) );
  float wheel = abs( radial - 1.0 + $rose.toothDepth$ * ( 1.0 - tooth * fine ) );
  return min( wheel, flower ) * $rose.radius$;
}
vec3 tracery( vec3 veil, vec3 core, vec2 p, float time ) {
  vec2 footprint = fwidth( p );
  float pixel = max( max( footprint.x, footprint.y ), $brass.least$ );
  float frame = lancet( p, $frame.rim$ );
  float pair = lancet( vec2( abs( p.x ) - $frame.inset$, p.y + $frame.sill$ ), $frame.lancet$ );
  pair += max( -p.y - $frame.sill$, 0.0 ) * $frame.taper$;
  float dist = min( min( frame, pair ), clockRose( p, time, pixel ) );
  float iron = 1.0 - smoothstep( $frame.width$ - pixel, $frame.width$ + pixel, dist );
  float wire = 1.0 - smoothstep( $frame.wire$ - pixel, $frame.wire$ + pixel, dist );
  float patina = $brass.glint$ + $brass.bevel$ * smoothstep( -1.0, 1.0, sin( p.y * $brass.grainY$ + p.x * $brass.grainX$ ) );
  vec3 brass = vec3( $brass.red$, $brass.green$, $brass.blue$ ) * patina;
  vec3 inlay = mix( veil, core * $brass.iron$, iron ) + brass * wire;
  return mix( inlay, veil, smoothstep( $frame.width$, $brass.fade$, pixel ) );
}
`, TRACERY);
