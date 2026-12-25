import {
  Expense,
  ExpenseCategory,
  ExpenseDraft,
  ExpenseFrequency,
  ExpenseGroup,
  GroupMember,
  GroupNotification,
  PersonEntry,
  UserPreferences,
} from '../types/expense';
import {
  CATEGORIES,
  defaultAutoPayForMethod,
  detectCategoryFromExpense,
  getCategoryColor,
  normalizePaymentMethod,
} from '../data/catalog';
import { PERSON_PALETTE, todayISO } from './calculations';

export interface CachedUserProfile {
  uid: string;
  email: string | null;
  displayName: string | null;
  photoURL: string | null;
}

export type OfflineMutation =
  | {
      id: string;
      kind: 'create';
      groupId: string | null;
      expenseId: string;
      draft: ExpenseDraft;
      createdAt: number;
      baseRemoteUpdatedAtMs?: number | null;
      expenseName?: string;
    }
  | {
      id: string;
      kind: 'update';
      groupId: string | null;
      expenseId: string;
      draft: ExpenseDraft;
      createdAt: number;
      baseRemoteUpdatedAtMs?: number | null;
      expenseName?: string;
    }
  | {
      id: string;
      kind: 'delete';
      groupId: string | null;
      expenseId: string;
      createdAt: number;
      baseRemoteUpdatedAtMs?: number | null;
      expenseName?: string;
    }
  | {
      id: string;
      kind: 'markPaid';
      groupId: string | null;
      expenseId: string;
      lastPaidDate: string | null;
      nextDueDate: string;
      createdAt: number;
      baseRemoteUpdatedAtMs?: number | null;
      expenseName?: string;
      notifType?: 'paid' | 'unpaid';
    }
  | {
      id: string;
      kind: 'prefs';
      prefs: UserPreferences;
      createdAt: number;
      baseRemoteUpdatedAtMs?: number | null;
    };

export interface SyncResult {
  uploaded: number;
  keptRemote: number;
  failed: number;
  syncedGroups: (string | null)[];
}

const KEY_USER = 'ecsy_cache_user';
const KEY_CLOCK_OFFSET = 'ecsy_clock_offset_ms';

function expensesKey(userId: string, groupId: string | null): string {
  return groupId
    ? `ecsy_cache_expenses_group_${groupId}`
    : `ecsy_cache_expenses_user_${userId}`;
}

function prefsKey(userId: string): string {
  return `ecsy_cache_prefs_${userId}`;
}

function prefsMetaKey(userId: string): string {
  return `ecsy_cache_prefs_meta_${userId}`;
}

function groupsKey(userId: string): string {
  return `ecsy_cache_groups_${userId}`;
}

function notifsKey(userId: string): string {
  return `ecsy_cache_notifs_${userId}`;
}

function queueKey(userId: string): string {
  return `ecsy_offline_queue_${userId}`;
}

function lastSyncKey(userId: string): string {
  return `ecsy_cache_last_sync_${userId}`;
}

export interface OfflineCacheSummary {
  totalExpenses: number;
  workspacesCount: number;
  lastSavedAtMs: number | null;
  pendingCount: number;
}

function safeRead<T>(key: string): T | null {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function safeWrite(key: string, value: unknown): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota or restricted mode errors
  }
}

export function generateClientExpenseId(): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `exp_${Date.now()}_${rand}`;
}

export function getRemoteUpdatedAtMs(iso?: string | null): number | null {
  if (!iso || typeof iso !== 'string') return null;
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? ms : null;
}

export function saveClockOffsetMs(offsetMs: number): void {
  if (!Number.isFinite(offsetMs)) return;
  safeWrite(KEY_CLOCK_OFFSET, Math.round(offsetMs));
}

export function loadClockOffsetMs(): number {
  const val = safeRead<number>(KEY_CLOCK_OFFSET);
  return typeof val === 'number' && Number.isFinite(val) ? val : 0;
}

/**
 * Last-Write-Wins conflict decision that also handles device clock skew:
 * 1. If remote doc hasn't changed since the device's cached base version, local ALWAYS wins.
 * 2. If remote doc was updated online after our base version, compare adjusted local timestamp
 *    against remote server timestamp: most recent wins.
 */
export function shouldLocalMutationWin(
  localCreatedAt: number,
  baseRemoteUpdatedAtMs: number | null | undefined,
  remoteUpdatedAtMs: number | null | undefined,
  clockOffsetMs: number
): boolean {
  if (remoteUpdatedAtMs == null) return true;
  if (baseRemoteUpdatedAtMs != null && remoteUpdatedAtMs <= baseRemoteUpdatedAtMs) {
    return true;
  }
  const adjustedLocal = localCreatedAt + clockOffsetMs;
  return adjustedLocal >= remoteUpdatedAtMs;
}

export function saveCachedUser(profile: CachedUserProfile): void {
  safeWrite(KEY_USER, profile);
}

export function loadCachedUser(): CachedUserProfile | null {
  const data = safeRead<CachedUserProfile>(KEY_USER);
  if (data && typeof data.uid === 'string' && data.uid.length > 0) return data;
  return null;
}

