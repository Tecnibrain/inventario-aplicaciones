# Inventario de Aplicaciones

Plataforma de gestión de software y cumplimiento. Se alimenta de Microsoft Defender
(Advanced Hunting) o de Microsoft Intune (informes exportados), o de los dos a la vez.
Carga un inventario exportado en Excel o CSV y lo convierte en un tablero de control:
cumplimiento por equipo y por aplicación, control de versiones, informes ejecutivos para
cliente y tendencias históricas.

**Todo el procesamiento ocurre en el navegador.** No hay servidor, no hay base de datos y
ningún dato sale del equipo de quien abre la página. El repositorio contiene la herramienta;
nunca el inventario.

---

## Uso

1. Abre la página (`index.html` en local, o la URL de GitHub Pages).
2. Arrastra el export de Intune, Configuration Manager o cualquier inventario en `.xlsx` / `.csv`.
3. La aplicación detecta las columnas sola y propone un estándar por aplicación.
4. Ajusta ese estándar en **Administración** y el resto del tablero se recalcula.

### Parches

La vista **Parches** dice en qué nivel va cada máquina. Se alimenta de dos sitios y conviene
saber cuál contesta qué:

- **La compilación de Windows** viene en el inventario y está para todos los equipos:
  `10.0.26100.9445`, y esos últimos dígitos son el parche del mes. Basta para saber quién va
  detrás de quién, y no hay que pedir nada.
- **El KB, su fecha y el upgrade de versión** llegan por una remediación. Es lo que convierte
  «va 14 compilaciones por detrás» en «lleva cuatro meses sin parchear», que es la frase que
  mueve a alguien. Sin esto, esas columnas salen vacías y la vista lo dice.

**El CSV de la remediación se arrastra tal cual**, sin convertir nada: el tablero lo reconoce
por sus cabeceras y lo desdobla al vuelo. Entiende dos formatos sin que haya que decirle cuál
es: el de `2-deteccion.ps1` y una línea legible del tipo `Win 24H2 build 26100.6899 |
Upgrade: SI el 2026-03-10 | Ultimas KB: KB5066835 2026-10-14`, por si ya tienes tu propio
script. Cada dato se saca por su forma y no por su posición, así que la redacción puede
cambiar sin que deje de leerse. Si el equipo reporta una compilación más alta que la del
inventario —normal: la remediación corre a diario y el export es del día que se hizo— el
tablero usa la más alta y lo avisa. `3-convertir.ps1` hace lo mismo desde PowerShell, para
quien quiera dejar el archivo preparado.

Al abrir un equipo, su ficha trae su propio bloque de parches: compilación, cuántas por detrás
va, el último KB con la fecha, cuándo se instaló el Windows que tiene y si llegó por upgrade o
limpio, más **la lista de KB aplicados**. Esos datos no cuentan como software: entran en el
modelo disfrazados de aplicación —es lo único que el tablero sabe guardar— y se les quita el
disfraz antes de evaluar cumplimiento o versiones. Un número de KB no es una versión que
cumpla o deje de cumplir nada.

**«Por detrás» se mide contra tu propio parque, no contra el calendario.** Si un equipo sale
con 7 por detrás, hay siete compilaciones más nuevas que la suya instaladas hoy en máquinas
tuyas de esa misma versión de Windows. No se traduce a meses a propósito: haría falta una
tabla de cada compilación con su día de publicación, Microsoft la cambia cada mes, y una
tabla vieja miente con más aplomo que no tener ninguna.

### Vulnerabilidades

La vista **Vulnerabilidades** es la otra mitad del control de software: el inventario dice qué
hay instalado, y esto dice qué se sabe de lo que hay instalado. Sale de la tabla
`DeviceTvmSoftwareVulnerabilities` de Advanced Hunting, con **un permiso de solo lectura**
(`ThreatHunting.Read.All`). No se escribe nada en Defender ni en Intune, no hay acción de
remediación por medio, y lo que cargues no sale de la página.

En **Origen de datos** hay dos consultas, y la diferencia importa:

| Consulta | Una fila por | Dice en qué equipo | Tamaño |
|---|---|---|---|
| `Vulnerabilidades` | equipo × aplicación × CVE | sí | la que más filas trae |
| `Vulnerabilidades (resumen)` | CVE | no, solo cuántos | cabe entera |

