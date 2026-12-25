import { CATEGORY_MAP, FREQUENCY_META, isExpenseAutoPay } from '../data/catalog';
import {
  CategoryBreakdownItem,
  Expense,
  ExpenseCategory,
  ExpenseFrequency,
  ExpensePayer,
  MonthlyCashflowPoint,
  PeriodSummary,
  PersonEntry,
  UserPreferences,
} from '../types/expense';

export const PERSON_PALETTE = [
  '#3B82C4',
  '#C85F92',
  '#3D9A6B',
  '#E88B38',
  '#7C65B8',
  '#1F9EA8',
  '#E05263',
  '#475569',
] as const;

export const PAYER_COLORS = {
  person1: PERSON_PALETTE[0],
  person2: PERSON_PALETTE[1],
  shared: '#8A94A6',
} as const;

export function getPeopleList(prefs?: Partial<UserPreferences>): PersonEntry[] {
  if (Array.isArray(prefs?.people) && prefs.people.length > 0) {
    return prefs.people.map((p, idx) => ({
      id: p.id || `person${idx + 1}`,
      name: p.name?.trim() || `Persona ${idx + 1}`,
      color: p.color || PERSON_PALETTE[idx % PERSON_PALETTE.length],
    }));
  }
  const p1 = prefs?.person1Name?.trim() || 'Persona 1';
  const p2 = prefs?.person2Name?.trim() || 'Persona 2';
  return [
    { id: 'person1', name: p1, color: PERSON_PALETTE[0] },
    { id: 'person2', name: p2, color: PERSON_PALETTE[1] },
  ];
}

export function getEffectivePayer(
  expense: Pick<Expense, 'paidBy'>,
  people?: PersonEntry[]
): ExpensePayer {
  const raw = expense.paidBy;
  if (raw === 'shared') return 'shared';
  if (people && people.length > 0) {
    if (raw && people.some((p) => p.id === raw)) return raw;
    return people[0].id;
  }
  return raw && raw.length > 0 ? raw : 'person1';
}

const MONTHS_SHORT_IT = [
  'Gen',
  'Feb',
  'Mar',
  'Apr',
  'Mag',
  'Giu',
  'Lug',
  'Ago',
  'Set',
  'Ott',
  'Nov',
  'Dic',
];

const MONTHS_FULL_IT = [
  'Gennaio',
  'Febbraio',
  'Marzo',
  'Aprile',
  'Maggio',
  'Giugno',
  'Luglio',
  'Agosto',
  'Settembre',
  'Ottobre',
  'Novembre',
  'Dicembre',
];

function pad(n: number): string {
  return String(n).padStart(2, '0');
}

export function todayISO(): string {
  const now = new Date();
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

export function parseISODate(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1, 12, 0, 0, 0);
}

export function formatISODate(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function formatEUR(amount: number, showDecimals = true): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  const sign = safe < 0 ? '-' : '';
  const abs = Math.abs(safe);
  const fixed = showDecimals ? abs.toFixed(2) : String(Math.round(abs));
  const [intPart, decPart] = fixed.split('.');
  const groupedInt = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return decPart !== undefined
    ? `${sign}${groupedInt},${decPart} €`
    : `${sign}${groupedInt} €`;
}

export function formatDateIT(iso: string): string {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return '—';
  const d = parseISODate(iso);
  return `${d.getDate()} ${MONTHS_SHORT_IT[d.getMonth()]} ${d.getFullYear()}`;
}

export function formatShortDateIT(iso: string): string {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return '—';
  const d = parseISODate(iso);
  return `${d.getDate()} ${MONTHS_SHORT_IT[d.getMonth()]}`;
}

export function getMonthLabel(monthIndex: number): string {
  return MONTHS_FULL_IT[monthIndex] || '';
}

export function getDaysUntil(iso: string): number {
  const today = parseISODate(todayISO());
  const target = parseISODate(iso);
  const diffMs = target.getTime() - today.getTime();
  return Math.round(diffMs / 86_400_000);
}

export const MARK_PAID_WINDOW_DAYS = 30;

export function canMarkExpensePaid(dueDateISO: string): boolean {
  if (!dueDateISO || !/^\d{4}-\d{2}-\d{2}$/.test(dueDateISO)) return false;
  return getDaysUntil(dueDateISO) <= MARK_PAID_WINDOW_DAYS;
}

export function getRelativeDueLabel(iso: string): string {
  const days = getDaysUntil(iso);
  if (days < -1) return `Scaduta da ${Math.abs(days)} gg`;
  if (days === -1) return 'Scaduta ieri';
  if (days === 0) return 'Scade oggi';
  if (days === 1) return 'Scade domani';
  if (days <= 30) return `Tra ${days} gg`;
  const months = Math.round(days / 30);
  return months === 1 ? 'Tra 1 mese' : `Tra ${months} mesi`;
}

export function getSortedCustomDates(expense: Pick<Expense, 'customDates' | 'nextDueDate'>): string[] {
  const raw = Array.isArray(expense.customDates) ? expense.customDates : [];
  const clean = raw
    .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d))
    .sort();
  if (clean.length > 0) return Array.from(new Set(clean));
  return expense.nextDueDate && /^\d{4}-\d{2}-\d{2}$/.test(expense.nextDueDate)
    ? [expense.nextDueDate]
    : [];
}

function getRecurringCustomScheduleForYear(baseDates: string[], year: number): string[] {
  const uniqueMonthDays = Array.from(
    new Set(baseDates.map((d) => d.slice(5, 10)))
  ).sort();
  return uniqueMonthDays.map((mmdd) => `${year}-${mmdd}`);
}

export function addMonthsSafe(iso: string, months: number): string {
  const base = parseISODate(iso);
  const targetDay = base.getDate();
  const targetDate = new Date(base.getFullYear(), base.getMonth() + months, 1, 12, 0, 0, 0);
  const daysInMonth = new Date(
    targetDate.getFullYear(),
    targetDate.getMonth() + 1,
    0
  ).getDate();
  targetDate.setDate(Math.min(targetDay, daysInMonth));
  return formatISODate(targetDate);
}

export function advanceDueDate(
  iso: string,
  frequency: ExpenseFrequency,
  customDates?: string[]
): string {
  if (frequency === 'one_time') {
    return iso;
  }
  if (frequency === 'custom_dates') {
    const baseDates = getSortedCustomDates({ customDates, nextDueDate: iso });
    if (baseDates.length === 0) return addMonthsSafe(iso, 12);
    const currentYear = parseISODate(iso).getFullYear();
    const candidates = [
      ...getRecurringCustomScheduleForYear(baseDates, currentYear),
      ...getRecurringCustomScheduleForYear(baseDates, currentYear + 1),
      ...getRecurringCustomScheduleForYear(baseDates, currentYear + 2),
    ].sort();
    const next = candidates.find((d) => d > iso);
    return next || addMonthsSafe(iso, 12);
  }
  const step = FREQUENCY_META[frequency].months;
  return addMonthsSafe(iso, step);
}

export function previousDueDate(
  iso: string,
  frequency: ExpenseFrequency,
  customDates?: string[]
): string {
  if (frequency === 'one_time') {
    return iso;
  }
  if (frequency === 'custom_dates') {
    const baseDates = getSortedCustomDates({ customDates, nextDueDate: iso });
    if (baseDates.length === 0) return addMonthsSafe(iso, -12);
    const currentYear = parseISODate(iso).getFullYear();
    const candidates = [
      ...getRecurringCustomScheduleForYear(baseDates, currentYear - 2),
      ...getRecurringCustomScheduleForYear(baseDates, currentYear - 1),
      ...getRecurringCustomScheduleForYear(baseDates, currentYear),
    ].sort();
    for (let i = candidates.length - 1; i >= 0; i -= 1) {
      if (candidates[i] < iso) return candidates[i];
    }
    return addMonthsSafe(iso, -12);
  }
  const step = FREQUENCY_META[frequency].months;
  return addMonthsSafe(iso, -step);
}

/* ===========================
 * Variable Credit Cards & Billing Cycles
 * =========================== */

export interface CreditCardCycleWindow {
  mode: 'calendar' | 'custom';
  startDay: number;
  endDay: number;
  startISO: string;
  endISO: string;
  label: string;
}

export interface LinkedFixedExpenseItem {
  expense: Expense;
  occurrenceDate: string;
  amount: number;
  fullAmount?: number;
  ratio?: number;
}

export interface CardStatementBreakdown {
  cardId: string;
  monthKey: string;
  cycle: CreditCardCycleWindow;
  rawAmount: number;
  linkedFixedTotal: number;
  netVariableAmount: number;
  linkedItems: LinkedFixedExpenseItem[];
  isOverCovered: boolean;
  hasExplicitAmount: boolean;
}

export function isCreditCardExpense(expense: Pick<Expense, 'isCreditCard'>): boolean {
  return Boolean(expense.isCreditCard);
}

export function isDebitCard(expense: Pick<Expense, 'isCreditCard' | 'cardType'>): boolean {
  return Boolean(expense.isCreditCard && expense.cardType === 'debit');
}

/**
 * Returns the fraction (0..1] of a linked fixed expense charged to `card`.
 * - Explicit override in private `card.linkedExpenseRatios[expense.id]` always wins.
 * - For shared (50/50) expenses without explicit override, defaults to `1 / people.length`
 *   (or `0.5` when `people` is omitted so half stays on this card and half on another card/method).
 * - Otherwise `1` (full amount).
 */
export function getCardLinkedExpenseRatio(
  expense: Pick<Expense, 'id' | 'paidBy'>,
  card: Pick<Expense, 'linkedExpenseRatios'>,
  people?: PersonEntry[]
): number {
  const explicit = card.linkedExpenseRatios?.[expense.id];
  if (typeof explicit === 'number' && Number.isFinite(explicit) && explicit > 0) {
    return Math.min(1, Math.max(0.01, explicit));
  }
  if (expense.paidBy === 'shared') {
    const count = people && people.length > 1 ? people.length : 2;
    return 1 / count;
  }
  return 1;
}

/**
 * Checks whether `expense` is linked to `card`.
 * Supports private per-user `card.linkedExpenseIds` (multi-user safe, never leaks into groups)
 * as well as legacy `expense.linkedCardId === card.id`.
 */
