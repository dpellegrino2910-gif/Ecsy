import React, { useEffect, useMemo, useState } from 'react';
import { CalendarDays, Plus, RotateCcw, Search, Trash2, X } from 'lucide-react';
import {
  CATALOG_TEMPLATES,
  CATEGORIES,
  CATEGORY_MAP,
  defaultAutoPayForMethod,
  defaultCondoDates,
  detectCategoryFromExpense,
  FREQUENCY_META,
  getCategoryColor,
  normalizePaymentMethod,
  PAYMENT_METHODS,
} from '../data/catalog';
import {
  BillingCycleMode,
  CardType,
  CatalogTemplate,
  Expense,
  ExpenseCategory,
  ExpenseDraft,
  ExpenseFrequency,
  ExpensePayer,
  PersonEntry,
} from '../types/expense';
import {
  formatDateIT,
  formatEUR,
  findAllLinkedCardsForExpense,
  getCardLinkedExpenseRatio,
  getCardMonthKey,
  getCreditCardCycleWindow,
  getEffectivePayer,
  isCreditCardExpense,
  isDebitCard,
  PAYER_COLORS,
  todayISO,
} from '../utils/calculations';
import { ProviderBadge } from './BrandIcon';
import { SavedLogoPicker } from './SavedLogoPicker';

interface AddExpenseModalProps {
  open: boolean;
  editingExpense: Expense | null;
  allExpenses?: Expense[];
  defaultReminderDays: number;
  people: PersonEntry[];
  onClose: () => void;
  onSave: (
    draft: ExpenseDraft,
    editingId?: string,
    privateCardAllocations?: Record<string, number> | null
  ) => Promise<void>;
  onDelete?: (expenseId: string) => Promise<void>;
  onUnmarkPaid?: (expense: Expense) => Promise<void>;
}

const MODAL_CATS: { id: ExpenseCategory | 'all' | 'cards'; label: string }[] = [
  { id: 'all', label: 'Tutte' },
  { id: 'cards', label: 'Carte' },
  { id: 'energia', label: 'Energia' },
  { id: 'finanza', label: 'Finanza' },
  { id: 'telefonia', label: 'Telefonia' },
  { id: 'streaming', label: 'Streaming' },
  { id: 'casa', label: 'Casa' },
  { id: 'software', label: 'Cloud' },
  { id: 'auto', label: 'Auto & Moto' },
  { id: 'salute', label: 'Salute' },
];

