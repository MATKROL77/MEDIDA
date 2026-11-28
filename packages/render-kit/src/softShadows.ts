/**
 * Sombras de borde suave (PCSS) sin recompilar nada.
 *
 * Es el mismo sombreado que `<SoftShadows>` de drei (MIT, © react-spring /
 * pmndrs; integración de @N8Programs): busca los bloqueadores con un disco de
 * Vogel y abre la penumbra con la distancia, como bajo un softbox grande.
 *
 * La diferencia es cuándo y cómo se instala. El componente de drei, al
 * montarse, libera todos los materiales de la escena, vacía la lista de
 * programas del renderer (`info.programs.length = 0`) y recompila la escena
 * contra la pantalla. Eso compila variantes que no se usan (con post-procesado
 * la escena se dibuja en una textura de color lineal, no en la pantalla) y deja
 * la lista de programas de three desincronizada: al liberarse un programa que
 * ya no está en la lista, three saca otro (el último), y el próximo material
 * que lo necesita lo vuelve a compilar en el cuadro en que aparece. Era uno de
 * los tirones de "la primera vez que abro la pestaña Interior".
 *
 * Acá el pedazo de shader se reemplaza una sola vez, antes de que el lienzo
 * compile nada (`installSoftShadows()` en el primer render del visor), y no se
 * toca más: todo programa nace ya con las sombras suaves.
 */

import * as THREE from "three";

export type SoftShadowOptions = { focus?: number; size?: number; samples?: number };

const MARK = "// umbral:pcss";
let installed: string | null = null;

const pcss = ({ focus = 0, size = 25, samples = 10 }: SoftShadowOptions, packedDepth: boolean) => {
  const depthSample = packedDepth ? 'unpackRGBAToDepth( texture2D( shadowMap, uv + offset ) )' : 'texture2D( shadowMap, uv + offset ).r';
  return `
#define PENUMBRA_FILTER_SIZE float(${size})
#define RGB_NOISE_FUNCTION(uv) (randRGB(uv))
vec3 randRGB(vec2 uv) {
  return vec3(
    fract(sin(dot(uv, vec2(12.75613, 38.12123))) * 13234.76575),
    fract(sin(dot(uv, vec2(19.45531, 58.46547))) * 43678.23431),
    fract(sin(dot(uv, vec2(23.67817, 78.23121))) * 93567.23423)
  );
}

vec3 lowPassRandRGB(vec2 uv) {
  // 3x3 convolution (average)
  // can be implemented as separable with an extra buffer for a total of 6 samples instead of 9
  vec3 result = vec3(0);
  result += RGB_NOISE_FUNCTION(uv + vec2(-1.0, -1.0));
  result += RGB_NOISE_FUNCTION(uv + vec2(-1.0,  0.0));
  result += RGB_NOISE_FUNCTION(uv + vec2(-1.0, +1.0));
  result += RGB_NOISE_FUNCTION(uv + vec2( 0.0, -1.0));
  result += RGB_NOISE_FUNCTION(uv + vec2( 0.0,  0.0));
  result += RGB_NOISE_FUNCTION(uv + vec2( 0.0, +1.0));
  result += RGB_NOISE_FUNCTION(uv + vec2(+1.0, -1.0));
  result += RGB_NOISE_FUNCTION(uv + vec2(+1.0,  0.0));
  result += RGB_NOISE_FUNCTION(uv + vec2(+1.0, +1.0));
  result *= 0.111111111; // 1.0 / 9.0
  return result;
}
vec3 highPassRandRGB(vec2 uv) {
  // by subtracting the low-pass signal from the original signal, we're being left with the high-pass signal
  // hp(x) = x - lp(x)
  return RGB_NOISE_FUNCTION(uv) - lowPassRandRGB(uv) + 0.5;
}


vec2 pcssVogelDiskSample(int sampleIndex, int sampleCount, float angle) {
  const float goldenAngle = 2.399963f; // radians
  float r = sqrt(float(sampleIndex) + 0.5f) / sqrt(float(sampleCount));
  float theta = float(sampleIndex) * goldenAngle + angle;
  float sine = sin(theta);
  float cosine = cos(theta);
  return vec2(cosine, sine) * r;
}
float penumbraSize( const in float zReceiver, const in float zBlocker ) { // Parallel plane estimation
  return (zReceiver - zBlocker) / zBlocker;
}
float findBlocker(sampler2D shadowMap, vec2 uv, float compare, float angle) {
  float texelSize = 1.0 / float(textureSize(shadowMap, 0).x);
  float blockerDepthSum = float(${focus});
  float blockers = 0.0;

  int j = 0;
  vec2 offset = vec2(0.);
  float depth = 0.;

  #pragma unroll_loop_start
  for(int i = 0; i < ${samples}; i ++) {
    offset = (pcssVogelDiskSample(j, ${samples}, angle) * texelSize) * 2.0 * PENUMBRA_FILTER_SIZE;
    depth = ${depthSample};
    if (depth < compare) {
      blockerDepthSum += depth;
      blockers++;
    }
    j++;
  }
  #pragma unroll_loop_end

  if (blockers > 0.0) {
    return blockerDepthSum / blockers;
  }
  return -1.0;
}

        
float vogelFilter(sampler2D shadowMap, vec2 uv, float zReceiver, float filterRadius, float angle) {
  float texelSize = 1.0 / float(textureSize(shadowMap, 0).x);
  float shadow = 0.0f;
  int j = 0;
  vec2 vogelSample = vec2(0.0);
  vec2 offset = vec2(0.0);
  #pragma unroll_loop_start
  for (int i = 0; i < ${samples}; i++) {
    vogelSample = pcssVogelDiskSample(j, ${samples}, angle) * texelSize;
    offset = vogelSample * (1.0 + filterRadius * float(${size}));
    shadow += step( zReceiver, ${depthSample} );
    j++;
  }
  #pragma unroll_loop_end
  return shadow * 1.0 / ${samples}.0;
}

float PCSS (sampler2D shadowMap, vec4 coords) {
  vec2 uv = coords.xy;
  float zReceiver = coords.z; // Assumed to be eye-space z in this code
  float angle = highPassRandRGB(gl_FragCoord.xy).r * PI2;
  float avgBlockerDepth = findBlocker(shadowMap, uv, zReceiver, angle);
  if (avgBlockerDepth == -1.0) {
    return 1.0;
  }
  float penumbraRatio = penumbraSize(zReceiver, avgBlockerDepth);
  return vogelFilter(shadowMap, uv, zReceiver, 1.25 * penumbraRatio, angle);
}`;
};