export function isExpenseLinkedToCard(
  expense: Pick<Expense, 'id' | 'linkedCardId'>,
  card: Pick<Expense, 'id' | 'linkedExpenseIds'>
): boolean {
  if (Array.isArray(card.linkedExpenseIds) && card.linkedExpenseIds.includes(expense.id)) {
    return true;
  }
  return expense.linkedCardId === card.id;
}

/**
 * Finds the credit/debit card (from the given list) that covers `expense`, preferring
 * private per-user `linkedExpenseIds` links before legacy `expense.linkedCardId`.
 */
export function findLinkedCardForExpense(
  expense: Pick<Expense, 'id' | 'linkedCardId'>,
  cards: Expense[]
): Expense | undefined {
  const byPrivate = cards.find(
    (c) =>
      isCreditCardExpense(c) &&
      Array.isArray(c.linkedExpenseIds) &&
      c.linkedExpenseIds.includes(expense.id)
  );
  if (byPrivate) return byPrivate;
  if (expense.linkedCardId) {
    return cards.find((c) => isCreditCardExpense(c) && c.id === expense.linkedCardId);
  }
  return undefined;
}

/**
 * Finds ALL cards (from the given list) that link `expense` (supports splitting a 50/50 expense across 2 cards).
 */
export function findAllLinkedCardsForExpense(
  expense: Pick<Expense, 'id' | 'linkedCardId'>,
  cards: Expense[]
): Expense[] {
  const matched = cards.filter(
    (c) => isCreditCardExpense(c) && isExpenseLinkedToCard(expense, c)
  );
  return matched;
}

export function getCardMonthKey(dueDateISO: string): string {
  return /^\d{4}-\d{2}/.test(dueDateISO) ? dueDateISO.slice(0, 7) : todayISO().slice(0, 7);
}

export function getCardDueDateInMonth(
  card: Pick<Expense, 'nextDueDate'>,
  year: number,
  monthIndex: number
): string {
  const baseDay = /^\d{4}-\d{2}-\d{2}$/.test(card.nextDueDate)
    ? parseISODate(card.nextDueDate).getDate()
    : 15;
  const maxDay = new Date(year, monthIndex + 1, 0).getDate();
  return formatISODate(new Date(year, monthIndex, Math.min(baseDay, maxDay), 12, 0, 0, 0));
}

function clampDateInMonth(year: number, monthIndex: number, targetDay: number): Date {
  const base = new Date(year, monthIndex, 1, 12, 0, 0, 0);
  const daysInMonth = new Date(base.getFullYear(), base.getMonth() + 1, 0).getDate();
  const safeDay = Math.min(daysInMonth, Math.max(1, Math.round(targetDay)));
  base.setDate(safeDay);
  return base;
}

/**
 * Returns the billing cycle window [startISO, endISO] (inclusive) whose closing date
 * precedes the card statement settlement date `dueDateISO`.
 * - 'calendar' (1–31): previous full calendar month (e.g. due 15 Jan -> 1 Dec – 31 Dec).
 * - 'custom' (startDay–endDay, e.g. 20–19): latest closed cycle before dueDateISO
 *   (e.g. due 25 Jan -> 20 Dec – 19 Jan; due 15 Feb -> 20 Dec – 19 Jan; due 15 Jan -> 20 Nov – 19 Dic).
 */
export function getCreditCardCycleWindow(
  card: Pick<
    Expense,
    | 'isCreditCard'
    | 'cardType'
    | 'billingCycleMode'
    | 'billingCycleStartDay'
    | 'billingCycleEndDay'
    | 'billingCycleMonthOffset'
  >,
  dueDateISO: string
): CreditCardCycleWindow {
  const baseDueISO = /^\d{4}-\d{2}-\d{2}$/.test(dueDateISO) ? dueDateISO : todayISO();
  // Debit cards debit directly within the same calendar month (no deferred billing cycle)
  if (isDebitCard(card)) {
    const due = parseISODate(baseDueISO);
    const startObj = clampDateInMonth(due.getFullYear(), due.getMonth(), 1);
    const endObj = clampDateInMonth(due.getFullYear(), due.getMonth(), 31);
    const startISO = formatISODate(startObj);
    const endISO = formatISODate(endObj);
    return {
      mode: 'calendar',
      startDay: 1,
      endDay: 31,
      startISO,
      endISO,
      label: `${formatShortDateIT(startISO)} – ${formatShortDateIT(endISO)}`,
    };
  }
  const rawOffset = Math.round(Number(card.billingCycleMonthOffset ?? 0));
  const monthOffset = Number.isFinite(rawOffset) ? Math.min(1, Math.max(-6, rawOffset)) : 0;
  const dueISO = monthOffset !== 0 ? addMonthsSafe(baseDueISO, monthOffset) : baseDueISO;
  const due = parseISODate(dueISO);
  const y = due.getFullYear();
  const m = due.getMonth();

  if (card.billingCycleMode === 'custom') {
    const startDay = Math.min(31, Math.max(1, Math.round(card.billingCycleStartDay ?? 20)));
    const endDay = Math.min(31, Math.max(1, Math.round(card.billingCycleEndDay ?? 19)));

    let startObj: Date;
    let endObj: Date;

    if (endDay >= startDay) {
      const candidateEnd = clampDateInMonth(y, m, endDay);
      if (formatISODate(candidateEnd) < dueISO) {
        startObj = clampDateInMonth(y, m, startDay);
        endObj = candidateEnd;
      } else {
        startObj = clampDateInMonth(y, m - 1, startDay);
        endObj = clampDateInMonth(y, m - 1, endDay);
      }
    } else {
      const candidateEnd = clampDateInMonth(y, m, endDay);
      if (formatISODate(candidateEnd) < dueISO) {
        startObj = clampDateInMonth(y, m - 1, startDay);
        endObj = candidateEnd;
      } else {
        startObj = clampDateInMonth(y, m - 2, startDay);
        endObj = clampDateInMonth(y, m - 1, endDay);
      }
    }

    const startISO = formatISODate(startObj);
    const endISO = formatISODate(endObj);
    return {
      mode: 'custom',
      startDay,
      endDay,
      startISO,
      endISO,
      label: `${formatShortDateIT(startISO)} – ${formatShortDateIT(endISO)}`,
    };
  }

  // Default calendar cycle (1–31): full previous month
  const startObj = clampDateInMonth(y, m - 1, 1);
  const endObj = clampDateInMonth(y, m - 1, 31);
  const startISO = formatISODate(startObj);
  const endISO = formatISODate(endObj);
  return {
    mode: 'calendar',
    startDay: 1,
    endDay: 31,
    startISO,
    endISO,
    label: `${formatShortDateIT(startISO)} – ${formatShortDateIT(endISO)}`,
  };
}

export function getBillingCycleRuleLabel(
  card: Pick<
    Expense,
    'billingCycleMode' | 'billingCycleStartDay' | 'billingCycleEndDay' | 'billingCycleMonthOffset'
  >
): string {
  const base =
    card.billingCycleMode === 'custom'
      ? `${Math.min(31, Math.max(1, Math.round(card.billingCycleStartDay ?? 20)))}–${Math.min(31, Math.max(1, Math.round(card.billingCycleEndDay ?? 19)))}`
      : '1–31';
  const rawOffset = Math.round(Number(card.billingCycleMonthOffset ?? 0));
  const offset = Number.isFinite(rawOffset) ? Math.min(1, Math.max(-6, rawOffset)) : 0;
  if (offset === 0) return base;
  if (offset === 1) return `${base} · +1m`;
  return `${base} · ${offset}m`;
}

export type CardStatementStatusId =
  | 'in_progress'
  | 'closed'
  | 'debited'
  | 'upcoming'
  | 'direct_debit';

export interface CardStatementStatus {
  id: CardStatementStatusId;
  label: string;
}

export interface OverlappingCardStatement {
  dueDateISO: string;
  monthKey: string;
  breakdown: CardStatementBreakdown;
  status: CardStatementStatus;
  isDebitInSelectedMonth: boolean;
}

export function isCrossMonthBillingCycle(
  card: Pick<
    Expense,
    'isCreditCard' | 'cardType' | 'billingCycleMode' | 'billingCycleStartDay' | 'billingCycleEndDay'
  >
): boolean {
  if (isDebitCard(card)) return false;
  if (card.billingCycleMode !== 'custom') return false;
  const startDay = Math.min(31, Math.max(1, Math.round(card.billingCycleStartDay ?? 20)));
  const endDay = Math.min(31, Math.max(1, Math.round(card.billingCycleEndDay ?? 19)));
  return startDay > endDay;
}

export function getCardStatementStatus(
  dueDateISO: string,
  cycle: Pick<CreditCardCycleWindow, 'startISO' | 'endISO'>,
  today = todayISO(),
  card?: Pick<Expense, 'isCreditCard' | 'cardType'>
): CardStatementStatus {
  if (card && isDebitCard(card)) {
    return { id: 'direct_debit', label: 'Addebito diretto' };
  }
  if (today >= dueDateISO) {
    return { id: 'debited', label: 'Addebitato' };
  }
  if (today > cycle.endISO) {
    return { id: 'closed', label: 'Chiuso' };
  }
  if (today >= cycle.startISO && today <= cycle.endISO) {
    return { id: 'in_progress', label: 'In corso' };
  }
  return { id: 'upcoming', label: 'Prossimo' };
}

/**
 * Returns the credit card statement(s) whose billing cycle overlaps the selected
 * **expense month** (`year`, `monthIndex`), automatically resolving each statement's
 * debit date (respecting `billingCycleMonthOffset` for deferred/business cards).
 * - Standard calendar cycle (1–31, offset 0): for Dec 2026 returns 1 Dic–31 Dic (debit 15 Gen 2027).
 * - Deferred business cycle (1–31, offset -1): for Dec 2026 returns 1 Dic–31 Dic (debit 15 Feb 2027).
 * - Cross-month cycle (e.g. Amex 20–19): for Dec 2026 returns BOTH overlapping statements
 *   (20 Nov–19 Dic debit 29 Dic, and 20 Dic–19 Gen debit 29 Gen 2027).
 */
