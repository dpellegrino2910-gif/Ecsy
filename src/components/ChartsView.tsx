import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bar,
  BarChart,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ChevronDown, TrendingUp } from 'lucide-react';
import { Expense, PersonEntry, UserPreferences } from '../types/expense';
import {
  buildMonthlyCashflowByCategory,
  calculateCategoryPayerProgress,
  calculatePayerSplit,
  calculatePeriodSummary,
  formatEUR,
  formatShortDateIT,
  getCategoryExpenseDetails,
  getMonthLabel,
  MonthlyCategoryCashflowCategory,
  MonthlyCategoryCashflowResult,
  PersonalBudgetSource,
} from '../utils/calculations';
import { ProviderBadge } from './BrandIcon';
import { PersonalBudgetView } from './PersonalBudgetView';

interface ChartsViewProps {
  expenses: Expense[];
  people: PersonEntry[];
  preferences: UserPreferences;
  isGroupWorkspace: boolean;
  groupName?: string | null;
  lockedPersonId: string | null;
  lockedPersonName?: string | null;
  allBudgetSources?: PersonalBudgetSource[];
  onUpdatePreferences: (prefs: UserPreferences) => Promise<void>;
  onToggleHideSalary: () => Promise<void>;
  focusSalarySection?: boolean;
  autoOpenSalaryEditor?: boolean;
  onSectionHandled?: () => void;
}

function formatPctIT(value: number): string {
  const clamped = Math.max(0, Math.min(100, value));
  if (clamped === 0 || clamped === 100 || Math.abs(clamped - Math.round(clamped)) < 0.05) {
    return `${Math.round(clamped)}%`;
  }
  return `${clamped.toFixed(1).replace('.', ',')}%`;
}

interface CashflowTooltipProps {
  active?: boolean;
  payload?: Array<{
    dataKey?: string;
    value?: number;
    payload?: Record<string, string | number>;
  }>;
  categories: MonthlyCategoryCashflowCategory[];
}

