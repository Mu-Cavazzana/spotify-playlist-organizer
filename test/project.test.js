import test from 'node:test';
import assert from 'node:assert/strict';
import { access, readdir, readFile } from 'node:fs/promises';
import { pt } from '../src/pt.js';
import { SORTS } from '../src/sort.js';

const root = new URL('../', import.meta.url);
const sources = (await readdir(new URL('src/', root))).filter((name) => name.endsWith('.js'));

async function textsInCode() {
  const texts = new Set(Object.values(SORTS).map(({ label }) => label));
  const literal = "'((?:[^'\\\\]|\\\\.)*)'";
  for (const name of sources) {
    const code = await readFile(new URL(`src/${name}`, root), 'utf8');
    for (const [, text] of code.matchAll(new RegExp(`\\bt\\(\\s*${literal}`, 'g'))) texts.add(text);
    for (const [, one, many] of code.matchAll(new RegExp(`\\btn\\([^']*?${literal},\\s*${literal}`, 'g'))) texts.add(one).add(many);
    for (const [, one, many] of code.matchAll(new RegExp(`\\bt\\([^()']*\\? ${literal} : ${literal}`, 'g'))) texts.add(one).add(many);
  }
  return texts;
}

test('every text has a Portuguese version, and none is left over', async () => {
  const texts = await textsInCode();
  assert.deepEqual([...texts].filter((text) => !(text in pt)), []);
  assert.deepEqual(Object.keys(pt).filter((text) => !texts.has(text)), []);
});

test('translations keep the same placeholders', () => {
  const names = (text) => [...text.matchAll(/\{\w+\}/g)].map(String).sort();
  for (const [english, portuguese] of Object.entries(pt)) assert.deepEqual(names(portuguese), names(english), english);
});

test('the offline copy lists every file the page needs, and each one exists', async () => {
  const worker = await readFile(new URL('sw.js', root), 'utf8');
  const files = [...worker.match(/const FILES = \[([^\]]*)\]/)[1].matchAll(/'([^']+)'/g)].map((match) => match[1]);
  for (const name of sources) assert.ok(files.includes(`src/${name}`), name);
  await Promise.all(files.map((file) => access(new URL(file, root))));
});
