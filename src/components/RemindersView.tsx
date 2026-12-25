import React, { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Bell, Check, RefreshCw, Trash2, X } from 'lucide-react';
import { isExpenseAutoPay } from '../data/catalog';
import { Expense, GroupNotification } from '../types/expense';
import {
  canMarkExpensePaid,
  findLinkedCardForExpense,
  formatDateIT,
  formatEUR,
  getCardStatementBreakdown,
  getDaysUntil,
  getEffectiveNextDueDate,
  getRelativeDueLabel,
  isCreditCardExpense,
  isOneTimePaid,
} from '../utils/calculations';
import { playFeedback } from '../utils/feedback';
import { ProviderBadge } from './BrandIcon';

interface RemindersViewProps {
  expenses: Expense[];
  notifications: GroupNotification[];
  unreadBadgeCount: number;
  userEmail: string;
  onMarkPaid: (expense: Expense) => Promise<void>;
  onDismissNotification: (notification: GroupNotification) => Promise<void>;
  onDismissAllNotifications: () => Promise<void>;
  onMarkNotificationsRead: () => Promise<void>;
  onBack?: () => void;
}

function formatNotifTime(iso: string | null): string {
  if (!iso) return '';
  try {
    const d = new Date(iso);
    return d.toLocaleString('it-IT', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

export const RemindersView: React.FC<RemindersViewProps> = ({
  expenses,
  notifications,
  unreadBadgeCount,
  userEmail,
  onMarkPaid,
  onDismissNotification,
  onDismissAllNotifications,
  onMarkNotificationsRead,
  onBack,
}) => {
  const [markingId, setMarkingId] = useState<string | null>(null);
  const [clearingAll, setClearingAll] = useState(false);
  const [clearedMsg, setClearedMsg] = useState(false);

  const emailLower = userEmail.toLowerCase();
  const hasUnread = notifications.some((n) => !n.readBy.includes(emailLower));
  const hasAnythingToClear = notifications.length > 0 || unreadBadgeCount > 0;

  useEffect(() => {
    if (hasUnread) {
      void onMarkNotificationsRead();
    }
  }, [hasUnread, onMarkNotificationsRead]);

  const activeCards = useMemo(
    () => expenses.filter((e) => isCreditCardExpense(e)),
    [expenses]
  );

  const upcoming = useMemo(() => {
    return expenses
      .filter((e) => e.active && !isOneTimePaid(e))
      .map((expense) => {
        const effectiveDue = getEffectiveNextDueDate(expense);
        const isCard = isCreditCardExpense(expense);
        const cardBreakdown = isCard
          ? getCardStatementBreakdown(expense, effectiveDue, expenses)
          : null;
        return {
          expense,
          effectiveDue,
          auto: isExpenseAutoPay(expense),
          cardBreakdown,
          displayAmount: cardBreakdown ? cardBreakdown.netVariableAmount : expense.amount,
          linkedCardName: !isCard
            ? findLinkedCardForExpense(expense, activeCards)?.name
            : undefined,
        };
      })
      .sort((a, b) => a.effectiveDue.localeCompare(b.effectiveDue));
  }, [expenses, activeCards]);

  const manualDue = upcoming.filter(
    (item) => !item.auto && canMarkExpensePaid(item.effectiveDue)
  );
  const autoUpcoming = upcoming.filter(
    (item) => item.auto && getDaysUntil(item.effectiveDue) <= 30
  );

  const handleMarkPaid = async (expense: Expense, effectiveDue: string) => {
    if (!canMarkExpensePaid(effectiveDue)) return;
    playFeedback('pay');
    setMarkingId(expense.id);
    try {
      await onMarkPaid(expense);
    } finally {
      setMarkingId(null);
    }
  };

  const handleClearAll = async () => {
    if (!hasAnythingToClear) return;
    playFeedback('delete');
    setClearingAll(true);
    try {
      await onDismissAllNotifications();
      setClearedMsg(true);
      window.setTimeout(() => setClearedMsg(false), 2500);
    } finally {
      setClearingAll(false);
    }
  };

  return (
    <div className="space-y-5">
      {onBack && (
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => {
              playFeedback('tap');
              onBack();
            }}
            className="min-h-[34px] px-3 rounded-xl bg-white dark:bg-[#14171D] border border-[#E8ECF2] dark:border-[#222732] text-xs font-semibold text-[#1F2328] dark:text-[#F1F3F5] inline-flex items-center gap-1.5 whitespace-nowrap active:scale-[0.98] transition-transform"
          >
            <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Torna a Spese</span>
          </button>
          <span className="font-display font-bold text-sm text-[#1F2328] dark:text-[#F1F3F5]">
            Scadenze e avvisi
          </span>
        </div>
      )}
      {/* Compact Notifications header always visible with small delete button */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between gap-2 px-1">
          <h3 className="font-display font-bold text-sm text-[#6E7681] dark:text-[#9AA3AF] flex items-center gap-1.5">
            <Bell className="w-3.5 h-3.5" />
            <span>
              Notifiche{notifications.length > 0 ? ` (${notifications.length})` : ''}
            </span>
          </h3>

          <button
            type="button"
            disabled={clearingAll || !hasAnythingToClear}
            onClick={handleClearAll}
            title="Elimina tutte le notifiche e azzera il badge"
            aria-label="Elimina notifiche"
            className="min-h-[30px] px-2.5 rounded-lg bg-[#FDECEC] dark:bg-[#3A2225] text-[#D65A63] text-[11px] font-semibold inline-flex items-center gap-1 disabled:opacity-35 disabled:cursor-not-allowed active:scale-[0.97] transition-transform"
          >
            <Trash2 className="w-3 h-3" />
            <span>{clearingAll ? 'Elimino…' : 'Elimina tutte'}</span>
          </button>
        </div>

        {clearedMsg && (
          <div className="rounded-xl bg-[#F2F8F4] dark:bg-[#192820] px-3 py-2 text-xs font-medium text-[#3D9A6B] dark:text-[#6EC296]">
            Notifiche eliminate.
          </div>
        )}

        {notifications.length === 0 ? (
          <div className="bg-white dark:bg-[#14171D] rounded-2xl px-4 py-3 text-xs text-[#6E7681] dark:text-[#9AA3AF] border border-[#E8ECF2] dark:border-[#222732]">
            Nessuna notifica da mostrare.
          </div>
        ) : (
          <div className="space-y-2">
            {notifications.map((n) => (
              <div
                key={n.id}
                className="bg-white dark:bg-[#14171D] rounded-2xl px-4 py-3 border border-[#E8ECF2] dark:border-[#222732] flex items-start justify-between gap-3"
              >
                <div className="min-w-0 flex-1">
                  <p className="text-sm text-[#1F2328] dark:text-[#F1F3F5] leading-snug">
                    {n.message}
                  </p>
                  <p className="text-[11px] text-[#6E7681] dark:text-[#9AA3AF] mt-1 tabular-nums">
                    {n.groupName ? `${n.groupName} · ` : ''}
                    {formatNotifTime(n.createdAt)}
                  </p>
                </div>
                <button
                  type="button"
                  aria-label="Elimina notifica"
                  onClick={() => onDismissNotification(n)}
                  className="w-7 h-7 rounded-lg flex items-center justify-center text-[#878F9A] hover:text-[#D65A63] hover:bg-[#FDECEC] dark:hover:bg-[#3A2225] shrink-0 transition-colors"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="space-y-2.5">
        <h3 className="font-display font-bold text-sm text-[#6E7681] dark:text-[#9AA3AF] px-1">
          Da confermare manualmente (30 gg)
        </h3>
        {manualDue.length === 0 ? (
          <div className="bg-white dark:bg-[#14171D] rounded-2xl p-4 text-sm text-[#6E7681] dark:text-[#9AA3AF] border border-[#E8ECF2] dark:border-[#222732]">
            Nessun bonifico o bollettino manuale in scadenza nei prossimi 30 giorni.
          </div>
        ) : (
          manualDue.map(({ expense, effectiveDue, cardBreakdown, displayAmount, linkedCardName }) => (
            <div
              key={expense.id}
              style={{ backgroundColor: expense.color }}
              className="rounded-2xl px-4 py-3 text-white flex items-center gap-3 min-h-[66px]"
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
                <div className="font-display font-semibold text-sm truncate">{expense.name}</div>
                <div className="text-xs text-white/80 tabular-nums truncate">
                  {formatDateIT(effectiveDue)} · {getRelativeDueLabel(effectiveDue)}
                  {cardBreakdown && cardBreakdown.linkedFixedTotal > 0
                    ? ` · Estratto ${formatEUR(cardBreakdown.rawAmount)} - Fisse ${formatEUR(cardBreakdown.linkedFixedTotal)}`
                    : cardBreakdown
                      ? ` · Ciclo ${cardBreakdown.cycle.label}`
                      : linkedCardName
                        ? ` · su ${linkedCardName}`
                        : ''}
                </div>
              </div>
              <div className="font-display font-bold text-sm tabular-nums shrink-0">
                {formatEUR(displayAmount)}
              </div>
              <button
                type="button"
                disabled={markingId === expense.id}
                onClick={() => handleMarkPaid(expense, effectiveDue)}
                aria-label={`Segna ${expense.name} come pagata`}
                className="w-9 h-9 rounded-full bg-white/18 hover:bg-white/28 flex items-center justify-center shrink-0"
              >
                <Check className="w-4 h-4 text-white" strokeWidth={2.5} />
              </button>
            </div>
          ))
        )}
      </div>

      <div className="space-y-2.5">
        <h3 className="font-display font-bold text-sm text-[#6E7681] dark:text-[#9AA3AF] px-1">
          Addebiti automatici in arrivo (30 gg)
        </h3>
        {autoUpcoming.length === 0 ? (
          <div className="bg-white dark:bg-[#14171D] rounded-2xl p-4 text-sm text-[#6E7681] dark:text-[#9AA3AF] border border-[#E8ECF2] dark:border-[#222732]">
            Nessun addebito automatico nei prossimi 30 giorni.
          </div>
        ) : (
          autoUpcoming.map(({ expense, effectiveDue, cardBreakdown, displayAmount, linkedCardName }) => (
            <div
              key={expense.id}
              className="bg-white dark:bg-[#14171D] rounded-2xl px-4 py-3 flex items-center gap-3 min-h-[64px] border border-[#E8ECF2] dark:border-[#222732]"
            >
              <div
                style={{ backgroundColor: expense.color }}
                className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
              >
                <ProviderBadge
                  iconKey={expense.iconKey}
                  name={expense.name}
                  provider={expense.provider}
                  category={expense.category}
                  size="sm"
                  surface="bare"
                />
              </div>
              <div className="min-w-0 flex-1">
                <div className="font-display font-semibold text-sm text-[#1F2328] dark:text-[#F1F3F5] truncate">
                  {expense.name}
                </div>
                <div className="text-xs text-[#6E7681] dark:text-[#9AA3AF] flex items-center gap-1 tabular-nums truncate">
                  <RefreshCw className="w-3 h-3 shrink-0" />
                  <span className="truncate">
                    {formatDateIT(effectiveDue)} · {expense.paymentMethod}
                    {cardBreakdown && cardBreakdown.linkedFixedTotal > 0
                      ? ` · Estratto ${formatEUR(cardBreakdown.rawAmount)} - Fisse ${formatEUR(cardBreakdown.linkedFixedTotal)}`
                      : cardBreakdown
                        ? ` · Ciclo ${cardBreakdown.cycle.label}`
                        : linkedCardName
                          ? ` · su ${linkedCardName}`
                          : ''}
                  </span>
                </div>
              </div>
              <div className="font-display font-bold text-sm tabular-nums text-[#1F2328] dark:text-[#F1F3F5] shrink-0">
                {formatEUR(displayAmount)}
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
};
