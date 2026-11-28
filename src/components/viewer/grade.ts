import { Effect } from "postprocessing";
import { Uniform } from "three";

/**
 * La exposición del 3D rápido, antes de la curva de tonos: cuánto se aclara
 * la imagen entera. Va como un efecto aparte (se funde en el mismo pase que
 * el resto, no cuesta un dibujo más) y no en `gl.toneMappingExposure`, que
 * comparte el modo foto con su propia curva.
 */
export class ExposureEffect extends Effect {
  constructor(exposure = 1) {
    super(
      "ExposureEffect",
      /* glsl */ `
uniform float exposure;
void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
  outputColor = vec4(inputColor.rgb * exposure, inputColor.a);
}`,
      { uniforms: new Map([["exposure", new Uniform(exposure)]]) },
    );
  }
  get exposure(): number {
    return this.uniforms.get("exposure")!.value as number;
  }
  set exposure(value: number) {
    this.uniforms.get("exposure")!.value = value;
  }
}
