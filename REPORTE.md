# Reporte: 3DGoblinDev (web + tools)

Fecha: 2026-11-24. Revisión local (servidor en `localhost:8123`), desktop 1366×900 y móvil 375×812.

## 1. Opinión general

La web tiene personalidad, cosa que pocos portfolios de game designer consiguen. La rana, los nenúfares, el tono "goblin" y las tools con estética propia (Y2K, cripta, pergamino) hacen que se recuerde. Al mismo tiempo, la home cumple lo que pide un portfolio: dice quién eres, qué haces y dónde estás, tiene tres CTAs claros (jugar, contratar, tools), cifras (50 proyectos, 10+ años, 10+ jams, 3 plataformas), un juego destacado, CVs descargables y premios. Contactar a un estudio o un cliente le lleva menos de un scroll.

Puntos fuertes:
- Navegación coherente: el mismo header y footer en todas las páginas.
- Casi todo el texto de cuerpo usa IBM Plex Mono a 14–19 px sobre paneles oscuros opacos, y el contraste pasa WCAG AA en casi todo (medido automáticamente).
- Las 190+ imágenes tienen `alt` y casi todas usan `loading="lazy"`.
- No hay scroll horizontal en móvil y la home se ve bien en vertical.
- Las tools son un diferencial real. Dice Lab y Grimoire hablan directamente de tu perfil de diseñador.

Puntos débiles:
- **Peso**: `Images/` ocupa **150 MB**. Las miniaturas suman 22 MB, y algunas son GIFs enormes: `fish_th.gif` 4,9 MB, `sisyphus_th.gif` 2 MB, `blackout_th.gif` 1,6 MB. En el portfolio hay capturas GIF de hasta 10 MB (`fish_s3.gif`). Con lazy loading se nota menos, pero en móvil con datos se nota mucho.
- **Texto sobre el fondo de nenúfares**: algunos párrafos van directamente sobre el patrón, sin panel detrás ("The Den – My little corner of the internet…", el intro de "Tools & toys" en la home y el intro de `more.html`). Con un patrón tan cargado se leen mal.
- **Líneas largas en monoespaciada**: en `about.html` los párrafos llegan a unos 95–100 caracteres por línea. En mono lo cómodo son unos 65–75.
- **Nav en móvil**: se desplaza en horizontal y deja ocultos itch.io, More y Contact sin ninguna pista visual. Contact es justo el enlace que más importa.
- `portfolio.html` pesa 149 KB de HTML con 152 imágenes y mide 9.400 px de alto. Funciona, pero es largo.
- Restos: `Tests/` (prototipo TriPeaks publicado), `juegos.html` (redirección vieja), `Images/·DGoblinDevLogo.png` (nombre raro, duplicado del logo).

## 2. Puntuación de legibilidad: **7.5 / 10**

| Criterio | Nota | Comentario |
|---|---|---|
| Contraste | 8.5 | Pasa AA en paneles. Falla solo en el texto sobre nenúfares y en hints de algunas tools |
| Tamaño de letra | 8 | Cuerpo 14–19 px. Solo un 5 % (home) y un 10 % (about) del texto baja de 13 px |
| Tipografía | 7 | Mono legible. La Orange Juice y el blackletter se quedan en títulos, bien. La mono en párrafos largos cansa |
| Longitud de línea | 6.5 | About y algunos bloques quedan demasiado anchos |
| Jerarquía | 7.5 | Títulos claros. En la home faltan h2 semánticos en varias secciones (solo hay 3 h1/h2) |
| Móvil | 7 | Se adapta bien, salvo la nav oculta |
| Fondo / ruido visual | 6.5 | El patrón de nenúfares detrás del texto suelto resta (corrección: no está animado; esa animación era de un `style.css` que ya no usa ninguna página) |

Arreglos rápidos que la subirían a ~8.5:
1. Poner un panel semitransparente detrás de todo el texto que hoy va suelto sobre los nenúfares.
2. Añadir `max-width: 70ch` a los párrafos de About y Portfolio.
3. En móvil, partir la nav en dos filas, o fijar "Contact" siempre visible.
4. Respetar `prefers-reduced-motion` (fondo fijo tipo parallax y scroll suave).

