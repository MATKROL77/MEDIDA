/**
 * Horneado de oclusión ambiental para las superficies de un ambiente (las
 * paredes y el piso): para cada texel se tiran rayos al hemisferio y se cuenta
 * cuánto del cielo tapan las cajas de alrededor (el mueble, la otra pared, el
 * piso, el techo). Es la luz horneada de un rincón: el oscurecido suave donde
 * la pared se junta con el piso, el halo detrás de un placard, la sombra de
 * contacto de una maceta.
 *
 * No usa la placa de video: corre en el procesador, de a pedazos (`bakeSteps`
 * es un generador que se corta por filas), así ningún cuadro se pasa de unos
 * pocos milisegundos. El resultado es un mapa chico (8 a 12 texels por metro)
 * que el 3D usa como `aoMap`: solo apaga la luz de relleno, no la del sol.
 *
 * Todo en metros. Las cajas van alineadas a los ejes.
 */

export type Vec3 = readonly [number, number, number];
export type AABB = { min: Vec3; max: Vec3 };

/** una superficie plana: punto = origen + s·u + t·v, con s y t de 0 a 1 */
export type BakeSurface = {
  origin: Vec3;
  u: Vec3;
  v: Vec3;
  /** hacia dónde mira (hacia el ambiente), de largo 1 */
  normal: Vec3;
  /** texels a lo largo de u y de v */
  res: [number, number];
};

export type BakeOptions = {
  /** rayos por texel (se reparten con una secuencia de Hammersley girada en cada texel) */
  rays?: number;
  /** hasta dónde cuenta un obstáculo (m): más lejos no oscurece */
  distance?: number;
  /** cuánto oscurece lo tapado del todo (0 a 1) */
  strength?: number;
};

const DEFAULTS = { rays: 40, distance: 1.1, strength: 0.9 };

/** distancia a la que el rayo entra en la caja (o Infinity) */
function hit(o: Vec3, d: Vec3, b: AABB, far: number): number {
  let t0 = 0;
  let t1 = far;
  for (let k = 0; k < 3; k++) {
    const dk = d[k];
    if (Math.abs(dk) < 1e-9) {
      if (o[k] < b.min[k] || o[k] > b.max[k]) return Infinity;
      continue;
    }
    const inv = 1 / dk;
    let a = (b.min[k] - o[k]) * inv;
    let c = (b.max[k] - o[k]) * inv;
    if (a > c) [a, c] = [c, a];
    if (a > t0) t0 = a;
    if (c < t1) t1 = c;
    if (t0 > t1) return Infinity;
  }
  return t0;
}

/** la base ortonormal de una normal */
function basis(n: Vec3): [Vec3, Vec3] {
  const a: Vec3 = Math.abs(n[0]) > 0.9 ? [0, 1, 0] : [1, 0, 0];
  const t = norm(cross(a, n));
  return [t, cross(n, t)];
}
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a: Vec3): Vec3 => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

/** direcciones repartidas con peso del coseno (las de cerca de la normal cuentan más) */
function hemisphere(count: number): [number, number][] {
  const out: [number, number][] = [];
  for (let i = 0; i < count; i++) {
    // Hammersley: i/n y el inverso de sus bits
    let bits = i;
    bits = ((bits << 16) | (bits >>> 16)) >>> 0;
    bits = (((bits & 0x55555555) << 1) | ((bits & 0xaaaaaaaa) >>> 1)) >>> 0;
    bits = (((bits & 0x33333333) << 2) | ((bits & 0xcccccccc) >>> 2)) >>> 0;
    bits = (((bits & 0x0f0f0f0f) << 4) | ((bits & 0xf0f0f0f0) >>> 4)) >>> 0;
    bits = (((bits & 0x00ff00ff) << 8) | ((bits & 0xff00ff00) >>> 8)) >>> 0;
    out.push([(i + 0.5) / count, bits / 4294967296]);
  }
  return out;
}

/**
 * El horneado de una superficie, de a filas. Cada `next()` hace una fila;
 * cuando termina, devuelve el mapa (1 = sin tapar, 0 = tapado del todo), con
 * un suavizado de 3×3 que se come el ruido de los pocos rayos.
 */
