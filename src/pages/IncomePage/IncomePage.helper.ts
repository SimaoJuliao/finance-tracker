import { useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { useIncomeStore } from '../../store/useIncomeStore';
import { useIncomeCategoryStore } from '../../store/useIncomeCategoryStore';
import { useRecurringIncomeStore } from '../../store/useRecurringIncomeStore';
import { useAuthStore } from '../../store/useAuthStore';
import { useTranslation } from '../../i18n';
import { getMonthName, getDaysInMonth, exportToCSV, ALL } from '../../utils';
import type { Income } from '../../types';

export const MONTHS = Array.from({ length: 12 }, (_, i) => i + 1);

export const useIncomePage = () => {
  const { incomes, years, loading, filters, fetchIncomes, fetchYears, deleteIncome, setFilters } = useIncomeStore();
  const { incomeCategories, fetchIncomeCategories } = useIncomeCategoryStore();
  const { recurring, fetchRecurring } = useRecurringIncomeStore();
  const { t } = useTranslation();

  const [deleteId, setDeleteId]         = useState<string | null>(null);
  const [deleting, setDeleting]         = useState(false);
  const [editIncome, setEditIncome]     = useState<Income | null>(null);
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [applying, setApplying]         = useState(false);

  useEffect(() => { fetchIncomeCategories(); }, [fetchIncomeCategories]);

  // Category exclusion is applied client-side, so we only refetch on month/year.
  // Under "All years" the query already ignores the month, so it stays one fetch.
  const fetchKey = filters.year === ALL ? 'all' : `${filters.year}-${filters.month}`;
  useEffect(() => { fetchIncomes(); }, [fetchKey, fetchIncomes]);
  useEffect(() => { fetchRecurring(); }, [fetchRecurring]);
  useEffect(() => { fetchYears(); }, [fetchYears]);

  /**
   * Years for the filter: those the DB reports, plus any seen in the loaded
   * rows (a just-added income in a new year) and the selected one, so the
   * dropdown is never showing a value it does not list.
   */
  const yearOptions = useMemo(() => {
    const set = new Set(years);
    for (const i of incomes) set.add(Number(i.date.slice(0, 4)));
    if (filters.year !== ALL) set.add(filters.year);
    return [...set].sort((a, b) => b - a);
  }, [years, incomes, filters.year]);

  const filtered = useMemo(() => {
    const excluded = new Set(filters.excludedCategoryIds);
    let result = excluded.size > 0
      ? incomes.filter((e) => !excluded.has(e.income_category_id))
      : incomes;
    // "All years" fetches without date bounds, so the month narrowing happens here.
    if (filters.year === ALL && filters.month !== ALL) {
      result = result.filter((i) => Number(i.date.slice(5, 7)) === filters.month);
    }
    if (filters.search) {
      const q = filters.search.toLowerCase();
      result = result.filter(
        (e) =>
          e.description.toLowerCase().includes(q) ||
          e.income_category?.name.toLowerCase().includes(q)
      );
    }
    return result;
  }, [incomes, filters.search, filters.excludedCategoryIds, filters.year, filters.month]);

  const toggleCategoryFilter = (id: string) => {
    const excluded = filters.excludedCategoryIds;
    setFilters({
      excludedCategoryIds: excluded.includes(id)
        ? excluded.filter((x) => x !== id)
        : [...excluded, id],
    });
  };
  const showAllCategories = () => setFilters({ excludedCategoryIds: [] });
  const hideAllCategories = () => setFilters({ excludedCategoryIds: incomeCategories.map((c) => c.id) });

  const total = useMemo(
    () => filtered.reduce((sum, e) => sum + Number(e.amount), 0),
    [filtered]
  );

  const pendingRecurring = useMemo(() => {
    // Recurring income is applied to one concrete month, so an open-ended
    // month or year filter has no month to apply it to.
    if (filters.month === ALL || filters.year === ALL) return [];
    const monthPrefix = `${filters.year}-${String(filters.month).padStart(2, '0')}`;
    const applied = new Set(
      incomes
        .filter((i) => i.date.startsWith(monthPrefix))
        .map((i) => `${i.description}|${i.income_category_id}|${Number(i.amount)}`)
    );
    return recurring.filter(
      (r) => r.active && !applied.has(`${r.description}|${r.income_category_id}|${Number(r.amount)}`)
    );
  }, [recurring, incomes, filters.month, filters.year]);

  const monthName = filters.month === ALL ? t('income.allMonths') : getMonthName(filters.month);
  const yearName  = filters.year === ALL ? t('income.allYears') : String(filters.year);
  // "All months" alone reads better as just the year, so only the month is dropped.
  const periodLabel = filters.month === ALL ? yearName : `${monthName} ${yearName}`;

  const handleExport = () => {
    if (filtered.length === 0) { toast.error(t('income.exportNoData')); return; }
    const data = filtered.map((i) => ({
      date: i.date,
      description: i.description,
      category: i.income_category?.name ?? 'Unknown',
      amount: Number(i.amount),
    }));
    const period = filters.year === ALL ? 'all' : String(filters.year);
    const filename = filters.month === ALL
      ? `income-${period}.csv`
      : `income-${period}-${String(filters.month).padStart(2, '0')}.csv`;
    exportToCSV(data, filename);
    toast.success(t('income.exportSuccess', { count: data.length, filename }));
  };

  const handleDelete = async () => {
    if (!deleteId) return;
    setDeleting(true);
    try {
      await deleteIncome(deleteId);
      toast.success(t('income.deleteSuccess'));
    } catch {
      toast.error(t('income.deleteFailed'));
    } finally {
      setDeleting(false);
      setDeleteId(null);
    }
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
          description:        r.description,
          amount:             r.amount,
          income_category_id: r.income_category_id,
          member_id:          null,
          date: `${filters.year}-${String(filters.month).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
          user_id: user.id,
        };
      });
      await useIncomeStore.getState().bulkAddIncomes(rows);
      toast.success(t('recurringIncome.applySuccess', { count: pendingRecurring.length }));
    } catch {
      toast.error(t('recurringIncome.applyFailed'));
    } finally {
      setApplying(false);
    }
  };

  return {
    filtered, loading, filters, setFilters,
    incomeCategories, yearOptions,
    toggleCategoryFilter, showAllCategories, hideAllCategories,
    deleteId, setDeleteId, deleting,
    editIncome, setEditIncome,
    addModalOpen, setAddModalOpen,
    applying,
    pendingRecurring,
    monthName, periodLabel, total,
    handleDelete, handleExport, handleApplyRecurring,
    t,
  };
};
