import { supabase } from '../lib/supabase';
import { fetchAllRows } from '../lib/fetchAllRows';

type AnalysisRow = { date: string; amount: number };

const fetchRows = async (
  table: 'expenses' | 'incomes',
  startDate: string,
  endDate: string
): Promise<AnalysisRow[]> => {
  const rows = await fetchAllRows<AnalysisRow>((from, to) =>
    supabase
      .from(table)
      .select('date, amount')
      .gte('date', startDate)
      .lte('date', endDate)
      .order('date')
      .order('id')
      .range(from, to)
  );
  return rows.map((r) => ({ date: r.date, amount: Number(r.amount) }));
};

export async function fetchAnalysisData(
  startDate: string,
  endDate: string
): Promise<{ expenses: AnalysisRow[]; incomes: AnalysisRow[] }> {
  const [expenses, incomes] = await Promise.all([
    fetchRows('expenses', startDate, endDate),
    fetchRows('incomes', startDate, endDate),
  ]);
  return { expenses, incomes };
}
