import { initializeApp } from 'firebase/app';
import {
  GoogleAuthProvider,
  getAuth,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  User,
} from 'firebase/auth';
import {
  arrayUnion,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  initializeFirestore,
  limit,
  memoryLocalCache,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import {
  buildSampleExpenses,
  defaultAutoPayForMethod,
  detectCategoryFromExpense,
  getCategoryColor,
} from '../data/catalog';
import {
  BillingCycleMode,
  Expense,
  ExpenseCategory,
  ExpenseDraft,
  ExpenseFrequency,
  ExpenseGroup,
  ExpensePayer,
  GroupMember,
  GroupNotification,
  GroupNotificationType,
  PersonEntry,
  UserPreferences,
} from '../types/expense';
import { PERSON_PALETTE, todayISO } from '../utils/calculations';

const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = initializeFirestore(
  app,
  {
    experimentalForceLongPolling: true,
    ignoreUndefinedProperties: true,
    localCache: memoryLocalCache(),
  },
  firebaseConfig.firestoreDatabaseId
);
const googleProvider = new GoogleAuthProvider();

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string;
    email?: string | null;
    emailVerified?: boolean;
    isAnonymous?: boolean;
    tenantId?: string | null;
    providerInfo: {
      providerId: string;
      displayName: string | null;
      email: string | null;
      photoUrl: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData.map((provider) => ({
          providerId: provider.providerId,
          displayName: provider.displayName,
          email: provider.email,
          photoUrl: provider.photoURL,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error:', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

let connectionTested = false;

export async function testConnection(): Promise<void> {
  if (connectionTested) return;
  if (typeof navigator !== 'undefined' && !navigator.onLine) return;
  connectionTested = true;
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

export function observeAuth(callback: (user: User | null) => void) {
  return onAuthStateChanged(auth, (user) => {
    if (user) {
      void testConnection();
    }
    callback(user);
  });
}

export async function signInWithGoogle(): Promise<User> {
  const result = await signInWithPopup(auth, googleProvider);
  return result.user;
}

export async function signOutUser(): Promise<void> {
  await signOut(auth);
}

function formatTimestamp(ts: unknown): string | null {
  if (ts instanceof Timestamp) return ts.toDate().toISOString();
  return null;
}

function normalizeEmail(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const clean = raw.trim().toLowerCase();
  if (!clean || !clean.includes('@') || clean.length > 120) return null;
  return clean;
}

function sanitizeCustomDates(dates?: string[]): string[] {
  if (!Array.isArray(dates)) return [];
  return Array.from(
    new Set(dates.filter((d) => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d)))
  )
    .sort()
    .slice(0, 24);
}

function sanitizeMonthlyAmounts(raw: unknown): Record<string, number> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const entries = Object.entries(raw as Record<string, unknown>)
    .filter(([k]) => /^\d{4}-\d{2}$/.test(k))
    .sort(([a], [b]) => b.localeCompare(a))
    .slice(0, 36);
  const clean: Record<string, number> = {};
  for (const [key, value] of entries) {
    const num = Number(value);
    if (Number.isFinite(num) && num >= 0 && num <= 1_000_000) {
      clean[key] = Number(num.toFixed(2));
    }
  }
  return clean;
}

function sanitizeBillingCycleMode(raw: unknown): BillingCycleMode {
  return raw === 'custom' ? 'custom' : 'calendar';
}

function sanitizeCycleDay(raw: unknown, fallback: number): number {
  const num = Math.round(Number(raw));
  if (!Number.isFinite(num)) return fallback;
  return Math.min(31, Math.max(1, num));
}

function sanitizeBillingCycleMonthOffset(raw: unknown): number {
  const num = Math.round(Number(raw));
  if (!Number.isFinite(num)) return 0;
  return Math.min(1, Math.max(-6, num));
}

function sanitizeLinkedCardId(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const clean = raw.trim().slice(0, 128);
  return /^[a-zA-Z0-9_-]{1,128}$/.test(clean) ? clean : null;
}

function sanitizeLinkedExpenseIds(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const clean: string[] = [];
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const id = item.trim().slice(0, 128);
    if (!/^[a-zA-Z0-9_-]{1,128}$/.test(id) || seen.has(id)) continue;
    seen.add(id);
    clean.push(id);
    if (clean.length >= 200) break;
  }
  return clean;
}

function sanitizeCardType(raw: unknown): 'credit' | 'debit' {
  return raw === 'debit' ? 'debit' : 'credit';
}

function sanitizeLinkedExpenseRatios(raw: unknown): Record<string, number> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const entries = Object.entries(raw as Record<string, unknown>);
  const clean: Record<string, number> = {};
  for (const [k, v] of entries) {
    const id = k.trim().slice(0, 128);
    if (!/^[a-zA-Z0-9_-]{1,128}$/.test(id)) continue;
    const num = Number(v);
    if (!Number.isFinite(num) || num <= 0 || num > 1) continue;
    clean[id] = Number(Math.max(0.01, Math.min(1, num)).toFixed(4));
    if (Object.keys(clean).length >= 200) break;
  }
  return clean;
}

function sanitizePayerPaymentMethods(raw: unknown): Record<string, string> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const entries = Object.entries(raw as Record<string, unknown>);
  const clean: Record<string, string> = {};
  for (const [k, v] of entries) {
    const pid = k.trim().slice(0, 32);
    if (!/^[a-zA-Z0-9_-]{1,32}$/.test(pid)) continue;
    if (typeof v !== 'string') continue;
    const method = v.trim().slice(0, 50);
    if (!method) continue;
    clean[pid] = method;
    if (Object.keys(clean).length >= 8) break;
  }
  return clean;
}

const VALID_CATEGORIES = new Set<ExpenseCategory>([
  'streaming',
  'energia',
  'telefonia',
  'casa',
  'finanza',
  'software',
  'auto',
  'salute',
  'altro',
]);

const VALID_FREQUENCIES = new Set<ExpenseFrequency>([
  'monthly',
  'bimonthly',
  'quarterly',
  'semiannual',
  'annual',
  'custom_dates',
  'one_time',
]);

function normalizePaidBy(raw: unknown): ExpensePayer {
  if (typeof raw === 'string') {
    const clean = raw.trim().slice(0, 32);
    if (/^[a-zA-Z0-9_-]+$/.test(clean)) return clean;
  }
  return 'person1';
}

function sanitizePersonName(raw: unknown, fallback: string): string {
  if (typeof raw !== 'string') return fallback;
  const trimmed = raw.trim().slice(0, 30);
  return trimmed.length > 0 ? trimmed : fallback;
}

function sanitizePeopleList(raw: unknown, fallbackP1: string, fallbackP2: string): PersonEntry[] {
  if (Array.isArray(raw) && raw.length > 0) {
    const seen = new Set<string>();
    const clean: PersonEntry[] = [];
    for (let i = 0; i < raw.length && clean.length < 8; i += 1) {
      const entry = raw[i] as Record<string, unknown>;
      if (!entry || typeof entry !== 'object') continue;
      const rawId = typeof entry.id === 'string' ? entry.id.trim().slice(0, 32) : '';
      const id = /^[a-zA-Z0-9_-]+$/.test(rawId) && rawId !== 'shared' ? rawId : `person${i + 1}`;
      if (seen.has(id)) continue;
      seen.add(id);
      const name = sanitizePersonName(entry.name, `Persona ${clean.length + 1}`);
      const color =
        typeof entry.color === 'string' && /^#[0-9A-Fa-f]{6}$/.test(entry.color)
          ? entry.color
          : PERSON_PALETTE[clean.length % PERSON_PALETTE.length];
      clean.push({ id, name, color });
    }
    if (clean.length > 0) return clean;
  }
  return [
    { id: 'person1', name: fallbackP1, color: PERSON_PALETTE[0] },
    { id: 'person2', name: fallbackP2, color: PERSON_PALETTE[1] },
  ];
}

function sanitizeGroupMembers(
  raw: unknown,
  existingMembers?: GroupMember[]
): GroupMember[] {
  const existingById = new Map<string, GroupMember>();
  if (Array.isArray(existingMembers)) {
    for (const em of existingMembers) {
      existingById.set(em.id, em);
    }
  }

  if (!Array.isArray(raw) || raw.length === 0) return [];
  const seen = new Set<string>();
  const clean: GroupMember[] = [];

  for (let i = 0; i < raw.length && clean.length < 8; i += 1) {
    const entry = raw[i] as Record<string, unknown>;
    if (!entry || typeof entry !== 'object') continue;
    const rawId = typeof entry.id === 'string' ? entry.id.trim().slice(0, 32) : '';
    const id = /^[a-zA-Z0-9_-]+$/.test(rawId) && rawId !== 'shared' ? rawId : `person${i + 1}`;
    if (seen.has(id)) continue;
    seen.add(id);

    const prev = existingById.get(id);
    const prevLockedWithEmail = Boolean(prev && prev.email && prev.locked);

    const incomingEmail = normalizeEmail(entry.email);
    const email = prevLockedWithEmail ? prev!.email : incomingEmail;
    // Once a name is linked to an email address, the name is permanently locked
    const name = prevLockedWithEmail
      ? prev!.name
      : sanitizePersonName(entry.name, `Persona ${clean.length + 1}`);
    const locked = Boolean(email);
    const color =
      typeof entry.color === 'string' && /^#[0-9A-Fa-f]{6}$/.test(entry.color)
        ? entry.color
        : PERSON_PALETTE[clean.length % PERSON_PALETTE.length];
    const uid =
      typeof entry.uid === 'string' && entry.uid.trim().length > 0
        ? entry.uid.trim().slice(0, 128)
        : prev?.uid || null;

    clean.push({ id, name, color, email, locked, uid });
  }
  return clean;
}

const legacyExpenseIds = new Set<string>();

function normalizeCategory(raw: unknown): ExpenseCategory {
  if (typeof raw === 'string') {
    const k = raw.trim().toLowerCase() as ExpenseCategory;
    if (VALID_CATEGORIES.has(k)) return k;
    if (k.includes('energ') || k.includes('luce') || k.includes('gas')) return 'energia';
    if (k.includes('telef') || k.includes('fibr') || k.includes('mobil')) return 'telefonia';
    if (k.includes('cas') || k.includes('condom') || k.includes('affitt')) return 'casa';
    if (k.includes('finan') || k.includes('banc') || k.includes('mutu') || k.includes('cart')) return 'finanza';
    if (k.includes('stream') || k.includes('media')) return 'streaming';
    if (k.includes('cloud') || k.includes('soft')) return 'software';
    if (k.includes('auto')) return 'auto';
    if (k.includes('salut') || k.includes('sport')) return 'salute';
  }
  return 'altro';
}

function normalizeFrequency(raw: unknown, hasCustomDates: boolean): ExpenseFrequency {
  if (typeof raw === 'string') {
    const k = raw.trim().toLowerCase();
    if (VALID_FREQUENCIES.has(k as ExpenseFrequency)) return k as ExpenseFrequency;
    if (k === 'yearly' || k === 'annuale') return 'annual';
    if (k === 'mensile') return 'monthly';
    if (k === 'bimestrale') return 'bimonthly';
    if (k === 'trimestrale') return 'quarterly';
    if (k === 'semestrale') return 'semiannual';
    if (k.includes('custom') || k.includes('date')) return 'custom_dates';
    if (k.includes('tantum') || k === 'single' || k === 'one-time' || k === 'onetime') return 'one_time';
  }
  return hasCustomDates ? 'custom_dates' : 'monthly';
}

function deriveNextDueDate(d: Record<string, unknown>, customDates: string[]): string {
  if (typeof d.nextDueDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d.nextDueDate)) {
    return d.nextDueDate;
  }
  if (customDates.length > 0) {
    return customDates[0];
  }
  if (typeof d.billingDay === 'number' && Number.isFinite(d.billingDay)) {
    const now = new Date();
    const day = Math.min(31, Math.max(1, Math.round(d.billingDay)));
    const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const dd = String(Math.min(day, daysInMonth)).padStart(2, '0');
    return `${now.getFullYear()}-${m}-${dd}`;
  }
  return todayISO();
}

