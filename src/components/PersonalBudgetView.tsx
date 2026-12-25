import React, { useEffect, useMemo, useState } from 'react';
import {
  Area,
  Bar,
  BarChart,
  ComposedChart,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertTriangle,
  CalendarDays,
  Check,
  ChevronDown,
  Eye,
  EyeOff,
  Lock,
  Pencil,
  TrendingUp,
} from 'lucide-react';
import { getCategoryColor } from '../data/catalog';
import { Expense, PersonEntry, UserPreferences } from '../types/expense';
import {
  calculatePersonalBudget,
  calculatePersonalBudgetFromSources,
  CycleTimelinePoint,
  formatEUR,
  formatShortDateIT,
  PersonalBudgetSource,
  PersonalMonthlyProjectionPoint,
} from '../utils/calculations';
import { ProviderBadge } from './BrandIcon';

interface PersonalBudgetViewProps {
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
  autoOpenEditor?: boolean;
  onEditorOpened?: () => void;
}

const MASK_TEXT = '•••• €';

function formatAxisEUR(value: unknown): string {
  const num = Math.round(Number(value) || 0);
  const sign = num < 0 ? '-' : '';
  return `${sign}€${Math.abs(num)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, '.')}`;
}

function formatDayShortFromISO(iso: string): string {
  const day = Number(iso.slice(8, 10));
  return Number.isFinite(day) && day > 0 ? String(day) : iso;
}

function formatShortBadgeDate(iso: string): string {
  return formatShortDateIT(iso).toLowerCase();
}

function formatNiceStepTicks(maxVal: number): number[] {
  if (maxVal <= 0) return [0, 100];
  const rawStep = maxVal / 3;
  const magnitude = Math.pow(10, Math.floor(Math.log10(rawStep)));
  const normalized = rawStep / magnitude;
  let niceUnit = 1;
  if (normalized <= 1) niceUnit = 1;
  else if (normalized <= 2) niceUnit = 2;
  else if (normalized <= 3) niceUnit = 3;
  else if (normalized <= 5) niceUnit = 5;
  else if (normalized <= 9) niceUnit = 9;
  else niceUnit = 10;
  const step = niceUnit * magnitude;
  const ticks: number[] = [];
  for (let v = 0; v <= maxVal + step * 0.25; v += step) {
    ticks.push(Math.round(v));
    if (ticks.length >= 5) break;
  }
  return ticks;
}

interface CycleTooltipProps {
  active?: boolean;
  payload?: Array<{ payload?: CycleTimelinePoint }>;
  hidden: boolean;
}

