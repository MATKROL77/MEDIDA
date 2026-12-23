# NOTAS: desvíos de MEDIDA (Umbral_exp) respecto del estándar

Referencia: el doc "Umbral – Base y estándares"
(https://claude.ai/artifact/Mszt1nzVFWHPid8hJcLsjs), desde el 23-dic-2026.
Orden de prioridad: lo que pide Matías en el momento, después ese doc,
después el MANUAL de la Fábrica (`docs/fabrica/MANUAL.md` en tragro).

MEDIDA es anterior al estándar. Es el sitio propio de Umbral_exp, con 7
configuradores de muebles, y no la demo de un fabricante. Lo que sigue no se
cambió: se anota para decidir. No se audita acá contra las 14 funciones
obligatorias ni contra la familia de interfaz completa.

| Tema | Estándar | MEDIDA hoy | Por qué |
| --- | --- | --- | --- |
| Base de código (§1) | Toda demo nueva parte de Fibo | Viene de `configurador/` de Investig, migrada con su historial | Es anterior a la regla |
| Interfaz (§2) | Familia Umbral: visor a la izquierda, panel con pestañas Configurar / Datos técnicos, tarjeta de precio flotante, comparador, barra del visor | Interfaz propia: barra de vistas abajo, panel de opciones, "Mis diseños" | Anterior a la familia. No se revisó punto por punto |
| Leyenda DEMO (§7) | Visible | Sin leyenda DEMO | `CLAUDE.md` (Matías): la marca es Umbral_exp, identifica al software y no representa a un fabricante |
| Piel (§8) | Colores del cliente | Piel Umbral_exp | No hay cliente: es el sitio de la marca |
| Precio (§5) | Sin la palabra "orientativo"; botón "Enviar pedido" | Precios de muestra rotulados "orientativos" (en `Configurator.tsx`, `FurnitureConfigurator.tsx`, `Workshop.tsx`, `share.ts` y términos); botón "Pedir cotización" | `CLAUDE.md` pide marcar los precios de muestra como orientativos; "Pedir cotización" sale de la auditoría del 26-nov |
| Datos (§5) | Un JSON por proyecto como única fuente | Opciones y reglas en TypeScript (`src/lib/`) | Anterior a la regla |
| Curva de tonos (§3) | AgX | Neutra | Probado el 28-nov: AgX lavaba la madera y agrisaba el blanco (`docs/rendimiento/fase-6.md`) |
| Recursos (§4) | ≤ 2,5 MB en calidad baja | 2,9 a 3,4 MB hasta que aparece el mueble (`bench/fase-6-bytes-*.json`) | La meta del plan de render era ≤ 4 MB |
| JS inicial (§4) | ≤ 60 KB gzip, 3D aparte ≤ 280 KB | Sin medir contra ese tope: en la carga de un configurador se transfieren unos 0,8 MB de JS en total | Pendiente medir por separado |
| Draw calls (§4) | ≤ 150 | Placard en L con decoración: 153 en el cuadro más cargado, sumando todas las pasadas; la pasada principal, ≤ 79 | Medido el 29-nov |
| fps (§4) | 60 en compu, 30 en celular | Sin medir en placa real | Falta `npm run bench -- --headed --gpu` en una PC |
| Indexado (§7) | Sin indexar | Se indexa, con sitemap y robots; la edición en desarrollo no | Es el sitio público de la marca |
| Entregables (§7) | FICHA, SUPUESTOS, NOTAS y CREDITS | Créditos en `docs/assets-credits.md`; estado en `MEDIDA_ESTADO.md`; sin FICHA ni SUPUESTOS | No hay fábrica de la que salgan datos publicados |
| Auditoría (§6) | Auditoras independientes hasta 0 pendientes | El plan de render se verificó con pruebas, mediciones y capturas, no con una ronda del §6 | Pendiente |

## Reglas de Matías de este trabajo (para sumar al doc)

Del plan de render (26 al 29-nov):
- Si una técnica no rinde en un nivel de calidad, se apaga en ese nivel y no se
  borra.
- El despiece no cambia ni un milímetro con los cambios visuales: los
  chaflanes van hacia adentro y la prueba del despiece pasa sin regenerarse.
- No se pasa a la fase siguiente si la actual no cumple su criterio.
- Nada de granulado en la imagen.