export function getOverlappingCardStatements(
  card: Expense,
  year: number,
  monthIndex: number,
  allExpenses: Expense[],
  today = todayISO(),
  people?: PersonEntry[]
): OverlappingCardStatement[] {
  const selectedMonthKey = `${year}-${pad(monthIndex + 1)}`;

  // Debit cards always debit directly inside the selected expense month
  if (isDebitCard(card)) {
    const debitDue = card.nextDueDate.startsWith(selectedMonthKey)
      ? card.nextDueDate
      : getCardDueDateInMonth(card, year, monthIndex);
    const breakdown = getCardStatementBreakdown(card, debitDue, allExpenses, people);
    return [
      {
        dueDateISO: debitDue,
        monthKey: selectedMonthKey,
        breakdown,
        status: getCardStatementStatus(debitDue, breakdown.cycle, today, card),
        isDebitInSelectedMonth: true,
      },
    ];
  }

  const monthStartISO = `${year}-${pad(monthIndex + 1)}-01`;
  const lastDay = new Date(year, monthIndex + 1, 0).getDate();
  const monthEndISO = `${year}-${pad(monthIndex + 1)}-${pad(lastDay)}`;

  const seenDue = new Set<string>();
  const matches: OverlappingCardStatement[] = [];

  for (let delta = -1; delta <= 8; delta += 1) {
    const probe = new Date(year, monthIndex + delta, 1, 12, 0, 0, 0);
    const dueDateISO = getCardDueDateInMonth(card, probe.getFullYear(), probe.getMonth());
    if (seenDue.has(dueDateISO)) continue;
    seenDue.add(dueDateISO);

    const cycle = getCreditCardCycleWindow(card, dueDateISO);
    if (cycle.startISO <= monthEndISO && cycle.endISO >= monthStartISO) {
      const monthKey = getCardMonthKey(dueDateISO);
      const breakdown = getCardStatementBreakdown(card, dueDateISO, allExpenses, people);
      matches.push({
        dueDateISO,
        monthKey,
        breakdown,
        status: getCardStatementStatus(dueDateISO, breakdown.cycle, today, card),
        isDebitInSelectedMonth: monthKey === selectedMonthKey,
      });
    }
  }

  if (matches.length === 0) {
    const dueDateISO = getCardDueDateInMonth(card, year, monthIndex);
    const monthKey = getCardMonthKey(dueDateISO);
    const breakdown = getCardStatementBreakdown(card, dueDateISO, allExpenses, people);
    return [
      {
        dueDateISO,
        monthKey,
        breakdown,
        status: getCardStatementStatus(dueDateISO, breakdown.cycle, today, card),
        isDebitInSelectedMonth: monthKey === selectedMonthKey,
      },
    ];
  }

  return matches.sort((a, b) => a.dueDateISO.localeCompare(b.dueDateISO));
}

export function getDefaultCardStatementIndex(statements: OverlappingCardStatement[]): number {
  const inProgressIdx = statements.findIndex((s) => s.status.id === 'in_progress');
  if (inProgressIdx >= 0) return inProgressIdx;
  const closedIdx = statements.findIndex((s) => s.status.id === 'closed');
  if (closedIdx >= 0) return closedIdx;
  return 0;
}

/**
 * Resolves the exact credit/debit card statement (debit date + monthKey + billing cycle)
 * that contains a single purchase made on `purchaseDateISO`.
 */
export function resolveCardStatementDueForPurchaseDate(
  card: Pick<
    Expense,
    | 'isCreditCard'
    | 'cardType'
    | 'nextDueDate'
    | 'billingCycleMode'
    | 'billingCycleStartDay'
    | 'billingCycleEndDay'
    | 'billingCycleMonthOffset'
  >,
  purchaseDateISO: string
): { dueDateISO: string; monthKey: string; cycle: CreditCardCycleWindow } | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(purchaseDateISO)) return null;
  if (isDebitCard(card)) {
    return {
      dueDateISO: purchaseDateISO,
      monthKey: getCardMonthKey(purchaseDateISO),
      cycle: getCreditCardCycleWindow(card, purchaseDateISO),
    };
  }
  const purchase = parseISODate(purchaseDateISO);
  const py = purchase.getFullYear();
  const pm = purchase.getMonth();

  for (let delta = -1; delta <= 8; delta += 1) {
    const probe = new Date(py, pm + delta, 1, 12, 0, 0, 0);
    const dueDateISO = getCardDueDateInMonth(card, probe.getFullYear(), probe.getMonth());
    const cycle = getCreditCardCycleWindow(card, dueDateISO);
    if (purchaseDateISO >= cycle.startISO && purchaseDateISO <= cycle.endISO) {
      return {
        dueDateISO,
        monthKey: getCardMonthKey(dueDateISO),
        cycle,
      };
    }
  }
  return null;
}

export function hasExplicitCardStatement(card: Expense, dueDateISO: string): boolean {
  const monthKey = getCardMonthKey(dueDateISO);
  if (!card.monthlyAmounts) return false;
  if (!Object.prototype.hasOwnProperty.call(card.monthlyAmounts, monthKey)) return false;
  const val = Number(card.monthlyAmounts[monthKey]);
  return Number.isFinite(val) && val >= 0;
}

export function getRawCardStatementAmount(card: Expense, dueDateISO: string): number {
  const monthKey = getCardMonthKey(dueDateISO);
  if (card.monthlyAmounts && Object.keys(card.monthlyAmounts).length > 0) {
    if (Object.prototype.hasOwnProperty.call(card.monthlyAmounts, monthKey)) {
      const val = Number(card.monthlyAmounts[monthKey]);
      if (Number.isFinite(val) && val >= 0) {
        return Number(val.toFixed(2));
      }
    }
    // Never leak another month's statement or stale card.amount into unedited debit months
    return 0;
  }
  return Math.max(0, Number(card.amount) || 0);
}

export function getCardStatementBreakdown(
  card: Expense,
  dueDateISO: string,
  allExpenses: Expense[],
  people?: PersonEntry[]
): CardStatementBreakdown {
  const monthKey = getCardMonthKey(dueDateISO);
  const cycle = getCreditCardCycleWindow(card, dueDateISO);
  const hasExplicitAmount = hasExplicitCardStatement(card, dueDateISO);
  const rawAmount = getRawCardStatementAmount(card, dueDateISO);

  const startYear = parseISODate(cycle.startISO).getFullYear();
  const endYear = parseISODate(cycle.endISO).getFullYear();
  const yearsToCheck = startYear === endYear ? [startYear] : [startYear, endYear];

  const linkedItems: LinkedFixedExpenseItem[] = [];
  let linkedFixedTotal = 0;

  for (const exp of allExpenses) {
    if (!exp.active) continue;
    if (exp.id === card.id) continue;
    if (isCreditCardExpense(exp)) continue;
    if (!isExpenseLinkedToCard(exp, card)) continue;

    const ratio = getCardLinkedExpenseRatio(exp, card, people);
    const effectiveLinkedAmt = Number((exp.amount * ratio).toFixed(2));

    for (const yr of yearsToCheck) {
      const occs = getOccurrencesInYear(exp, yr);
      for (const occ of occs) {
        if (occ >= cycle.startISO && occ <= cycle.endISO) {
          linkedFixedTotal += effectiveLinkedAmt;
          linkedItems.push({
            expense: exp,
            occurrenceDate: occ,
            amount: effectiveLinkedAmt,
            fullAmount: exp.amount,
            ratio,
          });
        }
      }
    }
  }

  linkedItems.sort((a, b) => a.occurrenceDate.localeCompare(b.occurrenceDate));
  const cleanLinkedTotal = Number(linkedFixedTotal.toFixed(2));
  const netVariableAmount = Number(Math.max(0, rawAmount - cleanLinkedTotal).toFixed(2));

  return {
    cardId: card.id,
    monthKey,
    cycle,
    rawAmount,
    linkedFixedTotal: cleanLinkedTotal,
    netVariableAmount,
    linkedItems,
    isOverCovered: cleanLinkedTotal > rawAmount,
    hasExplicitAmount,
  };
}

/**
 * Returns the effective cash amount scaled on `occurrenceDate`.
 * - Fixed expenses always keep their full original amount on their original date.
 * - Credit card variable statements automatically subtract linked fixed expenses
 *   from the card's corresponding billing cycle (never double-counting).
 */
export function getEffectiveOccurrenceAmount(
  expense: Expense,
  occurrenceDate: string,
  allExpenses?: Expense[]
): number {
  if (!isCreditCardExpense(expense)) {
    return expense.amount;
  }
  if (!allExpenses || allExpenses.length === 0) {
    return getRawCardStatementAmount(expense, occurrenceDate);
  }
  return getCardStatementBreakdown(expense, occurrenceDate, allExpenses).netVariableAmount;
}

export function toMonthlyEquivalent(expense: Expense, allExpenses?: Expense[]): number {
  if (isCreditCardExpense(expense) && allExpenses) {
    return toAnnualEquivalent(expense, allExpenses) / 12;
  }
  if (expense.frequency === 'one_time') {
    return 0;
  }
  if (expense.frequency === 'custom_dates') {
    const count = getSortedCustomDates(expense).length;
    return (expense.amount * Math.max(count, 1)) / 12;
  }
  const months = FREQUENCY_META[expense.frequency].months;
  return expense.amount / months;
}

export function toAnnualEquivalent(expense: Expense, allExpenses?: Expense[]): number {
  if (isCreditCardExpense(expense) && allExpenses) {
    const year = new Date().getFullYear();
    const occs = getOccurrencesInYear(expense, year);
    const total = occs.reduce(
      (sum, occ) => sum + getEffectiveOccurrenceAmount(expense, occ, allExpenses),
      0
    );
    return Number(total.toFixed(2));
  }
  if (expense.frequency === 'one_time') {
    return expense.amount;
  }
  if (expense.frequency === 'custom_dates') {
    const count = getSortedCustomDates(expense).length;
    return expense.amount * Math.max(count, 1);
  }
  const months = FREQUENCY_META[expense.frequency].months;
  return expense.amount * (12 / months);
}

/**
 * Generates all occurrence ISO dates for an expense falling inside the given calendar year.
 */
