import React, { useMemo, useState } from 'react';
import {
  Calendar,
  Check,
  ChevronLeft,
  ChevronRight,
  CreditCard,
  Link2,
  Lock,
  Pause,
  Pencil,
  Play,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import {
  CARD_NETWORK_PICKER_OPTIONS,
  CATALOG_TEMPLATES,
  getCategoryColor,
} from '../data/catalog';
import {
  BillingCycleMode,
  CardType,
  CatalogTemplate,
  Expense,
  ExpenseDraft,
  PersonEntry,
} from '../types/expense';
import {
  CardStatementStatus,
  formatDateIT,
  formatEUR,
  formatShortDateIT,
  getBillingCycleRuleLabel,
  getCardLinkedExpenseRatio,
  getDefaultCardStatementIndex,
  getEffectivePayer,
  getMonthLabel,
  getOverlappingCardStatements,
  getRawCardStatementAmount,
  isCreditCardExpense,
  isCrossMonthBillingCycle,
  isDebitCard,
  isExpenseLinkedToCard,
  resolveCardStatementDueForPurchaseDate,
  todayISO,
} from '../utils/calculations';
import { PaymentNetworkLogo, ProviderBadge } from './BrandIcon';
import { SavedLogoPicker } from './SavedLogoPicker';

function formatDebitDate(iso: string, selectedYear: number): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return '—';
  const yr = Number(iso.slice(0, 4));
  return yr !== selectedYear ? formatDateIT(iso) : formatShortDateIT(iso);
}

function statementStatusClasses(status: CardStatementStatus['id']): string {
  switch (status) {
    case 'in_progress':
      return 'bg-[#E9F5EE] dark:bg-[#192820] text-[#3D9A6B] dark:text-[#6EE79A]';
    case 'closed':
      return 'bg-[#FEF3C7] dark:bg-[#3A2E16] text-[#B45309] dark:text-[#FBBF24]';
    case 'debited':
      return 'bg-[#ECEFF4] dark:bg-[#232833] text-[#6E7681] dark:text-[#9AA3AF]';
    case 'direct_debit':
    case 'upcoming':
    default:
      return 'bg-[#E8F1FA] dark:bg-[#1B2B3A] text-[#2F6EA1] dark:text-[#74B3E8]';
  }
}

const CYCLE_OFFSET_OPTIONS: { value: number; label: string }[] = [
  { value: 0, label: 'Standard (stesso mese di chiusura)' },
  { value: -1, label: 'Differito -1 mese (tipico Business)' },
  { value: -2, label: 'Differito -2 mesi' },
  { value: -3, label: 'Differito -3 mesi' },
  { value: -4, label: 'Differito -4 mesi' },
  { value: -5, label: 'Differito -5 mesi' },
  { value: -6, label: 'Differito -6 mesi' },
  { value: 1, label: 'Anticipato +1 mese' },
];

function clampMonthOffset(val: number): number {
  if (!Number.isFinite(val)) return 0;
  return Math.min(1, Math.max(-6, Math.round(val)));
}

interface CreditCardsViewProps {
  expenses: Expense[];
  people: PersonEntry[];
  activeGroupName?: string | null;
  defaultReminderDays: number;
  selectedPeriod: { year: number; month: number };
  onChangePeriod: (period: { year: number; month: number }) => void;
  onSaveCard: (draft: ExpenseDraft, editingId?: string) => Promise<void>;
  onQuickUpdateCardAmount: (
    card: Expense,
    monthKey: string,
    rawAmount: number,
    overrideDateISO?: string
  ) => Promise<void>;
  onToggleLinkExpense: (
    expense: Expense,
    cardId: string,
    ratio: number | null
  ) => Promise<void>;
  onDeleteCard: (cardId: string) => Promise<void>;
}

const CARD_TEMPLATES: CatalogTemplate[] = CATALOG_TEMPLATES.filter((t) => t.isCreditCard);

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function clampDay(day: number): number {
  if (!Number.isFinite(day)) return 1;
  return Math.min(31, Math.max(1, Math.round(day)));
}

function makeDraftFromExpense(expense: Expense): ExpenseDraft {
  const { id: _id, ownerId: _ownerId, createdAt: _createdAt, updatedAt: _updatedAt, ...rest } =
    expense;
  return rest;
}

function parseDecimalInput(raw: string): number | null {
  const normalized = raw.trim().replace(/\s/g, '').replace(',', '.');
  if (normalized === '') return null;
  const num = Number(normalized);
  if (!Number.isFinite(num) || num < 0 || num > 1_000_000) return null;
  return Number(num.toFixed(2));
}

interface CardEditorModalProps {
  open: boolean;
  editingCard: Expense | null;
  initialTemplate: CatalogTemplate | null;
  people: PersonEntry[];
  defaultReminderDays: number;
  selectedYear: number;
  selectedMonth: number;
  onClose: () => void;
  onSave: (draft: ExpenseDraft, editingId?: string) => Promise<void>;
  onDelete?: (cardId: string) => Promise<void>;
}