/**
 * Reemplaza el sombreado de sombras de three por el suave. Una sola vez por
 * página (los valores de la primera llamada quedan); devuelve false si la
 * versión de three no tiene el punto donde se engancha (las sombras quedan
 * como vienen).
 */
export function installSoftShadows(opts: SoftShadowOptions = {}): boolean {
  const key = JSON.stringify(opts);
  if (installed !== null) {
    if (installed !== key && typeof console !== "undefined") console.warn("[render-kit] las sombras suaves ya estaban instaladas con otros valores");
    return true;
  }
  const original = THREE.ShaderChunk.shadowmap_pars_fragment;
  if (original.includes(MARK)) {
    installed = key;
    return true;
  }
  // con sampler2DShadow (three más nuevo) la sombra suave pediría el mapa básico: no se toca
  if (original.includes("sampler2DShadow")) return false;
  const getShadowStart = original.lastIndexOf("float getShadow( sampler2D shadowMap");
  const frustumEnd = original.indexOf("if ( frustumTest ) {", getShadowStart) + "if ( frustumTest ) {".length;
  if (getShadowStart < 0 || frustumEnd < "if ( frustumTest ) {".length) return false;
  const hasIntensity = original.slice(getShadowStart, frustumEnd).includes("shadowIntensity");
  const pcssReturn = hasIntensity ? "return mix( 1.0, PCSS( shadowMap, shadowCoord ), shadowIntensity );" : "return PCSS( shadowMap, shadowCoord );";
  THREE.ShaderChunk.shadowmap_pars_fragment = (original.slice(0, frustumEnd) + "\n" + pcssReturn + original.slice(frustumEnd)).replace(
    "#ifdef USE_SHADOWMAP",
    "#ifdef USE_SHADOWMAP\n" + MARK + "\n" + pcss(opts, true),
  );
  installed = key;
  return true;
}