const CycleTooltip: React.FC<CycleTooltipProps> = ({ active, payload, hidden }) => {
  if (!active || !payload || payload.length === 0) return null;
  const row = payload[0]?.payload;
  if (!row) return null;

  return (
    <div className="rounded-2xl bg-white dark:bg-[#14171D] border border-[#E8ECF2] dark:border-[#222732] shadow-lg px-3 py-2 text-xs min-w-[180px] space-y-1">
      <div className="flex items-center justify-between gap-3 pb-1 border-b border-[#ECEFF4] dark:border-[#222732]">
        <span className="font-display font-bold text-[#1F2328] dark:text-[#F1F3F5]">
          {row.fullDateLabel}
        </span>
        {row.isToday && (
          <span className="text-[10px] font-bold text-[#3D9A6B] dark:text-[#6EC296]">Oggi</span>
        )}
      </div>
      <div className="flex items-center justify-between gap-3 tabular-nums">
        <span className="text-[#6E7681] dark:text-[#9AA3AF]">Dopo spese fisse</span>
        <span
          className={`font-bold ${
            row.balanceAfterFixed < 0
              ? 'text-[#D65A63]'
              : 'text-[#3D9A6B] dark:text-[#6EC296]'
          }`}
        >
          {hidden ? MASK_TEXT : formatEUR(row.balanceAfterFixed)}
        </span>
      </div>
      <div className="flex items-center justify-between gap-3 tabular-nums">
        <span className="text-[#6E7681] dark:text-[#9AA3AF]">Al limite / giorno</span>
        <span className="font-semibold text-[#2E9BC8] dark:text-[#67C2EC]">
          {hidden ? MASK_TEXT : formatEUR(row.dailyLimitGuide)}
        </span>
      </div>
      {row.dayEvents.length > 0 && (
        <div className="pt-1 border-t border-[#ECEFF4] dark:border-[#222732] space-y-0.5 text-[11px] text-[#4B5563] dark:text-[#CBD2DC]">
          {row.dayEvents.map((ev, i) => (
            <div key={i} className="truncate">
              {ev}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

interface MonthlyBarTooltipProps {
  active?: boolean;
  payload?: Array<{ payload?: PersonalMonthlyProjectionPoint }>;
  hidden: boolean;
}

const MonthlyBarTooltip: React.FC<MonthlyBarTooltipProps> = ({ active, payload, hidden }) => {
  if (!active || !payload || payload.length === 0) return null;
  const row = payload[0]?.payload;
  if (!row) return null;
  const net = row.totalIncome - row.expenses;

  return (
    <div className="rounded-2xl bg-white dark:bg-[#14171D] border border-[#E8ECF2] dark:border-[#222732] shadow-lg px-3 py-2 text-xs min-w-[180px] space-y-1">
      <div className="flex items-baseline justify-between gap-3 pb-1 border-b border-[#ECEFF4] dark:border-[#222732]">
        <span className="font-display font-bold text-[#1F2328] dark:text-[#F1F3F5]">
          {row.fullLabel}
        </span>
        {row.isInRed ? (
          <span className="font-bold text-[#D65A63]">In rosso</span>
        ) : (
          <span className="font-bold text-[#3D9A6B] dark:text-[#6EC296]">Attivo</span>
        )}
      </div>
      <div className="flex items-center justify-between gap-3 tabular-nums">
        <span className="text-[#6E7681] dark:text-[#9AA3AF]">Entrate</span>
        <span className="font-semibold text-[#1F2328] dark:text-[#F1F3F5]">
          {hidden ? MASK_TEXT : formatEUR(row.totalIncome)}
        </span>
      </div>
      {row.thirteenth > 0 && (
        <div className="flex items-center justify-between gap-3 tabular-nums text-[11px]">
          <span className="text-[#3D9A6B] dark:text-[#6EC296]">di cui 13ª</span>
          <span className="font-semibold text-[#3D9A6B] dark:text-[#6EC296]">
            {hidden ? MASK_TEXT : `+${formatEUR(row.thirteenth)}`}
          </span>
        </div>
      )}
      {row.fourteenth > 0 && (
        <div className="flex items-center justify-between gap-3 tabular-nums text-[11px]">
          <span className="text-[#0D9488] dark:text-[#5EEAD4]">di cui 14ª</span>
          <span className="font-semibold text-[#0D9488] dark:text-[#5EEAD4]">
            {hidden ? MASK_TEXT : `+${formatEUR(row.fourteenth)}`}
          </span>
        </div>
      )}
      <div className="flex items-center justify-between gap-3 tabular-nums">
        <span className="text-[#6E7681] dark:text-[#9AA3AF]">Tue spese</span>
        <span className="font-semibold text-[#1F2328] dark:text-[#F1F3F5]">
          {hidden ? MASK_TEXT : formatEUR(row.expenses)}
        </span>
      </div>
      <div className="flex items-center justify-between gap-3 pt-1 border-t border-[#ECEFF4] dark:border-[#222732] tabular-nums">
        <span className="text-[#6E7681] dark:text-[#9AA3AF]">
          {net < 0 ? 'Sforamento' : 'Ti rimane'}
        </span>
        <span
          className={`font-bold ${
            net < 0 ? 'text-[#D65A63]' : 'text-[#3D9A6B] dark:text-[#6EC296]'
          }`}
        >
          {hidden ? MASK_TEXT : formatEUR(net)}
        </span>
      </div>
      <div className="flex items-center justify-between gap-3 tabular-nums">
        <span className="text-[#6E7681] dark:text-[#9AA3AF]">Max / giorno</span>
        <span className="font-semibold text-[#1F2328] dark:text-[#F1F3F5]">
          {hidden ? MASK_TEXT : formatEUR(row.dailyMax)}
        </span>
      </div>
    </div>
  );
};

export const PersonalBudgetView: React.FC<PersonalBudgetViewProps> = ({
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
  autoOpenEditor,
  onEditorOpened,
}) => {
  const hasSalaryConfigured =
    typeof preferences.monthlySalary === 'number' && preferences.monthlySalary > 0;
  const hideAmounts = Boolean(preferences.hideSalaryAmounts);

  const [editing, setEditing] = useState(!hasSalaryConfigured);
  const [salaryInput, setSalaryInput] = useState(
    hasSalaryConfigured ? String(preferences.monthlySalary).replace('.', ',') : ''
  );
  const [payDayInput, setPayDayInput] = useState(String(preferences.salaryPayDay ?? 27));
  const [thirteenthInput, setThirteenthInput] = useState(
    typeof preferences.thirteenthAmount === 'number' && preferences.thirteenthAmount > 0
      ? String(preferences.thirteenthAmount).replace('.', ',')
      : ''
  );
  const [thirteenthDateInput, setThirteenthDateInput] = useState(
    preferences.thirteenthDate || ''
  );
  const [fourteenthInput, setFourteenthInput] = useState(
    typeof preferences.fourteenthAmount === 'number' && preferences.fourteenthAmount > 0
      ? String(preferences.fourteenthAmount).replace('.', ',')
      : ''
  );
  const [fourteenthDateInput, setFourteenthDateInput] = useState(
    preferences.fourteenthDate || ''
  );
  const [personalScopeInput, setPersonalScopeInput] = useState(
    preferences.personalBudgetPersonId || 'all'
  );
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [scopeMode, setScopeMode] = useState<'workspace' | 'all'>('workspace');
  const [chartMode, setChartMode] = useState<'cycle' | 'year'>('cycle');
  const [expensesExpanded, setExpensesExpanded] = useState(false);
  const [showAllMonths, setShowAllMonths] = useState(false);

  useEffect(() => {
    if (autoOpenEditor) {
      setEditing(true);
      onEditorOpened?.();
    }
  }, [autoOpenEditor, onEditorOpened]);

  useEffect(() => {
    if (!hasSalaryConfigured) {
      setEditing(true);
    }
  }, [hasSalaryConfigured]);

  useEffect(() => {
    if (!editing) {
      setSalaryInput(
        typeof preferences.monthlySalary === 'number' && preferences.monthlySalary > 0
          ? String(preferences.monthlySalary).replace('.', ',')
          : ''
      );
      setPayDayInput(String(preferences.salaryPayDay ?? 27));
      setThirteenthInput(
        typeof preferences.thirteenthAmount === 'number' && preferences.thirteenthAmount > 0
          ? String(preferences.thirteenthAmount).replace('.', ',')
          : ''
      );
      setThirteenthDateInput(preferences.thirteenthDate || '');
      setFourteenthInput(
        typeof preferences.fourteenthAmount === 'number' && preferences.fourteenthAmount > 0
          ? String(preferences.fourteenthAmount).replace('.', ',')
          : ''
      );
      setFourteenthDateInput(preferences.fourteenthDate || '');
      setPersonalScopeInput(preferences.personalBudgetPersonId || 'all');
    }
  }, [
    preferences.monthlySalary,
    preferences.salaryPayDay,
    preferences.thirteenthAmount,
    preferences.thirteenthDate,
    preferences.fourteenthAmount,
    preferences.fourteenthDate,
    preferences.personalBudgetPersonId,
    editing,
  ]);

  const effectiveTargetPersonId: string | 'all' = useMemo(() => {
    if (isGroupWorkspace) {
      return lockedPersonId || '__unlinked__';
    }
    const raw = preferences.personalBudgetPersonId || 'all';
    if (raw === 'all') return 'all';
    return people.some((p) => p.id === raw) ? raw : 'all';
  }, [isGroupWorkspace, lockedPersonId, preferences.personalBudgetPersonId, people]);

  const budget = useMemo(() => {
    const safeSalary = typeof preferences.monthlySalary === 'number' ? preferences.monthlySalary : 0;
    const safePayDay = preferences.salaryPayDay ?? 27;
    const opts = {
      thirteenthAmount: preferences.thirteenthAmount,
      thirteenthDate: preferences.thirteenthDate,
      fourteenthAmount: preferences.fourteenthAmount,
      fourteenthDate: preferences.fourteenthDate,
      cycleMode: preferences.salaryCycleMode || 'payday',
      workspaceName: isGroupWorkspace ? groupName || 'Gruppo' : 'Personale',
    };

    if (scopeMode === 'all' && allBudgetSources && allBudgetSources.length > 0) {
      return calculatePersonalBudgetFromSources(allBudgetSources, safeSalary, safePayDay, opts);
    }

    if (effectiveTargetPersonId === '__unlinked__') {
      return calculatePersonalBudget([], people, 'all', safeSalary, safePayDay, opts);
    }

    return calculatePersonalBudget(
      expenses,
      people,
      effectiveTargetPersonId,
      safeSalary,
      safePayDay,
      opts
    );
  }, [
    scopeMode,
    allBudgetSources,
    expenses,
    people,
    effectiveTargetPersonId,
    preferences.monthlySalary,
    preferences.salaryPayDay,
    preferences.thirteenthAmount,
    preferences.thirteenthDate,
    preferences.fourteenthAmount,
    preferences.fourteenthDate,
    preferences.salaryCycleMode,
    isGroupWorkspace,
    groupName,
  ]);

  const handleSaveSalary = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const cleaned = salaryInput.trim().replace(/\./g, '').replace(',', '.');
    const parsedSalary = Number(cleaned);
    if (!Number.isFinite(parsedSalary) || parsedSalary <= 0 || parsedSalary > 1_000_000) {
      setFormError('Inserisci uno stipendio netto mensile valido (es. 2000).');
      return;
    }
    const parsedDay = Math.round(Number(payDayInput));
    if (!Number.isFinite(parsedDay) || parsedDay < 1 || parsedDay > 31) {
      setFormError('Il giorno di accredito deve essere compreso tra 1 e 31.');
      return;
    }

    const raw13 = thirteenthInput.trim();
    let parsed13: number | undefined;
    let parsed13Date: string | undefined;
    if (raw13 !== '') {
      const num13 = Number(raw13.replace(/\./g, '').replace(',', '.'));
      if (!Number.isFinite(num13) || num13 < 0 || num13 > 1_000_000) {
        setFormError('Inserisci un importo valido per la 13ª mensilità.');
        return;
      }
      if (num13 > 0) {
        parsed13 = Number(num13.toFixed(2));
        if (!/^\d{4}-\d{2}-\d{2}$/.test(thirteenthDateInput)) {
          setFormError('Seleziona la data di accredito della 13ª mensilità.');
          return;
        }
        parsed13Date = thirteenthDateInput;
      }
    }

    const raw14 = fourteenthInput.trim();
    let parsed14: number | undefined;
    let parsed14Date: string | undefined;
    if (raw14 !== '') {
      const num14 = Number(raw14.replace(/\./g, '').replace(',', '.'));
      if (!Number.isFinite(num14) || num14 < 0 || num14 > 1_000_000) {
        setFormError('Inserisci un importo valido per la 14ª mensilità.');
        return;
      }
      if (num14 > 0) {
        parsed14 = Number(num14.toFixed(2));
        if (!/^\d{4}-\d{2}-\d{2}$/.test(fourteenthDateInput)) {
          setFormError('Seleziona la data di accredito della 14ª mensilità.');
          return;
        }
        parsed14Date = fourteenthDateInput;
      }
    }

    setSaving(true);
    try {
      const nextPrefs: UserPreferences = {
        ...preferences,
        monthlySalary: Number(parsedSalary.toFixed(2)),
        salaryPayDay: parsedDay,
        thirteenthAmount: parsed13,
        thirteenthDate: parsed13Date,
        fourteenthAmount: parsed14,
        fourteenthDate: parsed14Date,
        ...(isGroupWorkspace
          ? {}
          : { personalBudgetPersonId: personalScopeInput || 'all' }),
      };
      await onUpdatePreferences(nextPrefs);
      setEditing(false);
    } finally {
      setSaving(false);
    }
  };

  const displayMoney = (val: number, withDecimals = true) =>
    hideAmounts ? MASK_TEXT : formatEUR(val, withDecimals);

  const incomeDenom = budget.cycleIncome > 0 ? budget.cycleIncome : 1;
  const paidBarPct =
    budget.cycleIncome > 0
      ? Math.min(100, (budget.cyclePaidExpenses / incomeDenom) * 100)
      : 0;
  const upcomingBarPct =
    budget.cycleIncome > 0
      ? Math.min(100 - paidBarPct, (budget.cycleUpcomingExpenses / incomeDenom) * 100)
      : 0;
  const freeBarPct = Math.max(0, 100 - paidBarPct - upcomingBarPct);

  const cycleMaxY = useMemo(() => {
    const vals = budget.cycleTimeline.flatMap((p) => [p.balanceAfterFixed, p.dailyLimitGuide]);
    return Math.max(0, ...vals, budget.monthlySalary);
  }, [budget.cycleTimeline, budget.monthlySalary]);

  const cycleMinY = useMemo(() => {
    const vals = budget.cycleTimeline.map((p) => p.balanceAfterFixed);
    const min = Math.min(0, ...vals);
    return min < 0 ? Math.floor(min / 100) * 100 : 0;
  }, [budget.cycleTimeline]);

  const cycleYTicks = useMemo(() => formatNiceStepTicks(cycleMaxY), [cycleMaxY]);

  const cycleXTicks = useMemo(() => {
    const list = budget.cycleTimeline;
    if (list.length === 0) return [];
    const chosen = new Set<string>();
    list.forEach((pt, idx) => {
      const isFirst = idx === 0;
      const isLast = idx === list.length - 1;
      const isFirstOfMonth = pt.dayLabel === '1';
      const isEvenDay = Number(pt.dayLabel) % 2 === 0;
      if (isFirst || isLast || isFirstOfMonth || pt.isThirteenthDay || pt.isFourteenthDay || isEvenDay) {
        chosen.add(pt.dateISO);
      }
    });
    return Array.from(chosen);
  }, [budget.cycleTimeline]);

  const todayPointISO = useMemo(
    () => budget.cycleTimeline.find((p) => p.isToday)?.dateISO || null,
    [budget.cycleTimeline]
  );

  const year = new Date().getFullYear();
  const visibleMonths = showAllMonths
    ? budget.monthlyProjection
    : budget.monthlyProjection.slice(0, 6);

  const spaceDisplayName = isGroupWorkspace ? groupName || 'gruppo' : 'Personale';
  const subtitleText =
    scopeMode === 'all'
      ? 'Spese personali e tue quote in tutti gli spazi'
      : isGroupWorkspace
        ? `Solo le tue spese e la tua quota in «${spaceDisplayName}»`
        : lockedPersonName
          ? `Solo le tue spese in «${spaceDisplayName}» (${lockedPersonName})`
          : `Solo le tue spese in «${spaceDisplayName}»`;

  const extrasInCycleLabel = [
    budget.thirteenthDateInCycle
      ? `13ª · ${formatShortBadgeDate(budget.thirteenthDateInCycle)}`
      : null,
    budget.fourteenthDateInCycle
      ? `14ª · ${formatShortBadgeDate(budget.fourteenthDateInCycle)}`
      : null,
  ]
    .filter(Boolean)
    .join(', ');

  return (
    <section
      aria-label="Il mio stipendio"
      className="bg-white dark:bg-[#14171D] rounded-3xl p-3.5 sm:p-4 border border-[#E8ECF2] dark:border-[#222732] space-y-2.5"
    >
      {/* Compact Header + Actions */}
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 flex-wrap">
            <h3 className="font-display font-bold text-[15px] leading-tight text-[#1F2328] dark:text-[#F1F3F5]">
              Il mio stipendio
            </h3>
            <span className="inline-flex items-center gap-1 text-[10.5px] font-medium text-[#6E7681] dark:text-[#9AA3AF]">
              <Lock className="w-2.5 h-2.5 shrink-0" aria-hidden="true" />
              <span>Solo tu puoi vederlo</span>
            </span>
          </div>
          <p className="text-[11px] text-[#6E7681] dark:text-[#9AA3AF] truncate">
            {subtitleText}
          </p>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {hasSalaryConfigured && !editing && (
            <button
              type="button"
              onClick={() => setEditing(true)}
              className="min-h-[30px] px-2.5 rounded-xl bg-[#F4F5F8] dark:bg-[#232833] text-[11px] font-semibold text-[#1F2328] dark:text-[#F1F3F5] inline-flex items-center gap-1 whitespace-nowrap active:scale-[0.98] transition-transform"
            >
              <Pencil className="w-3 h-3" aria-hidden="true" />
              <span>Modifica</span>
            </button>
          )}
          {hasSalaryConfigured && (
            <button
              type="button"
              onClick={() => {
                void onToggleHideSalary();
              }}
              aria-label={hideAmounts ? 'Mostra importi stipendio' : 'Nascondi importi stipendio'}
              className="min-h-[30px] px-2.5 rounded-xl bg-[#F4F5F8] dark:bg-[#232833] text-[11px] font-semibold text-[#1F2328] dark:text-[#F1F3F5] inline-flex items-center gap-1 whitespace-nowrap active:scale-[0.98] transition-transform"
            >
              {hideAmounts ? (
                <>
                  <Eye className="w-3 h-3" aria-hidden="true" />
                  <span>Mostra</span>
                </>
              ) : (
                <>
                  <EyeOff className="w-3 h-3" aria-hidden="true" />
                  <span>Nascondi</span>
                </>
              )}
            </button>
          )}
        </div>
      </div>

      {/* Compact Scope Switch */}
      <div className="inline-flex bg-[#F4F5F8] dark:bg-[#1E222B] rounded-xl p-0.5">
        <button
          type="button"
          onClick={() => setScopeMode('workspace')}
          className={`min-h-[26px] px-3 rounded-lg text-[11px] font-semibold transition-colors whitespace-nowrap ${
            scopeMode === 'workspace'
              ? 'bg-white dark:bg-[#2E3442] text-[#1F2328] dark:text-[#F1F3F5] shadow-xs'
              : 'text-[#6E7681] dark:text-[#9AA3AF]'
          }`}
        >
          Questo spazio
        </button>
        <button
          type="button"
          onClick={() => setScopeMode('all')}
          className={`min-h-[26px] px-3 rounded-lg text-[11px] font-semibold transition-colors whitespace-nowrap ${
            scopeMode === 'all'
              ? 'bg-white dark:bg-[#2E3442] text-[#1F2328] dark:text-[#F1F3F5] shadow-xs'
              : 'text-[#6E7681] dark:text-[#9AA3AF]'
          }`}
        >
          Tutte le mie spese
        </button>
      </div>

      {isGroupWorkspace && !lockedPersonId && scopeMode === 'workspace' && (
        <div className="rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/50 px-3 py-2 text-[11px] text-amber-800 dark:text-amber-200">
          La tua email non è ancora collegata a un membro in questo gruppo. Controlla le impostazioni del gruppo per associare automaticamente solo le tue spese.
        </div>
      )}

      {/* Inline Editor */}
      {editing ? (
        <form
          onSubmit={handleSaveSalary}
          className="space-y-3 pt-2.5 border-t border-[#ECEFF4] dark:border-[#222732]"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <label className="block space-y-1">
              <span className="text-[11px] font-semibold text-[#4B5563] dark:text-[#CBD2DC]">
                Stipendio netto mensile (€)
              </span>
              <input
                type="text"
                inputMode="decimal"
                required
                value={salaryInput}
                onChange={(e) => setSalaryInput(e.target.value)}
                placeholder="es. 1890"
                className="w-full min-h-[38px] px-3 rounded-xl bg-[#F4F5F8] dark:bg-[#1E222B] text-sm font-semibold tabular-nums text-[#1F2328] dark:text-[#F1F3F5] focus:outline-none focus:ring-2 focus:ring-[#3D9A6B]/40"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-[11px] font-semibold text-[#4B5563] dark:text-[#CBD2DC]">
                Giorno di accredito (1–31)
              </span>
              <input
                type="number"
                min={1}
                max={31}
                required
                value={payDayInput}
                onChange={(e) => setPayDayInput(e.target.value)}
                className="w-full min-h-[38px] px-3 rounded-xl bg-[#F4F5F8] dark:bg-[#1E222B] text-sm font-semibold tabular-nums text-[#1F2328] dark:text-[#F1F3F5] focus:outline-none focus:ring-2 focus:ring-[#3D9A6B]/40"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-[11px] font-semibold text-[#4B5563] dark:text-[#CBD2DC]">
                13ª mensilità netta (€, facoltativo)
              </span>
              <input
                type="text"
                inputMode="decimal"
                value={thirteenthInput}
                onChange={(e) => setThirteenthInput(e.target.value)}
                placeholder="es. 1890"
                className="w-full min-h-[38px] px-3 rounded-xl bg-[#F4F5F8] dark:bg-[#1E222B] text-sm font-semibold tabular-nums text-[#1F2328] dark:text-[#F1F3F5] focus:outline-none focus:ring-2 focus:ring-[#3D9A6B]/40"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-[11px] font-semibold text-[#4B5563] dark:text-[#CBD2DC]">
                Data accredito 13ª (facoltativo)
              </span>
              <input
                type="date"
                value={thirteenthDateInput}
                onChange={(e) => setThirteenthDateInput(e.target.value)}
                className="w-full min-h-[38px] px-3 rounded-xl bg-[#F4F5F8] dark:bg-[#1E222B] text-sm font-semibold tabular-nums text-[#1F2328] dark:text-[#F1F3F5] focus:outline-none focus:ring-2 focus:ring-[#3D9A6B]/40"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-[11px] font-semibold text-[#4B5563] dark:text-[#CBD2DC]">
                14ª mensilità netta (€, facoltativo)
              </span>
              <input
                type="text"
                inputMode="decimal"
                value={fourteenthInput}
                onChange={(e) => setFourteenthInput(e.target.value)}
                placeholder="es. 1890"
                className="w-full min-h-[38px] px-3 rounded-xl bg-[#F4F5F8] dark:bg-[#1E222B] text-sm font-semibold tabular-nums text-[#1F2328] dark:text-[#F1F3F5] focus:outline-none focus:ring-2 focus:ring-[#3D9A6B]/40"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-[11px] font-semibold text-[#4B5563] dark:text-[#CBD2DC]">
                Data accredito 14ª (facoltativo)
              </span>
              <input
                type="date"
                value={fourteenthDateInput}
                onChange={(e) => setFourteenthDateInput(e.target.value)}
                className="w-full min-h-[38px] px-3 rounded-xl bg-[#F4F5F8] dark:bg-[#1E222B] text-sm font-semibold tabular-nums text-[#1F2328] dark:text-[#F1F3F5] focus:outline-none focus:ring-2 focus:ring-[#3D9A6B]/40"
              />
            </label>
          </div>

          <p className="text-[10.5px] text-[#6E7681] dark:text-[#9AA3AF]">
            Se il giorno di accredito o della 13ª cade di sabato, domenica o festivo, viene anticipato all’ultimo giorno lavorativo utile (es. dom 27 → ven 25). Se la 13ª è a dicembre, lo stipendio di dicembre coincide con la data della 13ª.
          </p>

          {!isGroupWorkspace && people.length > 1 && scopeMode === 'workspace' && (
            <label className="block space-y-1">
              <span className="text-[11px] font-semibold text-[#4B5563] dark:text-[#CBD2DC]">
                Spese da scalare dal tuo stipendio (Personale)
              </span>
              <select
                value={personalScopeInput}
                onChange={(e) => setPersonalScopeInput(e.target.value)}
                className="w-full min-h-[38px] px-3 rounded-xl bg-[#F4F5F8] dark:bg-[#1E222B] text-xs font-medium text-[#1F2328] dark:text-[#F1F3F5] focus:outline-none"
              >
                <option value="all">Tutte le spese dello spazio Personale</option>
                {people.map((person) => (
                  <option key={person.id} value={person.id}>
                    Solo {person.name} (+ quota spese in comune)
                  </option>
                ))}
              </select>
            </label>
          )}

          {formError && <p className="text-xs font-medium text-[#D65A63]">{formError}</p>}

          <div className="flex flex-wrap items-center justify-end gap-2 pt-0.5">
            {hasSalaryConfigured && (
              <button
                type="button"
                onClick={() => {
                  setEditing(false);
                  setFormError(null);
                }}
                className="min-h-[36px] px-3.5 rounded-xl bg-[#F4F5F8] dark:bg-[#1E222B] text-xs font-semibold text-[#1F2328] dark:text-[#F1F3F5]"
              >
                Annulla
              </button>
            )}
            <button
              type="submit"
              disabled={saving}
              className="min-h-[36px] px-4 rounded-xl bg-[#1F2328] dark:bg-[#F1F3F5] text-white dark:text-[#111317] text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
            >
              <Check className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{saving ? 'Salvataggio…' : 'Salva stipendio'}</span>
            </button>
          </div>
        </form>
      ) : (
        <div className="space-y-2.5">
          {/* Compact Hero Row */}
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-1.5">
            <div className="min-w-0">
              <p className="text-[11px] font-medium text-[#6E7681] dark:text-[#9AA3AF] flex items-center gap-1">
                {budget.isInRed ? (
                  <>
                    <AlertTriangle className="w-3 h-3 text-[#D65A63]" aria-hidden="true" />
                    <span className="text-[#D65A63] font-semibold">
                      In rosso tolte le tue spese fisse
                    </span>
                  </>
                ) : (
                  <span>Ti rimane tolte le tue spese fisse</span>
                )}
              </p>
              <div className="flex items-baseline gap-2 flex-wrap mt-0.5">
                <span
                  className={`font-display font-bold text-2xl sm:text-[28px] leading-none tracking-tight tabular-nums ${
                    budget.isInRed
                      ? 'text-[#D65A63]'
                      : 'text-[#1F2328] dark:text-[#F1F3F5]'
                  }`}
                >
                  {displayMoney(budget.cycleNetRemaining)}
                </span>
                {!budget.isInRed && !hideAmounts && (
                  <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#3D9A6B] dark:text-[#6EE79A] tabular-nums">
                    <TrendingUp className="w-3 h-3" strokeWidth={2.3} aria-hidden="true" />
                    <span>{budget.freePct}% libero</span>
                  </span>
                )}
              </div>
            </div>

            <div className="text-left sm:text-right text-[11px] tabular-nums leading-snug shrink-0">
              <div className="text-[#6E7681] dark:text-[#9AA3AF]">
                Entrate ciclo{' '}
                <strong className="font-bold text-[#1F2328] dark:text-[#F1F3F5]">
                  {displayMoney(budget.cycleIncome)}
                </strong>
                {extrasInCycleLabel && !hideAmounts && (
                  <span className="text-[#3D9A6B] dark:text-[#6EE79A] font-semibold ml-1">
                    (incl. {extrasInCycleLabel})
                  </span>
                )}
              </div>
              <div className="text-[#6E7681] dark:text-[#9AA3AF]">
                Spese ciclo{' '}
                <strong className="font-bold text-[#1F2328] dark:text-[#F1F3F5]">
                  {hideAmounts ? MASK_TEXT : `-${formatEUR(budget.cycleTotalExpenses)}`}
                </strong>
                {!hideAmounts && (
                  <span className="ml-1 text-[#878F9A] dark:text-[#7D8590]">
                    ({budget.committedPct}%)
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Slim Proportional Bar + Legend */}
          <div className="space-y-1">
            <div className="h-2 rounded-full bg-[#ECEFF4] dark:bg-[#232833] overflow-hidden flex">
              {paidBarPct > 0 && (
                <div
                  style={{ width: `${paidBarPct}%` }}
                  className="h-full bg-[#55ACEE] transition-all duration-500"
                />
              )}
              {upcomingBarPct > 0 && (
                <div
                  style={{ width: `${upcomingBarPct}%` }}
                  className="h-full bg-[#E5A444] transition-all duration-500"
                />
              )}
              {freeBarPct > 0 && !budget.isInRed && (
                <div
                  style={{ width: `${freeBarPct}%` }}
                  className="h-full bg-[#6EE79A] dark:bg-[#5BD97D] transition-all duration-500"
                />
              )}
            </div>

            <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-[#6E7681] dark:text-[#9AA3AF] tabular-nums">
              <span className="inline-flex items-center gap-1">
                <span className="w-2 h-2 rounded-full bg-[#55ACEE]" aria-hidden="true" />
                Pagate{' '}
                <strong className="text-[#1F2328] dark:text-[#F1F3F5] font-semibold">
                  {displayMoney(budget.cyclePaidExpenses, false)}
                </strong>
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-2 h-2 rounded-full bg-[#E5A444]" aria-hidden="true" />
                In uscita{' '}
                <strong className="text-[#1F2328] dark:text-[#F1F3F5] font-semibold">
                  {displayMoney(budget.cycleUpcomingExpenses, false)}
                </strong>
              </span>
              <span className="inline-flex items-center gap-1">
                <span
                  className={`w-2 h-2 rounded-full ${
                    budget.isInRed ? 'bg-[#D65A63]' : 'bg-[#6EE79A] dark:bg-[#5BD97D]'
                  }`}
                  aria-hidden="true"
                />
                Libero{' '}
                <strong
                  className={`font-semibold ${
                    budget.isInRed
                      ? 'text-[#D65A63]'
                      : 'text-[#1F2328] dark:text-[#F1F3F5]'
                  }`}
                >
                  {displayMoney(budget.cycleNetRemaining, false)}
                </strong>
              </span>
            </div>
          </div>

          {/* Compact 3 KPI Tiles on a single row */}
          <div className="grid grid-cols-3 gap-2">
            <div
              className={`rounded-2xl px-2.5 sm:px-3 py-2 min-w-0 ${
                budget.isInRed
                  ? 'bg-[#FDECEC] dark:bg-[#3A2225]'
                  : 'bg-[#ECF8F1] dark:bg-[#23392D]'
              }`}
            >
              <div
                className={`text-[10.5px] font-medium truncate ${
                  budget.isInRed
                    ? 'text-[#B43C46] dark:text-[#F29AA1]'
                    : 'text-[#3F7E5C] dark:text-[#98DAB3]'
                }`}
              >
                Max al giorno
              </div>
              <div
                className={`font-display font-bold text-sm sm:text-base leading-tight tabular-nums mt-0.5 truncate ${
                  budget.isInRed
                    ? 'text-[#D65A63]'
                    : 'text-[#1F2328] dark:text-[#F1F3F5]'
                }`}
              >
                {displayMoney(budget.dailyMaxBudget)}
              </div>
              <div
                className={`text-[10px] truncate tabular-nums ${
                  budget.isInRed
                    ? 'text-[#B43C46] dark:text-[#E5989E]'
                    : 'text-[#558A6C] dark:text-[#86BF9E]'
                }`}
              >
                {budget.isInRed ? 'In rosso' : `${budget.cycle.totalDays} gg ciclo`}
              </div>
            </div>

            <div className="rounded-2xl bg-[#F4F5F8] dark:bg-[#242B36] px-2.5 sm:px-3 py-2 min-w-0">
              <div className="text-[10.5px] font-medium text-[#6E7681] dark:text-[#9AA3AF] truncate">
                Max settimana
              </div>
              <div className="font-display font-bold text-sm sm:text-base leading-tight tabular-nums text-[#1F2328] dark:text-[#F1F3F5] mt-0.5 truncate">
                {displayMoney(budget.weeklyMaxBudget)}
              </div>
              <div className="text-[10px] text-[#6E7681] dark:text-[#9AA3AF] truncate">
                No rosso
              </div>
            </div>

            <div className="rounded-2xl bg-[#F4F5F8] dark:bg-[#242B36] px-2.5 sm:px-3 py-2 min-w-0">
              <div className="text-[10.5px] font-medium text-[#6E7681] dark:text-[#9AA3AF] flex items-center gap-1 truncate">
                <CalendarDays className="w-2.5 h-2.5 shrink-0" aria-hidden="true" />
                <span className="truncate">Accredito</span>
              </div>
              <div className="font-display font-bold text-sm sm:text-base leading-tight tabular-nums text-[#1F2328] dark:text-[#F1F3F5] mt-0.5 truncate">
                {formatShortDateIT(budget.cycle.nextPaydayISO)}
              </div>
              <div className="text-[10px] text-[#6E7681] dark:text-[#9AA3AF] truncate tabular-nums">
                {budget.cycle.nextPayIsDecemberWith13th
                  ? `Stip.+13ª · ${budget.cycle.nextPaydayDaysRemaining} gg`
                  : `Tra ${budget.cycle.nextPaydayDaysRemaining} ${
                      budget.cycle.nextPaydayDaysRemaining === 1 ? 'g' : 'gg'
                    }`}
              </div>
            </div>
          </div>

          {/* Compact Chart Section */}
          <div className="pt-1 space-y-1.5">
            <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2">
              <div className="min-w-0">
                <h4 className="font-display font-bold text-xs sm:text-[13px] text-[#1F2328] dark:text-[#F1F3F5] truncate">
                  {chartMode === 'cycle'
                    ? `Andamento ciclo (${formatShortDateIT(budget.cycle.cycleStartISO)} – ${formatShortDateIT(
                        (() => {
                          const endPt = budget.cycleTimeline[budget.cycleTimeline.length - 1];
                          return endPt ? endPt.dateISO : budget.cycle.cycleEndISO;
                        })()
                      )})`
                    : `Proiezione 12 mesi · ${year}`}
                </h4>
                <p className="text-[10.5px] text-[#6E7681] dark:text-[#9AA3AF] truncate">
                  {chartMode === 'cycle'
                    ? 'Saldo reale dopo le scadenze e linea guida giornaliera'
                    : 'Entrate mensili (con 13ª e 14ª) rispetto alle spese fisse'}
                </p>
              </div>

              <div
                className="inline-flex bg-[#F4F5F8] dark:bg-[#1E222B] rounded-lg p-0.5 shrink-0 self-start"
                role="group"
                aria-label="Modalità grafico e periodo ciclo"
              >
                <button
                  type="button"
                  onClick={() => {
                    setChartMode('cycle');
                    if ((preferences.salaryCycleMode || 'payday') !== 'payday') {
                      void onUpdatePreferences({ ...preferences, salaryCycleMode: 'payday' });
                    }
                  }}
                  className={`min-h-[26px] px-2.5 rounded-md text-[10.5px] font-semibold transition-colors whitespace-nowrap ${
                    chartMode === 'cycle' && (preferences.salaryCycleMode || 'payday') === 'payday'
                      ? 'bg-white dark:bg-[#2E3442] text-[#1F2328] dark:text-[#F1F3F5] shadow-xs'
                      : 'text-[#6E7681] dark:text-[#9AA3AF]'
                  }`}
                >
                  Ciclo Stipendio
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setChartMode('cycle');
                    if ((preferences.salaryCycleMode || 'payday') !== 'calendar') {
                      void onUpdatePreferences({ ...preferences, salaryCycleMode: 'calendar' });
                    }
                  }}
                  className={`min-h-[26px] px-2.5 rounded-md text-[10.5px] font-semibold transition-colors whitespace-nowrap ${
                    chartMode === 'cycle' && (preferences.salaryCycleMode || 'payday') === 'calendar'
                      ? 'bg-white dark:bg-[#2E3442] text-[#1F2328] dark:text-[#F1F3F5] shadow-xs'
                      : 'text-[#6E7681] dark:text-[#9AA3AF]'
                  }`}
                >
                  Ciclo Mese
                </button>
                <button
                  type="button"
                  onClick={() => setChartMode('year')}
                  className={`min-h-[26px] px-2.5 rounded-md text-[10.5px] font-semibold transition-colors whitespace-nowrap ${
                    chartMode === 'year'
                      ? 'bg-white dark:bg-[#2E3442] text-[#1F2328] dark:text-[#F1F3F5] shadow-xs'
                      : 'text-[#6E7681] dark:text-[#9AA3AF]'
                  }`}
                >
                  12 Mesi
                </button>
              </div>
            </div>

            {chartMode === 'cycle' ? (
              <div className="space-y-1">
                <div className="h-[148px] w-full min-w-0">
                  <ResponsiveContainer width="100%" height="100%">
                    <ComposedChart
                      data={budget.cycleTimeline}
                      margin={{ top: 6, right: 6, left: -12, bottom: 0 }}
                    >
                      <defs>
                        <linearGradient id="ecsyCycleAreaFill" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor="#5BD97D" stopOpacity={0.3} />
                          <stop offset="100%" stopColor="#5BD97D" stopOpacity={0.03} />
                        </linearGradient>
                      </defs>
                      <XAxis
                        dataKey="dateISO"
                        ticks={cycleXTicks}
                        tickFormatter={formatDayShortFromISO}
                        axisLine={false}
                        tickLine={false}
                        tick={{ fontSize: 10.5, fill: '#878F9A' }}
                      />
                      <YAxis
                        domain={[cycleMinY, cycleYTicks[cycleYTicks.length - 1] || cycleMaxY || 100]}
                        ticks={cycleYTicks}
                        tickFormatter={hideAmounts ? () => '••' : formatAxisEUR}
                        axisLine={false}
                        tickLine={false}
                        tick={{ fontSize: 10.5, fill: '#878F9A' }}
                      />
                      <Tooltip content={<CycleTooltip hidden={hideAmounts} />} />
                      <ReferenceLine
                        y={0}
                        stroke="#E07A6B"
                        strokeDasharray="4 4"
                        strokeWidth={1.2}
                      />
                      {budget.thirteenthDateInCycle && (
                        <ReferenceLine
                          x={budget.thirteenthDateInCycle}
                          stroke="#5BD97D"
                          strokeDasharray="3 3"
                          strokeWidth={1.2}
                          strokeOpacity={0.8}
                        />
                      )}
                      {budget.fourteenthDateInCycle && (
                        <ReferenceLine
                          x={budget.fourteenthDateInCycle}
                          stroke="#2DD4BF"
                          strokeDasharray="3 3"
                          strokeWidth={1.2}
                          strokeOpacity={0.8}
                        />
                      )}
                      {todayPointISO && (
                        <ReferenceLine
                          x={todayPointISO}
                          stroke="#94A3B8"
                          strokeDasharray="3 3"
                          strokeWidth={1}
                          strokeOpacity={0.7}
                        />
                      )}
                      <Area
                        type="stepAfter"
                        dataKey="balanceAfterFixed"
                        stroke="#5BD97D"
                        strokeWidth={2}
                        fill="url(#ecsyCycleAreaFill)"
                        isAnimationActive={false}
                      />
                      <Line
                        type="monotone"
                        dataKey="dailyLimitGuide"
                        stroke="#67C2EC"
                        strokeWidth={1.8}
                        strokeDasharray="4 4"
                        dot={false}
                        isAnimationActive={false}
                      />
                    </ComposedChart>
                  </ResponsiveContainer>
                </div>

                <div className="flex flex-wrap items-center gap-x-3.5 gap-y-0.5 text-[10.5px] text-[#6E7681] dark:text-[#9AA3AF] tabular-nums">
                  <span className="inline-flex items-center gap-1">
                    <span className="w-2.5 h-0.5 bg-[#5BD97D] rounded-full inline-block" aria-hidden="true" />
                    <span>Dopo spese fisse</span>
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="w-2.5 border-t-2 border-dashed border-[#67C2EC] inline-block" aria-hidden="true" />
                    <span>
                      Al limite {hideAmounts ? MASK_TEXT : formatEUR(budget.dailyMaxBudget)}/g
                    </span>
                  </span>
                  {budget.thirteenthDateInCycle && (
                    <span className="inline-flex items-center gap-1 text-[#3D9A6B] dark:text-[#6EE79A]">
                      <span className="w-2.5 border-t-2 border-dashed border-[#5BD97D] inline-block" aria-hidden="true" />
                      <span>13ª ({formatShortBadgeDate(budget.thirteenthDateInCycle)})</span>
                    </span>
                  )}
                  {budget.fourteenthDateInCycle && (
                    <span className="inline-flex items-center gap-1 text-[#0D9488] dark:text-[#5EEAD4]">
                      <span className="w-2.5 border-t-2 border-dashed border-[#2DD4BF] inline-block" aria-hidden="true" />
                      <span>14ª ({formatShortBadgeDate(budget.fourteenthDateInCycle)})</span>
                    </span>
                  )}
                  <span className="inline-flex items-center gap-1">
                    <span className="w-2.5 border-t-2 border-dashed border-[#E07A6B] inline-block" aria-hidden="true" />
                    <span>Soglia 0 €</span>
                  </span>
                </div>
              </div>
            ) : (
              <div className="space-y-2">
                <div className="h-[165px] w-full min-w-0">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={budget.monthlyProjection}
                      margin={{ top: 6, right: 6, left: -12, bottom: 0 }}
                    >
                      <XAxis
                        dataKey="label"
                        axisLine={false}
                        tickLine={false}
                        tick={{ fontSize: 10.5, fill: '#878F9A' }}
                      />
                      <YAxis
                        axisLine={false}
                        tickLine={false}
                        tick={{ fontSize: 10.5, fill: '#878F9A' }}
                        tickFormatter={hideAmounts ? () => '••' : formatAxisEUR}
                      />
                      <Tooltip
                        cursor={{ fill: 'rgba(148, 163, 184, 0.12)' }}
                        content={<MonthlyBarTooltip hidden={hideAmounts} />}
                      />
                      <ReferenceLine
                        y={budget.monthlySalary}
                        stroke="#64748B"
                        strokeDasharray="4 4"
                        strokeWidth={1.1}
                      />
                      <Bar dataKey="expenses" stackId="s" fill="#475569" radius={[0, 0, 0, 0]} />
                      <Bar dataKey="remaining" stackId="s" fill="#5BD97D" radius={[4, 4, 0, 0]} />
                      <Bar dataKey="deficit" stackId="s" fill="#D65A63" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5 text-[10.5px] text-[#6E7681] dark:text-[#9AA3AF] tabular-nums">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5">
                    <span className="inline-flex items-center gap-1">
                      <span className="w-2 h-2 rounded-full bg-[#475569]" aria-hidden="true" />
                      Spese fisse
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <span className="w-2 h-2 rounded-full bg-[#5BD97D]" aria-hidden="true" />
                      Ti rimane
                    </span>
                    {budget.monthsInRedCount > 0 && (
                      <span className="inline-flex items-center gap-1">
                        <span className="w-2 h-2 rounded-full bg-[#D65A63]" aria-hidden="true" />
                        Sforamento
                      </span>
                    )}
                  </div>
                  <span
                    className={`font-bold ${
                      budget.annualNetSavings < 0
                        ? 'text-[#D65A63]'
                        : 'text-[#3D9A6B] dark:text-[#6EE79A]'
                    }`}
                  >
                    Anno: {displayMoney(budget.annualNetSavings, false)}
                  </span>
                </div>

                <div className="divide-y divide-[#ECEFF4] dark:divide-[#222732]">
                  {visibleMonths.map((m) => {
                    const net = m.totalIncome - m.expenses;
                    return (
                      <div
                        key={m.monthIndex}
                        className="py-1.5 flex items-center justify-between gap-2 text-[11.5px] tabular-nums"
                      >
                        <div className="min-w-0 truncate">
                          <span className="font-display font-bold text-[#1F2328] dark:text-[#F1F3F5]">
                            {m.fullLabel}
                          </span>
                          {m.thirteenth > 0 && !hideAmounts && (
                            <span className="ml-1.5 text-[10px] font-semibold text-[#3D9A6B] dark:text-[#6EE79A]">
                              +13ª
                            </span>
                          )}
                          {m.fourteenth > 0 && !hideAmounts && (
                            <span className="ml-1.5 text-[10px] font-semibold text-[#0D9488] dark:text-[#5EEAD4]">
                              +14ª
                            </span>
                          )}
                          <span className="text-[#878F9A] dark:text-[#7D8590] ml-2">
                            Spese {displayMoney(m.expenses, false)}
                          </span>
                        </div>
                        <div className="text-right shrink-0">
                          <span
                            className={`font-bold ${
                              m.isInRed
                                ? 'text-[#D65A63]'
                                : 'text-[#3D9A6B] dark:text-[#6EE79A]'
                            }`}
                          >
                            {m.isInRed
                              ? `In rosso ${displayMoney(net, false)}`
                              : displayMoney(net, false)}
                          </span>
                          <span className="text-[10.5px] text-[#878F9A] dark:text-[#7D8590] ml-1.5">
                            max {displayMoney(m.dailyMax, false)}/g
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>

                <button
                  type="button"
                  onClick={() => setShowAllMonths((prev) => !prev)}
                  className="w-full min-h-[32px] rounded-xl bg-[#F4F5F8] dark:bg-[#1E222B] text-[11px] font-semibold text-[#1F2328] dark:text-[#F1F3F5]"
                >
                  {showAllMonths ? 'Mostra primi 6 mesi' : 'Mostra tutti i 12 mesi'}
                </button>
              </div>
            )}
          </div>

          {/* Collapsible Accordion: Le tue uscite in questo ciclo (with category colors & brand logos!) */}
          <div className="pt-2 border-t border-[#ECEFF4] dark:border-[#222732]">
            <button
              type="button"
              onClick={() => setExpensesExpanded((prev) => !prev)}
              aria-expanded={expensesExpanded}
              className="w-full flex items-center justify-between gap-2 py-0.5 text-left"
            >
              <span className="font-display font-bold text-xs text-[#1F2328] dark:text-[#F1F3F5]">
                Le tue uscite in questo ciclo ({budget.cycleItems.length})
              </span>
              <ChevronDown
                className={`w-4 h-4 text-[#878F9A] transition-transform duration-200 ${
                  expensesExpanded ? 'rotate-180' : ''
                }`}
                aria-hidden="true"
              />
            </button>

            {expensesExpanded && (
              <div className="mt-1.5 divide-y divide-[#ECEFF4] dark:divide-[#222732]">
                {budget.cycleItems.length === 0 ? (
                  <p className="text-xs text-[#6E7681] dark:text-[#9AA3AF] py-1.5">
                    Nessuna uscita prevista in questo ciclo.
                  </p>
                ) : (
                  [...budget.cycleItems]
                    .sort((a, b) => {
                      if (a.isPaid !== b.isPaid) return a.isPaid ? 1 : -1;
                      return a.occurrenceDate.localeCompare(b.occurrenceDate);
                    })
                    .map((item, idx) => {
                      const bgColor =
                        item.expense.color || getCategoryColor(item.expense.category);
                      const paidTitleClass = item.isPaid
                        ? 'text-[#3D9A6B] dark:text-[#6EE79A]'
                        : 'text-[#1F2328] dark:text-[#F1F3F5]';
                      const paidSubClass = item.isPaid
                        ? 'text-[#3D9A6B]/80 dark:text-[#6EE79A]/80'
                        : 'text-[#6E7681] dark:text-[#9AA3AF]';
                      return (
                        <div
                          key={`${item.expense.id}-${item.occurrenceDate}-${idx}`}
                          className="py-2 flex items-center gap-2.5"
                        >
                          <div
                            style={{ backgroundColor: bgColor }}
                            className="w-8 h-8 rounded-[10px] shrink-0 overflow-hidden flex items-center justify-center"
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

                          <div className="min-w-0 flex-1">
                            <div className={`text-xs font-semibold leading-tight truncate ${paidTitleClass}`}>
                              {item.expense.name}
                            </div>
                            <div className={`text-[11px] truncate tabular-nums mt-0.5 ${paidSubClass}`}>
                              {formatShortDateIT(item.occurrenceDate)}
                              {' · '}
                              {item.isPaid ? 'Pagata' : 'Da pagare'}
                              {item.isShared ? ' · Tua quota' : ''}
                              {item.cardBreakdown &&
                              !item.cardBreakdown.hasExplicitAmount &&
                              item.cardBreakdown.rawAmount === 0
                                ? ` · Estratto non inserito · Ciclo ${item.cardBreakdown.cycle.label}`
                                : item.cardBreakdown &&
                                    item.cardBreakdown.linkedFixedTotal > 0 &&
                                    !hideAmounts
                                  ? ` · Estratto ${formatEUR(item.cardBreakdown.rawAmount, false)} - Fisse ${formatEUR(item.cardBreakdown.linkedFixedTotal, false)} · Solo extra`
                                  : item.cardBreakdown
                                    ? ` · Solo extra · Ciclo ${item.cardBreakdown.cycle.label}`
                                    : item.linkedCardName
                                      ? ` · su ${item.linkedCardName}`
                                      : ''}
                              {scopeMode === 'all' && item.workspaceName
                                ? ` · ${item.workspaceName}`
                                : ''}
                            </div>
                          </div>

                          <span className={`font-display font-bold text-xs tabular-nums shrink-0 ${paidTitleClass}`}>
                            {hideAmounts ? MASK_TEXT : `-${formatEUR(item.myAmount)}`}
                          </span>
                        </div>
                      );
                    })
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
};
