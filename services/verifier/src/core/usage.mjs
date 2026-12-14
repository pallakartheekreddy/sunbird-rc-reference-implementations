// Anonymous usage counts: day (UTC) -> country -> "site|threshold|outcome" -> n.
//
// This is what the public page means by "usage is counted by country and flow;
// no personal data is logged". The stored JSON holds only those keys and
// numbers: no session id, IP, holder or claim value, and the country code was
// resolved at session creation so the address is never kept. Days older than
// keepDays are dropped on flush.

import fs from 'node:fs';
import path from 'node:path';

const FINAL = new Set(['decided', 'rejected', 'declined', 'cancelled']);
const DAY_MS = 86_400_000;

function load(file) {
  try {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (parsed && typeof parsed.days === 'object' && parsed.days !== null && !Array.isArray(parsed.days)) {
      return parsed.days;
    }
  } catch {
    // fall through to a fresh start
  }
  console.log('[verifier] usage file missing, empty or unreadable; starting with fresh counts');
  return {};
}

/**
 * @param {{file: string, now?: () => number, keepDays?: number}} options
 */
export function usageCounter({ file, now = () => Date.now(), keepDays = 30 }) {
  const days = load(file);
  const seen = new Set(); // ponytail: ids of counted sessions; grows with traffic, bounded by restart

  const prune = () => {
    const cutoff = new Date(now() - keepDays * DAY_MS).toISOString().slice(0, 10);
    for (const d of Object.keys(days)) if (d < cutoff) delete days[d];
  };

  return {
    record(sessionId, session, body) {
      if (!body || !FINAL.has(body.state) || seen.has(sessionId)) return;
      seen.add(sessionId);
      const outcome =
        body.state === 'decided' ? body.decision : body.state === 'rejected' ? 'invalid' : body.state;
      const day = new Date(now()).toISOString().slice(0, 10);
      const key = `${session.site || 'verifier'}|${session.threshold}|${outcome}`;
      const byCountry = (days[day] ??= {});
      const counts = (byCountry[session.country || 'ZZ'] ??= {});
      counts[key] = (counts[key] ?? 0) + 1;
    },

    snapshot() {
      return { days: structuredClone(days) };
    },

    flush() {
      prune();
      const tmp = `${file}.tmp`;
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(tmp, JSON.stringify({ days }));
      fs.renameSync(tmp, file);
    },
  };
}