function mapDocToExpense(
  docId: string,
  d: Record<string, unknown>,
  fallbackOwnerId: string
): Expense {
  const cleanDates = Array.isArray(d.customDates)
    ? sanitizeCustomDates(d.customDates as string[])
    : [];
  const rawName = String(d.name || d.title || d.provider || 'Spesa');
  const rawProvider = String(d.provider || d.name || '');
  const fallbackCategory = normalizeCategory(d.category);
  const category = detectCategoryFromExpense(rawName, rawProvider) ?? fallbackCategory;
  const frequency = normalizeFrequency(d.frequency, cleanDates.length > 0);
  const paymentMethod = String(d.paymentMethod || d.method || 'Carta di credito / debito');
  const autoPay =
    typeof d.autoPay === 'boolean' ? d.autoPay : defaultAutoPayForMethod(paymentMethod);
  const color = getCategoryColor(category);
  const nextDueDate = deriveNextDueDate(d, cleanDates);
  const lastPaidDate =
    typeof d.lastPaidDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d.lastPaidDate)
      ? d.lastPaidDate
      : null;

  const isCreditCard = Boolean(d.isCreditCard);
  const cardType = isCreditCard ? sanitizeCardType(d.cardType) : undefined;
  const isBusinessCard = isCreditCard && cardType !== 'debit' && Boolean(d.isBusinessCard);
  const monthlyAmounts = sanitizeMonthlyAmounts(d.monthlyAmounts);
  const billingCycleMode = sanitizeBillingCycleMode(d.billingCycleMode);
  const billingCycleStartDay = sanitizeCycleDay(d.billingCycleStartDay, billingCycleMode === 'custom' ? 20 : 1);
  const billingCycleEndDay = sanitizeCycleDay(d.billingCycleEndDay, billingCycleMode === 'custom' ? 19 : 31);
  const billingCycleMonthOffset = sanitizeBillingCycleMonthOffset(d.billingCycleMonthOffset);
  const linkedCardId = isCreditCard ? null : sanitizeLinkedCardId(d.linkedCardId);
  const linkedExpenseIds = isCreditCard ? sanitizeLinkedExpenseIds(d.linkedExpenseIds) : [];
  const linkedExpenseRatios = isCreditCard ? sanitizeLinkedExpenseRatios(d.linkedExpenseRatios) : {};
  const payerPaymentMethods = sanitizePayerPaymentMethods(d.payerPaymentMethods);

  return {
    id: docId,
    name: rawName,
    provider: rawProvider,
    category,
    amount: Math.max(0.01, Number(d.amount || 0)),
    currency: 'EUR',
    frequency,
    nextDueDate,
    customDates: cleanDates.length > 0 ? cleanDates : undefined,
    lastPaidDate,
    color,
    iconKey: String(d.iconKey || d.icon || 'receipt'),
    reminderDays: Math.min(30, Math.max(0, Number(d.reminderDays ?? 3))),
    paymentMethod,
    autoPay,
    paidBy: normalizePaidBy(d.paidBy),
    payerPaymentMethods: Object.keys(payerPaymentMethods).length > 0 ? payerPaymentMethods : undefined,
    isCreditCard: isCreditCard || undefined,
    cardType,
    isBusinessCard: isBusinessCard || undefined,
    monthlyAmounts: Object.keys(monthlyAmounts).length > 0 ? monthlyAmounts : undefined,
    billingCycleMode: isCreditCard ? billingCycleMode : undefined,
    billingCycleStartDay: isCreditCard ? billingCycleStartDay : undefined,
    billingCycleEndDay: isCreditCard ? billingCycleEndDay : undefined,
    billingCycleMonthOffset: isCreditCard ? billingCycleMonthOffset : undefined,
    linkedCardId,
    linkedExpenseIds: isCreditCard && linkedExpenseIds.length > 0 ? linkedExpenseIds : undefined,
    linkedExpenseRatios:
      isCreditCard && Object.keys(linkedExpenseRatios).length > 0 ? linkedExpenseRatios : undefined,
    notes: String(d.notes || ''),
    active: d.active !== false,
    ownerId: String(d.ownerId || d.userId || fallbackOwnerId),
    createdAt: formatTimestamp(d.createdAt),
    updatedAt: formatTimestamp(d.updatedAt),
  };
}