## 3. Las tools

| Tool | Qué es | Código | UX | Veredicto |
|---|---|---|---|---|
| 📖 Grimoire | Biblioteca de game design desde Notion, vía Worker | 8 | 8 | La mejor. Pulir robustez |
| 🎲 Dice Lab | Probabilidades exactas de sumas de dados | 8 | 7 | Gran base. Le faltan las mecánicas que usa un diseñador de verdad |
| ▓ ASCII Mosaic | Imagen → ASCII/mosaico de tiles | 8 | 7 | Sólida. Puede congelar la pestaña |
| ▒ Dither Engraver | Dithering con paletas, export, GIF | 7.5 | 6.5 | Muy completa. Algún bug de error desbocado |
| 📜 Mission Board | To-do medieval con sync opcional a Notion | 7 | 7 | Bonita. Tiene un tema de seguridad/datos que revisar |

### 📖 Grimoire
- Si el Worker falla y no hay caché, el usuario espera **15 s sin feedback** y luego solo ve un mensaje. No hay `grimoire.json` estático de respaldo.
- Las URLs de bloques image/bookmark/file/embed se escapan, pero no se valida el esquema (`javascript:`) (`library/library.js:249-256`). `icon` se inserta sin escapar. El riesgo es bajo porque el Notion es tuyo, pero comparte origen con el token del Mission Board.
- El lector (`role=dialog`) no gestiona el foco.
- Mejoras: snapshot estático más timeout de 5 s con spinner; navegación ← → entre entradas en el lector; compartir "mi estantería" por URL.

### 🎲 Dice Lab
- Matemática correcta (convolución exacta, tirada con `crypto` sin sesgo).
- **Límite serio**: solo admite dados de 4 a 30 caras (`dados.html:401`), así que no hay d2, d3 ni d100, y tampoco modificadores ±N.
- Mejoras por valor/esfuerzo:
  1. Modificador ±N y d2/d3/d100 (casi gratis).
  2. Notación escrita (`4d6kh3+2`) y compartir por URL.
  3. Keep highest / drop lowest, ventaja/desventaja.
  4. Pools de éxitos (cuántos dados ≥ X), explosivos.
  5. Comparar dos tiradas: P(A > B), superponer distribuciones.

### ▓ ASCII Mosaic
- Todo corre en el hilo principal. Con tile=1, Braille y rejilla 4×4 la pestaña se congela.
- Si falla la carga de una spritesheet no hay try/catch, y el usuario no ve nada (`ascii-mosaic/index.html:327`).
- Los hints van a #4f6a96 a 12,5 px (~3,5:1) y las leyendas a 9 px.
- Mejoras: Web Worker o aviso de coste; guardar ajustes y presets por URL; export HTML/ANSI con color.

### ▒ Dither Engraver
- Con **Strength > 1** el error de difusión no se acota y salen rayas (`dither/index.html:568, 614`).
- Exportar a 8× una imagen grande supera el límite de canvas: `toBlob` da `null` y la descarga falla.
- "Source size" escala por un factor no entero, así que los píxeles salen irregulares.
- `URL.createObjectURL` nunca se revoca (`tools-theme/tool-ui.js:53`). La fuga afecta también al ASCII Mosaic.
- Mejoras: presets PICO-8/NES/C64/GB/ZX e import de paletas Lospec; zoom y pan con comparador antes/después; Worker; recordar ajustes.

### 📜 Mission Board ⚠️
- **Token de Notion**: se guarda en `localStorage` y viaja por **tu Worker de Cloudflare** en cada petición. El formulario dice "saved only in this browser" (`mission-board/index.html:106`), y para un visitante que pegue su clave eso es engañoso. El código del Worker no está en el repo, así que conviene comprobar que solo expone las rutas necesarias.
- **Pérdida de datos al mover**: `copyBlock` ignora los hijos que no son to_do/texto (imágenes, código…) y después se borra el original (`mission-board/notion.js:161-167, 192`). Notion lo manda a la papelera, que se puede recuperar, pero el usuario no lo sabe.
- 🔥 (quemar) borra sin confirmación ni deshacer. En Notion archiva el subárbol entero.
- `fetch('/api/status')` provoca un 404 en cada carga en Neocities.
- Mejoras: deshacer al quemar; texto honesto sobre el Worker; abortar el movimiento si hay hijos no soportados; export/import JSON.

