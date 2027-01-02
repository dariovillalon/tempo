# Cómo usar Tempo — referencia rápida

## Los dos scripts (doble-click en la carpeta `tempo`)

- **`deploy.command`** → sube **cambios de código / features** a la nube (hace `git push` y Render redeploya). Se usa cuando agregamos o arreglamos algo en la app.
- **`sync-nube.command`** → sube **tus datos** (comidas, pesajes, pádel…) a la nube. Se usa después de que cargo cosas por chat.

> Regla simple: **feature nueva → `deploy.command`. Dato nuevo → `sync-nube.command`.**

## Cómo cargar datos

1. Pedímelo **por chat**: "comí esto", "registrá el pesaje" (mandá la captura de la balanza), "jugué una hora de pádel".
2. Yo lo cargo en tu copia local.
3. Vos hacés doble-click en **`sync-nube.command`**.
4. Recargás la página y aparece.

> En el celular **mirá nomás, no cargues tocando los botones** — el próximo sync lo pisaría. Todo lo que quieras registrar, pedímelo por chat.

## En el celular

- Abrí **https://tempo-kqoo.onrender.com** en **Safari** → botón **Compartir** → **"Agregar a inicio"**. Queda como una app con ícono.
- Login: usuario **tempo** · contraseña: la que pusiste en Render (Environment → `TEMPO_PASSWORD`). Este repo es público: no la escribas acá.
- Si pasó un rato sin usarla, la primera carga tarda **~50 s** en "despertar". Después va fluido.

## Automatizaciones (ya activas)

- **Briefing diario · 8:10** — qué día de gym toca, cómo cerraste ayer, recordatorio de pesarte.
- **Recap semanal · domingos 20:06** — peso, adherencia, entrenos y ajustes para la semana.

> Corren mientras la app de Claude esté abierta. Podés probarlas con **"Run now"** en la sección **Scheduled**.

## Qué hay en cada pestaña (Fitness)

- **Resumen** — objetivo del día, bienestar (tabla), cómo cerrar el día, tu racha, aviso de partido.
- **Dieta / Plan** — ideas de comidas + día tipo según tu objetivo + lista de compras semanal.
- **Comidas** — registro con horarios.
- **Bienestar** — sueño, agua, meditación, cafeína, suplementos.
- **Cuerpo** — marcás zonas cargadas.
- **Peso** — pesajes + tendencia (se vuelve confiable con ~2 semanas de datos).
- **Gym** — plan **editable**, calentamiento, core/rotación para tenis, sobrecarga progresiva (te dice cuándo subir el peso), próximo partido.
- **Reportes** — peso/grasa/músculo, calorías/proteína, adherencia %, balance energético y composición corporal.
- **Perfil** — tus datos y objetivos.

## Tenis
- Elegí el **golpe** arriba: Drive, Revés a una mano, Revés a dos manos, Saque, Smash o Volea. En el celular la fila se desliza.
- Tocá **▶** y ves el golpe de un profesional en cámara lenta. Frena solo en cada fase para que leas; tocá **Seguir** para pasar a la próxima.
- En el saque elegís entre **Zverev**, que junta los pies, y **Djokovic** o **Sinner**, que los dejan separados.
- Tocá una **fase** (por ejemplo Trofeo o Impacto) para ver solo ese tramo. Los botones de los costados van cuadro por cuadro.
- El botón **Lento** cambia la velocidad: **Más lento** va a la mitad, y **Normal** pasa el video de corrido, sin frenar.
- Abajo está cómo se hace, el error típico y cómo corregirlo. En el saque, tres fases muestran el error en un jugador real, marcado en rojo.
- **La explicación de un profe** y **El error, explicado** van al minuto justo de la clase de un entrenador.
- **Ver en 3D** abre dos figuras, bien y con el error: arrastralas para girarlas.
- Los videos vienen de YouTube: hace falta internet, y al arrancar se ve su título unos segundos.
- Es técnica general de entrenadores (las fuentes están abajo de cada fase), no un análisis de tu golpe.

## Obsidian

- **Notas** — carpetas, buscador (no distingue tildes), índice de la nota y quién la enlaza.
- **Últimos cambios** — qué se tocó, por día.
- **Grafo** — cómo se conectan las notas. Pasá el mouse (o tocá una vez) para ver los links; otro toque abre la nota.
- **Tablero** — las fichas de tickets por estado. Solo en la Mac.

En la **Mac** (`start.command`) ves el vault completo y podés editar. En el **celular y la web** ves una copia de solo lectura de tus notas personales, que la Mac sube cada 15 minutos si está prendida. Arriba dice de cuándo es la copia.

Para ver qué sube y qué se queda en la Mac: `node obsidian-nube.mjs --prueba`. Las carpetas se eligen en `data/obsidian-nube.json`.

## Hoy y Pendientes

- **Hoy** — qué sigue, tus pendientes (los tachás o agregás ahí mismo), las reuniones de Google Calendar y lo que vence.
- **Pendientes** — la lista completa, con categorías. Se ordena arrastrando desde ⋮⋮.
- **Captura rápida** (`⌘K` o `n`) — escribís y Enter: queda en Pendientes.
- **Pomodoro** — elegís un pendiente y arrancás; "Modo foco" lo muestra a pantalla completa.

---

## Conceptos clave (por si te confundís)

- **GitHub** guarda el código · **Render** corre la app · **Neon** guarda tus datos. Son tres cosas distintas.
- "Manual Deploy" en Render **no** sube mis cambios nuevos: solo redeploya lo que ya está en GitHub. Para subir lo nuevo, siempre **`deploy.command`**.