export function clearCachedUser(): void {
  try {
    window.localStorage.removeItem(KEY_USER);
  } catch {
    // Ignore storage errors
  }
}

export function saveLastOfflineSyncAt(userId: string, timestampMs: number = Date.now()): void {
  if (!Number.isFinite(timestampMs)) return;
  safeWrite(lastSyncKey(userId), Math.round(timestampMs));
}

export function loadLastOfflineSyncAt(userId: string): number | null {
  const val = safeRead<number>(lastSyncKey(userId));
  return typeof val === 'number' && Number.isFinite(val) ? val : null;
}

export function requestPersistentStorage(): void {
  if (typeof navigator === 'undefined' || !navigator.storage?.persist) return;
  navigator.storage.persisted?.().then((already) => {
    if (!already) {
      void navigator.storage.persist();
    }
  }).catch(() => {
    // Ignore unsupported or denied storage persistence requests
  });
}

export function getOfflineCacheSummary(
  userId: string,
  groups: ExpenseGroup[]
): OfflineCacheSummary {
  const queue = loadOfflineQueue(userId);
  const workspaceIds: (string | null)[] = [null, ...groups.map((g) => g.id)];
  let totalExpenses = 0;
  let workspacesCount = 0;

  for (const gid of workspaceIds) {
    const raw = loadCachedExpenses(userId, gid);
    if (raw !== null) {
      workspacesCount += 1;
      const merged = applyOfflineMutationsToExpenses(
        raw,
        queue,
        gid,
        userId,
        loadClockOffsetMs()
      );
      totalExpenses += merged.length;
    }
  }

  return {
    totalExpenses,
    workspacesCount,
    lastSavedAtMs: loadLastOfflineSyncAt(userId),
    pendingCount: queue.length,
  };
}

export function buildLocalBackupPayload(
  userId: string,
  groups: ExpenseGroup[]
): Record<string, unknown> {
  const queue = loadOfflineQueue(userId);
  const offset = loadClockOffsetMs();
  const personalRaw = loadCachedExpenses(userId, null) || [];
  const personal = applyOfflineMutationsToExpenses(personalRaw, queue, null, userId, offset);
  const groupData = groups.map((g) => {
    const raw = loadCachedExpenses(userId, g.id) || [];
    return {
      id: g.id,
      name: g.name,
      members: g.members,
      expenses: applyOfflineMutationsToExpenses(raw, queue, g.id, userId, offset),
    };
  });

  return {
    app: 'Ecsy',
    version: 1,
    exportedAt: new Date().toISOString(),
    preferences: loadCachedPreferences(userId),
    personalExpenses: personal,
    groups: groupData,
    pendingOfflineMutations: queue.length,
  };
}

export function saveCachedExpenses(
  userId: string,
  groupId: string | null,
  expenses: Expense[]
): void {
  safeWrite(expensesKey(userId, groupId), expenses);
  saveLastOfflineSyncAt(userId);
}

export function loadCachedExpenses(
  userId: string,
  groupId: string | null
): Expense[] | null {
  const data = safeRead<Expense[]>(expensesKey(userId, groupId));
  return Array.isArray(data) ? data : null;
}

export function getCachedExpenseUpdatedAtMs(
  userId: string,
  groupId: string | null,
  expenseId: string
): number | null {
  const list = loadCachedExpenses(userId, groupId);
  if (!list) return null;
  const found = list.find((e) => e.id === expenseId);
  return getRemoteUpdatedAtMs(found?.updatedAt);
}

export function saveCachedPreferences(
  userId: string,
  prefs: UserPreferences,
  updatedAtMs?: number | null
): void {
  safeWrite(prefsKey(userId), prefs);
  if (updatedAtMs != null && Number.isFinite(updatedAtMs)) {
    safeWrite(prefsMetaKey(userId), { updatedAtMs });
  }
  saveLastOfflineSyncAt(userId);
}

export function loadCachedPreferences(userId: string): UserPreferences | null {
  const data = safeRead<UserPreferences>(prefsKey(userId));
  if (data && typeof data === 'object') return data;
  return null;
}

export function loadCachedPreferencesUpdatedAtMs(userId: string): number | null {
  const meta = safeRead<{ updatedAtMs?: number }>(prefsMetaKey(userId));
  return typeof meta?.updatedAtMs === 'number' && Number.isFinite(meta.updatedAtMs)
    ? meta.updatedAtMs
    : null;
}

export function saveCachedGroups(userId: string, groups: ExpenseGroup[]): void {
  safeWrite(groupsKey(userId), groups);
}

export function loadCachedGroups(userId: string): ExpenseGroup[] | null {
  const data = safeRead<ExpenseGroup[]>(groupsKey(userId));
  return Array.isArray(data) ? data : null;
}

export function saveCachedNotifications(
  userId: string,
  byGroup: Record<string, GroupNotification[]>
): void {
  safeWrite(notifsKey(userId), byGroup);
}

export function loadCachedNotifications(
  userId: string
): Record<string, GroupNotification[]> | null {
  const data = safeRead<Record<string, GroupNotification[]>>(notifsKey(userId));
  if (data && typeof data === 'object' && !Array.isArray(data)) return data;
  return null;
}

