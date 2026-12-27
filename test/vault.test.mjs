// Correr con: node --test test/
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { listVault, parseNote, parseFrontmatter, makeResolver, makeUploadFilter, createLiveVault, extractTargets } from '../lib/vault.mjs';

const filter = makeUploadFilter({
  include: ['Projects/Personal', 'Home.md'], exclude: ['Projects/Personal/CLAUDE.md'],
  trusted: ['Projects/Personal'], terms: ['ClienteX', 'Compañía Ñandú', 'AB'],
});

test('solo sube lo que está en la lista permitida', () => {
  assert.equal(filter.included('Projects/Personal/a.md'), true);
  assert.equal(filter.included('Home.md'), true);
  for (const p of ['Projects/PersonalOtro/a.md', 'Projects/ClienteX/a.md', 'Otra.md', 'Home.md.bak', 'Projects/Personal/CLAUDE.md']) {
    assert.equal(filter.included(p), false, p);
  }
});

test('una nota que nombra a un cliente se queda, salvo en carpetas de confianza', () => {
  assert.equal(filter.withhold('Home.md', 'hoy hablé con CLIENTEX.'), 'nombra a un cliente');
  assert.equal(filter.withhold('Home.md', 'ver compania ñandu'), 'nombra a un cliente');
  assert.equal(filter.withhold('Home.md', 'tema: [[Projects/ClienteX/MAP|mapa]]'), 'nombra a un cliente');
  assert.equal(filter.withhold('Home.md', 'el abogado abrió la puerta'), null); // "AB" solo como palabra entera
  assert.equal(filter.withhold('Projects/Personal/a.md', 'mail de ClienteX'), null);
});

test('una nota con una clave no sube nunca, ni en carpetas de confianza', () => {
  const pem = '-----BEGIN ' + 'PRIVATE KEY-----';
  for (const c of [pem, 'password: hunter22', '**Contraseña:** `hola1234`', 'postgres://u:clave@host/db', 'gh' + 'p_' + 'a'.repeat(36), 'API_KEY=abcd1234']) {
    assert.equal(filter.withhold('Projects/Personal/a.md', c), 'parece tener una clave', c);
  }
  assert.equal(filter.withhold('Projects/Personal/a.md', 'la contraseña la tiene el banco'), null);
});

test('adjuntos: solo de carpetas de confianza', () => {
  assert.equal(filter.asset('Projects/Personal/plano.pdf'), true);
  assert.equal(filter.asset('otra/plano.pdf'), false);
});

test('links: alias, anclas, tablas, código y rutas relativas', () => {
  const body = 'Ver [[A|alias]], [[B#Sección]], | [[C\\|x]] |, `[[no]]`, [d](../d%20e.md#x), [web](https://a.com/b.md)\n```\n[[tampoco]]\n```\n';
  assert.deepEqual(extractTargets(body), ['A', 'B', 'C', '../d e.md']);
});

test('nombres repetidos: gana la misma carpeta y después la ruta más corta', () => {
  const r = makeResolver(['x/y/MAP.md', 'z/MAP.md', 'z/w/Página.md', 'img/p.png']);
  assert.equal(r('MAP', 'x/y/n.md'), 'x/y/MAP.md');
  assert.equal(r('MAP', 'q/n.md'), 'z/MAP.md');
  assert.equal(r('página'.normalize('NFD'), 'q/n.md'), 'z/w/Página.md');
  assert.equal(r('y/MAP', 'q/n.md'), 'x/y/MAP.md');
  assert.equal(r('p.png', 'q/n.md'), 'img/p.png');
  assert.equal(r('nada', 'q/n.md'), null);
});

test('frontmatter: listas, comillas, CRLF y ausencia', () => {
  assert.deepEqual(parseFrontmatter('---\r\ntitle: "a: b"\r\ntags: [x, y]\r\n---\r\nhola').meta, { title: 'a: b', tags: ['x', 'y'] });
  assert.deepEqual(parseFrontmatter('---\ntags:\n  - x\n  - y\n---\nhola').meta, { tags: ['x', 'y'] });
  assert.deepEqual(parseFrontmatter('hola\n---\nx').meta, {});
});

test('tickets: solo desde una carpeta Tickets', () => {
  const t = '---\ntype: ticket\ntitle: Uno\nstatus: en-curso\n---\n';
  assert.equal(parseNote('P/Tickets/uno.md', t).ticket.title, 'Uno');
  assert.equal(parseNote('Templates/ticket.md', t).ticket, undefined);
});

test('vault en vivo: saltea ocultos, repos y symlinks; ve cambios y borrados', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'tempo-vault-'));
  const put = async (p, c) => { await fs.mkdir(path.dirname(path.join(root, p)), { recursive: true }); await fs.writeFile(path.join(root, p), c); };
  try {
    await put('a.md', 'va a [[b]]'); await put('dir/b.md', 'b');
    await put('.obsidian/x.md', ''); await put('code/.git/HEAD', ''); await put('code/README.md', ''); await put('node_modules/m/README.md', '');
    await put('clave.p8', 'x'); await fs.symlink('/etc', path.join(root, 'link'));
    const found = await listVault(root);
    assert.deepEqual(found.notes.map(n => n.path).sort(), ['a.md', 'dir/b.md']);
    assert.deepEqual(found.assets, []);
    const live = createLiveVault(root);
    let v = await live.view({ fresh: true });
    assert.deepEqual((await v.note('dir/b.md')).backlinks, ['a.md']);
    await put('a.md', 'ahora sin links'); await fs.rm(path.join(root, 'dir/b.md'));
    v = await live.view({ fresh: true });
    assert.equal(await v.note('dir/b.md'), null);
    assert.equal((await v.note('a.md')).content, 'ahora sin links');
    assert.equal((await v.search('AHORA')).length, 1);
    await assert.rejects(listVault(path.join(root, 'no-existe')));
  } finally { await fs.rm(root, { recursive: true }); }
});
