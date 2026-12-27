# Tempo

Tu dashboard local-first para organizar el día, trackear tiempo, manejar tareas y leer tu vault de Obsidian. Todo guardado en tu disco. Cero dependencias externas.

## ¿Qué tiene?

- **Hoy** — saludo, métricas del día (tracked, pomodoros, tareas en curso, racha), plan de hoy, bloques del día, mini-chart de la semana.
- **Dashboard** — chart de tiempo de los últimos 7 días, lo que pide atención y feed de actividad reciente.
- **Calendario** — vista semanal con drag-to-create. Hacé click y arrastrá sobre la grilla para crear bloques.
- **Board** — kanban de 5 columnas (Inbox, Por hacer, En curso, Esperando, Hecho), filtros por prioridad, persona y tag, drag-and-drop. Indica vencidas.
- **Pizarra** — múltiples pizarras con post-its arrastrables, 6 colores, edición inline. Doble-click para crear, click derecho para cambiar color.
- **Pomodoro** — timer circular con presets (foco/break/largo), historial visual de los últimos 7 días, asociar pomodoros a una tarea, notificaciones.
- **Obsidian** — lector del vault: notas con búsqueda, últimos cambios, grafo de links y tablero de tickets. Editable cuando corre en la máquina del vault; en la nube, copia de solo lectura.
- **Ajustes** — nombre, tema (oscuro/claro), día y meta semanal, parámetros de pomodoro, conectar/desconectar vault, exportar/importar JSON con todo el estado y notas.
- **Captura rápida (⌘K)** — palette tipo Linear: tipeá una tarea para crearla, o `/board`, `/hoy`, `/calendar`, etc.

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
3. Tempo busca vaults en lugares conocidos (`~/Documents`, `~/Obsidian`, iCloud, etc.). Elegí uno o pegá la ruta a mano.
4. Listo: las notas están en la pestaña Obsidian.

## ¿Dónde se guardan los datos?

Todo en `./data/` dentro de la carpeta de Tempo:

- `data/state.json` — tareas, bloques, pomodoros, pizarras, actividad
- `data/config.json` — ruta del vault de Obsidian
- `data/notes/` — una nota local por archivo `<id>.md` con frontmatter (título, timestamps)
- `data/backups/` — snapshots automáticos de los últimos 20 estados (cada 60s)

Estos archivos están en `.gitignore` por defecto. Tu data nunca se sube a ningún lado.

## Atajos

| Atajo | Acción |
|-------|--------|
| `⌘K` / `Ctrl+K` | Búsqueda global (tareas, notas, comandos) |
| `/` | Captura rápida |
| `g` + `t/d/c/b/p/o/f/m/w/s` | Navegar entre vistas (Hoy, Dashboard, Calendar, Board, Pomodoro, Obsidian, Fitness, Mi tiempo, Pizarra, Ajustes) |
| `n` | Nueva tarea |
| `?` | Cheatsheet de atajos |
| `Esc` | Cerrar modal |
| Click + arrastre en calendario | Crear bloque |
| Drag tarea entre columnas | Cambiar estado |
| Doble-click en pizarra | Crear nota |
| Click derecho en post-it | Cambiar color |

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
│   └── js/
│       ├── app.js       # Bootstrap
│       ├── api.js       # Wrapper REST
│       ├── state.js     # Single source of truth
│       ├── router.js
│       ├── utils.js
│       ├── icons.js
│       ├── obsidian/    # Markdown de Obsidian y grafo
│       ├── components/  # Modales, toast, quick capture
│       └── views/       # today, dashboard, calendar, board, whiteboard, pomodoro, obsidian…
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
