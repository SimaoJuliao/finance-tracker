import { useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { useExpenseStore } from '../../store/useExpenseStore';
import { useCategoryStore } from '../../store/useCategoryStore';
import { useRecurringExpenseStore } from '../../store/useRecurringExpenseStore';
import { useAuthStore } from '../../store/useAuthStore';
import { useTranslation } from '../../i18n';
import { getMonthName, getDaysInMonth, exportToCSV, ALL } from '../../utils';
import type { Expense } from '../../types';

export const MONTHS = Array.from({ length: 12 }, (_, i) => i + 1);

export const useExpensesPage = () => {
  const { expenses, years, loading, filters, fetchExpenses, fetchYears, deleteExpense, setFilters } = useExpenseStore();
  const { categories, fetchCategories } = useCategoryStore();
  const { recurring, fetchRecurring } = useRecurringExpenseStore();
  const { t } = useTranslation();

  const [deleteId, setDeleteId]       = useState<string | null>(null);
  const [deleting, setDeleting]       = useState(false);
  const [editExpense, setEditExpense] = useState<Expense | null>(null);
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [applying, setApplying]       = useState(false);

  useEffect(() => { fetchCategories(); }, [fetchCategories]);
  // Category exclusion is applied client-side, so we only refetch on month/year —
  // and under "All years" the query already ignores the month, so it stays one fetch.
  const fetchKey = filters.year === ALL ? 'all' : `${filters.year}-${filters.month}`;
  useEffect(() => { fetchExpenses(); }, [fetchKey, fetchExpenses]);
  useEffect(() => { fetchRecurring();  }, [fetchRecurring]);
  useEffect(() => { fetchYears(); }, [fetchYears]);

  /**
   * Years for the filter: those the DB reports, plus any seen in the loaded
   * rows (a just-added expense in a new year) and the selected one, so the
   * dropdown is never showing a value it does not list.
   */
  const yearOptions = useMemo(() => {
    const set = new Set(years);
    for (const e of expenses) set.add(Number(e.date.slice(0, 4)));
    if (filters.year !== ALL) set.add(filters.year);
    return [...set].sort((a, b) => b - a);
  }, [years, expenses, filters.year]);

  const filtered = useMemo(() => {
    const excluded = new Set(filters.excludedCategoryIds);
    let result = excluded.size > 0
      ? expenses.filter((e) => !excluded.has(e.category_id))
      : expenses;
    // "All years" fetches without date bounds, so the month narrowing happens here.
    if (filters.year === ALL && filters.month !== ALL) {
      result = result.filter((e) => Number(e.date.slice(5, 7)) === filters.month);
    }
    if (filters.search) {
      const q = filters.search.toLowerCase();
      result = result.filter(
        (e) => e.description.toLowerCase().includes(q) || e.category?.name.toLowerCase().includes(q)
      );
    }
    return result;
  }, [expenses, filters.search, filters.excludedCategoryIds, filters.year, filters.month]);

  const toggleCategoryFilter = (id: string) => {
    const excluded = filters.excludedCategoryIds;
    setFilters({
      excludedCategoryIds: excluded.includes(id)
        ? excluded.filter((x) => x !== id)
        : [...excluded, id],
    });
  };
  const showAllCategories = () => setFilters({ excludedCategoryIds: [] });
  const hideAllCategories = () => setFilters({ excludedCategoryIds: categories.map((c) => c.id) });

  const total = useMemo(
    () => filtered.reduce((sum, e) => sum + Number(e.amount), 0),
    [filtered]
  );

  const pendingRecurring = useMemo(() => {
    // Recurring expenses are applied to one concrete month, so an open-ended
    // month or year filter has no month to apply them to.
    if (filters.month === ALL || filters.year === ALL) return [];
    const monthPrefix = `${filters.year}-${String(filters.month).padStart(2, '0')}`;
    const applied = new Set(
      expenses
        .filter((e) => e.date.startsWith(monthPrefix))
        .map((e) => `${e.description}|${e.category_id}|${Number(e.amount)}`)
    );
    return recurring.filter(
      (r) => r.active && !applied.has(`${r.description}|${r.category_id}|${Number(r.amount)}`)
    );
  }, [recurring, expenses, filters.month, filters.year]);

  const monthName = filters.month === ALL ? t('expenses.allMonths') : getMonthName(filters.month);
  const yearName  = filters.year === ALL ? t('expenses.allYears') : String(filters.year);
  // "All months" alone reads better as just the year, so only the month is dropped.
  const periodLabel = filters.month === ALL ? yearName : `${monthName} ${yearName}`;

  const handleDelete = async () => {
    if (!deleteId) return;
    setDeleting(true);
    try {
      await deleteExpense(deleteId);
      toast.success(t('expenses.deleteSuccess'));
    } catch {
      toast.error(t('expenses.deleteFailed'));
    } finally {
      setDeleting(false);
      setDeleteId(null);
    }
  };

  const handleExport = () => {
    if (filtered.length === 0) { toast.error(t('settings.exportNoData')); return; }
    const data = filtered.map((e) => ({
      date: e.date,
      description: e.description,
      category: e.category?.name ?? 'Unknown',
      amount: Number(e.amount),
    }));
    const period = filters.year === ALL ? 'all' : String(filters.year);
    const filename = filters.month === ALL
      ? `expenses-${period}.csv`
      : `expenses-${period}-${String(filters.month).padStart(2, '0')}.csv`;
    exportToCSV(data, filename);
    toast.success(t('settings.exportSuccess', { count: data.length, filename }));
  };

  const handleApplyRecurring = async () => {
    if (pendingRecurring.length === 0) return;
    setApplying(true);
    try {
      const user = useAuthStore.getState().user;
      if (!user) return;
      const rows = pendingRecurring.map((r) => {
        const day = Math.min(r.day_of_month, getDaysInMonth(filters.year, filters.month));
        return {
          description: r.description,
          amount: r.amount,
          category_id: r.category_id,
          date: `${filters.year}-${String(filters.month).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
          user_id: user.id,
        };
      });
      await useExpenseStore.getState().bulkAddExpenses(rows);
      toast.success(t('recurring.applySuccess', { count: pendingRecurring.length }));
    } catch {
      toast.error(t('recurring.applyFailed'));
    } finally {
      setApplying(false);
    }
  };

  return {
    filtered, loading, filters, setFilters, categories, yearOptions,
    toggleCategoryFilter, showAllCategories, hideAllCategories,
    deleteId, setDeleteId, deleting,
    editExpense, setEditExpense,
    addModalOpen, setAddModalOpen,
    applying,
    pendingRecurring,
    monthName, periodLabel, total,
    handleDelete, handleExport, handleApplyRecurring,
    t,
  };
};
