// IPv4 address -> 2-letter country, for anonymous usage counts only.
//
// Data: IP Geolocation by DB-IP (https://db-ip.com), "IP to Country Lite",
// licensed CC BY 4.0. The licence requires attribution: the sandbox page must
// carry a visible "IP Geolocation by DB-IP" link to https://db-ip.com.
//
// The address is looked up once, at session creation, and only the code is kept.

import { readFile } from 'node:fs/promises';
import { gunzipSync } from 'node:zlib';

const ipv4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/;

function toNumber(ip) {
  const m = ipv4.exec(String(ip ?? '').trim());
  if (!m || m.slice(1).some((o) => Number(o) > 255)) return null;
  return m.slice(1).reduce((n, o) => n * 256 + Number(o), 0);
}

/** Parses `start,end,CC` rows (optionally quoted). IPv6 rows are skipped. */
export function parseCountryTable(csvText) {
  const rows = [];
  for (const line of csvText.split('\n')) {
    const [a, b, cc] = line.trim().replace(/"/g, '').split(',');
    const start = toNumber(a);
    const end = toNumber(b);
    if (start === null || end === null || !/^[A-Z]{2}$/.test(cc ?? '')) continue;
    rows.push({ start, end, cc });
  }
  return rows.sort((x, y) => x.start - y.start);
}

/** `'ZZ'` for IPv6, malformed input, or an address in no range. */
export function lookupCountry(table, ip) {
  const n = toNumber(ip);
  if (n === null) return 'ZZ';
  let lo = 0;
  let hi = table.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const r = table[mid];
    if (n < r.start) hi = mid - 1;
    else if (n > r.end) lo = mid + 1;
    else return r.cc;
  }
  return 'ZZ';
}

/** Loads a gzipped CSV; `[]` (every lookup `'ZZ'`) if it is absent or unreadable. */
export async function loadCountryTable(path) {
  try {
    return parseCountryTable(gunzipSync(await readFile(path)).toString('utf8'));
  } catch {
    return [];
  }
}