Cópiala en Advanced Hunting, exporta, y **arrastra el CSV tal cual**: se reconoce solo por la
columna `CveId`. La del detalle es la que llena la ficha de cada equipo; la del resumen sirve
para medir el parque entero cuando el detalle no cabe.

Un export de CVE trae la misma aplicación repetida una vez por vulnerabilidad. Eso **no** entra
así en el inventario: los CVE van a su propio almacén y al catálogo le llega una copia sin
instalaciones repetidas. Si no, un Chrome con treinta CVE contaría como treinta Chromes.

Lo que se calcula:

- **Por dónde empezar.** La misma actualización cierra muchos CVE a la vez, así que la cola se
  ordena por *equipos que arregla*, no por número de vulnerabilidades. Es la única ordenación
  que se traduce en trabajo.
- **Cuatro peldaños de severidad** —crítica, alta, media, baja—, contados sobre CVE
  **distintos**: un CVE que afecta a cuatrocientos equipos es una vulnerabilidad, no
  cuatrocientas.
- **Cobertura.** Cuántos de los equipos que conoce el tablero traen datos de CVE. Si el export
  venía troceado, aquí se ve.
- **En la ficha de cada equipo**, sus CVE ordenados por severidad y las actualizaciones que
  cierran lo crítico y lo alto.

Es una **foto, no un seguimiento**: un export dice qué hay hoy, no si una vulnerabilidad lleva
dos semanas o dos meses abierta. Para eso hacen falta exports fechados y guardados, que el
tablero compara en **Tendencias**.

### Bajarse cualquier tabla

Toda tabla del tablero lleva un botón **Excel** a la derecha de su buscador. Se lleva la tabla
**entera** —no las 60 filas que caben en pantalla— con el filtro de tabla y el orden que
tengas puestos, y añade una segunda hoja diciendo de dónde salió: qué tabla, de qué
aplicación o equipo, con qué filtros y de qué día.

El caso que más se usa: **Aplicaciones → una aplicación → Equipos con esta aplicación →
Excel** da la lista completa de máquinas que la tienen, con usuario, versión instalada,
versión de Windows y estado de cumplimiento.

### Cuando la pregunta no está en ninguna pantalla

Las vistas responden preguntas decididas de antemano. Para el resto está **Consulta libre**:
eliges por qué agrupar —hasta cuatro cosas a la vez: aplicación, versión, equipo, usuario,
versión de Windows, categoría, cumplimiento— y qué medir —instalaciones, equipos distintos,
aplicaciones, cumplen, no cumplen, % al día—, y sale la tabla. De ahí se baja en Excel o CSV.

Y se puede **filtrar dentro de la consulta**, con las condiciones que hagan falta. Cada una
es un campo, una comparación —empieza por, contiene, es exactamente, termina en, y sus
negativos— y uno o varios valores. Dentro de una condición los valores van en **o**:
`rbo, rvo` en «Equipo empieza por» trae los dos prefijos. Entre condiciones van en **y**:
cada una que añadas estrecha el resultado. Es como se pregunta de verdad —«los equipos que
empiezan por rbo o rvo» es una pregunta sobre el nombre, no dos— y dejar elegir y/o en cada
línea multiplicaría por tres las formas de equivocarse.

La prueba se hace una vez por **valor distinto**, no una por fila: en un parque de cuatro
millones de filas hay cuarenta mil nombres de equipo, así que son cuarenta mil comparaciones
y no cuatro millones. Dos condiciones sobre 14.000 filas tardan 4 ms.

La exportación lleva **el resultado entero**, no las filas que se ven en pantalla. El libro
de Excel incluye una segunda hoja con la consulta que lo generó: qué se agrupó, qué se midió
y qué filtros estaban puestos, para que el archivo se explique solo dentro de seis meses.

Las dimensiones que tus datos no traen salen en gris y no se pueden pulsar: un informe de
Intune no incluye área, cliente ni ubicación, y agrupar por algo que no existe daría una
tabla de una fila en blanco.

### Columnas que reconoce

Se detectan por nombre, en español o inglés, en cualquier orden:

