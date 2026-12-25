export type ExpenseCategory =
  | 'streaming'
  | 'energia'
  | 'telefonia'
  | 'casa'
  | 'finanza'
  | 'software'
  | 'auto'
  | 'salute'
  | 'altro';

export type ExpenseFrequency =
  | 'monthly'
  | 'bimonthly'
  | 'quarterly'
  | 'semiannual'
  | 'annual'
  | 'custom_dates'
  | 'one_time';

export type ExpensePayer = string;

export interface PersonEntry {
  id: string;
  name: string;
  color: string;
}

export interface GroupMember {
  id: string;
  name: string;
  color: string;
  email: string | null;
  locked: boolean;
  uid: string | null;
}

export interface ExpenseGroup {
  id: string;
  name: string;
  ownerId: string;
  memberEmails: string[];
  memberUids: string[];
  members: GroupMember[];
  createdAt?: string | null;
  updatedAt?: string | null;
}

export type GroupNotificationType =
  | 'add'
  | 'update'
  | 'delete'
  | 'paid'
  | 'unpaid'
  | 'group';

export interface GroupNotification {
  id: string;
  groupId: string;
  groupName?: string;
  type: GroupNotificationType;
  message: string;
  expenseName: string;
  actorEmail: string;
  actorName: string;
  recipientEmails: string[];
  readBy: string[];
  dismissedBy: string[];
  createdAt: string | null;
}

export type AppTab = 'dashboard' | 'cards' | 'charts' | 'summary' | 'reminders' | 'settings';

export type BillingCycleMode = 'calendar' | 'custom';
export type CardType = 'credit' | 'debit';

export interface Expense {
  id: string;
  name: string;
  provider: string;
  category: ExpenseCategory;
  amount: number;
  currency: 'EUR';
  frequency: ExpenseFrequency;
  nextDueDate: string;
  customDates?: string[];
  lastPaidDate: string | null;
  color: string;
  iconKey: string;
  reminderDays: number;
  paymentMethod: string;
  autoPay?: boolean;
  paidBy?: ExpensePayer;
  payerPaymentMethods?: Record<string, string>;
  isCreditCard?: boolean;
  cardType?: CardType;
  isBusinessCard?: boolean;
  monthlyAmounts?: Record<string, number>;
  billingCycleMode?: BillingCycleMode;
  billingCycleStartDay?: number;
  billingCycleEndDay?: number;
  billingCycleMonthOffset?: number;
  linkedCardId?: string | null;
  linkedExpenseIds?: string[];
  linkedExpenseRatios?: Record<string, number>;
  notes: string;
  active: boolean;
  ownerId: string;
  createdAt?: string | null;
  updatedAt?: string | null;
}

export type ExpenseDraft = Omit<Expense, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>;

export interface UserPreferences {
  notificationsEnabled: boolean;
  defaultReminderDays: number;
  theme: 'light' | 'dark';
  person1Name?: string;
  person2Name?: string;
  people?: PersonEntry[];
  hidePersonalWorkspace?: boolean;
  monthlySalary?: number;
  salaryPayDay?: number;
  thirteenthAmount?: number;
  thirteenthDate?: string;
  fourteenthAmount?: number;
  fourteenthDate?: string;
  salaryCycleMode?: 'payday' | 'calendar';
  hideSalaryAmounts?: boolean;
  personalBudgetPersonId?: string;
}

export interface CategoryMeta {
  id: ExpenseCategory;
  label: string;
  shortLabel: string;
  defaultColor: string;
}

export interface CatalogTemplate {
  id: string;
  name: string;
  provider: string;
  category: ExpenseCategory;
  defaultAmount: number;
  frequency: ExpenseFrequency;
  color: string;
  iconKey: string;
  paymentMethod?: string;
  autoPay?: boolean;
  isCreditCard?: boolean;
  cardType?: CardType;
  isBusinessCard?: boolean;
  billingCycleMode?: BillingCycleMode;
  billingCycleStartDay?: number;
  billingCycleEndDay?: number;
  billingCycleMonthOffset?: number;
  customDates?: string[];
  description: string;
}

export interface PeriodSummary {
  total: number;
  paid: number;
  remaining: number;
  dueCount: number;
  paidCount: number;
  remainingCount: number;
  progressPct: number;
}

export interface MonthlyCashflowPoint {
  monthIndex: number;
  label: string;
  paid: number;
  remaining: number;
  total: number;
}

export interface CategoryBreakdownItem {
  category: ExpenseCategory;
  label: string;
  color: string;
  monthlyTotal: number;
  annualTotal: number;
  sharePct: number;
  count: number;
}