## 4. ¿Mejorar o hacer una nueva?

Recomendación: **primero un sprint corto de arreglos** (Mission Board, Dither, el respaldo del Grimoire), y después **llevar Dice Lab al siguiente nivel en lugar de empezar de cero.** Es la tool que mejor vende tu perfil de systems/puzzle designer, y con keep/drop, pools y comparación pasa de calculadora a herramienta de referencia.

Ideas de tool nueva que encajan con tu perfil:
- **Card Odds / Deck Lab**: probabilidad de robar X cartas de un tipo en N robos (hipergeométrica), mulligan, curvas de maná. Complementa Dice Lab y tú ya has hecho juegos de cartas (Ludus Fatidicus, Mycelium Heaven duel).
- **Economy / Progression Curve Sandbox**: curvas de XP, coste y recompensa con fórmulas editables, gráficas y export CSV para el motor. Tienes "Economy Balancing" en tus skills.
- **Print & Play Sheet Builder**: CSV → hoja de cartas imprimible A4 con marcas de corte. Tienes PnP en tu portfolio.
- **Palette/Sprite Pack**: unir Dither y ASCII con un exportador de spritesheets. Menos prioritario, porque esas dos ya cubren el hueco.

## 5. Arreglado (2026-11-24)

- **Mission Board**: mover una misión con hijos no soportados (imágenes, código…) ahora se rechaza sin tocar nada; quemar una misión con subtareas pide confirmación; el aviso del token explica que pasa por el Worker; `/api/status` solo se consulta en localhost (adiós al 404 en Neocities); `localStorage` lleno ya no rompe la app; el puente de Notion se recupera si tarda en arrancar y cada petición tiene un timeout de 30 s.
- **Dither Engraver**: la fuerza de difusión se limita a lo que aguanta cada kernel (se acabaron las rayas con Strength > 1); el export usa escalas enteras y se reduce solo si supera el límite de canvas; fallo de `toBlob` avisado; el parseo de hex ya no acepta palabras como "add"/"bed"; aviso al intentar dejar menos de 2 colores.
- **ASCII Mosaic**: aviso si una spritesheet o tile no es una imagen; tope de coste para que la pestaña no se congele (con mensaje de qué bajar).
- **Compartido** (`tools-theme/tool-ui.js`, `crypt.js`): las imágenes cargadas liberan su blob URL (sin fuga de memoria).
- **Grimoire**: URLs de bloques solo `http(s)` (bloquea `javascript:`); `icon` e ids escapados; datos con formato raro ya no rompen el render (bug encontrado al probar); barajado sin sesgo; el puente tiene timeout por petición (antes podía quedarse colgado para siempre si el Worker no contestaba).

Pendiente: revisar el código del Worker de Cloudflare (no está en este repo) y los arreglos de legibilidad/peso de imágenes de la sección 2.

## 6. Dice Lab mejorado (2026-11-24)

- Dados de **d2 a d100** (antes d4–d30), `d%` incluido.
- **Modificador ±N** (hasta ±999) que se suma al total, a la media y a todas las tablas.
- **Keep highest / lowest** con un tipo de dado (hasta 20 dados): ventaja, desventaja, 4d6 drop lowest… Cálculo **exacto** (verificado contra fuerza bruta, error ~1e-16; 4d6kh3 → media 12.2446). En la tirada, los dados descartados salen tachados.
- **Notación escrita**: `3d6+1d8-1`, `2d20kh1`, `4d6dl1`, `d%`, con mensajes claros si algo no se entiende.
- **Compartir por enlace**: la URL se actualiza sola (`dados.html#4d6kh3+2`) y al abrirla carga esa tirada.
- Botones rápidos: Advantage, Disadvantage, 4d6 drop lowest.

