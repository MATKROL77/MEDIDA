# Fase 6 — Cierre del plan de render

Junta lo que hicieron las fases 2 a 5 y lo mide contra la fase 1. Lo que hace
cada nivel de calidad está en [niveles.md](niveles.md). El detalle de los
materiales está en [fase-2-materiales.md](fase-2-materiales.md), el de los
ambientes en `docs/arte-direccion.md` y el de los modelos en
`docs/model-spec.md`.

## Qué entró

- **Texturas en KTX2** (Basis ETC1S, con mipmaps). El transcodificador se sirve
  desde `/basis/` del propio sitio. Si el equipo no puede transcodificar, usa
  WebP.
  - Memoria de texturas en la placa con el placard: 92 MB con WebP, 15 MB
    ahora.
  - El relieve del roble y los pisos pasaron a 1024 px.
- **Materiales.**
  - Las chapas de roble y nogal tienen manchas de tono y de brillo a lo largo
    de la veta, calculadas en el sombreador: una placa grande no se ve
    repetida.
  - El hierro de marcos y patas pasa a pintura, sin metal. El aluminio
    cepillado y el anodizado negro se aclaran o se vuelven metal.
  - El vidrio refleja más de costado (Fresnel).
- **Cantos.** Redondeo de 2,2 mm hacia adentro: la medida exterior no cambia.
  - Las normales de los cantos se calculan una sola vez y no en cada cambio de
    medida.
  - En calidad baja el canto es un chaflán de un paso: 25 % menos triángulos.
- **Luz.**
  - Curva de tonos neutra. Se probó AgX, que lavaba la madera y agrisaba el
    blanco.
  - El HDR del estudio pasó a 410 KB.
  - Las tiras LED iluminan la ropa y lo guardado en el hueco, sin luces nuevas
    ni sombreadores nuevos al prenderlas.
- **Ambientes.** "Piso y paredes" arma un dormitorio, un living o un comedor
  según el mueble: alfombra, planta, cuadro y lámpara o banqueta, según el
  nivel.
  - Nada queda delante del mueble.
  - La oclusión de paredes y piso se hornea en el procesador, de a 4 ms.
- **Refinado al quedar quieto.** En alta, trazado de rayos. En media, cuadros
  promediados. Se corta al tocar.
- **Canal de modelos** (`npm run models:fetch` y `npm run models:build`).
  - Cada modelo tiene dos niveles de detalle, con meshopt y WebP.
  - Primero se ve el liviano y después el completo, en el mismo lugar.
- **Carga.**
  - La foto del piso, si el mueble está sobre fondo liso, y las texturas de la
    decoración bajan recién cuando el mueble ya se ve. Mientras tanto, la
    decoración lleva un píxel neutro con el sombreador ya compilado.
  - El precompilado no arma el tapizado si ninguna pieza lo usa.

## Bytes hasta que aparece el mueble

Meta: ≤ 4 MB. Se mide desde que se abre la página hasta que el mueble se
dibuja, sin caché. Archivos: `bench/fase-6-bytes-desktop.json` y
`-mobile.json`.

| Configurador | Primera entrega de las fases 2–5, 1440 px | Final, 1440 px | Final, 390 px |
| --- | --- | --- | --- |
| Placares | 4,87 MB | **2,92 MB** | **2,88 MB** |
| Mesas | 4,36 MB | **3,00 MB** | **3,29 MB** |
| Ratonas | 4,52 MB | **3,00 MB** | **2,99 MB** |
| TV | 4,41 MB | **3,05 MB** | **3,03 MB** |
| Bibliotecas | 4,55 MB | **3,04 MB** | **3,03 MB** |
| Sillones | 4,50 MB | **3,39 MB** | **3,27 MB** |
| Camas | 4,54 MB | **3,03 MB** | **3,00 MB** |

- La primera columna es la publicada antes de este cierre (a03b990), con KTX2
  sin achicar. La fase 1, con WebP, bajaba 4,75 MB en el placard en L.
- En placares, lo que baja hasta el mueble es: 0,8 MB de JS, 0,8 MB de KTX2,
  0,67 MB de WebP (la foto de espera y las muestras del selector), 0,4 MB del
  HDR y 0,24 MB del transcodificador.
- En ningún configurador hay scroll horizontal a 1440 ni a 390 px.

## Placard en L, contra la fase 1

