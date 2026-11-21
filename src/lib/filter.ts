/** Case-insensitive "does any of these fields contain the query?" for client-side search. */
export function matchesQuery<T>(row: T, query: string, fields: (keyof T)[]): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return fields.some((f) => String(row[f] ?? '').toLowerCase().includes(q));
}
