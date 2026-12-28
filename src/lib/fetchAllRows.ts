/** Supabase returns at most 1000 rows per request by default, with no warning. */
const PAGE_SIZE = 1000;

/**
 * Runs a query page by page until every row has been read.
 *
 * `getPage` must build a fresh query with `.range(from, to)` and a unique sort
 * order (e.g. date, then id), otherwise rows can repeat or be skipped between
 * pages.
 */
export async function fetchAllRows<T>(
  getPage: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>
): Promise<T[]> {
  const rows: T[] = [];
  for (;;) {
    const { data, error } = await getPage(rows.length, rows.length + PAGE_SIZE - 1);
    if (error) throw error;
    const page = data ?? [];
    rows.push(...page);
    if (page.length < PAGE_SIZE) return rows;
  }
}
