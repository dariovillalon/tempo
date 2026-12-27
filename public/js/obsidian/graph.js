// graph.js — grafo de links del vault en canvas. Simulación de fuerzas propia (sin librerías):
// repulsión por grilla, resortes en los links y una gravedad suave al centro.

const MAX_TICKS = 400;
const CELL = 90; // alcance de la repulsión

// Posiciones de n notas con sus links. Aparte del dibujo para poder probarla sin navegador.
export const createLayout = (n, edges) => {
  const x = new Float64Array(n), y = new Float64Array(n), vx = new Float64Array(n), vy = new Float64Array(n);
  const degree = new Uint32Array(n);
  for (const [a, b] of edges) { degree[a]++; degree[b]++; }
  // Espiral de arranque: determinista, así el grafo queda igual cada vez que se abre
  for (let i = 0; i < n; i++) {
    const r = 12 * Math.sqrt(i + 1), a = i * 2.39996;
    x[i] = r * Math.cos(a); y[i] = r * Math.sin(a);
  }
  const tick = (alpha) => {
    const grid = new Map();
    for (let i = 0; i < n; i++) {
      const k = Math.floor(x[i] / CELL) + ':' + Math.floor(y[i] / CELL);
      (grid.get(k) || grid.set(k, []).get(k)).push(i);
    }
    for (let i = 0; i < n; i++) {
      const cx = Math.floor(x[i] / CELL), cy = Math.floor(y[i] / CELL);
      for (let ox = -1; ox <= 1; ox++) for (let oy = -1; oy <= 1; oy++) {
        for (const j of grid.get((cx + ox) + ':' + (cy + oy)) || []) {
          if (j === i) continue;
          const dx = x[i] - x[j], dy = y[i] - y[j];
          const d2 = Math.max(16, dx * dx + dy * dy);
          if (d2 > CELL * CELL) continue;
          const f = (alpha * 31) / d2;
          vx[i] += dx * f; vy[i] += dy * f;
        }
      }
      vx[i] -= x[i] * 0.008 * alpha; vy[i] -= y[i] * 0.008 * alpha;
    }
    for (const [a, b] of edges) {
      const dx = x[b] - x[a], dy = y[b] - y[a];
      const d = Math.sqrt(dx * dx + dy * dy) || 1;
      const f = ((d - 46) / d) * alpha * 0.35 / Math.min(degree[a], degree[b]);
      // El tirón se reparte según los links: si una nota con 200 links recibiera el de todos
      // por igual, saldría disparada y la simulación divergiría.
      const share = degree[a] / (degree[a] + degree[b]);
      vx[a] += dx * f * (1 - share); vy[a] += dy * f * (1 - share);
      vx[b] -= dx * f * share; vy[b] -= dy * f * share;
    }
    for (let i = 0; i < n; i++) { vx[i] *= 0.62; vy[i] *= 0.62; x[i] += vx[i]; y[i] += vy[i]; }
  };
  return { x, y, degree, tick };
};

const cssVar = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