export function* bakeSteps(surface: BakeSurface, occluders: AABB[], options: BakeOptions = {}): Generator<number, Float32Array, void> {
  const { rays, distance, strength } = { ...DEFAULTS, ...options };
  const [nu, nv] = surface.res;
  const raw = new Float32Array(nu * nv);
  const n = surface.normal;
  const [tx, ty] = basis(n);
  const dirs = hemisphere(rays);
  // solo las cajas que pueden tapar algo de esta superficie: las que están delante y a su alcance
  const reach = (b: AABB) => {
    const lo = [0, 1, 2].map((k) => Math.min(surface.origin[k], surface.origin[k] + surface.u[k], surface.origin[k] + surface.v[k], surface.origin[k] + surface.u[k] + surface.v[k]));
    const hi = [0, 1, 2].map((k) => Math.max(surface.origin[k], surface.origin[k] + surface.u[k], surface.origin[k] + surface.v[k], surface.origin[k] + surface.u[k] + surface.v[k]));
    return [0, 1, 2].every((k) => b.min[k] < hi[k] + distance && b.max[k] > lo[k] - distance);
  };
  const near = occluders.filter(reach);
  const eps = 0.004;
  for (let j = 0; j < nv; j++) {
    for (let i = 0; i < nu; i++) {
      const s = (i + 0.5) / nu;
      const t = (j + 0.5) / nv;
      const o: Vec3 = [
        surface.origin[0] + surface.u[0] * s + surface.v[0] * t + n[0] * eps,
        surface.origin[1] + surface.u[1] * s + surface.v[1] * t + n[1] * eps,
        surface.origin[2] + surface.u[2] * s + surface.v[2] * t + n[2] * eps,
      ];
      // cada texel gira la secuencia: el ruido queda fino y el suavizado lo borra
      const turn = ((i * 0.7548776662 + j * 0.5698402909) % 1) * 2 * Math.PI;
      let occ = 0;
      for (const [a, b] of dirs) {
        const r = Math.sqrt(a);
        const phi = 2 * Math.PI * b + turn;
        const x = r * Math.cos(phi);
        const y = r * Math.sin(phi);
        const z = Math.sqrt(Math.max(0, 1 - a));
        const d: Vec3 = [tx[0] * x + ty[0] * y + n[0] * z, tx[1] * x + ty[1] * y + n[1] * z, tx[2] * x + ty[2] * y + n[2] * z];
        let best = Infinity;
        for (const box of near) {
          const h = hit(o, d, box, distance);
          if (h < best) best = h;
        }
        // lo cercano tapa del todo; lo que está en el borde del alcance, casi nada
        if (best < distance) {
          const f = best / distance;
          occ += 1 - f * f;
        }
      }
      raw[j * nu + i] = 1 - strength * (occ / dirs.length);
    }
    yield (j + 1) / nv;
  }
  // suavizado 3×3
  const out = new Float32Array(nu * nv);
  for (let j = 0; j < nv; j++)
    for (let i = 0; i < nu; i++) {
      let sum = 0;
      let w = 0;
      for (let dj = -1; dj <= 1; dj++)
        for (let di = -1; di <= 1; di++) {
          const x = i + di;
          const y = j + dj;
          if (x < 0 || y < 0 || x >= nu || y >= nv) continue;
          const k = di === 0 && dj === 0 ? 4 : di === 0 || dj === 0 ? 2 : 1;
          sum += raw[y * nu + x] * k;
          w += k;
        }
      out[j * nu + i] = sum / w;
    }
  return out;
}

/** el horneado entero de una vez (para las pruebas y para lo chico) */
export function bake(surface: BakeSurface, occluders: AABB[], options?: BakeOptions): Float32Array {
  const g = bakeSteps(surface, occluders, options);
  for (;;) {
    const r = g.next();
    if (r.done) return r.value;
  }
}

/** los texels de una superficie según su medida y la densidad pedida (texels por metro), con topes */
export function resolution(lengthU: number, lengthV: number, perMeter: number, max = 160): [number, number] {
  const clamp = (v: number) => Math.max(8, Math.min(max, Math.round(v * perMeter)));
  return [clamp(lengthU), clamp(lengthV)];
}

/** pasa un mapa de 0 a 1 a bytes de un canal (lo que se sube como textura) */
export function toBytes(map: Float32Array): Uint8Array {
  const out = new Uint8Array(map.length * 4);
  for (let i = 0; i < map.length; i++) {
    const v = Math.max(0, Math.min(255, Math.round(map[i] * 255)));
    out[i * 4] = v;
    out[i * 4 + 1] = v;
    out[i * 4 + 2] = v;
    out[i * 4 + 3] = 255;
  }
  return out;
}
