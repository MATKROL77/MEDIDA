# Dirección de arte de los ambientes

Qué se ve alrededor del mueble en cada ambiente del visor, y por qué. El
mueble es lo que se vende: el ambiente lo acompaña, no compite con él. Todo lo
de acá es ambientación: no está en el armado (`buildAssembly`), ni en el
despiece, ni en el precio.

## Los tres ambientes del panel

El panel no cambia: "Fondo liso", "Con piso" y "Piso y paredes". Lo que cambia
es lo que se ve.

- **Fondo liso (estudio).** Un fondo infinito del color de la página, sin
  horizonte ni bordes. Solo la sombra del mueble (la de la luz principal y la
  de contacto). Lo colgado (un mueble de TV flotante, una mesa de luz colgada)
  lleva la pared del estudio detrás, que se funde en el fondo. Nada de
  decoración del ambiente: solo la del mueble (la ropa del placard, los libros
  de la biblioteca), que se saca con "Con decoración".
- **Con piso.** El piso elegido, que se pierde en el ciclorama. Sin paredes
  (salvo la de lo colgado) y sin decoración del ambiente.
- **Piso y paredes.** La habitación armada según el mueble:

| Ambiente | Para | Qué lleva, en orden de importancia |
| --- | --- | --- |
| Dormitorio | placares, camas, mesas de luz | alfombra de lana cruda con guarda (si el mueble no trae la suya), planta grande, cuadro, banqueta tapizada |
| Living | muebles de TV, bibliotecas, sillones, ratonas | alfombra gris topo con rayas finas (si no trae), planta grande, cuadro, lámpara de pie |
| Comedor | mesas | alfombra de yute debajo de la mesa, colgante sobre la mesa (no en un escritorio), planta grande, cuadro |

Todos tienen pared atrás, también lo que va en el medio del ambiente (una mesa,
una ratona, un sillón): si la cámara pasa por detrás de una pared, la pared no
se dibuja. El placard en L tiene además la pared del costado.

## Paleta

Cálida y apagada, de la familia del beige de la página. Ningún color saturado:
el color fuerte lo pone el mueble (una pana, una laca) y el ambiente no le
discute.

- Paredes: las seis del selector (blanco tiza, arena, gris perla, salvia,
  terracota, azul petróleo), pintura mate sobre revoque.
- Zócalo: esmalte satinado `#f3f0ea`, 8 cm.
- Alfombras: lana cruda `#ddd5c6` con guarda `#c3b7a4`; gris topo `#bcb1a1`
  con rayas `#9d9080`; yute `#bba886` / `#9c8762`.
- Láminas de los cuadros: arcilla `#b7836a`, salvia `#8f9c86`, arena
  `#d7c3a3`, tinta `#4c5560`, ocre suave `#c9a77c`, sobre papel `#efe9de` con
  paspartú `#f4f1ea`. Composiciones abstractas propias (arco y sol, horizonte,
  collage, grabado de líneas): ninguna copia una obra ni lleva firma.
- Marcos: roble `#a98557`, negro `#2a2a2b`, blanco `#efece6`, nogal `#8b6a45`.
- Metal: bronce cepillado `#b08d57` (lámpara de pie). Tela: lino `#ece4d6`
  (pantalla), bouclé `#dcd2c2` (banqueta). Madera: roble `#a98257`.

## Materiales del cuarto

- Pared: mate (rugosidad ~0,9), con el relieve del rodillo apenas visible
  cuando la luz pega de costado. Lleva la oclusión horneada: el rincón con el
  piso y con la otra pared, el halo suave alrededor del mueble.
- Piso: la foto del piso elegido, a su medida real (tablas de madera de
  ~1,2 m, baldosas de 30 cm), con su brillo: plastificado algo brillante,
  cemento mate. También horneado: el rincón con la pared y la sombra de
  contacto de lo que agrega el ambiente (la del mueble la pone `Grounding`).
- Techo: no se dibuja; cuenta para la oclusión (oscurece apenas el borde de
  arriba de la pared).

## Escala

Todo a medida real, en mm, para que el mueble se lea a escala:

- Pared: 2,90 m de alto; en el ambiente armado sobra 3 m a cada lado del
  mueble y mide al menos 12 m (de tres cuartos no se le ve la punta: termina
  donde el piso ya se perdió en el fondo).
- Planta grande: 1,35 m (la maceta con la planta, escaneada).
- Lámpara de pie: 1,56 m, pantalla de 42 cm.
- Banqueta: 1,00 × 0,44 × 0,38 m.
- Cuadro: 60 × 80 cm al costado, o apaisado sobre el mueble (45 % de su ancho,
  entre 80 y 120 cm), con el centro a 1,50 m o 26 cm por encima del mueble.
- Colgante: a 75 cm de la tapa de la mesa, con el cable hasta el techo.
- Alfombra: adelante del mueble (dormitorio 1,40 m de fondo, living 1,70 m);
  en el comedor, debajo de la mesa con 62 cm de aire a cada lado para correr
  las sillas.

## Qué NO va

- Nada parado adelante del mueble ni encima de él: lo del piso va a los
  costados, contra la pared, con 22 cm de aire; lo colgado, arriba del mueble
  o a los costados. Si al girar la cámara algo queda entre ella y el mueble, se
  esconde hasta que deja de tapar.
- Nada que el mueble ya tiene (una segunda alfombra, otra tele).
- Ninguna marca, logo, texto legible ni obra reconocible. Nada de personas ni
  mascotas.
- Nada de colores saturados ni de cosas brillantes que se lleven la mirada
  (cromados, espejos grandes, pantallas encendidas).
- Ventanas: no. La luz principal ya entra de costado "como de ventana"; una
  ventana dibujada en otro lugar la contradiría.
- Sillas alrededor de la mesa: no, taparían las patas y el canto de la mesa,
  que es lo que se configura.

## Cuánta decoración por nivel de calidad

`decorDensity` de `useQuality()` corta la lista de cada ambiente por
prioridad (de cuatro cosas: alta 4, media 3, baja 2):

| Nivel | Densidad | Qué se ve | Detalle |
| --- | --- | --- | --- |
| alta | 1 | todo | planta completa (53 mil triángulos) que pasa a la liviana desde 7 m; lámpara y banqueta con 48 lados |
| media | 0,7 | sin la última (la banqueta, la lámpara de pie o el cuadro del comedor) | igual que alta, 32 lados |
| baja | 0,4 | la alfombra y la planta (en el comedor, alfombra y colgante) | planta liviana (14 mil triángulos), 20 lados |

La oclusión horneada está en los tres niveles: cuesta una vez, en el
procesador, cuando el mueble deja de cambiar (con un placard de 2,4 m: unos
5200 texels entre pared y piso, ~130 ms de procesador medidos en este entorno
compartido, repartidos en pedazos de 4 ms), y en el nivel bajo es la única
oclusión que hay.