export function loadOfflineQueue(userId: string): OfflineMutation[] {
  const data = safeRead<OfflineMutation[]>(queueKey(userId));
  if (!Array.isArray(data)) return [];
  // Normalize legacy queue items that used tempId on create
  return data
    .map((item) => {
      const legacy = item as Record<string, unknown>;
      if (legacy.kind === 'create' && typeof legacy.tempId === 'string' && !legacy.expenseId) {
        return {
          ...item,
          expenseId: legacy.tempId,
        } as OfflineMutation;
      }
      return item;
    })
    .filter((item) => item && typeof item === 'object' && typeof item.kind === 'string');
}

export function saveOfflineQueue(
  userId: string,
  queue: OfflineMutation[]
): void {
  safeWrite(queueKey(userId), queue);
}

function sameWorkspace(a: string | null, b: string | null): boolean {
  return (a || null) === (b || null);
}

/**
 * Adds a mutation while compacting redundant operations on the same entity:
 * - create + update => create (latest draft, latest timestamp)
 * - create + markPaid => create (merged paid dates, latest timestamp)
 * - create + delete => removed completely (zero writes needed)
 * - update + update => latest update (preserving original baseRemoteUpdatedAtMs)
 * - update + markPaid => update (merged paid dates, preserving original baseRemoteUpdatedAtMs)
 * - update/markPaid + delete => delete (preserving original baseRemoteUpdatedAtMs)
 * - markPaid + update => update (preserving original baseRemoteUpdatedAtMs)
 * - markPaid + markPaid => latest markPaid (preserving original baseRemoteUpdatedAtMs)
 * - prefs + prefs => latest prefs (preserving original baseRemoteUpdatedAtMs)
 */
export function compactEnqueueOfflineMutation(
  userId: string,
  incoming: OfflineMutation
): OfflineMutation[] {
  const current = loadOfflineQueue(userId);
  const next = [...current];

  if (incoming.kind === 'prefs') {
    const idx = next.findIndex((m) => m.kind === 'prefs');
    if (idx !== -1) {
      const existing = next[idx];
      if (existing.kind === 'prefs') {
        next[idx] = {
          ...incoming,
          baseRemoteUpdatedAtMs:
            existing.baseRemoteUpdatedAtMs ?? incoming.baseRemoteUpdatedAtMs ?? null,
        };
      }
    } else {
      next.push(incoming);
    }
    saveOfflineQueue(userId, next);
    return next;
  }

  const targetIdx = next.findIndex(
    (m) =>
      m.kind !== 'prefs' &&
      sameWorkspace(m.groupId, incoming.groupId) &&
      m.expenseId === incoming.expenseId
  );

  if (targetIdx === -1) {
    next.push(incoming);
    saveOfflineQueue(userId, next);
    return next;
  }

  const existing = next[targetIdx];
  if (existing.kind === 'prefs') {
    next.push(incoming);
    saveOfflineQueue(userId, next);
    return next;
  }

  const preservedBase =
    existing.baseRemoteUpdatedAtMs ?? incoming.baseRemoteUpdatedAtMs ?? null;

  if (existing.kind === 'create') {
    if (incoming.kind === 'delete') {
      next.splice(targetIdx, 1);
    } else if (incoming.kind === 'update' || incoming.kind === 'create') {
      next[targetIdx] = {
        ...existing,
        draft: incoming.draft,
        createdAt: incoming.createdAt,
        expenseName: incoming.expenseName || existing.expenseName,
      };
    } else if (incoming.kind === 'markPaid') {
      next[targetIdx] = {
        ...existing,
        draft: {
          ...existing.draft,
          lastPaidDate: incoming.lastPaidDate,
          nextDueDate: incoming.nextDueDate,
        },
        createdAt: incoming.createdAt,
      };
    }
  } else if (existing.kind === 'update') {
    if (incoming.kind === 'delete') {
      next[targetIdx] = {
        ...incoming,
        baseRemoteUpdatedAtMs: preservedBase,
        expenseName: incoming.expenseName || existing.expenseName,
      };
    } else if (incoming.kind === 'update') {
      next[targetIdx] = {
        ...incoming,
        baseRemoteUpdatedAtMs: preservedBase,
        expenseName: incoming.expenseName || existing.expenseName,
      };
    } else if (incoming.kind === 'markPaid') {
      next[targetIdx] = {
        ...existing,
        draft: {
          ...existing.draft,
          lastPaidDate: incoming.lastPaidDate,
          nextDueDate: incoming.nextDueDate,
        },
        createdAt: incoming.createdAt,
      };
    }
  } else if (existing.kind === 'markPaid') {
    if (incoming.kind === 'delete' || incoming.kind === 'update') {
      next[targetIdx] = {
        ...incoming,
        baseRemoteUpdatedAtMs: preservedBase,
        expenseName: incoming.expenseName || existing.expenseName,
      };
    } else if (incoming.kind === 'markPaid') {
      // Check if user simply reverted markPaid back to the exact cached server state
      const cached = loadCachedExpenses(userId, incoming.groupId);
      const original = cached?.find((e) => e.id === incoming.expenseId);
      if (
        original &&
        (original.lastPaidDate || null) === (incoming.lastPaidDate || null) &&
        original.nextDueDate === incoming.nextDueDate
      ) {
        next.splice(targetIdx, 1);
      } else {
        next[targetIdx] = {
          ...incoming,
          baseRemoteUpdatedAtMs: preservedBase,
          expenseName: incoming.expenseName || existing.expenseName,
        };
      }
    }
  } else if (existing.kind === 'delete') {
    if (incoming.kind === 'create' || incoming.kind === 'update') {
      next[targetIdx] = {
        ...incoming,
        kind: 'update',
        baseRemoteUpdatedAtMs: preservedBase,
      };
    } else if (incoming.kind === 'delete') {
      next[targetIdx] = {
        ...incoming,
        baseRemoteUpdatedAtMs: preservedBase,
      };
    }
  }

  saveOfflineQueue(userId, next);
  return next;
}

