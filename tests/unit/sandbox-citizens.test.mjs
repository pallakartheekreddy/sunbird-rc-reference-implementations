import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
const citizens = JSON.parse(read('deploy/sandbox-citizens.json'));

test('lists AGE-000001 to AGE-000008, each once', () => {
  const want = Array.from({ length: 8 }, (_, i) => `AGE-${String(i + 1).padStart(6, '0')}`);
  assert.deepEqual(citizens.map((c) => c.citizenId), want);
});

test('never lists the unmapped fixture or a TRY- record', () => {
  for (const c of citizens) {
    assert.notEqual(c.username, 'citizen.unmapped');
    assert.ok(!c.citizenId.startsWith('TRY-'));
  }
});

test('every listed citizen is seeded', () => {
  const seed = read('scripts/seed-age-citizens.sh');
  for (const c of citizens) assert.ok(seed.includes(c.citizenId), c.citizenId);
});

test('every listed citizen has a realm-age.json user with that citizenId', () => {
  const users = JSON.parse(read('deploy/keycloak/realm-age.json')).users;
  for (const c of citizens) {
    const u = users.find((x) => x.username === c.username);
    assert.ok(u, c.username);
    assert.deepEqual(u.attributes?.citizenId, [c.citizenId]);
  }
});

test('the 16-year-old is seeded with seed_aged so it stays 16', () => {
  assert.match(read('scripts/seed-age-citizens.sh'), /seed_aged AGE-000008 16/);
});