const CardEditorModal: React.FC<CardEditorModalProps> = ({
  open,
  editingCard,
  initialTemplate,
  people,
  defaultReminderDays,
  selectedYear,
  selectedMonth,
  onClose,
  onSave,
  onDelete,
}) => {
  const [name, setName] = useState('');
  const [provider, setProvider] = useState('');
  const [iconKey, setIconKey] = useState('card');
  const [amountStr, setAmountStr] = useState('0');
  const [nextDueDate, setNextDueDate] = useState(todayISO());
  const [paymentMethod, setPaymentMethod] = useState('Addebito SDD');
  const [autoPay, setAutoPay] = useState(true);
  const [paidBy, setPaidBy] = useState<string>(people[0]?.id || 'person1');
  const [cardType, setCardType] = useState<CardType>('credit');
  const [cycleMode, setCycleMode] = useState<BillingCycleMode>('calendar');
  const [cycleStartDay, setCycleStartDay] = useState(20);
  const [cycleEndDay, setCycleEndDay] = useState(19);
  const [isBusinessCard, setIsBusinessCard] = useState(false);
  const [cycleMonthOffset, setCycleMonthOffset] = useState(0);
  const [active, setActive] = useState(true);
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState<string | null>(null);

  React.useEffect(() => {
    if (!open) return;
    setError(null);
    setConfirmDelete(false);
    setSaving(false);

    if (editingCard) {
      const statements = getOverlappingCardStatements(
        editingCard,
        selectedYear,
        selectedMonth,
        [],
        todayISO()
      );
      const activeSt = statements[getDefaultCardStatementIndex(statements)] || statements[0];
      const monthVal = activeSt ? getRawCardStatementAmount(editingCard, activeSt.dueDateISO) : 0;
      setName(editingCard.name);
      setProvider(editingCard.provider);
      setIconKey(editingCard.iconKey || 'card');
      setAmountStr(String(monthVal).replace('.', ','));
      setNextDueDate(
        /^\d{4}-\d{2}-\d{2}$/.test(editingCard.nextDueDate) ? editingCard.nextDueDate : todayISO()
      );
      setPaymentMethod(editingCard.paymentMethod || 'Addebito SDD');
      setAutoPay(editingCard.autoPay !== false);
      setPaidBy(getEffectivePayer(editingCard, people));
      setCardType(isDebitCard(editingCard) ? 'debit' : 'credit');
      setCycleMode(editingCard.billingCycleMode === 'custom' ? 'custom' : 'calendar');
      setCycleStartDay(clampDay(editingCard.billingCycleStartDay ?? 20));
      setCycleEndDay(clampDay(editingCard.billingCycleEndDay ?? 19));
      setIsBusinessCard(!isDebitCard(editingCard) && Boolean(editingCard.isBusinessCard));
      setCycleMonthOffset(clampMonthOffset(editingCard.billingCycleMonthOffset ?? 0));
      setActive(editingCard.active);
      setNotes(editingCard.notes || '');
      return;
    }

    const tpl = initialTemplate || CARD_TEMPLATES[0];
    const tplType: CardType = tpl?.cardType === 'debit' ? 'debit' : 'credit';
    const defaultDay = 15;
    const maxDay = new Date(selectedYear, selectedMonth + 1, 0).getDate();
    const defaultDue = `${selectedYear}-${pad2(selectedMonth + 1)}-${pad2(Math.min(defaultDay, maxDay))}`;
    setName(tpl ? tpl.name : tplType === 'debit' ? 'Carta di debito' : 'Carta di credito');
    setProvider(tpl ? tpl.provider : tplType === 'debit' ? 'Carta di debito' : 'Carta di credito');
    setIconKey(tpl ? tpl.iconKey : 'card');
    setAmountStr(tpl ? String(tpl.defaultAmount).replace('.', ',') : '0');
    setNextDueDate(tplType === 'debit' ? todayISO() : defaultDue);
    setPaymentMethod(
      tpl?.paymentMethod || (tplType === 'debit' ? 'Addebito diretto' : 'Addebito SDD')
    );
    setAutoPay(tpl?.autoPay !== false);
    setPaidBy(people[0]?.id || 'person1');
    setCardType(tplType);
    setCycleMode(tpl?.billingCycleMode === 'custom' ? 'custom' : 'calendar');
    setCycleStartDay(clampDay(tpl?.billingCycleStartDay ?? 20));
    setCycleEndDay(clampDay(tpl?.billingCycleEndDay ?? 19));
    setIsBusinessCard(tplType !== 'debit' && Boolean(tpl?.isBusinessCard));
    setCycleMonthOffset(clampMonthOffset(tpl?.billingCycleMonthOffset ?? 0));
    setActive(true);
    setNotes('');
  }, [open, editingCard, initialTemplate, people, selectedYear, selectedMonth]);

  if (!open) return null;

  const applyTemplate = (tpl: CatalogTemplate) => {
    const nextType: CardType = tpl.cardType === 'debit' ? 'debit' : 'credit';
    setName(tpl.name);
    setProvider(tpl.provider);
    setIconKey(tpl.iconKey);
    setAmountStr(String(tpl.defaultAmount).replace('.', ','));
    setPaymentMethod(
      tpl.paymentMethod || (nextType === 'debit' ? 'Addebito diretto' : 'Addebito SDD')
    );
    setAutoPay(tpl.autoPay !== false);
    setCardType(nextType);
    setCycleMode(nextType === 'debit' ? 'calendar' : tpl.billingCycleMode === 'custom' ? 'custom' : 'calendar');
    setCycleStartDay(clampDay(tpl.billingCycleStartDay ?? 20));
    setCycleEndDay(clampDay(tpl.billingCycleEndDay ?? 19));
    setIsBusinessCard(nextType !== 'debit' && Boolean(tpl.isBusinessCard));
    setCycleMonthOffset(nextType === 'debit' ? 0 : clampMonthOffset(tpl.billingCycleMonthOffset ?? 0));
  };

  const previewCardBase: Expense = {
    id: editingCard?.id || '__preview__',
    ownerId: editingCard?.ownerId || '',
    name: name.trim() || 'Carta',
    provider: provider.trim() || 'Carta',
    category: 'finanza',
    amount: 0,
    currency: 'EUR',
    frequency: 'monthly',
    nextDueDate: /^\d{4}-\d{2}-\d{2}$/.test(nextDueDate) ? nextDueDate : todayISO(),
    customDates: [],
    lastPaidDate: null,
    color: editingCard?.color || getCategoryColor('finanza'),
    iconKey: iconKey || 'card',
    reminderDays: 0,
    paymentMethod: paymentMethod || (cardType === 'debit' ? 'Addebito diretto' : 'Addebito SDD'),
    autoPay,
    paidBy,
    isCreditCard: true,
    cardType,
    isBusinessCard: cardType !== 'debit' && isBusinessCard,
    monthlyAmounts: editingCard?.monthlyAmounts || {},
    billingCycleMode: cardType === 'debit' ? 'calendar' : cycleMode,
    billingCycleStartDay: cardType === 'debit' ? 1 : cycleMode === 'custom' ? clampDay(cycleStartDay) : 1,
    billingCycleEndDay: cardType === 'debit' ? 31 : cycleMode === 'custom' ? clampDay(cycleEndDay) : 31,
    billingCycleMonthOffset: cardType === 'debit' ? 0 : clampMonthOffset(cycleMonthOffset),
    linkedCardId: null,
    notes: '',
    active: true,
    createdAt: '',
    updatedAt: '',
  };
  const previewStatements = getOverlappingCardStatements(
    previewCardBase,
    selectedYear,
    selectedMonth,
    [],
    todayISO()
  );
  const activePreviewStatement =
    previewStatements[getDefaultCardStatementIndex(previewStatements)] || previewStatements[0];
  const previewWindow = activePreviewStatement.breakdown.cycle;
  const previewDueISO = activePreviewStatement.dueDateISO;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = name.trim();
    if (!trimmedName) {
      setError('Inserisci il nome della carta.');
      return;
    }
    const parsedAmount = parseDecimalInput(amountStr);
    if (parsedAmount === null) {
      setError('Inserisci un importo valido (0 o superiore).');
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(nextDueDate)) {
      setError('Inserisci una data di scadenza valida.');
      return;
    }

    const monthKey = activePreviewStatement.monthKey;

    const nextMonthlyAmounts: Record<string, number> = {
      ...(editingCard?.monthlyAmounts || {}),
      [monthKey]: parsedAmount,
    };

    const safeStoredAmount =
      parsedAmount > 0 ? parsedAmount : Math.max(0.01, editingCard?.amount || 0.01);

    const draft: ExpenseDraft = {
      name: trimmedName,
      provider: provider.trim() || trimmedName,
      category: 'finanza',
      amount: safeStoredAmount,
      currency: 'EUR',
      frequency: 'monthly',
      nextDueDate,
      customDates: [],
      lastPaidDate: editingCard?.lastPaidDate ?? null,
      color: editingCard?.color || getCategoryColor('finanza'),
      iconKey: iconKey || 'card',
      reminderDays: editingCard?.reminderDays ?? defaultReminderDays,
      paymentMethod: paymentMethod.trim() || (cardType === 'debit' ? 'Addebito diretto' : 'Addebito SDD'),
      autoPay: cardType === 'debit' ? true : autoPay,
      paidBy,
      isCreditCard: true,
      cardType,
      isBusinessCard: cardType !== 'debit' && isBusinessCard,
      monthlyAmounts: nextMonthlyAmounts,
      billingCycleMode: cardType === 'debit' ? 'calendar' : cycleMode,
      billingCycleStartDay: cardType === 'debit' ? 1 : cycleMode === 'custom' ? clampDay(cycleStartDay) : 1,
      billingCycleEndDay: cardType === 'debit' ? 31 : cycleMode === 'custom' ? clampDay(cycleEndDay) : 31,
      billingCycleMonthOffset: cardType === 'debit' ? 0 : clampMonthOffset(cycleMonthOffset),
      linkedCardId: null,
      notes: notes.trim(),
      active,
    };

    setSaving(true);
    setError(null);
    try {
      await onSave(draft, editingCard?.id);
      onClose();
    } catch {
      setError('Errore nel salvataggio della carta. Riprova.');
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!editingCard || !onDelete) return;
    setSaving(true);
    try {
      await onDelete(editingCard.id);
      onClose();
    } catch {
      setError('Impossibile eliminare la carta.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-[2px] p-0 sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={editingCard ? 'Modifica carta di credito' : 'Nuova carta di credito'}
        className="w-full sm:max-w-lg max-h-[92vh] overflow-y-auto bg-white dark:bg-[#14171D] rounded-t-3xl sm:rounded-3xl border border-[#E8ECF2] dark:border-[#222732] shadow-2xl"
      >
        <div className="sticky top-0 z-10 flex items-center justify-between px-5 py-4 bg-white/95 dark:bg-[#14171D]/95 backdrop-blur-md border-b border-[#ECEFF4] dark:border-[#222732]">
          <h2 className="font-display font-bold text-base text-[#1F2328] dark:text-[#F1F3F5] flex items-center gap-2">
            <CreditCard className="w-4 h-4 text-[#5A98C4]" aria-hidden="true" />
            <span>{editingCard ? 'Modifica carta' : 'Nuova carta di credito'}</span>
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Chiudi"
            className="w-8 h-8 rounded-xl bg-[#F4F5F8] dark:bg-[#1E222B] flex items-center justify-center text-[#6E7681] dark:text-[#9AA3AF]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {/* Card Type Toggle: Credit vs Debit */}
          <div className="grid grid-cols-2 gap-1.5 bg-[#F4F5F8] dark:bg-[#1E222B] p-1 rounded-2xl">
            <button
              type="button"
              onClick={() => {
                setCardType('credit');
                if (paymentMethod === 'Addebito diretto') setPaymentMethod('Addebito SDD');
              }}
              className={`min-h-[38px] px-3 rounded-xl text-xs font-semibold transition-colors ${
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
                setCycleMode('calendar');
                setCycleMonthOffset(0);
                setAutoPay(true);
                setPaymentMethod('Addebito diretto');
                setNextDueDate(todayISO());
              }}
              className={`min-h-[38px] px-3 rounded-xl text-xs font-semibold transition-colors ${
                cardType === 'debit'
                  ? 'bg-[#0369A1] text-white'
                  : 'text-[#6E7681] dark:text-[#9AA3AF]'
              }`}
            >
              Carta di debito
            </button>
          </div>

          {!editingCard && (
            <div className="space-y-2">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-[#878F9A]">
                Modello rapido ({CARD_TEMPLATES.filter((t) => (cardType === 'debit' ? t.cardType === 'debit' : t.cardType !== 'debit')).length} carte)
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 max-h-36 overflow-y-auto pr-0.5">
                {CARD_TEMPLATES.filter((t) =>
                  cardType === 'debit' ? t.cardType === 'debit' : t.cardType !== 'debit'
                ).map((tpl) => {
                  const selected = iconKey === tpl.iconKey && name === tpl.name;
                  return (
                    <button
                      key={tpl.id}
                      type="button"
                      onClick={() => applyTemplate(tpl)}
                      className={`p-2 rounded-xl border text-left flex items-center gap-2 transition-colors ${
                        selected
                          ? 'bg-[#1F2328] dark:bg-[#F1F3F5] text-white dark:text-[#111317] border-transparent'
                          : 'bg-[#F8F9FB] dark:bg-[#1B1F26] text-[#1F2328] dark:text-[#F1F3F5] border-[#E8ECF2] dark:border-[#28303D]'
                      }`}
                    >
                      <div
                        style={{ backgroundColor: tpl.color }}
                        className="w-6 h-6 rounded-lg shrink-0 flex items-center justify-center overflow-hidden"
                      >
                        <ProviderBadge
                          iconKey={tpl.iconKey}
                          name={tpl.name}
                          provider={tpl.provider}
                          category="finanza"
                          size="sm"
                          surface="bare"
                        />
                      </div>
                      <span className="text-[11px] font-semibold truncate">
                        {tpl.name
                          .replace(' (estratto)', '')
                          .replace('American Express', 'Amex')
                          .replace('Intesa Sanpaolo', 'Intesa')
                          .replace('Carta di credito', 'Generica')}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="block space-y-1">
              <span className="text-xs font-semibold text-[#6E7681] dark:text-[#9AA3AF]">
                Nome carta
              </span>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="es. Amex Blu"
                className="w-full min-h-[42px] px-3.5 rounded-xl bg-[#F4F5F8] dark:bg-[#1E222B] text-sm text-[#1F2328] dark:text-[#F1F3F5] focus:outline-none focus:ring-2 focus:ring-[#5A98C4]/40"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-xs font-semibold text-[#6E7681] dark:text-[#9AA3AF]">
                Banca / Circuito
              </span>
              <input
                type="text"
                value={provider}
                onChange={(e) => setProvider(e.target.value)}
                placeholder="es. American Express"
                className="w-full min-h-[42px] px-3.5 rounded-xl bg-[#F4F5F8] dark:bg-[#1E222B] text-sm text-[#1F2328] dark:text-[#F1F3F5] focus:outline-none focus:ring-2 focus:ring-[#5A98C4]/40"
              />
            </label>
          </div>

          <div className="space-y-2">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[#878F9A]">
              Circuito di pagamento
            </div>
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
              {CARD_NETWORK_PICKER_OPTIONS.map((net) => {
                const selected = iconKey === net.key;
                return (
                  <button
                    key={net.key}
                    type="button"
                    onClick={() => {
                      setIconKey(net.key);
                      if (!provider.trim() || provider === 'Carta di credito' || editingCard === null) {
                        setProvider(net.provider);
                      }
                    }}
                    title={net.provider}
                    className={`shrink-0 flex flex-col items-center gap-1 p-1.5 rounded-xl border transition-colors min-w-[54px] ${
                      selected
                        ? 'bg-white dark:bg-[#1B1F26] border-[#1F2328] dark:border-[#F1F3F5] shadow-xs'
                        : 'bg-[#F8F9FB] dark:bg-[#1B1F26]/70 border-transparent hover:border-[#CBD2DC] dark:hover:border-[#3A4352]'
                    }`}
                  >
                    <PaymentNetworkLogo networkKey={net.key} size="sm" />
                    <span className="text-[9.5px] font-medium text-[#1F2328] dark:text-[#E5E9F0] truncate max-w-[48px] leading-tight">
                      {net.label}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <SavedLogoPicker
            selectedKey={iconKey}
            defaultGroup="banks"
            title="Logo banca o circuito"
            onSelect={(opt) => {
              setIconKey(opt.key);
              if (!provider.trim() || provider === 'Carta di credito' || editingCard === null) {
                setProvider(opt.provider);
              }
            }}
            onReset={() => setIconKey('card')}
          />

          <div className="grid grid-cols-2 gap-3">
            <label className="block space-y-1">
              <span className="text-xs font-semibold text-[#6E7681] dark:text-[#9AA3AF]">
                {cardType === 'debit'
                  ? `Spesa ${getMonthLabel(selectedMonth)} (diretto)`
                  : `Estratto ${previewWindow.label} (add. ${formatDebitDate(previewDueISO, selectedYear)})`}
              </span>
              <div className="relative">
                <input
                  type="text"
                  inputMode="decimal"
                  value={amountStr}
                  onChange={(e) => setAmountStr(e.target.value)}
                  className="w-full min-h-[42px] pl-3.5 pr-7 rounded-xl bg-[#F4F5F8] dark:bg-[#1E222B] text-sm font-bold tabular-nums text-[#1F2328] dark:text-[#F1F3F5] focus:outline-none focus:ring-2 focus:ring-[#5A98C4]/40"
                />
                <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-[#878F9A]">
                  €
                </span>
              </div>
            </label>

            <label className="block space-y-1">
              <span className="text-xs font-semibold text-[#6E7681] dark:text-[#9AA3AF]">
                {cardType === 'debit' ? 'Data ultimo addebito' : 'Giorno / data addebito'}
              </span>
              <input
                type="date"
                value={nextDueDate}
                onChange={(e) => setNextDueDate(e.target.value)}
                className="w-full min-h-[42px] px-3 rounded-xl bg-[#F4F5F8] dark:bg-[#1E222B] text-sm tabular-nums text-[#1F2328] dark:text-[#F1F3F5] focus:outline-none focus:ring-2 focus:ring-[#5A98C4]/40"
              />
            </label>
          </div>

          {/* Billing Cycle Section (credit cards) vs Direct Debit notice (debit cards) */}
          {cardType === 'debit' ? (
            <div className="rounded-2xl bg-[#E8F1FA]/80 dark:bg-[#172A3A]/70 border border-[#C6DFF5] dark:border-[#24435C] p-3.5 text-xs text-[#2F6EA1] dark:text-[#93C5FD] leading-relaxed">
              <strong>Addebito diretto immediato:</strong> ogni volta che modifichi o sommi una spesa su questa carta di debito, l’importo viene scalato subito nel mese corrente senza attendere la chiusura di un estratto.
            </div>
          ) : (
          <div className="rounded-2xl bg-[#F8F9FB] dark:bg-[#1B1F26] border border-[#E8ECF2] dark:border-[#28303D] p-3.5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-display font-bold text-[#1F2328] dark:text-[#F1F3F5] inline-flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-[#5A98C4]" aria-hidden="true" />
                Ciclo di estratto contabile
              </span>
              <span className="text-[11px] font-semibold text-[#3D9A6B] dark:text-[#6EE79A] tabular-nums">
                {previewWindow.label}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-1.5 bg-white dark:bg-[#14171D] p-1 rounded-xl border border-[#E8ECF2] dark:border-[#222732]">
              <button
                type="button"
                onClick={() => setCycleMode('calendar')}
                className={`min-h-[34px] px-2 rounded-lg text-xs font-semibold transition-colors ${
                  cycleMode === 'calendar'
                    ? 'bg-[#1F2328] dark:bg-[#F1F3F5] text-white dark:text-[#111317]'
                    : 'text-[#6E7681] dark:text-[#9AA3AF]'
                }`}
              >
                1–31 (mese prec.)
              </button>
              <button
                type="button"
                onClick={() => setCycleMode('custom')}
                className={`min-h-[34px] px-2 rounded-lg text-xs font-semibold transition-colors ${
                  cycleMode === 'custom'
                    ? 'bg-[#1F2328] dark:bg-[#F1F3F5] text-white dark:text-[#111317]'
                    : 'text-[#6E7681] dark:text-[#9AA3AF]'
                }`}
              >
                Personalizzato
              </button>
            </div>

            {cycleMode === 'custom' && (
              <div className="grid grid-cols-2 gap-2.5">
                <label className="block space-y-1">
                  <span className="text-[11px] font-semibold text-[#6E7681] dark:text-[#9AA3AF]">
                    Dal giorno (1–31)
                  </span>
                  <input
                    type="number"
                    min={1}
                    max={31}
                    value={cycleStartDay}
                    onChange={(e) => setCycleStartDay(clampDay(Number(e.target.value)))}
                    className="w-full min-h-[38px] px-3 rounded-xl bg-white dark:bg-[#14171D] border border-[#E8ECF2] dark:border-[#222732] text-sm font-bold tabular-nums text-[#1F2328] dark:text-[#F1F3F5]"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-[11px] font-semibold text-[#6E7681] dark:text-[#9AA3AF]">
                    Al giorno (1–31)
                  </span>
                  <input
                    type="number"
                    min={1}
                    max={31}
                    value={cycleEndDay}
                    onChange={(e) => setCycleEndDay(clampDay(Number(e.target.value)))}
                    className="w-full min-h-[38px] px-3 rounded-xl bg-white dark:bg-[#14171D] border border-[#E8ECF2] dark:border-[#222732] text-sm font-bold tabular-nums text-[#1F2328] dark:text-[#F1F3F5]"
                  />
                </label>
              </div>
            )}

            <div className="pt-2 border-t border-[#ECEFF4] dark:border-[#262C36] space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold text-[#6E7681] dark:text-[#9AA3AF]">
                  Tipologia carta
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setIsBusinessCard((prev) => {
                      const next = !prev;
                      if (next && cycleMonthOffset === 0) setCycleMonthOffset(-1);
                      return next;
                    });
                  }}
                  className={`min-h-[30px] px-3 rounded-lg text-[11px] font-semibold border transition-colors ${
                    isBusinessCard
                      ? 'bg-[#1F2328] dark:bg-[#F1F3F5] text-white dark:text-[#111317] border-transparent'
                      : 'bg-white dark:bg-[#14171D] text-[#6E7681] dark:text-[#9AA3AF] border-[#E8ECF2] dark:border-[#222732]'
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
                  value={cycleMonthOffset}
                  onChange={(e) => setCycleMonthOffset(clampMonthOffset(Number(e.target.value)))}
                  className="w-full min-h-[38px] px-3 rounded-xl bg-white dark:bg-[#14171D] border border-[#E8ECF2] dark:border-[#222732] text-xs font-semibold text-[#1F2328] dark:text-[#F1F3F5] focus:outline-none"
                >
                  {CYCLE_OFFSET_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <p className="text-[11px] text-[#6E7681] dark:text-[#9AA3AF] leading-relaxed">
              Per {getMonthLabel(selectedMonth)} {selectedYear} il ciclo è{' '}
              <strong className="text-[#1F2328] dark:text-[#F1F3F5]">{previewWindow.label}</strong>{' '}
              con addebito automatico il{' '}
              <strong className="text-[#1F2328] dark:text-[#F1F3F5]">
                {formatDebitDate(previewDueISO, selectedYear)}
              </strong>
              . Solo l’extra variabile viene scalato quel giorno.
            </p>
          </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="block space-y-1">
              <span className="text-xs font-semibold text-[#6E7681] dark:text-[#9AA3AF]">
                Metodo di addebito
              </span>
              <input
                type="text"
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value)}
                placeholder="Addebito SDD"
                className="w-full min-h-[42px] px-3.5 rounded-xl bg-[#F4F5F8] dark:bg-[#1E222B] text-sm text-[#1F2328] dark:text-[#F1F3F5] focus:outline-none"
              />
            </label>

            {people.length > 0 && (
              <label className="block space-y-1">
                <span className="text-xs font-semibold text-[#6E7681] dark:text-[#9AA3AF]">
                  Chi paga
                </span>
                <select
                  value={paidBy}
                  onChange={(e) => setPaidBy(e.target.value)}
                  className="w-full min-h-[42px] px-3 rounded-xl bg-[#F4F5F8] dark:bg-[#1E222B] text-sm text-[#1F2328] dark:text-[#F1F3F5] focus:outline-none"
                >
                  {people.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                  {people.length > 1 && <option value="shared">In comune</option>}
                </select>
              </label>
            )}
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setAutoPay((v) => !v)}
              className={`min-h-[38px] px-3.5 rounded-xl text-xs font-semibold border transition-colors ${
                autoPay
                  ? 'bg-[#E9F5EE] dark:bg-[#1B2C23] text-[#3D9A6B] dark:text-[#6EE79A] border-[#C6E8D4] dark:border-[#2C4A39]'
                  : 'bg-[#F4F5F8] dark:bg-[#1E222B] text-[#6E7681] dark:text-[#9AA3AF] border-transparent'
              }`}
            >
              {autoPay ? 'Addebito automatico: ON' : 'Addebito automatico: OFF'}
            </button>

            <button
              type="button"
              onClick={() => setActive((v) => !v)}
              className={`min-h-[38px] px-3.5 rounded-xl text-xs font-semibold border transition-colors ${
                active
                  ? 'bg-[#F4F5F8] dark:bg-[#1E222B] text-[#1F2328] dark:text-[#F1F3F5] border-[#E8ECF2] dark:border-[#2C333F]'
                  : 'bg-[#FEF3C7] dark:bg-[#3A2E16] text-[#B45309] dark:text-[#FBBF24] border-transparent'
              }`}
            >
              {active ? 'Stato: Attiva' : 'Stato: In pausa'}
            </button>
          </div>

          <label className="block space-y-1">
            <span className="text-xs font-semibold text-[#6E7681] dark:text-[#9AA3AF]">
              Note (opzionale)
            </span>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="es. Plafond 2.500 €, addebito su conto principale"
              className="w-full min-h-[42px] px-3.5 rounded-xl bg-[#F4F5F8] dark:bg-[#1E222B] text-sm text-[#1F2328] dark:text-[#F1F3F5] focus:outline-none"
            />
          </label>

          {error && (
            <p className="text-xs font-medium text-[#D65A63] bg-[#FDECEC] dark:bg-[#3A2225] px-3 py-2 rounded-xl">
              {error}
            </p>
          )}

          {editingCard && confirmDelete && (
            <div className="rounded-2xl bg-[#FDECEC] dark:bg-[#3A2225] p-3 flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[#D65A63]">
                Eliminare «{editingCard.name}»?
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setConfirmDelete(false)}
                  className="min-h-[32px] px-3 rounded-lg bg-white/80 dark:bg-[#1B1F26] text-xs font-semibold text-[#1F2328] dark:text-[#F1F3F5]"
                >
                  Annulla
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleConfirmDelete()}
                  className="min-h-[32px] px-3 rounded-lg bg-[#D65A63] text-white text-xs font-semibold"
                >
                  Elimina
                </button>
              </div>
            </div>
          )}

          <div className="flex items-center justify-between gap-2 pt-1">
            {editingCard && onDelete && !confirmDelete ? (
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                className="min-h-[44px] px-3.5 rounded-xl text-xs font-semibold text-[#D65A63] hover:bg-[#FDECEC] dark:hover:bg-[#3A2225] inline-flex items-center gap-1.5 transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Elimina</span>
              </button>
            ) : (
              <div />
            )}

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="min-h-[44px] px-4 rounded-xl bg-[#F4F5F8] dark:bg-[#1E222B] text-xs font-semibold text-[#6E7681] dark:text-[#9AA3AF]"
              >
                Annulla
              </button>
              <button
                type="submit"
                disabled={saving}
                className="min-h-[44px] px-5 rounded-xl bg-[#1F2328] dark:bg-[#F1F3F5] text-white dark:text-[#111317] text-xs font-semibold disabled:opacity-60"
              >
                {saving ? 'Salvataggio…' : editingCard ? 'Salva modifiche' : 'Crea carta'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};

export const CreditCardsView: React.FC<CreditCardsViewProps> = ({
  expenses,
  people,
  activeGroupName,
  defaultReminderDays,
  selectedPeriod,
  onChangePeriod,
  onSaveCard,
  onQuickUpdateCardAmount,
  onToggleLinkExpense,
  onDeleteCard,
}) => {

  const [amountDrafts, setAmountDrafts] = useState<Record<string, string>>({});
  const [savingAmountKey, setSavingAmountKey] = useState<string | null>(null);
  const [savedAmountKey, setSavedAmountKey] = useState<string | null>(null);

  const [singlePurchaseDrafts, setSinglePurchaseDrafts] = useState<
    Record<string, { date: string; amount: string }>
  >({});
  const [addingPurchaseCardId, setAddingPurchaseCardId] = useState<string | null>(null);
  const [purchaseFeedback, setPurchaseFeedback] = useState<Record<string, string>>({});

  const [openCycleCardId, setOpenCycleCardId] = useState<string | null>(null);
  const [cycleDrafts, setCycleDrafts] = useState<
    Record<
      string,
      {
        mode: BillingCycleMode;
        startDay: number;
        endDay: number;
        monthOffset: number;
        isBusinessCard: boolean;
      }
    >
  >({});
  const [savingCycleId, setSavingCycleId] = useState<string | null>(null);
  const [savedCycleId, setSavedCycleId] = useState<string | null>(null);

  const [openLinkCardId, setOpenLinkCardId] = useState<string | null>(null);
  const [linkingExpenseId, setLinkingExpenseId] = useState<string | null>(null);

  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const [editorOpen, setEditorOpen] = useState(false);
  const [editingCard, setEditingCard] = useState<Expense | null>(null);
  const [initialTemplate, setInitialTemplate] = useState<CatalogTemplate | null>(null);

  const today = todayISO();

  const creditCards = useMemo(
    () =>
      expenses
        .filter((e) => isCreditCardExpense(e))
        .map((card) => {
          const statements = getOverlappingCardStatements(
            card,
            selectedPeriod.year,
            selectedPeriod.month,
            expenses,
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
            isCrossMonth: isCrossMonthBillingCycle(card),
          };
        })
        .sort((a, b) => {
          if (a.card.active !== b.card.active) return a.card.active ? -1 : 1;
          return a.dueInMonth.localeCompare(b.dueInMonth);
        }),
    [expenses, selectedPeriod.year, selectedPeriod.month, today, people]
  );

  const hasAnyCrossMonthCard = useMemo(
    () => creditCards.some((c) => c.statements.length > 1),
    [creditCards]
  );

  const fixedExpenses = useMemo(
    () =>
      expenses
        .filter((e) => e.active && !isCreditCardExpense(e))
        .sort((a, b) => a.name.localeCompare(b.name, 'it')),
    [expenses]
  );

  const totals = useMemo(() => {
    let raw = 0;
    let fixed = 0;
    let net = 0;
    for (const item of creditCards) {
      if (!item.card.active) continue;
      for (const st of item.statements) {
        raw += st.breakdown.rawAmount;
        fixed += st.breakdown.linkedFixedTotal;
        net += st.breakdown.netVariableAmount;
      }
    }
    return {
      raw: Number(raw.toFixed(2)),
      fixed: Number(fixed.toFixed(2)),
      net: Number(net.toFixed(2)),
    };
  }, [creditCards]);

  const shiftMonth = (delta: number) => {
    const d = new Date(selectedPeriod.year, selectedPeriod.month + delta, 1, 12, 0, 0, 0);
    onChangePeriod({ year: d.getFullYear(), month: d.getMonth() });
  };

  const openCreateModal = (tpl: CatalogTemplate | null = null) => {
    setEditingCard(null);
    setInitialTemplate(tpl);
    setEditorOpen(true);
  };

  const openEditModal = (card: Expense) => {
    setEditingCard(card);
    setInitialTemplate(null);
    setEditorOpen(true);
  };

  const toggleCyclePanel = (card: Expense) => {
    if (openCycleCardId === card.id) {
      setOpenCycleCardId(null);
      return;
    }
    setOpenCycleCardId(card.id);
    setOpenLinkCardId(null);
    setDeleteConfirmId(null);
    setCycleDrafts((prev) => ({
      ...prev,
      [card.id]: {
        mode: card.billingCycleMode === 'custom' ? 'custom' : 'calendar',
        startDay: clampDay(card.billingCycleStartDay ?? 20),
        endDay: clampDay(card.billingCycleEndDay ?? 19),
        monthOffset: clampMonthOffset(card.billingCycleMonthOffset ?? 0),
        isBusinessCard: Boolean(card.isBusinessCard),
      },
    }));
  };

  const handleSaveCycle = async (card: Expense) => {
    const draftCycle = cycleDrafts[card.id];
    if (!draftCycle) return;
    setSavingCycleId(card.id);
    try {
      const baseDraft = makeDraftFromExpense(card);
      await onSaveCard(
        {
          ...baseDraft,
          isCreditCard: true,
          isBusinessCard: draftCycle.isBusinessCard,
          billingCycleMode: draftCycle.mode,
          billingCycleStartDay: draftCycle.mode === 'custom' ? clampDay(draftCycle.startDay) : 1,
          billingCycleEndDay: draftCycle.mode === 'custom' ? clampDay(draftCycle.endDay) : 31,
          billingCycleMonthOffset: clampMonthOffset(draftCycle.monthOffset),
        },
        card.id
      );
      setSavedCycleId(card.id);
      window.setTimeout(() => {
        setSavedCycleId((cur) => (cur === card.id ? null : cur));
      }, 1500);
    } finally {
      setSavingCycleId(null);
    }
  };

  const handleToggleActive = async (card: Expense) => {
    const baseDraft = makeDraftFromExpense(card);
    await onSaveCard(
      {
        ...baseDraft,
        isCreditCard: true,
        active: !card.active,
      },
      card.id
    );
  };

  const handleConfirmDelete = async (cardId: string) => {
    setDeletingId(cardId);
    try {
      await onDeleteCard(cardId);
      setDeleteConfirmId(null);
    } finally {
      setDeletingId(null);
    }
  };

  const getPayerMeta = (card: Expense) => {
    const payerId = getEffectivePayer(card, people);
    if (payerId === 'shared') return { name: 'In comune', color: '#8A94A6' };
    return people.find((p) => p.id === payerId) || people[0] || { name: '—', color: '#8A94A6' };
  };

  return (
    <div className="space-y-4">
      {/* Header & Summary */}
      <div className="bg-white dark:bg-[#14171D] rounded-3xl p-5 border border-[#E8ECF2] dark:border-[#222732] space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="font-display font-bold text-lg text-[#1F2328] dark:text-[#F1F3F5] flex items-center gap-2 flex-wrap">
              <CreditCard className="w-5 h-5 text-[#5A98C4] shrink-0" aria-hidden="true" />
              <span>Carte di credito e debito</span>
              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#6E7681] dark:text-[#9AA3AF]">
                <Lock className="w-3 h-3" aria-hidden="true" />
                <span>Privato · solo tu</span>
              </span>
            </h2>
            <p className="text-xs text-[#6E7681] dark:text-[#9AA3AF] mt-0.5">
              {activeGroupName
                ? 'Le tue carte sono private: gli altri membri del gruppo non possono vederle né modificarle.'
                : 'Gestisci estratti mensili, cicli contabili e spese fisse collegate.'}
            </p>
          </div>

          <button
            type="button"
            onClick={() => openCreateModal(null)}
            className="min-h-[40px] px-4 rounded-xl bg-[#1F2328] dark:bg-[#F1F3F5] text-white dark:text-[#111317] text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 active:scale-[0.98] transition-transform"
          >
            <Plus className="w-4 h-4" />
            <span>Nuova carta</span>
          </button>
        </div>

        {/* Month Switcher */}
        <div className="flex items-center justify-between gap-2 bg-[#F4F5F8] dark:bg-[#1E222B] rounded-2xl p-1">
          <button
            type="button"
            aria-label="Mese precedente"
            onClick={() => shiftMonth(-1)}
            className="w-9 h-9 rounded-xl flex items-center justify-center text-[#6E7681] dark:text-[#9AA3AF] hover:bg-white dark:hover:bg-[#2B313E] transition-colors"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <span className="font-display font-bold text-sm text-[#1F2328] dark:text-[#F1F3F5] tabular-nums">
            Spese · {getMonthLabel(selectedPeriod.month)} {selectedPeriod.year}
          </span>
          <button
            type="button"
            aria-label="Mese successivo"
            onClick={() => shiftMonth(1)}
            className="w-9 h-9 rounded-xl flex items-center justify-center text-[#6E7681] dark:text-[#9AA3AF] hover:bg-white dark:hover:bg-[#2B313E] transition-colors"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>

        {/* Totals Row */}
        <div className="grid grid-cols-3 gap-2">
          <div className="rounded-2xl bg-[#F8F9FB] dark:bg-[#1B1F26] px-3 py-2.5 border border-[#ECEFF4] dark:border-[#222732]">
            <div className="text-[10.5px] font-medium text-[#6E7681] dark:text-[#9AA3AF] truncate">
              Estratti
            </div>
            <div className="font-display font-bold text-sm sm:text-base text-[#1F2328] dark:text-[#F1F3F5] tabular-nums mt-0.5 truncate">
              {formatEUR(totals.raw)}
            </div>
          </div>
          <div className="rounded-2xl bg-[#F8F9FB] dark:bg-[#1B1F26] px-3 py-2.5 border border-[#ECEFF4] dark:border-[#222732]">
            <div className="text-[10.5px] font-medium text-[#6E7681] dark:text-[#9AA3AF] truncate">
              Fisse scalate
            </div>
            <div className="font-display font-bold text-sm sm:text-base text-[#6E7681] dark:text-[#CBD2DC] tabular-nums mt-0.5 truncate">
              -{formatEUR(totals.fixed)}
            </div>
          </div>
          <div className="rounded-2xl bg-[#E9F5EE] dark:bg-[#192820] px-3 py-2.5 border border-[#CCE8D8] dark:border-[#274031]">
            <div className="text-[10.5px] font-medium text-[#3D9A6B] dark:text-[#6EE79A] truncate">
              Extra scalati
            </div>
            <div className="font-display font-bold text-sm sm:text-base text-[#3D9A6B] dark:text-[#6EE79A] tabular-nums mt-0.5 truncate">
              {formatEUR(totals.net)}
            </div>
          </div>
        </div>
        <p className="text-[11px] text-[#6E7681] dark:text-[#9AA3AF] -mt-1.5">
          {hasAnyCrossMonthCard
            ? `Inserisci le spese di ${getMonthLabel(selectedPeriod.month)} ${selectedPeriod.year}: per i cicli a cavallo vedi entrambi gli estratti che toccano il mese, ciascuno con addebito automatico.`
            : `Inserisci le spese di ${getMonthLabel(selectedPeriod.month)} ${selectedPeriod.year}: la data di addebito viene calcolata in automatico in base alla carta.`}
        </p>
      </div>

      {/* Empty State with quick templates */}
      {creditCards.length === 0 ? (
        <div className="bg-white dark:bg-[#14171D] rounded-3xl p-6 text-center border border-[#E8ECF2] dark:border-[#222732] space-y-5">
          <div>
            <h3 className="font-display font-bold text-base text-[#1F2328] dark:text-[#F1F3F5]">
              Nessuna carta di credito aggiunta
            </h3>
            <p className="text-xs text-[#6E7681] dark:text-[#9AA3AF] mt-1 max-w-sm mx-auto leading-relaxed">
              Aggiungi una carta a importo variabile per inserire l’estratto ogni mese, personalizzare il ciclo contabile e scalare automaticamente le spese fisse collegate.
            </p>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 max-h-[280px] overflow-y-auto pr-0.5">
            {CARD_TEMPLATES.map((tpl) => (
              <button
                key={tpl.id}
                type="button"
                onClick={() => openCreateModal(tpl)}
                className="p-3 rounded-2xl bg-[#F8F9FB] dark:bg-[#1B1F26] border border-[#E8ECF2] dark:border-[#28303D] hover:border-[#5A98C4] flex items-center gap-2.5 text-left transition-colors active:scale-[0.98]"
              >
                <div
                  style={{ backgroundColor: tpl.color }}
                  className="w-8 h-8 rounded-xl shrink-0 flex items-center justify-center overflow-hidden"
                >
                  <ProviderBadge
                    iconKey={tpl.iconKey}
                    name={tpl.name}
                    provider={tpl.provider}
                    category="finanza"
                    size="sm"
                    surface="bare"
                  />
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-display font-bold text-[#1F2328] dark:text-[#F1F3F5] truncate">
                    {tpl.name.replace(' (estratto)', '')}
                  </div>
                  <div className="text-[10.5px] text-[#6E7681] dark:text-[#9AA3AF] tabular-nums">
                    Ciclo {tpl.billingCycleMode === 'custom' ? `${tpl.billingCycleStartDay}–${tpl.billingCycleEndDay}` : '1–31'}
                  </div>
                </div>
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => openCreateModal(null)}
            className="min-h-[44px] px-5 rounded-2xl bg-[#1F2328] dark:bg-[#F1F3F5] text-white dark:text-[#111317] text-sm font-semibold inline-flex items-center gap-2"
          >
            <Plus className="w-4 h-4" />
            <span>Crea carta personalizzata</span>
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          {creditCards.map(({ card, dueInMonth, breakdown, statements, isCrossMonth }) => {
            const payer = getPayerMeta(card);

            const cycleOpen = openCycleCardId === card.id;
            const linkOpen = openLinkCardId === card.id;
            const cycleDraft = cycleDrafts[card.id] || {
              mode: card.billingCycleMode === 'custom' ? 'custom' : 'calendar',
              startDay: clampDay(card.billingCycleStartDay ?? 20),
              endDay: clampDay(card.billingCycleEndDay ?? 19),
              monthOffset: clampMonthOffset(card.billingCycleMonthOffset ?? 0),
              isBusinessCard: Boolean(card.isBusinessCard),
            };
            const cyclePreviewStatements = getOverlappingCardStatements(
              {
                ...card,
                billingCycleMode: cycleDraft.mode,
                billingCycleStartDay: cycleDraft.mode === 'custom' ? clampDay(cycleDraft.startDay) : 1,
                billingCycleEndDay: cycleDraft.mode === 'custom' ? clampDay(cycleDraft.endDay) : 31,
                billingCycleMonthOffset: clampMonthOffset(cycleDraft.monthOffset),
              },
              selectedPeriod.year,
              selectedPeriod.month,
              [],
              today
            );
            const cyclePreviewPrimary =
              cyclePreviewStatements[getDefaultCardStatementIndex(cyclePreviewStatements)] ||
              cyclePreviewStatements[0];
            const cyclePreview = cyclePreviewPrimary.breakdown.cycle;

            const linkedIdsInWindow = new Set(
              statements.flatMap((st) => st.breakdown.linkedItems.map((i) => i.expense.id))
            );

            const purchaseDraft = singlePurchaseDrafts[card.id] || {
              date: today,
              amount: '',
            };
            const parsedPurchaseAmt = parseDecimalInput(purchaseDraft.amount);
            const targetStatement = resolveCardStatementDueForPurchaseDate(card, purchaseDraft.date);
            const targetCurrentRaw = targetStatement
              ? getRawCardStatementAmount(card, targetStatement.dueDateISO)
              : 0;
            const targetNewTotal =
              parsedPurchaseAmt !== null && parsedPurchaseAmt > 0
                ? Number((targetCurrentRaw + parsedPurchaseAmt).toFixed(2))
                : null;
            const isAddingPurchase = addingPurchaseCardId === card.id;

            const handleAddSinglePurchase = async () => {
              if (!targetStatement || parsedPurchaseAmt === null || parsedPurchaseAmt <= 0) return;
              const nextRaw = Number((targetCurrentRaw + parsedPurchaseAmt).toFixed(2));
              setAddingPurchaseCardId(card.id);
              try {
                await onQuickUpdateCardAmount(
                  card,
                  targetStatement.monthKey,
                  nextRaw,
                  isDebitCard(card) ? purchaseDraft.date : undefined
                );
                setSinglePurchaseDrafts((prev) => ({
                  ...prev,
                  [card.id]: { ...purchaseDraft, amount: '' },
                }));
                setAmountDrafts((prev) => {
                  const next = { ...prev };
                  delete next[`${card.id}:${targetStatement.monthKey}`];
                  return next;
                });
                const msg = isDebitCard(card)
                  ? `Addebitati subito ${formatEUR(parsedPurchaseAmt)} il ${formatDebitDate(targetStatement.dueDateISO, selectedPeriod.year)}`
                  : `Sommati ${formatEUR(parsedPurchaseAmt)} a ${targetStatement.cycle.label} (addebito ${formatDebitDate(targetStatement.dueDateISO, selectedPeriod.year)})`;
                setPurchaseFeedback((prev) => ({ ...prev, [card.id]: msg }));
                window.setTimeout(() => {
                  setPurchaseFeedback((prev) => {
                    if (prev[card.id] !== msg) return prev;
                    const next = { ...prev };
                    delete next[card.id];
                    return next;
                  });
                }, 3200);
              } finally {
                setAddingPurchaseCardId(null);
              }
            };

            return (
              <div
                key={card.id}
                className={`bg-white dark:bg-[#14171D] rounded-3xl p-4 sm:p-5 border border-[#E8ECF2] dark:border-[#222732] space-y-3.5 transition-opacity ${
                  card.active ? '' : 'opacity-70'
                }`}
              >
                {/* Card Header */}
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      style={{ backgroundColor: card.color }}
                      className="w-11 h-11 rounded-2xl shrink-0 flex items-center justify-center overflow-hidden"
                    >
                      <ProviderBadge
                        iconKey={card.iconKey}
                        name={card.name}
                        provider={card.provider}
                        category="finanza"
                        size="md"
                        surface="bare"
                      />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h3 className="font-display font-bold text-base text-[#1F2328] dark:text-[#F1F3F5] truncate">
                          {card.name}
                        </h3>
                        {isDebitCard(card) && (
                          <span className="text-[10.5px] font-semibold px-2 py-0.5 rounded-lg bg-[#E0F2FE] dark:bg-[#172A3A] text-[#0369A1] dark:text-[#7DD3FC]">
                            Debito
                          </span>
                        )}
                        {!isDebitCard(card) && card.isBusinessCard && (
                          <span className="text-[10.5px] font-semibold px-2 py-0.5 rounded-lg bg-[#E8F1FA] dark:bg-[#1B2B3A] text-[#2F6EA1] dark:text-[#74B3E8]">
                            Business
                          </span>
                        )}
                        {!card.active && (
                          <span className="text-[10.5px] font-semibold px-2 py-0.5 rounded-lg bg-[#FEF3C7] dark:bg-[#3A2E16] text-[#B45309] dark:text-[#FBBF24]">
                            In pausa
                          </span>
                        )}
                      </div>
                      <div className="text-[11.5px] text-[#6E7681] dark:text-[#9AA3AF] flex flex-wrap items-center gap-x-2 gap-y-0.5 tabular-nums mt-0.5">
                        {isDebitCard(card) ? (
                          <span>
                            Addebito diretto immediato · {breakdown.cycle.label}
                          </span>
                        ) : statements.length > 1 ? (
                          <span>
                            {statements.length} estratti in {getMonthLabel(selectedPeriod.month)} · Ciclo {getBillingCycleRuleLabel(card)}
                          </span>
                        ) : (
                          <>
                            <span>Addebito automatico {formatDebitDate(dueInMonth, selectedPeriod.year)}</span>
                            <span>·</span>
                            <span>
                              Ciclo {getBillingCycleRuleLabel(card)} ({breakdown.cycle.label})
                            </span>
                          </>
                        )}
                        {people.length > 1 && (
                          <>
                            <span>·</span>
                            <span className="inline-flex items-center gap-1">
                              <span
                                style={{ backgroundColor: payer.color }}
                                className="w-1.5 h-1.5 rounded-full"
                                aria-hidden="true"
                              />
                              {payer.name}
                            </span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Statement Boxes (2 overlapping statements for cross-month cycles like 20–19) */}
                <div className={statements.length > 1 ? 'grid grid-cols-1 md:grid-cols-2 gap-2.5' : 'space-y-2.5'}>
                  {statements.map((st) => {
                    const draftKey = `${card.id}:${st.monthKey}`;
                    const isUneditedZero =
                      !st.breakdown.hasExplicitAmount && st.breakdown.rawAmount === 0;
                    const rawDraft =
                      amountDrafts[draftKey] !== undefined
                        ? amountDrafts[draftKey]
                        : isUneditedZero
                          ? ''
                          : st.breakdown.rawAmount.toFixed(2).replace('.', ',');
                    const parsedDraft = parseDecimalInput(rawDraft);
                    const previewRaw = parsedDraft !== null ? parsedDraft : st.breakdown.rawAmount;
                    const previewExtra = Math.max(0, previewRaw - st.breakdown.linkedFixedTotal);
                    const isSavingAmt = savingAmountKey === draftKey;
                    const isSavedAmt = savedAmountKey === draftKey;

                    const commitAmount = async () => {
                      if (parsedDraft === null) return;
                      setSavingAmountKey(draftKey);
                      try {
                        await onQuickUpdateCardAmount(card, st.monthKey, parsedDraft);
                        setAmountDrafts((prev) => {
                          const next = { ...prev };
                          delete next[draftKey];
                          return next;
                        });
                        setSavedAmountKey(draftKey);
                        window.setTimeout(() => {
                          setSavedAmountKey((cur) => (cur === draftKey ? null : cur));
                        }, 1500);
                      } finally {
                        setSavingAmountKey(null);
                      }
                    };

                    return (
                      <div
                        key={st.monthKey}
                        className={`rounded-2xl bg-[#F8F9FB] dark:bg-[#1B1F26] border p-3.5 space-y-2.5 ${
                          st.status.id === 'in_progress' && isCrossMonth
                            ? 'border-[#3D9A6B]/45 dark:border-[#6EE79A]/35'
                            : 'border-[#ECEFF4] dark:border-[#222732]'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2.5">
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="text-xs font-display font-bold text-[#1F2328] dark:text-[#F1F3F5] tabular-nums">
                                {st.breakdown.cycle.label}
                              </span>
                              <span
                                className={`text-[10px] font-bold px-1.5 py-0.5 rounded-md whitespace-nowrap ${statementStatusClasses(st.status.id)}`}
                              >
                                {st.status.label}
                              </span>
                            </div>
                            <div className="text-[11px] text-[#6E7681] dark:text-[#9AA3AF] tabular-nums mt-0.5">
                              {isDebitCard(card)
                                ? `Scalato il ${formatDebitDate(st.dueDateISO, selectedPeriod.year)}`
                                : `Addebito ${formatDebitDate(st.dueDateISO, selectedPeriod.year)}`}
                              {isUneditedZero && amountDrafts[draftKey] === undefined
                                ? ' · Non inserito'
                                : ` · ${card.paymentMethod}`}
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            <div className="relative">
                              <input
                                type="text"
                                inputMode="decimal"
                                placeholder="0,00"
                                aria-label={`Estratto ${card.name} ciclo ${st.breakdown.cycle.label}`}
                                value={rawDraft}
                                onChange={(e) =>
                                  setAmountDrafts((prev) => ({
                                    ...prev,
                                    [draftKey]: e.target.value,
                                  }))
                                }
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') {
                                    e.preventDefault();
                                    void commitAmount();
                                  }
                                }}
                                className="w-[92px] min-h-[36px] px-2.5 pr-5 rounded-xl bg-white dark:bg-[#14171D] border border-[#E8ECF2] dark:border-[#28303D] text-right text-sm font-bold tabular-nums text-[#1F2328] dark:text-[#F1F3F5] focus:outline-none focus:ring-2 focus:ring-[#5A98C4]/40"
                              />
                              <span className="absolute right-2 top-1/2 -translate-y-1/2 text-xs font-semibold text-[#878F9A] pointer-events-none">
                                €
                              </span>
                            </div>
                            <button
                              type="button"
                              disabled={isSavingAmt || parsedDraft === null}
                              onClick={() => void commitAmount()}
                              className="min-h-[36px] px-2.5 rounded-xl bg-[#1F2328] dark:bg-[#F1F3F5] text-white dark:text-[#111317] text-xs font-semibold shrink-0 disabled:opacity-50"
                            >
                              {isSavedAmt ? (
                                <Check className="w-4 h-4" />
                              ) : isSavingAmt ? (
                                '…'
                              ) : (
                                'Salva'
                              )}
                            </button>
                          </div>
                        </div>

                        <div className="pt-2 border-t border-[#ECEFF4] dark:border-[#222732] flex flex-wrap items-center justify-between gap-2 text-xs tabular-nums">
                          <span className="text-[#6E7681] dark:text-[#9AA3AF]">
                            {st.breakdown.linkedFixedTotal > 0
                              ? `Fisse: -${formatEUR(st.breakdown.linkedFixedTotal)} (${st.breakdown.linkedItems.length})`
                              : 'Nessuna spesa fissa'}
                          </span>
                          <span className="font-display font-bold text-[#3D9A6B] dark:text-[#6EE79A]">
                            Extra il {formatDebitDate(st.dueDateISO, selectedPeriod.year)}: {formatEUR(previewExtra)}
                          </span>
                        </div>

                        {st.breakdown.linkedItems.length > 0 && (
                          <div className="pt-1 space-y-1">
                            {st.breakdown.linkedItems.map((item) => (
                              <div
                                key={`${item.expense.id}-${item.occurrenceDate}`}
                                className="flex items-center justify-between gap-2 text-[11px] text-[#6E7681] dark:text-[#9AA3AF] tabular-nums"
                              >
                                <span className="truncate">
                                  · {item.expense.name} ({formatShortDateIT(item.occurrenceDate)})
                                  {item.ratio && item.ratio < 1
                                    ? ` · ${Math.round(item.ratio * 100)}% di ${formatEUR(item.fullAmount ?? item.expense.amount)}`
                                    : ''}
                                </span>
                                <span className="shrink-0 font-semibold">
                                  -{formatEUR(item.amount)}
                                </span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                {/* Single purchase by date adder */}
                <div className="rounded-2xl bg-[#F4F6FA] dark:bg-[#191D24] border border-[#E8ECF2] dark:border-[#262C38] p-3 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <span className="text-[11.5px] font-display font-bold text-[#1F2328] dark:text-[#F1F3F5] inline-flex items-center gap-1.5">
                      <Plus className="w-3.5 h-3.5 text-[#5A98C4]" aria-hidden="true" />
                      <span>Somma spesa singola per data</span>
                    </span>
                    {targetStatement && (
                      <span className="text-[10.5px] font-semibold text-[#5A98C4] tabular-nums">
                        {targetStatement.cycle.label} · add. {formatDebitDate(targetStatement.dueDateISO, selectedPeriod.year)}
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
                    <input
                      type="date"
                      aria-label={`Data spesa singola ${card.name}`}
                      value={purchaseDraft.date}
                      onChange={(e) =>
                        setSinglePurchaseDrafts((prev) => ({
                          ...prev,
                          [card.id]: { ...purchaseDraft, date: e.target.value },
                        }))
                      }
                      className="flex-1 min-w-[138px] min-h-[36px] px-2.5 rounded-xl bg-white dark:bg-[#14171D] border border-[#E8ECF2] dark:border-[#28303D] text-xs font-medium tabular-nums text-[#1F2328] dark:text-[#F1F3F5] focus:outline-none focus:ring-2 focus:ring-[#5A98C4]/40"
                    />
                    <div className="relative shrink-0">
                      <input
                        type="text"
                        inputMode="decimal"
                        placeholder="Importo"
                        aria-label={`Importo spesa singola ${card.name}`}
                        value={purchaseDraft.amount}
                        onChange={(e) =>
                          setSinglePurchaseDrafts((prev) => ({
                            ...prev,
                            [card.id]: { ...purchaseDraft, amount: e.target.value },
                          }))
                        }
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            void handleAddSinglePurchase();
                          }
                        }}
                        className="w-[100px] min-h-[36px] px-2.5 pr-5 rounded-xl bg-white dark:bg-[#14171D] border border-[#E8ECF2] dark:border-[#28303D] text-right text-xs font-bold tabular-nums text-[#1F2328] dark:text-[#F1F3F5] focus:outline-none focus:ring-2 focus:ring-[#5A98C4]/40"
                      />
                      <span className="absolute right-2 top-1/2 -translate-y-1/2 text-[11px] font-semibold text-[#878F9A] pointer-events-none">
                        €
                      </span>
                    </div>
                    <button
                      type="button"
                      disabled={
                        isAddingPurchase ||
                        !targetStatement ||
                        parsedPurchaseAmt === null ||
                        parsedPurchaseAmt <= 0
                      }
                      onClick={() => void handleAddSinglePurchase()}
                      className="min-h-[36px] px-3.5 rounded-xl bg-[#5A98C4] hover:bg-[#4B87B3] text-white text-xs font-semibold shrink-0 disabled:opacity-45 transition-colors"
                    >
                      {isAddingPurchase ? '…' : 'Somma'}
                    </button>
                  </div>

                  {purchaseFeedback[card.id] ? (
                    <p className="text-[11px] font-semibold text-[#3D9A6B] dark:text-[#6EE79A] tabular-nums">
                      {purchaseFeedback[card.id]}
                    </p>
                  ) : (
                    targetStatement &&
                    targetNewTotal !== null && (
                      <p className="text-[11px] text-[#6E7681] dark:text-[#9AA3AF] tabular-nums">
                        Estratto attuale {formatEUR(targetCurrentRaw)} → nuovo totale{' '}
                        <strong className="text-[#1F2328] dark:text-[#F1F3F5]">
                          {formatEUR(targetNewTotal)}
                        </strong>
                      </p>
                    )
                  )}
                </div>

                {/* Action Toolbar: Edit Cycle | Link Fixed | Edit Card | Pause/Resume | Delete */}
                <div className="flex flex-wrap items-center gap-1.5">
                  {!isDebitCard(card) && (
                    <button
                      type="button"
                      onClick={() => toggleCyclePanel(card)}
                      className={`min-h-[34px] px-3 rounded-xl text-[11.5px] font-semibold inline-flex items-center gap-1.5 transition-colors ${
                        cycleOpen
                          ? 'bg-[#1F2328] dark:bg-[#F1F3F5] text-white dark:text-[#111317]'
                          : 'bg-[#F4F5F8] dark:bg-[#1E222B] text-[#1F2328] dark:text-[#F1F3F5]'
                      }`}
                    >
                      <Calendar className="w-3.5 h-3.5" />
                      <span>Ciclo ({getBillingCycleRuleLabel(card)})</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      setOpenLinkCardId((cur) => (cur === card.id ? null : card.id));
                      setOpenCycleCardId(null);
                      setDeleteConfirmId(null);
                    }}
                    className={`min-h-[34px] px-3 rounded-xl text-[11.5px] font-semibold inline-flex items-center gap-1.5 transition-colors ${
                      linkOpen
                        ? 'bg-[#1F2328] dark:bg-[#F1F3F5] text-white dark:text-[#111317]'
                        : 'bg-[#F4F5F8] dark:bg-[#1E222B] text-[#1F2328] dark:text-[#F1F3F5]'
                    }`}
                  >
                    <Link2 className="w-3.5 h-3.5" />
                    <span>Collega spese</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => openEditModal(card)}
                    className="min-h-[34px] px-3 rounded-xl bg-[#F4F5F8] dark:bg-[#1E222B] text-[#1F2328] dark:text-[#F1F3F5] text-[11.5px] font-semibold inline-flex items-center gap-1.5"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                    <span>Modifica</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => void handleToggleActive(card)}
                    className="min-h-[34px] px-3 rounded-xl bg-[#F4F5F8] dark:bg-[#1E222B] text-[#6E7681] dark:text-[#9AA3AF] text-[11.5px] font-semibold inline-flex items-center gap-1.5"
                  >
                    {card.active ? (
                      <>
                        <Pause className="w-3.5 h-3.5" />
                        <span>Pausa</span>
                      </>
                    ) : (
                      <>
                        <Play className="w-3.5 h-3.5" />
                        <span>Riattiva</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setDeleteConfirmId((cur) => (cur === card.id ? null : card.id));
                      setOpenCycleCardId(null);
                      setOpenLinkCardId(null);
                    }}
                    className="min-h-[34px] px-3 rounded-xl bg-[#FDECEC] dark:bg-[#3A2225] text-[#D65A63] text-[11.5px] font-semibold inline-flex items-center gap-1.5 ml-auto"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Elimina</span>
                  </button>
                </div>

                {/* Inline Billing Cycle Editor */}
                {cycleOpen && (
                  <div className="rounded-2xl bg-[#F8F9FB] dark:bg-[#1B1F26] border border-[#E8ECF2] dark:border-[#28303D] p-3.5 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-display font-bold text-[#1F2328] dark:text-[#F1F3F5]">
                        Modifica ciclo estratto
                      </span>
                      <span className="text-[11px] font-semibold text-[#3D9A6B] dark:text-[#6EE79A] tabular-nums">
                        {cyclePreview.label} · add. {formatDebitDate(cyclePreviewPrimary.dueDateISO, selectedPeriod.year)}
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-1.5 bg-white dark:bg-[#14171D] p-1 rounded-xl border border-[#E8ECF2] dark:border-[#222732]">
                      <button
                        type="button"
                        onClick={() =>
                          setCycleDrafts((prev) => ({
                            ...prev,
                            [card.id]: { ...cycleDraft, mode: 'calendar' },
                          }))
                        }
                        className={`min-h-[34px] rounded-lg text-xs font-semibold transition-colors ${
                          cycleDraft.mode === 'calendar'
                            ? 'bg-[#1F2328] dark:bg-[#F1F3F5] text-white dark:text-[#111317]'
                            : 'text-[#6E7681] dark:text-[#9AA3AF]'
                        }`}
                      >
                        1–31 (mese prec.)
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setCycleDrafts((prev) => ({
                            ...prev,
                            [card.id]: { ...cycleDraft, mode: 'custom' },
                          }))
                        }
                        className={`min-h-[34px] rounded-lg text-xs font-semibold transition-colors ${
                          cycleDraft.mode === 'custom'
                            ? 'bg-[#1F2328] dark:bg-[#F1F3F5] text-white dark:text-[#111317]'
                            : 'text-[#6E7681] dark:text-[#9AA3AF]'
                        }`}
                      >
                        Personalizzato
                      </button>
                    </div>

                    {cycleDraft.mode === 'custom' && (
                      <div className="grid grid-cols-2 gap-2.5">
                        <label className="block space-y-1">
                          <span className="text-[11px] font-semibold text-[#6E7681] dark:text-[#9AA3AF]">
                            Dal giorno
                          </span>
                          <input
                            type="number"
                            min={1}
                            max={31}
                            value={cycleDraft.startDay}
                            onChange={(e) =>
                              setCycleDrafts((prev) => ({
                                ...prev,
                                [card.id]: {
                                  ...cycleDraft,
                                  startDay: clampDay(Number(e.target.value)),
                                },
                              }))
                            }
                            className="w-full min-h-[36px] px-3 rounded-xl bg-white dark:bg-[#14171D] border border-[#E8ECF2] dark:border-[#222732] text-sm font-bold tabular-nums text-[#1F2328] dark:text-[#F1F3F5]"
                          />
                        </label>
                        <label className="block space-y-1">
                          <span className="text-[11px] font-semibold text-[#6E7681] dark:text-[#9AA3AF]">
                            Al giorno
                          </span>
                          <input
                            type="number"
                            min={1}
                            max={31}
                            value={cycleDraft.endDay}
                            onChange={(e) =>
                              setCycleDrafts((prev) => ({
                                ...prev,
                                [card.id]: {
                                  ...cycleDraft,
                                  endDay: clampDay(Number(e.target.value)),
                                },
                              }))
                            }
                            className="w-full min-h-[36px] px-3 rounded-xl bg-white dark:bg-[#14171D] border border-[#E8ECF2] dark:border-[#222732] text-sm font-bold tabular-nums text-[#1F2328] dark:text-[#F1F3F5]"
                          />
                        </label>
                      </div>
                    )}

                    <div className="pt-2 border-t border-[#ECEFF4] dark:border-[#262C36] space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold text-[#6E7681] dark:text-[#9AA3AF]">
                          Tipologia carta
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setCycleDrafts((prev) => ({
                              ...prev,
                              [card.id]: {
                                ...cycleDraft,
                                isBusinessCard: !cycleDraft.isBusinessCard,
                                monthOffset:
                                  !cycleDraft.isBusinessCard && cycleDraft.monthOffset === 0
                                    ? -1
                                    : cycleDraft.monthOffset,
                              },
                            }))
                          }
                          className={`min-h-[30px] px-3 rounded-lg text-[11px] font-semibold border transition-colors ${
                            cycleDraft.isBusinessCard
                              ? 'bg-[#1F2328] dark:bg-[#F1F3F5] text-white dark:text-[#111317] border-transparent'
                              : 'bg-white dark:bg-[#14171D] text-[#6E7681] dark:text-[#9AA3AF] border-[#E8ECF2] dark:border-[#222732]'
                          }`}
                        >
                          {cycleDraft.isBusinessCard ? 'Business: ON' : 'Standard'}
                        </button>
                      </div>

                      <label className="block space-y-1">
                        <span className="text-[11px] font-semibold text-[#6E7681] dark:text-[#9AA3AF]">
                          Mese di riferimento ciclo
                        </span>
                        <select
                          value={cycleDraft.monthOffset}
                          onChange={(e) =>
                            setCycleDrafts((prev) => ({
                              ...prev,
                              [card.id]: {
                                ...cycleDraft,
                                monthOffset: clampMonthOffset(Number(e.target.value)),
                              },
                            }))
                          }
                          className="w-full min-h-[36px] px-3 rounded-xl bg-white dark:bg-[#14171D] border border-[#E8ECF2] dark:border-[#222732] text-xs font-semibold text-[#1F2328] dark:text-[#F1F3F5]"
                        >
                          {CYCLE_OFFSET_OPTIONS.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>

                    <div className="flex items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setOpenCycleCardId(null)}
                        className="min-h-[34px] px-3 rounded-xl text-xs font-semibold text-[#6E7681] dark:text-[#9AA3AF]"
                      >
                        Chiudi
                      </button>
                      <button
                        type="button"
                        disabled={savingCycleId === card.id}
                        onClick={() => void handleSaveCycle(card)}
                        className="min-h-[34px] px-4 rounded-xl bg-[#1F2328] dark:bg-[#F1F3F5] text-white dark:text-[#111317] text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
                      >
                        {savedCycleId === card.id ? (
                          <>
                            <Check className="w-3.5 h-3.5" />
                            <span>Salvato</span>
                          </>
                        ) : savingCycleId === card.id ? (
                          <span>Salvo…</span>
                        ) : (
                          <span>Salva ciclo</span>
                        )}
                      </button>
                    </div>
                  </div>
                )}

                {/* Inline Link Fixed Expenses Panel */}
                {linkOpen && (
                  <div className="rounded-2xl bg-[#F8F9FB] dark:bg-[#1B1F26] border border-[#E8ECF2] dark:border-[#28303D] p-3.5 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-display font-bold text-[#1F2328] dark:text-[#F1F3F5]">
                        Spese fisse associate a questa carta
                      </span>
                      <button
                        type="button"
                        onClick={() => setOpenLinkCardId(null)}
                        className="text-[11px] font-semibold text-[#6E7681] dark:text-[#9AA3AF]"
                      >
                        Chiudi
                      </button>
                    </div>
                    <p className="text-[11px] text-[#6E7681] dark:text-[#9AA3AF]">
                      Ogni spesa fissa mantiene la propria scadenza originale; se cade nel ciclo{' '}
                      <strong>
                        {statements.length > 1
                          ? statements.map((s) => s.breakdown.cycle.label).join(' / ')
                          : breakdown.cycle.label}
                      </strong>{' '}
                      viene sottratta automaticamente dall’estratto.
                    </p>

                    {fixedExpenses.length === 0 ? (
                      <p className="text-xs text-[#6E7681] dark:text-[#9AA3AF] py-2">
                        Nessuna spesa fissa presente in questo spazio.
                      </p>
                    ) : (
                      <div className="divide-y divide-[#ECEFF4] dark:divide-[#222732] max-h-56 overflow-y-auto pr-1">
                        {fixedExpenses.map((exp) => {
                          const isLinkedHere = isExpenseLinkedToCard(exp, card);
                          const isSharedExp = exp.paidBy === 'shared' && people.length > 1;
                          const splitRatioDefault = isSharedExp ? 1 / people.length : 1;
                          const currentRatio = isLinkedHere
                            ? getCardLinkedExpenseRatio(exp, card, people)
                            : splitRatioDefault;
                          const otherLinkedCards = creditCards.filter(
                            (other) =>
                              other.card.id !== card.id && isExpenseLinkedToCard(exp, other.card)
                          );
                          const busy = linkingExpenseId === exp.id;
                          const countedInWindow = isLinkedHere && linkedIdsInWindow.has(exp.id);
                          const displayedAmt = isLinkedHere ? exp.amount * currentRatio : exp.amount;
                          const splitPct = Math.round(splitRatioDefault * 100);
                          return (
                            <div
                              key={exp.id}
                              className="py-2 flex items-center justify-between gap-2.5"
                            >
                              <label className="flex items-center gap-2.5 min-w-0 cursor-pointer flex-1">
                                <input
                                  type="checkbox"
                                  checked={isLinkedHere}
                                  disabled={busy}
                                  onChange={async () => {
                                    setLinkingExpenseId(exp.id);
                                    try {
                                      await onToggleLinkExpense(
                                        exp,
                                        card.id,
                                        isLinkedHere ? null : splitRatioDefault
                                      );
                                    } finally {
                                      setLinkingExpenseId(null);
                                    }
                                  }}
                                  className="w-4 h-4 rounded accent-[#3D9A6B] shrink-0"
                                />
                                <div className="min-w-0">
                                  <div className="flex items-center gap-1.5 flex-wrap">
                                    <span className="text-xs font-semibold text-[#1F2328] dark:text-[#F1F3F5] truncate">
                                      {exp.name}
                                    </span>
                                    {isSharedExp && (
                                      <span className="text-[9.5px] font-bold px-1.5 py-0.5 rounded bg-[#ECEFF4] dark:bg-[#232833] text-[#6E7681] dark:text-[#9AA3AF] shrink-0">
                                        {people.length === 2 ? '50/50' : `1/${people.length}`}
                                      </span>
                                    )}
                                  </div>
                                  <div className="text-[10.5px] text-[#6E7681] dark:text-[#9AA3AF] truncate tabular-nums">
                                    Scade {formatShortDateIT(exp.nextDueDate)}
                                    {countedInWindow ? ' · scalata in questo mese' : ''}
                                    {otherLinkedCards.length > 0
                                      ? ` · anche su ${otherLinkedCards.map((o) => `${o.card.name} (${Math.round(getCardLinkedExpenseRatio(exp, o.card, people) * 100)}%)`).join(', ')}`
                                      : ''}
                                  </div>
                                </div>
                              </label>
                              <div className="flex items-center gap-1.5 shrink-0">
                                {isLinkedHere && isSharedExp && (
                                  <div className="inline-flex bg-white dark:bg-[#14171D] rounded-lg p-0.5 border border-[#E8ECF2] dark:border-[#28303D]">
                                    <button
                                      type="button"
                                      disabled={busy}
                                      onClick={async () => {
                                        setLinkingExpenseId(exp.id);
                                        try {
                                          await onToggleLinkExpense(exp, card.id, splitRatioDefault);
                                        } finally {
                                          setLinkingExpenseId(null);
                                        }
                                      }}
                                      className={`px-1.5 py-0.5 rounded-md text-[10px] font-bold tabular-nums transition-colors ${
                                        currentRatio < 0.99
                                          ? 'bg-[#1F2328] dark:bg-[#F1F3F5] text-white dark:text-[#111317]'
                                          : 'text-[#6E7681] dark:text-[#9AA3AF]'
                                      }`}
                                    >
                                      {splitPct}%
                                    </button>
                                    <button
                                      type="button"
                                      disabled={busy}
                                      onClick={async () => {
                                        setLinkingExpenseId(exp.id);
                                        try {
                                          await onToggleLinkExpense(exp, card.id, 1);
                                        } finally {
                                          setLinkingExpenseId(null);
                                        }
                                      }}
                                      className={`px-1.5 py-0.5 rounded-md text-[10px] font-bold tabular-nums transition-colors ${
                                        currentRatio >= 0.99
                                          ? 'bg-[#1F2328] dark:bg-[#F1F3F5] text-white dark:text-[#111317]'
                                          : 'text-[#6E7681] dark:text-[#9AA3AF]'
                                      }`}
                                    >
                                      100%
                                    </button>
                                  </div>
                                )}
                                <span className="text-xs font-bold tabular-nums text-[#1F2328] dark:text-[#F1F3F5]">
                                  {formatEUR(displayedAmt)}
                                </span>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}

                {/* Inline Delete Confirmation */}
                {deleteConfirmId === card.id && (
                  <div className="rounded-2xl bg-[#FDECEC] dark:bg-[#3A2225] p-3 flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[#D65A63]">
                      Eliminare «{card.name}»? Le spese fisse resteranno intatte.
                    </span>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => setDeleteConfirmId(null)}
                        className="min-h-[32px] px-3 rounded-lg bg-white/80 dark:bg-[#1B1F26] text-xs font-semibold text-[#1F2328] dark:text-[#F1F3F5]"
                      >
                        Annulla
                      </button>
                      <button
                        type="button"
                        disabled={deletingId === card.id}
                        onClick={() => void handleConfirmDelete(card.id)}
                        className="min-h-[32px] px-3 rounded-lg bg-[#D65A63] text-white text-xs font-semibold"
                      >
                        {deletingId === card.id ? '…' : 'Conferma'}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}

          <button
            type="button"
            onClick={() => openCreateModal(null)}
            className="w-full min-h-[46px] rounded-2xl bg-[#1F2328] dark:bg-[#F1F3F5] text-white dark:text-[#111317] text-sm font-semibold flex items-center justify-center gap-2 shadow-sm active:scale-[0.985] transition-transform"
          >
            <Plus className="w-4 h-4" />
            <span>Aggiungi nuova carta</span>
          </button>
        </div>
      )}

      <CardEditorModal
        open={editorOpen}
        editingCard={editingCard}
        initialTemplate={initialTemplate}
        people={people}
        defaultReminderDays={defaultReminderDays}
        selectedYear={selectedPeriod.year}
        selectedMonth={selectedPeriod.month}
        onClose={() => setEditorOpen(false)}
        onSave={onSaveCard}
        onDelete={onDeleteCard}
      />
    </div>
  );
};