function getOccurrencesInYear(expense: Expense, year: number): string[] {
  if (expense.frequency === 'one_time') {
    return expense.nextDueDate && expense.nextDueDate.startsWith(`${year}-`)
      ? [expense.nextDueDate]
      : [];
  }
  if (expense.frequency === 'custom_dates') {
    const baseDates = getSortedCustomDates(expense);
    if (baseDates.length === 0) return [];
    const exactInYear = baseDates.filter((d) => d.startsWith(`${year}-`));
    if (exactInYear.length > 0) return exactInYear;
    return getRecurringCustomScheduleForYear(baseDates, year);
  }

  const step = FREQUENCY_META[expense.frequency].months;
  const anchor = parseISODate(expense.nextDueDate);
  const anchorMonthIndex = anchor.getFullYear() * 12 + anchor.getMonth();
  const targetDay = anchor.getDate();
  const dates: string[] = [];

  for (let m = 0; m < 12; m += 1) {
    const monthIndex = year * 12 + m;
    const diff = monthIndex - anchorMonthIndex;
    if (((diff % step) + step) % step === 0) {
      const daysInMonth = new Date(year, m + 1, 0).getDate();
      const d = new Date(year, m, Math.min(targetDay, daysInMonth), 12, 0, 0, 0);
      dates.push(formatISODate(d));
    }
  }
  return dates;
}

export function isOccurrencePaid(
  expense: Expense,
  occurrenceDate: string,
  today = todayISO()
): boolean {
  if (isExpenseAutoPay(expense) && occurrenceDate <= today) {
    return true;
  }
  if (expense.lastPaidDate && occurrenceDate <= expense.lastPaidDate) {
    return true;
  }
  return occurrenceDate < expense.nextDueDate;
}

export function isOneTimePaid(expense: Expense, today = todayISO()): boolean {
  return (
    expense.frequency === 'one_time' &&
    isOccurrencePaid(expense, expense.nextDueDate, today)
  );
}

/**
 * For automatic payments (cards, SDD, PayPal, Satispay when autoPay is active),
 * any past/today occurrence is considered automatically settled and rolls forward
 * to the next future due date.
 */
export function getEffectiveNextDueDate(expense: Expense, today = todayISO()): string {
  if (expense.frequency === 'one_time') {
    return expense.nextDueDate;
  }
  if (!isExpenseAutoPay(expense)) {
    return expense.nextDueDate;
  }

  let candidate = expense.nextDueDate;
  if (expense.frequency === 'custom_dates') {
    const baseDates = getSortedCustomDates(expense);
    if (baseDates.length === 0) return candidate;
    const currentYear = parseISODate(today).getFullYear();
    const candidates = [
      ...getRecurringCustomScheduleForYear(baseDates, currentYear),
      ...getRecurringCustomScheduleForYear(baseDates, currentYear + 1),
      ...getRecurringCustomScheduleForYear(baseDates, currentYear + 2),
    ].sort();
    const nextFuture = candidates.find((d) => d > today && (!expense.lastPaidDate || d > expense.lastPaidDate));
    return nextFuture || candidate;
  }

  let guard = 0;
  while (candidate <= today && guard < 120) {
    candidate = advanceDueDate(candidate, expense.frequency, expense.customDates);
    guard += 1;
  }
  return candidate;
}

export function calculatePeriodSummary(
  expenses: Expense[],
  period: 'month' | 'year',
  year = new Date().getFullYear(),
  monthIndex = new Date().getMonth(),
  contextExpenses?: Expense[]
): PeriodSummary {
  const active = expenses.filter((e) => e.active);
  const pool = contextExpenses ? contextExpenses.filter((e) => e.active) : active;
  const today = todayISO();

  let paid = 0;
  let remaining = 0;
  let paidCount = 0;
  let remainingCount = 0;

  for (const exp of active) {
    const occurrences = getOccurrencesInYear(exp, year);
    for (const occ of occurrences) {
      if (period === 'month') {
        const occMonth = parseISODate(occ).getMonth();
        if (occMonth !== monthIndex) continue;
      }
      const effectiveAmount = getEffectiveOccurrenceAmount(exp, occ, pool);
      if (isOccurrencePaid(exp, occ, today)) {
        paid += effectiveAmount;
        paidCount += 1;
      } else {
        remaining += effectiveAmount;
        remainingCount += 1;
      }
    }
  }

  const total = paid + remaining;
  const dueCount = paidCount + remainingCount;
  const progressPct = total > 0 ? Math.min(100, Math.round((paid / total) * 100)) : 0;

  return {
    total,
    paid,
    remaining,
    dueCount,
    paidCount,
    remainingCount,
    progressPct,
  };
}

export function buildMonthlyCashflow(
  expenses: Expense[],
  year = new Date().getFullYear()
): MonthlyCashflowPoint[] {
  const active = expenses.filter((e) => e.active);
  const today = todayISO();

  const points: MonthlyCashflowPoint[] = MONTHS_SHORT_IT.map((label, monthIndex) => ({
    monthIndex,
    label,
    paid: 0,
    remaining: 0,
    total: 0,
  }));

  for (const exp of active) {
    const occurrences = getOccurrencesInYear(exp, year);
    for (const occ of occurrences) {
      const m = parseISODate(occ).getMonth();
      if (m < 0 || m > 11) continue;
      const effectiveAmount = getEffectiveOccurrenceAmount(exp, occ, active);
      if (isOccurrencePaid(exp, occ, today)) {
        points[m].paid += effectiveAmount;
      } else {
        points[m].remaining += effectiveAmount;
      }
      points[m].total += effectiveAmount;
    }
  }

  return points.map((p) => ({
    ...p,
    paid: Number(p.paid.toFixed(2)),
    remaining: Number(p.remaining.toFixed(2)),
    total: Number(p.total.toFixed(2)),
  }));
}

export interface MonthlyCategoryCashflowCategory {
  category: ExpenseCategory | 'condominio';
  label: string;
  color: string;
  annualTotal: number;
}

export interface MonthlyCategoryCashflowResult {
  points: Record<string, string | number>[];
  categories: MonthlyCategoryCashflowCategory[];
}

const CONDOMINIO_COLOR = '#166534';

function isCondominioExpense(expense: Expense): boolean {
  if (expense.category !== 'casa') return false;
  const hay = `${expense.name} ${expense.provider || ''} ${expense.notes || ''}`.toLowerCase();
  return /condomini/.test(hay);
}

export function buildMonthlyCashflowByCategory(
  expenses: Expense[],
  year = new Date().getFullYear()
): MonthlyCategoryCashflowResult {
  const active = expenses.filter((e) => e.active);
  const categoryTotals = new Map<ExpenseCategory | 'condominio', number>();
  const months: Record<string, string | number>[] = MONTHS_SHORT_IT.map((label, monthIndex) => ({
    monthIndex,
    label,
    fullLabel: MONTHS_FULL_IT[monthIndex],
    total: 0,
  }));

  for (const exp of active) {
    const bucket: ExpenseCategory | 'condominio' = isCondominioExpense(exp)
      ? 'condominio'
      : exp.category;
    const occurrences = getOccurrencesInYear(exp, year);
    for (const occ of occurrences) {
      const m = parseISODate(occ).getMonth();
      if (m < 0 || m > 11) continue;
      const effectiveAmount = getEffectiveOccurrenceAmount(exp, occ, active);
      const prev = Number(months[m][bucket] || 0);
      months[m][bucket] = Number((prev + effectiveAmount).toFixed(2));
      months[m].total = Number((Number(months[m].total) + effectiveAmount).toFixed(2));
      categoryTotals.set(bucket, (categoryTotals.get(bucket) || 0) + effectiveAmount);
    }
  }

  const categories: MonthlyCategoryCashflowCategory[] = Array.from(categoryTotals.entries())
    .filter(([, total]) => total > 0)
    .map(([category, total]) => ({
      category,
      label: category === 'condominio' ? 'Condominio' : CATEGORY_MAP[category].shortLabel,
      color: category === 'condominio' ? CONDOMINIO_COLOR : CATEGORY_MAP[category].defaultColor,
      annualTotal: Number(total.toFixed(2)),
    }))
    .sort((a, b) => b.annualTotal - a.annualTotal);

  return { points: months, categories };
}

export function buildCategoryBreakdown(expenses: Expense[]): CategoryBreakdownItem[] {
  const active = expenses.filter((e) => e.active);
  const map = new Map<ExpenseCategory, { monthlyTotal: number; annualTotal: number; count: number }>();

  for (const exp of active) {
    const current = map.get(exp.category) || { monthlyTotal: 0, annualTotal: 0, count: 0 };
    current.monthlyTotal += toMonthlyEquivalent(exp, active);
    current.annualTotal += toAnnualEquivalent(exp, active);
    current.count += 1;
    map.set(exp.category, current);
  }

  const grandAnnual = Array.from(map.values()).reduce((sum, item) => sum + item.annualTotal, 0);

  return Array.from(map.entries())
    .map(([category, stats]) => {
      const meta = CATEGORY_MAP[category];
      return {
        category,
        label: meta.shortLabel,
        color: meta.defaultColor,
        monthlyTotal: stats.monthlyTotal,
        annualTotal: stats.annualTotal,
        sharePct: grandAnnual > 0 ? Math.round((stats.annualTotal / grandAnnual) * 100) : 0,
        count: stats.count,
      };
    })
    .sort((a, b) => b.annualTotal - a.annualTotal);
}

export interface MonthlyRemainingCategoryItem {
  category: ExpenseCategory;
  label: string;
  color: string;
  amount: number;
  count: number;
  sharePct: number;
}