/**
 * Overlays pending local offline mutations onto a remote expense list
 * using Last-Write-Wins so offline edits are never clobbered by stale snapshots,
 * while strictly newer online changes immediately show through.
 */
export function applyOfflineMutationsToExpenses(
  remoteExpenses: Expense[],
  queue: OfflineMutation[],
  groupId: string | null,
  ownerFallbackId: string,
  clockOffsetMs: number
): Expense[] {
  const relevant = queue.filter(
    (m) => m.kind !== 'prefs' && sameWorkspace(m.groupId, groupId)
  );
  if (relevant.length === 0) return remoteExpenses;

  const map = new Map<string, Expense>();
  for (const exp of remoteExpenses) {
    map.set(exp.id, exp);
  }

  for (const mut of relevant) {
    if (mut.kind === 'prefs') continue;
    const existing = map.get(mut.expenseId);
    const remoteUpdatedAtMs = getRemoteUpdatedAtMs(existing?.updatedAt);

    if (mut.kind === 'create') {
      if (!existing) {
        map.set(mut.expenseId, {
          ...mut.draft,
          id: mut.expenseId,
          ownerId: ownerFallbackId,
          color: getCategoryColor(mut.draft.category),
          createdAt: new Date(mut.createdAt).toISOString(),
          updatedAt: new Date(mut.createdAt).toISOString(),
        });
      } else if (
        shouldLocalMutationWin(
          mut.createdAt,
          mut.baseRemoteUpdatedAtMs,
          remoteUpdatedAtMs,
          clockOffsetMs
        )
      ) {
        map.set(mut.expenseId, {
          ...existing,
          ...mut.draft,
          id: mut.expenseId,
          color: getCategoryColor(mut.draft.category),
          updatedAt: new Date(mut.createdAt).toISOString(),
        });
      }
    } else if (mut.kind === 'update') {
      if (!existing) continue;
      if (
        shouldLocalMutationWin(
          mut.createdAt,
          mut.baseRemoteUpdatedAtMs,
          remoteUpdatedAtMs,
          clockOffsetMs
        )
      ) {
        map.set(mut.expenseId, {
          ...existing,
          ...mut.draft,
          color: getCategoryColor(mut.draft.category),
          updatedAt: new Date(mut.createdAt).toISOString(),
        });
      }
    } else if (mut.kind === 'markPaid') {
      if (!existing) continue;
      if (
        shouldLocalMutationWin(
          mut.createdAt,
          mut.baseRemoteUpdatedAtMs,
          remoteUpdatedAtMs,
          clockOffsetMs
        )
      ) {
        map.set(mut.expenseId, {
          ...existing,
          lastPaidDate: mut.lastPaidDate,
          nextDueDate: mut.nextDueDate,
          updatedAt: new Date(mut.createdAt).toISOString(),
        });
      }
    } else if (mut.kind === 'delete') {
      if (!existing) continue;
      if (
        shouldLocalMutationWin(
          mut.createdAt,
          mut.baseRemoteUpdatedAtMs,
          remoteUpdatedAtMs,
          clockOffsetMs
        )
      ) {
        map.delete(mut.expenseId);
      }
    }
  }

  return Array.from(map.values()).sort((a, b) =>
    a.nextDueDate.localeCompare(b.nextDueDate)
  );
}

export function isLikelyOfflineError(err: unknown): boolean {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return true;
  const msg = (err instanceof Error ? err.message : String(err)).toLowerCase();
  return (
    msg.includes('unavailable') ||
    msg.includes('offline') ||
    msg.includes('network') ||
    msg.includes('failed to fetch') ||
    msg.includes('deadline-exceeded')
  );
}

export interface ParsedBackupExpense {
  id: string;
  draft: ExpenseDraft;
}

export interface ParsedBackupGroup {
  id: string;
  name: string;
  members: Omit<GroupMember, 'locked' | 'uid'>[];
  expenses: ParsedBackupExpense[];
}

