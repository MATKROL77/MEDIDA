# Fase 2 — materiales y texturas

Medido en este contenedor: Chromium sin placa de video (SwiftShader). Los
cuadros por segundo no valen acá; sí los bytes, la memoria de texturas, los
programas y las capturas. Scripts en `/home/user/cap-f2mat` (fuera del repo).

## Texturas en KTX2

Todas las texturas de `public/tex/` están en KTX2 (Basis Universal, ETC1S, con
mipmaps hechos al codificar), con el WebP de respaldo. Las arma
`npm run textures -- --solo-ktx2` (ver `scripts/textures.mjs`).

- Se probó UASTC para los relieves (más fiel: 37 dB de PSNR contra 33 dB en el
  del roble) y se descartó: con RDO y Zstandard pesa 700–900 KB por mapa de
  1024 contra ~170–200 KB en ETC1S.
- Ajustes para que entre en el presupuesto de bytes: color en ETC1S calidad 96
  y esfuerzo 4 (la chapa de roble: 580 → 457 KB, 0,2 dB menos), relieve en
  calidad 160 y esfuerzo 4 (−18 %, de 0,1 a 0,7 dB menos), y menos lado en el
  relieve del roble (2048 → 1024: 641 → 167 KB), los pisos de tablas (2048 →
  1024: ~700 → ~135 KB) y el poro de la melamina (512 → 256: 104 → 19 KB).
- Total de `public/tex/*.ktx2`: 6,4 MB en la primera versión, 3,9 MB ahora
  (los WebP suman 3,3 MB).
- La decoración (ropa del placard, ropa de cama, almohadones de adorno,
  alfombras, bandejas y marcos) pide sus texturas cuando el mueble ya
  apareció (`photoSetLater` en `photo.ts`); mientras tanto lleva píxeles
  neutros de 1 × 1, así el programa ya está compilado con los mapas y la foto
  no compila nada al llegar.

### Memoria de texturas en la placa

Estimada de lo que tiene cada textura de los materiales de la escena (a 4
bytes por píxel más mipmaps para un WebP; los bytes de cada mipmap para un
KTX2 ya transcodificado):

| Configurador | WebP | KTX2 (primera versión) |
| --- | --- | --- |
| placares | 92,1 MB | 23,3 MB |
| mesas | 77,0 MB | 25,5 MB |
| ratonas | 69,1 MB | 23,5 MB |
| tv | 90,4 MB | 34,8 MB |
| bibliotecas | 78,4 MB | 31,8 MB |
| sillones | 72,1 MB | 18,3 MB |
| camas | 82,8 MB | 26,9 MB |

Con todo lo que baja la precarga (las 42 texturas), ~217 MB con WebP y
~54 MB con KTX2 (a un byte por píxel, BC7; la mitad con ETC1 o BC1).
`renderer.info.memory.textures` y los programas no cambian (129/55 en
placares antes y después).

### Tareas largas (SwiftShader)

A/B en el mismo build (`?texturas=webp`), mesas, dos corridas de cada una: la
tarea larga del precalentamiento al aparecer el mueble pasa de 8,2 y 6,5 s
(WebP) a 12,5 y 16,0 s (KTX2); las de la precarga después bajan (máximas de
~1,1–1,7 s a ~0,9–1,0 s) y la suma total queda pareja (114–131 s contra
122–137 s). SwiftShader descomprime en software los formatos comprimidos al
subirlos; en una placa de verdad subir un KTX2 es copiar bloques. No se pudo
verificar en una placa real; el micro-benchmark de subida (RGBA + mipmaps
contra ETC2/BC7 de 2048) quedó sin correr: el turno del navegador no llegó.

## Materiales

- Chapas (roble, nogal): además de color, relieve y rugosidad, manchas de
  tono (±4 %) y brillo (±7 %) de 30 cm por 1,1 m a lo largo de la veta,
  calculadas en el sombreador sobre la medida real (`VENEER_MOTTLE`). La placa
  armada se repite cada 2 m; esto no se repite. Sin bytes nuevos.
- Hierro pintado (marcos, patas): dieléctrico (metalness 0, rugosidad 0,42).
  Antes metalness 0,55, que lo volvía un gris espejado.
- Aluminio cepillado (barrales, perfiles, canal de LED): color #dadde0 (antes
  #c9ccd0, 55 % de reflejo: se leía gris plástico); perfiles de vidrio #cdd0d4.
- Tirador anodizado negro: todo metal (antes metalness 0,75).
- Vidrio: Fresnel de Schlick en la opacidad (de costado refleja más y deja
  pasar menos), igual en los tres niveles. No se usa `transmission`: su pase
  dibuja solo lo opaco y acá frentes, tiradores, paredes y patas que toman el
  material de los frentes son transparentes (rayos X): desaparecerían detrás
  del vidrio.
- Melamina (satinada), espejo y telas con sheen ya estaban de fases
  anteriores; no se cambiaron.

Programas compilados (placares / mesas / sillones), antes → después de los
materiales: 54 → 54, 53 → 52, 49 → 48.
