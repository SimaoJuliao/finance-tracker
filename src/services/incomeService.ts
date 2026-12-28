import { supabase } from '../lib/supabase';
import { fetchAllRows } from '../lib/fetchAllRows';
import { getDaysInMonth, buildYearRange, ALL } from '../utils';
import type { Income, NewIncome, IncomeFilters } from '../types';

/**
 * Date bounds for a filter, or null for "all years" — in which case the month
 * filter is applied client-side (see IncomePage.helper).
 */
const dateBounds = (filters: IncomeFilters): { start: string; end: string } | null => {
  if (filters.year === ALL) return null;
  if (filters.month === ALL) {
    return { start: `${filters.year}-01-01`, end: `${filters.year}-12-31` };
  }
  const mm = String(filters.month).padStart(2, '0');
  const dd = String(getDaysInMonth(filters.year, filters.month)).padStart(2, '0');
  return { start: `${filters.year}-${mm}-01`, end: `${filters.year}-${mm}-${dd}` };
};

export async function fetchIncomes(filters: IncomeFilters): Promise<Income[]> {
  const bounds = dateBounds(filters);

  // Category exclusion is applied client-side (see IncomePage), so the query
  // always returns the full month/year range.
  return fetchAllRows<Income>((from, to) => {
    let query = supabase.from('incomes').select('*, income_category:income_categories(*)');
    if (bounds) query = query.gte('date', bounds.start).lte('date', bounds.end);
    return query
      .order('date', { ascending: false })
      .order('id')
      .range(from, to);
  });
}

/** Years to offer in the year filter, derived from the oldest/newest income. */
export async function fetchIncomeYears(): Promise<number[]> {
  const [oldest, newest] = await Promise.all([
    supabase.from('incomes').select('date').order('date', { ascending: true }).limit(1),
    supabase.from('incomes').select('date').order('date', { ascending: false }).limit(1),
  ]);
  if (oldest.error) throw oldest.error;
  if (newest.error) throw newest.error;
  return buildYearRange(oldest.data?.[0]?.date, newest.data?.[0]?.date);
}

export async function insertIncome(income: NewIncome & { user_id: string }): Promise<Income> {
  const { data, error } = await supabase
    .from('incomes')
    .insert(income)
    .select('*, income_category:income_categories(*)')
    .single();
  if (error) throw error;
  return data as Income;
}

export async function bulkInsertIncomes(rows: (NewIncome & { user_id: string })[]): Promise<Income[]> {
  const { data, error } = await supabase
    .from('incomes')
    .insert(rows)
    .select('*, income_category:income_categories(*)');
  if (error) throw error;
  return (data ?? []) as Income[];
}

export async function updateIncome(id: string, updates: Partial<NewIncome>): Promise<Income> {
  const { data, error } = await supabase
    .from('incomes')
    .update(updates)
    .eq('id', id)
    .select('*, income_category:income_categories(*)')
    .single();
  if (error) throw error;
  return data as Income;
}

export async function deleteIncome(id: string): Promise<void> {
  const { error } = await supabase.from('incomes').delete().eq('id', id);
  if (error) throw error;
}

export async function fetchIncomeTotalForRange(startDate: string, endDate: string): Promise<number> {
  const { data, error } = await supabase
    .from('incomes')
    .select('amount')
    .gte('date', startDate)
    .lte('date', endDate);
  if (error) throw error;
  return (data ?? []).reduce((sum, r) => sum + Number(r.amount), 0);
}

export async function countIncomesForCategory(categoryId: string): Promise<number> {
  const { count, error } = await supabase
    .from('incomes')
    .select('id', { count: 'exact', head: true })
    .eq('income_category_id', categoryId);
  if (error) throw error;
  return count ?? 0;
}
