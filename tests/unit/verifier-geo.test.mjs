// Country lookup for usage counting. What breaks if this fails: visits are
// attributed to the wrong country, or an IPv6 / junk address crashes a session.

import test from 'node:test';
import assert from 'node:assert/strict';
import { parseCountryTable, lookupCountry } from '../../services/verifier/src/core/geo.mjs';

const csv = [
  '"10.0.0.0","10.0.0.255","AA"',
  '"2001:db8::","2001:db8::ffff","BB"', // IPv6 rows are skipped
  '"1.0.0.0","1.0.0.255","CC"',
  '"200.0.0.0","200.0.1.255","DD"',
].join('\n');
const table = parseCountryTable(csv);

test('parses IPv4 rows only, sorted', () => {
  assert.deepEqual(table.map((r) => r.cc), ['CC', 'AA', 'DD']);
});

test('finds the country at range start, middle and end', () => {
  assert.equal(lookupCountry(table, '1.0.0.0'), 'CC');
  assert.equal(lookupCountry(table, '10.0.0.128'), 'AA');
  assert.equal(lookupCountry(table, '200.0.1.255'), 'DD');
});

test('outside every range is ZZ', () => assert.equal(lookupCountry(table, '9.9.9.9'), 'ZZ'));
test('IPv6 is ZZ', () => assert.equal(lookupCountry(table, '::1'), 'ZZ'));
test('malformed is ZZ', () => {
  assert.equal(lookupCountry(table, 'not-an-ip'), 'ZZ');
  assert.equal(lookupCountry(table, undefined), 'ZZ');
  assert.equal(lookupCountry(table, '1.2.3.999'), 'ZZ');
});
test('empty table is ZZ', () => assert.equal(lookupCountry([], '1.0.0.1'), 'ZZ'));