Mismo guion que en la fase 1 (`measure.cjs`): girar, arrastrar el ancho de
punta a punta, abrir, ver adentro, despiece, luces, decoración. Nivel
detectado: baja.

Archivos:
- final: `bench/fase-6-placard-L.json`;
- fase 1: `bench/fase-1-placard-L-despues.json`.

| | Fase 1 | Final |
| --- | --- | --- |
| Draw calls, cuadro más cargado al girar (todas las pasadas) | 153 | 153 |
| Draw calls, cuadro más cargado al arrastrar el ancho | 166 | 166 |
| Draw calls al abrir las puertas | 106 | 106 |
| Draw calls al prender las luces | — | 94 |
| Triángulos por cuadro al girar | 207.809 | **151.745** |
| Geometrías creadas arrastrando el ancho | 362 | 360 |
| Bytes de búferes subidos a la placa en ese arrastre | 57,6 MB | **19,9 MB** |
| Bytes bajados en la carga | 4,75 MB | **3,48 MB** |
| Tarea larga máxima al girar | 857 ms | 771 ms |
| Tarea larga máxima en la carga | 3,6 s | **6,7 s** (peor, ver abajo) |

- **La tarea larga de la carga empeoró en este entorno.** Este Chromium no
  tiene placa de video y transcodifica y descomprime KTX2 por software. El
  agente de materiales comparó en el mismo build con `?texturas=webp`, en
  mesas: de 6,5–8,2 s pasó a 12,5–16 s. La suma total de tareas largas quedó
  pareja. En una placa real KTX2 debería subir más rápido, pero **no está
  medido**. Es lo primero que hay que mirar en la corrida de la PC; si se
  confirma, `?texturas=webp` vuelve a WebP.
- **Con `?calidad=alta`** (`bench/fase-6-placard-L-alta.json`), el cuadro
  más cargado al girar dibuja 109 draw calls en total y el arrastre del ancho
  132.
  - En esa corrida la escena tenía menos mallas que la de la fase 1 en alta,
    y no llegué a ver por qué. Por eso no la comparo número a número.
  - Las dos quedan bajo el objetivo de 150.

## Se ve igual o mejor

Capturas de la fase 1 contra el final, a 1440 px, en
`docs/rendimiento/fase-6/`:

- **3/4 de los 7 configuradores.** Diferencia media de 0,5 a 2,7 sobre 255.
  Lo que cambia es la madera, con más contraste en la veta, y los cantos.
- **Abierto, luces, despiece y rayos X:** de 0,4 a 1,7.
- **Placard abierto: 6,3.** Las puertas quedaron en otro punto de la apertura
  en cada captura.
- **Luces:** `led-antes-despues.jpg`.
- **Ambientes:** `ambiente-placares.jpg`, `ambiente-mesas.jpg` y
  `ambiente-mesas-390.jpg`. Están en calidad baja: alfombra y planta.
- **Materiales de cerca:** `veta-placares.jpg`, `tela-sillones.jpg` y
  `ropa-placares.jpg`.

La prueba del despiece (CSV, PDF y medidas de 10 configuraciones × 7
configuradores) pasa sin regenerarse, con las 174 pruebas.

## Lo que falta o no se verificó

- **fps reales.** Este entorno no tiene placa de video. Los objetivos (60 fps
  con placa media, ≥ 30 en teléfono de gama media, ningún cuadro > 50 ms) se
  miden en una PC con:

  ```bash
  npm run bench -- --headed --gpu
  ```

  El resultado queda en `bench/results-<fecha>.json`.
- **La tarea larga de la carga con KTX2 en una placa real.** Ver arriba.
- **Alta y media en ambientes, sin captura.** Este Chromium detecta "baja",
  así que el ambiente completo (cuadro, lámpara, banqueta) y el fundido del
  trazado al quedar quieto no tienen captura.
- **Luz horneada.** Es solo oclusión ambiental, no luz rebotada: el ambiente
  cambia de medida con cada mueble y un lightmap de antemano no sirve.
- **No se hizo:**
  - la holgura sombreada en las ranuras entre puertas;
  - la transmisión de three.js en el vidrio: ese pase no dibuja lo
    transparente, y la vista de rayos X hace transparentes los frentes;
  - KTX2 en los modelos 3D, que siguen con WebP.
- **El modelo de libros se pasa del presupuesto:** 39 k triángulos en el
  primer nivel de detalle.
