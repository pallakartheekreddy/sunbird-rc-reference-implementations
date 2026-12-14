// The public sandbox citizen list. What breaks if this fails: the demo password
// is published while the flag is off, an upstream error message leaks, or a
// failed registry read is cached for a minute.

import test from 'node:test';
import assert from 'node:assert/strict';
import { sandboxEntry, createSandboxHandler, sandboxPassword } from '../../services/age-issuer/src/sandbox-citizens.mjs';

const NOW = new Date('2026-12-14T00:00:00Z');
const mappings = [
  { citizenId: 'AGE-000001', username: 'citizen.meera', firstName: 'Meera', lastName: 'Nair' },
  { citizenId: 'AGE-000002', username: 'citizen.arjun', firstName: 'Arjun', lastName: 'Rao' },
];
const records = {
  'AGE-000001': { citizenId: 'AGE-000001', name: 'Meera Nair', dateOfBirth: '1998-04-02' },
  'AGE-000002': { citizenId: 'AGE-000002', name: 'Arjun Rao', dateOfBirth: '2012-01-01' },
};
const okRegistry = () => {
  const calls = [];
  return { calls, findCitizen: async (id) => (calls.push(id), records[id] ?? null) };
};
const make = (over = {}) =>
  createSandboxHandler({ registry: okRegistry(), mappings, password: 'pw-secret', enabled: true, now: () => NOW, ...over });

test('builds an entry with age and thresholds from the registry DoB', () => {
  assert.deepEqual(sandboxEntry(records['AGE-000001'], mappings[0], NOW), {
    citizenId: 'AGE-000001',
    name: 'Meera Nair',
    dateOfBirth: '1998-04-02',
    age: 28,
    ageOver16: true,
    ageOver18: true,
    username: 'citizen.meera',
  });
});

test('a TRY- record yields null', () => {
  assert.equal(sandboxEntry({ citizenId: 'TRY-ABC-1234', name: 'X', dateOfBirth: '2000-01-01' }, mappings[0], NOW), null);
});

test('disabled → 404 and no password in the body', async () => {
  const registry = okRegistry();
  const res = await make({ enabled: false, registry })();
  assert.equal(res.status, 404);
  assert.deepEqual(res.body, { error: 'not_found' });
  assert.ok(!JSON.stringify(res.body).includes('pw-secret'));
  assert.equal(registry.calls.length, 0);
});

test('registry throws → 503 registry_unavailable, no upstream message', async () => {
  const registry = { findCitizen: async () => { throw new Error('connect ECONNREFUSED registry:8081'); } };
  const res = await make({ registry })();
  assert.equal(res.status, 503);
  assert.deepEqual(res.body, { error: 'registry_unavailable' });
});

test('a 503 is not cached', async () => {
  let fail = true;
  const registry = { findCitizen: async (id) => { if (fail) throw new Error('x'); return records[id]; } };
  const handler = make({ registry });
  assert.equal((await handler()).status, 503);
  fail = false;
  assert.equal((await handler()).status, 200);
});

test('a mapped citizen missing from the registry is skipped, not an error', async () => {
  const registry = { findCitizen: async (id) => (id === 'AGE-000001' ? records[id] : null) };
  const res = await make({ registry })();
  assert.equal(res.status, 200);
  assert.deepEqual(res.body.citizens.map((c) => c.citizenId), ['AGE-000001']);
  assert.equal(res.body.demoPassword, 'pw-secret');
});

test('second call within 60 s does not hit the registry', async () => {
  const registry = okRegistry();
  let t = NOW;
  const handler = make({ registry, now: () => t });
  await handler();
  const n = registry.calls.length;
  t = new Date(NOW.getTime() + 59_000);
  await handler();
  assert.equal(registry.calls.length, n);
  t = new Date(NOW.getTime() + 61_000);
  await handler();
  assert.ok(registry.calls.length > n);
});

test('concurrent cache misses share one registry load', async () => {
  const registry = okRegistry();
  const handler = make({ registry });
  const results = await Promise.all([handler(), handler(), handler()]);
  assert.equal(registry.calls.length, mappings.length);
  assert.ok(results.every((r) => r.status === 200 && r.body === results[0].body));
});

test('publishes SANDBOX_CITIZEN_PASSWORD, never the farmer/learner DEMO_CITIZEN_PASSWORD when it is set', () => {
  assert.equal(sandboxPassword({ SANDBOX_CITIZEN_PASSWORD: 'sb', DEMO_CITIZEN_PASSWORD: 'demo' }), 'sb');
  assert.equal(sandboxPassword({ DEMO_CITIZEN_PASSWORD: 'demo' }), 'demo'); // local-dev fallback
  assert.equal(sandboxPassword({}), '');
});