export const AddExpenseModal: React.FC<AddExpenseModalProps> = ({
  open,
  editingExpense,
  allExpenses = [],
  defaultReminderDays,
  people,
  onClose,
  onSave,
  onDelete,
  onUnmarkPaid,
}) => {
  const [step, setStep] = useState<'catalog' | 'form'>('catalog');
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState<ExpenseCategory | 'all' | 'cards'>('all');

  const [name, setName] = useState('');
  const [provider, setProvider] = useState('');
  const [category, setCategory] = useState<ExpenseCategory>('energia');
  const [amount, setAmount] = useState('');
  const [frequency, setFrequency] = useState<ExpenseFrequency>('monthly');
  const [nextDueDate, setNextDueDate] = useState(todayISO());
  const [customDates, setCustomDates] = useState<string[]>([]);
  const [newCustomDate, setNewCustomDate] = useState(todayISO());
  const [color, setColor] = useState(getCategoryColor('altro'));
  const [categoryManuallyPicked, setCategoryManuallyPicked] = useState(false);
  const [categoryAutoHint, setCategoryAutoHint] = useState(false);
  const [iconKey, setIconKey] = useState('receipt');
  const [reminderDays, setReminderDays] = useState(defaultReminderDays);
  const [paymentMethod, setPaymentMethod] = useState('Carta di credito / debito');
  const [autoPay, setAutoPay] = useState(true);
  const [paidBy, setPaidBy] = useState<ExpensePayer>('person1');
  const [payerPaymentMethods, setPayerPaymentMethods] = useState<Record<string, string>>({});
  const [payerCardSelections, setPayerCardSelections] = useState<Record<string, string>>({});
  const [isCreditCard, setIsCreditCard] = useState(false);
  const [cardType, setCardType] = useState<CardType>('credit');
  const [isBusinessCard, setIsBusinessCard] = useState(false);
  const [billingCycleMode, setBillingCycleMode] = useState<BillingCycleMode>('calendar');
  const [billingCycleStartDay, setBillingCycleStartDay] = useState('20');
  const [billingCycleEndDay, setBillingCycleEndDay] = useState('19');
  const [billingCycleMonthOffset, setBillingCycleMonthOffset] = useState(0);
  const [linkedCardId, setLinkedCardId] = useState<string>('');
  const [monthlyAmounts, setMonthlyAmounts] = useState<Record<string, number>>({});
  const [notes, setNotes] = useState('');
  const [active, setActive] = useState(true);

  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [unmarking, setUnmarking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setSearch('');
    setCatFilter('all');

    if (editingExpense) {
      setStep('form');
      setName(editingExpense.name);
      setProvider(editingExpense.provider);
      setCategory(editingExpense.category);
      setAmount(editingExpense.amount.toFixed(2));
      setFrequency(editingExpense.frequency);
      setNextDueDate(editingExpense.nextDueDate);
      setCustomDates(
        editingExpense.frequency === 'custom_dates' && editingExpense.customDates?.length
          ? [...editingExpense.customDates].sort()
          : []
      );
      setColor(getCategoryColor(editingExpense.category));
      setCategoryManuallyPicked(true);
      setCategoryAutoHint(false);
      setIconKey(editingExpense.iconKey);
      setReminderDays(editingExpense.reminderDays);
      setPaymentMethod(normalizePaymentMethod(editingExpense.paymentMethod));
      setAutoPay(
        typeof editingExpense.autoPay === 'boolean'
          ? editingExpense.autoPay
          : defaultAutoPayForMethod(editingExpense.paymentMethod)
      );
      const effectivePayer = getEffectivePayer(editingExpense, people);
      setPaidBy(effectivePayer);
      setPayerPaymentMethods(
        editingExpense.payerPaymentMethods ? { ...editingExpense.payerPaymentMethods } : {}
      );
      const editingIsCard = isCreditCardExpense(editingExpense);
      const editingCardType: CardType =
        editingIsCard && isDebitCard(editingExpense) ? 'debit' : 'credit';
      setIsCreditCard(editingIsCard);
      setCardType(editingCardType);
      setIsBusinessCard(
        editingIsCard && editingCardType !== 'debit' && Boolean(editingExpense.isBusinessCard)
      );
      setBillingCycleMode(editingExpense.billingCycleMode === 'custom' ? 'custom' : 'calendar');
      setBillingCycleStartDay(String(editingExpense.billingCycleStartDay ?? 20));
      setBillingCycleEndDay(String(editingExpense.billingCycleEndDay ?? 19));
      setBillingCycleMonthOffset(editingExpense.billingCycleMonthOffset ?? 0);
      const myCardsForInit = allExpenses.filter(
        (exp) => isCreditCardExpense(exp) && exp.id !== editingExpense.id
      );
      const matchedCards = !editingIsCard
        ? findAllLinkedCardsForExpense(editingExpense, myCardsForInit)
        : [];
      setLinkedCardId(matchedCards[0] ? matchedCards[0].id : '');
      const initialCardSelections: Record<string, string> = {};
      if (!editingIsCard && people.length > 1 && matchedCards.length > 0) {
        const shareUnit = 1 / people.length;
        let personIdx = 0;
        matchedCards.forEach((card) => {
          const ratio = getCardLinkedExpenseRatio(editingExpense, card, people);
          const slots = Math.max(1, Math.min(people.length - personIdx, Math.round(ratio / shareUnit)));
          for (let s = 0; s < slots && personIdx < people.length; s += 1) {
            initialCardSelections[people[personIdx].id] = card.id;
            personIdx += 1;
          }
        });
      }
      setPayerCardSelections(initialCardSelections);
      setMonthlyAmounts(editingExpense.monthlyAmounts ? { ...editingExpense.monthlyAmounts } : {});
      if (editingIsCard) {
        const mk = getCardMonthKey(editingExpense.nextDueDate);
        if (
          editingExpense.monthlyAmounts &&
          Object.prototype.hasOwnProperty.call(editingExpense.monthlyAmounts, mk)
        ) {
          setAmount(editingExpense.monthlyAmounts[mk].toFixed(2));
        }
      }
      setNotes(editingExpense.notes);
      setActive(editingExpense.active);
    } else {
      setStep('catalog');
      setName('');
      setProvider('');
      setCategory('altro');
      setAmount('');
      setFrequency('monthly');
      setNextDueDate(todayISO());
      setCustomDates([]);
      setColor(getCategoryColor('altro'));
      setCategoryManuallyPicked(false);
      setCategoryAutoHint(false);
      setIconKey('receipt');
      setReminderDays(defaultReminderDays);
      setPaymentMethod('Carta di credito / debito');
      setAutoPay(true);
      setPaidBy(people[0]?.id || 'person1');
      setPayerPaymentMethods({});
      setPayerCardSelections({});
      setIsCreditCard(false);
      setCardType('credit');
      setIsBusinessCard(false);
      setBillingCycleMode('calendar');
      setBillingCycleStartDay('20');
      setBillingCycleEndDay('19');
      setBillingCycleMonthOffset(0);
      setLinkedCardId('');
      setMonthlyAmounts({});
      setNotes('');
      setActive(true);
    }
  }, [open, editingExpense, defaultReminderDays, people]);

  const availableCreditCards = useMemo(
    () =>
      allExpenses.filter(
        (exp) => exp.active && isCreditCardExpense(exp) && exp.id !== editingExpense?.id
      ),
    [allExpenses, editingExpense?.id]
  );

  const cyclePreview = useMemo(() => {
    const startNum = Math.min(31, Math.max(1, Math.round(Number(billingCycleStartDay) || 1)));
    const endNum = Math.min(31, Math.max(1, Math.round(Number(billingCycleEndDay) || 31)));
    return getCreditCardCycleWindow(
      {
        billingCycleMode,
        billingCycleStartDay: billingCycleMode === 'custom' ? startNum : 1,
        billingCycleEndDay: billingCycleMode === 'custom' ? endNum : 31,
        billingCycleMonthOffset,
      },
      nextDueDate || todayISO()
    );
  }, [billingCycleMode, billingCycleStartDay, billingCycleEndDay, billingCycleMonthOffset, nextDueDate]);

  const filteredTemplates = useMemo(() => {
    const q = search.trim().toLowerCase();
    return CATALOG_TEMPLATES.filter((t) => {
      if (catFilter === 'cards') {
        if (!t.isCreditCard) return false;
      } else if (catFilter !== 'all' && t.category !== catFilter) {
        return false;
      }
      if (!q) return true;
      return (
        t.name.toLowerCase().includes(q) ||
        t.provider.toLowerCase().includes(q) ||
        t.description.toLowerCase().includes(q) ||
        CATEGORY_MAP[t.category].label.toLowerCase().includes(q)
      );
    });
  }, [search, catFilter]);

  if (!open) return null;

  const applyTemplate = (t: CatalogTemplate) => {
    const pm = normalizePaymentMethod(t.paymentMethod || 'Carta di credito / debito');
    setName(t.name);
    setProvider(t.provider);
    setCategory(t.category);
    setAmount(t.defaultAmount.toFixed(2));
    setFrequency(t.frequency);
    if (t.frequency === 'custom_dates') {
      const dates = (t.customDates && t.customDates.length > 0 ? t.customDates : defaultCondoDates()).sort();
      setCustomDates(dates);
      setNextDueDate(dates[0]);
    } else {
      setCustomDates([]);
      setNextDueDate(todayISO());
    }
    setColor(getCategoryColor(t.category));
    setCategoryManuallyPicked(true);
    setCategoryAutoHint(false);
    setIconKey(t.iconKey);
    setPaymentMethod(pm);
    setAutoPay(typeof t.autoPay === 'boolean' ? t.autoPay : defaultAutoPayForMethod(pm));
    const cardFlag = Boolean(t.isCreditCard);
    const tplCardType: CardType = cardFlag && t.cardType === 'debit' ? 'debit' : 'credit';
    setIsCreditCard(cardFlag);
    setCardType(tplCardType);
    setIsBusinessCard(cardFlag && tplCardType !== 'debit' && Boolean(t.isBusinessCard));
    if (cardFlag) {
      const mode: BillingCycleMode =
        tplCardType !== 'debit' && t.billingCycleMode === 'custom' ? 'custom' : 'calendar';
      setBillingCycleMode(mode);
      setBillingCycleStartDay(String(t.billingCycleStartDay ?? (mode === 'custom' ? 20 : 1)));
      setBillingCycleEndDay(String(t.billingCycleEndDay ?? (mode === 'custom' ? 19 : 31)));
      setBillingCycleMonthOffset(tplCardType === 'debit' ? 0 : (t.billingCycleMonthOffset ?? 0));
      setLinkedCardId('');
      setPayerCardSelections({});
      setMonthlyAmounts({});
    } else {
      setBillingCycleMode('calendar');
      setBillingCycleStartDay('20');
      setBillingCycleEndDay('19');
      setBillingCycleMonthOffset(0);
      setMonthlyAmounts({});
    }
    setNotes('');
    setActive(true);
    setStep('form');
  };

  const maybeAutoDetectCategory = (nextName: string, nextProvider: string) => {
    if (categoryManuallyPicked) return;
    const detected = detectCategoryFromExpense(nextName, nextProvider);
    if (detected) {
      setCategory(detected);
      setColor(getCategoryColor(detected));
      setCategoryAutoHint(true);
    } else {
      setCategoryAutoHint(false);
    }
  };

  const handleCategoryChange = (nextCategory: ExpenseCategory) => {
    setCategory(nextCategory);
    setColor(getCategoryColor(nextCategory));
    setCategoryManuallyPicked(true);
    setCategoryAutoHint(false);
  };

  const handlePaymentMethodChange = (nextMethod: string) => {
    setPaymentMethod(nextMethod);
    setAutoPay(defaultAutoPayForMethod(nextMethod));
  };

  const handleFrequencyChange = (nextFreq: ExpenseFrequency) => {
    setFrequency(nextFreq);
    if (nextFreq === 'custom_dates' && customDates.length === 0) {
      const preset = defaultCondoDates();
      setCustomDates(preset);
      setNextDueDate(preset[0]);
    }
  };

  const addCustomDate = () => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(newCustomDate)) return;
    if (customDates.includes(newCustomDate) || customDates.length >= 24) return;
    const next = [...customDates, newCustomDate].sort();
    setCustomDates(next);
    setNextDueDate(next[0]);
  };

  const removeCustomDate = (dateToRemove: string) => {
    const next = customDates.filter((d) => d !== dateToRemove);
    setCustomDates(next);
    if (next.length > 0) setNextDueDate(next[0]);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const parsedAmount = Number(amount.replace(',', '.'));
    if (!name.trim()) {
      setError('Inserisci il nome della spesa.');
      return;
    }
    if (!Number.isFinite(parsedAmount) || (isCreditCard ? parsedAmount < 0 : parsedAmount <= 0)) {
      setError(
        isCreditCard
          ? 'Inserisci un importo valido (0 € o superiore).'
          : 'Inserisci un importo valido maggiore di 0 €.'
      );
      return;
    }
    if (frequency === 'custom_dates' && customDates.length === 0) {
      setError('Aggiungi almeno una data di scadenza.');
      return;
    }

    const sortedDates = [...customDates].sort();
    const resolvedNextDue =
      frequency === 'custom_dates' ? sortedDates[0] : nextDueDate;

    const cleanStartDay = Math.min(31, Math.max(1, Math.round(Number(billingCycleStartDay) || 20)));
    const cleanEndDay = Math.min(31, Math.max(1, Math.round(Number(billingCycleEndDay) || 19)));
    const monthKey = getCardMonthKey(resolvedNextDue);
    const nextMonthlyAmounts = isCreditCard
      ? { ...monthlyAmounts, [monthKey]: Number(parsedAmount.toFixed(2)) }
      : undefined;
    const resolvedAmount = isCreditCard
      ? parsedAmount > 0
        ? Number(parsedAmount.toFixed(2))
        : Math.max(0.01, editingExpense?.amount || 0.01)
      : Number(parsedAmount.toFixed(2));

    const effectiveIsDebit = isCreditCard && cardType === 'debit';
    const isSharedSplit = !isCreditCard && people.length > 1 && paidBy === 'shared';

    const cleanPayerMethods: Record<string, string> = {};
    if (isSharedSplit) {
      people.forEach((p) => {
        const chosen = (payerPaymentMethods[p.id] || paymentMethod).trim();
        if (chosen) cleanPayerMethods[p.id] = chosen.slice(0, 50);
      });
    }

    const privateCardAllocations: Record<string, number> = {};
    if (!isCreditCard) {
      if (isSharedSplit) {
        const share = 1 / people.length;
        people.forEach((p) => {
          const cid = payerCardSelections[p.id];
          if (cid && availableCreditCards.some((c) => c.id === cid)) {
            privateCardAllocations[cid] = Math.min(
              1,
              Number(((privateCardAllocations[cid] || 0) + share).toFixed(4))
            );
          }
        });
      } else if (linkedCardId && availableCreditCards.some((c) => c.id === linkedCardId)) {
        privateCardAllocations[linkedCardId] = 1;
      }
    }

    const resolvedLastPaidDate =
      effectiveIsDebit && resolvedNextDue.slice(0, 7) === todayISO().slice(0, 7)
        ? todayISO()
        : editingExpense?.lastPaidDate || null;

    setSaving(true);
    try {
      await onSave(
        {
          name: name.trim(),
          provider: provider.trim() || name.trim(),
          category,
          amount: resolvedAmount,
          currency: 'EUR',
          frequency,
          nextDueDate: resolvedNextDue,
          customDates: frequency === 'custom_dates' ? sortedDates : [],
          lastPaidDate: resolvedLastPaidDate,
          color,
          iconKey,
          reminderDays,
          paymentMethod,
          autoPay: effectiveIsDebit ? true : autoPay,
          paidBy,
          payerPaymentMethods:
            isSharedSplit && Object.keys(cleanPayerMethods).length > 0
              ? cleanPayerMethods
              : undefined,
          isCreditCard: isCreditCard || false,
          cardType: isCreditCard ? cardType : undefined,
          isBusinessCard: isCreditCard && !effectiveIsDebit ? isBusinessCard : false,
          monthlyAmounts: nextMonthlyAmounts,
          billingCycleMode: isCreditCard
            ? effectiveIsDebit
              ? 'calendar'
              : billingCycleMode
            : undefined,
          billingCycleStartDay: isCreditCard
            ? !effectiveIsDebit && billingCycleMode === 'custom'
              ? cleanStartDay
              : 1
            : undefined,
          billingCycleEndDay: isCreditCard
            ? !effectiveIsDebit && billingCycleMode === 'custom'
              ? cleanEndDay
              : 31
            : undefined,
          billingCycleMonthOffset: isCreditCard
            ? effectiveIsDebit
              ? 0
              : billingCycleMonthOffset
            : undefined,
          linkedCardId: isCreditCard ? null : editingExpense?.linkedCardId ?? null,
          notes: notes.trim(),
          active,
        },
        editingExpense?.id,
        isCreditCard ? undefined : privateCardAllocations
      );
      onClose();
    } catch {
      setError('Impossibile salvare la spesa. Riprova.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!editingExpense || !onDelete) return;
    setDeleting(true);
    try {
      await onDelete(editingExpense.id);
      onClose();
    } catch {
      setError('Impossibile eliminare la spesa.');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/45 backdrop-blur-[2px] flex items-end sm:items-center justify-center sm:p-4 overflow-x-hidden"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg max-h-[92vh] bg-white dark:bg-[#1B1F26] rounded-t-3xl sm:rounded-3xl flex flex-col overflow-hidden shadow-2xl border border-[#E8ECF2] dark:border-[#2C333F]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 px-5 pt-5 pb-3 border-b border-[#E8ECF2] dark:border-[#2C333F] shrink-0">
          <div className="min-w-0">
            <h2 className="font-display font-bold text-lg text-[#1F2328] dark:text-[#F1F3F5] truncate">
              {editingExpense
                ? 'Modifica spesa'
                : step === 'catalog'
                ? 'Nuova spesa'
                : 'Dettagli spesa'}
            </h2>
            {!editingExpense && step === 'form' && (
              <button
                type="button"
                onClick={() => setStep('catalog')}
                className="text-xs font-medium text-[#5A98C4] hover:underline mt-0.5"
              >
                ← Torna al catalogo servizi
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Chiudi"
            className="w-10 h-10 rounded-full flex items-center justify-center text-[#6E7681] hover:bg-[#F0F2F5] dark:hover:bg-[#232830] shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {step === 'catalog' ? (
          <div className="flex-1 overflow-y-auto overflow-x-hidden px-5 py-4 space-y-4">
            <div className="relative">
              <Search className="w-4 h-4 text-[#878F9A] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Cerca NeN, Enel, Iliad, Netflix, banca…"
                className="w-full min-h-[44px] pl-10 pr-4 rounded-2xl bg-[#F4F5F8] dark:bg-[#232830] text-sm text-[#1F2328] dark:text-[#F1F3F5] placeholder:text-[#878F9A] focus:outline-none focus:ring-2 focus:ring-[#1F2328]/15 dark:focus:ring-white/20"
              />
            </div>

            <div className="flex flex-wrap gap-1.5">
              {MODAL_CATS.map((cat) => {
                const selected = catFilter === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setCatFilter(cat.id)}
                    className={`min-h-[34px] px-3 rounded-xl text-xs font-semibold transition-colors ${
                      selected
                        ? 'bg-[#1F2328] dark:bg-[#F1F3F5] text-white dark:text-[#111317]'
                        : 'bg-[#F4F5F8] dark:bg-[#232830] text-[#6E7681] dark:text-[#9AA3AF] hover:bg-[#E9ECF1] dark:hover:bg-[#2C333F]'
                    }`}
                  >
                    {cat.label}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => setStep('form')}
              className="w-full min-h-[48px] px-4 rounded-2xl border border-dashed border-[#CBD2DC] dark:border-[#3A4352] text-[#1F2328] dark:text-[#F1F3F5] text-sm font-semibold flex items-center justify-center gap-2 hover:bg-[#F6F7F9] dark:hover:bg-[#232830] transition-colors"
            >
              <Plus className="w-4 h-4" />
              <span>Crea spesa personalizzata</span>
            </button>

            <div className="grid grid-cols-2 gap-2 pb-2">
              {filteredTemplates.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => applyTemplate(t)}
                  style={{ backgroundColor: t.color }}
                  className="text-left rounded-2xl px-3 py-2.5 text-white flex items-center gap-2.5 min-h-[60px] active:scale-[0.98] transition-transform min-w-0"
                >
                  <ProviderBadge
                    iconKey={t.iconKey}
                    name={t.name}
                    provider={t.provider}
                    category={t.category}
                    size="sm"
                    surface="bare"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="font-display font-semibold text-[13px] leading-tight truncate">
                      {t.name}
                    </div>
                    <div className="text-[11px] text-white/80 truncate mt-0.5 tabular-nums">
                      {t.frequency === 'custom_dates'
                        ? 'Date fisse'
                        : FREQUENCY_META[t.frequency].label}
                    </div>
                  </div>
                </button>
              ))}
            </div>

            {filteredTemplates.length === 0 && (
              <p className="text-center text-sm text-[#878F9A] py-6">
                Nessun servizio trovato. Usa il tasto “Crea spesa personalizzata”.
              </p>
            )}
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto overflow-x-hidden px-5 py-4 space-y-4">
            <div
              style={{ backgroundColor: color }}
              className="rounded-2xl px-4 py-3 text-white flex items-center justify-between gap-3"
            >
              <div className="flex items-center gap-3 min-w-0">
                <ProviderBadge
                  iconKey={iconKey}
                  name={name || 'Spesa'}
                  provider={provider}
                  category={category}
                  size="md"
                  surface="bare"
                />
                <div className="min-w-0">
                  <div className="font-display font-semibold text-[15px] truncate">
                    {name.trim() || 'Nuova spesa'}
                  </div>
                  <div className="text-xs text-white/80 truncate">
                    {CATEGORY_MAP[category].shortLabel} ·{' '}
                    {frequency === 'custom_dates'
                      ? `${customDates.length} date/anno`
                      : FREQUENCY_META[frequency].label}
                  </div>
                </div>
              </div>
              <div className="font-display font-bold text-lg tabular-nums shrink-0">
                {formatEUR(Number(amount.replace(',', '.')) || 0)}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="block">
                <span className="text-xs font-semibold text-[#6E7681] dark:text-[#9AA3AF] block mb-1">
                  Nome spesa
                </span>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => {
                    const nextName = e.target.value;
                    setName(nextName);
                    maybeAutoDetectCategory(nextName, provider);
                  }}
                  placeholder="es. Netflix, Amex, Mutuo, Bollo…"
                  required
                  className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#F4F5F8] dark:bg-[#232830] text-sm text-[#1F2328] dark:text-[#F1F3F5] focus:outline-none focus:ring-2 focus:ring-[#1F2328]/15 dark:focus:ring-white/20"
                />
              </label>

              <label className="block">
                <span className="text-xs font-semibold text-[#6E7681] dark:text-[#9AA3AF] block mb-1">
                  {isCreditCard
                    ? cardType === 'debit'
                      ? 'Spese del mese (€)'
                      : 'Estratto del mese (€)'
                    : 'Importo (€)'}
                </span>
                <input
                  type="number"
                  step="0.01"
                  min={isCreditCard ? '0' : '0.01'}
                  inputMode="decimal"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  placeholder="0.00"
                  required
                  className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#F4F5F8] dark:bg-[#232830] text-sm text-[#1F2328] dark:text-[#F1F3F5] tabular-nums focus:outline-none focus:ring-2 focus:ring-[#1F2328]/15 dark:focus:ring-white/20"
                />
              </label>
            </div>

            {(() => {
              const lowerName = `${name} ${provider}`.toLowerCase();
              const isBollo = /bollo|tassa auto/.test(lowerName);
              const isInsurance = /assicur|rca|polizz/.test(lowerName);
              const defaultGroup =
                category === 'finanza' || isCreditCard
                  ? 'banks'
                  : isBollo
                    ? 'regions'
                    : isInsurance
                      ? 'insurers'
                      : category === 'auto'
                        ? 'cars'
                        : 'all';
              return (
                <SavedLogoPicker
                  selectedKey={iconKey}
                  defaultGroup={defaultGroup}
                  onSelect={(opt) => {
                    setIconKey(opt.key);
                    if (!provider.trim() || category === 'finanza' || isCreditCard) {
                      setProvider(opt.provider);
                    }
                  }}
                  onReset={() => setIconKey('receipt')}
                  title={isCreditCard ? 'Logo banca / carta' : 'Logo salvato nell’app'}
                />
              );
            })()}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="block">
                <span className="text-xs font-semibold text-[#6E7681] dark:text-[#9AA3AF] block mb-1">
                  Categoria
                </span>
                <select
                  value={category}
                  onChange={(e) => handleCategoryChange(e.target.value as ExpenseCategory)}
                  className="w-full min-h-[44px] px-3 rounded-xl bg-[#F4F5F8] dark:bg-[#232830] text-sm text-[#1F2328] dark:text-[#F1F3F5] focus:outline-none"
                >
                  {CATEGORIES.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.label}
                    </option>
                  ))}
                </select>
                {categoryAutoHint && (
                  <span className="block text-[11px] text-[#3D9A6B] dark:text-[#6EC296] mt-1 font-medium">
                    Categoria rilevata automaticamente
                  </span>
                )}
              </label>

              <label className="block">
                <span className="text-xs font-semibold text-[#6E7681] dark:text-[#9AA3AF] block mb-1">
                  Frequenza
                </span>
                <select
                  value={frequency}
                  onChange={(e) => handleFrequencyChange(e.target.value as ExpenseFrequency)}
                  className="w-full min-h-[44px] px-3 rounded-xl bg-[#F4F5F8] dark:bg-[#232830] text-sm text-[#1F2328] dark:text-[#F1F3F5] focus:outline-none"
                >
                  {(Object.keys(FREQUENCY_META) as ExpenseFrequency[]).map((key) => (
                    <option key={key} value={key}>
                      {FREQUENCY_META[key].label}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            {frequency === 'custom_dates' ? (
              <div className="rounded-2xl bg-[#F4F5F8] dark:bg-[#232830] p-3.5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[#1F2328] dark:text-[#F1F3F5] flex items-center gap-1.5">
                    <CalendarDays className="w-4 h-4 text-[#5A98C4]" />
                    Date precise dell’anno ({customDates.length})
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      const preset = defaultCondoDates();
                      setCustomDates(preset);
                      setNextDueDate(preset[0]);
                    }}
                    className="text-[11px] font-semibold text-[#5A98C4] hover:underline shrink-0"
                  >
                    Preset 5 rate
                  </button>
                </div>

                <div className="flex items-center gap-2">
                  <input
                    type="date"
                    value={newCustomDate}
                    onChange={(e) => setNewCustomDate(e.target.value)}
                    className="flex-1 min-w-0 min-h-[42px] px-3 rounded-xl bg-white dark:bg-[#1B1F26] text-sm text-[#1F2328] dark:text-[#F1F3F5] border border-[#E3E7EE] dark:border-[#343C4A]"
                  />
                  <button
                    type="button"
                    onClick={addCustomDate}
                    className="min-h-[42px] px-3.5 rounded-xl bg-[#1F2328] dark:bg-[#F1F3F5] text-white dark:text-[#111317] text-xs font-semibold shrink-0"
                  >
                    Aggiungi
                  </button>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {customDates.map((d) => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => removeCustomDate(d)}
                      className="inline-flex items-center gap-1.5 min-h-[32px] px-2.5 rounded-lg bg-white dark:bg-[#1B1F26] border border-[#E3E7EE] dark:border-[#343C4A] text-xs font-medium text-[#1F2328] dark:text-[#E5E7EB] tabular-nums"
                      title="Rimuovi data"
                    >
                      <span>{formatDateIT(d)}</span>
                      <X className="w-3 h-3 text-[#878F9A]" />
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block">
                  <span className="text-xs font-semibold text-[#6E7681] dark:text-[#9AA3AF] block mb-1">
                    {frequency === 'one_time' ? 'Data di scadenza' : 'Prossima scadenza'}
                  </span>
                  <input
                    type="date"
                    value={nextDueDate}
                    onChange={(e) => setNextDueDate(e.target.value)}
                    required
                    className="w-full min-h-[44px] px-3 rounded-xl bg-[#F4F5F8] dark:bg-[#232830] text-sm text-[#1F2328] dark:text-[#F1F3F5] focus:outline-none"
                  />
                  {frequency === 'one_time' && (
                    <span className="block text-[11px] text-[#6E7681] dark:text-[#9AA3AF] mt-1">
                      Spesa singola: non si ripete nei mesi o anni successivi.
                    </span>
                  )}
                </label>

                <label className="block">
                  <span className="text-xs font-semibold text-[#6E7681] dark:text-[#9AA3AF] block mb-1">
                    Promemoria (giorni prima)
                  </span>
                  <input
                    type="number"
                    min="0"
                    max="30"
                    value={reminderDays}
                    onChange={(e) => setReminderDays(Math.max(0, Math.min(30, Number(e.target.value) || 0)))}
                    className="w-full min-h-[44px] px-3 rounded-xl bg-[#F4F5F8] dark:bg-[#232830] text-sm text-[#1F2328] dark:text-[#F1F3F5] tabular-nums focus:outline-none"
                  />
                </label>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="block">
                <span className="text-xs font-semibold text-[#6E7681] dark:text-[#9AA3AF] block mb-1">
                  Operatore / Banca
                </span>
                <input
                  type="text"
                  value={provider}
                  onChange={(e) => {
                    const nextProvider = e.target.value;
                    setProvider(nextProvider);
                    maybeAutoDetectCategory(name, nextProvider);
                  }}
                  placeholder="es. Intesa Sanpaolo, Deutsche Bank…"
                  className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#F4F5F8] dark:bg-[#232830] text-sm text-[#1F2328] dark:text-[#F1F3F5] focus:outline-none"
                />
              </label>

              <label className="block">
                <span className="text-xs font-semibold text-[#6E7681] dark:text-[#9AA3AF] block mb-1">
                  Metodo di pagamento
                </span>
                <select
                  value={paymentMethod}
                  onChange={(e) => handlePaymentMethodChange(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-xl bg-[#F4F5F8] dark:bg-[#232830] text-sm text-[#1F2328] dark:text-[#F1F3F5] focus:outline-none"
                >
                  {PAYMENT_METHODS.map((pm) => (
                    <option key={pm} value={pm}>
                      {pm}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className="rounded-2xl bg-[#F4F5F8] dark:bg-[#232830] p-3.5 space-y-3">
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-[#1F2328] dark:text-[#F1F3F5]">
                    Carta di credito o debito
                  </div>
                  <div className="text-xs text-[#6E7681] dark:text-[#9AA3AF] leading-snug mt-0.5">
                    {isCreditCard
                      ? cardType === 'debit'
                        ? 'Addebito diretto immediato ogni volta che aggiorni le spese.'
                        : 'Scala in automatico le spese fisse collegate nel ciclo contabile.'
                      : 'Attiva per gestire una carta nella sezione Carte.'}
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={isCreditCard}
                  aria-label="Carta di credito o debito"
                  onClick={() => {
                    setIsCreditCard((prev) => {
                      const next = !prev;
                      if (next) {
                        setLinkedCardId('');
                        setPayerCardSelections({});
                        setCategory('finanza');
                        setColor(getCategoryColor('finanza'));
                        setFrequency('monthly');
                      }
                      return next;
                    });
                  }}
                  className={`relative w-12 h-7 rounded-full transition-colors shrink-0 ${
                    isCreditCard ? 'bg-[#4E9A74]' : 'bg-[#CBD2DC] dark:bg-[#404958]'
                  }`}
                >
                  <span
                    className={`absolute top-1 left-1 w-5 h-5 rounded-full bg-white shadow transition-transform ${
                      isCreditCard ? 'translate-x-5' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>

              {isCreditCard && (
                <div className="pt-2.5 border-t border-[#E3E7EE] dark:border-[#343C4A] space-y-2.5">
                  <div className="grid grid-cols-2 gap-1.5 bg-white dark:bg-[#1B1F26] rounded-xl p-1 border border-[#E3E7EE] dark:border-[#343C4A]">
                    <button
                      type="button"
                      onClick={() => setCardType('credit')}
                      className={`min-h-[34px] px-2.5 rounded-lg text-xs font-semibold transition-colors ${
                        cardType === 'credit'
                          ? 'bg-[#1F2328] dark:bg-[#F1F3F5] text-white dark:text-[#111317]'
                          : 'text-[#6E7681] dark:text-[#9AA3AF]'
                      }`}
                    >
                      Carta di credito
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setCardType('debit');
                        setIsBusinessCard(false);
                        setBillingCycleMode('calendar');
                        setBillingCycleMonthOffset(0);
                        setPaymentMethod('Addebito diretto');
                        setAutoPay(true);
                      }}
                      className={`min-h-[34px] px-2.5 rounded-lg text-xs font-semibold transition-colors ${
                        cardType === 'debit'
                          ? 'bg-[#1F2328] dark:bg-[#F1F3F5] text-white dark:text-[#111317]'
                          : 'text-[#6E7681] dark:text-[#9AA3AF]'
                      }`}
                    >
                      Carta di debito
                    </button>
                  </div>

                  {cardType === 'debit' ? (
                    <div className="rounded-xl bg-[#EDF5FC] dark:bg-[#1B2B3B] border border-[#CFE2F4] dark:border-[#2C4661] px-3 py-2.5 text-[11px] font-medium text-[#2A629A] dark:text-[#86BCEE] leading-snug">
                      Addebito diretto: nessun ciclo differito. Ogni modifica alle spese del mese scala subito l’importo dal budget del mese corrente.
                    </div>
                  ) : (
                    <>
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <span className="text-xs font-semibold text-[#1F2328] dark:text-[#F1F3F5]">
                          Ciclo contabile
                        </span>
                        <div className="inline-flex bg-white dark:bg-[#1B1F26] rounded-xl p-0.5 border border-[#E3E7EE] dark:border-[#343C4A]">
                          <button
                            type="button"
                            onClick={() => setBillingCycleMode('calendar')}
                            className={`min-h-[30px] px-3 rounded-lg text-xs font-semibold transition-colors ${
                              billingCycleMode === 'calendar'
                                ? 'bg-[#1F2328] dark:bg-[#F1F3F5] text-white dark:text-[#111317]'
                                : 'text-[#6E7681] dark:text-[#9AA3AF]'
                            }`}
                          >
                            1–31
                          </button>
                          <button
                            type="button"
                            onClick={() => setBillingCycleMode('custom')}
                            className={`min-h-[30px] px-3 rounded-lg text-xs font-semibold transition-colors ${
                              billingCycleMode === 'custom'
                                ? 'bg-[#1F2328] dark:bg-[#F1F3F5] text-white dark:text-[#111317]'
                                : 'text-[#6E7681] dark:text-[#9AA3AF]'
                            }`}
                          >
                            Personalizzato
                          </button>
                        </div>
                      </div>

                      {billingCycleMode === 'custom' && (
                        <div className="grid grid-cols-2 gap-2.5">
                          <label className="block">
                            <span className="text-[11px] font-semibold text-[#6E7681] dark:text-[#9AA3AF] block mb-1">
                              Giorno inizio (es. 20)
                            </span>
                            <input
                              type="number"
                              min="1"
                              max="31"
                              value={billingCycleStartDay}
                              onChange={(e) => setBillingCycleStartDay(e.target.value)}
                              className="w-full min-h-[40px] px-3 rounded-xl bg-white dark:bg-[#1B1F26] text-sm font-semibold tabular-nums text-[#1F2328] dark:text-[#F1F3F5] border border-[#E3E7EE] dark:border-[#343C4A]"
                            />
                          </label>
                          <label className="block">
                            <span className="text-[11px] font-semibold text-[#6E7681] dark:text-[#9AA3AF] block mb-1">
                              Giorno chiusura (es. 19)
                            </span>
                            <input
                              type="number"
                              min="1"
                              max="31"
                              value={billingCycleEndDay}
                              onChange={(e) => setBillingCycleEndDay(e.target.value)}
                              className="w-full min-h-[40px] px-3 rounded-xl bg-white dark:bg-[#1B1F26] text-sm font-semibold tabular-nums text-[#1F2328] dark:text-[#F1F3F5] border border-[#E3E7EE] dark:border-[#343C4A]"
                            />
                          </label>
                        </div>
                      )}

                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-[#1F2328] dark:text-[#F1F3F5]">
                          Carta Business (addebito differito)
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setIsBusinessCard((prev) => {
                              const next = !prev;
                              if (next && billingCycleMonthOffset === 0) setBillingCycleMonthOffset(-1);
                              if (!next) setBillingCycleMonthOffset(0);
                              return next;
                            });
                          }}
                          className={`min-h-[30px] px-3 rounded-xl text-xs font-semibold border transition-colors ${
                            isBusinessCard
                              ? 'bg-[#1F2328] dark:bg-[#F1F3F5] text-white dark:text-[#111317] border-transparent'
                              : 'bg-white dark:bg-[#1B1F26] text-[#6E7681] dark:text-[#9AA3AF] border-[#E3E7EE] dark:border-[#343C4A]'
                          }`}
                        >
                          {isBusinessCard ? 'Business: ON' : 'Standard'}
                        </button>
                      </div>

                      <label className="block space-y-1">
                        <span className="text-[11px] font-semibold text-[#6E7681] dark:text-[#9AA3AF]">
                          Mese di riferimento ciclo estratto
                        </span>
                        <select
                          value={billingCycleMonthOffset}
                          onChange={(e) => setBillingCycleMonthOffset(Number(e.target.value))}
                          className="w-full min-h-[38px] px-3 rounded-xl bg-white dark:bg-[#1B1F26] text-xs font-semibold text-[#1F2328] dark:text-[#F1F3F5] border border-[#E3E7EE] dark:border-[#343C4A]"
                        >
                          <option value={0}>Standard (ultimo ciclo chiuso)</option>
                          <option value={-1}>1 mese prima (tipico Business)</option>
                          <option value={-2}>2 mesi prima</option>
                          <option value={-3}>3 mesi prima</option>
                          <option value={-4}>4 mesi prima</option>
                          <option value={-5}>5 mesi prima</option>
                          <option value={-6}>6 mesi prima</option>
                          <option value={1}>Mese corrente (+1)</option>
                        </select>
                      </label>

                      <p className="text-[11px] font-medium text-[#3D9A6B] dark:text-[#6EE79A] tabular-nums">
                        Addebito {formatDateIT(nextDueDate)} · Ciclo {cyclePreview.label} (solo l’extra viene scalato alla data di addebito)
                      </p>
                    </>
                  )}
                </div>
              )}

              {!isCreditCard && availableCreditCards.length > 0 && !(people.length > 1 && paidBy === 'shared') && (
                <div className="pt-2.5 border-t border-[#E3E7EE] dark:border-[#343C4A] space-y-1.5">
                  <label className="block">
                    <span className="text-xs font-semibold text-[#1F2328] dark:text-[#F1F3F5] block mb-1">
                      Carta collegata (opzionale)
                    </span>
                    <select
                      value={linkedCardId}
                      onChange={(e) => setLinkedCardId(e.target.value)}
                      className="w-full min-h-[42px] px-3 rounded-xl bg-white dark:bg-[#1B1F26] text-sm text-[#1F2328] dark:text-[#F1F3F5] border border-[#E3E7EE] dark:border-[#343C4A] focus:outline-none"
                    >
                      <option value="">Nessuna carta collegata</option>
                      {availableCreditCards.map((card) => (
                        <option key={card.id} value={card.id}>
                          {card.name} ({isDebitCard(card) ? 'Debito' : 'Credito'})
                        </option>
                      ))}
                    </select>
                  </label>
                  <p className="text-[11px] text-[#6E7681] dark:text-[#9AA3AF] leading-snug">
                    La scadenza originale resta invariata; l’importo verrà scalato dall’estratto della carta nel ciclo corrispondente.
                  </p>
                </div>
              )}
            </div>

            {people.length > 1 && (
              <div className="space-y-2.5">
                <div>
                  <span className="text-xs font-semibold text-[#6E7681] dark:text-[#9AA3AF] block mb-1.5">
                    Chi paga
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {[
                      ...people.map((p) => ({
                        id: p.id,
                        label: p.name,
                        color: p.color,
                      })),
                      {
                        id: 'shared',
                        label: people.length === 2 ? '50 / 50' : 'In comune',
                        color: PAYER_COLORS.shared,
                      },
                    ].map((option) => {
                      const selected = paidBy === option.id;
                      return (
                        <button
                          key={option.id}
                          type="button"
                          onClick={() => setPaidBy(option.id)}
                          className={`min-h-[40px] px-3 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 border transition-colors min-w-0 max-w-full ${
                            selected
                              ? 'bg-[#1F2328] dark:bg-[#F1F3F5] text-white dark:text-[#111317] border-transparent'
                              : 'bg-[#F4F5F8] dark:bg-[#232830] text-[#1F2328] dark:text-[#F1F3F5] border-transparent hover:bg-[#EAECEF] dark:hover:bg-[#2C333F]'
                          }`}
                        >
                          <span
                            style={{ backgroundColor: option.color }}
                            className="w-2.5 h-2.5 rounded-full shrink-0"
                            aria-hidden="true"
                          />
                          <span className="truncate">{option.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {!isCreditCard && paidBy === 'shared' && (
                  <div className="rounded-2xl bg-[#F4F5F8] dark:bg-[#232830] p-3.5 space-y-2.5 border border-[#E3E7EE] dark:border-[#343C4A]">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-[#1F2328] dark:text-[#F1F3F5]">
                        Addebito per persona
                      </span>
                      <span className="text-[11px] font-semibold text-[#6E7681] dark:text-[#9AA3AF] tabular-nums">
                        {formatEUR((Number(amount.replace(',', '.')) || 0) / people.length)} a testa
                      </span>
                    </div>

                    <div className="space-y-2">
                      {people.map((person) => {
                        const selectedMethod = normalizePaymentMethod(
                          payerPaymentMethods[person.id] || paymentMethod
                        );
                        const selectedCard = payerCardSelections[person.id] || '';
                        return (
                          <div
                            key={person.id}
                            className="rounded-xl bg-white dark:bg-[#1B1F26] border border-[#E3E7EE] dark:border-[#343C4A] p-2.5 space-y-2"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1F2328] dark:text-[#F1F3F5] min-w-0">
                                <span
                                  style={{ backgroundColor: person.color }}
                                  className="w-2.5 h-2.5 rounded-full shrink-0"
                                  aria-hidden="true"
                                />
                                <span className="truncate">{person.name}</span>
                              </span>
                              <span className="text-[11px] font-semibold text-[#3D9A6B] dark:text-[#6EC296] tabular-nums shrink-0">
                                {Math.round(100 / people.length)}% ·{' '}
                                {formatEUR((Number(amount.replace(',', '.')) || 0) / people.length)}
                              </span>
                            </div>

                            <div className={`grid gap-2 ${availableCreditCards.length > 0 ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-1'}`}>
                              <label className="block">
                                <span className="sr-only">Metodo di pagamento per {person.name}</span>
                                <select
                                  value={selectedMethod}
                                  onChange={(e) =>
                                    setPayerPaymentMethods((prev) => ({
                                      ...prev,
                                      [person.id]: e.target.value,
                                    }))
                                  }
                                  className="w-full min-h-[38px] px-2.5 rounded-lg bg-[#F4F5F8] dark:bg-[#232830] text-xs font-medium text-[#1F2328] dark:text-[#F1F3F5] focus:outline-none"
                                >
                                  {PAYMENT_METHODS.map((pm) => (
                                    <option key={pm} value={pm}>
                                      {pm}
                                    </option>
                                  ))}
                                </select>
                              </label>

                              {availableCreditCards.length > 0 && (
                                <label className="block">
                                  <span className="sr-only">Carta privata per {person.name}</span>
                                  <select
                                    value={selectedCard}
                                    onChange={(e) =>
                                      setPayerCardSelections((prev) => ({
                                        ...prev,
                                        [person.id]: e.target.value,
                                      }))
                                    }
                                    className="w-full min-h-[38px] px-2.5 rounded-lg bg-[#F4F5F8] dark:bg-[#232830] text-xs font-medium text-[#1F2328] dark:text-[#F1F3F5] focus:outline-none"
                                  >
                                    <option value="">Nessuna carta (altro mezzo)</option>
                                    {availableCreditCards.map((card) => (
                                      <option key={card.id} value={card.id}>
                                        {card.name} ({isDebitCard(card) ? 'Debito' : 'Credito'})
                                      </option>
                                    ))}
                                  </select>
                                </label>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    <p className="text-[11px] text-[#6E7681] dark:text-[#9AA3AF] leading-snug">
                      Ogni quota può essere collegata a una carta diversa o pagata con altro mezzo. I collegamenti alle tue carte restano privati.
                    </p>
                  </div>
                )}
              </div>
            )}

            <div className="rounded-2xl bg-[#F4F5F8] dark:bg-[#232830] px-4 py-3 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-sm font-semibold text-[#1F2328] dark:text-[#F1F3F5]">
                  Pagamento automatico alla scadenza
                </div>
                <div className="text-xs text-[#6E7681] dark:text-[#9AA3AF] leading-snug mt-0.5">
                  {autoPay
                    ? 'Si aggiorna da solo il giorno della scadenza senza spunta.'
                    : 'Richiede conferma manuale con la spunta “Pagata”.'}
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={autoPay}
                aria-label="Pagamento automatico alla scadenza"
                onClick={() => setAutoPay((prev) => !prev)}
                className={`relative w-12 h-7 rounded-full transition-colors shrink-0 ${
                  autoPay ? 'bg-[#4E9A74]' : 'bg-[#CBD2DC] dark:bg-[#404958]'
                }`}
              >
                <span
                  className={`absolute top-1 left-1 w-5 h-5 rounded-full bg-white shadow transition-transform ${
                    autoPay ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>

            {editingExpense && editingExpense.lastPaidDate && onUnmarkPaid && (
              <div className="rounded-2xl bg-[#FFF6EC] dark:bg-[#2F261B] border border-[#F2DCC2] dark:border-[#4A3B28] px-4 py-3 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-[#9C5F1C] dark:text-[#F0B46C]">
                    Ultima conferma pagamento
                  </div>
                  <div className="text-sm font-semibold text-[#1F2328] dark:text-[#F1F3F5] tabular-nums mt-0.5">
                    {formatDateIT(editingExpense.lastPaidDate)}
                  </div>
                </div>
                <button
                  type="button"
                  disabled={unmarking}
                  onClick={async () => {
                    setUnmarking(true);
                    setError(null);
                    try {
                      await onUnmarkPaid(editingExpense);
                      onClose();
                    } catch {
                      setError('Impossibile rimuovere la conferma di pagamento.');
                    } finally {
                      setUnmarking(false);
                    }
                  }}
                  className="min-h-[38px] px-3 rounded-xl bg-white dark:bg-[#1B1F26] border border-[#E6CBA8] dark:border-[#5C4930] text-[#9C5F1C] dark:text-[#F0B46C] text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 active:scale-[0.97] transition-transform disabled:opacity-60"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>{unmarking ? 'Attendi…' : 'Rimuovi pagato'}</span>
                </button>
              </div>
            )}

            <div className="rounded-2xl bg-[#F4F5F8] dark:bg-[#232830] px-4 py-3 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-xs font-semibold text-[#6E7681] dark:text-[#9AA3AF]">
                  Colore categoria
                </div>
                <div className="text-sm font-semibold text-[#1F2328] dark:text-[#F1F3F5] mt-0.5">
                  {CATEGORY_MAP[category].label}
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <span
                  style={{ backgroundColor: getCategoryColor(category) }}
                  className="w-7 h-7 rounded-full shadow-sm"
                  aria-hidden="true"
                />
                <span className="text-xs font-medium text-[#6E7681] dark:text-[#9AA3AF]">
                  Univoco
                </span>
              </div>
            </div>

            <label className="block">
              <span className="text-xs font-semibold text-[#6E7681] dark:text-[#9AA3AF] block mb-1">
                Note (opzionale)
              </span>
              <textarea
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Codice contratto, IBAN, dettagli rata…"
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#F4F5F8] dark:bg-[#232830] text-sm text-[#1F2328] dark:text-[#F1F3F5] focus:outline-none resize-none"
              />
            </label>

            {error && (
              <p className="text-xs font-semibold text-[#D65A63]">{error}</p>
            )}

            <div className="flex items-center gap-2.5 pt-2 pb-1">
              {editingExpense && onDelete && (
                <button
                  type="button"
                  disabled={deleting}
                  onClick={handleDelete}
                  aria-label="Elimina spesa"
                  className="min-h-[48px] w-12 rounded-2xl bg-[#FDECEC] dark:bg-[#3A2225] text-[#D65A63] flex items-center justify-center shrink-0 active:scale-[0.97] transition-transform"
                >
                  <Trash2 className="w-5 h-5" />
                </button>
              )}
              <button
                type="submit"
                disabled={saving}
                className="flex-1 min-h-[48px] rounded-2xl bg-[#1F2328] dark:bg-[#F1F3F5] text-white dark:text-[#111317] font-semibold text-sm active:scale-[0.98] transition-transform disabled:opacity-60"
              >
                {saving
                  ? 'Salvataggio…'
                  : editingExpense
                  ? 'Salva modifiche'
                  : 'Aggiungi spesa'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
