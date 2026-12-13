## Mapa compuesto únicamente por notas (esquema 20)

A partir de esta versión, cada **elemento de la jerarquía visual** del mapa
es una nota editable con el mismo editor de título, texto, enlaces, documentos
e imágenes. No existe una pantalla separada de detalles de concepto.

Internamente se conserva `ConceptNode` solo como el registro de geometría,
color, padre y líneas de conexión. El nuevo campo `primary_note_id`
apunta a un registro ordinario de tipo `note` en `__SYSTEM_TASKS__`.

La migración de los mapas anteriores es **automática, estable e idempotente**:
- Para cada elemento antiguo se genera una nota primaria con su mismo título.
- Se mantienen los IDs de la estructura, jerarquías, posiciones, anchuras y colores.
- Se conservan todas las notas previamente vinculadas como tarjetas
  individuales, con sus adjuntos y posiciones personalizadas.
- La migración no copia ni duplica las notas antiguas en los siguientes guardados.
- Al eliminar una nota primaria, desaparece su nodo y los hijos pasan al nivel
  inmediatamente superior, sin borrar su contenido.
- Los elementos nuevos guardan nota y estructura conjuntamente.

El botón `+` superior crea una nota de primer nivel; el botón `+` de una
nota permite crear una nueva nota o relacionar una nota existente. Al hacer
clic en un nodo se abre el editor de esa nota; el modo de arrastre y la
reorganización de conexiones siguen disponibles.

**Zoom y enfoque:** `fitContent()` ahora se ejecuta al entrar al mapa
por primera vez o al pulsar **Centrar**. Al iniciar la aplicación o cambiar de
categoría, el centrado automático espera a que el tamaño del lienzo y las
medidas de las tarjetas se estabilicen para aplicar el mismo encuadre de
**Centrar**. Mover, editar o crear una nota no
recalcula el zoom. Al maximizar, restaurar o redimensionar la ventana, o al
cambiar la escala del monitor, el mapa se vuelve a centrar y ajusta su zoom
al espacio disponible mientras el ajuste automático esté activo. Usar
`Ctrl + rueda` o los botones de zoom pausa ese ajuste: los cambios de ventana
conservan la escala y la zona central que se estaba mirando. Pulsar **Centrar**
o abrir otro mapa reactiva el ajuste automático. Se espera a que el encuadre se estabilice durante
150 ms y a que terminen los gestos de arrastre activos para evitar saltos.
Abrir paneles o ajustar la barra lateral conserva el punto central y la
escala elegidos. Se mantiene `Ctrl + rueda` y `Espacio + arrastrar`.

### Precauciones

- Antes de ejecutar una versión que migre los datos, conservar una copia
  completa de `data.json` y de los respaldos existentes.
- Abrir y comprobar varias notas antiguas tras actualizar. Los campos nuevos
  tienen valores predeterminados seguros.
- El almacenamiento de documentos pequeños continúa usando Data URLs dentro
  del archivo de datos; no cambia en esta actualización.

# Tarjetas de notas dentro del mapa de conceptos

Esta actualización muestra las **notas ya vinculadas a conceptos** directamente
como tarjetas conectadas por curvas en el mapa, sin necesidad de entrar
al concepto. Mantiene la vista de detalle anterior para tareas avanzadas.

## Interacciones

- **Arrastrar un concepto:** cambia su posición, sin alterar sus relaciones.
- **Arrastrar una nota por la tarjeta:** mueve la tarjeta; su posición se guarda
  independientemente para cada relación concepto–nota.
- **Arrastrar el conector lateral de una nota hasta un concepto:** cambia la
  relación actual sin duplicar la nota ni modificar sus otros enlaces.
- **Arrastrar el conector lateral de un concepto:** cambia su padre; no se
  admiten ciclos ni relaciones entre categorías distintas.
- **Botón + de un concepto:** menú para nuevo subconcepto, nueva nota, o
  relacionar una nota existente.
- **Clic en título o “Ver nota completa”:** abre un editor amplio encima
  del mapa para texto, enlaces, documentos e imágenes.
- **Espacio + arrastrar / Ctrl + rueda / Centrar:** navegación del lienzo,
  ahora incluyendo el tamaño y la posición de las tarjetas de notas.

## Datos existentes

No se reemplazan los registros `__SYSTEM_TASKS__` ni se crean notas
duplicadas. Las tarjetas se generan a partir de los `linked_note_ids`
ya almacenados en cada `ConceptNode`, incluso cuando sus notas pertenecen
originalmente a otra categoría.

Si un concepto antiguo no tiene `note_positions`, las notas se colocan
automáticamente, conservando los IDs originales; solo se guarda la posición
cuando el usuario arrastra una tarjeta. Las notas relacionadas con más de un
concepto pueden tener una tarjeta independiente por relación.

El esquema pasa de 18 a 19. Se agregan campos opcionales con valores
predeterminados para los datos antiguos:

- En notas: `links` y `documents`, además de `images` ya existente.
- En conceptos: `note_positions`, indexado por el ID de nota.

Al actualizar notas desde la interfaz tradicional, los enlaces y documentos
se conservan aunque ese editor todavía no tenga controles para gestionarlos.
La eliminación de una relación **no elimina** la nota compartida.

## Adjuntos

Los enlaces admiten HTTP y HTTPS. Los documentos e imágenes se guardan
**localmente** en el archivo de datos como Data URL. Se limita la importación
a 8 MB por archivo y aproximadamente 24 MB acumulados por nota, para
proteger la capacidad de respaldo. La exportación utiliza el diálogo local
para guardar archivos.