export function buildMonthlyRemainingByCategory(
  expenses: Expense[],
  year = new Date().getFullYear(),
  monthIndex = new Date().getMonth()
): MonthlyRemainingCategoryItem[] {
  const active = expenses.filter((e) => e.active);
  const today = todayISO();
  const map = new Map<ExpenseCategory, { amount: number; count: number }>();

  for (const exp of active) {
    const occurrences = getOccurrencesInYear(exp, year);
    for (const occ of occurrences) {
      if (parseISODate(occ).getMonth() !== monthIndex) continue;
      if (isOccurrencePaid(exp, occ, today)) continue;
      const effectiveAmount = getEffectiveOccurrenceAmount(exp, occ, active);
      const cur = map.get(exp.category) || { amount: 0, count: 0 };
      cur.amount += effectiveAmount;
      cur.count += 1;
      map.set(exp.category, cur);
    }
  }

  const totalRemaining = Array.from(map.values()).reduce((sum, item) => sum + item.amount, 0);

  return Array.from(map.entries())
    .map(([category, stats]) => {
      const meta = CATEGORY_MAP[category];
      return {
        category,
        label: meta.shortLabel,
        color: meta.defaultColor,
        amount: Number(stats.amount.toFixed(2)),
        count: stats.count,
        sharePct: totalRemaining > 0 ? Math.round((stats.amount / totalRemaining) * 100) : 0,
      };
    })
    .sort((a, b) => b.amount - a.amount);
}

export function buildAnnualRemainingByCategory(
  expenses: Expense[],
  year = new Date().getFullYear()
): MonthlyRemainingCategoryItem[] {
  const active = expenses.filter((e) => e.active);
  const today = todayISO();
  const map = new Map<ExpenseCategory, { amount: number; count: number }>();

  for (const exp of active) {
    const occurrences = getOccurrencesInYear(exp, year);
    for (const occ of occurrences) {
      if (isOccurrencePaid(exp, occ, today)) continue;
      const effectiveAmount = getEffectiveOccurrenceAmount(exp, occ, active);
      const cur = map.get(exp.category) || { amount: 0, count: 0 };
      cur.amount += effectiveAmount;
      cur.count += 1;
      map.set(exp.category, cur);
    }
  }

  const totalRemaining = Array.from(map.values()).reduce((sum, item) => sum + item.amount, 0);

  return Array.from(map.entries())
    .map(([category, stats]) => {
      const meta = CATEGORY_MAP[category];
      return {
        category,
        label: meta.shortLabel,
        color: meta.defaultColor,
        amount: Number(stats.amount.toFixed(2)),
        count: stats.count,
        sharePct: totalRemaining > 0 ? Math.round((stats.amount / totalRemaining) * 100) : 0,
      };
    })
    .sort((a, b) => b.amount - a.amount);
}

export interface AnnualPaidCategoryItem {
  category: ExpenseCategory;
  label: string;
  color: string;
  amount: number;
  count: number;
  shareOfTotalPct: number;
  shareOfPaidPct: number;
}

export function buildAnnualPaidByCategory(
  expenses: Expense[],
  year = new Date().getFullYear()
): AnnualPaidCategoryItem[] {
  const active = expenses.filter((e) => e.active);
  const today = todayISO();
  const map = new Map<ExpenseCategory, { amount: number; count: number }>();
  let annualTotal = 0;
  let paidTotal = 0;

  for (const exp of active) {
    const occurrences = getOccurrencesInYear(exp, year);
    for (const occ of occurrences) {
      const effectiveAmount = getEffectiveOccurrenceAmount(exp, occ, active);
      annualTotal += effectiveAmount;
      if (!isOccurrencePaid(exp, occ, today)) continue;
      paidTotal += effectiveAmount;
      const cur = map.get(exp.category) || { amount: 0, count: 0 };
      cur.amount += effectiveAmount;
      cur.count += 1;
      map.set(exp.category, cur);
    }
  }

  return Array.from(map.entries())
    .map(([category, stats]) => {
      const meta = CATEGORY_MAP[category];
      return {
        category,
        label: meta.shortLabel,
        color: meta.defaultColor,
        amount: Number(stats.amount.toFixed(2)),
        count: stats.count,
        shareOfTotalPct: annualTotal > 0 ? (stats.amount / annualTotal) * 100 : 0,
        shareOfPaidPct: paidTotal > 0 ? (stats.amount / paidTotal) * 100 : 0,
      };
    })
    .sort((a, b) => b.amount - a.amount);
}

export interface PayerSplitStats {
  person: PersonEntry;
  paid: number;
  remaining: number;
  total: number;
  directTotal: number;
  sharedSliceTotal: number;
  sharePct: number;
}

export interface PayerSplitSummary {
  items: PayerSplitStats[];
  grandTotal: number;
  sharedTotal: number;
}

export function calculatePayerSplit(
  expenses: Expense[],
  people: PersonEntry[],
  period: 'month' | 'year',
  year = new Date().getFullYear(),
  monthIndex = new Date().getMonth()
): PayerSplitSummary {
  const safePeople =
    people.length > 0
      ? people
      : [{ id: 'person1', name: 'Persona 1', color: PERSON_PALETTE[0] }];
  const active = expenses.filter((e) => e.active);
  const today = todayISO();

  const buckets = new Map<
    string,
    { person: PersonEntry; paid: number; remaining: number; directTotal: number; sharedSliceTotal: number }
  >();
  for (const person of safePeople) {
    buckets.set(person.id, {
      person,
      paid: 0,
      remaining: 0,
      directTotal: 0,
      sharedSliceTotal: 0,
    });
  }

  let sharedTotal = 0;

  for (const exp of active) {
    const payer = getEffectivePayer(exp, safePeople);
    const occurrences = getOccurrencesInYear(exp, year);
    for (const occ of occurrences) {
      if (period === 'month' && parseISODate(occ).getMonth() !== monthIndex) continue;
      const effectiveAmount = getEffectiveOccurrenceAmount(exp, occ, active);
      const isPaid = isOccurrencePaid(exp, occ, today);
      if (payer === 'shared' && safePeople.length > 1) {
        const slice = effectiveAmount / safePeople.length;
        for (const bucket of buckets.values()) {
          if (isPaid) bucket.paid += slice;
          else bucket.remaining += slice;
          bucket.sharedSliceTotal += slice;
        }
        sharedTotal += effectiveAmount;
      } else {
        const target = buckets.get(payer) || buckets.get(safePeople[0].id)!;
        if (isPaid) target.paid += effectiveAmount;
        else target.remaining += effectiveAmount;
        target.directTotal += effectiveAmount;
      }
    }
  }

  const rawItems = Array.from(buckets.values()).map((b) => ({
    ...b,
    total: b.paid + b.remaining,
  }));
  const grandTotal = rawItems.reduce((sum, i) => sum + i.total, 0);

  let assignedPct = 0;
  const items: PayerSplitStats[] = rawItems.map((b, idx) => {
    let sharePct = 0;
    if (grandTotal > 0) {
      if (idx === rawItems.length - 1) {
        sharePct = Math.max(0, 100 - assignedPct);
      } else {
        sharePct = Math.round((b.total / grandTotal) * 100);
        assignedPct += sharePct;
      }
    }
    return {
      person: b.person,
      paid: Number(b.paid.toFixed(2)),
      remaining: Number(b.remaining.toFixed(2)),
      total: Number(b.total.toFixed(2)),
      directTotal: Number(b.directTotal.toFixed(2)),
      sharedSliceTotal: Number(b.sharedSliceTotal.toFixed(2)),
      sharePct,
    };
  });

  return {
    items,
    grandTotal: Number(grandTotal.toFixed(2)),
    sharedTotal: Number(sharedTotal.toFixed(2)),
  };
}

export interface CategoryPayerPersonProgress {
  person: PersonEntry;
  paid: number;
  remaining: number;
  pctOfTotal: number;
  pctVsRemaining: number;
}

export interface CategoryPayerProgressItem {
  category: ExpenseCategory;
  label: string;
  color: string;
  total: number;
  paid: number;
  remaining: number;
  remainingPctOfTotal: number;
  paidPctOfTotal: number;
  people: CategoryPayerPersonProgress[];
}

export interface CategoryExpenseDetailItem {
  key: string;
  expense: Expense;
  occurrenceDate: string;
  amount: number;
  rawAmount?: number;
  linkedFixedTotal?: number;
  isPaid: boolean;
  payer: { id: string; name: string; color: string };
  linkedCardName?: string;
}

export function getCategoryExpenseDetails(
  expenses: Expense[],
  people: PersonEntry[],
  period: 'month' | 'year',
  year = new Date().getFullYear(),
  monthIndex = new Date().getMonth()
): Map<ExpenseCategory, CategoryExpenseDetailItem[]> {
  const safePeople =
    people.length > 0
      ? people
      : [{ id: 'person1', name: 'Persona 1', color: PERSON_PALETTE[0] }];
  const active = expenses.filter((e) => e.active);
  const today = todayISO();
  const activeCards = active.filter((e) => isCreditCardExpense(e));

  const map = new Map<ExpenseCategory, CategoryExpenseDetailItem[]>();

  for (const exp of active) {
    const payerId = getEffectivePayer(exp, safePeople);
    const payerObj =
      payerId === 'shared'
        ? { id: 'shared', name: 'In comune', color: '#8A94A6' }
        : safePeople.find((p) => p.id === payerId) || safePeople[0];
    const isCard = isCreditCardExpense(exp);
    const linkedCardName = !isCard
      ? findLinkedCardForExpense(exp, activeCards)?.name
      : undefined;
    const occurrences = getOccurrencesInYear(exp, year);

    for (const occ of occurrences) {
      if (period === 'month' && parseISODate(occ).getMonth() !== monthIndex) continue;

      const breakdown = isCard ? getCardStatementBreakdown(exp, occ, active) : null;
      const effectiveAmount = breakdown ? breakdown.netVariableAmount : exp.amount;
      const isPaid = isOccurrencePaid(exp, occ, today);

      const list = map.get(exp.category) || [];
      list.push({
        key: `${exp.id}-${occ}`,
        expense: exp,
        occurrenceDate: occ,
        amount: effectiveAmount,
        rawAmount: breakdown ? breakdown.rawAmount : undefined,
        linkedFixedTotal: breakdown ? breakdown.linkedFixedTotal : undefined,
        isPaid,
        payer: payerObj,
        linkedCardName,
      });
      map.set(exp.category, list);
    }
  }

  for (const list of map.values()) {
    list.sort((a, b) => {
      if (a.isPaid !== b.isPaid) return a.isPaid ? 1 : -1;
      const dateCmp = a.occurrenceDate.localeCompare(b.occurrenceDate);
      if (dateCmp !== 0) return dateCmp;
      return a.expense.name.localeCompare(b.expense.name, 'it');
    });
  }

  return map;
}