// nodes: [{ id, label, group, out, in }] · edges: [[from, to], ...] (posiciones en nodes)
export const mountGraph = (host, { nodes, edges, colorOf, onOpen }) => {
  const canvas = document.createElement('canvas');
  canvas.className = 'ob-graph-canvas';
  const tip = document.createElement('div');
  tip.className = 'ob-graph-tip';
  host.replaceChildren(canvas, tip);
  const ctx = canvas.getContext('2d');

  const n = nodes.length;
  const { x, y, degree, tick } = createLayout(n, edges);
  const radius = Array.from(degree, d => 3 + Math.min(9, Math.sqrt(d) * 1.4));
  const outOf = nodes.map(() => []), inTo = nodes.map(() => []);
  for (const [a, b] of edges) { outOf[a].push(b); inTo[b].push(a); }

  let w = 0, h = 0, scale = 1, ox = 0, oy = 0, hover = -1, touched = false, raf = 0, ticks = 0;

  const fit = () => {
    if (!n) return;
    let a = Infinity, b = -Infinity, c = Infinity, d = -Infinity;
    for (let i = 0; i < n; i++) { a = Math.min(a, x[i]); b = Math.max(b, x[i]); c = Math.min(c, y[i]); d = Math.max(d, y[i]); }
    scale = Math.min(2.2, Math.max(0.12, Math.min((w - 90) / (b - a || 1), (h - 70) / (d - c || 1))));
    ox = w / 2 - ((a + b) / 2) * scale; oy = h / 2 - ((c + d) / 2) * scale;
  };

  const draw = () => {
    const dpr = window.devicePixelRatio || 1;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const px = (i) => x[i] * scale + ox, py = (i) => y[i] * scale + oy;
    const near = hover < 0 ? null : new Set([hover, ...outOf[hover], ...inTo[hover]]);
    const line = (list, color, width, alpha) => {
      ctx.strokeStyle = color; ctx.lineWidth = width; ctx.globalAlpha = alpha;
      ctx.beginPath();
      for (const [a, b] of list) { ctx.moveTo(px(a), py(a)); ctx.lineTo(px(b), py(b)); }
      ctx.stroke();
    };
    line(edges, cssVar('--text-3'), 0.6, near ? 0.12 : 0.38);
    if (near) {
      line(outOf[hover].map(b => [hover, b]), cssVar('--accent'), 1, 0.95);
      line(inTo[hover].map(a => [a, hover]), cssVar('--blue'), 1, 0.95);
    }
    const k = Math.min(1.3, Math.max(0.35, Math.sqrt(scale) * Math.min(1, w / 600)));
    for (let i = 0; i < n; i++) {
      ctx.globalAlpha = near && !near.has(i) ? 0.18 : 1;
      ctx.fillStyle = colorOf(nodes[i]);
      ctx.beginPath(); ctx.arc(px(i), py(i), radius[i] * k, 0, Math.PI * 2); ctx.fill();
    }
    // Nombres: los del vecindario apuntado, o los más conectados que entren sin pisarse.
    // De lejos pocos (si no, tapan el dibujo); al acercarse aparecen más.
    const maxLabels = near ? 40 : Math.round(Math.min(60, Math.max(12, 12 * scale * scale)) * Math.min(1, w / 800));
    ctx.font = '11px Inter, system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'top';
    ctx.fillStyle = cssVar('--text'); ctx.strokeStyle = cssVar('--surface-1'); ctx.lineWidth = 3; ctx.lineJoin = 'round';
    const order = near ? [hover, ...[...near].filter(i => i !== hover)] : [...nodes.keys()].sort((a, b) => degree[b] - degree[a]);
    const boxes = [];
    for (const i of order) {
      const cx = px(i), cy = py(i) + radius[i] * k + 3;
      if (cx < 0 || cx > w || cy < 0 || cy > h) continue;
      const label = nodes[i].label.length > 34 ? nodes[i].label.slice(0, 33) + '…' : nodes[i].label;
      const half = ctx.measureText(label).width / 2 + 4;
      if (boxes.some(q => cx - half < q[2] && cx + half > q[0] && cy < q[3] && cy + 14 > q[1])) continue;
      boxes.push([cx - half, cy, cx + half, cy + 14]);
      ctx.globalAlpha = 1;
      ctx.strokeText(label, cx, cy); // borde del color del fondo: se lee encima de los puntos
      ctx.fillText(label, cx, cy);
      if (boxes.length >= maxLabels) break;
    }
    ctx.globalAlpha = 1;
  };

  const loop = () => {
    raf = 0;
    if (ticks < MAX_TICKS) {
      // Varias pasadas por cuadro: se acomoda en un segundo y no en siete
      for (let s = 0; s < 4 && ticks < MAX_TICKS; s++) tick(1 - ticks++ / MAX_TICKS);
      if (!touched) fit();
      draw();
      raf = requestAnimationFrame(loop);
    } else draw();
  };
  const redraw = () => { if (!raf) raf = requestAnimationFrame(loop); };

  const resize = () => {
    const r = host.getBoundingClientRect();
    if (!r.width || !r.height) return;
    w = r.width; h = r.height;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
    if (!touched) fit();
    redraw();
  };
  const ro = new ResizeObserver(resize);
  ro.observe(host);

  const at = (e) => { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  const pick = (mx, my, slack) => {
    let best = -1, bd = Infinity;
    for (let i = 0; i < n; i++) {
      const d = Math.hypot(x[i] * scale + ox - mx, y[i] * scale + oy - my) - radius[i];
      if (d < slack && d < bd) { bd = d; best = i; }
    }
    return best;
  };
  const setHover = (i, mx, my) => {
    if (i !== hover) { hover = i; redraw(); }
    canvas.style.cursor = i < 0 ? 'grab' : 'pointer';
    tip.classList.toggle('on', i >= 0);
    if (i < 0) return;
    tip.innerHTML = '<strong></strong><span></span>';
    tip.firstChild.textContent = nodes[i].label;
    tip.lastChild.textContent = `${nodes[i].out} salen · ${nodes[i].in} llegan`;
    tip.style.left = Math.min(w - 230, Math.max(6, mx + 14)) + 'px';
    tip.style.top = Math.min(h - 56, my + 14) + 'px';
  };
  const zoomAt = (mx, my, factor) => {
    const next = Math.min(6, Math.max(0.08, scale * factor));
    ox = mx - ((mx - ox) / scale) * next; oy = my - ((my - oy) / scale) * next;
    scale = next; touched = true; redraw();
  };

  const pointers = new Map();
  let moved = 0, pinch = 0;
  canvas.addEventListener('pointerdown', (e) => {
    canvas.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, at(e)); moved = pointers.size > 1 ? 99 : 0; pinch = 0;
  });
  canvas.addEventListener('pointermove', (e) => {
    const p = at(e);
    if (!pointers.has(e.pointerId)) { if (e.pointerType === 'mouse') setHover(pick(p[0], p[1], 6), p[0], p[1]); return; }
    const prev = pointers.get(e.pointerId);
    pointers.set(e.pointerId, p);
    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      const dist = Math.hypot(a[0] - b[0], a[1] - b[1]);
      if (pinch) zoomAt((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, dist / pinch);
      pinch = dist;
      return;
    }
    const dx = p[0] - prev[0], dy = p[1] - prev[1];
    moved += Math.abs(dx) + Math.abs(dy);
    if (moved > 5) { ox += dx; oy += dy; touched = true; setHover(-1); redraw(); }
  });
  const up = (e) => {
    const was = pointers.delete(e.pointerId);
    pinch = 0;
    if (!was || e.type === 'pointercancel' || moved > 5) return;
    const p = at(e), i = pick(p[0], p[1], e.pointerType === 'mouse' ? 6 : 16);
    // Con el dedo no hay hover: el primer toque muestra los vecinos, el segundo abre la nota
    if (i >= 0 && (e.pointerType === 'mouse' || i === hover)) onOpen(nodes[i]);
    else setHover(i, p[0], p[1]);
  };
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', up);
  canvas.addEventListener('pointerleave', () => { if (!pointers.size) setHover(-1); });
  canvas.addEventListener('wheel', (e) => { e.preventDefault(); const p = at(e); zoomAt(p[0], p[1], Math.exp(-e.deltaY * 0.0016)); }, { passive: false });

  return {
    reset: () => { touched = false; fit(); redraw(); },
    destroy: () => { ro.disconnect(); if (raf) cancelAnimationFrame(raf); },
  };
};
