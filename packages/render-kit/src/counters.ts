/**
 * Medición que no depende de la placa de video: draw calls y triángulos por
 * cuadro (todas las pasadas sumadas: sombras, oclusión, post-procesado),
 * geometrías, texturas y programas vivos, y cuántos se crearon desde que abrió
 * la página. Lo de "creados" sale de los contadores internos de three.js: cada
 * geometría, material y textura nueva toma el número siguiente; se lee
 * creando una de prueba (que no se sube a la placa) y descontando las de
 * prueba.
 */

import * as THREE from "three";

export type RenderCounters = {
  calls: number;
  triangles: number;
  geometries: number;
  textures: number;
  programs: number;
  geometriesCreated: number;
  materialsCreated: number;
  texturesCreated: number;
  programsCreated: number;
};

let probes = 0;
let maxProgram = -1;

/** lee los contadores; `frame` son los draw calls y triángulos del último cuadro completo */
export function readCounters(gl: THREE.WebGLRenderer, frame: { calls: number; triangles: number }): RenderCounters {
  const g = new THREE.BufferGeometry();
  const m = new THREE.Material();
  const t = new THREE.Texture();
  const id = (o: unknown) => (o as { id: number }).id;
  const created = { geometries: id(g) - probes, materials: id(m) - probes, textures: id(t) - probes };
  probes++;
  for (const p of (gl.info.programs ?? []) as unknown as { id: number }[]) maxProgram = Math.max(maxProgram, p.id);
  return {
    calls: frame.calls,
    triangles: frame.triangles,
    geometries: gl.info.memory.geometries,
    textures: gl.info.memory.textures,
    programs: gl.info.programs?.length ?? 0,
    geometriesCreated: created.geometries,
    materialsCreated: created.materials,
    texturesCreated: created.textures,
    // los programas también se numeran; el más alto visto alguna vez (+1) son los creados
    programsCreated: maxProgram + 1,
  };
}