export function calculateCategoryPayerProgress(
  expenses: Expense[],
  people: PersonEntry[],
  period: 'month' | 'year',
  year = new Date().getFullYear(),
  monthIndex = new Date().getMonth()
): CategoryPayerProgressItem[] {
  const safePeople =
    people.length > 0
      ? people
      : [{ id: 'person1', name: 'Persona 1', color: PERSON_PALETTE[0] }];
  const active = expenses.filter((e) => e.active);
  const today = todayISO();

  const catMap = new Map<
    ExpenseCategory,
    {
      total: number;
      paid: number;
      remaining: number;
      byPerson: Map<string, { paid: number; remaining: number }>;
    }
  >();

  for (const exp of active) {
    const payer = getEffectivePayer(exp, safePeople);
    const occurrences = getOccurrencesInYear(exp, year);
    for (const occ of occurrences) {
      if (period === 'month' && parseISODate(occ).getMonth() !== monthIndex) continue;

      let bucket = catMap.get(exp.category);
      if (!bucket) {
        const byPerson = new Map<string, { paid: number; remaining: number }>();
        for (const p of safePeople) {
          byPerson.set(p.id, { paid: 0, remaining: 0 });
        }
        bucket = { total: 0, paid: 0, remaining: 0, byPerson };
        catMap.set(exp.category, bucket);
      }

      const effectiveAmount = getEffectiveOccurrenceAmount(exp, occ, active);
      const isPaid = isOccurrencePaid(exp, occ, today);
      bucket.total += effectiveAmount;
      if (isPaid) bucket.paid += effectiveAmount;
      else bucket.remaining += effectiveAmount;

      if (payer === 'shared' && safePeople.length > 1) {
        const slice = effectiveAmount / safePeople.length;
        for (const pb of bucket.byPerson.values()) {
          if (isPaid) pb.paid += slice;
          else pb.remaining += slice;
        }
      } else {
        const target = bucket.byPerson.get(payer) || bucket.byPerson.get(safePeople[0].id)!;
        if (isPaid) target.paid += effectiveAmount;
        else target.remaining += effectiveAmount;
      }
    }
  }

  return Array.from(catMap.entries())
    .map(([category, stats]) => {
      const meta = CATEGORY_MAP[category];
      const peopleProgress: CategoryPayerPersonProgress[] = safePeople.map((person) => {
        const pStats = stats.byPerson.get(person.id) || { paid: 0, remaining: 0 };
        const pctOfTotal = stats.total > 0 ? (pStats.paid / stats.total) * 100 : 0;
        const pctVsRemaining =
          stats.remaining > 0 ? (pStats.paid / stats.remaining) * 100 : pStats.paid > 0 ? 100 : 0;
        return {
          person,
          paid: Number(pStats.paid.toFixed(2)),
          remaining: Number(pStats.remaining.toFixed(2)),
          pctOfTotal: Number(pctOfTotal.toFixed(1)),
          pctVsRemaining: Number(pctVsRemaining.toFixed(0)),
        };
      });

      const paidPctOfTotal = stats.total > 0 ? (stats.paid / stats.total) * 100 : 0;
      const remainingPctOfTotal = Math.max(0, 100 - paidPctOfTotal);

      return {
        category,
        label: meta.shortLabel,
        color: meta.defaultColor,
        total: Number(stats.total.toFixed(2)),
        paid: Number(stats.paid.toFixed(2)),
        remaining: Number(stats.remaining.toFixed(2)),
        paidPctOfTotal: Number(paidPctOfTotal.toFixed(1)),
        remainingPctOfTotal: Number(remainingPctOfTotal.toFixed(1)),
        people: peopleProgress,
      };
    })
    .sort((a, b) => b.total - a.total);
}

/* ===========================
 * Private Salary & Personal Budget Calculations
 * =========================== */

export type SalaryCycleMode = 'payday' | 'calendar';

export interface SalaryCycleInfo {
  mode: SalaryCycleMode;
  payDay: number;
  cycleStartISO: string;
  cycleEndISO: string;
  nextPaydayISO: string;
  nextPaydayDaysRemaining: number;
  totalDays: number;
  daysElapsed: number;
  daysRemaining: number;
  decemberPayAligned: boolean;
  nextPayIsDecemberWith13th: boolean;
}

export interface PersonalCycleExpenseItem {
  expense: Expense;
  occurrenceDate: string;
  myAmount: number;
  isShared: boolean;
  shareRatio: number;
  isPaid: boolean;
  workspaceName?: string;
  cardBreakdown?: CardStatementBreakdown;
  linkedCardName?: string;
}

export interface CycleTimelinePoint {
  dateISO: string;
  dayLabel: string;
  fullDateLabel: string;
  balanceAfterFixed: number;
  dailyLimitGuide: number;
  expenseDrop: number;
  thirteenthAdded: number;
  fourteenthAdded: number;
  isToday: boolean;
  isThirteenthDay: boolean;
  isFourteenthDay: boolean;
  dayEvents: string[];
}

export interface PersonalMonthlyProjectionPoint {
  monthIndex: number;
  label: string;
  fullLabel: string;
  salary: number;
  thirteenth: number;
  fourteenth: number;
  totalIncome: number;
  expenses: number;
  remaining: number;
  deficit: number;
  dailyMax: number;
  cumulative: number;
  daysInMonth: number;
  isInRed: boolean;
}

export interface PersonalBudgetSource {
  expenses: Expense[];
  people: PersonEntry[];
  targetPersonId: string | 'all';
  workspaceName?: string;
}

export interface PersonalBudgetSummary {
  monthlySalary: number;
  thirteenthAmount: number;
  thirteenthDateInCycle: string | null;
  fourteenthAmount: number;
  fourteenthDateInCycle: string | null;
  cycleIncome: number;
  payDay: number;
  cycle: SalaryCycleInfo;
  cycleTotalExpenses: number;
  cyclePaidExpenses: number;
  cycleUpcomingExpenses: number;
  cycleNetRemaining: number;
  committedPct: number;
  freePct: number;
  dailyMaxBudget: number;
  weeklyMaxBudget: number;
  isInRed: boolean;
  cycleItems: PersonalCycleExpenseItem[];
  cycleTimeline: CycleTimelinePoint[];
  monthlyProjection: PersonalMonthlyProjectionPoint[];
  annualSalary: number;
  annualThirteenth: number;
  annualFourteenth: number;
  annualExpenses: number;
  annualNetSavings: number;
  avgMonthlyExpenses: number;
  avgMonthlyRemaining: number;
  monthsInRedCount: number;
}

const FIXED_IT_HOLIDAYS = new Set([
  '01-01', // Capodanno
  '01-06', // Epifania
  '04-25', // Liberazione
  '05-01', // Festa del Lavoro
  '06-02', // Festa della Repubblica
  '08-15', // Ferragosto
  '11-01', // Ognissanti
  '12-08', // Immacolata
  '12-25', // Natale
  '12-26', // Santo Stefano
]);

function getEasterMondayISO(year: number): string {
  // Anonymous Gregorian algorithm (Meeus/Jones/Butcher) for Easter Sunday
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31); // 3=March, 4=April
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  const easterMonday = new Date(year, month - 1, day + 1, 12, 0, 0, 0);
  return formatISODate(easterMonday);
}

export function isItalianBusinessDay(date: Date): boolean {
  const dow = date.getDay();
  if (dow === 0 || dow === 6) return false;
  const iso = formatISODate(date);
  const mmdd = iso.slice(5, 10);
  if (FIXED_IT_HOLIDAYS.has(mmdd)) return false;
  if (iso === getEasterMondayISO(date.getFullYear())) return false;
  return true;
}

/**
 * Returns the target date clamped to the month, shifted backward to the
 * last Italian business day on or before that day (e.g. Sunday 27 -> Friday 25).
 */
export function adjustToBusinessDayOnOrBefore(
  year: number,
  monthIndex: number,
  targetDay: number
): string {
  const safeDay = Math.min(31, Math.max(1, Math.round(targetDay)));
  const dateObj = new Date(year, monthIndex, 1, 12, 0, 0, 0);
  const daysInMonth = new Date(dateObj.getFullYear(), dateObj.getMonth() + 1, 0).getDate();
  dateObj.setDate(Math.min(safeDay, daysInMonth));

  let guard = 0;
  while (!isItalianBusinessDay(dateObj) && guard < 14) {
    dateObj.setDate(dateObj.getDate() - 1);
    guard += 1;
  }
  return formatISODate(dateObj);
}

function getDecemberThirteenthDay(thirteenthDate?: string): number | null {
  if (!thirteenthDate || !/^\d{4}-\d{2}-\d{2}$/.test(thirteenthDate)) return null;
  const month = Number(thirteenthDate.slice(5, 7));
  const day = Number(thirteenthDate.slice(8, 10));
  if (month !== 12 || !Number.isFinite(day) || day < 1 || day > 31) return null;
  return day;
}

function getPayDateISOForMonth(
  year: number,
  monthIndex: number,
  payDay: number,
  decemberThirteenthDay: number | null
): string {
  const normalized = new Date(year, monthIndex, 1, 12, 0, 0, 0);
  const targetYear = normalized.getFullYear();
  const targetMonth = normalized.getMonth();
  // December salary is paid on the same business day as the 13th month when configured in December
  if (targetMonth === 11 && decemberThirteenthDay !== null) {
    return adjustToBusinessDayOnOrBefore(targetYear, targetMonth, decemberThirteenthDay);
  }
  return adjustToBusinessDayOnOrBefore(targetYear, targetMonth, payDay);
}

/**
 * Returns the active salary cycle [cycleStartISO, cycleEndISO) containing referenceISO.
 * - mode === 'payday': from one payday to the next (aligning December payday to 13th date when configured in December)
 * - mode === 'calendar': calendar month 1st through last day of the month (1–31)
 */
