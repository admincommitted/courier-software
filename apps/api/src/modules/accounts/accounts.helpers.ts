import { istEndOpt, istStartOpt } from '../../utils/dates';

/** GST % on sales (env GST_RATE, default 18). */
export const gstRate = () => Number(process.env.GST_RATE ?? 18);

/** `{ [field]: { gte, lte } }` for an IST from / to date filter, or nothing when neither is given. */
export const dateRange = (field: string, q: { from?: Date; to?: Date }) =>
  q.from || q.to ? { [field]: { gte: istStartOpt(q.from), lte: istEndOpt(q.to) } } : {};

/** Pushes `row` into the list kept under `key`. */
export function groupInto<T>(map: Map<string, T[]>, key: string, row: T) {
  const list = map.get(key);
  if (list) list.push(row);
  else map.set(key, [row]);
}

/**
 * Runs `query` for slices of `values` and joins the results. SQL Server takes at most 2100 parameters per
 * query, so a long `IN (...)` list (bill lines, imported AWBs) is sent in slices. Slices run one after the
 * other, so it is safe inside a transaction.
 */
export async function inChunks<V, T>(values: V[], query: (slice: V[]) => Promise<T[]>, size = 1000): Promise<T[]> {
  const out: T[] = [];
  for (let i = 0; i < values.length; i += size) out.push(...(await query(values.slice(i, i + size))));
  return out;
}