const CategoryCashflowTooltip: React.FC<CashflowTooltipProps> = ({
  active,
  payload,
  categories,
}) => {
  if (!active || !payload || payload.length === 0) return null;
  const row = payload[0]?.payload;
  if (!row) return null;

  const nonZero = categories
    .map((cat) => ({
      ...cat,
      value: Number(row[cat.category] || 0),
    }))
    .filter((item) => item.value > 0)
    .sort((a, b) => b.value - a.value);

  return (
    <div className="rounded-2xl bg-white dark:bg-[#14171D] border border-[#E8ECF2] dark:border-[#222732] shadow-lg px-3.5 py-2.5 text-xs min-w-[168px]">
      <div className="flex items-baseline justify-between gap-3 pb-1.5 mb-1.5 border-b border-[#ECEFF4] dark:border-[#222732]">
        <span className="font-display font-bold text-[#1F2328] dark:text-[#F1F3F5]">
          {String(row.fullLabel || row.label)}
        </span>
        <span className="font-bold tabular-nums text-[#1F2328] dark:text-[#F1F3F5]">
          {formatEUR(Number(row.total || 0))}
        </span>
      </div>
      {nonZero.length === 0 ? (
        <span className="text-[#6E7681] dark:text-[#9AA3AF]">Nessuna spesa</span>
      ) : (
        <div className="space-y-1">
          {nonZero.map((item) => (
            <div key={item.category} className="flex items-center justify-between gap-3">
              <span className="inline-flex items-center gap-1.5 min-w-0">
                <span
                  style={{ backgroundColor: item.color }}
                  className="w-2 h-2 rounded-full shrink-0"
                />
                <span className="text-[#4B5563] dark:text-[#CBD2DC] truncate">{item.label}</span>
              </span>
              <span className="font-semibold tabular-nums text-[#1F2328] dark:text-[#F1F3F5] shrink-0">
                {formatEUR(item.value)}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

interface CompactPayerSplitProps {
  items: {
    id: string;
    name: string;
    color: string;
    value: number;
    pct: number;
    subLabel?: string;
  }[];
  totalValue: number;
  label?: string;
  sharedNote?: string;
  emptyNote?: string;
}

const CompactPayerSplit: React.FC<CompactPayerSplitProps> = ({
  items,
  totalValue,
  label = 'Ripartizione',
  sharedNote,
  emptyNote,
}) => {
  return (
    <div className="pt-3.5 border-t border-[#ECEFF4] dark:border-[#222732] space-y-2">
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-xs font-semibold text-[#6E7681] dark:text-[#9AA3AF]">
          {label}
        </span>
        {sharedNote && (
          <span className="text-[11px] text-[#878F9A] dark:text-[#7D8590] tabular-nums truncate">
            {sharedNote}
          </span>
        )}
      </div>

      {totalValue <= 0 && emptyNote ? (
        <p className="text-xs text-[#6E7681] dark:text-[#9AA3AF]">{emptyNote}</p>
      ) : (
        <>
          <div className="h-2.5 rounded-full bg-[#ECEFF4] dark:bg-[#232833] overflow-hidden flex">
            {totalValue > 0 &&
              items.map((item) =>
                item.pct > 0 ? (
                  <div
                    key={item.id}
                    title={`${item.name}: ${formatEUR(item.value)} (${item.pct}%)`}
                    style={{
                      width: `${item.pct}%`,
                      backgroundColor: item.color,
                    }}
                    className="h-full transition-all duration-500"
                  />
                ) : null
              )}
          </div>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs">
            {items.map((item) => (
              <div key={item.id} className="inline-flex items-center gap-1.5 min-w-0">
                <span
                  style={{ backgroundColor: item.color }}
                  className="w-2.5 h-2.5 rounded-full shrink-0"
                  aria-hidden="true"
                />
                <span className="font-semibold text-[#1F2328] dark:text-[#F1F3F5] truncate max-w-[120px]">
                  {item.name}
                </span>
                <span className="text-[#6E7681] dark:text-[#9AA3AF] tabular-nums shrink-0">
                  {formatEUR(item.value)} · {item.pct}%
                </span>
                {item.subLabel && (
                  <span className="text-[11px] text-[#878F9A] dark:text-[#7D8590] tabular-nums shrink-0">
                    ({item.subLabel})
                  </span>
                )}
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
};

interface AnnualCashflowCardProps {
  title: string;
  subtitle: string;
  annualTotal: number;
  cashflowByCat: MonthlyCategoryCashflowResult;
  splitItems: CompactPayerSplitProps['items'];
  splitTotal: number;
  splitLabel: string;
  sharedTotal: number;
  peopleCount: number;
  comparisonNote?: string;
  comparisonTone?: 'neutral' | 'up' | 'down';
}

const AnnualCashflowCard: React.FC<AnnualCashflowCardProps> = ({
  title,
  subtitle,
  annualTotal,
  cashflowByCat,
  splitItems,
  splitTotal,
  splitLabel,
  sharedTotal,
  peopleCount,
  comparisonNote,
  comparisonTone = 'neutral',
}) => {
  const monthlyAvg = annualTotal / 12;

  const comparisonClass =
    comparisonTone === 'down'
      ? 'text-[#3D9A6B] dark:text-[#6EC296]'
      : comparisonTone === 'up'
        ? 'text-[#D97706] dark:text-[#FBBF24]'
        : 'text-[#6E7681] dark:text-[#9AA3AF]';

  return (
    <div className="bg-white dark:bg-[#14171D] rounded-3xl p-5 border border-[#E8ECF2] dark:border-[#222732] space-y-4">
      <div className="flex items-baseline justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <h3 className="font-display font-bold text-base text-[#1F2328] dark:text-[#F1F3F5]">
              {title}
            </h3>
            {comparisonNote && (
              <span className={`text-[11px] font-semibold tabular-nums ${comparisonClass}`}>
                {comparisonNote}
              </span>
            )}
          </div>
          <p className="text-xs text-[#6E7681] dark:text-[#9AA3AF] mt-0.5">{subtitle}</p>
        </div>
        <div className="text-right shrink-0 tabular-nums">
          <div className="text-xs font-bold text-[#1F2328] dark:text-[#F1F3F5]">
            {formatEUR(annualTotal)}
          </div>
          <div className="text-[11px] text-[#6E7681] dark:text-[#9AA3AF]">
            Media {formatEUR(monthlyAvg)}/mese
          </div>
        </div>
      </div>

      <div className="h-[240px] w-full min-w-0">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart
            data={cashflowByCat.points}
            margin={{ top: 6, right: 4, left: -14, bottom: 0 }}
          >
            <XAxis
              dataKey="label"
              axisLine={false}
              tickLine={false}
              tick={{ fontSize: 11, fill: '#878F9A' }}
            />
            <YAxis
              axisLine={false}
              tickLine={false}
              tick={{ fontSize: 11, fill: '#878F9A' }}
              tickFormatter={(v) =>
                `€${Math.round(Number(v) || 0)
                  .toString()
                  .replace(/\B(?=(\d{3})+(?!\d))/g, '.')}`
              }
            />
            <Tooltip
              cursor={{ fill: 'rgba(148, 163, 184, 0.12)' }}
              content={<CategoryCashflowTooltip categories={cashflowByCat.categories} />}
            />
            {cashflowByCat.categories.map((cat, idx) => (
              <Bar
                key={cat.category}
                dataKey={cat.category}
                stackId="cat"
                fill={cat.color}
                radius={
                  idx === cashflowByCat.categories.length - 1
                    ? [4, 4, 0, 0]
                    : [0, 0, 0, 0]
                }
              />
            ))}
          </BarChart>
        </ResponsiveContainer>
      </div>

      {cashflowByCat.categories.length > 0 && (
        <div className="pt-3.5 border-t border-[#ECEFF4] dark:border-[#222732] grid grid-cols-2 sm:grid-cols-3 gap-x-4 gap-y-2">
          {cashflowByCat.categories.map((cat) => (
            <div
              key={cat.category}
              className="flex items-center justify-between gap-2 min-w-0 text-xs"
            >
              <span className="inline-flex items-center gap-1.5 min-w-0">
                <span
                  style={{ backgroundColor: cat.color }}
                  className="w-2.5 h-2.5 rounded-full shrink-0"
                  aria-hidden="true"
                />
                <span className="font-semibold text-[#1F2328] dark:text-[#F1F3F5] truncate">
                  {cat.label}
                </span>
              </span>
              <span className="text-[#6E7681] dark:text-[#9AA3AF] tabular-nums shrink-0">
                {formatEUR(cat.annualTotal, false)}
              </span>
            </div>
          ))}
        </div>
      )}

      <div className="pt-3.5 border-t border-[#ECEFF4] dark:border-[#222732] flex flex-wrap items-center justify-between gap-2 text-xs tabular-nums">
        <span className="text-[#6E7681] dark:text-[#9AA3AF]">
          Media mensile:{' '}
          <strong className="font-bold text-[#1F2328] dark:text-[#F1F3F5]">
            {formatEUR(monthlyAvg)}
          </strong>
        </span>
        <span className="text-[11px] text-[#878F9A] dark:text-[#7D8590]">
          Totale anno: {formatEUR(annualTotal)} ÷ 12
        </span>
      </div>

      <CompactPayerSplit
        items={splitItems}
        totalValue={splitTotal}
        label={splitLabel}
        sharedNote={
          sharedTotal > 0 && peopleCount > 1
            ? `In comune: ${formatEUR(sharedTotal)}`
            : undefined
        }
        emptyNote={
          peopleCount <= 1
            ? 'Aggiungi persone in Impostazioni per dividere le quote.'
            : undefined
        }
      />
    </div>
  );
};

export const ChartsView: React.FC<ChartsViewProps> = ({
  expenses,
  people,
  preferences,
  isGroupWorkspace,
  groupName,
  lockedPersonId,
  lockedPersonName,
  allBudgetSources,
  onUpdatePreferences,
  onToggleHideSalary,
  focusSalarySection = false,
  autoOpenSalaryEditor = false,
  onSectionHandled,
}) => {
  const [period, setPeriod] = useState<'month' | 'year'>('month');
  const [expandedCategories, setExpandedCategories] = useState<Record<string, boolean>>({});
  const salarySectionRef = useRef<HTMLDivElement | null>(null);
  const now = new Date();
  const year = now.getFullYear();
  const monthIndex = now.getMonth();

  useEffect(() => {
    if (focusSalarySection || autoOpenSalaryEditor) {
      salarySectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      if (!autoOpenSalaryEditor) {
        onSectionHandled?.();
      }
    }
  }, [focusSalarySection, autoOpenSalaryEditor, onSectionHandled]);

  const activeSummary = useMemo(
    () => calculatePeriodSummary(expenses, period, year, monthIndex),
    [expenses, period, year, monthIndex]
  );
  const annualSummary = useMemo(
    () => calculatePeriodSummary(expenses, 'year', year, monthIndex),
    [expenses, year, monthIndex]
  );

  const categoryPayerProgress = useMemo(
    () => calculateCategoryPayerProgress(expenses, people, period, year, monthIndex),
    [expenses, people, period, year, monthIndex]
  );

  const categoryExpenseDetails = useMemo(
    () => getCategoryExpenseDetails(expenses, people, period, year, monthIndex),
    [expenses, people, period, year, monthIndex]
  );

  const allCategoriesExpanded =
    categoryPayerProgress.length > 0 &&
    categoryPayerProgress.every((c) => Boolean(expandedCategories[c.category]));

  const toggleCategoryDetails = (categoryKey: string) => {
    setExpandedCategories((prev) => ({ ...prev, [categoryKey]: !prev[categoryKey] }));
  };

  const toggleAllCategoryDetails = () => {
    if (allCategoriesExpanded) {
      setExpandedCategories({});
      return;
    }
    const next: Record<string, boolean> = {};
    for (const c of categoryPayerProgress) {
      next[c.category] = true;
    }
    setExpandedCategories(next);
  };

  const payerSplit = useMemo(
    () => calculatePayerSplit(expenses, people, period, year, monthIndex),
    [expenses, people, period, year, monthIndex]
  );

  const annualPayerSplit = useMemo(
    () => calculatePayerSplit(expenses, people, 'year', year, monthIndex),
    [expenses, people, year, monthIndex]
  );

  const cashflowByCat = useMemo(
    () => buildMonthlyCashflowByCategory(expenses, year),
    [expenses, year]
  );

  const compactPayerItems = payerSplit.items.map((item) => ({
    id: item.person.id,
    name: item.person.name,
    color: item.person.color,
    value: item.paid,
    pct: payerSplit.grandTotal > 0 ? Math.round((item.paid / payerSplit.grandTotal) * 100) : 0,
    subLabel: `da pag. ${formatEUR(item.remaining, false)}`,
  }));

  const compactAnnualSplitItems = annualPayerSplit.items.map((item) => ({
    id: item.person.id,
    name: item.person.name,
    color: item.person.color,
    value: item.total,
    pct: item.sharePct,
    subLabel: `${formatEUR(item.total / 12, false)}/mese`,
  }));

  const activeExactPct =
    activeSummary.total > 0
      ? Math.min(100, (activeSummary.paid / activeSummary.total) * 100)
      : 0;
  const activePctLabel = formatPctIT(activeExactPct);

  const periodPaidChartData =
    activeSummary.total > 0
      ? [
          ...categoryPayerProgress
            .filter((cat) => cat.paid > 0)
            .map((cat) => ({
              name: cat.label,
              value: cat.paid,
              color: cat.color,
              shareOfTotalPct: (cat.paid / activeSummary.total) * 100,
              isRemaining: false,
            })),
          ...(activeSummary.remaining > 0
            ? [
                {
                  name: 'Rimanente',
                  value: activeSummary.remaining,
                  color: '#E5E9F0',
                  shareOfTotalPct: Math.max(0, 100 - activeExactPct),
                  isRemaining: true,
                },
              ]
            : []),
        ]
      : [
          {
            name: 'Nessuna spesa',
            value: 1,
            color: '#E8ECF2',
            shareOfTotalPct: 0,
            isRemaining: true,
          },
        ];

  const hasData = expenses.some((e) => e.active);

  const salaryCard = (
    <div ref={salarySectionRef}>
      <PersonalBudgetView
        expenses={expenses}
        people={people}
        preferences={preferences}
        isGroupWorkspace={isGroupWorkspace}
        groupName={groupName}
        lockedPersonId={lockedPersonId}
        lockedPersonName={lockedPersonName}
        allBudgetSources={allBudgetSources}
        onUpdatePreferences={onUpdatePreferences}
        onToggleHideSalary={onToggleHideSalary}
        autoOpenEditor={autoOpenSalaryEditor}
        onEditorOpened={onSectionHandled}
      />
    </div>
  );

  if (!hasData) {
    return (
      <div className="space-y-4">
        {salaryCard}
        <div className="bg-white dark:bg-[#14171D] rounded-3xl p-8 text-center border border-[#E8ECF2] dark:border-[#222732]">
          <h2 className="font-display font-bold text-lg text-[#1F2328] dark:text-[#F1F3F5]">
            Grafici non ancora disponibili
          </h2>
          <p className="text-sm text-[#6E7681] dark:text-[#9AA3AF] mt-1.5">
            Aggiungi almeno una spesa attiva per visualizzare l’andamento mensile e annuale.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {salaryCard}
      {/* 1. Grafico principale unificato Pagamenti (Mese / Anno) con dettaglio leggibile per categoria */}
      <div className="bg-white dark:bg-[#14171D] rounded-3xl p-5 border border-[#E8ECF2] dark:border-[#222732] space-y-5">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h3 className="font-display font-bold text-base text-[#1F2328] dark:text-[#F1F3F5]">
                Pagamenti · {period === 'month' ? getMonthLabel(monthIndex) : year}
              </h3>
              <span className="inline-flex items-center gap-1 text-xs font-bold text-[#3D9A6B] dark:text-[#6EC296] tabular-nums">
                <TrendingUp className="w-3.5 h-3.5" strokeWidth={2.3} />
                {activePctLabel}
              </span>
            </div>
            <p className="text-xs text-[#6E7681] dark:text-[#9AA3AF] mt-0.5 tabular-nums">
              Totale {period === 'month' ? 'del mese' : 'annuale'}: {formatEUR(activeSummary.total)}
            </p>
          </div>
        </div>

        {/* Riga principale: ciambella + toggle Mese/Anno + 2 KPI + barra di avanzamento */}
        <div className="flex flex-col sm:flex-row sm:items-center gap-5">
          <div className="flex flex-col items-center gap-2.5 shrink-0 mx-auto sm:mx-0">
            <div className="relative w-[144px] h-[144px] shrink-0">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={periodPaidChartData}
                    dataKey="value"
                    startAngle={90}
                    endAngle={-270}
                    innerRadius={47}
                    outerRadius={66}
                    paddingAngle={periodPaidChartData.length > 1 ? 1.8 : 0}
                    stroke="none"
                  >
                    {periodPaidChartData.map((entry, idx) => (
                      <Cell
                        key={idx}
                        fill={entry.color}
                        className={entry.isRemaining ? 'dark:opacity-20' : undefined}
                      />
                    ))}
                  </Pie>
                  {activeSummary.total > 0 && (
                    <Tooltip
                      formatter={(value: number, name: string, item) => {
                        const pct = Number(item?.payload?.shareOfTotalPct ?? 0);
                        return [`${formatEUR(value)} (${formatPctIT(pct)} del tot.)`, name];
                      }}
                      contentStyle={{
                        borderRadius: '14px',
                        border: '1px solid #E8ECF2',
                        fontSize: '12px',
                      }}
                    />
                  )}
                </PieChart>
              </ResponsiveContainer>
              <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                <span className="font-display font-bold text-xl tabular-nums text-[#1F2328] dark:text-[#F1F3F5]">
                  {activePctLabel}
                </span>
                <span className="text-[11px] font-medium text-[#6E7681] dark:text-[#9AA3AF]">
                  pagato
                </span>
              </div>
            </div>

            <div className="inline-flex bg-[#F4F5F8] dark:bg-[#1E222B] rounded-xl p-1 shrink-0">
              <button
                type="button"
                onClick={() => setPeriod('month')}
                className={`min-h-[30px] px-3 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                  period === 'month'
                    ? 'bg-white dark:bg-[#2B313E] text-[#1F2328] dark:text-[#F1F3F5] shadow-xs'
                    : 'text-[#6E7681] dark:text-[#9AA3AF]'
                }`}
              >
                Mese
              </button>
              <button
                type="button"
                onClick={() => setPeriod('year')}
                className={`min-h-[30px] px-3 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                  period === 'year'
                    ? 'bg-white dark:bg-[#2B313E] text-[#1F2328] dark:text-[#F1F3F5] shadow-xs'
                    : 'text-[#6E7681] dark:text-[#9AA3AF]'
                }`}
              >
                Anno
              </button>
            </div>
          </div>

          <div className="min-w-0 flex-1 space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-2xl bg-[#F2F8F4] dark:bg-[#192820] px-3.5 py-3">
                <div className="text-[11px] font-medium text-[#4A7D62] dark:text-[#86C9A5]">
                  Pagato {period === 'month' ? 'mese' : 'anno'}
                </div>
                <div className="font-display font-bold text-lg tabular-nums text-[#1F2328] dark:text-[#F1F3F5] mt-0.5">
                  {formatEUR(activeSummary.paid)}
                </div>
                <div className="text-[11px] text-[#5B8770] dark:text-[#7EB99A] tabular-nums mt-0.5">
                  {activeSummary.paidCount} {activeSummary.paidCount === 1 ? 'rata' : 'rate'}
                </div>
              </div>

              <div className="rounded-2xl bg-[#F4F5F8] dark:bg-[#1E222B] px-3.5 py-3">
                <div className="text-[11px] font-medium text-[#6E7681] dark:text-[#9AA3AF]">
                  Rimanente
                </div>
                <div className="font-display font-bold text-lg tabular-nums text-[#1F2328] dark:text-[#F1F3F5] mt-0.5">
                  {formatEUR(activeSummary.remaining)}
                </div>
                <div className="text-[11px] text-[#6E7681] dark:text-[#9AA3AF] tabular-nums mt-0.5">
                  {activeSummary.remainingCount}{' '}
                  {activeSummary.remainingCount === 1 ? 'rata' : 'rate'}
                </div>
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="h-3 rounded-full bg-[#ECEFF4] dark:bg-[#232833] overflow-hidden flex">
                {compactPayerItems.map((item) =>
                  item.pct > 0 ? (
                    <div
                      key={item.id}
                      title={`${item.name}: ${formatEUR(item.value)} (${item.pct}% del tot.)`}
                      style={{
                        width: `${Math.min(100, item.pct)}%`,
                        backgroundColor: item.color,
                      }}
                      className="h-full transition-all duration-700 ease-out"
                    />
                  ) : null
                )}
              </div>
              <div className="flex items-center justify-between text-[11px] text-[#6E7681] dark:text-[#9AA3AF] tabular-nums">
                <span>0%</span>
                <span className="font-semibold text-[#3D9A6B] dark:text-[#6EC296]">
                  {activePctLabel} pagato {period === 'month' ? 'del mese' : 'dell’anno'}
                </span>
                <span>100%</span>
              </div>

              {payerSplit.items.length <= 1 && payerSplit.grandTotal <= 0 ? (
                <p className="text-[11px] text-[#6E7681] dark:text-[#9AA3AF] pt-1">
                  Aggiungi persone in Impostazioni per dividere le quote.
                </p>
              ) : (
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 pt-1 text-xs">
                  {compactPayerItems.map((item) => (
                    <div key={item.id} className="inline-flex items-center gap-1.5 min-w-0">
                      <span
                        style={{ backgroundColor: item.color }}
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        aria-hidden="true"
                      />
                      <span className="font-semibold text-[#1F2328] dark:text-[#F1F3F5] truncate max-w-[120px]">
                        {item.name}
                      </span>
                      <span className="text-[#6E7681] dark:text-[#9AA3AF] tabular-nums shrink-0">
                        {formatEUR(item.value)} · {item.pct}%
                      </span>
                      {item.subLabel && (
                        <span className="text-[11px] text-[#878F9A] dark:text-[#7D8590] tabular-nums shrink-0">
                          ({item.subLabel})
                        </span>
                      )}
                    </div>
                  ))}
                  {payerSplit.sharedTotal > 0 && payerSplit.items.length > 1 && (
                    <span className="text-[11px] text-[#878F9A] dark:text-[#7D8590] tabular-nums shrink-0">
                      In comune: {formatEUR(payerSplit.sharedTotal)}
                    </span>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Dettaglio compatto e leggibile per categoria con elenco spese apribile */}
        <div className="pt-3 border-t border-[#ECEFF4] dark:border-[#222732] space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="font-display font-bold text-xs uppercase tracking-wide text-[#6E7681] dark:text-[#9AA3AF]">
              Categorie ({categoryPayerProgress.length})
            </h4>
            <div className="flex items-center gap-2.5">
              <span className="text-[11px] text-[#6E7681] dark:text-[#9AA3AF] hidden sm:inline">
                Peso, pagato e quote
              </span>
              {categoryPayerProgress.length > 0 && (
                <button
                  type="button"
                  onClick={toggleAllCategoryDetails}
                  className="min-h-[26px] px-2.5 rounded-lg bg-[#F4F5F8] dark:bg-[#1E222B] text-[10.5px] font-semibold text-[#5A98C4] inline-flex items-center gap-1"
                >
                  <span>{allCategoriesExpanded ? 'Nascondi tutti' : 'Mostra tutti'}</span>
                  <ChevronDown
                    className={`w-3 h-3 transition-transform ${allCategoriesExpanded ? 'rotate-180' : ''}`}
                    aria-hidden="true"
                  />
                </button>
              )}
            </div>
          </div>

          {categoryPayerProgress.length === 0 ? (
            <p className="text-xs text-[#6E7681] dark:text-[#9AA3AF]">
              {period === 'month'
                ? 'Nessuna spesa in scadenza in questo mese.'
                : 'Nessuna spesa prevista per quest’anno.'}
            </p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 items-start gap-2">
              {categoryPayerProgress.map((cat) => {
                const weightPct =
                  activeSummary.total > 0 ? (cat.total / activeSummary.total) * 100 : 0;
                const isSettled = cat.remaining <= 0;
                const items = categoryExpenseDetails.get(cat.category) || [];
                const isOpen = Boolean(expandedCategories[cat.category]);

                return (
                  <div
                    key={cat.category}
                    className="rounded-xl bg-[#F7F8FA] dark:bg-[#191D25] border border-[#ECEFF4] dark:border-[#242A36] px-3 py-2 space-y-1.5"
                  >
                    {/* Header riga categoria */}
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span
                          style={{ backgroundColor: cat.color }}
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          aria-hidden="true"
                        />
                        <span className="font-display font-bold text-xs text-[#1F2328] dark:text-[#F1F3F5] truncate">
                          {cat.label}
                        </span>
                        <span className="text-[10px] text-[#6E7681] dark:text-[#9AA3AF] tabular-nums shrink-0">
                          {formatPctIT(weightPct)}
                        </span>
                      </div>

                      <span className="font-display font-bold text-xs text-[#1F2328] dark:text-[#F1F3F5] tabular-nums shrink-0">
                        {formatEUR(cat.total)}
                      </span>
                    </div>

                    {/* Barra avanzamento persone vs rimanente */}
                    <div className="h-2 rounded-full bg-[#E5E9F0] dark:bg-[#262C39] overflow-hidden flex">
                      {cat.people.map((pp) =>
                        pp.pctOfTotal > 0 ? (
                          <div
                            key={pp.person.id}
                            title={`${pp.person.name}: ${formatEUR(pp.paid)} (${formatPctIT(pp.pctOfTotal)} della categoria)`}
                            style={{
                              width: `${Math.min(100, pp.pctOfTotal)}%`,
                              backgroundColor: pp.person.color,
                            }}
                            className="h-full transition-all duration-500"
                          />
                        ) : null
                      )}
                    </div>

                    {/* Importi chiave: Pagato vs Manca */}
                    <div className="flex items-center justify-between gap-2 text-[11px] tabular-nums">
                      <span className="text-[#3D9A6B] dark:text-[#6EC296] font-semibold truncate">
                        Pag. {formatEUR(cat.paid, false)} ({formatPctIT(cat.paidPctOfTotal)})
                      </span>
                      {isSettled ? (
                        <span className="font-semibold text-[#3D9A6B] dark:text-[#6EC296] shrink-0">
                          Saldata
                        </span>
                      ) : (
                        <span className="text-[#4B5563] dark:text-[#CBD2DC] shrink-0">
                          Manca <strong className="text-[#1F2328] dark:text-[#F1F3F5]">{formatEUR(cat.remaining, false)}</strong> ({formatPctIT(cat.remainingPctOfTotal)})
                        </span>
                      )}
                    </div>

                    {/* Quote per persona + toggle dettagli spese */}
                    <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[10.5px] tabular-nums text-[#6E7681] dark:text-[#9AA3AF] min-w-0">
                        {cat.people.map((pp) => (
                          <span key={pp.person.id} className="inline-flex items-center gap-1">
                            <span
                              style={{ backgroundColor: pp.person.color }}
                              className="w-1.5 h-1.5 rounded-full shrink-0"
                              aria-hidden="true"
                            />
                            <span className="font-semibold text-[#1F2328] dark:text-[#CBD2DC]">
                              {pp.person.name}:
                            </span>
                            <span>
                              {formatEUR(pp.paid, false)} ({formatPctIT(pp.pctOfTotal)})
                              {!isSettled && pp.paid > 0 ? ` · ${pp.pctVsRemaining}% vs manc.` : ''}
                            </span>
                          </span>
                        ))}
                      </div>

                      {items.length > 0 && (
                        <button
                          type="button"
                          onClick={() => toggleCategoryDetails(cat.category)}
                          aria-expanded={isOpen}
                          className="min-h-[24px] px-2 rounded-lg bg-white dark:bg-[#14171D] border border-[#E5E9F0] dark:border-[#2A3140] text-[10.5px] font-semibold text-[#6E7681] dark:text-[#9AA3AF] hover:text-[#1F2328] dark:hover:text-[#F1F3F5] inline-flex items-center gap-1 shrink-0 ml-auto"
                        >
                          <span>{isOpen ? 'Nascondi' : `Dettagli (${items.length})`}</span>
                          <ChevronDown
                            className={`w-3 h-3 transition-transform ${isOpen ? 'rotate-180' : ''}`}
                            aria-hidden="true"
                          />
                        </button>
                      )}
                    </div>

                    {/* Elenco spese della categoria */}
                    {isOpen && items.length > 0 && (
                      <div className="pt-1.5 mt-1 border-t border-[#E5E9F0] dark:border-[#262D3B] divide-y divide-[#ECEFF4] dark:divide-[#222834]">
                        {items.map((item) => (
                          <div
                            key={item.key}
                            className="py-1.5 first:pt-0.5 last:pb-0.5 flex items-center justify-between gap-2"
                          >
                            <div className="flex items-center gap-2 min-w-0 flex-1">
                              <div
                                style={{ backgroundColor: item.expense.color }}
                                className="w-6 h-6 rounded-md shrink-0 overflow-hidden flex items-center justify-center"
                              >
                                <ProviderBadge
                                  iconKey={item.expense.iconKey}
                                  name={item.expense.name}
                                  provider={item.expense.provider}
                                  category={item.expense.category}
                                  size="sm"
                                  surface="bare"
                                />
                              </div>
                              <div className="min-w-0">
                                <div
                                  className={`text-[11.5px] font-semibold truncate ${
                                    item.isPaid
                                      ? 'text-[#3D9A6B] dark:text-[#6EE79A]'
                                      : 'text-[#1F2328] dark:text-[#F1F3F5]'
                                  }`}
                                >
                                  {item.expense.name}
                                </div>
                                <div className="text-[10px] text-[#6E7681] dark:text-[#9AA3AF] tabular-nums truncate">
                                  {formatShortDateIT(item.occurrenceDate)}
                                  {item.isPaid ? ' · Pagata' : ''}
                                  {item.linkedCardName ? ` · su ${item.linkedCardName}` : ''}
                                  {item.rawAmount !== undefined && (item.linkedFixedTotal || 0) > 0
                                    ? ` · Estratto ${formatEUR(item.rawAmount, false)} - Fisse ${formatEUR(item.linkedFixedTotal || 0, false)}`
                                    : ''}
                                  {people.length > 1 ? ` · ${item.payer.name}` : ''}
                                </div>
                              </div>
                            </div>

                            <span
                              className={`text-[11.5px] font-bold tabular-nums shrink-0 ${
                                item.isPaid
                                  ? 'text-[#3D9A6B] dark:text-[#6EE79A]'
                                  : 'text-[#1F2328] dark:text-[#F1F3F5]'
                              }`}
                            >
                              {formatEUR(item.amount)}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* 2. Flusso annuale per colori delle categorie */}
      <AnnualCashflowCard
        title={`Flusso annuale ${year}`}
        subtitle="Ripartizione mensile con i colori delle categorie"
        annualTotal={annualSummary.total}
        cashflowByCat={cashflowByCat}
        splitItems={compactAnnualSplitItems}
        splitTotal={annualPayerSplit.grandTotal}
        splitLabel="Ripartizione annuale"
        sharedTotal={annualPayerSplit.sharedTotal}
        peopleCount={annualPayerSplit.items.length}
      />
    </div>
  );
};