| Rol | Nombres aceptados (ejemplos) |
|---|---|
| Equipo | `DeviceName`, `Equipo`, `Hostname`, `Computer` |
| Usuario | `UserName`, `Usuario`, `UPN` |
| Fabricante | `SoftwareVendor`, `Fabricante`, `Publisher` |
| Aplicación | `SoftwareName`, `Aplicación`, `Producto` |
| Versión | `SoftwareVersion`, `Versión`, `DisplayVersion` |
| Sistema operativo | `OSDistribution`, `Sistema Operativo` |
| Versión de Windows | `OSVersionInfo`, `Versión SO`, `Build` |
| Fecha | `Timestamp`, `Fecha`, `LastSeen` |
| CPE | `ProductCodeCpe`, `CPE` |
| Cliente | `Cliente`, `Empresa`, `Organización` |
| Área | `Área`, `División`, `Centro de costo` |
| Ubicación | `País`, `Ciudad`, `Sede`, `Región` — activa el mapa geográfico |

Solo son imprescindibles **aplicación** o **fabricante**. El resto habilita funciones extra.

---

## Cómo se calcula el cumplimiento

Cada aplicación tiene un estándar: **versión aprobada**, **versión mínima**, si es **crítica**,
si está **administrada** y si está **permitida**.

| Estado | Condición |
|---|---|
| 🟢 Cumple | La versión del equipo es igual o superior a la aprobada |
| 🟡 Requiere atención | Está entre la mínima y la aprobada |
| 🔴 No cumple | Está por debajo de la mínima, o la aplicación no está permitida |

Un equipo hereda el peor estado de sus aplicaciones.

### Dos decisiones de diseño que conviene entender

**El estándar propuesto no es la versión más alta detectada.** Aprobar siempre el máximo deja
el parque entero en rojo el primer día: en un inventario real casi ningún equipo está al máximo
en *todas* sus aplicaciones. La propuesta automática es percentil — aprobada = la versión más
nueva que ya tiene al menos la mitad del parque; mínima = la que cubre el 90 %. Si prefieres el
criterio estricto, hay un botón en Administración.

**El cumplimiento no se mide sobre todo el catálogo.** Un equipo corporativo lleva decenas de
librerías, controladores y componentes. Por defecto solo puntúan las aplicaciones que realmente
gobiernas: las **administradas**, las **críticas** y las **no permitidas** — igual que las
políticas de Intune. El alcance se puede ampliar a todo el catálogo desde Administración.

Las reglas propuestas automáticamente se marcan con ◇. **En cuanto editas una fila deja de ser
automática** y se respeta tal cual en las siguientes cargas.

---

## Qué se guarda y dónde

| Dato | Dónde vive | Persiste |
|---|---|---|
| Estándares, umbrales, categorías | `localStorage` del navegador | Sí, por navegador y origen |
| Histórico de lecturas (24 máx.) | `localStorage` del navegador | Sí |
| Inventario cargado | Memoria de la pestaña | No |

Para llevar tu estándar a otro equipo: **Administración → Exportar configuración (JSON)** y
luego **Importar** en el destino. El histórico todavía no tiene exportación.

Servir la página por HTTP (GitHub Pages, o un servidor local) hace el almacenamiento más
estable que abrir el archivo desde disco. Si el navegador bloquea el almacenamiento, la
aplicación sigue funcionando pero pierde la configuración al recargar.

---

## Exportación

| Formato | Contenido |
|---|---|
| `.xlsx` | Cuatro hojas: Resumen, Aplicaciones, Equipos, Inventario |
| `.csv` | Las mismas hojas en un solo archivo de texto |
| `.csv` original | Las filas cargadas, tal cual, con la selección aplicada |
| `.json` | La configuración del estándar |

El `.xlsx` se genera desde cero en el navegador (ZIP + CRC32 + deflate nativo), sin librerías.

Para PDF: botón **PDF**, que usa la impresión del navegador con estilos propios. En modo
Cliente imprime el informe ejecutivo.

---

## Conexión con Microsoft Defender

La fuente es **Microsoft Defender** (Advanced Hunting, tablas `DeviceInfo` y
`DeviceTvmSoftwareInventory`), por archivo exportado o por consulta directa.

### Por archivo

La consola limita las filas por exportación, así que un parque grande no cabe en una descarga.
La vista **Origen de datos** genera tres consultas que sí caben y que se fusionan entre sí:
parque, catálogo agregado y excepciones. La de excepciones lleva tu estándar dentro, como un
`datatable`, y solo baja lo que incumple.

Si tu consulta termina en `sort by`, el recorte cae siempre en el mismo tramo del alfabeto y el
análisis sale sesgado. La aplicación detecta ese caso y avisa.

### Por conexión directa

Con un **registro de aplicación** en Entra ID (cinco minutos, sin secreto) la página inicia
sesión con tu cuenta y consulta `security/runHuntingQuery` ella misma.

