# MEDIDA — estado operativo compartido

Actualizado: 2026-11-18 (Argentina).

## Verificado

**Migración.** MEDIDA vivía en `configurador/` de `MATKROL77/Investig`. Se
migró a `MATKROL77/MEDIDA` con su historial, tomando la versión de la rama
`codex/medida-demo-validation`, que era la publicada.

**Publicación.** `.github/workflows/deploy.yml` publica desde este repositorio
en https://medida.matiascolimodio.workers.dev. Cuatro ejecuciones en verde
(11 y 12/11/2026). La última comprobó en producción: HTTP 200 de las páginas,
que la portada es la de esta versión, que `/api/health` y `/api/public/site`
responden, que `/api/me`, `/api/panel` y `/api/admin/overview` sin sesión dan
401, y que el configurador embebido de una empresa inexistente da 404.

**Fase 1 — landing y conversión.** Landing, catálogo, servicios, contacto por
WhatsApp y email centralizado, cookies, legales, SEO.

**Fase 2 — configuradores ampliados.** Mesas y escritorios, ratonas y mesas
de luz, muebles de TV, bibliotecas y sillones modulares, sobre el motor del
placard. Cada uno con medidas, opciones, terminaciones, precio de muestra,
guardado y consulta. Además: paleta blanca y marrón, títulos con serif, vidrio
en lo que flota y los configuradores abiertos como ventana sobre la página.

**Fase 3 — favoritos y carrito.** Guardado en el dispositivo, Mis diseños,
consulta conjunta, guardado automático, cuenta por email y sincronización.

**Fase 4 — recordatorios.** Consentimiento aparte, dos recordatorios como
máximo con cancelación automática, notificaciones del navegador, enlaces de un
solo uso.

**Fase 5 — base SaaS.** Empresas con datos separados, tope de configuradores
por plan, panel de empresa, configurador embebible que le escribe a la
empresa, administración.

**Lo pedido sobre la edición publicada (14/11/2026, a la tarde).**
- Realismo a pedido: arranca solo con el botón y no muestra grano (la foto
  tapa el 3D recién al 85 % de sus pasadas). El render en un servidor con
  placa de video no está hecho: necesita una cuenta de un proveedor de GPU
  y su clave.
- Visor: sin el cartel de arriba; "Con decoración" abajo a la izquierda.
- Luz en cada hueco y adentro de cada cajón (TV, camas, mesas de luz), con
  su mancha de luz en el 3D rápido.
- Mesas: mesa o escritorio; forma recta, con esquinas redondeadas (radio
  parejo) o redonda u ovalada; vidrio con marco de madera o de hierro; largo
  y ancho con el mismo rango (tapa en dos mitades si no entra en una placa);
  las patas ya no se esconden detrás del vidrio.
- Mesa de luz y ratona: puerta de madera o de vidrio, rueditas, cajón bajo
  el vidrio; el tabique de atrás mide al menos 4,8 m.
- Cama: cajones a la izquierda, a la derecha o de los dos lados; trampilla
  que levanta el colchón; puertas en el respaldo con estantes.
- Sillones: el recto con base y respaldo de una pieza (solo se separan los
  almohadones) y apoyabrazos integrados; las burbujas de corrido; el curvo
  pasa a ser orgánico, con curvatura regulable, zócalo de madera y mesita
  de madera doblada con tapa de mármol.
- Cada módulo se edita solo: cuerpos del mueble de TV y columnas de la
  biblioteca, tocándolos en el 3D.
- Portarretratos mirando al frente.
Verificado: `npm test` (81 pruebas), `typecheck`, `lint` y `build` sin
errores; capturas en Chromium de cada mueble; edición de un módulo probada
tocándolo en el 3D; sin scroll horizontal a 390 y 1440 px en la portada y
en los siete configuradores.

