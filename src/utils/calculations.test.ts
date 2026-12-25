import test from 'node:test';
import assert from 'node:assert/strict';
import { CATEGORIES } from '../data/catalog';
import { Expense } from '../types/expense';
import { groupExpensesByCategory } from './calculations';

function makeExpense(overrides: Partial<Expense>): Expense {
  return {
    id: overrides.id || 'exp-1',
    name: overrides.name || 'Spesa test',
    provider: overrides.provider || 'Provider',
    category: overrides.category || 'streaming',
    amount: overrides.amount ?? 10,
    currency: 'EUR',
    frequency: overrides.frequency || 'monthly',
    nextDueDate: overrides.nextDueDate || '2026-12-28',
    lastPaidDate: overrides.lastPaidDate ?? null,
    color: overrides.color || '#E05263',
    iconKey: overrides.iconKey || 'receipt',
    reminderDays: 3,
    paymentMethod: overrides.paymentMethod || 'Carta di credito / debito',
    autoPay: overrides.autoPay ?? true,
    notes: '',
    active: true,
    ownerId: 'u1',
    createdAt: null,
    updatedAt: null,
    ...overrides,
  };
}

test('category labels keep only the first word except Auto & Moto', () => {
  const byId = Object.fromEntries(CATEGORIES.map((c) => [c.id, c.label]));
  assert.equal(byId.streaming, 'Streaming');
  assert.equal(byId.energia, 'Energia');
  assert.equal(byId.telefonia, 'Telefonia');
  assert.equal(byId.casa, 'Casa');
  assert.equal(byId.finanza, 'Finanza');
  assert.equal(byId.software, 'Cloud');
  assert.equal(byId.auto, 'Auto & Moto');
  assert.equal(byId.salute, 'Salute');
  assert.equal(byId.altro, 'Altro');
});

test('groupExpensesByCategory groups expenses and totals accurately', () => {
  const netflix = makeExpense({ id: '1', name: 'Netflix', category: 'streaming', amount: 12.99, nextDueDate: '2026-12-28' });
  const spotify = makeExpense({ id: '2', name: 'Spotify', category: 'streaming', amount: 10.99, nextDueDate: '2026-12-27' });
  const bollo = makeExpense({ id: '3', name: 'Bollo Auto', category: 'auto', amount: 240, frequency: 'annual', nextDueDate: '2026-12-26', autoPay: false });

  const all = [netflix, spotify, bollo];
  const items = all.map((expense) => ({
    expense,
    effectiveDue: expense.nextDueDate,
    auto: Boolean(expense.autoPay),
    effectivePayer: 'person1',
  }));

  const byDate = groupExpensesByCategory(items, all, 'date');
  assert.equal(byDate.length, 2);
  assert.equal(byDate[0].category, 'auto');
  assert.equal(byDate[0].label, 'Auto & Moto');
  assert.equal(byDate[0].totalAmount, 240);
  assert.equal(byDate[0].monthlyTotal, 20);
  assert.equal(byDate[1].category, 'streaming');
  assert.equal(byDate[1].label, 'Streaming');
  assert.equal(byDate[1].items.length, 2);
  assert.equal(byDate[1].totalAmount, 23.98);
  assert.equal(byDate[1].nextDueDate, '2026-12-27');

  const byAlpha = groupExpensesByCategory(items, all, 'alpha');
  assert.equal(byAlpha[0].category, 'auto');
  assert.equal(byAlpha[1].category, 'streaming');
});