1. Entra ID → App registrations → New registration.
2. Plataforma **Single-page application**, con la URI de redirección que muestra la aplicación.
3. Permiso **delegado** de Graph `ThreatHunting.Read.All`, con consentimiento de administrador.
4. Pega el *Application (client) ID* y el *Directory (tenant) ID* en Origen de datos.

Es flujo de código con **PKCE**: no hay *client secret*, el token se emite a tu cuenta, vive en
`sessionStorage` y desaparece al cerrar la pestaña. La página solo ve lo que tú ya puedes ver.
El identificador de aplicación y el de directorio no son secretos: van en el código de cualquier
aplicación de página única.

> El flujo de autenticación **no ha podido probarse contra un tenant real**. El armado de las
> consultas, el troceado por lotes, la conversión de la respuesta y el manejo de errores sí
> están verificados con respuestas simuladas.

### Escala

Medido en Chrome: 70.000 filas cargan en 6 s (83 MB); 371.000 en 18 s (295 MB); dos millones
tumban la pestaña. Un parque de 27.000 equipos son ~1,3 millones de filas de detalle, así que
la vía practicable es **parque + catálogo agregado**, que cubre el 100 % del parque con unas
decenas de miles de filas. El detalle se añade solo donde hace falta.

---

## Conexión con Microsoft Intune

Camino alternativo, y en un punto **mejor que Defender**: los informes de Intune se entregan
como archivo, no como respuesta a una consulta, así que **no se aplica el tope de 100.000
filas**. El inventario completo sale entero y sin lotes.

El script `extraer-intune.ps1` pide el informe a
`deviceManagement/reports/exportJobs`, espera a que Intune lo genere, descarga el ZIP y deja
el CSV listo. Tres informes, que son las tres formas que el modelo sabe fusionar:

| Informe                | Forma      | Qué trae                                               |
| ---------------------- | ---------- | ------------------------------------------------------ |
| `DevicesWithInventory` | parque     | un registro por equipo inscrito                         |
| `AppInvAggregate`      | agregado   | aplicación + versión + número de equipos                |
| `AppInvRawData`        | detalle    | una fila por equipo y aplicación (millones; usa filtro) |

Permiso necesario: **`DeviceManagementManagedDevices.Read.All`**, uno solo, para los tres.

### El detalle crudo: arrástralo, aunque pese gigabytes

El problema nunca fue *leer* el archivo, fue *guardarlo*. `arrayBuffer()` reserva el fichero entero
y decodificarlo a texto lo **duplica**, porque las cadenas de JavaScript son UTF-16; además 1,7 GB
de texto pasan del tamaño máximo de cadena de V8, así que ni siquiera llega a fallar por memoria:
falla antes.

Recorrerlo, en cambio, no cuesta nada. Por encima de **400 MB** el archivo se lee **por trozos**:
se cuenta cada uno y se suelta, y lo que queda en memoria es el resumen. Con barra de progreso,
porque tarda.

Medido en Chrome con 414 MB y 1.276.473 filas de 26.863 equipos: **22 segundos**. Salen tres
fuentes de una sola pasada doble por el archivo:

| Sale | Forma | Contenido |
| ---- | ----- | --------- |
| parque | parque | un registro por equipo |
| catálogo | agregado | aplicación, versión y número de equipos |
| atrasados | detalle | *qué* equipo va por detrás del estándar |

Son **complementarias**: cada instalación cae en una y solo en una. En la prueba, 994.999 en el
catálogo + 281.474 atrasadas = 1.276.473, exactamente las filas leídas.

El estándar se siembra solo, entre las dos pasadas: la primera saca el catálogo, el tablero deduce
la versión aprobada de cada aplicación, y la segunda usa esa versión como corte.

**Si no caben todos los nombres**, el recorte se decide *antes* de la segunda pasada y **por
volumen**, no por el orden del archivo — recortar a mitad de lectura sesga igual que un `sort by`.
Las aplicaciones que queden fuera se dicen por su nombre y **siguen contadas en el catálogo**: solo
se pierden sus nombres de equipo, no sus instalaciones.

Y si luego quieres los nombres de una aplicación concreta, la ficha de esa aplicación trae un botón
que vuelve a recorrer el archivo solo para ella. La página guarda el `File`, que es un puntero al
disco y no ocupa memoria.

### La alternativa fuera del navegador

