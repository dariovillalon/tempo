# Tempo

Tu dashboard local-first para organizar el día, llevar pendientes, fitness y cuentas, y leer tu vault de Obsidian. Todo guardado en tu disco. Cero dependencias externas.

## ¿Qué tiene?

- **Hoy** — qué sigue (comida, agua, pausa), pendientes para tachar o agregar, reuniones de Google Calendar, promos y cuentas por vencer, cierre semanal.
- **Pendientes** — lista con categorías; se ordena arrastrando.
- **Dashboard** — chart de tiempo de los últimos 7 días, lo que pide atención y feed de actividad reciente.
- **Calendario** — vista semanal con drag-to-create. Hacé click y arrastrá sobre la grilla para crear bloques.
- **Board** — kanban de 5 columnas (Inbox, Por hacer, En curso, Esperando, Hecho), filtros por prioridad, persona y tag, drag-and-drop. Indica vencidas.
- **Pizarra** — múltiples pizarras con post-its arrastrables, 6 colores, edición inline. Doble-click para crear, click derecho para cambiar color.
- **Pomodoro** — timer circular con presets (foco/break/largo), historial visual de los últimos 7 días, asociar el foco a un pendiente, modo pantalla completa, notificaciones.
- **Obsidian** — lector del vault: notas con búsqueda, últimos cambios, grafo de links y tablero de tickets. Editable cuando corre en la máquina del vault; en la nube, copia de solo lectura.
- **Tenis** — el golpe fase por fase: video real en cámara lenta y, al lado, una figura que lo hace bien y otra con el error típico. Drive, revés a una y a dos manos, saque, smash y volea. El saque además se ve en video real con el cuerpo marcado encima.
- **Fitness, Cuentas, Promociones, Empleado, Vuelos, BTC Alerts** — el resto de las secciones, en el menú.
- **Ajustes** — nombre, tema (oscuro/claro), parámetros de pomodoro, conectar/desconectar vault, calendarios de Google, exportar/importar JSON con todo el estado y notas.
- **Captura rápida (⌘K)** — palette tipo Linear: tipeá un pendiente para agregarlo, buscá en tus notas o usá `/hoy`, `/fitness`, `/cuentas`, etc.

## Cómo empezar

Necesitás Node.js 18 o superior. Bajalo de [nodejs.org](https://nodejs.org) si no lo tenés.

### Mac

Doble-click sobre `start.command`. Se abre tu navegador en `http://localhost:7777`.

### Cualquier OS

```bash
node server.js
```

Abrí `http://localhost:7777`.

### Conectar Obsidian

1. Entrá a "Ajustes".
2. En "Obsidian", click en "Conectar".
3. Tempo sugiere los vaults que abriste en Obsidian. Elegí uno o pegá la ruta a mano.
4. Listo: las notas están en la pestaña Obsidian.

## ¿Dónde se guardan los datos?

Todo en `./data/` dentro de la carpeta de Tempo:

- `data/state.json` — pendientes, fitness, cuentas, pomodoros y el resto del estado
- `data/config.json` — ruta del vault de Obsidian
- `data/notes/` — una nota local por archivo `<id>.md` con frontmatter (título, timestamps)
- `data/backups/` — snapshots automáticos de los últimos 20 estados (cada 60s)

Estos archivos están en `.gitignore` por defecto. Tu data nunca se sube a ningún lado.

## Atajos

| Atajo | Acción |
|-------|--------|
| `⌘K` / `Ctrl+K` | Búsqueda global (pendientes, notas, comandos) |
| `/` | Captura rápida |
| `g` + `h/l/p/o/f/e/c/v/s` | Navegar entre vistas (Hoy, Pendientes, Pomodoro, Obsidian, Fitness, Tenis, Cuentas, Vuelos, Ajustes) |
| `n` | Nuevo pendiente |
| `?` | Cheatsheet de atajos |
| `Esc` | Cerrar modal |

## Comandos del package.json

```bash
npm start    # node server.js
npm run dev  # node --watch server.js (recarga al editar)
```

## Variables de entorno

- `TEMPO_PORT` — puerto del servidor (default: 7777)

```bash
TEMPO_PORT=8080 node server.js
```

## CLI

Pasá una ruta de vault al iniciar:

```bash
node server.js /Users/tu-user/Obsidian
```

## Estructura del proyecto

```
tempo/
├── server.js            # Servidor Node sin dependencias
├── package.json
├── start.command        # Launcher para Mac
├── public/
│   ├── index.html       # Shell
│   ├── css/styles.css
│   ├── media/tennis/    # clips del saque, sus puntos y su licencia
│   └── js/
│       ├── app.js       # Bootstrap
│       ├── api.js       # Wrapper REST
│       ├── state.js     # Single source of truth
│       ├── router.js
│       ├── utils.js
│       ├── icons.js
│       ├── obsidian/    # Markdown de Obsidian y grafo
│       ├── components/  # Modales, toast, quick capture
│       ├── tennis/      # figura 3D (rig, dibujo), líneas sobre video y datos de cada golpe
│       └── views/       # today, todos, pomodoro, obsidian, fitness, bills, flights…
└── data/                # Tu data (no se commitea)
```

## Stack

- Node.js >= 18, módulos built-in solamente
- ES Modules (`type: "module"`)
- HTML/CSS/JS vanilla, sin build step
- Inter + JetBrains Mono via Google Fonts
- marked.js via CDN para render de markdown

## Licencia

MIT — usá esto como quieras.