En el editor de notas también puedes adjuntar imágenes copiadas de otra
aplicación o una captura de pantalla con **Ctrl+V**, incluso desde el campo
de contenido. Aparecen en la sección **Imágenes** y se conservan al pulsar
**Guardar nota**. Se mantienen los mismos límites de tamaño y la opción
de seleccionar archivos; el texto copiado se sigue pegando normalmente.
También se puede guardar una nota que contenga únicamente imágenes.

Estos límites no equivalen a un gestor de archivos grandes; para archivos
de mayor tamaño conviene incorporar referencias externas o almacenamiento
de adjuntos independiente.

## Etiquetas del mapa

El botón de etiquetas está debajo del botón de tareas, en la esquina superior
derecha. Abre un panel con búsqueda, selección múltiple y el número de notas
del mapa que contiene cada etiqueta. Al marcar varias etiquetas, se conservan
con opacidad completa las notas que contienen cualquiera de ellas; las demás
notas y las conexiones se atenúan sin desaparecer ni cambiar de posición.
«Limpiar filtro» restaura la opacidad. Cerrar el panel con la X, Escape o un
clic fuera del panel conserva el filtro; cambiar de mapa lo limpia. El clic
fuera del panel permite continuar seleccionando o moviendo elementos.

Para asignar etiquetas, selecciona una o varias notas con un rectángulo de
selección o con Ctrl+clic. «Etiquetar selección» en el menú de clic derecho abre el panel en modo de
asignación. También se puede pasar entre «Resaltar mapa» y «Etiquetar selección»
desde el panel. Marca etiquetas para añadirlas a todas las notas seleccionadas
y desmárcalas para quitarlas; «Aplicar» guarda el conjunto en una sola operación
sin reemplazar las demás etiquetas de cada nota. El estado parcial indica que
solo algunas notas seleccionadas tienen esa etiqueta. Las tarjetas duplicadas
de una misma nota se cuentan y actualizan una sola vez; el bloque de categoría
no recibe etiquetas. El editor de notas del mapa ya no contiene esos controles.

El panel permite crear etiquetas sin asignarlas; al crearlas en el modo de
asignación quedan marcadas para aplicarlas a la selección. También permite
eliminar una etiqueta de toda la aplicación, con confirmación.
Los nombres y las asignaciones se guardan en el
respaldo JSON; el catálogo compartido usa `__SYSTEM_NOTE_TAGS__` (esquema 21).
Los datos anteriores se migran conservando las etiquetas de sus notas.

## Archivar notas del mapa (esquema 22)

Selecciona una o varias notas arrastrando un rectángulo sobre el lienzo o con
Ctrl+clic. Haz clic derecho sobre la selección y elige **Archivar**. El mismo
menú ofrece **Etiquetar selección** y **Crear grupo**; las tres acciones se
encuentran únicamente allí para mantener despejada la barra superior. El bloque de categoría
no se archiva. Un clic derecho sobre una nota sin seleccionar la toma como
selección individual.

Las notas archivadas se ocultan con su rama y sus conexiones, con una transición
suave hacia su origen. La nota padre muestra un botón circular café/naranja
con un ícono de archivo y la cantidad de ramas archivadas directamente en ella.
Las notas de primer nivel y las notas asignadas directamente a un grupo se
recuperan desde el ícono del bloque principal.

El ícono abre una ventana con búsqueda, vista previa y opciones para restaurar
una nota o todas las ramas de ese origen. Al restaurar, vuelven las conexiones
y las posiciones anteriores, sin cambiar el zoom. Las notas que ya estaban
archivadas dentro de una rama conservan su estado al restaurar la nota padre.
Seleccionar a la vez una nota y sus descendientes archiva la rama una sola vez.

El archivo se aplica a cada aparición en el mapa: una nota compartida puede
seguir visible en otras ramas. El contenido, los adjuntos, las etiquetas y las
relaciones permanecen intactos. Los indicadores `archived` y `archived_note_ids`
se conservan tanto en el guardado local como en los respaldos JSON. Los mapas
anteriores reciben valores predeterminados sin ocultar notas. Las animaciones
de las tarjetas respetan la preferencia de movimiento reducido del sistema.

### Posición del ícono de archivo (esquema 23)

El ícono café/naranja se puede arrastrar libremente en cualquier dirección
alrededor de su nota de origen. La conexión sigue su posición y el arrastre
respeta el zoom actual. Un clic sin arrastrar abre las notas archivadas;
Escape o una cancelación del puntero cancela el movimiento sin guardarlo.

La posición se guarda respecto al centro de la nota padre en
`map_archive_offsets` de la categoría: acompaña al padre cuando se mueve y
se conserva al reabrir el mapa o restaurar y volver a archivar notas.
«Centrar» incluye los íconos que se hayan desplazado lejos del resto del mapa.

## Validación

```powershell
pnpm install --no-frozen-lockfile
pnpm check
pnpm run test:concepts
pnpm run test:concept-notes
pnpm run test:concept-note-links
pnpm run test:concept-archive
pnpm build
cargo test --manifest-path src-tauri/Cargo.toml
pnpm run tauri dev
```

La ejecución automatizada verifica estructura, migraciones y compilación.
El comportamiento con mouse, diálogos nativos y documentos reales requiere
una prueba interactiva en Windows.