**`resumir-detalle.ps1`** hace lo mismo desde PowerShell, por si prefieres dejar los CSV en disco,
automatizarlo o compartirlos.

| Sale | Forma | Contenido |
| ---- | ----- | --------- |
| `resumen_catalogo.csv` | agregado | aplicación, versión y número de equipos |
| `resumen_parque.csv`   | parque   | un registro por equipo |
| `resumen_excepciones.csv` | detalle | *qué* equipo va por detrás del estándar |

Los tres son **complementarios**: cada instalación sale en uno y solo en uno, así que las cuentas
no se duplican al fundirlos. Hay que cargar los tres — con solo el catálogo verías únicamente lo
que ya está al día.

El corte de las excepciones es **tu estándar**, que viaja dentro del script: carga primero parque y
catálogo, deja que el tablero lo siembre, y descarga el script después. Si no hay estándar, el corte
es la versión más alta vista, que es durísimo y produce archivos enormes.

De los nombres de equipo solo se extraen los de lo que va **atrasado**: es lo que hace que de
gigabytes salgan megas. Cuando quieras los de una aplicación entera, al día incluida:

```powershell
.\resumir-detalle.ps1 -Ruta '...' -Completo 'Microsoft Edge'
```

Para acotar el tamaño hay dos mandos más, y ninguno recorta en silencio: `-TopApps N` se queda con
las N aplicaciones más instaladas, y `-Apps` filtra por nombre.

Va en C# compilado al vuelo: en PowerShell puro, un bucle de varios millones de vueltas tarda más
que todo lo demás junto. Lee el CSV respetando comillas, comas dentro de los campos y saltos de
línea dentro de un campo entrecomillado — los tres casos aparecen en nombres reales de aplicación.

### Lo que Intune no trae

- `EndOfSupportStatus`: el software fuera de soporte.
- Vulnerabilidades y CVE. Eso solo está en Defender, y es lo que llena la vista
  **Vulnerabilidades**.
- Los equipos con sensor de Defender que **no** estén inscritos en Intune.

Por eso las dos fuentes no se sustituyen, se complementan: **cárgalas juntas** y el tablero las
funde en un solo modelo.

### Diferencias prácticas frente a Defender

- No hay KQL. El filtro del informe es **OData**, y cada informe admite campos distintos; si uno
  falla, el script avisa de que el filtro puede ser el culpable.
- El informe tarda: `AppInvRawData` de un parque de 27.000 equipos puede pasar de diez minutos
  generándose. El script espera solo.
- El enlace de descarga viene firmado por Azure y **no lleva cabecera de autorización**: el
  almacenamiento la rechaza si la ve.

> Probado contra respuestas simuladas y con el parser de PowerShell 5.1. **No se ha ejecutado
> contra un tenant real**: la detección de columnas sí está verificada con las cabeceras exactas
> de los tres informes.

---

## Desarrollo

`index.html` es un archivo generado. **No lo edites a mano**: se ensambla desde `build/`.

```
build/
  00_head.html      cabecera y tipografías
  10_css_base.css   sistema de diseño (color, tipografía, componentes)
  20_css_app.css    shell, navegación, vistas, semáforos
  05_body.html      marcado estático
  30_engine_io.js   lectores XLSX/CSV, fechas, detección de columnas, modelo
  40_engine_viz.js  agregación y motor de gráficos SVG
  50_core.js        estado, rutas, catálogo de estándares, cumplimiento, histórico
  60_views_a.js     resumen, cumplimiento, aplicaciones, equipos
  60_views_b.js     versiones, tendencias, mapas, informe, administración
  70_app.js         navegación, exportación, interacción, carga de archivo
```

Para regenerar `index.html`, concatena los fragmentos en ese orden:

```bash
python build.py
```

Sin dependencias externas: ni frameworks, ni CDN, ni paquetes. La única petición de red son
las tipografías de Google, con pila de respaldo si no hay conexión.

---

## Privacidad

- El inventario **nunca** se envía a ningún servidor: se lee con `FileReader` y se procesa en memoria.
- No hay telemetría, analítica ni cookies.
- Publicar esta herramienta no expone datos de nadie: quien la abre carga su propio archivo.
- `.gitignore` excluye `*.csv`, `*.xlsx` y `*.json` precisamente para que ningún inventario ni
  catálogo de cliente acabe en el repositorio por descuido.

## Licencia

MIT — ver [LICENSE](LICENSE).
