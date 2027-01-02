# Tempo — contexto para Claude Code

App personal de Dario: dashboard local-first de productividad + fitness (comidas, entrenos,
pesajes con OCR de Zepp, pendientes, pomodoro, cuentas, vuelos, notas del vault de Obsidian).
**Un solo usuario.** UI en español rioplatense (voseo: "Probá", "Cargá").

## Arquitectura (no cambiar sin razón fuerte)

- **Sin build, sin frameworks.** `server.js` (~2.650 líneas, Node ESM, solo builtins `node:` +
  `pg` lazy). Frontend: ES modules servidos desde `public/js/` — imports relativos CON `.js`.
- **Estado = un solo blob JSON.** Local: `data/state.json` (escritura atómica tmp+rename).
  Nube: fila `kv` en Postgres/Neon cuando hay `DATABASE_URL`. Deploy web en Render
  (https://tempo-kqoo.onrender.com), auto-deploy al pushear a `main`.
- Vistas en `public/js/views/*.js`: exportan `render<Nombre>(root)`, re-render completo vía
  `root.innerHTML` + wiring de listeners. Mutaciones SIEMPRE por `mutate(fn)` de `state.js`
  (notifica + persiste con debounce 350ms). Campos top-level nuevos del estado deben agregarse
  a `buildPayload()` en `state.js` o no se persisten.
- Helpers: `utils.js` (`escapeHtml`, `sanitizeUrl`, `todayKey`, `pomodoroStreak`, `uid`…),
  `components/toast.js` (`toast(msg, kind, opts)` — opts.actionLabel/onAction/duration).

## Locking optimista (contrato — respetarlo en TODO cambio de persistencia)

- `rev` (entero monotónico) vive DENTRO del blob. `PUT /api/state` manda `{ state, rev }`;
  el server responde **409** si `rev` es viejo (CAS en SQL para pg, mutex en proceso para archivo).
- El cliente trackea `serverRev` (state.js); ante 409 recarga y avisa; NUNCA reintenta un 409.
- Endpoints del server que bumpean rev por su cuenta (vault connect/disconnect, import)
  DEVUELVEN el rev nuevo y el cliente lo sincroniza con `syncServerRev()`.
- Scripts `*-nube.mjs`: transacción `BEGIN` / `SELECT … FOR UPDATE` / mutar /
  `rev = (rev|0)+1` / `UPDATE` / `COMMIT` en UN client de `pool.connect()`.
  Se pueden correr con la web abierta.

## Obsidian

- **Lectura:** `lib/vault.mjs` (server y script). En la Mac, vault en vivo; con `DATABASE_URL` el server
  NUNCA lee disco: muestra la fila `vault` de `kv` (adjuntos en `vault-asset:<id>`).
- **Subida:** `obsidian-nube.mjs` (LaunchAgent `com.dario.tempo-obsidian`, cada 15 min, log
  `~/Library/Logs/tempo-obsidian.log`). No toca el blob `state` ni su `rev`. `--prueba` muestra qué subiría.
- **Privacidad:** lista permitida en `data/obsidian-nube.json` (gitignoreado: nombra clientes). Lo que no
  está en `include` no sube; una nota con pinta de clave no sube nunca; una que nombra a un cliente, solo
  si está en `trusted`. Al cambiar el filtro, correr `node --test test/*.mjs`.
- **Vista:** `views/obsidian.js` + `js/obsidian/{markdown,graph}.js`. Está en `STATELESS` (app.js): no se
  redibuja con cada `mutate`. El HTML crudo de las notas se escapa; no usar `window.marked.parse` directo.
- **Guardar:** solo en la Mac, con `baseMtime` (409 si Obsidian tocó la nota después).

## Tenis

- `views/tennis.js` (pantalla y reloj), `views/tennis-clip.js` (el error en video), `js/tennis/rig.js` (esqueleto 3D, sin DOM), `figure.js` (canvas) y un archivo de
  datos por golpe (`drive.js`, `reves1.js`, `reves2.js`, `saque.js`, `smash.js`, `volea.js`).
  Está en `STATELESS`: redibujar cortaría el video. No guarda nada en el estado.
- **Manda el reloj del video.** Cada golpe tiene `videos` (uno o más; con más de uno aparece el selector de jugador). `marks` = `[dónde empieza, cuadro
  que se muestra]` de cada fase y `end`, en segundos de ese video; `tall` si es vertical. `timing.js` lo pasa al tiempo `t` de la figura, así que
  cambiar un video es medir sus `marks`, sin tocar los cuadros. Sin `marks`, el video comparte el tiempo de la figura.
- **YouTube tapa la imagen** con su título unos 4 segundos cada vez que arranca (`VEIL`), y si se pausa antes, queda. Por eso el primer tramo corre con
  el video andando hasta que se va, y desde ahí la cámara lenta avanza cuadro por cuadro con el video en pausa (`stepping`): no lo trae de vuelta,
  baja de 0,25× y puede frenar y seguir en cada fase. La velocidad sale de `slowOf` (cada golpe entero dura unos 32 segundos). "Normal" usa el video andando.
  A veces YouTube ignora el primer arranque o empieza en el segundo 0: `tick` insiste una vez (`insisted`) y lo lleva a su lugar (`moves`).
- **Para medir `marks`**, esperar a que se vaya el título, pausar y recién ahí saltar: si se pausa y salta apenas arranca, el video se corre unos 0,3 segundos.
- **Los errores** son parches sobre los cuadros buenos (`withError`), no otra animación. `node --test test/*.mjs` revisa que
  el cuerpo sea posible y que cada error se note.
- **Lo que cambia por golpe** va en su archivo: `start`/`end`/`contact`, `line` (`null` = sin línea de fondo), `frame` (encuadre),
  `views` (ángulos propios) y `ball` (`in` si viene del rival, `toss` si la lanza el jugador). En las poses, `tilt`, `gaze` y
  `holdAt` son opcionales, pero si una va en un cuadro tiene que estar en el primero.
- **Golpe nuevo:** archivo como `drive.js`, sumarlo a `STROKES` en la vista y en `test/tennis.test.mjs`. Cada indicación lleva fuente. Los videos se
  embeben de YouTube (verificar que permitan embeber); no copiarlos al repo, que es público. Excepción: clips con licencia
  que permita distribuirlos, con su origen anotado en `public/media/tennis/LICENCIA.md` (el del saque es solo para uso no comercial).
- **Error en video:** si el golpe tiene `errorClip` (hoy solo `saque-error.js`), la ficha de esas fases muestra el clip y `overlay.js` marca en rojo la parte
  del cuerpo (`hot`). Puntos en `public/media/tennis/<golpe>-error.json`: `rows` (un renglón por cuadro, x e y de 0 a 1 en el orden de `JOINTS`, `null` = no
  se ve), `starts` y `keys`. No dibujar sobre YouTube: sus reglas restringen tapar el reproductor.
- El texto de cada fase tiene que coincidir con lo que hace ese jugador; si en algo es distinto, va en `off` del video (`{ fase: 'aclaración' }`). `tag` es lo que lo distingue
  en el selector (en el saque, qué hace con los pies) y `figure`, una aclaración para la figura 3D.

## Secciones que se sacaron (dic-2026)

- Proyectos, Board, Agenda, Dashboard, Pizarra y Mi tiempo. Sus datos (`projects`, `tasks`, `blocks`,
  `whiteboards`, `mytime`, `activity`) siguen en el blob y en `buildPayload()`: no borrarlos.
- Lo que hay para hacer vive en `state.todos`: Hoy, la captura rápida, Pomodoro y el cierre semanal usan
  `openTodos()`, `addTodo()` y `setTodoDone()` de `state.js`.
- Google Calendar se lee solo en Hoy (`/api/calendar/*`).

## Secretos y entorno

- **El repo es PÚBLICO.** Nada de contraseñas, nombres de clientes ni contenido del vault en código, docs,
  commits o PRs.

- Secretos en `.env` (gitignoreado; plantilla en `.env.example`): SMTP_* y TEMPO_PASSWORD.
  `server.js` lo carga al inicio; el entorno real siempre gana.
- **NO poner `DATABASE_URL` en `.env`** — el server local debe seguir usando `data/state.json`.
  Los scripts de nube leen la URL desde `data/.cloud-url`.
- El loader ignora `PORT`/`HOST` a propósito (cambiarían el bind a 0.0.0.0 desde un archivo).
- Modo nube (`DATABASE_URL` seteada) **exige** `TEMPO_PASSWORD` o el server no arranca.
- En Render las variables van por dashboard (Environment): DATABASE_URL, TEMPO_PASSWORD, SMTP_*.
- **Mails:** Render gratis bloquea SMTP (25/465/587) desde sep-2025. En la nube, BTC Alerts y Vuelos
  dejan el mail armado como pendiente (`mailVia: 'mac'`) y lo manda la Mac con Gmail:
  `mails-mac.mjs` (LaunchAgent `com.dario.tempo-mails`, cada 5 min, log `~/Library/Logs/tempo-mails.log`)
  y `vuelos-tempo.mjs report`. Código compartido en `lib/tempo-cli.mjs` y `lib/smtp.mjs`.
  Endpoints `/api/{btc,flights}/mail-pending` y `/mail-result`. En local (sin DATABASE_URL) BTC manda
  por SMTP desde el server como siempre.

## Backups

- Local: automático cada 60s a `data/backups/` (rotación 20).
- Nube: `descargar-nube.command` baja state+config de Neon a `data/backups-nube/` (rotación 30).
  LaunchAgent `com.dario.tempo-backup-nube` lo corre solo cada noche 21:45
  (log: `~/Library/Logs/tempo-backup-nube.log`).

## Git / deploy

- Remoto: `github.com/dariovillalon/tempo` (cuenta `dariovillalon`; usar el token por
  comando, `GH_TOKEN=$(gh auth token -u dariovillalon)`, nunca `gh auth switch`).
- Pushear a `main` = deploy a Render. `data/`, `.env` y `start.command` están gitignoreados.

## Historia

- `REVISION-PROYECTO-2026-07-04.md`: auditoría completa del proyecto.
- `IMPLEMENTACION-2026-07-05.md`: implementación de esa auditoría (seguridad, locking,
  XSS, ICS, timezone, etc.) — leerlo antes de tocar persistencia, auth o el vault.
- Pendientes conocidos (deliberadamente NO hechos): partir `fitness.js` (~1.550 líneas) en
  módulos; render incremental (hoy re-render completo por mutación, aceptable a esta escala).