function expensesCollectionRef(userId: string, groupId?: string | null) {
  return groupId
    ? collection(db, 'groups', groupId, 'expenses')
    : collection(db, 'users', userId, 'expenses');
}

function expenseDocRef(userId: string, expenseId: string, groupId?: string | null) {
  return groupId
    ? doc(db, 'groups', groupId, 'expenses', expenseId)
    : doc(db, 'users', userId, 'expenses', expenseId);
}

function expensePath(userId: string, expenseId?: string, groupId?: string | null) {
  const base = groupId ? `groups/${groupId}/expenses` : `users/${userId}/expenses`;
  return expenseId ? `${base}/${expenseId}` : base;
}

export function subscribeExpenses(
  userId: string,
  onData: (expenses: Expense[]) => void,
  onError: (err: Error) => void,
  groupId?: string | null
) {
  const path = expensePath(userId, undefined, groupId);
  const q = query(expensesCollectionRef(userId, groupId));

  return onSnapshot(
    q,
    (snapshot) => {
      if (!groupId) legacyExpenseIds.clear();
      const items: Expense[] = snapshot.docs.map((docSnap) => {
        const d = docSnap.data() as Record<string, unknown>;
        if (!groupId && !d.ownerId && typeof d.userId === 'string') {
          legacyExpenseIds.add(docSnap.id);
        }
        return mapDocToExpense(docSnap.id, d, userId);
      });
      items.sort((a, b) => a.nextDueDate.localeCompare(b.nextDueDate));
      onData(items);
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped as Error);
      }
    }
  );
}