export interface ParsedBackupPayload {
  version: number;
  exportedAt: string | null;
  preferences: UserPreferences | null;
  personalExpenses: ParsedBackupExpense[];
  groups: ParsedBackupGroup[];
  rescuedCardsCount: number;
  skippedCount: number;
}

export interface BackupImportOptions {
  importPreferences: boolean;
  importGroups: boolean;
}

export interface BackupImportResult {
  personalImported: number;
  groupsCreated: number;
  groupExpensesImported: number;
  preferencesUpdated: boolean;
  failedCount: number;
  offlineQueued: boolean;
}

const VALID_CATEGORIES = new Set<ExpenseCategory>(CATEGORIES.map((c) => c.id));
const VALID_FREQUENCIES = new Set<ExpenseFrequency>([
  'monthly',
  'bimonthly',
  'quarterly',
  'semiannual',
  'annual',
  'custom_dates',
  'one_time',
]);
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MONTH_KEY_RE = /^\d{4}-\d{2}$/;
const VALID_ID_RE = /^[a-zA-Z0-9_-]{1,128}$/;
const VALID_SHORT_ID_RE = /^[a-zA-Z0-9_-]{1,32}$/;
const HEX_COLOR_RE = /^#[0-9A-Fa-f]{6}$/;

function parseBackupCategory(raw: unknown, name: string, provider: string): ExpenseCategory {
  if (typeof raw === 'string' && VALID_CATEGORIES.has(raw as ExpenseCategory)) {
    return raw as ExpenseCategory;
  }
  return detectCategoryFromExpense(name, provider) ?? 'altro';
}

function parseBackupFrequency(raw: unknown, hasCustomDates: boolean): ExpenseFrequency {
  if (typeof raw === 'string' && VALID_FREQUENCIES.has(raw as ExpenseFrequency)) {
    return raw as ExpenseFrequency;
  }
  return hasCustomDates ? 'custom_dates' : 'monthly';
}

function parseBackupCustomDates(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const unique = new Set<string>();
  for (const item of raw) {
    if (typeof item === 'string' && ISO_DATE_RE.test(item.trim())) {
      unique.add(item.trim());
      if (unique.size >= 24) break;
    }
  }
  return Array.from(unique).sort();
}

function parseBackupMonthlyAmounts(raw: unknown): Record<string, number> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const result: Record<string, number> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!MONTH_KEY_RE.test(k)) continue;
    const num = Number(v);
    if (!Number.isFinite(num) || num < 0) continue;
    result[k] = Number(Math.min(1_000_000, num).toFixed(2));
    if (Object.keys(result).length >= 36) break;
  }
  return result;
}

function parseBackupIdList(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (typeof item === 'string' && VALID_ID_RE.test(item) && !seen.has(item)) {
      seen.add(item);
      out.push(item);
      if (out.length >= 200) break;
    }
  }
  return out;
}

function parseBackupRatios(raw: unknown): Record<string, number> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const result: Record<string, number> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!VALID_ID_RE.test(k)) continue;
    const num = Number(v);
    if (!Number.isFinite(num) || num <= 0) continue;
    result[k] = Number(Math.min(1, Math.max(0.01, num)).toFixed(4));
    if (Object.keys(result).length >= 200) break;
  }
  return result;
}

function parseBackupPayerMethods(raw: unknown): Record<string, string> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const result: Record<string, string> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!VALID_SHORT_ID_RE.test(k) || typeof v !== 'string') continue;
    const clean = normalizePaymentMethod(v).slice(0, 50);
    if (!clean) continue;
    result[k] = clean;
    if (Object.keys(result).length >= 8) break;
  }
  return result;
}

