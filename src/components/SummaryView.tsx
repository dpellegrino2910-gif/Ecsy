import React, { useMemo, useState } from 'react';
import { FileDown, RefreshCw, Search } from 'lucide-react';
import { CATEGORIES, CATEGORY_MAP, FREQUENCY_META, isExpenseAutoPay } from '../data/catalog';
import { Expense, ExpenseCategory, PersonEntry } from '../types/expense';
import {
  findLinkedCardForExpense,
  formatDateIT,
  formatEUR,
  getCardStatementBreakdown,
  getEffectiveNextDueDate,
  getEffectivePayer,
  getSortedCustomDates,
  isCreditCardExpense,
  toAnnualEquivalent,
  toMonthlyEquivalent,
} from '../utils/calculations';
import { exportExpensesPDF } from '../utils/pdfExport';
import { playFeedback } from '../utils/feedback';
import { ProviderBadge } from './BrandIcon';

interface SummaryViewProps {
  expenses: Expense[];
  people: PersonEntry[];
  onEditExpense: (expense: Expense) => void;
}

export const SummaryView: React.FC<SummaryViewProps> = ({ expenses, people, onEditExpense }) => {
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<ExpenseCategory | 'all'>('all');
  const [freqFilter, setFreqFilter] = useState<'all' | 'monthly' | 'annual' | 'one_time' | 'cards'>('all');
  const [payerFilter, setPayerFilter] = useState<string>('all');
  const [exporting, setExporting] = useState(false);

  const activeCards = useMemo(
    () => expenses.filter((e) => isCreditCardExpense(e)),
    [expenses]
  );

  const effectivePayerFilter =
    payerFilter === 'all' ||
    payerFilter === 'shared' ||
    people.some((p) => p.id === payerFilter)
      ? payerFilter
      : 'all';

  const getPayerMeta = (expense: Expense) => {
    const payerId = getEffectivePayer(expense, people);
    if (payerId === 'shared') {
      return { id: 'shared', name: 'In comune', color: '#8A94A6' };
    }
    const found = people.find((p) => p.id === payerId) || people[0];
    return found
      ? { id: found.id, name: found.name, color: found.color }
      : { id: 'person1', name: '—', color: '#8A94A6' };
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return expenses
      .filter((e) => {
        if (categoryFilter !== 'all' && e.category !== categoryFilter) return false;
        if (freqFilter === 'monthly' && e.frequency !== 'monthly') return false;
        if (freqFilter === 'one_time' && e.frequency !== 'one_time') return false;
        if (freqFilter === 'cards' && !isCreditCardExpense(e)) return false;
        if (
          freqFilter === 'annual' &&
          e.frequency !== 'annual' &&
          e.frequency !== 'custom_dates'
        )
          return false;
        if (effectivePayerFilter !== 'all') {
          const payerId = getEffectivePayer(e, people);
          if (payerId !== effectivePayerFilter) return false;
        }
        if (!q) return true;
        return (
          e.name.toLowerCase().includes(q) ||
          e.provider.toLowerCase().includes(q) ||
          e.paymentMethod.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => toAnnualEquivalent(b, expenses) - toAnnualEquivalent(a, expenses));
  }, [expenses, search, categoryFilter, freqFilter, effectivePayerFilter, people]);

  const totalMonthly = useMemo(
    () => filtered.filter((e) => e.active).reduce((s, e) => s + toMonthlyEquivalent(e, expenses), 0),
    [filtered, expenses]
  );
  const totalAnnual = useMemo(
    () => filtered.filter((e) => e.active).reduce((s, e) => s + toAnnualEquivalent(e, expenses), 0),
    [filtered, expenses]
  );

  const handleExport = async () => {
    setExporting(true);
    try {
      const parts: string[] = [];
      parts.push(
        categoryFilter === 'all' ? 'Tutte le categorie' : CATEGORY_MAP[categoryFilter].label
      );
      if (effectivePayerFilter !== 'all') {
        const payerLabel =
          effectivePayerFilter === 'shared'
            ? 'In comune'
            : people.find((p) => p.id === effectivePayerFilter)?.name || '';
        if (payerLabel) parts.push(`Chi paga: ${payerLabel}`);
      }
      if (freqFilter === 'monthly') parts.push('Solo mensili');
      if (freqFilter === 'annual') parts.push('Annuali / Date fisse');
      if (freqFilter === 'one_time') parts.push('Solo una tantum');
      if (freqFilter === 'cards') parts.push('Solo carte di credito');
      const trimmedSearch = search.trim();
      if (trimmedSearch) parts.push(`Ricerca: "${trimmedSearch}"`);

      await exportExpensesPDF(filtered, parts.join(' · '), people, expenses);
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="bg-white dark:bg-[#1B1F26] rounded-3xl p-4 border border-[#E8ECF2] dark:border-[#2C333F] space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="min-w-0">
            <h2 className="font-display font-bold text-base text-[#1F2328] dark:text-[#F1F3F5]">
              Riepilogo completo
            </h2>
            <p className="text-[11px] text-[#6E7681] dark:text-[#9AA3AF] tabular-nums mt-0.5">
              {filtered.length} voci · {formatEUR(totalMonthly)}/mese · {formatEUR(totalAnnual)}/anno
            </p>
          </div>
          <button
            type="button"
            disabled={exporting || filtered.length === 0}
            onClick={() => {
              playFeedback('tap');
              void handleExport();
            }}
            className="min-h-[34px] px-3 rounded-xl bg-[#1F2328] dark:bg-[#F1F3F5] text-white dark:text-[#111317] text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 whitespace-nowrap disabled:opacity-50 active:scale-[0.98] transition-transform"
          >
            <FileDown className="w-3.5 h-3.5" />
            <span>{exporting ? 'Esportazione…' : 'Esporta PDF'}</span>
          </button>
        </div>

        <div className="flex flex-col sm:flex-row gap-2">
          <div className="relative flex-1 min-w-0">
            <Search className="w-3.5 h-3.5 text-[#878F9A] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filtra per nome, banca o metodo…"
              className="w-full min-h-[36px] pl-8.5 pr-3 rounded-xl bg-[#F4F5F8] dark:bg-[#232830] text-xs sm:text-sm text-[#1F2328] dark:text-[#F1F3F5] placeholder:text-[#878F9A] focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-2 sm:flex gap-2 shrink-0">
            <select
              value={freqFilter}
              onChange={(e) => setFreqFilter(e.target.value as 'all' | 'monthly' | 'annual' | 'one_time' | 'cards')}
              className="min-h-[36px] px-2.5 rounded-xl bg-[#F4F5F8] dark:bg-[#232830] text-xs font-medium text-[#1F2328] dark:text-[#F1F3F5] shrink-0"
            >
              <option value="all">Tutte le frequenze</option>
              <option value="monthly">Solo mensili</option>
              <option value="annual">Annuali / Date fisse</option>
              <option value="one_time">Una tantum</option>
              <option value="cards">Carte di credito</option>
            </select>

            {people.length > 0 && (
              <select
                aria-label="Filtra per persona"
                value={effectivePayerFilter}
                onChange={(e) => setPayerFilter(e.target.value)}
                className="min-h-[36px] px-2.5 rounded-xl bg-[#F4F5F8] dark:bg-[#232830] text-xs font-medium text-[#1F2328] dark:text-[#F1F3F5] shrink-0"
              >
                <option value="all">Tutte le persone</option>
                {people.map((person) => (
                  <option key={person.id} value={person.id}>
                    {person.name}
                  </option>
                ))}
                {people.length > 1 && <option value="shared">In comune</option>}
              </select>
            )}
          </div>
        </div>

        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => {
              playFeedback('tap');
              setCategoryFilter('all');
            }}
            className={`min-h-[28px] px-2.5 rounded-lg text-[11px] font-semibold transition-colors whitespace-nowrap ${
              categoryFilter === 'all'
                ? 'bg-[#1F2328] dark:bg-[#F1F3F5] text-white dark:text-[#111317]'
                : 'bg-[#F4F5F8] dark:bg-[#232830] text-[#6E7681] dark:text-[#9AA3AF]'
            }`}
          >
            Tutte
          </button>
          {CATEGORIES.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => {
                playFeedback('tap');
                setCategoryFilter(c.id);
              }}
              className={`min-h-[28px] px-2.5 rounded-lg text-[11px] font-semibold transition-colors whitespace-nowrap ${
                categoryFilter === c.id
                  ? 'bg-[#1F2328] dark:bg-[#F1F3F5] text-white dark:text-[#111317]'
                  : 'bg-[#F4F5F8] dark:bg-[#232830] text-[#6E7681] dark:text-[#9AA3AF]'
              }`}
            >
              {c.shortLabel}
            </button>
          ))}
        </div>
      </div>

      {/* Desktop table */}
      <div className="hidden md:block bg-white dark:bg-[#1B1F26] rounded-3xl border border-[#E8ECF2] dark:border-[#2C333F] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#ECEFF4] dark:border-[#2A313D] text-[11px] font-semibold uppercase tracking-wider text-[#878F9A]">
                <th className="py-2.5 pl-4 pr-2.5">Spesa</th>
                <th className="py-2.5 px-2.5">Categoria</th>
                <th className="py-2.5 px-2.5">Chi paga</th>
                <th className="py-2.5 px-2.5">Pagamento</th>
                <th className="py-2.5 px-2.5">Scadenza</th>
                <th className="py-2.5 px-2.5 text-right">Mese</th>
                <th className="py-2.5 pl-2.5 pr-4 text-right">Anno</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#ECEFF4] dark:divide-[#2A313D]">
              {filtered.map((exp) => {
                const auto = isExpenseAutoPay(exp);
                const nextDue = getEffectiveNextDueDate(exp);
                const payer = getPayerMeta(exp);
                const isCard = isCreditCardExpense(exp);
                const cardBreakdown = isCard
                  ? getCardStatementBreakdown(exp, nextDue, expenses)
                  : null;
                const linkedCardName = !isCard
                  ? findLinkedCardForExpense(exp, activeCards)?.name
                  : undefined;
                return (
                  <tr
                    key={exp.id}
                    onClick={() => onEditExpense(exp)}
                    className="cursor-pointer hover:bg-[#F8F9FB] dark:hover:bg-[#222730] transition-colors"
                  >
                    <td className="py-1.5 pl-4 pr-2.5">
                      <div className="flex items-center gap-2.5">
                        <div
                          style={{ backgroundColor: exp.color }}
                          className="w-6 h-6 rounded-lg flex items-center justify-center shrink-0"
                        >
                          <ProviderBadge
                            iconKey={exp.iconKey}
                            name={exp.name}
                            provider={exp.provider}
                            category={exp.category}
                            size="sm"
                            surface="bare"
                          />
                        </div>
                        <div className="min-w-0">
                          <div className="font-display font-semibold text-[13px] leading-tight text-[#1F2328] dark:text-[#F1F3F5] truncate">
                            {exp.name}
                          </div>
                          <div className="text-[10.5px] leading-tight text-[#6E7681] dark:text-[#9AA3AF] tabular-nums">
                            {isCard && cardBreakdown ? (
                              cardBreakdown.linkedFixedTotal > 0 ? (
                                <>
                                  Estratto {formatEUR(cardBreakdown.rawAmount)} - Fisse{' '}
                                  {formatEUR(cardBreakdown.linkedFixedTotal)} · Ciclo{' '}
                                  {cardBreakdown.cycle.label}
                                </>
                              ) : (
                                <>Carta variabile · Ciclo {cardBreakdown.cycle.label}</>
                              )
                            ) : (
                              <>
                                {exp.frequency === 'custom_dates'
                                  ? `${getSortedCustomDates(exp).length} date/anno`
                                  : FREQUENCY_META[exp.frequency].label}
                                {linkedCardName ? ` · su ${linkedCardName}` : ''}
                              </>
                            )}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="py-1.5 px-2.5 text-xs text-[#6E7681] dark:text-[#9AA3AF]">
                      {CATEGORY_MAP[exp.category].shortLabel}
                    </td>
                    <td className="py-1.5 px-2.5 text-xs text-[#6E7681] dark:text-[#9AA3AF]">
                      <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                        <span
                          style={{ backgroundColor: payer.color }}
                          className="w-2 h-2 rounded-full shrink-0"
                          aria-hidden="true"
                        />
                        <span>{payer.name}</span>
                      </span>
                    </td>
                    <td className="py-1.5 px-2.5 text-xs text-[#6E7681] dark:text-[#9AA3AF]">
                      <span className="inline-flex items-center gap-1">
                        {auto && <RefreshCw className="w-3 h-3 text-[#4E9A74]" />}
                        <span>{exp.paymentMethod}</span>
                      </span>
                    </td>
                    <td className="py-1.5 px-2.5 text-xs text-[#6E7681] dark:text-[#9AA3AF] tabular-nums">
                      {formatDateIT(nextDue)}
                    </td>
                    <td className="py-1.5 px-2.5 text-right text-[13px] font-medium text-[#1F2328] dark:text-[#F1F3F5] tabular-nums">
                      {exp.frequency === 'one_time' ? '—' : formatEUR(toMonthlyEquivalent(exp, expenses))}
                    </td>
                    <td className="py-1.5 pl-2.5 pr-4 text-right text-[13px] font-bold text-[#1F2328] dark:text-[#F1F3F5] tabular-nums">
                      {formatEUR(toAnnualEquivalent(exp, expenses))}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Mobile stacked list — zero horizontal scroll */}
      <div className="md:hidden space-y-1.5">
        {filtered.map((exp) => {
          const auto = isExpenseAutoPay(exp);
          const nextDue = getEffectiveNextDueDate(exp);
          const payer = getPayerMeta(exp);
          const isCard = isCreditCardExpense(exp);
          const cardBreakdown = isCard
            ? getCardStatementBreakdown(exp, nextDue, expenses)
            : null;
          const linkedCardName = !isCard
            ? findLinkedCardForExpense(exp, activeCards)?.name
            : undefined;
          return (
            <button
              key={exp.id}
              type="button"
              onClick={() => onEditExpense(exp)}
              className="w-full text-left bg-white dark:bg-[#1B1F26] rounded-xl px-3 py-2 min-h-[44px] border border-[#E8ECF2] dark:border-[#2C333F] flex items-center gap-2.5 active:scale-[0.99] transition-transform"
            >
              <div
                style={{ backgroundColor: exp.color }}
                className="w-7 h-7 rounded-lg flex items-center justify-center shrink-0"
              >
                <ProviderBadge
                  iconKey={exp.iconKey}
                  name={exp.name}
                  provider={exp.provider}
                  category={exp.category}
                  size="sm"
                  surface="bare"
                />
              </div>
              <div className="min-w-0 flex-1">
                <div className="font-display font-semibold text-[13px] leading-tight text-[#1F2328] dark:text-[#F1F3F5] truncate">
                  {exp.name}
                </div>
                <div className="text-[10.5px] leading-tight text-[#6E7681] dark:text-[#9AA3AF] truncate flex items-center gap-1 tabular-nums mt-0.5">
                  {auto && <RefreshCw className="w-3 h-3 text-[#4E9A74] shrink-0" />}
                  <span className="truncate">
                    {isCard && cardBreakdown ? (
                      cardBreakdown.linkedFixedTotal > 0 ? (
                        <>
                          Estratto {formatEUR(cardBreakdown.rawAmount)} - Fisse{' '}
                          {formatEUR(cardBreakdown.linkedFixedTotal)} · {formatDateIT(nextDue)}
                        </>
                      ) : (
                        <>
                          Ciclo {cardBreakdown.cycle.label} · {formatDateIT(nextDue)}
                        </>
                      )
                    ) : (
                      <>
                        {CATEGORY_MAP[exp.category].shortLabel} · {payer.name} ·{' '}
                        {formatDateIT(nextDue)}
                        {linkedCardName ? ` · su ${linkedCardName}` : ''}
                      </>
                    )}
                  </span>
                </div>
              </div>
              <div className="text-right shrink-0">
                <div className="font-display font-bold text-[13px] leading-tight text-[#1F2328] dark:text-[#F1F3F5] tabular-nums">
                  {formatEUR(toAnnualEquivalent(exp, expenses))}
                </div>
                <div className="text-[10.5px] leading-tight text-[#6E7681] dark:text-[#9AA3AF] tabular-nums">
                  {exp.frequency === 'one_time'
                    ? 'una tantum'
                    : `${formatEUR(toMonthlyEquivalent(exp, expenses))}/m`}
                </div>
              </div>
            </button>
          );
        })}
      </div>

      {filtered.length === 0 && (
        <p className="text-center text-sm text-[#6E7681] dark:text-[#9AA3AF] py-8">
          Nessuna spesa trovata con i filtri attuali.
        </p>
      )}
    </div>
  );
};