export async function createExpense(
  userId: string,
  draft: ExpenseDraft,
  groupId?: string | null,
  customExpenseId?: string
): Promise<string> {
  const colRef = expensesCollectionRef(userId, groupId);
  const ref =
    customExpenseId && /^[a-zA-Z0-9_-]{1,128}$/.test(customExpenseId)
      ? doc(colRef, customExpenseId)
      : doc(colRef);
  const path = expensePath(userId, ref.id, groupId);
  const cleanDates = sanitizeCustomDates(draft.customDates);
  const autoPay =
    typeof draft.autoPay === 'boolean'
      ? draft.autoPay
      : defaultAutoPayForMethod(draft.paymentMethod);

  const payload: Record<string, unknown> = {
    name: draft.name.trim().slice(0, 120),
    provider: draft.provider.trim().slice(0, 80),
    category: draft.category,
    amount: Number(draft.amount),
    currency: 'EUR',
    frequency: draft.frequency,
    nextDueDate:
      draft.frequency === 'custom_dates' && cleanDates.length > 0
        ? cleanDates[0]
        : draft.nextDueDate,
    lastPaidDate: draft.lastPaidDate || null,
    color: getCategoryColor(draft.category),
    iconKey: draft.iconKey.slice(0, 40),
    reminderDays: Math.min(30, Math.max(0, Math.round(draft.reminderDays))),
    paymentMethod: draft.paymentMethod.slice(0, 50),
    autoPay,
    paidBy: normalizePaidBy(draft.paidBy),
    notes: draft.notes.trim().slice(0, 500),
    active: draft.active,
    ownerId: userId,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  if (draft.frequency === 'custom_dates') {
    payload.customDates = cleanDates;
  }
  const cleanPayerMethods = sanitizePayerPaymentMethods(draft.payerPaymentMethods);
  if (Object.keys(cleanPayerMethods).length > 0) {
    payload.payerPaymentMethods = cleanPayerMethods;
  }
  if (draft.isCreditCard) {
    const mode = sanitizeBillingCycleMode(draft.billingCycleMode);
    const cardType = sanitizeCardType(draft.cardType);
    payload.isCreditCard = true;
    payload.cardType = cardType;
    payload.isBusinessCard = cardType !== 'debit' && Boolean(draft.isBusinessCard);
    payload.monthlyAmounts = sanitizeMonthlyAmounts(draft.monthlyAmounts);
    payload.billingCycleMode = cardType === 'debit' ? 'calendar' : mode;
    payload.billingCycleStartDay =
      cardType === 'debit' ? 1 : sanitizeCycleDay(draft.billingCycleStartDay, mode === 'custom' ? 20 : 1);
    payload.billingCycleEndDay =
      cardType === 'debit' ? 31 : sanitizeCycleDay(draft.billingCycleEndDay, mode === 'custom' ? 19 : 31);
    payload.billingCycleMonthOffset =
      cardType === 'debit' ? 0 : sanitizeBillingCycleMonthOffset(draft.billingCycleMonthOffset);
    payload.linkedCardId = null;
    if (Array.isArray(draft.linkedExpenseIds)) {
      payload.linkedExpenseIds = sanitizeLinkedExpenseIds(draft.linkedExpenseIds);
    }
    if (draft.linkedExpenseRatios && typeof draft.linkedExpenseRatios === 'object') {
      const cleanRatios = sanitizeLinkedExpenseRatios(draft.linkedExpenseRatios);
      if (Object.keys(cleanRatios).length > 0) {
        payload.linkedExpenseRatios = cleanRatios;
      }
    }
  } else {
    payload.isCreditCard = false;
    payload.isBusinessCard = false;
    payload.linkedCardId = sanitizeLinkedCardId(draft.linkedCardId);
  }

  try {
    await setDoc(ref, payload);
    return ref.id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function fetchExpensesOnce(
  userId: string,
  groupId?: string | null
): Promise<Expense[]> {
  const path = expensePath(userId, undefined, groupId);
  try {
    const snap = await getDocs(query(expensesCollectionRef(userId, groupId)));
    const items = snap.docs.map((docSnap) =>
      mapDocToExpense(docSnap.id, docSnap.data() as Record<string, unknown>, userId)
    );
    items.sort((a, b) => a.nextDueDate.localeCompare(b.nextDueDate));
    return items;
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function fetchExpenseMetaOnce(
  userId: string,
  expenseId: string,
  groupId?: string | null
): Promise<{ exists: boolean; updatedAtMs: number | null }> {
  const ref = expenseDocRef(userId, expenseId, groupId);
  const path = expensePath(userId, expenseId, groupId);
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      return { exists: false, updatedAtMs: null };
    }
    const data = snap.data() as Record<string, unknown>;
    const updatedAt = data?.updatedAt;
    const updatedAtMs =
      updatedAt instanceof Timestamp ? updatedAt.toMillis() : null;
    return { exists: true, updatedAtMs };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export async function updateExpense(
  userId: string,
  expenseId: string,
  draft: ExpenseDraft,
  groupId?: string | null
): Promise<void> {
  const ref = expenseDocRef(userId, expenseId, groupId);
  const path = expensePath(userId, expenseId, groupId);
  const cleanDates = sanitizeCustomDates(draft.customDates);
  const autoPay =
    typeof draft.autoPay === 'boolean'
      ? draft.autoPay
      : defaultAutoPayForMethod(draft.paymentMethod);

  try {
    const existingSnap = await getDoc(ref);
    const existingData = existingSnap.exists() ? existingSnap.data() : null;
    const existingCreatedAt = existingData?.createdAt ?? null;
    const preservedOwnerId =
      groupId && typeof existingData?.ownerId === 'string' && existingData.ownerId.length > 0
        ? existingData.ownerId
        : userId;

    const cleanPayload: Record<string, unknown> = {
      name: draft.name.trim().slice(0, 120),
      provider: draft.provider.trim().slice(0, 80),
      category: draft.category,
      amount: Number(draft.amount),
      currency: 'EUR',
      frequency: draft.frequency,
      nextDueDate: draft.nextDueDate,
      customDates: draft.frequency === 'custom_dates' ? cleanDates : [],
      lastPaidDate: draft.lastPaidDate || null,
      color: getCategoryColor(draft.category),
      iconKey: draft.iconKey.slice(0, 40),
      reminderDays: Math.min(30, Math.max(0, Math.round(draft.reminderDays))),
      paymentMethod: draft.paymentMethod.slice(0, 50),
      autoPay,
      paidBy: normalizePaidBy(draft.paidBy),
      notes: draft.notes.trim().slice(0, 500),
      active: draft.active,
      ownerId: preservedOwnerId,
      createdAt: existingCreatedAt instanceof Timestamp ? existingCreatedAt : serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    const cleanPayerMethods = sanitizePayerPaymentMethods(draft.payerPaymentMethods);
    if (Object.keys(cleanPayerMethods).length > 0) {
      cleanPayload.payerPaymentMethods = cleanPayerMethods;
    }
    if (draft.isCreditCard) {
      const mode = sanitizeBillingCycleMode(draft.billingCycleMode);
      const cardType = sanitizeCardType(draft.cardType);
      cleanPayload.isCreditCard = true;
      cleanPayload.cardType = cardType;
      cleanPayload.isBusinessCard = cardType !== 'debit' && Boolean(draft.isBusinessCard);
      cleanPayload.monthlyAmounts = sanitizeMonthlyAmounts(draft.monthlyAmounts);
      cleanPayload.billingCycleMode = cardType === 'debit' ? 'calendar' : mode;
      cleanPayload.billingCycleStartDay =
        cardType === 'debit' ? 1 : sanitizeCycleDay(draft.billingCycleStartDay, mode === 'custom' ? 20 : 1);
      cleanPayload.billingCycleEndDay =
        cardType === 'debit' ? 31 : sanitizeCycleDay(draft.billingCycleEndDay, mode === 'custom' ? 19 : 31);
      cleanPayload.billingCycleMonthOffset =
        cardType === 'debit' ? 0 : sanitizeBillingCycleMonthOffset(draft.billingCycleMonthOffset);
      cleanPayload.linkedCardId = null;
      if (Array.isArray(draft.linkedExpenseIds)) {
        cleanPayload.linkedExpenseIds = sanitizeLinkedExpenseIds(draft.linkedExpenseIds);
      } else if (Array.isArray(existingData?.linkedExpenseIds)) {
        cleanPayload.linkedExpenseIds = sanitizeLinkedExpenseIds(existingData.linkedExpenseIds);
      }
      if (draft.linkedExpenseRatios && typeof draft.linkedExpenseRatios === 'object') {
        cleanPayload.linkedExpenseRatios = sanitizeLinkedExpenseRatios(draft.linkedExpenseRatios);
      } else if (existingData?.linkedExpenseRatios && typeof existingData.linkedExpenseRatios === 'object') {
        cleanPayload.linkedExpenseRatios = sanitizeLinkedExpenseRatios(existingData.linkedExpenseRatios);
      }
    } else {
      cleanPayload.isCreditCard = false;
      cleanPayload.isBusinessCard = false;
      cleanPayload.linkedCardId = sanitizeLinkedCardId(draft.linkedCardId);
    }
    await setDoc(ref, cleanPayload);
    if (!groupId) legacyExpenseIds.delete(expenseId);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function updateCreditCardMonthlyAmount(
  userId: string,
  expenseId: string,
  amount: number,
  monthlyAmounts: Record<string, number>,
  groupId?: string | null,
  directDebitDates?: { nextDueDate: string; lastPaidDate: string | null }
): Promise<void> {
  const ref = expenseDocRef(userId, expenseId, groupId);
  const path = expensePath(userId, expenseId, groupId);
  const patch: Record<string, unknown> = {
    amount: Math.max(0.01, Math.min(1_000_000, Number(amount.toFixed(2)))),
    monthlyAmounts: sanitizeMonthlyAmounts(monthlyAmounts),
    updatedAt: serverTimestamp(),
  };
  if (directDebitDates) {
    patch.nextDueDate = directDebitDates.nextDueDate;
    patch.lastPaidDate = directDebitDates.lastPaidDate;
  }
  try {
    await updateDoc(ref, patch);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function updateCreditCardLinkedExpenses(
  userId: string,
  cardId: string,
  linkedExpenseIds: string[],
  linkedExpenseRatios?: Record<string, number>
): Promise<void> {
  const ref = expenseDocRef(userId, cardId, null);
  const path = expensePath(userId, cardId, null);
  const patch: Record<string, unknown> = {
    linkedExpenseIds: sanitizeLinkedExpenseIds(linkedExpenseIds),
    updatedAt: serverTimestamp(),
  };
  if (linkedExpenseRatios !== undefined) {
    patch.linkedExpenseRatios = sanitizeLinkedExpenseRatios(linkedExpenseRatios);
  }
  try {
    await updateDoc(ref, patch);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function markExpensePaid(
  userId: string,
  expenseId: string,
  paidDate: string | null,
  nextDueDate: string,
  groupId?: string | null
): Promise<void> {
  const ref = expenseDocRef(userId, expenseId, groupId);
  const path = expensePath(userId, expenseId, groupId);
  try {
    await updateDoc(ref, {
      lastPaidDate: paidDate,
      nextDueDate,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function toggleExpenseActive(
  userId: string,
  expenseId: string,
  active: boolean,
  groupId?: string | null
): Promise<void> {
  const ref = expenseDocRef(userId, expenseId, groupId);
  const path = expensePath(userId, expenseId, groupId);
  try {
    await updateDoc(ref, {
      active,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteExpense(
  userId: string,
  expenseId: string,
  groupId?: string | null
): Promise<void> {
  const ref = expenseDocRef(userId, expenseId, groupId);
  const path = expensePath(userId, expenseId, groupId);
  try {
    await deleteDoc(ref);
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function deleteAllPersonalExpenses(userId: string): Promise<number> {
  const path = `users/${userId}/expenses`;
  try {
    const snap = await getDocs(collection(db, 'users', userId, 'expenses'));
    if (snap.empty) return 0;
    const docs = snap.docs;
    for (let i = 0; i < docs.length; i += 400) {
      const batch = writeBatch(db);
      for (const d of docs.slice(i, i + 400)) {
        batch.delete(d.ref);
      }
      await batch.commit();
    }
    return docs.length;
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function seedSampleExpenses(
  userId: string,
  groupId?: string | null
): Promise<void> {
  const samples = buildSampleExpenses();
  const batch = writeBatch(db);
  for (const draft of samples) {
    const ref = doc(expensesCollectionRef(userId, groupId));
    const cleanDates = sanitizeCustomDates(draft.customDates);
    const payload: Record<string, unknown> = {
      name: draft.name,
      provider: draft.provider,
      category: draft.category,
      amount: draft.amount,
      currency: 'EUR',
      frequency: draft.frequency,
      nextDueDate: draft.nextDueDate,
      lastPaidDate: null,
      color: draft.color,
      iconKey: draft.iconKey,
      reminderDays: draft.reminderDays,
      paymentMethod: draft.paymentMethod,
      autoPay: Boolean(draft.autoPay),
      notes: draft.notes,
      active: true,
      ownerId: userId,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (draft.frequency === 'custom_dates') {
      payload.customDates = cleanDates;
    }
    batch.set(ref, payload);
  }
  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, expensePath(userId, undefined, groupId));
  }
}

export async function copyPersonalExpensesToGroup(
  userId: string,
  groupId: string
): Promise<number> {
  const personalSnap = await getDocs(collection(db, 'users', userId, 'expenses'));
  if (personalSnap.empty) return 0;

  const batch = writeBatch(db);
  let count = 0;
  for (const docSnap of personalSnap.docs) {
    const d = docSnap.data() as Record<string, unknown>;
    const mapped = mapDocToExpense(docSnap.id, d, userId);
    if (mapped.isCreditCard) continue; // Credit cards stay strictly private per user
    const targetRef = doc(collection(db, 'groups', groupId, 'expenses'));
    const payload: Record<string, unknown> = {
      name: mapped.name.slice(0, 120),
      provider: mapped.provider.slice(0, 80),
      category: mapped.category,
      amount: mapped.amount,
      currency: 'EUR',
      frequency: mapped.frequency,
      nextDueDate: mapped.nextDueDate,
      lastPaidDate: mapped.lastPaidDate || null,
      color: getCategoryColor(mapped.category),
      iconKey: mapped.iconKey.slice(0, 40),
      reminderDays: mapped.reminderDays,
      paymentMethod: mapped.paymentMethod.slice(0, 50),
      autoPay: Boolean(mapped.autoPay),
      paidBy: normalizePaidBy(mapped.paidBy),
      notes: mapped.notes.slice(0, 500),
      active: mapped.active,
      ownerId: userId,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (mapped.frequency === 'custom_dates' && mapped.customDates?.length) {
      payload.customDates = sanitizeCustomDates(mapped.customDates);
    }
    if (mapped.isCreditCard) {
      payload.isCreditCard = true;
      payload.isBusinessCard = Boolean(mapped.isBusinessCard);
      payload.monthlyAmounts = sanitizeMonthlyAmounts(mapped.monthlyAmounts);
      payload.billingCycleMode = sanitizeBillingCycleMode(mapped.billingCycleMode);
      payload.billingCycleStartDay = sanitizeCycleDay(mapped.billingCycleStartDay, 1);
      payload.billingCycleEndDay = sanitizeCycleDay(mapped.billingCycleEndDay, 31);
      payload.billingCycleMonthOffset = sanitizeBillingCycleMonthOffset(mapped.billingCycleMonthOffset);
      payload.linkedCardId = null;
    } else if (mapped.linkedCardId) {
      payload.linkedCardId = sanitizeLinkedCardId(mapped.linkedCardId);
    }
    batch.set(targetRef, payload);
    count += 1;
  }

  try {
    await batch.commit();
    return count;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `groups/${groupId}/expenses`);
  }
}

/**
 * Moves a legacy credit card document from a shared group collection into the
 * owner's private `/users/{userId}/expenses/{card.id}` collection preserving
 * the exact same document ID so `linkedCardId` references remain valid.
 */
export async function migrateGroupCardToPersonal(
  userId: string,
  groupId: string,
  card: Expense
): Promise<void> {
  const personalRef = doc(db, 'users', userId, 'expenses', card.id);
  const groupRef = doc(db, 'groups', groupId, 'expenses', card.id);
  const mode = sanitizeBillingCycleMode(card.billingCycleMode);
  const payload: Record<string, unknown> = {
    name: card.name.trim().slice(0, 120),
    provider: card.provider.trim().slice(0, 80),
    category: card.category,
    amount: Math.max(0.01, Math.min(1_000_000, Number(card.amount))),
    currency: 'EUR',
    frequency: card.frequency,
    nextDueDate: card.nextDueDate,
    lastPaidDate: card.lastPaidDate || null,
    color: getCategoryColor(card.category),
    iconKey: card.iconKey.slice(0, 40),
    reminderDays: Math.min(30, Math.max(0, Math.round(card.reminderDays))),
    paymentMethod: card.paymentMethod.slice(0, 50),
    autoPay: Boolean(card.autoPay),
    paidBy: normalizePaidBy(card.paidBy),
    isCreditCard: true,
    cardType: sanitizeCardType(card.cardType),
    isBusinessCard: card.cardType !== 'debit' && Boolean(card.isBusinessCard),
    monthlyAmounts: sanitizeMonthlyAmounts(card.monthlyAmounts),
    billingCycleMode: card.cardType === 'debit' ? 'calendar' : mode,
    billingCycleStartDay: card.cardType === 'debit' ? 1 : sanitizeCycleDay(card.billingCycleStartDay, mode === 'custom' ? 20 : 1),
    billingCycleEndDay: card.cardType === 'debit' ? 31 : sanitizeCycleDay(card.billingCycleEndDay, mode === 'custom' ? 19 : 31),
    billingCycleMonthOffset: card.cardType === 'debit' ? 0 : sanitizeBillingCycleMonthOffset(card.billingCycleMonthOffset),
    linkedCardId: null,
    notes: card.notes.trim().slice(0, 500),
    active: card.active,
    ownerId: userId,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    const existing = await getDoc(personalRef);
    const batch = writeBatch(db);
    if (!existing.exists()) {
      batch.set(personalRef, payload);
    }
    batch.delete(groupRef);
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${userId}/expenses/${card.id}`);
  }
}

/* ===========================
 * Shared Groups
 * =========================== */

function mapDocToGroup(docId: string, d: Record<string, unknown>): ExpenseGroup {
  const members = sanitizeGroupMembers(d.members);
  const memberEmails = Array.isArray(d.memberEmails)
    ? Array.from(
        new Set(
          d.memberEmails
            .map((e) => normalizeEmail(e))
            .filter((e): e is string => Boolean(e))
        )
      ).slice(0, 8)
    : [];
  const memberUids = Array.isArray(d.memberUids)
    ? Array.from(new Set(d.memberUids.filter((u): u is string => typeof u === 'string'))).slice(0, 8)
    : [];

  return {
    id: docId,
    name: typeof d.name === 'string' && d.name.trim() ? d.name.trim().slice(0, 60) : 'Gruppo spese',
    ownerId: String(d.ownerId || ''),
    memberEmails,
    memberUids,
    members,
    createdAt: formatTimestamp(d.createdAt),
    updatedAt: formatTimestamp(d.updatedAt),
  };
}

export function subscribeUserGroups(
  userEmail: string,
  onData: (groups: ExpenseGroup[]) => void,
  onError?: (err: Error) => void
) {
  const email = normalizeEmail(userEmail);
  if (!email) {
    onData([]);
    return () => {};
  }
  const q = query(collection(db, 'groups'), where('memberEmails', 'array-contains', email));

  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs
        .map((snap) => mapDocToGroup(snap.id, snap.data() as Record<string, unknown>))
        .sort((a, b) => a.name.localeCompare(b.name, 'it'));
      onData(items);
    },
    (err) => {
      console.error('Groups sync error:', err);
      if (onError) onError(err instanceof Error ? err : new Error(String(err)));
    }
  );
}

export async function createGroup(
  user: User,
  name: string,
  initialMembers: Omit<GroupMember, 'locked' | 'uid'>[]
): Promise<string> {
  const email = normalizeEmail(user.email);
  if (!email) throw new Error('Account privo di email verificata.');

  const cleanMembers = sanitizeGroupMembers(
    initialMembers.map((m, idx) => ({
      ...m,
      id: m.id || `person${idx + 1}`,
      uid: normalizeEmail(m.email) === email ? user.uid : null,
      locked: Boolean(normalizeEmail(m.email)),
    }))
  );

  // Guarantee creator is always included and locked to their own email
  if (!cleanMembers.some((m) => m.email === email)) {
    const firstUnlinked = cleanMembers.find((m) => !m.email);
    if (firstUnlinked) {
      firstUnlinked.email = email;
      firstUnlinked.locked = true;
      firstUnlinked.uid = user.uid;
    } else if (cleanMembers.length < 8) {
      cleanMembers.unshift({
        id: 'person1',
        name: sanitizePersonName(user.displayName?.split(' ')[0], 'Io'),
        color: PERSON_PALETTE[0],
        email,
        locked: true,
        uid: user.uid,
      });
    }
  }

  const memberEmails = Array.from(
    new Set([email, ...cleanMembers.map((m) => m.email).filter((e): e is string => Boolean(e))])
  ).slice(0, 8);

  const ref = doc(collection(db, 'groups'));
  const path = `groups/${ref.id}`;
  try {
    await setDoc(ref, {
      name: name.trim().slice(0, 60) || 'Gruppo spese',
      ownerId: user.uid,
      memberEmails,
      memberUids: [user.uid],
      members: cleanMembers,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return ref.id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateGroup(
  groupId: string,
  name: string,
  membersDraft: GroupMember[]
): Promise<void> {
  const ref = doc(db, 'groups', groupId);
  const path = `groups/${groupId}`;

  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) throw new Error('Gruppo non trovato.');
    const existing = mapDocToGroup(snap.id, snap.data() as Record<string, unknown>);

    // Preserve immutable names for any member already linked to an email address
    const cleanMembers = sanitizeGroupMembers(membersDraft, existing.members);
    if (cleanMembers.length === 0) {
      throw new Error('Serve almeno un membro nel gruppo.');
    }

    const currentEmail = normalizeEmail(auth.currentUser?.email);
    const memberEmails = Array.from(
      new Set([
        ...cleanMembers.map((m) => m.email).filter((e): e is string => Boolean(e)),
        ...(currentEmail ? [currentEmail] : []),
      ])
    ).slice(0, 8);

    const memberUids = Array.from(
      new Set([
        ...existing.memberUids,
        ...cleanMembers.map((m) => m.uid).filter((u): u is string => Boolean(u)),
      ])
    ).slice(0, 8);

    await updateDoc(ref, {
      name: name.trim().slice(0, 60) || existing.name,
      members: cleanMembers,
      memberEmails,
      memberUids,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function leaveGroup(groupId: string, userEmail: string, userId: string): Promise<void> {
  const ref = doc(db, 'groups', groupId);
  const path = `groups/${groupId}`;
  const cleanEmail = normalizeEmail(userEmail);
  if (!cleanEmail) return;

  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) return;
    const existing = mapDocToGroup(snap.id, snap.data() as Record<string, unknown>);
    const nextEmails = existing.memberEmails.filter((e) => e !== cleanEmail);
    const nextUids = existing.memberUids.filter((u) => u !== userId);
    const nextMembers = existing.members.map((m) =>
      m.email === cleanEmail ? { ...m, uid: null } : m
    );
    if (nextEmails.length === 0) return;

    await updateDoc(ref, {
      memberEmails: nextEmails,
      memberUids: nextUids,
      members: nextMembers,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteGroup(groupId: string): Promise<void> {
  const path = `groups/${groupId}`;
  try {
    // Clean up subcollections first
    const [expSnap, notifSnap] = await Promise.all([
      getDocs(collection(db, 'groups', groupId, 'expenses')),
      getDocs(collection(db, 'groups', groupId, 'notifications')),
    ]);
    const batch = writeBatch(db);
    for (const d of expSnap.docs) batch.delete(d.ref);
    for (const d of notifSnap.docs) batch.delete(d.ref);
    batch.delete(doc(db, 'groups', groupId));
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

/* ===========================
 * Group Notifications
 * =========================== */

export async function pushGroupNotification(
  group: ExpenseGroup,
  actor: { email: string; name: string },
  type: GroupNotificationType,
  expenseName: string,
  message: string
): Promise<void> {
  const actorEmail = normalizeEmail(actor.email);
  if (!actorEmail) return;
  const recipientEmails = group.memberEmails.filter((e) => e !== actorEmail);
  if (recipientEmails.length === 0) return;

  const ref = doc(collection(db, 'groups', group.id, 'notifications'));
  try {
    await setDoc(ref, {
      type,
      message: message.trim().slice(0, 240),
      expenseName: expenseName.trim().slice(0, 120),
      actorEmail,
      actorName: actor.name.trim().slice(0, 40) || actorEmail.split('@')[0],
      recipientEmails: recipientEmails.slice(0, 8),
      readBy: [],
      dismissedBy: [],
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    console.error('Failed to push group notification:', err);
  }
}

export function subscribeGroupNotifications(
  groupId: string,
  groupName: string,
  userEmail: string,
  onData: (items: GroupNotification[]) => void
) {
  const cleanEmail = normalizeEmail(userEmail);
  if (!cleanEmail) {
    onData([]);
    return () => {};
  }
  const q = query(
    collection(db, 'groups', groupId, 'notifications'),
    where('recipientEmails', 'array-contains', cleanEmail),
    limit(50)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const items: GroupNotification[] = snapshot.docs
        .map((snap) => {
          const d = snap.data() as Record<string, unknown>;
          const recipientEmails = Array.isArray(d.recipientEmails)
            ? d.recipientEmails.map((e) => String(e).toLowerCase())
            : [];
          const readBy = Array.isArray(d.readBy)
            ? d.readBy.map((e) => String(e).toLowerCase())
            : [];
          const dismissedBy = Array.isArray(d.dismissedBy)
            ? d.dismissedBy.map((e) => String(e).toLowerCase())
            : [];
          return {
            id: snap.id,
            groupId,
            groupName,
            type: (String(d.type || 'update') as GroupNotificationType),
            message: String(d.message || ''),
            expenseName: String(d.expenseName || ''),
            actorEmail: String(d.actorEmail || ''),
            actorName: String(d.actorName || ''),
            recipientEmails,
            readBy,
            dismissedBy,
            createdAt: formatTimestamp(d.createdAt),
          };
        })
        .filter((n) => !n.dismissedBy.includes(cleanEmail))
        .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));

      onData(items);
    },
    (err) => {
      const code = (err as { code?: string })?.code;
      if (code === 'permission-denied') {
        onData([]);
        return;
      }
      console.error('Notifications sync error:', err);
    }
  );
}

export async function markNotificationsRead(
  items: GroupNotification[],
  userEmail: string
): Promise<void> {
  const cleanEmail = normalizeEmail(userEmail);
  if (!cleanEmail || items.length === 0) return;
  const unread = items.filter((n) => !n.readBy.includes(cleanEmail));
  if (unread.length === 0) return;

  const batch = writeBatch(db);
  for (const n of unread) {
    batch.update(doc(db, 'groups', n.groupId, 'notifications', n.id), {
      readBy: arrayUnion(cleanEmail),
    });
  }
  try {
    await batch.commit();
  } catch (err) {
    console.error('Failed to mark notifications read:', err);
  }
}

export async function dismissAllNotifications(
  items: GroupNotification[],
  userEmail: string
): Promise<void> {
  const cleanEmail = normalizeEmail(userEmail);
  if (!cleanEmail || items.length === 0) return;

  const batch = writeBatch(db);
  for (const n of items) {
    const ref = doc(db, 'groups', n.groupId, 'notifications', n.id);
    const remainingRecipients = n.recipientEmails.filter(
      (e) => e !== cleanEmail && !n.dismissedBy.includes(e)
    );
    if (remainingRecipients.length === 0) {
      batch.delete(ref);
    } else {
      batch.update(ref, {
        dismissedBy: arrayUnion(cleanEmail),
      });
    }
  }
  try {
    await batch.commit();
  } catch (err) {
    console.error('Failed to dismiss all notifications:', err);
  }
}

export async function dismissSingleNotification(
  notification: GroupNotification,
  userEmail: string
): Promise<void> {
  await dismissAllNotifications([notification], userEmail);
}

/* ===========================
 * User Preferences
 * =========================== */

export async function fetchPreferencesMetaOnce(
  userId: string
): Promise<{ exists: boolean; updatedAtMs: number | null }> {
  const ref = doc(db, 'users', userId, 'preferences', 'settings');
  const path = `users/${userId}/preferences/settings`;
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) return { exists: false, updatedAtMs: null };
    const data = snap.data() as Record<string, unknown>;
    const updatedAt = data?.updatedAt;
    const updatedAtMs =
      updatedAt instanceof Timestamp ? updatedAt.toMillis() : null;
    return { exists: true, updatedAtMs };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

function sanitizeMonthlySalary(raw: unknown): number | undefined {
  const num = Number(raw);
  if (!Number.isFinite(num) || num < 0) return undefined;
  return Math.min(1_000_000, Number(num.toFixed(2)));
}

function sanitizeSalaryPayDay(raw: unknown): number | undefined {
  const num = Number(raw);
  if (!Number.isFinite(num)) return undefined;
  const rounded = Math.round(num);
  if (rounded < 1 || rounded > 31) return undefined;
  return rounded;
}

function sanitizeBudgetPersonId(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const clean = raw.trim().slice(0, 32);
  if (clean && /^[a-zA-Z0-9_-]+$/.test(clean)) return clean;
  return undefined;
}

function sanitizeIsoDateOptional(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const clean = raw.trim();
  return /^\d{4}-\d{2}-\d{2}$/.test(clean) ? clean : undefined;
}

function mapPrefsData(d: Record<string, unknown>): UserPreferences {
  const p1 = sanitizePersonName(d.person1Name, 'Persona 1');
  const p2 = sanitizePersonName(d.person2Name, 'Persona 2');
  const people = sanitizePeopleList(d.people, p1, p2);
  const monthlySalary = sanitizeMonthlySalary(d.monthlySalary);
  const salaryPayDay = sanitizeSalaryPayDay(d.salaryPayDay);
  const thirteenthAmount = sanitizeMonthlySalary(d.thirteenthAmount);
  const thirteenthDate = sanitizeIsoDateOptional(d.thirteenthDate);
  const fourteenthAmount = sanitizeMonthlySalary(d.fourteenthAmount);
  const fourteenthDate = sanitizeIsoDateOptional(d.fourteenthDate);
  const salaryCycleMode = d.salaryCycleMode === 'calendar' ? 'calendar' : 'payday';
  const personalBudgetPersonId = sanitizeBudgetPersonId(d.personalBudgetPersonId);

  const prefs: UserPreferences = {
    notificationsEnabled: Boolean(d.notificationsEnabled),
    defaultReminderDays: Number(d.defaultReminderDays ?? 3),
    theme: d.theme === 'dark' ? 'dark' : 'light',
    person1Name: people[0]?.name || p1,
    person2Name: people[1]?.name || p2,
    people,
    hidePersonalWorkspace: Boolean(d.hidePersonalWorkspace),
    salaryCycleMode,
    hideSalaryAmounts: Boolean(d.hideSalaryAmounts),
  };
  if (monthlySalary !== undefined) prefs.monthlySalary = monthlySalary;
  if (salaryPayDay !== undefined) prefs.salaryPayDay = salaryPayDay;
  if (thirteenthAmount !== undefined) prefs.thirteenthAmount = thirteenthAmount;
  if (thirteenthDate !== undefined) prefs.thirteenthDate = thirteenthDate;
  if (fourteenthAmount !== undefined) prefs.fourteenthAmount = fourteenthAmount;
  if (fourteenthDate !== undefined) prefs.fourteenthDate = fourteenthDate;
  if (personalBudgetPersonId !== undefined) prefs.personalBudgetPersonId = personalBudgetPersonId;
  return prefs;
}

export function subscribePreferences(
  userId: string,
  onData: (prefs: UserPreferences, meta?: { updatedAtMs: number | null }) => void
) {
  const ref = doc(db, 'users', userId, 'preferences', 'settings');
  const legacyRef = doc(db, 'users', userId, 'settings', 'preferences');
  let legacyChecked = false;

  return onSnapshot(
    ref,
    async (snap) => {
      if (snap.exists()) {
        const d = snap.data() as Record<string, unknown>;
        const updatedAtMs =
          d.updatedAt instanceof Timestamp ? d.updatedAt.toMillis() : null;
        onData(mapPrefsData(d), { updatedAtMs });
        return;
      }

      if (!legacyChecked) {
        legacyChecked = true;
        try {
          const legacySnap = await getDoc(legacyRef);
          if (legacySnap.exists()) {
            const d = legacySnap.data() as Record<string, unknown>;
            const updatedAtMs =
              d.updatedAt instanceof Timestamp ? d.updatedAt.toMillis() : null;
            onData(mapPrefsData(d), { updatedAtMs });
            return;
          }
        } catch {
          // Ignore if legacy doc does not exist or cannot be read
        }
      }

      const defaultPeople = sanitizePeopleList(undefined, 'Persona 1', 'Persona 2');
      onData(
        {
          notificationsEnabled: false,
          defaultReminderDays: 3,
          theme: 'light',
          person1Name: 'Persona 1',
          person2Name: 'Persona 2',
          people: defaultPeople,
          hidePersonalWorkspace: false,
          hideSalaryAmounts: false,
        },
        { updatedAtMs: null }
      );
    },
    (err) => {
      console.error('Preferences read error:', err);
    }
  );
}

export async function savePreferences(userId: string, prefs: UserPreferences): Promise<void> {
  const ref = doc(db, 'users', userId, 'preferences', 'settings');
  const path = `users/${userId}/preferences/settings`;
  const cleanPeople = sanitizePeopleList(
    prefs.people,
    sanitizePersonName(prefs.person1Name, 'Persona 1'),
    sanitizePersonName(prefs.person2Name, 'Persona 2')
  );
  const payload: Record<string, unknown> = {
    notificationsEnabled: prefs.notificationsEnabled,
    defaultReminderDays: Math.min(30, Math.max(0, Math.round(prefs.defaultReminderDays))),
    theme: prefs.theme === 'dark' ? 'dark' : 'light',
    person1Name: cleanPeople[0]?.name || 'Persona 1',
    person2Name: cleanPeople[1]?.name || 'Persona 2',
    people: cleanPeople,
    hidePersonalWorkspace: Boolean(prefs.hidePersonalWorkspace),
    salaryCycleMode: prefs.salaryCycleMode === 'calendar' ? 'calendar' : 'payday',
    hideSalaryAmounts: Boolean(prefs.hideSalaryAmounts),
    updatedAt: serverTimestamp(),
  };

  const cleanSalary = sanitizeMonthlySalary(prefs.monthlySalary);
  if (cleanSalary !== undefined) {
    payload.monthlySalary = cleanSalary;
  }
  const cleanPayDay = sanitizeSalaryPayDay(prefs.salaryPayDay);
  if (cleanPayDay !== undefined) {
    payload.salaryPayDay = cleanPayDay;
  }
  const cleanThirteenthAmount = sanitizeMonthlySalary(prefs.thirteenthAmount);
  if (cleanThirteenthAmount !== undefined && cleanThirteenthAmount > 0) {
    payload.thirteenthAmount = cleanThirteenthAmount;
  }
  const cleanThirteenthDate = sanitizeIsoDateOptional(prefs.thirteenthDate);
  if (cleanThirteenthDate !== undefined && cleanThirteenthAmount !== undefined && cleanThirteenthAmount > 0) {
    payload.thirteenthDate = cleanThirteenthDate;
  }
  const cleanFourteenthAmount = sanitizeMonthlySalary(prefs.fourteenthAmount);
  if (cleanFourteenthAmount !== undefined && cleanFourteenthAmount > 0) {
    payload.fourteenthAmount = cleanFourteenthAmount;
  }
  const cleanFourteenthDate = sanitizeIsoDateOptional(prefs.fourteenthDate);
  if (cleanFourteenthDate !== undefined && cleanFourteenthAmount !== undefined && cleanFourteenthAmount > 0) {
    payload.fourteenthDate = cleanFourteenthDate;
  }
  const cleanBudgetPersonId = sanitizeBudgetPersonId(prefs.personalBudgetPersonId);
  if (cleanBudgetPersonId !== undefined) {
    payload.personalBudgetPersonId = cleanBudgetPersonId;
  }

  try {
    await setDoc(ref, payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function importBackupToFirestore(
  user: User,
  parsed: {
    preferences: UserPreferences | null;
    personalExpenses: { id: string; draft: ExpenseDraft }[];
    groups: {
      id: string;
      name: string;
      members: Omit<GroupMember, 'locked' | 'uid'>[];
      expenses: { id: string; draft: ExpenseDraft }[];
    }[];
  },
  existingGroups: ExpenseGroup[],
  options: { importPreferences: boolean; importGroups: boolean }
): Promise<{
  personalImported: number;
  groupsCreated: number;
  groupExpensesImported: number;
  preferencesUpdated: boolean;
  failedCount: number;
}> {
  let personalImported = 0;
  let groupsCreated = 0;
  let groupExpensesImported = 0;
  let preferencesUpdated = false;
  let failedCount = 0;

  if (options.importPreferences && parsed.preferences) {
    try {
      await savePreferences(user.uid, parsed.preferences);
      preferencesUpdated = true;
    } catch {
      failedCount += 1;
    }
  }

  // Personal expenses & private cards
  if (parsed.personalExpenses.length > 0) {
    const existingPersonalIds = new Set<string>();
    try {
      const snap = await getDocs(expensesCollectionRef(user.uid, null));
      snap.forEach((docSnap) => existingPersonalIds.add(docSnap.id));
    } catch {
      // Proceed with per-item upsert checks
    }

    for (const item of parsed.personalExpenses) {
      try {
        if (existingPersonalIds.has(item.id)) {
          await updateExpense(user.uid, item.id, item.draft, null);
        } else {
          await createExpense(user.uid, item.draft, null, item.id);
          existingPersonalIds.add(item.id);
        }
        personalImported += 1;
      } catch {
        failedCount += 1;
      }
    }
  }

  // Groups and shared expenses (cards were already routed to personalExpenses)
  if (options.importGroups && parsed.groups.length > 0) {
    const groupsById = new Map<string, ExpenseGroup>();
    const groupsByName = new Map<string, ExpenseGroup>();
    for (const g of existingGroups) {
      groupsById.set(g.id, g);
      groupsByName.set(g.name.trim().toLowerCase(), g);
    }

    for (const bg of parsed.groups) {
      const normalizedName = bg.name.trim().toLowerCase();
      let targetGroupId =
        groupsById.get(bg.id)?.id || groupsByName.get(normalizedName)?.id || '';

      if (!targetGroupId) {
        try {
          targetGroupId = await createGroup(user, bg.name, bg.members);
          groupsCreated += 1;
          groupsById.set(targetGroupId, {
            id: targetGroupId,
            name: bg.name,
            ownerId: user.uid,
            memberEmails: [],
            memberUids: [user.uid],
            members: [],
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          });
        } catch {
          failedCount += bg.expenses.length || 1;
          continue;
        }
      }

      if (bg.expenses.length === 0) continue;

      const existingGroupExpIds = new Set<string>();
      try {
        const snap = await getDocs(expensesCollectionRef(user.uid, targetGroupId));
        snap.forEach((docSnap) => existingGroupExpIds.add(docSnap.id));
      } catch {
        // Proceed with per-item upsert
      }

      for (const item of bg.expenses) {
        const safeGroupDraft: ExpenseDraft = {
          ...item.draft,
          isCreditCard: false,
          isBusinessCard: false,
          linkedExpenseIds: undefined,
          linkedExpenseRatios: undefined,
        };
        try {
          if (existingGroupExpIds.has(item.id)) {
            await updateExpense(user.uid, item.id, safeGroupDraft, targetGroupId);
          } else {
            await createExpense(user.uid, safeGroupDraft, targetGroupId, item.id);
            existingGroupExpIds.add(item.id);
          }
          groupExpensesImported += 1;
        } catch {
          failedCount += 1;
        }
      }
    }
  }

  return {
    personalImported,
    groupsCreated,
    groupExpensesImported,
    preferencesUpdated,
    failedCount,
  };
}

export interface CloudBackupSummary {
  id: string;
  totalExpenses: number;
  personalCount: number;
  groupsCount: number;
  sizeBytes: number;
  deviceLabel: string;
  createdAt: string;
}

const MAX_CLOUD_BACKUP_BYTES = 650_000;
const MAX_KEPT_CLOUD_BACKUPS = 5;

export async function saveCloudBackup(
  userId: string,
  payload: Record<string, unknown>,
  counts: { totalExpenses: number; personalCount: number; groupsCount: number },
  deviceLabel: string
): Promise<CloudBackupSummary> {
  const payloadJson = JSON.stringify(payload);
  const sizeBytes = new TextEncoder().encode(payloadJson).length;
  if (sizeBytes < 2 || sizeBytes > MAX_CLOUD_BACKUP_BYTES || payloadJson.length > MAX_CLOUD_BACKUP_BYTES) {
    throw new Error('La copia supera il limite massimo consentito in rete (650 KB). Scarica il file .json locale.');
  }

  const backupId = `bk_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const ref = doc(db, 'users', userId, 'backups', backupId);
  const path = `users/${userId}/backups/${backupId}`;
  const cleanLabel = (deviceLabel || 'Dispositivo').trim().slice(0, 80);
  const safeTotal = Math.max(0, Math.min(10_000, Math.round(counts.totalExpenses)));
  const safePersonal = Math.max(0, Math.min(10_000, Math.round(counts.personalCount)));
  const safeGroups = Math.max(0, Math.min(100, Math.round(counts.groupsCount)));

  try {
    await setDoc(ref, {
      payloadJson,
      totalExpenses: safeTotal,
      personalCount: safePersonal,
      groupsCount: safeGroups,
      sizeBytes,
      deviceLabel: cleanLabel,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }

  // Prune older snapshots beyond the latest 5 to stay tidy and quota-friendly
  try {
    const q = query(
      collection(db, 'users', userId, 'backups'),
      orderBy('createdAt', 'desc'),
      limit(20)
    );
    const snap = await getDocs(q);
    if (snap.docs.length > MAX_KEPT_CLOUD_BACKUPS) {
      const toDelete = snap.docs.slice(MAX_KEPT_CLOUD_BACKUPS);
      for (const oldDoc of toDelete) {
        await deleteDoc(oldDoc.ref);
      }
    }
  } catch {
    // Non-fatal cleanup error
  }

  return {
    id: backupId,
    totalExpenses: safeTotal,
    personalCount: safePersonal,
    groupsCount: safeGroups,
    sizeBytes,
    deviceLabel: cleanLabel,
    createdAt: new Date().toISOString(),
  };
}

export async function listCloudBackups(userId: string): Promise<CloudBackupSummary[]> {
  const path = `users/${userId}/backups`;
  try {
    const q = query(
      collection(db, 'users', userId, 'backups'),
      orderBy('createdAt', 'desc'),
      limit(MAX_KEPT_CLOUD_BACKUPS)
    );
    const snap = await getDocs(q);
    return snap.docs.map((docSnap) => {
      const d = docSnap.data() as Record<string, unknown>;
      return {
        id: docSnap.id,
        totalExpenses: Number(d.totalExpenses || 0),
        personalCount: Number(d.personalCount || 0),
        groupsCount: Number(d.groupsCount || 0),
        sizeBytes: Number(d.sizeBytes || 0),
        deviceLabel: String(d.deviceLabel || 'Dispositivo'),
        createdAt: formatTimestamp(d.createdAt) || new Date().toISOString(),
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function getCloudBackupJson(
  userId: string,
  backupId: string
): Promise<string> {
  const ref = doc(db, 'users', userId, 'backups', backupId);
  const path = `users/${userId}/backups/${backupId}`;
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      throw new Error('Copia in rete non trovata.');
    }
    const d = snap.data() as Record<string, unknown>;
    if (typeof d.payloadJson !== 'string' || d.payloadJson.length < 2) {
      throw new Error('Il contenuto della copia in rete non è valido.');
    }
    return d.payloadJson;
  } catch (err) {
    if (err instanceof Error && err.message.startsWith('Copia in rete')) throw err;
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export async function deleteCloudBackup(
  userId: string,
  backupId: string
): Promise<void> {
  const ref = doc(db, 'users', userId, 'backups', backupId);
  const path = `users/${userId}/backups/${backupId}`;
  try {
    await deleteDoc(ref);
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}
