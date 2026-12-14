// /sandbox/: the page a government team lands on from the reference page's
// "Open the sandbox". What breaks for a reader if these fail: a step out of the
// page's order, a raw message id in one language, a citizen name rendered as
// HTML, a dead download link, or a blank list with no explanation when the
// registry is down.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { LANGS, MESSAGES } from '../../services/verifier-web/i18n.js';
import { loadCitizens } from '../../services/verifier-web/sandbox/citizens.js';

const dir = new URL('../../services/verifier-web/sandbox/', import.meta.url);
const read = (name) => readFileSync(new URL(name, dir), 'utf8');
const html = read('index.html');
const js = read('sandbox.js');
const sandboxKeys = Object.keys(MESSAGES.en).filter((k) => k.startsWith('sandbox.'));

test('every sandbox.* key exists in en, fr, pt and es', () => {
  assert.ok(sandboxKeys.length > 20, 'sandbox.* keys exist');
  for (const lang of LANGS) {
    for (const key of sandboxKeys) assert.ok(MESSAGES[lang][key]?.trim(), `${lang}.${key}`);
  }
  // and every key the page names is defined
  for (const [, key] of html.matchAll(/data-i18n="([^"]+)"/g)) assert.ok(key in MESSAGES.en, key);
  for (const [, key] of js.matchAll(/'(sandbox\.[\w.]+)'/g)) assert.ok(key in MESSAGES.en, key);
});

test('the page renders steps 1.1, 1.2, 2.1, 3.1, 3.2, 3.3 in order', () => {
  const ids = ['before', 'step-1-1', 'step-1-2', 'step-2-1', 'step-3-1', 'step-3-2', 'step-3-3', 'another'];
  const at = ids.map((id) => html.indexOf(`id="${id}"`));
  for (const [i, pos] of at.entries()) assert.ok(pos > 0, ids[i]);
  assert.deepEqual([...at].sort((a, b) => a - b), at);
});

test('citizen fields are set with textContent, never innerHTML', () => {
  assert.doesNotMatch(js, /innerHTML|outerHTML|insertAdjacentHTML/);
  assert.match(js, /textContent/);
});

test('links point to /downloads/wallet.apk, /downloads/verifier-mobile.apk and /verifier/', () => {
  assert.match(html, /href="\/downloads\/wallet\.apk"/);
  assert.match(html, /href="\/downloads\/verifier-mobile\.apk"/);
  assert.match(html, /href="\/verifier\/\?age=18"/);
  assert.match(html, /href="https:\/\/db-ip\.com"/);
});

test('a failed citizen fetch shows sandbox.citizensUnavailable', async () => {
  const reply = (status, body) => async () => ({ ok: status < 300, status, json: async () => body });
  assert.equal(await loadCitizens(reply(503, { error: 'registry_unavailable' })), null);
  assert.equal(await loadCitizens(reply(404, { error: 'not_found' })), null);
  assert.equal(await loadCitizens(reply(200, { nope: 1 })), null);
  assert.equal(await loadCitizens(async () => { throw new TypeError('offline'); }), null);
  const body = { citizens: [{ citizenId: 'AGE-000008' }], demoPassword: 'pw' };
  assert.deepEqual(await loadCitizens(reply(200, body)), body);
  // and the page turns null into that message
  assert.match(js, /loadCitizens\(\)/);
  assert.match(js, /'sandbox\.citizensUnavailable'/);
});

test('sandbox.css uses no colour literal outside coss-tokens.css', () => {
  const css = read('sandbox.css');
  assert.doesNotMatch(css, /#[0-9a-fA-F]{3,8}\b/);
  assert.doesNotMatch(css, /\brgba?\(|\bhsla?\(/);
  assert.doesNotMatch(css, /:\s*(white|black|red|gray|grey|silver|green)\b/i);
  // and the tokens file is the verbatim copy
  assert.equal(read('coss-tokens.css'), readFileSync(new URL('../../docs/superpowers/specs/assets/coss/coss-tokens.css', import.meta.url), 'utf8'));
});

test('the page loads no third-party font or script', () => {
  for (const [tag] of html.matchAll(/<(link|script)\b[^>]*>/g)) assert.doesNotMatch(tag, /https?:/, tag);
  assert.doesNotMatch(read('sandbox.css'), /url\(\s*['"]?https?:/);
  assert.doesNotMatch(read('sandbox.css'), /@import/);
});