function sanitizeBackupExpenseItem(
  raw: unknown,
  usedIds: Set<string>,
  idMap: Map<string, string>
): ParsedBackupExpense | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const d = raw as Record<string, unknown>;

  const rawId = typeof d.id === 'string' ? d.id.trim() : '';
  let id = VALID_ID_RE.test(rawId) ? rawId : generateClientExpenseId();
  if (usedIds.has(id)) {
    id = generateClientExpenseId();
  }
  usedIds.add(id);
  if (rawId && rawId !== id) {
    idMap.set(rawId, id);
  }

  const rawName = String(d.name ?? d.title ?? d.provider ?? '').trim();
  const name = (rawName || 'Spesa').slice(0, 120);
  const provider = String(d.provider ?? name).trim().slice(0, 80);
  const category = parseBackupCategory(d.category, name, provider);

  const customDates = parseBackupCustomDates(d.customDates);
  const frequency = parseBackupFrequency(d.frequency, customDates.length > 0);
  const rawNextDue = typeof d.nextDueDate === 'string' ? d.nextDueDate.trim() : '';
  const nextDueDate =
    frequency === 'custom_dates' && customDates.length > 0
      ? customDates[0]
      : ISO_DATE_RE.test(rawNextDue)
        ? rawNextDue
        : customDates[0] || todayISO();

  const rawLastPaid = typeof d.lastPaidDate === 'string' ? d.lastPaidDate.trim() : '';
  const lastPaidDate = ISO_DATE_RE.test(rawLastPaid) ? rawLastPaid : null;

  const numericAmount = Number(typeof d.amount === 'string' ? d.amount.replace(',', '.') : d.amount);
  const amount = Number.isFinite(numericAmount)
    ? Number(Math.min(1_000_000, Math.max(0.01, numericAmount)).toFixed(2))
    : 0.01;

  const paymentMethod = normalizePaymentMethod(String(d.paymentMethod ?? d.method ?? '')).slice(0, 50);
  const autoPay =
    typeof d.autoPay === 'boolean' ? d.autoPay : defaultAutoPayForMethod(paymentMethod);
  const rawPaidBy = typeof d.paidBy === 'string' ? d.paidBy.trim() : '';
  const paidBy = VALID_SHORT_ID_RE.test(rawPaidBy) ? rawPaidBy : 'person1';
  const payerPaymentMethods = parseBackupPayerMethods(d.payerPaymentMethods);

  const isCreditCard = Boolean(d.isCreditCard);
  const cardType: 'credit' | 'debit' = d.cardType === 'debit' ? 'debit' : 'credit';
  const isBusinessCard = isCreditCard && cardType !== 'debit' && Boolean(d.isBusinessCard);
  const billingCycleMode: 'calendar' | 'custom' =
    isCreditCard && cardType !== 'debit' && d.billingCycleMode === 'custom' ? 'custom' : 'calendar';
  const rawStart = Number(d.billingCycleStartDay);
  const rawEnd = Number(d.billingCycleEndDay);
  const rawOffset = Number(d.billingCycleMonthOffset);
  const billingCycleStartDay =
    cardType === 'debit'
      ? 1
      : Number.isFinite(rawStart)
        ? Math.min(31, Math.max(1, Math.round(rawStart)))
        : billingCycleMode === 'custom'
          ? 20
          : 1;
  const billingCycleEndDay =
    cardType === 'debit'
      ? 31
      : Number.isFinite(rawEnd)
        ? Math.min(31, Math.max(1, Math.round(rawEnd)))
        : billingCycleMode === 'custom'
          ? 19
          : 31;
  const billingCycleMonthOffset =
    cardType === 'debit'
      ? 0
      : Number.isFinite(rawOffset)
        ? Math.min(1, Math.max(-6, Math.round(rawOffset)))
        : 0;

  const monthlyAmounts = isCreditCard ? parseBackupMonthlyAmounts(d.monthlyAmounts) : undefined;
  const rawLinkedCardId = typeof d.linkedCardId === 'string' ? d.linkedCardId.trim() : '';
  const linkedCardId =
    !isCreditCard && VALID_ID_RE.test(rawLinkedCardId) ? rawLinkedCardId : null;
  const linkedExpenseIds = isCreditCard ? parseBackupIdList(d.linkedExpenseIds) : undefined;
  const linkedExpenseRatios = isCreditCard ? parseBackupRatios(d.linkedExpenseRatios) : undefined;

  const reminderNum = Number(d.reminderDays);
  const reminderDays = Number.isFinite(reminderNum)
    ? Math.min(30, Math.max(0, Math.round(reminderNum)))
    : 3;

  const draft: ExpenseDraft = {
    name,
    provider,
    category,
    amount,
    currency: 'EUR',
    frequency,
    nextDueDate,
    customDates: frequency === 'custom_dates' ? customDates : [],
    lastPaidDate,
    color: getCategoryColor(category),
    iconKey: String(d.iconKey ?? d.icon ?? 'receipt').trim().slice(0, 40) || 'receipt',
    reminderDays,
    paymentMethod,
    autoPay,
    paidBy,
    payerPaymentMethods:
      Object.keys(payerPaymentMethods).length > 0 ? payerPaymentMethods : undefined,
    isCreditCard,
    cardType: isCreditCard ? cardType : undefined,
    isBusinessCard,
    monthlyAmounts:
      monthlyAmounts && Object.keys(monthlyAmounts).length > 0 ? monthlyAmounts : undefined,
    billingCycleMode: isCreditCard ? billingCycleMode : undefined,
    billingCycleStartDay: isCreditCard ? billingCycleStartDay : undefined,
    billingCycleEndDay: isCreditCard ? billingCycleEndDay : undefined,
    billingCycleMonthOffset: isCreditCard ? billingCycleMonthOffset : undefined,
    linkedCardId,
    linkedExpenseIds:
      linkedExpenseIds && linkedExpenseIds.length > 0 ? linkedExpenseIds : undefined,
    linkedExpenseRatios:
      linkedExpenseRatios && Object.keys(linkedExpenseRatios).length > 0
        ? linkedExpenseRatios
        : undefined,
    notes: String(d.notes ?? '').trim().slice(0, 500),
    active: d.active !== false,
  };

  return { id, draft };
}

