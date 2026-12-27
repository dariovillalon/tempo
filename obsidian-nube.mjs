// Sube a la nube (Neon) una copia de SOLO LECTURA de las notas personales del vault de
// Obsidian, para verlas en Tempo desde el celular. Nunca escribe en el vault ni en el
// estado de Tempo: usa sus propias filas de la tabla kv ('vault' y 'vault-asset:<id>').
//
//   node obsidian-nube.mjs --prueba   muestra qué subiría y qué se queda, sin conectarse
//   node obsidian-nube.mjs            sube si cambió algo
//
// Config en data/obsidian-nube.json (gitignoreado, porque nombra clientes):
//   { "include": ["Projects/Personal", "Home.md"], "trusted": ["Projects/Personal"], "terms": ["ClienteX"] }
// Sin ese archivo no sube nada.
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { listVault, makeUploadFilter, ASSET_MIME } from './lib/vault.mjs';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const DATA = path.join(DIR, 'data');
const STATUS_FILE = path.join(DATA, 'obsidian-nube-estado.json');
const MAX_ASSET_BYTES = 3 * 1024 * 1024;
const HEARTBEAT_MS = 6 * 3600 * 1000; // sin cambios, igual avisa cada 6 h que la Mac sigue viva
const dry = process.argv.includes('--prueba');

const readJson = async (f) => JSON.parse(await fs.readFile(f, 'utf-8'));
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
const log = (msg) => console.log(`${new Date().toLocaleString('sv-SE')} ${msg}`);
const die = (msg) => { console.error(`${new Date().toLocaleString('sv-SE')} ERROR: ${msg}`); process.exit(1); };

let cfg;
try { cfg = await readJson(path.join(DATA, 'obsidian-nube.json')); }
catch (e) { die(`no pude leer data/obsidian-nube.json (${e.code || e.message}). No subo nada.`); }
if (!Array.isArray(cfg.include) || !cfg.include.length || !Array.isArray(cfg.terms) || !cfg.terms.length) {
  die('data/obsidian-nube.json necesita "include" y "terms" con al menos un valor. No subo nada.');
}
const root = await fs.realpath(cfg.vaultPath || (await readJson(path.join(DATA, 'config.json'))).vaultPath)
  .catch(e => die(`no encuentro el vault (${e.code || e.message})`));

// Toda carpeta de Projects/ que no se sube cuenta como nombre de cliente
const siblings = (await fs.readdir(path.join(root, 'Projects'), { withFileTypes: true }).catch(() => []))
  .filter(d => d.isDirectory() && !d.name.startsWith('.'))
  .map(d => d.name)
  .filter(n => !cfg.include.some(p => p === `Projects/${n}` || p.startsWith(`Projects/${n}/`)));
const filter = makeUploadFilter({ ...cfg, terms: [...cfg.terms, ...siblings] });

const found = await listVault(root);
const notes = [], withheld = [], assets = [];
for (const n of found.notes.filter(n => filter.included(n.path))) {
  const content = await fs.readFile(n.full, 'utf-8');
  const why = filter.withhold(n.path, content);
  if (why) withheld.push({ path: n.path, why });
  else notes.push({ path: n.path, mtime: n.mtime, size: n.size, content });
}
for (const a of found.assets.filter(a => filter.asset(a.path))) {
  if (a.size > MAX_ASSET_BYTES) { withheld.push({ path: a.path, why: `pesa ${(a.size / 1048576).toFixed(1)} MB (tope 3 MB)` }); continue; }
  const buf = await fs.readFile(a.full);
  assets.push({ path: a.path, mtime: a.mtime, size: a.size, id: sha(a.path).slice(0, 24), hash: sha(buf), buf });
}

if (dry) {
  console.log(`Subiría ${notes.length} notas y ${assets.length} adjuntos:`);
  for (const x of [...notes, ...assets]) console.log(`  + ${x.path} (${Math.max(1, Math.round(x.size / 1024))} KB)`);
  console.log(`Se quedan en la Mac ${withheld.length}:`);
  for (const w of withheld) console.log(`  - ${w.path}: ${w.why}`);
  process.exit(0);
}

// Un vault sin montar o una carpeta renombrada no puede vaciar la copia de la nube
if (!notes.length) die('no quedó ninguna nota para subir; dejo la copia de la nube como está.');

const assetList = assets.map(({ path: p, mtime, size, id, hash }) => ({ path: p, mtime, size, id, hash }));
const hash = sha(JSON.stringify([notes, assetList, withheld.length]));
const prev = await readJson(STATUS_FILE).catch(() => ({}));
if (prev.hash === hash && Date.now() - (prev.pushedAt || 0) < HEARTBEAT_MS) process.exit(0);

const url = (await fs.readFile(path.join(DATA, '.cloud-url'), 'utf-8').catch(() => die('falta data/.cloud-url'))).trim();
const { default: Pg } = await import('pg');
const pool = new Pg.Pool({ connectionString: url, ssl: { rejectUnauthorized: false }, connectionTimeoutMillis: 30_000 });
const client = await pool.connect().catch(e => die(`no pude conectar con la nube (${e.code || e.message})`));
let sent = 0;
try {
  await client.query('BEGIN');
  const old = (await client.query("SELECT data->'assets' AS assets FROM kv WHERE key = 'vault' FOR UPDATE")).rows[0]?.assets || [];
  const had = new Map(old.map(a => [a.id, a.hash]));
  const put = 'INSERT INTO kv (key, data) VALUES ($1, $2) ON CONFLICT (key) DO UPDATE SET data = EXCLUDED.data';
  for (const a of assets) {
    if (had.get(a.id) === a.hash) continue;
    await client.query(put, [`vault-asset:${a.id}`, JSON.stringify({ mime: ASSET_MIME[path.extname(a.path).toLowerCase()], data: a.buf.toString('base64') })]);
    sent++;
  }
  // Lo que ya no está en la lista permitida también se borra de la nube
  await client.query("DELETE FROM kv WHERE key LIKE 'vault-asset:%' AND NOT (key = ANY($1))", [assets.map(a => `vault-asset:${a.id}`)]);
  await client.query(put, ['vault', JSON.stringify({
    version: 1, name: path.basename(root), checkedAt: Date.now(), withheld: withheld.length, notes, assets: assetList,
  })]);
  await client.query('COMMIT');
} catch (e) {
  await client.query('ROLLBACK').catch(() => {});
  die(`no pude subir la copia: ${e.message}`);
} finally {
  client.release();
  await pool.end();
}
await fs.writeFile(STATUS_FILE, JSON.stringify({ hash, pushedAt: Date.now() }));
log(`OK: ${notes.length} notas y ${assets.length} adjuntos (${sent} nuevos). Se quedaron en la Mac: ${withheld.length}.`);
