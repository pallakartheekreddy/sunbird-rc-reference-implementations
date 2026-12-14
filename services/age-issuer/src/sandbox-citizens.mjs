// Read-only list of the seeded synthetic citizens for the public /sandbox/ page.
//
// This deliberately publishes the sandbox citizens' password, so it is OFF unless
// SANDBOX_PUBLIC_CITIZENS is exactly "true". Sandbox deployments only: every
// citizen listed is synthetic. Registry data is read per request (cached 60 s),
// never written, and only the ids named in the mapping file are exposed.

import { deriveAgeClaims, parseCalendarDate, completedYears } from './age-claims.mjs';

const CACHE_MS = 60_000;

/**
 * The password published with the list. SANDBOX_CITIZEN_PASSWORD belongs to the
 * listed age citizens only; the farmer.* and learner.* accounts keep
 * DEMO_CITIZEN_PASSWORD, which must never be published. The fallback exists so a
 * local stack bootstrapped before the split keeps working; a public sandbox must
 * set SANDBOX_CITIZEN_PASSWORD.
 */
export const sandboxPassword = (env) => env.SANDBOX_CITIZEN_PASSWORD || env.DEMO_CITIZEN_PASSWORD || '';

/** One list entry, or null for a record that is not a seeded AGE- citizen. */
export function sandboxEntry(record, mapping, now = new Date()) {
  if (!record?.citizenId?.startsWith('AGE-')) return null;
  const { ageOver16, ageOver18, name, dateOfBirth } = deriveAgeClaims(record, now);
  const today = { year: now.getUTCFullYear(), month: now.getUTCMonth() + 1, day: now.getUTCDate() };
  return {
    citizenId: record.citizenId,
    name,
    dateOfBirth,
    age: completedYears(parseCalendarDate(dateOfBirth), today),
    ageOver16,
    ageOver18,
    username: mapping.username,
  };
}

/** @returns {() => Promise<{status: number, body: object}>} */
export function createSandboxHandler({ registry, mappings, password, enabled, now = () => new Date() }) {
  let cached = null; // { at, body } — successful lists only
  let pending = null; // the in-flight load, shared by concurrent cache misses

  const load = async () => {
    const at = now();
    try {
      const citizens = [];
      for (const mapping of mappings) {
        const entry = sandboxEntry(await registry.findCitizen(mapping.citizenId), mapping, at);
        if (entry) citizens.push(entry);
      }
      const body = { citizens, demoPassword: password };
      cached = { at, body };
      return { status: 200, body };
    } catch (err) {
      console.error(`[age-issuer] /sandbox/citizens failed: ${err.message}`);
      return { status: 503, body: { error: 'registry_unavailable' } };
    }
  };

  return async () => {
    if (!enabled) return { status: 404, body: { error: 'not_found' } };
    if (cached && now() - cached.at < CACHE_MS) return { status: 200, body: cached.body };
    return (pending ??= load().finally(() => { pending = null; }));
  };
}
