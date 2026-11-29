# Qué hace cada nivel de calidad

El nivel de arranque depende de la placa de video (detect-gpu, con su base
servida desde `/gpu/`). Después sube o baja solo con el medidor de cuadros por
segundo, y `?calidad=alta|media|baja` lo fija a mano. Los valores están en
`packages/render-kit/src/quality.ts`.

Regla del plan: si una técnica deja un nivel por debajo de lo que tiene que
dar, se apaga en ese nivel y sigue en los otros. No se borra.

## Imagen en movimiento

| Técnica | alta | media | baja |
| --- | --- | --- | --- |
| Densidad de píxeles máxima | 2 | 1,5 | 1 |
| Baja de resolución mientras arrastrás la cámara | no | sí | sí |
| Mapa de sombras de la luz principal | 2048 | 1024 | 1024 |
| Sombras suaves (PCSS) | sí | sí | sí |
| Oclusión ambiental (N8AO) | completa | "low", 16 muestras, media resolución | no (sí en el ambiente armado) |
| Suavizado de bordes | MSAA ×2 | SMAA | SMAA |
| Resplandor (Bloom) de LED y brillos | sí | sí | sí |
| Curva de tonos | neutra | neutra | neutra |
| Texturas | KTX2 (Basis) con mipmaps; WebP si el equipo no transcodifica | igual | igual |
| Vidrio | Fresnel | Fresnel | Fresnel |

## Ambientes y decoración

| Técnica | alta | media | baja |
| --- | --- | --- | --- |
| Decoración del mueble (`decorDensity`) | 100 % | 70 % | 40 % |
| Objetos del ambiente armado (de 4, por importancia) | 4 | 3 | 2 |
| Modelos 3D: nivel de detalle | LOD1 primero, LOD0 después | igual | solo LOD1 |
| Planta del ambiente | completa; liviana desde 7 m | igual | liviana |
| Oclusión horneada en paredes y piso (procesador, de a 4 ms) | sí | sí | sí |

## Al quedar quieto (refinado)

| Técnica | alta | media | baja |
| --- | --- | --- | --- |
| Refinado automático | trazado de rayos, 220 pasadas (90 en teléfono), aparece con fundido desde el 60 % | 16 cuadros promediados con la cámara corrida una fracción de píxel (8 en teléfono) | no |
| Se corta con | un toque, la rueda, una tecla, un cambio de cámara, escena o tamaño | igual | — |
| Botón "Realismo" | trazado a pedido, en cualquier nivel | igual | igual |

`?refino=0` lo apaga, `?refino=N` fija las pasadas y `?refino=trazaN` fuerza el
trazado en cualquier nivel.

## En todos los niveles

- Dibujo en tandas: un `BatchedMesh` por material. `?tandas=0` vuelve a una
  malla por pieza.
- Se precompilan todos los sombreadores antes de mostrar el 3D, y una compuerta
  evita dibujar los que se compilan a medias, si existe
  `KHR_parallel_shader_compile`.
- En los ratos libres se precargan las texturas de las otras terminaciones.
- Mientras carga se ve la foto del producto, que pasa al 3D con un fundido de
  300 ms.
- Con fondo liso, la foto del piso se baja después de que el mueble se ve.
- La escena se duerme cuando nada cambia: no dibuja cuadros.
