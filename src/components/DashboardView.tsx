import React, { useMemo, useState } from 'react';
import { ArrowDownAZ, ArrowRight, Calendar, Check, ChevronDown, ChevronLeft, ChevronRight, CreditCard, Eye, EyeOff, Lock, Plus, RefreshCw, Sparkles, Users } from 'lucide-react';
import { FREQUENCY_META, isExpenseAutoPay } from '../data/catalog';
import { Expense, PersonEntry, UserPreferences } from '../types/expense';
import {
  calculatePeriodSummary,
  calculatePayerSplit,
  calculatePersonalBudget,
  canMarkExpensePaid,
  findLinkedCardForExpense,
  formatDateIT,
  formatEUR,
  formatShortDateIT,
  getBillingCycleRuleLabel,
  getDaysUntil,
  getDefaultCardStatementIndex,
  getEffectiveNextDueDate,
  getEffectivePayer,
  getMonthLabel,
  getOverlappingCardStatements,
  getRelativeDueLabel,
  getSortedCustomDates,
  groupExpensesByCategory,
  isCreditCardExpense,
  isDebitCard,
  isOneTimePaid,
  toMonthlyEquivalent,
  todayISO,
} from '../utils/calculations';
import { playFeedback } from '../utils/feedback';
import { ProviderBadge } from './BrandIcon';

function formatDebitDate(iso: string, selectedYear: number): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return '—';
  const yr = Number(iso.slice(0, 4));
  return yr !== selectedYear ? formatDateIT(iso) : formatShortDateIT(iso);
}

interface DashboardViewProps {
  expenses: Expense[];
  people: PersonEntry[];
  preferences: UserPreferences;
  isGroupWorkspace: boolean;
  lockedPersonId: string | null;
  lockedPersonName?: string | null;
  activeGroupName?: string | null;
  onAddClick: () => void;
  onEditExpense: (expense: Expense) => void;
  onMarkPaid: (expense: Expense) => Promise<void>;
  selectedCardPeriod: { year: number; month: number };
  onChangeCardPeriod: (period: { year: number; month: number }) => void;
  onQuickUpdateCardAmount: (card: Expense, monthKey: string, rawAmount: number) => Promise<void>;
  onOpenCreditCards: () => void;
  onSeedSamples: () => Promise<void>;
  onOpenPersonalBudget: (openEditor?: boolean) => void;
  onToggleHideSalary: () => Promise<void>;
}

type FilterMode = 'all' | 'upcoming' | 'monthly' | 'annual' | 'one_time';
type SortMode = 'date' | 'alpha';