export function getSalaryCycle(
  payDay: number,
  referenceISO = todayISO(),
  thirteenthDate?: string,
  mode: SalaryCycleMode = 'payday'
): SalaryCycleInfo {
  const safePayDay = Math.min(31, Math.max(1, Math.round(payDay || 27)));
  const december13Day = getDecemberThirteenthDay(thirteenthDate);
  const ref = parseISODate(referenceISO);
  const refYear = ref.getFullYear();
  const refMonth = ref.getMonth();

  const thisMonthPay = getPayDateISOForMonth(refYear, refMonth, safePayDay, december13Day);
  const nextPaydayISO =
    referenceISO >= thisMonthPay
      ? getPayDateISOForMonth(refYear, refMonth + 1, safePayDay, december13Day)
      : thisMonthPay;

  let cycleStartISO: string;
  let cycleEndISO: string;

  if (mode === 'calendar') {
    cycleStartISO = formatISODate(new Date(refYear, refMonth, 1, 12, 0, 0, 0));
    cycleEndISO = formatISODate(new Date(refYear, refMonth + 1, 1, 12, 0, 0, 0));
  } else if (referenceISO >= thisMonthPay) {
    cycleStartISO = thisMonthPay;
    cycleEndISO = nextPaydayISO;
  } else {
    cycleStartISO = getPayDateISOForMonth(refYear, refMonth - 1, safePayDay, december13Day);
    cycleEndISO = nextPaydayISO;
  }

  const startMs = parseISODate(cycleStartISO).getTime();
  const endMs = parseISODate(cycleEndISO).getTime();
  const nextPayMs = parseISODate(nextPaydayISO).getTime();
  const refMs = ref.getTime();

  const totalDays = Math.max(1, Math.round((endMs - startMs) / 86_400_000));
  const daysRemaining = Math.max(1, Math.round((endMs - refMs) / 86_400_000));
  const nextPaydayDaysRemaining = Math.max(1, Math.round((nextPayMs - refMs) / 86_400_000));
  const daysElapsed = Math.max(0, totalDays - daysRemaining);

  const startDate = parseISODate(cycleStartISO);
  const endDate = parseISODate(cycleEndISO);
  const nextPayDate = parseISODate(nextPaydayISO);
  const decemberPayAligned =
    december13Day !== null && (startDate.getMonth() === 11 || endDate.getMonth() === 11);
  const nextPayIsDecemberWith13th = december13Day !== null && nextPayDate.getMonth() === 11;

  return {
    mode,
    payDay: safePayDay,
    cycleStartISO,
    cycleEndISO,
    nextPaydayISO,
    nextPaydayDaysRemaining,
    totalDays,
    daysElapsed,
    daysRemaining,
    decemberPayAligned,
    nextPayIsDecemberWith13th,
  };
}

/**
 * Computes the fraction of an expense owed by the target person.
 * - targetPersonId === 'all' => 1 (counts all expenses in personal workspace)
 * - paidBy === 'shared' => 1 / peopleCount
 * - paidBy === targetPersonId => 1
 * - otherwise => 0
 */
export function getPersonalExpenseShareRatio(
  expense: Pick<Expense, 'paidBy'>,
  people: PersonEntry[],
  targetPersonId: string | 'all'
): number {
  if (targetPersonId === 'all') return 1;
  const effectivePayer = getEffectivePayer(expense, people);
  if (effectivePayer === 'shared') {
    return people.length > 0 ? 1 / people.length : 1;
  }
  return effectivePayer === targetPersonId ? 1 : 0;
}

function getAnnualExtraDateInRange(
  extraDate: string | undefined,
  years: number[],
  startISO: string,
  endISO: string
): string | null {
  if (!extraDate || !/^\d{4}-\d{2}-\d{2}$/.test(extraDate)) return null;
  const monthIdx = Number(extraDate.slice(5, 7)) - 1;
  const day = Number(extraDate.slice(8, 10));
  if (!Number.isFinite(monthIdx) || monthIdx < 0 || monthIdx > 11) return null;
  for (const yr of years) {
    const candidate = adjustToBusinessDayOnOrBefore(yr, monthIdx, day);
    if (candidate >= startISO && candidate < endISO) {
      return candidate;
    }
  }
  return null;
}