Siguiente nivel posible: pools de éxitos (contar dados ≥ X), dados explosivos y comparar dos tiradas (P(A > B)).

## 7. Legibilidad mejorada (2026-11-24)

- **Placa oscura** detrás de todo el texto de tamaño normal que iba suelto sobre los nenúfares: intros de secciones de la home ("Tools & toys", "The Den"), intro de More, subtítulos de página, intro del Tech Test, separadores de año, etiquetas de filtros y el contador del carrusel. Comprobado con un script: en las 5 páginas ya no queda texto < 24 px sin fondo.
- **About**: párrafos limitados a 66 caracteres por línea (antes ~100).
- **Menú móvil**: en vez de una fila deslizable que escondía itch.io, More y Contact, ahora se reparte en filas y se ven los 7 enlaces. En móvil la cabecera deja de ser fija para no comer pantalla.
- **Menos movimiento**: con `prefers-reduced-motion` se quita el fondo fijo y el scroll suave de los carruseles.

Nueva puntuación estimada de legibilidad: **8.5 / 10**. Lo que falta para el 9: peso de imágenes (GIFs de miniatura de hasta 5 MB) y los h2 semánticos de la home.

## 8. Imágenes optimizadas (2026-11-24)

- 82 imágenes pasadas a **WebP** (los GIF animados a WebP animado), con las miniaturas a máx. 640 px de ancho y las capturas a máx. 1280 px. **132 MB → 35 MB** en esos archivos; `Images/` pasa de 150 MB a 58 MB.
- Calidad comprobada: estáticas indistinguibles en comparación lado a lado; animaciones con la misma duración y ≤0,3 % de píxeles con diferencia visible.
- Solo se sustituyó cuando el ahorro era ≥30 %. Se quedaron como estaban (WebP no mejoraba): `frogcremental_s2.gif`, `frogcremental_th.gif`, `hamilball_s1.gif`, `polterdates_s2.gif`, `sisyphus_th.gif`, `ecce_mors_s3.png`.
- `og:image` (vista previa al compartir en redes) sigue apuntando al GIF original, que se conserva en `Images/`.
- Originales movidos fuera del sitio, a `C:\dev\neocities-3dgoblindev-originals` (126 MB), con `mapping.json` (qué archivo pasó a cuál).
- Sin usar en ninguna página (no se han tocado): `Images/me.png` (2,5 MB), `Images/portfolio/darg_s.png`, `Images/portfolio/frogcremental_s1.gif`.
- La home, cargando todas sus imágenes, baja a ~9 MB (las 6 animaciones del carrusel destacado pasaron de 18,7 MB a 6,2 MB).

## 9. Mazo "Draw a Game" y repaso de textos (2026-11-24)

**Mazo de cartas** (`portfolio-deck.js` + estilos al final de `portfolio.css`), en el portfolio después de "Featured Projects":
- Clic en el mazo → la carta se voltea y muestra un juego recomendado (imagen, etiquetas, la frase de su tarjeta, "Read more" que abre su tarjeta y el enlace para jugar). No repite hasta vaciar el mazo; "↻ Shuffle" lo rebaraja.
- Los datos se leen de las tarjetas del portfolio, así que no hay nada duplicado. **Para elegir qué juegos entran**, edita la lista `RECOMMENDED` al principio de `portfolio-deck.js` (ahora hay 19, elegidos por mí: revísala).

**Textos** (66 cambios en `portfolio.html`, comparando con itch.io y Steam):
- Datos: Mycelium Heaven salió en **feb 2025** (no 2024); título "Masc, Mask & Masked!" unificado en todo el sitio; créditos que faltaban (Raúlo Cáceres en Ludus, Korah en Stella y ECCE MORS, MolluarDawson en Dumb Goblin DS, modelos de Sketchfab en Happy Seal); nombres de jams (JaénJam II, SummerJam Granada 2025, Devs vs Novatos 2.0, 48-word RPG Jam); "Hamilball vs William Afton", "NewsPapers, Please"; Echar de menos ya no dice "playable in browser" (itch solo tiene descargas).
- Tono: fuera las frases de folleto (Stella, About Me, premios, Mycelium, Ludus, PolterDates, Happy Seal…), en primera persona y frases cortas, como en about.html.
- Erratas: Chariot, Cthulhu, Scribblenauts, because, and, ~2 years, FNAF/RPG/3D en mayúsculas, HTML roto en Grateful at the gym y en Crazy Car.
- Copia del portfolio anterior en la carpeta temporal de la sesión (por si hay que deshacer algo).