export const DashboardView: React.FC<DashboardViewProps> = ({
  expenses,
  people,
  preferences,
  isGroupWorkspace,
  lockedPersonId,
  lockedPersonName,
  activeGroupName,
  onAddClick,
  onEditExpense,
  onMarkPaid,
  selectedCardPeriod,
  onChangeCardPeriod,
  onQuickUpdateCardAmount,
  onOpenCreditCards,
  onSeedSamples,
  onOpenPersonalBudget,
  onToggleHideSalary,
}) => {
  const [period, setPeriod] = useState<'month' | 'year'>('month');
  const [filter, setFilter] = useState<FilterMode>('all');
  const [payerFilter, setPayerFilter] = useState<string>('all');
  const [sortMode, setSortMode] = useState<SortMode>('date');
  const [markingId, setMarkingId] = useState<string | null>(null);
  const [cardDrafts, setCardDrafts] = useState<Record<string, string>>({});
  const [selectedCardCycleKey, setSelectedCardCycleKey] = useState<Record<string, string>>({});
  const [savingCardKey, setSavingCardKey] = useState<string | null>(null);
  const [savedCardKey, setSavedCardKey] = useState<string | null>(null);
  const [showCardDetails, setShowCardDetails] = useState(false);
  const [expandedCategories, setExpandedCategories] = useState<Record<string, boolean>>({});
  const [seeding, setSeeding] = useState(false);

  const now = new Date();
  const today = todayISO();
  const activeExpenses = useMemo(() => expenses.filter((e) => e.active), [expenses]);
  const creditCards = useMemo(
    () =>
      activeExpenses
        .filter((e) => isCreditCardExpense(e))
        .map((card) => {
          const statements = getOverlappingCardStatements(
            card,
            selectedCardPeriod.year,
            selectedCardPeriod.month,
            activeExpenses,
            today,
            people
          );
          const primaryStatement =
            statements[getDefaultCardStatementIndex(statements)] || statements[0];
          return {
            card,
            dueInMonth: primaryStatement.dueDateISO,
            monthKey: primaryStatement.monthKey,
            breakdown: primaryStatement.breakdown,
            statements,
          };
        })
        .sort((a, b) => a.dueInMonth.localeCompare(b.dueInMonth)),
    [activeExpenses, selectedCardPeriod.year, selectedCardPeriod.month, today, people]
  );
  const shiftCardMonth = (delta: number) => {
    const d = new Date(selectedCardPeriod.year, selectedCardPeriod.month + delta, 1, 12, 0, 0, 0);
    onChangeCardPeriod({ year: d.getFullYear(), month: d.getMonth() });
    setSelectedCardCycleKey({});
  };
  const myActiveCards = useMemo(() => creditCards.map((c) => c.card), [creditCards]);
  const summary = useMemo(
    () => calculatePeriodSummary(activeExpenses, period, now.getFullYear(), now.getMonth()),
    [activeExpenses, period, now.getFullYear(), now.getMonth()]
  );
  const payerSplit = useMemo(
    () => calculatePayerSplit(activeExpenses, people, period, now.getFullYear(), now.getMonth()),
    [activeExpenses, people, period, now.getFullYear(), now.getMonth()]
  );

  const hasSalaryConfigured =
    typeof preferences.monthlySalary === 'number' && preferences.monthlySalary > 0;

  const personalBudgetSummary = useMemo(() => {
    if (!hasSalaryConfigured) return null;
    const targetPersonId: string | 'all' = isGroupWorkspace
      ? lockedPersonId || '__unlinked__'
      : preferences.personalBudgetPersonId &&
          people.some((p) => p.id === preferences.personalBudgetPersonId)
        ? preferences.personalBudgetPersonId
        : 'all';
    if (targetPersonId === '__unlinked__') return null;
    return calculatePersonalBudget(
      activeExpenses,
      people,
      targetPersonId,
      preferences.monthlySalary || 0,
      preferences.salaryPayDay ?? 27,
      {
        thirteenthAmount: preferences.thirteenthAmount,
        thirteenthDate: preferences.thirteenthDate,
        fourteenthAmount: preferences.fourteenthAmount,
        fourteenthDate: preferences.fourteenthDate,
        cycleMode: preferences.salaryCycleMode || 'payday',
      }
    );
  }, [
    hasSalaryConfigured,
    isGroupWorkspace,
    lockedPersonId,
    preferences.personalBudgetPersonId,
    preferences.monthlySalary,
    preferences.salaryPayDay,
    preferences.thirteenthAmount,
    preferences.thirteenthDate,
    preferences.fourteenthAmount,
    preferences.fourteenthDate,
    preferences.salaryCycleMode,
    activeExpenses,
    people,
  ]);

  // Reset payerFilter if selected person was removed
  const effectivePayerFilter =
    payerFilter === 'all' ||
    payerFilter === 'shared' ||
    people.some((p) => p.id === payerFilter)
      ? payerFilter
      : 'all';

  const sortedExpenses = useMemo(() => {
    const filtered = activeExpenses
      .map((expense) => ({
        expense,
        effectiveDue: getEffectiveNextDueDate(expense),
        auto: isExpenseAutoPay(expense),
        effectivePayer: getEffectivePayer(expense, people),
      }))
      .filter(({ expense, effectiveDue, effectivePayer }) => {
        if (isCreditCardExpense(expense)) return false;
        if (filter === 'monthly' && expense.frequency !== 'monthly') return false;
        if (filter === 'one_time' && expense.frequency !== 'one_time') return false;
        if (
          filter === 'annual' &&
          expense.frequency !== 'annual' &&
          expense.frequency !== 'custom_dates'
        ) {
          return false;
        }
        if (filter === 'upcoming' && getDaysUntil(effectiveDue) > 14) return false;
        if (effectivePayerFilter !== 'all' && effectivePayer !== effectivePayerFilter) {
          return false;
        }
        return true;
      });

    if (sortMode === 'alpha') {
      filtered.sort((a, b) => a.expense.name.localeCompare(b.expense.name, 'it'));
    } else {
      filtered.sort((a, b) => a.effectiveDue.localeCompare(b.effectiveDue));
    }

    return filtered;
  }, [activeExpenses, filter, effectivePayerFilter, sortMode, people]);

  const groupedCategories = useMemo(
    () => groupExpensesByCategory(sortedExpenses, activeExpenses, sortMode),
    [sortedExpenses, activeExpenses, sortMode]
  );

  const allCategoriesExpanded =
    groupedCategories.length > 0 &&
    groupedCategories.every((group) => Boolean(expandedCategories[group.category]));

  const toggleCategory = (cat: string) => {
    playFeedback('tap');
    setExpandedCategories((prev) => ({ ...prev, [cat]: !prev[cat] }));
  };

  const toggleAllCategories = () => {
    playFeedback('tap');
    if (allCategoriesExpanded) {
      setExpandedCategories({});
      return;
    }
    const next: Record<string, boolean> = {};
    for (const g of groupedCategories) {
      next[g.category] = true;
    }
    setExpandedCategories(next);
  };

  const handleMarkPaid = async (
    e: React.MouseEvent,
    expense: Expense,
    effectiveDue: string
  ) => {
    e.stopPropagation();
    if (!canMarkExpensePaid(effectiveDue)) return;
    playFeedback('pay');
    setMarkingId(expense.id);
    try {
      await onMarkPaid(expense);
    } finally {
      setMarkingId(null);
    }
  };

  const handleSeed = async () => {
    setSeeding(true);
    try {
      await onSeedSamples();
    } finally {
      setSeeding(false);
    }
  };

  const radius = 30;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - summary.progressPct / 100);

  return (
    <div className="space-y-3.5">
      <div className="bg-white dark:bg-[#14171D] rounded-3xl p-4 sm:p-5 border border-[#E8ECF2] dark:border-[#222732]">
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <p className="text-xs font-medium text-[#6E7681] dark:text-[#9AA3AF] flex items-center gap-1.5 flex-wrap">
              <span>
                Rimanente · {period === 'month' ? getMonthLabel(now.getMonth()) : now.getFullYear()}
              </span>
              {activeGroupName && (
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#3B82C4] dark:text-[#74B3E8]">
                  <Users className="w-3 h-3" aria-hidden="true" />
                  {activeGroupName}
                </span>
              )}
            </p>
            <div className="font-display font-bold text-3xl sm:text-4xl tracking-tight text-[#1F2328] dark:text-[#F1F3F5] tabular-nums mt-1">
              {formatEUR(summary.remaining)}
            </div>
            <p className="text-xs text-[#6E7681] dark:text-[#9AA3AF] tabular-nums mt-1.5">
              Pagato {formatEUR(summary.paid)} · Totale {formatEUR(summary.total)}
            </p>
            {people.length > 1 && payerSplit.grandTotal > 0 && (
              <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-[#6E7681] dark:text-[#9AA3AF] tabular-nums">
                {payerSplit.items.map((item) => (
                  <span key={item.person.id} className="inline-flex items-center gap-1 min-w-0">
                    <span
                      style={{ backgroundColor: item.person.color }}
                      className="w-1.5 h-1.5 rounded-full shrink-0"
                      aria-hidden="true"
                    />
                    <span className="truncate">
                      {item.person.name}: {formatEUR(item.remaining)} da pag. ·{' '}
                      {formatEUR(item.paid)} pag.
                    </span>
                  </span>
                ))}
              </div>
            )}
          </div>

          <div className="flex flex-col items-center gap-2 shrink-0">
            <div className="relative w-[70px] h-[70px] shrink-0">
              <svg viewBox="0 0 72 72" className="w-full h-full -rotate-90">
                <circle
                  cx="36"
                  cy="36"
                  r={radius}
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="7"
                  className="text-[#ECEFF4] dark:text-[#232833]"
                />
                <circle
                  cx="36"
                  cy="36"
                  r={radius}
                  fill="none"
                  stroke="#4E9A74"
                  strokeWidth="7"
                  strokeLinecap="round"
                  strokeDasharray={circumference}
                  strokeDashoffset={dashOffset}
                  className="transition-all duration-500"
                />
              </svg>
              <div className="absolute inset-0 flex items-center justify-center font-display font-bold text-xs tabular-nums text-[#1F2328] dark:text-[#F1F3F5]">
                {summary.progressPct}%
              </div>
            </div>

            <div className="inline-flex bg-[#F4F5F8] dark:bg-[#1E222B] rounded-lg p-0.5">
              <button
                type="button"
                onClick={() => {
                  playFeedback('tap');
                  setPeriod('month');
                }}
                className={`min-h-[26px] px-2.5 rounded-md text-[11px] font-semibold transition-colors whitespace-nowrap ${
                  period === 'month'
                    ? 'bg-white dark:bg-[#2B313E] text-[#1F2328] dark:text-[#F1F3F5] shadow-xs'
                    : 'text-[#6E7681] dark:text-[#9AA3AF]'
                }`}
              >
                Mese
              </button>
              <button
                type="button"
                onClick={() => {
                  playFeedback('tap');
                  setPeriod('year');
                }}
                className={`min-h-[26px] px-2.5 rounded-md text-[11px] font-semibold transition-colors whitespace-nowrap ${
                  period === 'year'
                    ? 'bg-white dark:bg-[#2B313E] text-[#1F2328] dark:text-[#F1F3F5] shadow-xs'
                    : 'text-[#6E7681] dark:text-[#9AA3AF]'
                }`}
              >
                Anno
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Compact Private Salary Card (only visible to logged-in user) matching Screenshot 1 */}
      {(() => {
        const hideAmounts = Boolean(preferences.hideSalaryAmounts);
        const mask = '•••• €';
        const labelName = isGroupWorkspace
          ? lockedPersonName || ''
          : lockedPersonName ||
            (preferences.personalBudgetPersonId
              ? people.find((p) => p.id === preferences.personalBudgetPersonId)?.name || ''
              : '');

        if (!personalBudgetSummary) {
          return (
            <div className="bg-white dark:bg-[#14171D] rounded-3xl px-4 py-3.5 border border-[#E8ECF2] dark:border-[#222732] flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 text-[11px] font-medium text-[#6E7681] dark:text-[#9AA3AF]">
                  <Lock className="w-3 h-3 shrink-0" aria-hidden="true" />
                  <span className="truncate">
                    Privato · solo tu{labelName ? ` · ${labelName}` : ''}
                  </span>
                </div>
                <p className="text-xs font-medium text-[#1F2328] dark:text-[#CBD2DC] mt-0.5 truncate">
                  Imposta il tuo stipendio per vedere rimanente e max giornaliero
                </p>
              </div>
              <button
                type="button"
                onClick={() => onOpenPersonalBudget(true)}
                className="shrink-0 inline-flex items-center gap-1 text-xs font-semibold text-[#3D9A6B] dark:text-[#6EE79A] whitespace-nowrap"
              >
                <span>Configura</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          );
        }

        const incomeDenom =
          personalBudgetSummary.cycleIncome > 0 ? personalBudgetSummary.cycleIncome : 1;
        const paidPct = Math.min(
          100,
          (personalBudgetSummary.cyclePaidExpenses / incomeDenom) * 100
        );
        const upcomingPct = Math.min(
          100 - paidPct,
          (personalBudgetSummary.cycleUpcomingExpenses / incomeDenom) * 100
        );
        const freePct = Math.max(0, 100 - paidPct - upcomingPct);

        return (
          <div className="bg-white dark:bg-[#14171D] rounded-3xl px-4 sm:px-5 py-3.5 border border-[#E8ECF2] dark:border-[#222732] space-y-2.5">
            {/* Top row: Private label + Remaining | Max al giorno + Eye button */}
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 text-[11px] font-medium text-[#6E7681] dark:text-[#9AA3AF]">
                  <Lock className="w-3 h-3 shrink-0" aria-hidden="true" />
                  <span className="truncate">
                    Privato · solo tu{labelName ? ` · ${labelName}` : ''}
                  </span>
                </div>
                <div className="flex items-baseline gap-2 flex-wrap mt-0.5 tabular-nums">
                  <span
                    className={`font-display font-bold text-2xl sm:text-[26px] leading-tight tracking-tight ${
                      personalBudgetSummary.isInRed
                        ? 'text-[#D65A63]'
                        : 'text-[#1F2328] dark:text-[#F1F3F5]'
                    }`}
                  >
                    {hideAmounts ? mask : formatEUR(personalBudgetSummary.cycleNetRemaining)}
                  </span>
                  <span
                    className={`text-xs font-medium ${
                      personalBudgetSummary.isInRed
                        ? 'text-[#D65A63]'
                        : 'text-[#6E7681] dark:text-[#9AA3AF]'
                    }`}
                  >
                    {personalBudgetSummary.isInRed ? 'in rosso' : 'rimanenti'}
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-2.5 shrink-0">
                <div className="text-right tabular-nums">
                  <div className="text-[11px] font-medium text-[#6E7681] dark:text-[#9AA3AF]">
                    Max al giorno
                  </div>
                  <div
                    className={`font-display font-bold text-base sm:text-lg leading-tight ${
                      personalBudgetSummary.isInRed
                        ? 'text-[#D65A63]'
                        : 'text-[#3D9A6B] dark:text-[#6EE79A]'
                    }`}
                  >
                    {hideAmounts ? mask : formatEUR(personalBudgetSummary.dailyMaxBudget)}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    void onToggleHideSalary();
                  }}
                  aria-label={
                    hideAmounts ? 'Mostra importi stipendio' : 'Nascondi importi stipendio'
                  }
                  className="w-8 h-8 rounded-xl bg-[#F4F5F8] dark:bg-[#242B36] text-[#6E7681] dark:text-[#CBD2DC] flex items-center justify-center shrink-0 active:scale-[0.95] transition-transform"
                >
                  {hideAmounts ? (
                    <Eye className="w-4 h-4" aria-hidden="true" />
                  ) : (
                    <EyeOff className="w-4 h-4" aria-hidden="true" />
                  )}
                </button>
              </div>
            </div>

            {/* Thin Proportional Bar */}
            <div className="h-2 rounded-full bg-[#ECEFF4] dark:bg-[#26312B] overflow-hidden flex">
              {paidPct > 0 && (
                <div
                  style={{ width: `${paidPct}%` }}
                  className="h-full bg-[#55ACEE] transition-all duration-500"
                />
              )}
              {upcomingPct > 0 && (
                <div
                  style={{ width: `${upcomingPct}%` }}
                  className="h-full bg-[#E5A444] transition-all duration-500"
                />
              )}
              {freePct > 0 && !personalBudgetSummary.isInRed && (
                <div
                  style={{ width: `${freePct}%` }}
                  className="h-full bg-[#B9E8CC] dark:bg-[#2E4B39] transition-all duration-500"
                />
              )}
            </div>

            {/* Bottom Summary Grid — readable on iPhone with zero truncation */}
            <div className="grid grid-cols-3 gap-2 pt-0.5 tabular-nums">
              <div className="min-w-0">
                <div className="text-[10.5px] font-medium text-[#6E7681] dark:text-[#9AA3AF]">
                  Stipendio
                </div>
                <div className="text-[13px] font-display font-bold text-[#1F2328] dark:text-[#F1F3F5] leading-snug">
                  {hideAmounts ? mask : formatEUR(personalBudgetSummary.cycleIncome, false)}
                </div>
                {!hideAmounts &&
                  (personalBudgetSummary.thirteenthDateInCycle ||
                    personalBudgetSummary.fourteenthDateInCycle) && (
                    <div className="text-[10px] leading-tight text-[#6E7681] dark:text-[#9AA3AF] mt-0.5">
                      {[
                        personalBudgetSummary.thirteenthDateInCycle
                          ? `13ª ${formatShortDateIT(personalBudgetSummary.thirteenthDateInCycle).toLowerCase()}`
                          : null,
                        personalBudgetSummary.fourteenthDateInCycle
                          ? `14ª ${formatShortDateIT(personalBudgetSummary.fourteenthDateInCycle).toLowerCase()}`
                          : null,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </div>
                  )}
              </div>

              <div className="min-w-0 text-center">
                <div className="text-[10.5px] font-medium text-[#6E7681] dark:text-[#9AA3AF]">
                  Spese
                </div>
                <div className="text-[13px] font-display font-bold text-[#1F2328] dark:text-[#F1F3F5] leading-snug">
                  {hideAmounts ? mask : formatEUR(personalBudgetSummary.cycleTotalExpenses, false)}
                </div>
              </div>

              <div className="min-w-0 text-right">
                <div className="text-[10.5px] font-medium text-[#6E7681] dark:text-[#9AA3AF]">
                  Accredito
                </div>
                <div className="text-[13px] font-display font-bold text-[#1F2328] dark:text-[#F1F3F5] leading-snug">
                  {formatShortDateIT(personalBudgetSummary.cycle.nextPaydayISO).toLowerCase()}
                </div>
                <div className="text-[10px] leading-tight text-[#6E7681] dark:text-[#9AA3AF] mt-0.5">
                  tra {personalBudgetSummary.cycle.nextPaydayDaysRemaining}{' '}
                  {personalBudgetSummary.cycle.nextPaydayDaysRemaining === 1 ? 'g' : 'gg'}
                  {personalBudgetSummary.cycle.nextPayIsDecemberWith13th ? ' · +13ª' : ''}
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end gap-4 pt-2 border-t border-[#ECEFF4] dark:border-[#222732] text-xs">
              <button
                type="button"
                onClick={() => {
                  playFeedback('tap');
                  onOpenPersonalBudget(true);
                }}
                className="font-semibold text-[#6E7681] dark:text-[#9AA3AF] hover:text-[#1F2328] dark:hover:text-[#F1F3F5] whitespace-nowrap"
              >
                Modifica
              </button>
              <button
                type="button"
                onClick={() => {
                  playFeedback('tap');
                  onOpenPersonalBudget(false);
                }}
                className="font-semibold text-[#3D9A6B] dark:text-[#6EE79A] inline-flex items-center gap-0.5 whitespace-nowrap"
              >
                <span>Proiezione</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>
        );
      })()}

      {/* Compact Essential Credit Card Panel matching user screenshot with Dettagli toggle */}
      {creditCards.length > 0 && (
        <div className="bg-white dark:bg-[#14171D] rounded-3xl px-4 sm:px-5 py-3 border border-[#E8ECF2] dark:border-[#222732] space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs font-display font-bold text-[#1F2328] dark:text-[#F1F3F5] min-w-0">
              <div className="inline-flex items-center gap-1.5 min-w-0">
                <CreditCard className="w-3.5 h-3.5 text-[#5A98C4] shrink-0" aria-hidden="true" />
                <span className="truncate">
                  Spese carte · {getMonthLabel(selectedCardPeriod.month)} {selectedCardPeriod.year}
                </span>
              </div>
              <div className="inline-flex items-center gap-0.5 shrink-0">
                <button
                  type="button"
                  aria-label="Mese carte precedente"
                  onClick={() => shiftCardMonth(-1)}
                  className="w-5 h-5 rounded-md bg-[#F4F5F8] dark:bg-[#1E222B] text-[#6E7681] dark:text-[#9AA3AF] flex items-center justify-center hover:text-[#1F2328] dark:hover:text-[#F1F3F5]"
                >
                  <ChevronLeft className="w-3 h-3" />
                </button>
                <button
                  type="button"
                  aria-label="Mese carte successivo"
                  onClick={() => shiftCardMonth(1)}
                  className="w-5 h-5 rounded-md bg-[#F4F5F8] dark:bg-[#1E222B] text-[#6E7681] dark:text-[#9AA3AF] flex items-center justify-center hover:text-[#1F2328] dark:hover:text-[#F1F3F5]"
                >
                  <ChevronRight className="w-3 h-3" />
                </button>
              </div>
              <span className="inline-flex items-center gap-1 text-[10.5px] font-sans font-medium text-[#6E7681] dark:text-[#9AA3AF] shrink-0">
                <Lock className="w-2.5 h-2.5" aria-hidden="true" />
                <span>Privato · solo tu</span>
              </span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setShowCardDetails((v) => !v)}
                aria-expanded={showCardDetails}
                className="min-h-[26px] px-2 rounded-lg bg-[#F4F5F8] dark:bg-[#1E222B] text-[10.5px] font-semibold text-[#6E7681] dark:text-[#9AA3AF] inline-flex items-center gap-1"
              >
                <span>{showCardDetails ? 'Nascondi' : 'Dettagli'}</span>
                <ChevronDown
                  className={`w-3 h-3 transition-transform ${showCardDetails ? 'rotate-180' : ''}`}
                  aria-hidden="true"
                />
              </button>
              <button
                type="button"
                onClick={onOpenCreditCards}
                className="text-[10.5px] font-semibold text-[#5A98C4] hover:underline whitespace-nowrap"
              >
                Gestisci
              </button>
            </div>
          </div>

          <div className="divide-y divide-[#ECEFF4] dark:divide-[#222732]">
            {creditCards.map(({ card, statements }) => {
              const defaultIdx = getDefaultCardStatementIndex(statements);
              const preferredKey = selectedCardCycleKey[card.id];
              const activeStatement =
                statements.find((s) => s.monthKey === preferredKey) ||
                statements[defaultIdx] ||
                statements[0];
              const activeDue = activeStatement.dueDateISO;
              const activeMonthKey = activeStatement.monthKey;
              const activeBreakdown = activeStatement.breakdown;
              const draftKey = `${card.id}:${activeMonthKey}`;
              const isUneditedZero =
                !activeBreakdown.hasExplicitAmount && activeBreakdown.rawAmount === 0;
              const inputVal =
                cardDrafts[draftKey] !== undefined
                  ? cardDrafts[draftKey]
                  : isUneditedZero
                    ? ''
                    : activeBreakdown.rawAmount.toFixed(2).replace('.', ',');
              const parsedDraft =
                inputVal.trim() === '' ? null : Number(inputVal.replace(',', '.'));
              const previewRaw =
                parsedDraft !== null && Number.isFinite(parsedDraft) && parsedDraft >= 0
                  ? parsedDraft
                  : activeBreakdown.rawAmount;
              const previewExtra = Math.max(0, previewRaw - activeBreakdown.linkedFixedTotal);
              const isSaving = savingCardKey === draftKey;
              const isSaved = savedCardKey === draftKey;

              const commitQuickSave = async () => {
                if (parsedDraft === null || !Number.isFinite(parsedDraft) || parsedDraft < 0) return;
                playFeedback('save');
                setSavingCardKey(draftKey);
                try {
                  await onQuickUpdateCardAmount(
                    card,
                    activeMonthKey,
                    Number(parsedDraft.toFixed(2))
                  );
                  setCardDrafts((prev) => {
                    const next = { ...prev };
                    delete next[draftKey];
                    return next;
                  });
                  setSavedCardKey(draftKey);
                  window.setTimeout(() => {
                    setSavedCardKey((cur) => (cur === draftKey ? null : cur));
                  }, 1800);
                } finally {
                  setSavingCardKey(null);
                }
              };

              return (
                <div key={card.id} className="py-2 first:pt-0.5 last:pb-0.5 space-y-1.5">
                  <div className="flex items-center justify-between gap-2.5">
                    <div className="flex items-center gap-2.5 min-w-0 flex-1">
                      <div
                        style={{ backgroundColor: card.color }}
                        className="w-8 h-8 rounded-[10px] shrink-0 overflow-hidden flex items-center justify-center"
                      >
                        <ProviderBadge
                          iconKey={card.iconKey}
                          name={card.name}
                          provider={card.provider}
                          category={card.category}
                          size="sm"
                          surface="bare"
                        />
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
                          <span className="text-xs font-display font-bold text-[#1F2328] dark:text-[#F1F3F5] truncate">
                            {card.name}
                          </span>
                          {isDebitCard(card) && (
                            <span className="text-[9.5px] font-bold uppercase tracking-wide px-1.5 py-0.5 rounded bg-[#E0F2FE] dark:bg-[#172A3A] text-[#0369A1] dark:text-[#7DD3FC] shrink-0">
                              Debito
                            </span>
                          )}
                          {!isDebitCard(card) && card.isBusinessCard && (
                            <span className="text-[9.5px] font-bold uppercase tracking-wide px-1.5 py-0.5 rounded bg-[#E0ECFF] dark:bg-[#1E2E4A] text-[#2563EB] dark:text-[#7FB0FF] shrink-0">
                              Biz
                            </span>
                          )}
                          <span
                            className={`text-[9.5px] font-bold px-1.5 py-0.5 rounded shrink-0 ${
                              activeStatement.status.id === 'in_progress'
                                ? 'bg-[#E9F5EE] dark:bg-[#192820] text-[#3D9A6B] dark:text-[#6EE79A]'
                                : activeStatement.status.id === 'closed'
                                  ? 'bg-[#FEF3C7] dark:bg-[#3A2E16] text-[#B45309] dark:text-[#FBBF24]'
                                  : activeStatement.status.id === 'direct_debit' ||
                                      activeStatement.status.id === 'upcoming'
                                    ? 'bg-[#E8F1FA] dark:bg-[#1B2B3A] text-[#2F6EA1] dark:text-[#74B3E8]'
                                    : 'bg-[#ECEFF4] dark:bg-[#232833] text-[#6E7681] dark:text-[#9AA3AF]'
                            }`}
                          >
                            {activeStatement.status.label}
                          </span>
                        </div>
                        {isUneditedZero && cardDrafts[draftKey] === undefined ? (
                          <div className="space-y-0.5 leading-tight">
                            <div className="text-[11px] font-medium text-[#6E7681] dark:text-[#9AA3AF] tabular-nums truncate">
                              {isDebitCard(card)
                                ? 'Addebito diretto'
                                : `Addebito ${formatDebitDate(activeDue, selectedCardPeriod.year)}`}
                            </div>
                            <div className="text-[10.5px] font-medium text-[#878F9A] dark:text-[#7E8794] truncate">
                              Non inserito
                            </div>
                          </div>
                        ) : (
                          <div className="space-y-0.5 leading-tight">
                            <div className="text-[11px] font-medium text-[#6E7681] dark:text-[#9AA3AF] tabular-nums truncate">
                              {isDebitCard(card)
                                ? `Scalato ${formatDebitDate(activeDue, selectedCardPeriod.year)}`
                                : `Addebito ${formatDebitDate(activeDue, selectedCardPeriod.year)}`}
                            </div>
                            <div className="text-[11px] font-semibold text-[#3D9A6B] dark:text-[#6EE79A] tabular-nums truncate">
                              {isDebitCard(card)
                                ? activeBreakdown.linkedFixedTotal > 0
                                  ? `Extra ${formatEUR(previewExtra)}`
                                  : formatEUR(previewRaw)
                                : `Extra ${formatEUR(previewExtra)}`}
                            </div>
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <div className="relative">
                        <input
                          type="text"
                          inputMode="decimal"
                          placeholder="0,00"
                          aria-label={`Estratto ${card.name} addebito ${formatDebitDate(activeDue, selectedCardPeriod.year)}`}
                          value={inputVal}
                          onChange={(e) =>
                            setCardDrafts((prev) => ({ ...prev, [draftKey]: e.target.value }))
                          }
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              void commitQuickSave();
                            }
                          }}
                          className="w-[82px] min-h-[34px] px-2.5 pr-5 rounded-xl bg-[#F4F5F8] dark:bg-[#1E222B] text-right text-xs font-bold tabular-nums text-[#1F2328] dark:text-[#F1F3F5] focus:outline-none focus:ring-2 focus:ring-[#5A98C4]/40"
                        />
                        <span className="absolute right-2 top-1/2 -translate-y-1/2 text-[11px] font-semibold text-[#878F9A] pointer-events-none">
                          €
                        </span>
                      </div>
                      <button
                        type="button"
                        aria-label={`Salva importo ${card.name}`}
                        title="Salva"
                        disabled={isSaving || parsedDraft === null || !Number.isFinite(parsedDraft) || parsedDraft < 0}
                        onClick={() => void commitQuickSave()}
                        className={`w-[34px] h-[34px] rounded-xl flex items-center justify-center shrink-0 transition-colors disabled:opacity-50 ${
                          isSaved
                            ? 'bg-[#3D9A6B] text-white'
                            : 'bg-[#1F2328] dark:bg-[#F1F3F5] text-white dark:text-[#111317]'
                        }`}
                      >
                        {isSaving ? (
                          <span className="text-[11px] font-bold leading-none">…</span>
                        ) : (
                          <Check className="w-4 h-4" strokeWidth={2.5} aria-hidden="true" />
                        )}
                      </button>
                    </div>
                  </div>

                  {statements.length > 1 && (
                    <div className="pl-[42px] flex flex-wrap items-center gap-1.5">
                      {statements.map((st) => {
                        const isSelected = st.monthKey === activeMonthKey;
                        return (
                          <button
                            key={st.monthKey}
                            type="button"
                            onClick={() =>
                              setSelectedCardCycleKey((prev) => ({
                                ...prev,
                                [card.id]: st.monthKey,
                              }))
                            }
                            className={`min-h-[26px] px-2 rounded-lg text-[10.5px] font-semibold tabular-nums transition-colors ${
                              isSelected
                                ? 'bg-[#1F2328] dark:bg-[#F1F3F5] text-white dark:text-[#111317]'
                                : 'bg-[#F4F5F8] dark:bg-[#1E222B] text-[#6E7681] dark:text-[#9AA3AF] hover:text-[#1F2328] dark:hover:text-[#F1F3F5]'
                            }`}
                          >
                            {st.breakdown.cycle.label} · {st.status.label}
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {showCardDetails && (
                    <div className="pl-[42px] pt-0.5 space-y-1 text-[11px] tabular-nums text-[#6E7681] dark:text-[#9AA3AF]">
                      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5">
                        <span>
                          Addebito {formatDebitDate(activeDue, selectedCardPeriod.year)} · Ciclo {activeBreakdown.cycle.label} ({getBillingCycleRuleLabel(card)})
                        </span>
                        <span>
                          {activeBreakdown.linkedFixedTotal > 0
                            ? `Fisse -${formatEUR(activeBreakdown.linkedFixedTotal)} (${activeBreakdown.linkedItems.length})`
                            : 'Nessuna spesa fissa nel ciclo'}
                        </span>
                      </div>
                      {activeBreakdown.linkedItems.map((item) => (
                        <div
                          key={`${item.expense.id}-${item.occurrenceDate}`}
                          className="flex items-center justify-between gap-2 text-[10.5px]"
                        >
                          <span className="truncate">
                            · {item.expense.name} ({formatShortDateIT(item.occurrenceDate)})
                            {item.ratio && item.ratio < 1
                              ? ` · quota ${Math.round(item.ratio * 100)}% di ${formatEUR(item.fullAmount ?? item.expense.amount)}`
                              : ''}
                          </span>
                          <span className="shrink-0">-{formatEUR(item.amount)}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Filters, Payer, Sort & small + Add button right before the expenses list */}
      {activeExpenses.length > 0 && (
        <div className="space-y-2 px-0.5">
          <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
            {(
              [
                { id: 'all', label: 'Tutte' },
                { id: 'upcoming', label: '14 gg' },
                { id: 'monthly', label: 'Mensili' },
                { id: 'annual', label: 'Annuali' },
                { id: 'one_time', label: 'Una tantum' },
              ] as { id: FilterMode; label: string }[]
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  playFeedback('tap');
                  setFilter(item.id);
                }}
                className={`min-h-[32px] px-2.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  filter === item.id
                    ? 'bg-[#1F2328] dark:bg-[#F1F3F5] text-white dark:text-[#111317]'
                    : 'bg-white dark:bg-[#14171D] border border-[#E8ECF2] dark:border-[#222732] text-[#6E7681] dark:text-[#9AA3AF] hover:text-[#1F2328] dark:hover:text-[#F1F3F5]'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          <div className="flex items-center justify-between gap-2">
            {people.length > 1 ? (
              <div className="flex items-center gap-1.5 min-w-0 flex-1 max-w-[210px]">
                <Users className="w-3.5 h-3.5 text-[#6E7681] dark:text-[#9AA3AF] shrink-0" aria-hidden="true" />
                <select
                  aria-label="Filtra per chi paga"
                  value={effectivePayerFilter}
                  onChange={(e) => setPayerFilter(e.target.value)}
                  className="w-full min-h-[36px] px-2.5 rounded-xl bg-white dark:bg-[#14171D] border border-[#E8ECF2] dark:border-[#222732] text-xs font-semibold text-[#1F2328] dark:text-[#F1F3F5] focus:outline-none"
                >
                  <option value="all">Chi paga: Tutti</option>
                  {people.map((person) => (
                    <option key={person.id} value={person.id}>
                      Paga {person.name}
                    </option>
                  ))}
                  <option value="shared">In comune</option>
                </select>
              </div>
            ) : (
              <span className="text-xs font-semibold text-[#6E7681] dark:text-[#9AA3AF] px-1">
                {sortedExpenses.length} {sortedExpenses.length === 1 ? 'spesa' : 'spese'}
              </span>
            )}

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => {
                  playFeedback('tap');
                  setSortMode((prev) => (prev === 'date' ? 'alpha' : 'date'));
                }}
                aria-label={
                  sortMode === 'date'
                    ? 'Ordina alfabeticamente dalla A alla Z'
                    : 'Ordina per data di scadenza'
                }
                className="min-h-[36px] px-2.5 rounded-xl bg-white dark:bg-[#14171D] border border-[#E8ECF2] dark:border-[#222732] text-xs font-semibold text-[#1F2328] dark:text-[#F1F3F5] inline-flex items-center gap-1.5 shrink-0 whitespace-nowrap active:scale-[0.97] transition-transform"
              >
                {sortMode === 'date' ? (
                  <>
                    <Calendar className="w-3.5 h-3.5 text-[#5A98C4]" />
                    <span>Ordine: Scadenza</span>
                  </>
                ) : (
                  <>
                    <ArrowDownAZ className="w-3.5 h-3.5 text-[#4E9A74]" />
                    <span>Ordine: A–Z</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() => {
                  playFeedback('tap');
                  onAddClick();
                }}
                aria-label="Aggiungi spesa"
                title="Aggiungi spesa"
                className="w-[36px] h-[36px] rounded-xl bg-[#1F2328] dark:bg-[#F1F3F5] text-white dark:text-[#111317] flex items-center justify-center shrink-0 active:scale-[0.95] transition-transform"
              >
                <Plus className="w-4 h-4" strokeWidth={2.5} aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>
      )}

      {activeExpenses.length === 0 ? (
        <div className="bg-white dark:bg-[#14171D] rounded-3xl p-8 text-center border border-[#E8ECF2] dark:border-[#222732]">
          <h2 className="font-display font-bold text-lg text-[#1F2328] dark:text-[#F1F3F5]">
            Nessuna spesa registrata
          </h2>
          <p className="text-sm text-[#6E7681] dark:text-[#9AA3AF] mt-1.5 mb-6 max-w-xs mx-auto">
            Aggiungi mutuo, luce, telefonia o abbonamenti dal catalogo italiano, oppure carica alcuni esempi.
          </p>
          <div className="flex flex-col sm:flex-row gap-2.5 justify-center">
            <button
              type="button"
              onClick={onAddClick}
              className="min-h-[44px] px-5 rounded-2xl bg-[#1F2328] dark:bg-[#F1F3F5] text-white dark:text-[#111317] text-sm font-semibold inline-flex items-center justify-center gap-2"
            >
              <Plus className="w-4 h-4" />
              <span>Aggiungi spesa</span>
            </button>
            <button
              type="button"
              disabled={seeding}
              onClick={handleSeed}
              className="min-h-[44px] px-5 rounded-2xl bg-[#F4F5F8] dark:bg-[#1E222B] text-[#1F2328] dark:text-[#F1F3F5] text-sm font-semibold inline-flex items-center justify-center gap-2 disabled:opacity-60"
            >
              <Sparkles className="w-4 h-4 text-[#E58A54]" />
              <span>{seeding ? 'Caricamento…' : 'Carica esempi'}</span>
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-2">
          {groupedCategories.length > 1 && (
            <div className="flex items-center justify-between px-1 text-[11px] text-[#6E7681] dark:text-[#9AA3AF]">
              <span className="tabular-nums">
                {groupedCategories.length} categorie · {sortedExpenses.length}{' '}
                {sortedExpenses.length === 1 ? 'voce' : 'voci'}
              </span>
              <button
                type="button"
                onClick={toggleAllCategories}
                className="font-semibold text-[#5A98C4] inline-flex items-center gap-1 whitespace-nowrap hover:underline"
              >
                <span>{allCategoriesExpanded ? 'Chiudi tutte' : 'Apri tutte'}</span>
                <ChevronDown
                  className={`w-3 h-3 transition-transform ${allCategoriesExpanded ? 'rotate-180' : ''}`}
                  aria-hidden="true"
                />
              </button>
            </div>
          )}

          {groupedCategories.map((group) => {
            const isOpen = Boolean(expandedCategories[group.category]);
            return (
              <div
                key={group.category}
                className="rounded-2xl bg-white dark:bg-[#14171D] border border-[#E8ECF2] dark:border-[#222732] overflow-hidden"
              >
                <div className="px-3 py-2 min-h-[44px] flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0 flex-1">
                    <span
                      style={{ backgroundColor: group.color }}
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      aria-hidden="true"
                    />
                    <div className="min-w-0 flex items-baseline gap-1.5 flex-wrap">
                      <span className="font-display font-bold text-[13px] text-[#1F2328] dark:text-[#F1F3F5] truncate">
                        {group.label}
                      </span>
                      <span className="text-[11px] text-[#6E7681] dark:text-[#9AA3AF] tabular-nums whitespace-nowrap">
                        {group.items.length} · {formatShortDateIT(group.nextDueDate)}
                        {group.overdueCount > 0 ? ' · scaduta' : ''}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <div className="text-right tabular-nums leading-tight">
                      <span className="font-display font-bold text-[13px] text-[#1F2328] dark:text-[#F1F3F5]">
                        {formatEUR(group.totalAmount)}
                      </span>
                      <span className="text-[10.5px] text-[#6E7681] dark:text-[#9AA3AF] hidden sm:inline">
                        {' '}· {formatEUR(group.monthlyTotal, false)}/m
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => toggleCategory(group.category)}
                      aria-expanded={isOpen}
                      aria-label={`${isOpen ? 'Nascondi' : 'Mostra'} dettagli ${group.label}`}
                      className="min-h-[28px] px-2 rounded-lg bg-[#F4F5F8] dark:bg-[#1E222B] text-[11px] font-semibold text-[#6E7681] dark:text-[#9AA3AF] hover:text-[#1F2328] dark:hover:text-[#F1F3F5] inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                    >
                      <span>{isOpen ? 'Chiudi' : 'Dettagli'}</span>
                      <ChevronDown
                        className={`w-3 h-3 transition-transform ${isOpen ? 'rotate-180' : ''}`}
                        aria-hidden="true"
                      />
                    </button>
                  </div>
                </div>

                {isOpen && (
                  <div className="px-2 pb-2 pt-0.5 space-y-1 border-t border-[#ECEFF4] dark:border-[#222732]">
                    {group.items.map(({ expense, effectiveDue, auto }) => {
                      const isOneTime = expense.frequency === 'one_time';
                      const paidOneTime = isOneTime && isOneTimePaid(expense, today);
                      const days = getDaysUntil(effectiveDue);
                      const isOverdue = !auto && !paidOneTime && days < 0;
                      const canPay = !auto && !paidOneTime && canMarkExpensePaid(effectiveDue);
                      const displayAmount = expense.amount;
                      const linkedCardName = findLinkedCardForExpense(expense, myActiveCards)?.name;
                      const freqShort =
                        expense.frequency === 'custom_dates'
                          ? `${getSortedCustomDates(expense).length} date/anno`
                          : FREQUENCY_META[expense.frequency].shortLabel;

                      return (
                        <div
                          key={expense.id}
                          role="button"
                          tabIndex={0}
                          onClick={() => onEditExpense(expense)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              onEditExpense(expense);
                            }
                          }}
                          style={{ backgroundColor: expense.color }}
                          className={`bobby-card rounded-xl px-3 py-1.5 min-h-[44px] text-white flex items-center gap-2.5 cursor-pointer active:scale-[0.985] transition-transform ${
                            paidOneTime ? 'opacity-70' : ''
                          }`}
                        >
                          <ProviderBadge
                            iconKey={expense.iconKey}
                            name={expense.name}
                            provider={expense.provider}
                            category={expense.category}
                            size="sm"
                            surface="bare"
                          />

                          <div className="min-w-0 flex-1">
                            <div className="font-display font-semibold text-[13.5px] leading-tight truncate">
                              {expense.name}
                            </div>
                            <div className="text-[11px] text-white/80 truncate leading-tight mt-0.5 tabular-nums flex items-center gap-1">
                              {auto && !isOneTime && (
                                <RefreshCw className="w-2.5 h-2.5 shrink-0 opacity-85" aria-hidden="true" />
                              )}
                              <span className="truncate">
                                {formatShortDateIT(effectiveDue)} ·{' '}
                                {paidOneTime
                                  ? 'Pagata'
                                  : isOverdue
                                    ? 'Da pagare'
                                    : getRelativeDueLabel(effectiveDue)}
                                {linkedCardName ? ` · su ${linkedCardName}` : ''}
                              </span>
                            </div>
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            <div className="text-right leading-tight">
                              <div className="font-display font-bold text-[13.5px] tabular-nums">
                                {formatEUR(displayAmount)}
                              </div>
                              <div className="text-[10px] text-white/75 tabular-nums">
                                {expense.frequency === 'monthly'
                                  ? 'mese'
                                  : isOneTime
                                    ? 'una tantum'
                                    : `${freqShort} · ${formatEUR(toMonthlyEquivalent(expense, activeExpenses), false)}/m`}
                              </div>
                            </div>

                            {!auto && !paidOneTime && (
                              <button
                                type="button"
                                disabled={!canPay || markingId === expense.id}
                                onClick={(e) => handleMarkPaid(e, expense, effectiveDue)}
                                aria-label={
                                  canPay
                                    ? `Segna ${expense.name} come pagata`
                                    : `${expense.name} non ancora pagabile: scadenza oltre 30 giorni`
                                }
                                title={
                                  canPay
                                    ? 'Segna come pagata'
                                    : 'Disponibile solo entro 30 giorni dalla scadenza'
                                }
                                className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 transition-colors ${
                                  canPay
                                    ? 'bg-white/18 hover:bg-white/28 disabled:opacity-50'
                                    : 'bg-white/10 opacity-35 cursor-not-allowed'
                                }`}
                              >
                                <Check className="w-3.5 h-3.5 text-white" strokeWidth={2.5} />
                              </button>
                            )}
                            {paidOneTime && (
                              <span className="w-7 h-7 rounded-full bg-white/22 flex items-center justify-center shrink-0" aria-label="Pagata">
                                <Check className="w-3.5 h-3.5 text-white" strokeWidth={2.5} />
                              </span>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}

          {sortedExpenses.length === 0 && (
            <p className="text-center text-sm text-[#6E7681] dark:text-[#9AA3AF] py-8">
              Nessuna spesa corrisponde al filtro selezionato.
            </p>
          )}
        </div>
      )}
    </div>
  );
};