export function calculatePersonalBudgetFromSources(
  sources: PersonalBudgetSource[],
  monthlySalary: number,
  salaryPayDay = 27,
  options?: {
    thirteenthAmount?: number;
    thirteenthDate?: string;
    fourteenthAmount?: number;
    fourteenthDate?: string;
    cycleMode?: SalaryCycleMode;
    referenceISO?: string;
  }
): PersonalBudgetSummary {
  const referenceISO = options?.referenceISO || todayISO();
  const safeSalary = Math.max(0, Number.isFinite(monthlySalary) ? monthlySalary : 0);
  const rawThirteenth = Number(options?.thirteenthAmount ?? 0);
  const safeThirteenth =
    Number.isFinite(rawThirteenth) && rawThirteenth > 0 ? Number(rawThirteenth.toFixed(2)) : 0;
  const rawFourteenth = Number(options?.fourteenthAmount ?? 0);
  const safeFourteenth =
    Number.isFinite(rawFourteenth) && rawFourteenth > 0 ? Number(rawFourteenth.toFixed(2)) : 0;
  const cycleMode: SalaryCycleMode = options?.cycleMode === 'calendar' ? 'calendar' : 'payday';

  // Align December payday with 13th month date whenever configured in December
  const cycle = getSalaryCycle(
    salaryPayDay,
    referenceISO,
    safeThirteenth > 0 ? options?.thirteenthDate : undefined,
    cycleMode
  );
  const refDate = parseISODate(referenceISO);
  const currentYear = refDate.getFullYear();

  const startYear = parseISODate(cycle.cycleStartISO).getFullYear();
  const endYear = parseISODate(cycle.cycleEndISO).getFullYear();
  const yearsToCheck = startYear === endYear ? [startYear] : [startYear, endYear];

  const thirteenthDateInCycle =
    safeThirteenth > 0
      ? getAnnualExtraDateInRange(
          options?.thirteenthDate,
          yearsToCheck,
          cycle.cycleStartISO,
          cycle.cycleEndISO
        )
      : null;
  const thirteenthInCycleAmount = thirteenthDateInCycle ? safeThirteenth : 0;

  const fourteenthDateInCycle =
    safeFourteenth > 0
      ? getAnnualExtraDateInRange(
          options?.fourteenthDate,
          yearsToCheck,
          cycle.cycleStartISO,
          cycle.cycleEndISO
        )
      : null;
  const fourteenthInCycleAmount = fourteenthDateInCycle ? safeFourteenth : 0;

  const cycleIncome = Number(
    (safeSalary + thirteenthInCycleAmount + fourteenthInCycleAmount).toFixed(2)
  );

  let cycleTotalExpenses = 0;
  let cyclePaidExpenses = 0;
  let cycleUpcomingExpenses = 0;
  const cycleItems: PersonalCycleExpenseItem[] = [];
  const monthlyExpenseTotals = new Array<number>(12).fill(0);

  // Build a cross-workspace active pool so private credit cards always deduct linked fixed
  // expenses that live in shared group workspaces (preventing double-counting in "Tutte le mie spese").
  const allActiveById = new Map<string, Expense>();
  for (const source of sources) {
    if (source.targetPersonId === '__unlinked__') continue;
    for (const e of source.expenses) {
      if (!e.active) continue;
      if (!allActiveById.has(e.id)) {
        allActiveById.set(e.id, e);
      }
    }
  }
  const allActiveExpenses = Array.from(allActiveById.values());
  const allActiveCards = allActiveExpenses.filter((e) => isCreditCardExpense(e));

  for (const source of sources) {
    if (source.targetPersonId === '__unlinked__') continue;
    const active = source.expenses.filter((e) => e.active);

    for (const exp of active) {
      const shareRatio = getPersonalExpenseShareRatio(exp, source.people, source.targetPersonId);
      if (shareRatio <= 0) continue;
      const isShared =
        getEffectivePayer(exp, source.people) === 'shared' &&
        source.targetPersonId !== 'all' &&
        source.people.length > 1;
      const isCard = isCreditCardExpense(exp);
      const linkedCardName = !isCard
        ? findLinkedCardForExpense(exp, allActiveCards)?.name
        : undefined;

      for (const yr of yearsToCheck) {
        const occs = getOccurrencesInYear(exp, yr);
        for (const occ of occs) {
          if (occ >= cycle.cycleStartISO && occ < cycle.cycleEndISO) {
            const cardBreakdown = isCard
              ? getCardStatementBreakdown(exp, occ, allActiveExpenses, source.people)
              : undefined;
            const effectiveAmount = cardBreakdown ? cardBreakdown.netVariableAmount : exp.amount;
            const myAmount = effectiveAmount * shareRatio;
            const isPaid = isOccurrencePaid(exp, occ, referenceISO);
            cycleTotalExpenses += myAmount;
            if (isPaid) cyclePaidExpenses += myAmount;
            else cycleUpcomingExpenses += myAmount;
            cycleItems.push({
              expense: exp,
              occurrenceDate: occ,
              myAmount: Number(myAmount.toFixed(2)),
              isShared,
              shareRatio,
              isPaid,
              workspaceName: source.workspaceName,
              cardBreakdown,
              linkedCardName,
            });
          }
        }
      }

      const yearOccs = getOccurrencesInYear(exp, currentYear);
      for (const occ of yearOccs) {
        const m = parseISODate(occ).getMonth();
        if (m >= 0 && m < 12) {
          const effectiveAmount = isCard
            ? getCardStatementBreakdown(exp, occ, allActiveExpenses, source.people).netVariableAmount
            : exp.amount;
          monthlyExpenseTotals[m] += effectiveAmount * shareRatio;
        }
      }
    }
  }

  cycleItems.sort((a, b) => a.occurrenceDate.localeCompare(b.occurrenceDate));

  const cycleNetRemaining = Number((cycleIncome - cycleTotalExpenses).toFixed(2));
  const committedPct =
    cycleIncome > 0 ? Math.min(999, Math.round((cycleTotalExpenses / cycleIncome) * 100)) : 0;
  const freePct = cycleIncome > 0 ? Math.max(0, 100 - committedPct) : 0;
  const dailyMaxBudget =
    cycleNetRemaining > 0 ? Number((cycleNetRemaining / cycle.totalDays).toFixed(2)) : 0;
  const weeklyMaxBudget =
    cycleNetRemaining > 0 ? Number((dailyMaxBudget * 7).toFixed(2)) : 0;

  // Build daily step chart across the entire pay cycle [cycleStartISO, cycleEndISO)
  const dropsByDate = new Map<string, { amount: number; labels: string[] }>();
  for (const item of cycleItems) {
    if (item.myAmount <= 0 && item.cardBreakdown) continue;
    const prev = dropsByDate.get(item.occurrenceDate) || { amount: 0, labels: [] };
    prev.amount += item.myAmount;
    const isCardWithDeductions =
      Boolean(item.cardBreakdown) && (item.cardBreakdown?.linkedFixedTotal ?? 0) > 0;
    prev.labels.push(
      isCardWithDeductions
        ? `${item.expense.name} extra (-${formatEUR(item.myAmount, false)})`
        : `${item.expense.name} (-${formatEUR(item.myAmount, false)})`
    );
    dropsByDate.set(item.occurrenceDate, prev);
  }

  const cycleTimeline: CycleTimelinePoint[] = [];
  let runningFixedBalance = safeSalary;
  const startDateObj = parseISODate(cycle.cycleStartISO);

  for (let i = 0; i < cycle.totalDays; i += 1) {
    const d = new Date(startDateObj.getTime() + i * 86_400_000);
    const iso = formatISODate(d);
    const isThirteenthDay = thirteenthDateInCycle === iso;
    const isFourteenthDay = fourteenthDateInCycle === iso;
    const dropInfo = dropsByDate.get(iso);
    const dropAmt = dropInfo ? dropInfo.amount : 0;
    const added13 = isThirteenthDay ? thirteenthInCycleAmount : 0;
    const added14 = isFourteenthDay ? fourteenthInCycleAmount : 0;

    runningFixedBalance = Number((runningFixedBalance + added13 + added14 - dropAmt).toFixed(2));

    // Remaining spendable cash if spending dailyMaxBudget every day from cycle start
    const cumulativeVariableSpend =
      i === cycle.totalDays - 1 ? Math.max(0, cycleNetRemaining) : dailyMaxBudget * i;
    const guideValue =
      i === cycle.totalDays - 1
        ? 0
        : Math.max(0, Number((runningFixedBalance - cumulativeVariableSpend).toFixed(2)));

    const events: string[] = [];
    if (isThirteenthDay) {
      events.push(
        i === 0 && parseISODate(iso).getMonth() === 11
          ? `Stipendio dic + 13ª (+${formatEUR(thirteenthInCycleAmount, false)})`
          : `13ª mensilità (+${formatEUR(thirteenthInCycleAmount, false)})`
      );
    }
    if (isFourteenthDay) {
      events.push(`14ª mensilità (+${formatEUR(fourteenthInCycleAmount, false)})`);
    }
    if (dropInfo) {
      events.push(...dropInfo.labels);
    }

    cycleTimeline.push({
      dateISO: iso,
      dayLabel: String(d.getDate()),
      fullDateLabel: formatShortDateIT(iso),
      balanceAfterFixed: runningFixedBalance,
      dailyLimitGuide: guideValue,
      expenseDrop: Number(dropAmt.toFixed(2)),
      thirteenthAdded: added13,
      fourteenthAdded: added14,
      isToday: iso === referenceISO,
      isThirteenthDay,
      isFourteenthDay,
      dayEvents: events,
    });
  }

  // Build 12-month projection for the current calendar year (including 13ª and 14ª in their months)
  const thirteenthMonthIdx =
    safeThirteenth > 0 &&
    options?.thirteenthDate &&
    /^\d{4}-\d{2}-\d{2}$/.test(options.thirteenthDate)
      ? Math.max(0, Math.min(11, Number(options.thirteenthDate.slice(5, 7)) - 1))
      : -1;
  const fourteenthMonthIdx =
    safeFourteenth > 0 &&
    options?.fourteenthDate &&
    /^\d{4}-\d{2}-\d{2}$/.test(options.fourteenthDate)
      ? Math.max(0, Math.min(11, Number(options.fourteenthDate.slice(5, 7)) - 1))
      : -1;

  let cumulative = 0;
  let annualExpenses = 0;
  let monthsInRedCount = 0;

  const monthlyProjection: PersonalMonthlyProjectionPoint[] = MONTHS_SHORT_IT.map(
    (label, monthIndex) => {
      const monthExpenses = Number(monthlyExpenseTotals[monthIndex].toFixed(2));
      const monthThirteenth = monthIndex === thirteenthMonthIdx ? safeThirteenth : 0;
      const monthFourteenth = monthIndex === fourteenthMonthIdx ? safeFourteenth : 0;
      const totalIncome = Number((safeSalary + monthThirteenth + monthFourteenth).toFixed(2));
      const diff = Number((totalIncome - monthExpenses).toFixed(2));
      const daysInMonth = new Date(currentYear, monthIndex + 1, 0).getDate();
      const isInRed = diff < 0;
      if (isInRed) monthsInRedCount += 1;
      annualExpenses += monthExpenses;
      cumulative = Number((cumulative + diff).toFixed(2));

      return {
        monthIndex,
        label,
        fullLabel: MONTHS_FULL_IT[monthIndex],
        salary: safeSalary,
        thirteenth: monthThirteenth,
        fourteenth: monthFourteenth,
        totalIncome,
        expenses: monthExpenses,
        remaining: diff > 0 ? diff : 0,
        deficit: diff < 0 ? Math.abs(diff) : 0,
        dailyMax: diff > 0 ? Number((diff / daysInMonth).toFixed(2)) : 0,
        cumulative,
        daysInMonth,
        isInRed,
      };
    }
  );

  const annualSalary = Number((safeSalary * 12).toFixed(2));
  const annualThirteenth = thirteenthMonthIdx >= 0 ? safeThirteenth : 0;
  const annualFourteenth = fourteenthMonthIdx >= 0 ? safeFourteenth : 0;
  const cleanAnnualExpenses = Number(annualExpenses.toFixed(2));
  const annualNetSavings = Number(
    (annualSalary + annualThirteenth + annualFourteenth - cleanAnnualExpenses).toFixed(2)
  );

  return {
    monthlySalary: safeSalary,
    thirteenthAmount: safeThirteenth,
    thirteenthDateInCycle,
    fourteenthAmount: safeFourteenth,
    fourteenthDateInCycle,
    cycleIncome,
    payDay: cycle.payDay,
    cycle,
    cycleTotalExpenses: Number(cycleTotalExpenses.toFixed(2)),
    cyclePaidExpenses: Number(cyclePaidExpenses.toFixed(2)),
    cycleUpcomingExpenses: Number(cycleUpcomingExpenses.toFixed(2)),
    cycleNetRemaining,
    committedPct,
    freePct,
    dailyMaxBudget,
    weeklyMaxBudget,
    isInRed: cycleNetRemaining < 0,
    cycleItems,
    cycleTimeline,
    monthlyProjection,
    annualSalary,
    annualThirteenth,
    annualFourteenth,
    annualExpenses: cleanAnnualExpenses,
    annualNetSavings,
    avgMonthlyExpenses: Number((cleanAnnualExpenses / 12).toFixed(2)),
    avgMonthlyRemaining: Number((annualNetSavings / 12).toFixed(2)),
    monthsInRedCount,
  };
}

export function calculatePersonalBudget(
  expenses: Expense[],
  people: PersonEntry[],
  targetPersonId: string | 'all',
  monthlySalary: number,
  salaryPayDay = 27,
  options?: {
    thirteenthAmount?: number;
    thirteenthDate?: string;
    fourteenthAmount?: number;
    fourteenthDate?: string;
    cycleMode?: SalaryCycleMode;
    referenceISO?: string;
    workspaceName?: string;
  }
): PersonalBudgetSummary {
  return calculatePersonalBudgetFromSources(
    [{ expenses, people, targetPersonId, workspaceName: options?.workspaceName }],
    monthlySalary,
    salaryPayDay,
    options
  );
}

export interface DashboardCategoryItem {
  expense: Expense;
  effectiveDue: string;
  auto: boolean;
  effectivePayer: string;
}

export interface DashboardCategoryGroup {
  category: Expense['category'];
  label: string;
  color: string;
  items: DashboardCategoryItem[];
  totalAmount: number;
  monthlyTotal: number;
  nextDueDate: string;
  overdueCount: number;
  manualPendingCount: number;
}

export function groupExpensesByCategory(
  items: DashboardCategoryItem[],
  allExpenses: Expense[],
  sortMode: 'date' | 'alpha'
): DashboardCategoryGroup[] {
  const groups = new Map<Expense['category'], DashboardCategoryGroup>();

  for (const item of items) {
    const cat = item.expense.category;
    let group = groups.get(cat);
    if (!group) {
      const meta = CATEGORY_MAP[cat];
      group = {
        category: cat,
        label: meta?.label || cat,
        color: meta?.defaultColor || '#8A94A6',
        items: [],
        totalAmount: 0,
        monthlyTotal: 0,
        nextDueDate: item.effectiveDue,
        overdueCount: 0,
        manualPendingCount: 0,
      };
      groups.set(cat, group);
    }
    group.items.push(item);
    group.totalAmount = Number((group.totalAmount + item.expense.amount).toFixed(2));
    group.monthlyTotal = Number(
      (group.monthlyTotal + toMonthlyEquivalent(item.expense, allExpenses)).toFixed(2)
    );
    if (item.effectiveDue < group.nextDueDate) {
      group.nextDueDate = item.effectiveDue;
    }
    const isOneTime = item.expense.frequency === 'one_time';
    const paidOneTime = isOneTime && isOneTimePaid(item.expense);
    if (!item.auto && !paidOneTime) {
      if (getDaysUntil(item.effectiveDue) < 0) {
        group.overdueCount += 1;
      }
      if (canMarkExpensePaid(item.effectiveDue)) {
        group.manualPendingCount += 1;
      }
    }
  }

  const list = Array.from(groups.values());
  if (sortMode === 'alpha') {
    list.sort((a, b) => a.label.localeCompare(b.label, 'it'));
  } else {
    list.sort((a, b) => a.nextDueDate.localeCompare(b.nextDueDate));
  }
  return list;
}