**Pendiente de tu respuesta (no lo he tocado):**
1. Cifras que se contradicen en la misma página: stats "50 projects / 10+ jams", premios "20+ jams", bio "20+ published games" (itch tiene ~45).
2. Mycelium Heaven en Switch/PlayStation: Steam e itch solo dicen Windows; publisher Dojo System no aparece. 120 niveles y finalista Devuego tampoco se pueden comprobar fuera.
3. Hoppity Jesters: itch dice co-op en un solo mando, sin versus ni cadena; el portfolio habla de cadena y versus.
4. Hamilball: el portfolio dice "solo en 4 días"; itch dice proyecto final de una clase del máster.
5. Dumb Goblin DS: ~10 días (portfolio) frente a ~48 h (itch).
6. NewsPapers, Please: está en el grupo 2023 con fechas de julio 2022; "2 days" pero del 28 al 31; la mención de Femdevs no está en itch.
7. Stella Amoris: itch acredita la ilustración a Korah; el portfolio dice que hiciste los fondos. Aclarar quién hizo qué.
8. Inglés británico y americano mezclados ("Recognised" / "favor", "Customizing"): elegir uno.
9. Faltan en el portfolio: "Mi TFG" (está en itch). Destroy the Earth y Crazy Car tienen página en itch pero enlazan a GameJolt.

### Dudas resueltas (2026-11-24)
1. Cifras: 50 proyectos y 10+ jams. Premios dice ahora "10+ Completed Game Jams" y la bio "40+ of them are on itch.io".
2. Mycelium Heaven en Switch y PlayStation: es correcto, se queda.
3. Hoppity Jesters: reescrito según itch (co-op en un mando, instrumentos para el rey sapo).
4. Hamilball: "Made solo in 4 days, as the final project for a Master's class…".
5. Dumb Goblin DS: "~48h (plus some touch-ups after)".
6. NewsPapers, Please: movido a "earlier work" (2022), con MálagaJam Weekend 14 (~3 días).
7. Stella Amoris: los fondos son tuyos; Korah escribió e ilustró.
8. Inglés británico: "favor" → "favour" (era lo único americano que quedaba).
9. Destroy the Earth y Crazy Car enlazan ahora a itch.io. Nueva tarjeta **Mi TFG (Bardtastic)** en 2025. Su imagen se carga directamente desde itch; si prefieres tenerla en `Images/`, descárgala y cambia la ruta.

Nota: ahora hay 51 tarjetas (contando el Tech Test y el TFG); las stats siguen diciendo "50 projects".

### Mini mazos (2026-11-24)
El "Draw a Game" tiene ahora 9 mazos que se eligen con botones (y con ← → en el teclado). Cada uno tiene su color de dorso, su emoji y su propio barajado:

| Mazo | Cartas | Cómo se llena |
|---|---|---|
| ⭐ Goblin's picks | 19 | a mano |
| 🖨️ Print & Play | 13 | automático: etiqueta pnp o TTRPG |
| 😭 Bring tissues | 10 | a mano |
| 📰 Zines | 5 | automático: etiqueta zine |
| 🧩 Puzzles & thinking | 10 | automático: Puzzle + Ludus, Mycelium Duels, The One with Tentacles, NewsPapers |
| ⏱️ Jam games | 15 | automático: etiqueta jam |
| 👯 Play with friends | 11 | automático: Multiplayer, Card/Board Game, TTRPG + Let's Make a Monster |
| 🌀 Weird & experimental | 7 | automático: Experimental |
| 🦴 Goblin fossils | 7 | a mano (2014–2016) |

Todo se edita en la lista `DECKS` al principio de `portfolio-deck.js`. Los mazos automáticos recogen solos las tarjetas nuevas que lleven esas etiquetas.
