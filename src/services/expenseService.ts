import { supabase } from '../lib/supabase';
import { fetchAllRows } from '../lib/fetchAllRows';
import { getDaysInMonth, buildYearRange, ALL } from '../utils';
import type { Expense, NewExpense, ExpenseFilters } from '../types';

/**
 * Date bounds for a filter, or null for "all years" — in which case the month
 * filter is applied client-side (see ExpensesPage.helper).
 */
const dateBounds = (filters: ExpenseFilters): { start: string; end: string } | null => {
  if (filters.year === ALL) return null;
  if (filters.month === ALL) {
    return { start: `${filters.year}-01-01`, end: `${filters.year}-12-31` };
  }
  const mm = String(filters.month).padStart(2, '0');
  const dd = String(getDaysInMonth(filters.year, filters.month)).padStart(2, '0');
  return { start: `${filters.year}-${mm}-01`, end: `${filters.year}-${mm}-${dd}` };
};

export async function fetchExpenses(filters: ExpenseFilters): Promise<Expense[]> {
  const bounds = dateBounds(filters);

  // Category exclusion is applied client-side (see ExpensesPage), so the query
  // always returns the full month/year range.
  return fetchAllRows<Expense>((from, to) => {
    let query = supabase.from('expenses').select('*, category:categories(*)');
    if (bounds) query = query.gte('date', bounds.start).lte('date', bounds.end);
    return query
      .order('date', { ascending: false })
      .order('id')
      .range(from, to);
  });
}

/** Years to offer in the year filter, derived from the oldest/newest expense. */
export async function fetchExpenseYears(): Promise<number[]> {
  const [oldest, newest] = await Promise.all([
    supabase.from('expenses').select('date').order('date', { ascending: true }).limit(1),
    supabase.from('expenses').select('date').order('date', { ascending: false }).limit(1),
  ]);
  if (oldest.error) throw oldest.error;
  if (newest.error) throw newest.error;
  return buildYearRange(oldest.data?.[0]?.date, newest.data?.[0]?.date);
}

export async function insertExpense(expense: NewExpense & { user_id: string }): Promise<Expense> {
  const { data, error } = await supabase
    .from('expenses')
    .insert(expense)
    .select('*, category:categories(*)')
    .single();
  if (error) throw error;
  return data as Expense;
}

export async function bulkInsertExpenses(rows: (NewExpense & { user_id: string })[]): Promise<Expense[]> {
  const { data, error } = await supabase
    .from('expenses')
    .insert(rows)
    .select('*, category:categories(*)');
  if (error) throw error;
  return (data ?? []) as Expense[];
}

export async function updateExpense(id: string, updates: Partial<NewExpense>): Promise<Expense> {
  const { data, error } = await supabase
    .from('expenses')
    .update(updates)
    .eq('id', id)
    .select('*, category:categories(*)')
    .single();
  if (error) throw error;
  return data as Expense;
}

export async function deleteExpense(id: string): Promise<void> {
  const { error } = await supabase.from('expenses').delete().eq('id', id);
  if (error) throw error;
}

export async function countExpensesForCategory(categoryId: string): Promise<number> {
  const { count, error } = await supabase
    .from('expenses')
    .select('id', { count: 'exact', head: true })
    .eq('category_id', categoryId);
  if (error) throw error;
  return count ?? 0;
}
