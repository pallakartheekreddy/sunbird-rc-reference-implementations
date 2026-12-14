// The sandbox citizen list. null on any failure (registry down, list disabled,
// network error, unexpected body): the page then says so instead of showing an
// empty table. No DOM here, so the unit tests can call it.
export async function loadCitizens(fetchFn = fetch) {
  try {
    const res = await fetchFn('/api/sandbox/citizens', { headers: { accept: 'application/json' } });
    if (!res.ok) return null;
    const body = await res.json();
    return Array.isArray(body?.citizens) ? body : null;
  } catch {
    return null;
  }
}
