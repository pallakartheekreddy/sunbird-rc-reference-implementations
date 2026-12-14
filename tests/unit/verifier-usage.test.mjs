// Anonymous usage counts by day, country and flow. What breaks if this fails:
// a poll counts one session many times, personal data lands on disk, or old
// days are kept past 30.

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { usageCounter } from '../../services/verifier/src/core/usage.mjs';

const tmp = () => path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'usage-')), 'usage.json');
const DAY = 86_400_000;
const T0 = Date.UTC(2026, 11, 14, 12);
const session = { useCase: 'age', site: 'shop', threshold: 18, country: 'IN' };
const decided = { state: 'decided', decision: 'APPROVED' };

test('counts a session once, at its first final state', () => {
  const u = usageCounter({ file: tmp(), now: () => T0 });
  u.record('a', session, { state: 'waiting' });
  u.record('a', session, decided);
  u.record('a', session, decided);
  assert.deepEqual(u.snapshot(), { days: { '2026-12-14': { IN: { 'shop|18|APPROVED': 1 } } } });
});

test('rejected is counted as invalid', () => {
  const u = usageCounter({ file: tmp(), now: () => T0 });
  u.record('a', { ...session, country: undefined }, { state: 'rejected', reason: 'x' });
  assert.deepEqual(u.snapshot().days['2026-12-14'], { ZZ: { 'shop|18|invalid': 1 } });
});

test('drops days older than 30 on flush', () => {
  const file = tmp();
  let t = T0 - 31 * DAY;
  const u = usageCounter({ file, now: () => t });
  u.record('old', session, decided);
  t = T0 - 29 * DAY;
  u.record('recent', session, decided);
  t = T0;
  u.flush();
  const days = Object.keys(JSON.parse(fs.readFileSync(file, 'utf8')).days);
  assert.deepEqual(days, ['2026-11-15']);
});

test('a missing, empty or corrupt usage file starts from zero', () => {
  const file = tmp();
  const empty = { days: {} };
  assert.deepEqual(usageCounter({ file, now: () => T0 }).snapshot(), empty);
  fs.writeFileSync(file, '');
  assert.deepEqual(usageCounter({ file, now: () => T0 }).snapshot(), empty);
  fs.writeFileSync(file, '{not json');
  assert.deepEqual(usageCounter({ file, now: () => T0 }).snapshot(), empty);
  fs.writeFileSync(file, '{"days":[1]}');
  assert.deepEqual(usageCounter({ file, now: () => T0 }).snapshot(), empty);
});

test('counts survive a flush and reload', () => {
  const file = tmp();
  const u = usageCounter({ file, now: () => T0 });
  u.record('a', session, decided);
  u.flush();
  assert.deepEqual(usageCounter({ file, now: () => T0 }).snapshot(), u.snapshot());
});

test('the stored entry has no ip, sessionId, holder or claim values', () => {
  const file = tmp();
  const u = usageCounter({ file, now: () => T0 });
  u.record('sess-secret-id', { ...session, ip: '203.0.113.9', holder: 'did:key:zHolder', claims: { dob: '1990-01-01' } },
    { ...decided, reason: 'born 1990-01-01', checks: { proof: 'OK' } });
  u.flush();
  const text = fs.readFileSync(file, 'utf8');
  for (const leak of ['203.0.113.9', 'sess-secret-id', 'zHolder', '1990', 'born', 'proof']) {
    assert.ok(!text.includes(leak), `leaked ${leak}`);
  }
});