function sanitizeBackupPreferences(raw: unknown): UserPreferences | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const d = raw as Record<string, unknown>;

  const people: PersonEntry[] = [];
  if (Array.isArray(d.people)) {
    const seen = new Set<string>();
    for (let i = 0; i < d.people.length && people.length < 8; i += 1) {
      const item = d.people[i] as Record<string, unknown> | null;
      if (!item || typeof item !== 'object') continue;
      const rawId = typeof item.id === 'string' ? item.id.trim() : '';
      const id = VALID_SHORT_ID_RE.test(rawId) && !seen.has(rawId) ? rawId : `person${i + 1}`;
      if (seen.has(id)) continue;
      seen.add(id);
      const name = String(item.name ?? `Persona ${i + 1}`).trim().slice(0, 30) || `Persona ${i + 1}`;
      const rawColor = typeof item.color === 'string' ? item.color.trim() : '';
      const color = HEX_COLOR_RE.test(rawColor) ? rawColor : PERSON_PALETTE[i % PERSON_PALETTE.length];
      people.push({ id, name, color });
    }
  }
  const p1Fallback = String(d.person1Name ?? 'Persona 1').trim().slice(0, 30) || 'Persona 1';
  const p2Fallback = String(d.person2Name ?? 'Persona 2').trim().slice(0, 30) || 'Persona 2';
  const finalPeople: PersonEntry[] =
    people.length > 0
      ? people
      : [
          { id: 'person1', name: p1Fallback, color: PERSON_PALETTE[0] },
          { id: 'person2', name: p2Fallback, color: PERSON_PALETTE[1] },
        ];

  const remNum = Number(d.defaultReminderDays);
  const salaryNum = Number(d.monthlySalary);
  const payDayNum = Number(d.salaryPayDay);
  const thirteenthNum = Number(d.thirteenthAmount);
  const fourteenthNum = Number(d.fourteenthAmount);
  const thirteenthDate =
    typeof d.thirteenthDate === 'string' && ISO_DATE_RE.test(d.thirteenthDate.trim())
      ? d.thirteenthDate.trim()
      : undefined;
  const fourteenthDate =
    typeof d.fourteenthDate === 'string' && ISO_DATE_RE.test(d.fourteenthDate.trim())
      ? d.fourteenthDate.trim()
      : undefined;
  const rawBudgetPerson =
    typeof d.personalBudgetPersonId === 'string' ? d.personalBudgetPersonId.trim() : '';

  return {
    notificationsEnabled: d.notificationsEnabled !== false,
    defaultReminderDays: Number.isFinite(remNum)
      ? Math.min(30, Math.max(0, Math.round(remNum)))
      : 3,
    theme: d.theme === 'dark' ? 'dark' : 'light',
    person1Name: finalPeople[0]?.name || p1Fallback,
    person2Name: finalPeople[1]?.name || p2Fallback,
    people: finalPeople,
    hidePersonalWorkspace: Boolean(d.hidePersonalWorkspace),
    monthlySalary:
      Number.isFinite(salaryNum) && salaryNum >= 0
        ? Number(Math.min(1_000_000, salaryNum).toFixed(2))
        : undefined,
    salaryPayDay:
      Number.isFinite(payDayNum) && payDayNum >= 1
        ? Math.min(31, Math.max(1, Math.round(payDayNum)))
        : undefined,
    thirteenthAmount:
      Number.isFinite(thirteenthNum) && thirteenthNum > 0
        ? Number(Math.min(1_000_000, thirteenthNum).toFixed(2))
        : undefined,
    thirteenthDate,
    fourteenthAmount:
      Number.isFinite(fourteenthNum) && fourteenthNum > 0
        ? Number(Math.min(1_000_000, fourteenthNum).toFixed(2))
        : undefined,
    fourteenthDate,
    salaryCycleMode: d.salaryCycleMode === 'calendar' ? 'calendar' : 'payday',
    hideSalaryAmounts: Boolean(d.hideSalaryAmounts),
    personalBudgetPersonId: VALID_SHORT_ID_RE.test(rawBudgetPerson)
      ? rawBudgetPerson
      : undefined,
  };
}

function remapBackupCardLinks(
  items: ParsedBackupExpense[],
  idMap: Map<string, string>
): void {
  if (idMap.size === 0) return;
  for (const item of items) {
    if (item.draft.isCreditCard) {
      if (item.draft.linkedExpenseIds) {
        item.draft.linkedExpenseIds = item.draft.linkedExpenseIds.map((id) => idMap.get(id) || id);
      }
      if (item.draft.linkedExpenseRatios) {
        const next: Record<string, number> = {};
        for (const [k, v] of Object.entries(item.draft.linkedExpenseRatios)) {
          next[idMap.get(k) || k] = v;
        }
        item.draft.linkedExpenseRatios = next;
      }
    } else if (item.draft.linkedCardId && idMap.has(item.draft.linkedCardId)) {
      item.draft.linkedCardId = idMap.get(item.draft.linkedCardId) || null;
    }
  }
}

/**
 * Parses and strictly sanitizes an Ecsy JSON backup exported from any device.
 * Strips BOMs, rejects invalid files with friendly Italian messages, rescues
 * any legacy credit/debit cards found inside groups into personalExpenses,
 * and clamps every field to match Firestore security rules verbatim.
 */