**Teléfono: el 3D se achica siguiendo el dedo (14/11/2026, a la noche).**
Al entrar a un configurador desde el teléfono, el 3D ocupa el 78 % del alto
con una seña animada de "Deslizá". Al deslizar se achica de a poco, al ritmo
del dedo, hasta el 46 %; mientras tanto el panel sube entero pegado al borde
del 3D (en el placard, también las solapas), y recién con el 3D chico se
desplaza lo de adentro del panel. Al volver arriba se agranda de a poco. El
mueble se ve entero en todo el recorrido: el lienzo no cambia de tamaño y la
cámara se aleja en la misma medida. Verificado en Chromium emulando un iPhone
13: a 100 px de deslizamiento el 3D mide 418 px y el panel empieza en 418 px;
desde 213 px queda en 305 px y el panel pasa por debajo. Sin scroll
horizontal a 390 y 1440 px;
`npm test` (83 pruebas, dos nuevas sobre el encuadre), `typecheck`, `lint`
y `build` sin errores. Falta probarlo en un teléfono real.

**Revisión crítica y arreglos (18/11/2026).** Tres agentes críticos
revisaron variantes que nadie había mirado; el entorno se reinició antes de
que informaran, pero quedaron sus capturas y recortes, y de ahí salió esto:
- Corredizas con luz: una raya clara a la altura del estante y luz que se
  escapaba por arriba. La luz de las tiras terminaba delante de las hojas y
  las atravesaba; ahora termina donde empiezan, y la tira de arriba va detrás.
- Tiras LED que se veían como una fila de puntos de lejos: el difusor apaga
  su brillo cuando mide menos de un par de píxeles.
- Interior durazno con tiras de estante y perfiles laterales a la vez: la
  luz tiñe menos.
- Chapas: cada hoja corre de seguido en vez de ida y vuelta (quedaba
  espejada sobre sí misma) y los tres mapas empalman consigo mismos.
- Decoración: los huecos bajos del mueble de TV ya no repiten el mismo
  cuenco en el mismo lugar; el canasto de la ratona no toca la curva.
Verificado con las mismas vistas donde se veía cada defecto, antes y
después. El crítico de sillones, camas y mesas no llegó a entregar nada:
esas variantes quedaron sin revisar por un tercero.

**Realismo, segunda tanda (18/11/2026).** A pedido de Matías ("las
texturas no se ven realistas… las luces de las tiras led no se ven como
deberían"). Tres agentes en copias aisladas, integrado acá:
- Texturas y materiales: chapas de roble y nogal de veta fina, armadas en
  placas de 2 m con hojas sacadas de distintos lugares de la foto, así no se
  repite el dibujo en una puerta alta; salen en su tono natural y ya no se
  tiñen (eso las dejaba anaranjadas). Pisos de madera armados tabla por
  tabla; el ambiente arranca con madera clara. Telas a escala real con la
  trama apenas marcada. Pared mate. Espejo que devuelve una habitación clara
  (pintada, no la escena real: eso solo lo hace el modo Realismo).
- Tiras LED: perfil de aluminio con difusor que brilla, y luz calculada
  sobre las caras del hueco (estante, fondo, laterales) y sobre lo que hay
  adentro. Sin luces de verdad: no encarece el resto del mueble. Ahora
  tienen luz tiras que antes no tiraban ninguna (bibliotecas, respaldo de
  la cama, ratonas).
- Decoración de las otras seis familias, puesta como en un catálogo: libros
  en grupos, plantas, jarrones, notebook en el escritorio, almohadones y
  manta, alfombras, la tele con su barra de sonido. Tiradores y regatones
  más finos. El agente se cortó por el límite de uso antes de su
  verificación final; lo que dejó guardado pasa las pruebas y se ve bien en
  las capturas de las seis familias.
Verificado: capturas en Chromium de las siete familias con todo integrado;
`npm test` (132 pruebas), `typecheck`, `lint`, `build`; sin scroll
horizontal a 390 y 1440 px; elegir un módulo sigue andando en el teléfono.
Dudoso o sin verificar: fluidez en equipos reales (las fotos de 2048 px
pesan más en memoria de video); con tiras de estante y perfiles laterales
a la vez el interior queda algo durazno; no se capturaron placard en L con
luz, techo inclinado ni los colores de luz neutra, fría y RGB; el tono de
roble y nogal del 3D difiere apenas de la muestra de color de la interfaz.

**Realismo, primera tanda (17/11/2026).** Matías pidió que el 3D de siempre
se vea con la calidad del planificador PAX de IKEA. Hecho con tres agentes
en copias aisladas del repo e integrado acá:
- Ropa y guardado del placard: prendas con forma real en perchas (camisas,
  remeras, buzos, sacos, vestidos, pantalones), pilas dobladas, zapatillas,
  cajas de tela y canastos, en lugar de placas planas. Todo procedural.
- Luz, sombras y ambiente: interiores blancos que se leen blancos, nichos
  que se ven (antes eran agujeros negros), sombra de apoyo suave bajo los
  muebles, zócalo, y sin los artefactos de antes (abanicos bajo las puertas,
  rectángulo de la sombra de contacto).
- Las sombras se rehacen contando cuadros y no tiempo: en un equipo lento
  quedaban congeladas a mitad del armado animado.
- En el modo Realismo la ropa nueva salía negra (el trazado copia mal los
  colores por vértice de tres componentes): pasó a RGBA.
Verificado: capturas en Chromium de las siete familias y de las páginas
reales del placard y los sillones; foto trazada de prueba a pocas muestras
(la ropa sale con su color; a esa calidad no se puede juzgar el resultado
final); `npm test` (110 pruebas), `typecheck`, `lint`, `build`; sin scroll
horizontal a 390 y 1440 px. Falta medir la fluidez en equipos reales.

**Editar cada módulo, arreglado (17/11/2026).** Matías avisó que en las
bibliotecas y los muebles de TV no se podía editar cada parte. La edición por
módulo existía pero fallaba en el uso: tocar dentro de un hueco (el fondo, un
estante corrido, un adorno) no elegía nada, y en el teléfono las opciones del
módulo quedaban abajo, fuera de la vista. Ahora tocar cualquier parte de un
módulo lo elige, hay un aviso sobre el 3D ("Tocá un módulo para editarlo") y
al elegirlo sus opciones quedan a la vista (en el teléfono el 3D se achica;
en la compu el panel vuelve arriba). Verificado en Chromium a 1280 px y
emulando un iPhone 13, en el mueble de TV y la biblioteca.

**Armado animado y fluidez (17/11/2026).** Armado animado: al abrir
un configurador las piezas llegan volando desde fuera de la pantalla y arman
el mueble en orden de taller (base, laterales, fondo y tapa, interior,
frentes); lo que se agrega después llega igual. El mapa de sombras solo se
redibuja cuando el mueble cambia, y al quedar quieto el 3D dibuja un cuadro
final a toda nitidez antes de dormirse. Verificado en Chromium con una
secuencia cuadro a cuadro (placard y mueble de TV) y con `npm test` (84
pruebas), `typecheck`, `lint` y `build`.

**Motor más rápido (17/11/2026).** El 3D deja de dibujar cuando está
quieto y se despierta con cualquier toque, cambio de opción o
deslizamiento; el trazado de rayos (unos 200 KB) se baja recién al prender
"Realismo"; la portada adelanta en segundo plano el motor 3D y la foto del
estudio; texturas, modelos y la foto del estudio quedan guardados un día en
el navegador. Verificado en Chromium: quieto, 0 dibujos en 3 s; al
arrastrar el mueble o mover una medida vuelve a dibujar; sin errores.
`npm test`, `typecheck`, `lint` y `build` sin errores. Falta medir los
cuadros por segundo en una Mac y en teléfonos reales (el entorno de trabajo
no tiene placa de video).

**Portada directa y 3D más liviano (16/11/2026).** A pedido de Matías, la
portada arranca con "Tus productos. Infinitas configuraciones." y, justo
debajo, los siete configuradores; se sacaron el 3D del sillón con sus
opciones, las cualidades, las muestras de telas y la sección de
interacción. Siguen abajo Para empresas, Cómo funciona, Lo que recibe tu
empresa y Contacto. En la compu queda igual que en el teléfono: el título
en dos líneas y los siete configuradores del mismo tamaño, en tres columnas,
visibles sin bajar (a 1440 × 900 empiezan a 517 px). La portada ya no tiene 3D. Para que los configuradores
anden fluidos en una Mac con pantalla Retina, el 3D tiene un tope de unos
2,4 millones de píxeles (antes podía dibujar al doble de densidad en toda la
pantalla), la oclusión se calcula a media resolución y el suavizado y las
sombras suaves usan menos muestras. Verificado en Chromium a 390 y 1440 px:
sin scroll horizontal, sin errores y sin lienzo 3D en la portada; `npm
test`, `typecheck`, `lint` y `build` sin errores. Falta medirlo en una Mac
real y en Safari: el entorno de trabajo solo tiene Chromium.

**El panel ya no se pliega (15/11/2026).** A pedido de Matías, en el
teléfono "Personalizar tu mueble" queda siempre desplegado: se sacó la
flecha que lo plegaba.

**Link principal con la edición nueva (14/11/2026, más tarde).** A pedido
de Matías, el link principal publica la edición nueva (beige y azul marino,
siete familias, modo realista); la clásica deja de publicarse y queda en
`edicion-clasica/`; `medida-nuevo` deja de actualizarse.

**Dos links (14/11/2026).** El link principal vuelve a la edición clásica
(versión del 12/11 con placares, TV y bibliotecas) más una base de cama hecha
con el motor de esa versión; la edición nueva se publica aparte, en el Worker
`medida-nuevo`, marcada "En desarrollo" y sin indexar. Ver
`edicion-clasica/README.md`. Verificado en local: el parche se aplica sobre la
base, pasan sus 68 pruebas, compila y se ve a 390 y 1440 px.

**Modelos más reales (14/11/2026), solo en la edición nueva.** Comparados con
las fotos de referencia que mandó Matías: el mueble de TV se arma como uno
real (frentes que tapan medio divisor con 3 mm de luz y, en "nicho y cajón",
un nicho corrido con la luz a lo largo); las juntas entre frentes se ven
oscuras; los cantos ya no brillan a puntitos. Sillones con almohadones
rellenos y arrugas, almohadón de adorno con forma de almohadón, capitoné con
celdas infladas, sillón curvo con las puntas redondeadas. Cama con acolchado
que cae por los costados, almohadas de pluma y manta a los pies. La mesa de
comedor lleva jarrón y cuenco, no velador; el velador es un pie de cerámica
escaneado con pantalla de lino. Esquinas curvas de madera doblada (MDF
flexible en el despiece) en mesas de luz y ratonas, con el cajón colgado bajo
la tapa como en la referencia, y como opción en el mueble de TV. Vivo en los
almohadones del sillón y en el respaldo tapizado de la cama. La ropa del
placard es de tela, con perchas, y la página de render viste el placard como
el configurador. Los selectores de muchas opciones pasan a filas: a 390 px
el de frentes del mueble de TV se salía del panel. Verificado con capturas en
Chromium (3D rápido y trazado de rayos); `npm test` (78 pruebas: una
nueva sobre las juntas y otra sobre el despiece de las curvas), `typecheck`, `lint` y `build` sin errores.

**Realismo y rediseño (13/11/2026).** Modo foto con trazado de rayos en el
navegador (`three-gpu-pathtracer`): con la escena quieta, el 3D se recalcula
con luz que rebota, luces de área en cada tira LED y un softbox, con un filtro
de grano; apenas algo se mueve vuelve el 3D rápido. Estudio liso tipo
ciclorama (fondo curvo sin esquinas) del beige de la página; luz y reflejos
de una foto HDR de estudio (CC0). Telas con trama, relieve y brillo de fibra
que se leen a distancia de catálogo; cuero de tapicería con poro y pliegues.
Sillón curvo de una sola pieza (sin líneas entre cuerpos) y puff pegado al
frente. La página pasa a beige liso y azul marino liso, sin texturas, con la
portada del sillón curvo calculado con trazado de rayos y sus opciones
(modelo, tela, cuerpos), una sección con las texturas reales del motor y la
barra de precio del configurador más chica.

Evidencia, corrida en este repositorio:

- `npm test`: 67 pruebas. 7 arman los muebles nuevos en todos sus extremos y
  comprueban medidas reales, que cada pieza entre en una placa y que el precio
  no baje al agrandar. 26 son de la API contra SQLite en memoria: acceso,
  sesión, vencimientos, límites de pedidos, sincronización y aislamiento entre
  cuentas, recordatorios con el reloj adelantado, firma de notificaciones,
  medición sin identificadores, permisos de administración y aislamiento entre
  empresas.
- `npm run typecheck` (sitio, Worker y pruebas), `npm run lint`,
  `npm run build`: sin errores.
- `node scripts/e2e.mjs` contra el runtime local de Cloudflare
  (`npm run preview`): 59 comprobaciones en Chromium a 390 y 1440 px, todas en
  orden. Incluye entrar con el código, abrir el enlace en otro dispositivo,
  ver ahí los diseños, que un cambio en uno aparezca en el otro, crear una
  empresa, que el plan le ponga tope, y que el configurador embebido lleve su
  marca y su WhatsApp.

### Placard: bandejas extraíbles y hojas combinadas (19/11/2026)

Vienen del configurador de placares hecho para Randy Muebles
(`MATKROL77/Randy-Muebles`, que no se tocó) y se sumaron sin sacar nada de lo
que el placard de MEDIDA ya tenía.

- **Bandejas extraíbles.** En los interiores con estantes ("Estantes" y
  "Cajones y estantes") un contador convierte los estantes de más abajo en
  bandejas sobre correderas, con su frente bajo. Entran en el 3D, el despiece,
  los herrajes (un par de correderas por bandeja), el armado del presupuesto,
  el resumen de la consulta y el enlace. No van en el módulo de esquina ni
  puede haber más bandejas que estantes.
- **Combinar hojas.** Con puertas corredizas y placard recto, cada hoja puede
  llevar su propio frente (lisa, ranurada, espejo, vidrio) y su color. Cambiar
  el frente o el color general conserva lo que cada hoja tenga de propio en lo
  otro.
- **Hoja del taller.** Suma el plano del interior (vista de frente sin
  puertas, con la altura de cada estante, bandeja, cajón y barral) y, con
  corredizas, el de las hojas con su frente, terminación y riel. Solo en
  placares rectos sin altillo ni techo inclinado: el plano describe un tramo.
- **Motor.** Las superficies de placa se reutilizan al cambiar de color y
  volver, y el visor se despierta al volver a la pestaña.

Verificado: 137 pruebas (cinco nuevas en `src/lib/trays.test.ts`), chequeo de
tipos, lint y build; capturas del placard con bandejas, de tres hojas
combinadas (blanca, espejo, nogal) y de la hoja del taller, a 1440 y 390 px sin
desborde horizontal. No se pasó el "modo tienda" de Randy (carrito, lista de
precios por renglones, reglas del comercio): es de esa integración.

Una revisión con tres miradas (motor, interfaz y regresiones), con cada
hallazgo reproducido por un verificador, no encontró nada sacado de lo que el
placard ya tenía, y sí estos defectos, ya arreglados (varios venían igual en
Randy, que no se tocó):

- **Venía de antes:** un placard en L de frente angosto rompía el
  configurador. Ahora el frente crece lo justo para que entren los módulos.
- Una hoja de espejo o de vidrio guardaba un color propio que no se veía y se
  cobraba. Las hojas combinadas quedaban aplicadas al pasar a L, donde no se
  pueden cambiar. Un enlace con un estilo que no es texto se leía mal.
- La luz del estante de arriba atravesaba las bandejas.
- El PDF de la orden y el resumen guardado no nombraban las hojas combinadas
  ni las bandejas, y había plurales mal ("1 bandejas", "0 estantes").
- En los planos del taller, los contrafrentes tapaban cada cajón, los rótulos
  caían en el cajón de arriba y la leyenda se cortaba en placares angostos. Con
  hojas angostas los textos se pisaban, y con terminales curvos el plano no
  los dibujaba bien (ahí ya no se muestra).

Aparte, los modelos de decoración (la planta del respaldo con estantes de la
cama, por ejemplo) ahora entran y salen con la escala de su pieza: antes, al
cambiar el respaldo, la planta quedaba flotando medio segundo y desaparecía de
golpe. Verificado cuadro a cuadro en una grabación del cambio.

Quedaron 142 pruebas. Los planos se volvieron a mirar con cuatro hojas de 60 cm
(blanca, espejo, nogal, blanca), cajones, bandejas y luz, a 1440 y 390 px.

### El mueble no desaparece, fondo liso y más realismo (24/11/2026)

Pedido a partir de un video del dueño: al cambiar el ancho del placard, el
mueble se iba de cuadro, desaparecía y se volvía a armar desde cero, con
sombras sueltas en la pared.

- **Causa principal:** el visor se duerme cuando nada se mueve y, al
  despertarse, three vuelve su reloj a cero. Cada pieza calculaba su entrada
  con ese reloj: al despertar creía que todavía no le tocaba aparecer, se
  achicaba hasta desaparecer y se volvía a armar. En calidad baja (la que el
  sitio elige solo en equipos lentos) pasaba a los pocos segundos de cargar,
  sin tocar nada. Ahora las piezas usan el reloj de la página.
- Lo que aparece por un cambio crece en su lugar enseguida; solo el armado de
  entrada llega volando, y mientras vuela no hace sombra. El recentrado y el
  corrimiento de paredes mantienen despierto el visor. Al sacar piezas se
  recalculan las sombras.
- **Verificado:** con el reloj de la página bajo control, el placard cargado
  en calidad baja queda entero 14 s seguidos (antes se desarmaba a los 6 s), y
  arrastrando el ancho de 240 a 70 y a 360 cm el mueble ocupa al menos un
  cuarto del visor en los 139 cuadros.
- **Fondo liso por defecto**, con "Con piso" y "Piso y paredes" a elección en
  "Tu ambiente". Lo que va colgado (mueble de TV flotante o con la tele en la
  pared, mesa de luz colgada) muestra solo una pared lisa que se funde con el
  fondo, sin zócalo.
- **Estudio:** el fondo liso es un estudio continuo en gris cálido, con sombra
  de contacto en dos escalas bajo cada pata y zócalo, la sombra de la luz
  principal (que ahora entra del lado opuesto a la cámara, para dar volumen) y
  la foto HDR del estudio girada para los reflejos.
- **Texturas:** chapas desde las fotos de 2k de Poly Haven (veta a 1 px/mm),
  telas a 1024 px con su relieve, poro fino calculado para las melaminas,
  metal cepillado para tiradores y patas, anisotropía 16 en escritorio. La
  carpeta de texturas pasó de 2,2 a 3,3 MB.
- **Celular:** los muebles anchos (TV, cama) quedaban cortados a los costados
  con el encuadre cercano; ya pasaba antes. Ahora la cámara asegura el ancho.

Hecho por dos agentes en paralelo (estudio y texturas) y unido acá. 146
pruebas, tipos, lint y build; capturas de las siete familias en fondo liso,
con piso y en habitación, a 1440 y 390 px, sin desborde horizontal ni errores
de página. Sin verificar en una placa de video real: la fluidez, el modo
Realismo (trazado de rayos) con los mapas nuevos y el costo de memoria de
video (el relieve del roble a 2048 son unos 21 MB cuando se usa roble).

### Auditoría y cambio de marca a Umbral_exp (26/11/2026)

A partir de la auditoría que escribió el dueño ("Auditoría web — MEDIDA →
Umbral_exp"). Tres agentes en paralelo (sitio, marca, configuradores) y unido
acá.

- **Marca:** Umbral_exp con el logo de tres barras y "By Matias Colimodio",
  igual que semirremolques; títulos "%s · Umbral_exp", Open Graph, íconos,
  imagen para compartir, manifest, mensajes de WhatsApp y mail, páginas
  legales, mails del servidor. Las frases que usaban MEDIDA como producto se
  reescribieron según la tabla de la auditoría. No cambian las claves
  `medida.*`, la cookie `medida_s` ni el dominio.
- **Sitio:** botón de WhatsApp crema sobre la tarjeta azul, menú del celular
  con fondo sólido, encabezado legible al pasar por Contacto, aviso de cookies
  en una barra abajo, grilla de 4 con una octava tarjeta "¿Fabricás otra
  cosa?" (también en /configuradores/), carrusel en el celular, pie sin
  /cuenta/ ni /panel/ y con links de 40 px, tipografía Inter en todo, 404 con
  su título, sitemap con los 7 configuradores y el taller.
- **Configuradores:** logo que vuelve al inicio (también en /demo/taller/),
  barra unificada con etiquetas y "Vistas" agrupadas en el celular, "Ver
  despiece" en vez de "Explotar", "Opciones" en vez de "Deslizá", aviso de
  diseño recuperado arriba y que se cierra solo, "Máx./Mín." al corregir una
  medida, "Pedir cotización" en vez de "Enviar al taller", pestañas en las otras
  6 familias, h1 oculto, título sin la marca repetida, el puff del sillón
  apagado por defecto, y el visor que espera las texturas antes de armar el
  mueble (ya no se ve el dibujo plano ni el "fantasma").

Verificado por cada agente: 146 pruebas, tipos, lint y build; 16–18 rutas a
390 y 1440 sin scroll horizontal; capturas en /home/user/cap-sitio,
cap-marca y cap-config (fuera del repositorio).

### Plan de render, fases 0 a 6 (26 al 29/11/2026)

Informes en `docs/rendimiento/`: `fase-0.md`, `fase-1.md`, `fase-6.md` (cierre)
y `niveles.md`. Varios agentes en paralelo (luz, materiales, cantos, ambientes,
refinado y modelos), unidos acá.

- **Verificado en este entorno, sin placa de video:**
  - draw calls del placard en L de 1444 a 153;
  - bytes hasta que aparece el mueble, entre 2,9 y 3,4 MB en los 7
    configuradores, a 1440 y a 390 px;
  - memoria de texturas del placard, de 92 a 15 MB;
  - el despiece igual al milímetro (golden sin regenerar);
  - 174 pruebas, tipos, lint y build;
  - capturas de los 7 contra la fase 1;
  - sin scroll horizontal.
- **No verificado:**
  - fps en una placa real (`npm run bench -- --headed --gpu`);
  - la tarea larga de la carga con KTX2, que acá, por software, empeoró;
  - los niveles alta y media en los ambientes y el refinado por trazado, sin
    captura.

### Video de la configuración (25/12/2026)

Botón "Video" en los 7 configuradores: un MP4 que arranca en el modelo de
partida y muestra cada elección en orden de armado, con la cámara en cada
lugar. Pedido por Matías para mandar al cliente y para redes. Tres agentes en
paralelo (MP4, guion de los muebles, guion del placard) y la grabación, unidos
acá.

- **Verificado en este entorno, sin placa de video:**
  - un placard vertical 1080 × 1920 grabado de punta a punta en el navegador:
    H.264 High, 30 cuadros por segundo, 30 s, 20,6 MB; cuadros revisados
    (partida, ancho, altillo, interior abierto, corredizas espejo, frentes,
    tiradores, tarjeta final);
  - un mueble de TV horizontal 1920 × 1080 grabado igual: 26 s, cuadros
    revisados (partida, más largo, flotante, puerta en el módulo 2, tirador,
    frentes en roble, tarjeta final);
  - 188 pruebas (el guion del placard con 160 combinaciones al azar y el de
    los muebles con 40 por familia), tipos, lint y build;
  - el menú a 390 y a 1440 px, sin scroll horizontal.
- **No verificado:**
  - cuánto tarda con una placa real (acá, por software, entre 13 y 19 minutos para unos 30 s);
  - Safari e iPhone; Compartir en un teléfono real.

## Hecho pero sin poder verificarlo en producción

- **Acceso por email.** En producción no hay proveedor de email configurado:
  falta el secreto `RESEND_API_KEY` (ver README, "Para activar el acceso por
  email"). Hasta entonces nadie puede entrar a una cuenta, ni a `/admin/`, ni
  a `/panel/`; el sitio lo muestra como no disponible. El flujo completo se
  probó en local, donde los emails quedan en una bandeja de prueba.
- **Envío real de emails y de notificaciones.** La lógica y la firma están
  probadas; que Resend y los servicios de notificaciones de los navegadores
  entreguen el mensaje no se pudo comprobar desde el entorno de trabajo.
- **El sitio publicado en un navegador.** Ese entorno no puede abrir la
  dirección pública: la comprobación de producción es la del workflow.
  Conviene mirarlo en un teléfono real.
- **Vista previa de un diseño guardado.** Con render por software (el del
  entorno de trabajo) no llega a capturarse; en un equipo con placa de video
  debería.
- **iPhone y Android reales.** No se probaron. En iPhone las notificaciones
  solo existen si el sitio se agrega a la pantalla de inicio.

## Pendiente

- **Despiece completo de las familias nuevas.** Listan sus piezas de placa,
  pero no tienen PDF, plano de corte ni vista del taller como el placard. Sus
  reglas de fabricación son más simples que las del placard y conviene
  revisarlas con un fabricante antes de usarlas para producir.
- **Modo foto en placas reales.** El trazado de rayos se probó en el entorno
  de trabajo, que no tiene placa de video (Chromium con render por software):
  ahí funciona pero tarda minutos por imagen. En una computadora con placa
  debería refinar en segundos; falta medirlo en equipos reales, sobre todo en
  notebooks con video integrado y en teléfonos (donde arranca apagado).
- **Modelos.** Los muebles se arman con piezas paramétricas (placas con canto
  redondeado, almohadones, cilindros), no con modelos de un artista 3D: las
  costuras, los pliegues de una tela o el canto de un herraje no están.
- **Facturación recurrente.** No hay cobros ni suscripciones; el plan de una
  empresa es un nombre y un tope cargados a mano.
- **Textos legales.** Describen lo que el sistema hace y citan la Ley 25.326;
  conviene que los revise un profesional.
- **Investig.** En la rama `claude/dreamy-franklin-wxoz6q` de ese repositorio
  quedó el puntero a este y se quitó el workflow que publicaba desde allá,
  para que no pueda pisar esta publicación. La carpeta `configurador/` sigue
  ahí como copia congelada: borrarla por git fue rechazado por el servidor
  desde el entorno de trabajo, así que queda para hacer a mano. El PR #1 de
  Investig (rama de Codex) quedó superado por la migración.

## Informado por otros agentes, sin volver a verificar

- Publicación manual del 30/10/2026 (versión de Cloudflare
  `fca313e1-1629-4da3-b1cf-7f881a7080b6`), según el PR #1 de Investig.