export function parseLocalBackupJson(rawText: string): ParsedBackupPayload {
  const cleaned = rawText.replace(/^\uFEFF/, '').trim();
  if (!cleaned) {
    throw new Error('Il file di backup è vuoto.');
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(cleaned);
  } catch {
    throw new Error('Il file selezionato non è un backup JSON valido.');
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Formato backup non riconosciuto.');
  }

  const root = parsed as Record<string, unknown>;
  const hasEcsyShape =
    root.app === 'Ecsy' ||
    Array.isArray(root.personalExpenses) ||
    Array.isArray(root.groups) ||
    (root.preferences && typeof root.preferences === 'object');

  if (!hasEcsyShape) {
    throw new Error('Questo file non sembra essere un backup di Ecsy.');
  }

  const usedPersonalIds = new Set<string>();
  const idMap = new Map<string, string>();
  const personalExpenses: ParsedBackupExpense[] = [];
  let rescuedCardsCount = 0;
  let skippedCount = 0;

  if (Array.isArray(root.personalExpenses)) {
    for (const rawItem of root.personalExpenses) {
      const sanitized = sanitizeBackupExpenseItem(rawItem, usedPersonalIds, idMap);
      if (sanitized) personalExpenses.push(sanitized);
      else skippedCount += 1;
    }
  }

  const groups: ParsedBackupGroup[] = [];
  if (Array.isArray(root.groups)) {
    for (let gi = 0; gi < root.groups.length; gi += 1) {
      const rawGroup = root.groups[gi] as Record<string, unknown> | null;
      if (!rawGroup || typeof rawGroup !== 'object') {
        skippedCount += 1;
        continue;
      }
      const rawGroupId = typeof rawGroup.id === 'string' ? rawGroup.id.trim() : '';
      const groupId = VALID_ID_RE.test(rawGroupId) ? rawGroupId : `grp_${gi + 1}`;
      const groupName =
        String(rawGroup.name ?? `Gruppo ${gi + 1}`).trim().slice(0, 60) || `Gruppo ${gi + 1}`;

      const members: Omit<GroupMember, 'locked' | 'uid'>[] = [];
      if (Array.isArray(rawGroup.members)) {
        const seenMemberIds = new Set<string>();
        for (let mi = 0; mi < rawGroup.members.length && members.length < 8; mi += 1) {
          const rm = rawGroup.members[mi] as Record<string, unknown> | null;
          if (!rm || typeof rm !== 'object') continue;
          const rawMId = typeof rm.id === 'string' ? rm.id.trim() : '';
          const mId = VALID_SHORT_ID_RE.test(rawMId) && !seenMemberIds.has(rawMId)
            ? rawMId
            : `person${mi + 1}`;
          if (seenMemberIds.has(mId)) continue;
          seenMemberIds.add(mId);
          const mName = String(rm.name ?? `Membro ${mi + 1}`).trim().slice(0, 30) || `Membro ${mi + 1}`;
          const rawColor = typeof rm.color === 'string' ? rm.color.trim() : '';
          const color = HEX_COLOR_RE.test(rawColor)
            ? rawColor
            : PERSON_PALETTE[mi % PERSON_PALETTE.length];
          const rawEmail = typeof rm.email === 'string' ? rm.email.trim().toLowerCase() : '';
          const email = rawEmail && rawEmail.includes('@') && rawEmail.length >= 3 && rawEmail.length <= 120
            ? rawEmail
            : null;
          members.push({ id: mId, name: mName, color, email });
        }
      }

      const usedGroupExpenseIds = new Set<string>();
      const groupExpenses: ParsedBackupExpense[] = [];
      if (Array.isArray(rawGroup.expenses)) {
        for (const rawExp of rawGroup.expenses) {
          if (rawExp && typeof rawExp === 'object' && (rawExp as Record<string, unknown>).isCreditCard) {
            const rescued = sanitizeBackupExpenseItem(rawExp, usedPersonalIds, idMap);
            if (rescued) {
              personalExpenses.push(rescued);
              rescuedCardsCount += 1;
            } else {
              skippedCount += 1;
            }
            continue;
          }
          const sanitized = sanitizeBackupExpenseItem(rawExp, usedGroupExpenseIds, idMap);
          if (sanitized) groupExpenses.push(sanitized);
          else skippedCount += 1;
        }
      }

      groups.push({ id: groupId, name: groupName, members, expenses: groupExpenses });
    }
  }

  remapBackupCardLinks(personalExpenses, idMap);
  for (const g of groups) {
    remapBackupCardLinks(g.expenses, idMap);
  }

  const preferences = sanitizeBackupPreferences(root.preferences);
  const exportedAt =
    typeof root.exportedAt === 'string' && root.exportedAt.trim().length > 0
      ? root.exportedAt.trim()
      : null;

  const totalItems =
    personalExpenses.length +
    groups.reduce((acc, g) => acc + g.expenses.length, 0) +
    (preferences ? 1 : 0);

  if (totalItems === 0) {
    throw new Error('Il backup non contiene spese, gruppi o preferenze da importare.');
  }

  return {
    version: typeof root.version === 'number' ? root.version : 1,
    exportedAt,
    preferences,
    personalExpenses,
    groups,
    rescuedCardsCount,
    skippedCount,
  };
}
