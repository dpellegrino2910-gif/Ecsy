import React, { useEffect, useMemo, useRef, useState } from 'react';
import { User } from 'firebase/auth';
import { Bell, CheckCircle2, CreditCard, FileText, LayoutGrid, PieChart, RefreshCw, RotateCcw, Settings, Users, WifiOff, X } from 'lucide-react';
import { AddExpenseModal } from './components/AddExpenseModal';
import { AuthGate } from './components/AuthGate';
import { EcsyAvatar } from './components/BrandIcon';
import { ChartsView } from './components/ChartsView';
import { CreditCardsView } from './components/CreditCardsView';
import { DashboardView } from './components/DashboardView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { RemindersView } from './components/RemindersView';
import { SettingsView } from './components/SettingsView';
import { SummaryView } from './components/SummaryView';
import { buildSampleExpenses, getCategoryColor, isExpenseAutoPay } from './data/catalog';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import { playFeedback } from './utils/feedback';
import {
  CloudBackupSummary,
  copyPersonalExpensesToGroup,
  createExpense,
  createGroup,
  deleteAllPersonalExpenses,
  deleteCloudBackup,
  deleteExpense,
  deleteGroup,
  dismissAllNotifications,
  dismissSingleNotification,
  fetchExpenseMetaOnce,
  fetchExpensesOnce,
  fetchPreferencesMetaOnce,
  getCloudBackupJson,
  importBackupToFirestore,
  leaveGroup,
  listCloudBackups,
  markExpensePaid,
  markNotificationsRead,
  migrateGroupCardToPersonal,
  observeAuth,
  pushGroupNotification,
  saveCloudBackup,
  savePreferences,
  seedSampleExpenses,
  signOutUser,
  subscribeExpenses,
  subscribeGroupNotifications,
  subscribePreferences,
  subscribeUserGroups,
  updateCreditCardLinkedExpenses,
  updateCreditCardMonthlyAmount,
  updateExpense,
  updateGroup,
} from './services/firebase';
import {
  AppTab,
  Expense,
  ExpenseDraft,
  ExpenseGroup,
  GroupMember,
  GroupNotification,
  PersonEntry,
  UserPreferences,
} from './types/expense';
import {
  advanceDueDate,
  canMarkExpensePaid,
  formatEUR,
  getDaysUntil,
  getEffectiveNextDueDate,
  getPeopleList,
  isCreditCardExpense,
  isDebitCard,
  isExpenseLinkedToCard,
  PersonalBudgetSource,
  previousDueDate,
  todayISO,
} from './utils/calculations';
import {
  applyOfflineMutationsToExpenses,
  BackupImportOptions,
  BackupImportResult,
  buildLocalBackupPayload,
  CachedUserProfile,
  clearCachedUser,
  compactEnqueueOfflineMutation,
  generateClientExpenseId,
  getCachedExpenseUpdatedAtMs,
  getOfflineCacheSummary,
  getRemoteUpdatedAtMs,
  isLikelyOfflineError,
  loadCachedExpenses,
  loadCachedGroups,
  loadCachedNotifications,
  loadCachedPreferences,
  loadCachedPreferencesUpdatedAtMs,
  loadCachedUser,
  loadClockOffsetMs,
  loadOfflineQueue,
  OfflineCacheSummary,
  OfflineMutation,
  ParsedBackupPayload,
  requestPersistentStorage,
  saveCachedExpenses,
  saveCachedGroups,
  saveCachedNotifications,
  saveCachedPreferences,
  saveCachedUser,
  saveClockOffsetMs,
  saveOfflineQueue,
  shouldLocalMutationWin,
} from './utils/offlineCache';

const ACTIVE_GROUP_KEY = 'ecsy_active_group_id';
const DISMISSED_ALERTS_KEY = 'ecsy_dismissed_alerts';

const BASE_NAV_ITEMS: { id: AppTab; label: string; Icon: React.FC<{ className?: string }> }[] = [
  { id: 'dashboard', label: 'Spese', Icon: LayoutGrid },
  { id: 'cards', label: 'Carte', Icon: CreditCard },
  { id: 'charts', label: 'Grafici', Icon: PieChart },
  { id: 'summary', label: 'Riepilogo', Icon: FileText },
  { id: 'settings', label: 'Impostazioni', Icon: Settings },
];

export default function App() {
  const isOnline = useOnlineStatus();
  const [user, setUser] = useState<User | null>(null);
  const [cachedUser, setCachedUser] = useState<CachedUserProfile | null>(() => loadCachedUser());
  const [profilePhotoError, setProfilePhotoError] = useState(false);
  const [offlineModeOverride, setOfflineModeOverride] = useState(false);
  const [authReady, setAuthReady] = useState(false);
  const [pendingSyncCount, setPendingSyncCount] = useState(0);
  const [syncingQueue, setSyncingQueue] = useState(false);
  const [syncFeedback, setSyncFeedback] = useState<string | null>(null);
  const [syncTrigger, setSyncTrigger] = useState(0);
  const [cacheVersion, setCacheVersion] = useState(0);
  const flushingRef = useRef(false);
  const syncFeedbackTimerRef = useRef<number | null>(null);
  const preloadedWorkspacesRef = useRef<Set<string>>(new Set());
  const clockOffsetRef = useRef<number>(loadClockOffsetMs());
  const lastLocalWriteRef = useRef<{ id: string; groupId: string | null; localMs: number } | null>(null);
  const prefsUpdatedAtMsRef = useRef<number | null>(null);

  // Active session user: real Firebase user when signed in, or cached profile during offline / boot / explicit offline browse
  const sessionUser: CachedUserProfile | null = useMemo(() => {
    if (user) {
      return {
        uid: user.uid,
        email: user.email,
        displayName: user.displayName,
        photoURL: user.photoURL,
      };
    }
    if (cachedUser && (!isOnline || offlineModeOverride || !authReady)) return cachedUser;
    return null;
  }, [user, isOnline, offlineModeOverride, authReady, cachedUser]);

  useEffect(() => {
    setProfilePhotoError(false);
  }, [sessionUser?.photoURL]);

  const [groups, setGroups] = useState<ExpenseGroup[]>([]);
  const [activeGroupId, setActiveGroupId] = useState<string | null>(() => {
    try {
      return window.localStorage.getItem(ACTIVE_GROUP_KEY) || null;
    } catch {
      return null;
    }
  });

  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [personalExpenses, setPersonalExpenses] = useState<Expense[]>([]);
  const [expensesLoaded, setExpensesLoaded] = useState(false);
  const migratedCardIdsRef = useRef<Set<string>>(new Set());
  const [preferences, setPreferences] = useState<UserPreferences>({
    notificationsEnabled: false,
    defaultReminderDays: 3,
    theme: 'light',
    person1Name: 'Persona 1',
    person2Name: 'Persona 2',
  });

  const [notificationsByGroup, setNotificationsByGroup] = useState<Record<string, GroupNotification[]>>({});
  const [dismissedAlertKeys, setDismissedAlertKeys] = useState<string[]>(() => {
    try {
      const raw = window.localStorage.getItem(DISMISSED_ALERTS_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed.filter((k) => typeof k === 'string') : [];
    } catch {
      return [];
    }
  });

  const [activeTab, setActiveTab] = useState<AppTab>('dashboard');
  const [selectedCardPeriod, setSelectedCardPeriod] = useState<{ year: number; month: number }>(() => {
    const d = new Date();
    return { year: d.getFullYear(), month: d.getMonth() };
  });
  const [focusSalarySection, setFocusSalarySection] = useState(false);
  const [autoOpenSalaryEditor, setAutoOpenSalaryEditor] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingExpense, setEditingExpense] = useState<Expense | null>(null);
  const [undoPaid, setUndoPaid] = useState<{
    expenseId: string;
    name: string;
    previousLastPaidDate: string | null;
    previousNextDueDate: string;
    groupId: string | null;
  } | null>(null);
  const [undoing, setUndoing] = useState(false);
  const undoTimerRef = useRef<number | null>(null);
  const notifiedIdsRef = useRef<Set<string>>(new Set());
  const seenGroupNotifIdsRef = useRef<Set<string>>(new Set());
  const groupNotifInitDoneRef = useRef<Set<string>>(new Set());

  const activeGroup = useMemo(
    () => (activeGroupId ? groups.find((g) => g.id === activeGroupId) || null : null),
    [groups, activeGroupId]
  );

  const personalHidden = Boolean(preferences.hidePersonalWorkspace) && groups.length > 0;

  // If the previously selected group no longer exists, or Personal is hidden, select an available workspace
  useEffect(() => {
    if (activeGroupId && groups.length > 0 && !groups.some((g) => g.id === activeGroupId)) {
      const next = personalHidden ? groups[0].id : null;
      setActiveGroupId(next);
      try {
        if (next) window.localStorage.setItem(ACTIVE_GROUP_KEY, next);
        else window.localStorage.removeItem(ACTIVE_GROUP_KEY);
      } catch {
        // Ignore storage errors
      }
      return;
    }
    if (!activeGroupId && personalHidden && groups.length > 0) {
      setActiveGroupId(groups[0].id);
      try {
        window.localStorage.setItem(ACTIVE_GROUP_KEY, groups[0].id);
      } catch {
        // Ignore storage errors
      }
    }
  }, [groups, activeGroupId, personalHidden]);

  const handleSelectWorkspace = (groupId: string | null) => {
    setActiveGroupId(groupId);
    setExpensesLoaded(false);
    try {
      if (groupId) window.localStorage.setItem(ACTIVE_GROUP_KEY, groupId);
      else window.localStorage.removeItem(ACTIVE_GROUP_KEY);
    } catch {
      // Ignore storage errors
    }
  };

  const people: PersonEntry[] = useMemo(() => {
    if (activeGroup && activeGroup.members.length > 0) {
      return activeGroup.members.map((m) => ({
        id: m.id,
        name: m.name,
        color: m.color,
      }));
    }
    return getPeopleList(preferences);
  }, [activeGroup, preferences]);

  const activeGroupMember = useMemo(() => {
    if (!activeGroup || !sessionUser) return null;
    const emailLower = (sessionUser.email || '').toLowerCase();
    if (emailLower) {
      const byEmail = activeGroup.members.find((m) => m.email?.toLowerCase() === emailLower);
      if (byEmail) return byEmail;
    }
    const byUid = activeGroup.members.find((m) => m.uid === sessionUser.uid);
    return byUid || null;
  }, [activeGroup, sessionUser]);

  const currentUserDisplayName = useMemo(() => {
    if (!sessionUser) return '';
    if (activeGroupMember?.name) return activeGroupMember.name;
    const emailLower = (sessionUser.email || '').toLowerCase();
    if (sessionUser.displayName?.trim()) {
      return sessionUser.displayName.trim().split(' ')[0];
    }
    if (emailLower) {
      return emailLower.split('@')[0];
    }
    return 'Utente';
  }, [sessionUser, activeGroupMember]);

  // Multi-workspace sources for "Tutte le mie spese" (strictly locked to the logged-in user in every group)
  const allBudgetSources: PersonalBudgetSource[] = useMemo(() => {
    if (!sessionUser) return [];
    const queue = loadOfflineQueue(sessionUser.uid);
    const activeGid = activeGroup ? activeGroup.id : null;
    const emailLower = (sessionUser.email || '').toLowerCase();
    const sources: PersonalBudgetSource[] = [];

    const loadWsExpenses = (gid: string | null): Expense[] => {
      if (gid === activeGid) {
        return gid === null ? personalExpenses : expenses.filter((e) => !isCreditCardExpense(e));
      }
      if (gid === null) return personalExpenses;
      const raw = (loadCachedExpenses(sessionUser.uid, gid) || []).filter(
        (e) => !isCreditCardExpense(e)
      );
      return applyOfflineMutationsToExpenses(
        raw,
        queue,
        gid,
        sessionUser.uid,
        clockOffsetRef.current
      );
    };

    if (!personalHidden) {
      const personalPeople = getPeopleList(preferences);
      const personalTarget =
        preferences.personalBudgetPersonId &&
        personalPeople.some((p) => p.id === preferences.personalBudgetPersonId)
          ? preferences.personalBudgetPersonId
          : 'all';
      sources.push({
        expenses: loadWsExpenses(null),
        people: personalPeople,
        targetPersonId: personalTarget,
        workspaceName: 'Personale',
      });
    } else {
      const myCardsOnly = personalExpenses.filter((e) => isCreditCardExpense(e));
      if (myCardsOnly.length > 0) {
        sources.push({
          expenses: myCardsOnly,
          people: getPeopleList(preferences),
          targetPersonId: 'all',
          workspaceName: 'Le mie carte',
        });
      }
    }

    for (const grp of groups) {
      const member =
        (emailLower
          ? grp.members.find((m) => m.email?.toLowerCase() === emailLower)
          : undefined) || grp.members.find((m) => m.uid === sessionUser.uid);
      if (!member) continue;
      sources.push({
        expenses: loadWsExpenses(grp.id),
        people: grp.members.map((m) => ({
          id: m.id,
          name: m.name,
          color: m.color,
        })),
        targetPersonId: member.id,
        workspaceName: grp.name,
      });
    }

    return sources;
  }, [sessionUser, activeGroup, expenses, groups, personalHidden, preferences]);

  const allNotifications = useMemo(() => {
    const merged: GroupNotification[] = [];
    for (const list of Object.values(notificationsByGroup)) {
      merged.push(...list);
    }
    return merged.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
  }, [notificationsByGroup]);

  const unreadNotifCount = useMemo(() => {
    const emailLower = (sessionUser?.email || '').toLowerCase();
    if (!emailLower) return 0;
    return allNotifications.filter((n) => !n.readBy.includes(emailLower)).length;
  }, [allNotifications, sessionUser?.email]);

  useEffect(() => {
    return () => {
      if (undoTimerRef.current !== null) {
        window.clearTimeout(undoTimerRef.current);
      }
      if (syncFeedbackTimerRef.current !== null) {
        window.clearTimeout(syncFeedbackTimerRef.current);
      }
    };
  }, []);

  const showSyncFeedback = (message: string) => {
    setSyncFeedback(message);
    if (syncFeedbackTimerRef.current !== null) {
      window.clearTimeout(syncFeedbackTimerRef.current);
    }
    syncFeedbackTimerRef.current = window.setTimeout(() => {
      setSyncFeedback(null);
      syncFeedbackTimerRef.current = null;
    }, 4500);
  };

  useEffect(() => {
    const unsub = observeAuth((u) => {
      setUser(u);
      setAuthReady(true);
      if (u) {
        setOfflineModeOverride(false);
        const profile: CachedUserProfile = {
          uid: u.uid,
          email: u.email,
          displayName: u.displayName,
          photoURL: u.photoURL,
        };
        saveCachedUser(profile);
        setCachedUser(profile);
        setPendingSyncCount(loadOfflineQueue(u.uid).length);
      } else if (!loadCachedUser()) {
        setExpenses([]);
        setPersonalExpenses([]);
        setExpensesLoaded(false);
        setGroups([]);
        setNotificationsByGroup({});
      }
    });
    return () => unsub();
  }, []);

  useEffect(() => {
    if (sessionUser) {
      requestPersistentStorage();
    }
  }, [sessionUser?.uid]);

  // Hydrate cached preferences, groups, and notifications immediately for offline use
  useEffect(() => {
    if (!sessionUser) return;
    const cp = loadCachedPreferences(sessionUser.uid);
    prefsUpdatedAtMsRef.current = loadCachedPreferencesUpdatedAtMs(sessionUser.uid);
    const queue = loadOfflineQueue(sessionUser.uid);
    const pendingPrefs = queue.find((m) => m.kind === 'prefs');
    if (pendingPrefs && pendingPrefs.kind === 'prefs') {
      setPreferences(pendingPrefs.prefs);
    } else if (cp) {
      setPreferences(cp);
    }
    const cg = loadCachedGroups(sessionUser.uid);
    if (cg) setGroups(cg);
    const cn = loadCachedNotifications(sessionUser.uid);
    if (cn) setNotificationsByGroup(cn);
    setPendingSyncCount(queue.length);
  }, [sessionUser?.uid]);

  // Subscribe to preferences & groups when user logs in online
  useEffect(() => {
    if (!user) return;
    const unsubPrefs = subscribePreferences(user.uid, (prefs, meta) => {
      const remoteUpdatedAtMs = meta?.updatedAtMs ?? null;
      prefsUpdatedAtMsRef.current = remoteUpdatedAtMs;
      saveCachedPreferences(user.uid, prefs, remoteUpdatedAtMs);

      const pendingPrefs = loadOfflineQueue(user.uid).find((m) => m.kind === 'prefs');
      if (
        pendingPrefs &&
        pendingPrefs.kind === 'prefs' &&
        shouldLocalMutationWin(
          pendingPrefs.createdAt,
          pendingPrefs.baseRemoteUpdatedAtMs,
          remoteUpdatedAtMs,
          clockOffsetRef.current
        )
      ) {
        setPreferences(pendingPrefs.prefs);
        return;
      }
      setPreferences(prefs);
    });
    const unsubGroups = user.email
      ? subscribeUserGroups(user.email, (items) => {
          setGroups(items);
          saveCachedGroups(user.uid, items);
        })
      : () => {};
    return () => {
      unsubPrefs();
      unsubGroups();
    };
  }, [user]);

  // Hydrate cached expenses immediately (with pending offline edits overlaid), then live-sync from Firestore
  useEffect(() => {
    if (!sessionUser) return;
    const targetGroupId = activeGroup ? activeGroup.id : null;
    const cached = loadCachedExpenses(sessionUser.uid, targetGroupId);
    const queue = loadOfflineQueue(sessionUser.uid);

    if (cached) {
      const merged = applyOfflineMutationsToExpenses(
        cached,
        queue,
        targetGroupId,
        sessionUser.uid,
        clockOffsetRef.current
      );
      setExpenses(merged);
      setExpensesLoaded(true);
    } else if (queue.some((m) => m.kind !== 'prefs' && (m.groupId || null) === targetGroupId)) {
      const merged = applyOfflineMutationsToExpenses(
        [],
        queue,
        targetGroupId,
        sessionUser.uid,
        clockOffsetRef.current
      );
      setExpenses(merged);
      setExpensesLoaded(true);
    } else if (!user || !isOnline) {
      setExpenses([]);
      setExpensesLoaded(true);
    }

    if (!user) return;

    const unsubExpenses = subscribeExpenses(
      user.uid,
      (items) => {
        // Calibrate device clock offset once right after a direct local write
        const lw = lastLocalWriteRef.current;
        if (lw && (lw.groupId || null) === targetGroupId) {
          const matched = items.find((e) => e.id === lw.id);
          const serverMs = getRemoteUpdatedAtMs(matched?.updatedAt);
          if (serverMs != null && Math.abs(serverMs - lw.localMs) < 3600_000) {
            const offset = serverMs - lw.localMs;
            clockOffsetRef.current = offset;
            saveClockOffsetMs(offset);
            lastLocalWriteRef.current = null;
          }
        }

        // Always persist raw online snapshot so base server timestamps stay exact
        saveCachedExpenses(user.uid, targetGroupId, items);

        // If viewing a shared group, migrate any legacy credit cards owned by the current user
        // straight into their strictly private `/users/{uid}/expenses` collection (preserving IDs).
        if (targetGroupId) {
          for (const item of items) {
            if (isCreditCardExpense(item) && item.ownerId === user.uid) {
              const migKey = `${targetGroupId}:${item.id}`;
              if (!migratedCardIdsRef.current.has(migKey)) {
                migratedCardIdsRef.current.add(migKey);
                void migrateGroupCardToPersonal(user.uid, targetGroupId, item).catch((err) => {
                  migratedCardIdsRef.current.delete(migKey);
                  console.error('Card migration failed:', err);
                });
              }
            }
          }
        }

        // Overlay any pending offline mutations using LWW so local edits never flicker away
        const currentQueue = loadOfflineQueue(user.uid);
        const merged = applyOfflineMutationsToExpenses(
          items,
          currentQueue,
          targetGroupId,
          user.uid,
          clockOffsetRef.current
        );
        setExpenses(targetGroupId ? merged.filter((e) => !isCreditCardExpense(e)) : merged);
        if (!targetGroupId) {
          setPersonalExpenses(merged);
        }
        setExpensesLoaded(true);
      },
      (err) => {
        console.error('Expense sync error:', err);
        setExpensesLoaded(true);
      },
      targetGroupId
    );
    return () => unsubExpenses();
  }, [sessionUser?.uid, user, activeGroup?.id, isOnline]);

  // Always keep the logged-in user's private `/users/{uid}/expenses` synced even inside shared groups
  // so their personal credit cards stay strictly private while still linking to group fixed expenses.
  useEffect(() => {
    if (!sessionUser) return;
    if (!activeGroup) return; // Already synced by the primary workspace effect above

    const cachedPersonal = loadCachedExpenses(sessionUser.uid, null);
    const queue = loadOfflineQueue(sessionUser.uid);
    if (cachedPersonal) {
      setPersonalExpenses(
        applyOfflineMutationsToExpenses(
          cachedPersonal,
          queue,
          null,
          sessionUser.uid,
          clockOffsetRef.current
        )
      );
    }

    if (!user) return;
    const unsubPersonal = subscribeExpenses(
      user.uid,
      (items) => {
        saveCachedExpenses(user.uid, null, items);
        const currentQueue = loadOfflineQueue(user.uid);
        setPersonalExpenses(
          applyOfflineMutationsToExpenses(
            items,
            currentQueue,
            null,
            user.uid,
            clockOffsetRef.current
          )
        );
      },
      (err) => {
        console.error('Personal card sync error:', err);
      },
      null
    );
    return () => unsubPersonal();
  }, [sessionUser?.uid, user, activeGroup?.id, isOnline]);

  const myPrivateCards = useMemo(
    () => personalExpenses.filter((e) => isCreditCardExpense(e)),
    [personalExpenses]
  );

  // Merged view for the active workspace: shared fixed expenses (if in a group) + ONLY my private cards.
  const effectiveExpenses = useMemo(() => {
    if (!activeGroup) return expenses;
    const groupFixedOnly = expenses.filter((e) => !isCreditCardExpense(e));
    return [...groupFixedOnly, ...myPrivateCards].sort((a, b) =>
      a.nextDueDate.localeCompare(b.nextDueDate)
    );
  }, [activeGroup, expenses, myPrivateCards]);

  // Preload all non-active workspaces into localStorage once per online session so every workspace works offline
  useEffect(() => {
    if (!user || !isOnline) return;
    const allWorkspaces: (string | null)[] = [null, ...groups.map((g) => g.id)];
    const activeGid = activeGroup ? activeGroup.id : null;

    for (const gid of allWorkspaces) {
      if (gid === activeGid) continue;
      const cacheKey = `${user.uid}:${gid || 'personal'}`;
      if (preloadedWorkspacesRef.current.has(cacheKey)) continue;
      preloadedWorkspacesRef.current.add(cacheKey);
      fetchExpensesOnce(user.uid, gid)
        .then((items) => {
          saveCachedExpenses(user.uid, gid, items);
        })
        .catch(() => {
          preloadedWorkspacesRef.current.delete(cacheKey);
        });
    }
  }, [user, isOnline, groups, activeGroup?.id]);

  // Trigger a sync retry whenever the app becomes visible again while online
  useEffect(() => {
    const handleVisible = () => {
      if (document.visibilityState === 'visible' && navigator.onLine) {
        setSyncTrigger((n) => n + 1);
      }
    };
    document.addEventListener('visibilitychange', handleVisible);
    return () => document.removeEventListener('visibilitychange', handleVisible);
  }, []);

  // Flush queued offline mutations using Last-Write-Wins (most recent overwrites older)
  useEffect(() => {
    if (!isOnline || !user || flushingRef.current) return;
    const queue = loadOfflineQueue(user.uid);
    if (queue.length === 0) return;

    flushingRef.current = true;
    setSyncingQueue(true);

    (async () => {
      const remaining: OfflineMutation[] = [];
      let uploaded = 0;
      let keptRemote = 0;
      let stopped = false;
      const touchedGroups = new Set<string | null>();

      for (const mut of queue) {
        if (stopped) {
          remaining.push(mut);
          continue;
        }
        try {
          if (mut.kind === 'create') {
            const remoteMeta = await fetchExpenseMetaOnce(user.uid, mut.expenseId, mut.groupId);
            if (!remoteMeta.exists) {
              await createExpense(user.uid, mut.draft, mut.groupId, mut.expenseId);
              uploaded += 1;
              touchedGroups.add(mut.groupId || null);
              const grp = mut.groupId ? groups.find((g) => g.id === mut.groupId) : null;
              if (grp && user.email) {
                void pushGroupNotification(
                  grp,
                  { email: user.email, name: currentUserDisplayName },
                  'add',
                  mut.draft.name,
                  `${currentUserDisplayName} ha aggiunto «${mut.draft.name}» (${formatEUR(mut.draft.amount)}).`
                );
              }
            } else if (
              shouldLocalMutationWin(
                mut.createdAt,
                mut.baseRemoteUpdatedAtMs,
                remoteMeta.updatedAtMs,
                clockOffsetRef.current
              )
            ) {
              await updateExpense(user.uid, mut.expenseId, mut.draft, mut.groupId);
              uploaded += 1;
              touchedGroups.add(mut.groupId || null);
            } else {
              keptRemote += 1;
              touchedGroups.add(mut.groupId || null);
            }
          } else if (mut.kind === 'update') {
            const remoteMeta = await fetchExpenseMetaOnce(user.uid, mut.expenseId, mut.groupId);
            if (!remoteMeta.exists) {
              // Deleted online while we were offline: keep remote deletion
              keptRemote += 1;
              touchedGroups.add(mut.groupId || null);
            } else if (
              shouldLocalMutationWin(
                mut.createdAt,
                mut.baseRemoteUpdatedAtMs,
                remoteMeta.updatedAtMs,
                clockOffsetRef.current
              )
            ) {
              await updateExpense(user.uid, mut.expenseId, mut.draft, mut.groupId);
              uploaded += 1;
              touchedGroups.add(mut.groupId || null);
              const grp = mut.groupId ? groups.find((g) => g.id === mut.groupId) : null;
              if (grp && user.email) {
                void pushGroupNotification(
                  grp,
                  { email: user.email, name: currentUserDisplayName },
                  'update',
                  mut.draft.name,
                  `${currentUserDisplayName} ha modificato «${mut.draft.name}» (${formatEUR(mut.draft.amount)}).`
                );
              }
            } else {
              keptRemote += 1;
              touchedGroups.add(mut.groupId || null);
            }
          } else if (mut.kind === 'delete') {
            const remoteMeta = await fetchExpenseMetaOnce(user.uid, mut.expenseId, mut.groupId);
            if (!remoteMeta.exists) {
              // Already deleted online
              touchedGroups.add(mut.groupId || null);
            } else if (
              shouldLocalMutationWin(
                mut.createdAt,
                mut.baseRemoteUpdatedAtMs,
                remoteMeta.updatedAtMs,
                clockOffsetRef.current
              )
            ) {
              await deleteExpense(user.uid, mut.expenseId, mut.groupId);
              uploaded += 1;
              touchedGroups.add(mut.groupId || null);
              const grp = mut.groupId ? groups.find((g) => g.id === mut.groupId) : null;
              if (grp && user.email) {
                void pushGroupNotification(
                  grp,
                  { email: user.email, name: currentUserDisplayName },
                  'delete',
                  mut.expenseName || 'Spesa',
                  `${currentUserDisplayName} ha eliminato «${mut.expenseName || 'una spesa'}».`
                );
              }
            } else {
              // Someone edited the expense online more recently than our offline deletion
              keptRemote += 1;
              touchedGroups.add(mut.groupId || null);
            }
          } else if (mut.kind === 'markPaid') {
            const remoteMeta = await fetchExpenseMetaOnce(user.uid, mut.expenseId, mut.groupId);
            if (!remoteMeta.exists) {
              keptRemote += 1;
              touchedGroups.add(mut.groupId || null);
            } else if (
              shouldLocalMutationWin(
                mut.createdAt,
                mut.baseRemoteUpdatedAtMs,
                remoteMeta.updatedAtMs,
                clockOffsetRef.current
              )
            ) {
              await markExpensePaid(
                user.uid,
                mut.expenseId,
                mut.lastPaidDate,
                mut.nextDueDate,
                mut.groupId
              );
              uploaded += 1;
              touchedGroups.add(mut.groupId || null);
              const grp = mut.groupId ? groups.find((g) => g.id === mut.groupId) : null;
              if (grp && user.email) {
                const isUnpaid = mut.notifType === 'unpaid' || mut.lastPaidDate === null;
                void pushGroupNotification(
                  grp,
                  { email: user.email, name: currentUserDisplayName },
                  isUnpaid ? 'unpaid' : 'paid',
                  mut.expenseName || 'Spesa',
                  isUnpaid
                    ? `${currentUserDisplayName} ha rimosso il pagato da «${mut.expenseName || 'spesa'}».`
                    : `${currentUserDisplayName} ha segnato pagata «${mut.expenseName || 'spesa'}».`
                );
              }
            } else {
              keptRemote += 1;
              touchedGroups.add(mut.groupId || null);
            }
          } else if (mut.kind === 'prefs') {
            const remoteMeta = await fetchPreferencesMetaOnce(user.uid);
            if (
              shouldLocalMutationWin(
                mut.createdAt,
                mut.baseRemoteUpdatedAtMs,
                remoteMeta.updatedAtMs,
                clockOffsetRef.current
              )
            ) {
              await savePreferences(user.uid, mut.prefs);
              uploaded += 1;
            } else {
              keptRemote += 1;
            }
          }
        } catch (err) {
          if (isLikelyOfflineError(err)) {
            remaining.push(mut);
            stopped = true;
          } else {
            console.error('Offline queue item skipped:', mut.kind, err);
          }
        }
      }

      // Preserve any new mutations added while we were flushing
      const liveQueueIds = new Set(queue.map((q) => q.id));
      const newlyAdded = loadOfflineQueue(user.uid).filter((m) => !liveQueueIds.has(m.id));
      const finalQueue = [...remaining, ...newlyAdded];
      saveOfflineQueue(user.uid, finalQueue);
      setPendingSyncCount(finalQueue.length);

      // Refresh cached snapshots for any touched workspaces so local storage matches server
      const currentActiveGid = activeGroup ? activeGroup.id : null;
      for (const gid of touchedGroups) {
        try {
          const fresh = await fetchExpensesOnce(user.uid, gid);
          saveCachedExpenses(user.uid, gid, fresh);
          if (gid === currentActiveGid) {
            const merged = applyOfflineMutationsToExpenses(
              fresh,
              finalQueue,
              gid,
              user.uid,
              clockOffsetRef.current
            );
            setExpenses(merged);
          }
        } catch {
          // Ignore refresh failures; onSnapshot will catch up
        }
      }

      if (uploaded > 0 || keptRemote > 0) {
        if (keptRemote > 0 && uploaded > 0) {
          showSyncFeedback(
            `Sincronizzato · ${uploaded} ${uploaded === 1 ? 'caricata' : 'caricate'}, ${keptRemote} più recenti dal cloud`
          );
        } else if (keptRemote > 0) {
          showSyncFeedback(
            `Sincronizzato · mantenuti ${keptRemote} ${keptRemote === 1 ? 'dato più recente' : 'dati più recenti'} dal cloud`
          );
        } else {
          showSyncFeedback(
            `Sincronizzato · ${uploaded} ${uploaded === 1 ? 'modifica salvata' : 'modifiche salvate'} online`
          );
        }
      }

      flushingRef.current = false;
      setSyncingQueue(false);
    })();
  }, [isOnline, user, syncTrigger]);

  // Subscribe to notifications across all groups the user belongs to
  useEffect(() => {
    if (!user || !user.email || groups.length === 0) {
      setNotificationsByGroup({});
      return;
    }

    const activeIds = new Set(groups.map((g) => g.id));
    setNotificationsByGroup((prev) => {
      const next: Record<string, GroupNotification[]> = {};
      for (const id of Object.keys(prev)) {
        if (activeIds.has(id)) next[id] = prev[id];
      }
      return next;
    });

    const unsubs = groups.map((group) =>
      subscribeGroupNotifications(group.id, group.name, user.email!, (items) => {
        const alreadyInit = groupNotifInitDoneRef.current.has(group.id);
        if (!alreadyInit) {
          for (const n of items) seenGroupNotifIdsRef.current.add(n.id);
          groupNotifInitDoneRef.current.add(group.id);
        } else if (
          preferences.notificationsEnabled &&
          typeof Notification !== 'undefined' &&
          Notification.permission === 'granted'
        ) {
          for (const n of items) {
            if (!seenGroupNotifIdsRef.current.has(n.id)) {
              seenGroupNotifIdsRef.current.add(n.id);
              try {
                new Notification(`Ecsy + · ${group.name}`, {
                  body: n.message,
                  icon: '/pwa-192x192.png',
                });
              } catch {
                // Ignore browser notification restrictions
              }
            }
          }
        }
        setNotificationsByGroup((prev) => {
          const next = { ...prev, [group.id]: items };
          saveCachedNotifications(user.uid, next);
          return next;
        });
      })
    );

    return () => {
      for (const unsub of unsubs) unsub();
    };
  }, [user, groups, preferences.notificationsEnabled]);

  // Sync dark mode class and theme-color / status bar meta tags
  useEffect(() => {
    const root = document.documentElement;
    const isDark = preferences.theme === 'dark';
    if (isDark) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }

    const themeMeta = document.querySelector('meta[name="theme-color"]');
    if (themeMeta) {
      themeMeta.setAttribute('content', isDark ? '#000000' : '#F6F7F9');
    }
    const statusMeta = document.querySelector('meta[name="apple-mobile-web-app-status-bar-style"]');
    if (statusMeta) {
      statusMeta.setAttribute('content', isDark ? 'black' : 'default');
    }
  }, [preferences.theme]);

  // Local upcoming due-date browser notifications
  useEffect(() => {
    if (
      !preferences.notificationsEnabled ||
      typeof Notification === 'undefined' ||
      Notification.permission !== 'granted'
    ) {
      return;
    }

    const active = expenses.filter((e) => e.active);
    for (const exp of active) {
      if (isExpenseAutoPay(exp)) continue;
      const effectiveDue = getEffectiveNextDueDate(exp);
      const days = getDaysUntil(effectiveDue);
      const key = `${exp.id}:${effectiveDue}`;
      if (days <= exp.reminderDays && !notifiedIdsRef.current.has(key)) {
        notifiedIdsRef.current.add(key);
        try {
          new Notification(`Ecsy + · ${exp.name}`, {
            body:
              days < 0
                ? `Spesa scaduta da ${Math.abs(days)} gg · ${formatEUR(exp.amount)}`
                : days === 0
                ? `Scade oggi · ${formatEUR(exp.amount)}`
                : `Scade tra ${days} gg · ${formatEUR(exp.amount)}`,
            icon: '/pwa-192x192.png',
          });
        } catch {
          // Ignore notification errors in restricted contexts
        }
      }
    }
  }, [expenses, preferences.notificationsEnabled]);

  const urgentAlertKeys = useMemo(() => {
    return expenses
      .filter((e) => {
        if (!e.active) return false;
        if (isExpenseAutoPay(e)) return false;
        const days = getDaysUntil(getEffectiveNextDueDate(e));
        return days <= e.reminderDays;
      })
      .map((e) => `${e.id}:${getEffectiveNextDueDate(e)}`);
  }, [expenses]);

  const urgentCount = useMemo(() => {
    const dismissed = new Set(dismissedAlertKeys);
    return urgentAlertKeys.filter((k) => !dismissed.has(k)).length;
  }, [urgentAlertKeys, dismissedAlertKeys]);

  const alertBadgeCount = urgentCount + unreadNotifCount;

  const notifyGroupIfActive = async (
    type: 'add' | 'update' | 'delete' | 'paid' | 'unpaid' | 'group',
    targetName: string,
    message: string,
    groupOverride?: ExpenseGroup | null
  ) => {
    const grp = groupOverride !== undefined ? groupOverride : activeGroup;
    if (!grp || !user?.email) return;
    await pushGroupNotification(
      grp,
      { email: user.email, name: currentUserDisplayName },
      type,
      targetName,
      message
    );
  };

  const applyLocalExpenses = (
    updater: (prev: Expense[]) => Expense[],
    targetGroupId: string | null = activeGroup ? activeGroup.id : null
  ) => {
    if (targetGroupId === null) {
      setPersonalExpenses((prev) =>
        updater(prev).sort((a, b) => a.nextDueDate.localeCompare(b.nextDueDate))
      );
      if (!activeGroup) {
        setExpenses((prev) =>
          updater(prev).sort((a, b) => a.nextDueDate.localeCompare(b.nextDueDate))
        );
      }
    } else {
      setExpenses((prev) =>
        updater(prev).sort((a, b) => a.nextDueDate.localeCompare(b.nextDueDate))
      );
    }
  };

  const makeExpenseFromDraft = (id: string, draft: ExpenseDraft, uid: string): Expense => ({
    ...draft,
    id,
    ownerId: uid,
    color: getCategoryColor(draft.category),
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  });

  const syncPrivateCardLinks = async (
    expenseId: string,
    allocations: Record<string, number>
  ) => {
    if (!sessionUser) return;
    const uid = sessionUser.uid;
    const myCards = personalExpenses.filter((e) => isCreditCardExpense(e));
    const updates: {
      card: Expense;
      nextIds: string[];
      nextRatios: Record<string, number>;
    }[] = [];

    for (const card of myCards) {
      const currentIds = Array.isArray(card.linkedExpenseIds) ? card.linkedExpenseIds : [];
      const currentRatios = card.linkedExpenseRatios ? { ...card.linkedExpenseRatios } : {};
      const hasExpense = currentIds.includes(expenseId);
      const targetRatio = allocations[card.id];
      const wantsLink = typeof targetRatio === 'number' && targetRatio > 0;

      let nextIds = currentIds;
      const nextRatios = { ...currentRatios };
      let changed = false;

      if (wantsLink) {
        const cleanRatio = Number(Math.min(1, Math.max(0.01, targetRatio)).toFixed(4));
        if (!hasExpense) {
          nextIds = [...currentIds, expenseId].slice(0, 200);
          changed = true;
        }
        if (currentRatios[expenseId] !== cleanRatio) {
          nextRatios[expenseId] = cleanRatio;
          changed = true;
        }
      } else {
        if (hasExpense) {
          nextIds = currentIds.filter((id) => id !== expenseId);
          changed = true;
        }
        if (Object.prototype.hasOwnProperty.call(nextRatios, expenseId)) {
          delete nextRatios[expenseId];
          changed = true;
        }
      }

      if (!changed) continue;
      updates.push({ card, nextIds, nextRatios });
    }

    if (updates.length === 0) return;

    const nowMs = Date.now();
    const updatedMap = new Map(updates.map((u) => [u.card.id, u]));
    applyLocalExpenses(
      (prev) =>
        prev.map((e) => {
          const u = updatedMap.get(e.id);
          if (!u) return e;
          return {
            ...e,
            linkedExpenseIds: u.nextIds,
            linkedExpenseRatios: Object.keys(u.nextRatios).length > 0 ? u.nextRatios : undefined,
            updatedAt: new Date(nowMs).toISOString(),
          };
        }),
      null
    );

    const queueCardUpdate = (
      card: Expense,
      nextIds: string[],
      nextRatios: Record<string, number>
    ) => {
      const { id: _id, ownerId: _ownerId, createdAt: _createdAt, updatedAt: _updatedAt, ...rest } = card;
      const baseMs = getCachedExpenseUpdatedAtMs(uid, null, card.id);
      const q = compactEnqueueOfflineMutation(uid, {
        id: `mut_${nowMs}_${Math.random().toString(36).slice(2, 7)}`,
        kind: 'update',
        groupId: null,
        expenseId: card.id,
        draft: {
          ...rest,
          isCreditCard: true,
          linkedExpenseIds: nextIds,
          linkedExpenseRatios: nextRatios,
        },
        createdAt: nowMs,
        baseRemoteUpdatedAtMs: baseMs,
        expenseName: card.name,
      });
      setPendingSyncCount(q.length);
    };

    for (const { card, nextIds, nextRatios } of updates) {
      if (!isOnline || !user) {
        queueCardUpdate(card, nextIds, nextRatios);
        continue;
      }
      try {
        lastLocalWriteRef.current = { id: card.id, groupId: null, localMs: Date.now() };
        await updateCreditCardLinkedExpenses(user.uid, card.id, nextIds, nextRatios);
      } catch (err) {
        lastLocalWriteRef.current = null;
        if (isLikelyOfflineError(err)) {
          queueCardUpdate(card, nextIds, nextRatios);
          continue;
        }
        throw err;
      }
    }
  };

  const handleSaveExpense = async (
    draft: ExpenseDraft,
    editingId?: string,
    privateCardAllocations?: Record<string, number> | null
  ) => {
    if (!sessionUser) return;
    playFeedback('save');
    const isCard = Boolean(draft.isCreditCard);
    const activeGid = activeGroup ? activeGroup.id : null;
    // Credit & debit cards are ALWAYS stored privately in `/users/{uid}/expenses` (never in shared groups)
    const gId = isCard ? null : activeGid;
    const uid = sessionUser.uid;
    const targetId = editingId || generateClientExpenseId();

    // Preserve any legacy `linkedCardId` on shared group expenses when another member edits it
    const existingGroupExp =
      !isCard && activeGid && editingId ? expenses.find((e) => e.id === editingId) : undefined;
    const myCardIds = new Set(myPrivateCards.map((c) => c.id));
    let safeDraft: ExpenseDraft = draft;
    if (!isCard && privateCardAllocations !== undefined) {
      const existingLegacy = existingGroupExp?.linkedCardId ?? null;
      const legacyOwnedByMe = Boolean(existingLegacy && myCardIds.has(existingLegacy));
      const preservedLegacy =
        activeGid && existingLegacy && !legacyOwnedByMe ? existingLegacy : null;
      safeDraft = { ...draft, linkedCardId: preservedLegacy };
    }

    const queueLocally = (isEdit: boolean) => {
      const baseMs = isEdit ? getCachedExpenseUpdatedAtMs(uid, gId, targetId) : null;
      const now = Date.now();
      if (isEdit) {
        applyLocalExpenses(
          (prev) =>
            prev.map((e) =>
              e.id === targetId
                ? {
                    ...e,
                    ...safeDraft,
                    color: getCategoryColor(safeDraft.category),
                    updatedAt: new Date(now).toISOString(),
                  }
                : e
            ),
          gId
        );
        const q = compactEnqueueOfflineMutation(uid, {
          id: `mut_${now}_${Math.random().toString(36).slice(2, 7)}`,
          kind: 'update',
          groupId: gId,
          expenseId: targetId,
          draft: safeDraft,
          createdAt: now,
          baseRemoteUpdatedAtMs: baseMs,
          expenseName: safeDraft.name,
        });
        setPendingSyncCount(q.length);
      } else {
        applyLocalExpenses((prev) => [...prev, makeExpenseFromDraft(targetId, safeDraft, uid)], gId);
        const q = compactEnqueueOfflineMutation(uid, {
          id: `mut_${now}_${Math.random().toString(36).slice(2, 7)}`,
          kind: 'create',
          groupId: gId,
          expenseId: targetId,
          draft: safeDraft,
          createdAt: now,
          baseRemoteUpdatedAtMs: null,
          expenseName: safeDraft.name,
        });
        setPendingSyncCount(q.length);
      }
    };

    if (!isOnline || !user) {
      queueLocally(Boolean(editingId));
      if (!isCard && privateCardAllocations !== undefined) {
        await syncPrivateCardLinks(targetId, privateCardAllocations || {});
      }
      return;
    }

    try {
      lastLocalWriteRef.current = { id: targetId, groupId: gId, localMs: Date.now() };
      const existingInPersonal =
        Boolean(editingId) && personalExpenses.some((e) => e.id === editingId);
      const shouldUpdateInTarget = editingId && (!isCard || existingInPersonal || !activeGid);

      if (shouldUpdateInTarget) {
        await updateExpense(user.uid, targetId, safeDraft, gId);
        if (!isCard) {
          await notifyGroupIfActive(
            'update',
            safeDraft.name,
            `${currentUserDisplayName} ha modificato «${safeDraft.name}» (${formatEUR(safeDraft.amount)}).`
          );
        }
      } else {
        await createExpense(user.uid, safeDraft, gId, targetId);
        if (isCard && editingId && activeGid && expenses.some((e) => e.id === editingId)) {
          await deleteExpense(user.uid, editingId, activeGid);
          applyLocalExpenses((prev) => prev.filter((e) => e.id !== editingId), activeGid);
        }
        if (!isCard) {
          await notifyGroupIfActive(
            'add',
            safeDraft.name,
            `${currentUserDisplayName} ha aggiunto «${safeDraft.name}» (${formatEUR(safeDraft.amount)}).`
          );
        }
      }

      if (!isCard && privateCardAllocations !== undefined) {
        await syncPrivateCardLinks(targetId, privateCardAllocations || {});
      }
    } catch (err) {
      lastLocalWriteRef.current = null;
      if (isLikelyOfflineError(err)) {
        queueLocally(Boolean(editingId));
        if (!isCard && privateCardAllocations !== undefined) {
          await syncPrivateCardLinks(targetId, privateCardAllocations || {});
        }
        return;
      }
      throw err;
    }
  };

  const handleQuickUpdateCardAmount = async (
    card: Expense,
    monthKey: string,
    rawAmount: number,
    overrideDateISO?: string
  ) => {
    if (!sessionUser) return;
    // Credit & debit cards are strictly private per user (`/users/{uid}/expenses`)
    const gId: string | null = null;
    const uid = sessionUser.uid;
    const cleanRaw = Math.max(0, Math.min(1_000_000, Number(rawAmount.toFixed(2))));
    const nextMonthlyAmounts = {
      ...(card.monthlyAmounts || {}),
      [monthKey]: cleanRaw,
    };
    const todayStr = todayISO();
    const nowMonthKey = todayStr.slice(0, 7);
    const debit = isDebitCard(card);
    const nextAmount =
      cleanRaw > 0 && (monthKey === nowMonthKey || debit)
        ? cleanRaw
        : Math.max(0.01, card.amount);
    // For debit cards, modifying the spend in the current month immediately updates the direct debit date to today (or the chosen purchase date)
    const directDebitDates =
      debit && monthKey === nowMonthKey
        ? {
            nextDueDate:
              overrideDateISO && overrideDateISO.startsWith(nowMonthKey)
                ? overrideDateISO
                : todayStr,
            lastPaidDate:
              overrideDateISO && overrideDateISO.startsWith(nowMonthKey)
                ? overrideDateISO
                : todayStr,
          }
        : undefined;

    const { id: _id, ownerId: _ownerId, createdAt: _createdAt, updatedAt: _updatedAt, ...rest } = card;
    const updatedDraft: ExpenseDraft = {
      ...rest,
      amount: nextAmount,
      monthlyAmounts: nextMonthlyAmounts,
      nextDueDate: directDebitDates?.nextDueDate || card.nextDueDate,
      lastPaidDate: directDebitDates ? directDebitDates.lastPaidDate : card.lastPaidDate,
      isCreditCard: true,
    };

    const queueQuickUpdate = () => {
      const baseMs = getCachedExpenseUpdatedAtMs(uid, gId, card.id);
      const now = Date.now();
      applyLocalExpenses(
        (prev) =>
          prev.map((e) =>
            e.id === card.id
              ? {
                  ...e,
                  amount: nextAmount,
                  monthlyAmounts: nextMonthlyAmounts,
                  ...(directDebitDates || {}),
                  updatedAt: new Date(now).toISOString(),
                }
              : e
          ),
        gId
      );
      const q = compactEnqueueOfflineMutation(uid, {
        id: `mut_${now}_${Math.random().toString(36).slice(2, 7)}`,
        kind: 'update',
        groupId: gId,
        expenseId: card.id,
        draft: updatedDraft,
        createdAt: now,
        baseRemoteUpdatedAtMs: baseMs,
        expenseName: card.name,
      });
      setPendingSyncCount(q.length);
    };

    if (!isOnline || !user) {
      queueQuickUpdate();
      return;
    }

    try {
      lastLocalWriteRef.current = { id: card.id, groupId: gId, localMs: Date.now() };
      applyLocalExpenses(
        (prev) =>
          prev.map((e) =>
            e.id === card.id
              ? {
                  ...e,
                  amount: nextAmount,
                  monthlyAmounts: nextMonthlyAmounts,
                  ...(directDebitDates || {}),
                }
              : e
          ),
        gId
      );
      await updateCreditCardMonthlyAmount(
        user.uid,
        card.id,
        nextAmount,
        nextMonthlyAmounts,
        gId,
        directDebitDates
      );
    } catch (err) {
      lastLocalWriteRef.current = null;
      if (isLikelyOfflineError(err)) {
        queueQuickUpdate();
        return;
      }
      throw err;
    }
  };

  const handleToggleLinkExpense = async (
    expense: Expense,
    targetCardId: string,
    ratio: number | null
  ) => {
    if (!sessionUser) return;
    // Build current allocations across ALL of this user's private cards so linking a 50/50
    // expense to Card B preserves its link on Card A (e.g. 50% on Card A + 50% on Card B).
    const nextAllocations: Record<string, number> = {};
    for (const card of myPrivateCards) {
      if (card.id === targetCardId) continue;
      if (isExpenseLinkedToCard(expense, card)) {
        const existingRatio = card.linkedExpenseRatios?.[expense.id];
        nextAllocations[card.id] =
          typeof existingRatio === 'number' && existingRatio > 0
            ? existingRatio
            : expense.paidBy === 'shared'
              ? people.length > 1
                ? 1 / people.length
                : 0.5
              : 1;
      }
    }
    if (ratio !== null && ratio > 0) {
      nextAllocations[targetCardId] = ratio;
    }

    await syncPrivateCardLinks(expense.id, nextAllocations);

    // If unlinking a legacy `linkedCardId` that pointed to targetCardId, clear it cleanly.
    if (ratio === null && expense.linkedCardId === targetCardId) {
      const { id: _id, ownerId: _ownerId, createdAt: _createdAt, updatedAt: _updatedAt, ...rest } =
        expense;
      await handleSaveExpense({ ...rest, linkedCardId: null }, expense.id);
    }
  };

  const handleDeleteExpense = async (expenseId: string) => {
    if (!sessionUser) return;
    playFeedback('delete');
    const existing = effectiveExpenses.find((e) => e.id === expenseId);
    const isCard = Boolean(existing && isCreditCardExpense(existing));
    const gId = isCard ? null : activeGroup ? activeGroup.id : null;
    const uid = sessionUser.uid;

    const queueDelete = () => {
      const baseMs = getCachedExpenseUpdatedAtMs(uid, gId, expenseId);
      const now = Date.now();
      applyLocalExpenses((prev) => prev.filter((e) => e.id !== expenseId), gId);
      const q = compactEnqueueOfflineMutation(uid, {
        id: `mut_${now}_${Math.random().toString(36).slice(2, 7)}`,
        kind: 'delete',
        groupId: gId,
        expenseId,
        createdAt: now,
        baseRemoteUpdatedAtMs: baseMs,
        expenseName: existing?.name,
      });
      setPendingSyncCount(q.length);
    };

    if (!isOnline || !user) {
      queueDelete();
      return;
    }

    try {
      await deleteExpense(user.uid, expenseId, gId);
      if (!isCard) {
        await notifyGroupIfActive(
          'delete',
          existing?.name || 'Spesa',
          `${currentUserDisplayName} ha eliminato «${existing?.name || 'una spesa'}».`
        );
      }
    } catch (err) {
      if (isLikelyOfflineError(err)) {
        queueDelete();
        return;
      }
      throw err;
    }
  };

  const handleMarkPaid = async (expense: Expense) => {
    if (!sessionUser) return;
    if (!canMarkExpensePaid(getEffectiveNextDueDate(expense))) return;
    const isCard = isCreditCardExpense(expense);
    const gId = isCard ? null : activeGroup ? activeGroup.id : null;
    const uid = sessionUser.uid;
    const today = todayISO();
    const isOneTime = expense.frequency === 'one_time';
    const paidDate = isOneTime
      ? expense.nextDueDate > today
        ? expense.nextDueDate
        : today
      : today;
    const prevLastPaid = expense.lastPaidDate || null;
    const prevNextDue = expense.nextDueDate;
    const nextDate = isOneTime
      ? expense.nextDueDate
      : advanceDueDate(
          expense.nextDueDate,
          expense.frequency,
          expense.customDates
        );

    const queueMarkPaid = () => {
      const baseMs = getCachedExpenseUpdatedAtMs(uid, gId, expense.id);
      const now = Date.now();
      applyLocalExpenses(
        (prev) =>
          prev.map((e) =>
            e.id === expense.id
              ? {
                  ...e,
                  lastPaidDate: paidDate,
                  nextDueDate: nextDate,
                  updatedAt: new Date(now).toISOString(),
                }
              : e
          ),
        gId
      );
      const q = compactEnqueueOfflineMutation(uid, {
        id: `mut_${now}_${Math.random().toString(36).slice(2, 7)}`,
        kind: 'markPaid',
        groupId: gId,
        expenseId: expense.id,
        lastPaidDate: paidDate,
        nextDueDate: nextDate,
        createdAt: now,
        baseRemoteUpdatedAtMs: baseMs,
        expenseName: expense.name,
        notifType: 'paid',
      });
      setPendingSyncCount(q.length);
    };

    if (!isOnline || !user) {
      queueMarkPaid();
    } else {
      try {
        lastLocalWriteRef.current = { id: expense.id, groupId: gId, localMs: Date.now() };
        await markExpensePaid(user.uid, expense.id, paidDate, nextDate, gId);
        if (!isCard) {
          await notifyGroupIfActive(
            'paid',
            expense.name,
            `${currentUserDisplayName} ha segnato pagata «${expense.name}» (${formatEUR(expense.amount)}).`
          );
        }
      } catch (err) {
        lastLocalWriteRef.current = null;
        if (isLikelyOfflineError(err)) {
          queueMarkPaid();
        } else {
          throw err;
        }
      }
    }

    if (undoTimerRef.current !== null) {
      window.clearTimeout(undoTimerRef.current);
    }
    setUndoPaid({
      expenseId: expense.id,
      name: expense.name,
      previousLastPaidDate: prevLastPaid,
      previousNextDueDate: prevNextDue,
      groupId: gId,
    });
    undoTimerRef.current = window.setTimeout(() => {
      setUndoPaid(null);
      undoTimerRef.current = null;
    }, 7000);
  };

  const handleUndoMarkPaid = async () => {
    if (!sessionUser || !undoPaid || undoing) return;
    playFeedback('undo');
    const uid = sessionUser.uid;
    setUndoing(true);
    try {
      const queueUndo = () => {
        const baseMs = getCachedExpenseUpdatedAtMs(uid, undoPaid.groupId, undoPaid.expenseId);
        const now = Date.now();
        applyLocalExpenses(
          (prev) =>
            prev.map((e) =>
              e.id === undoPaid.expenseId
                ? {
                    ...e,
                    lastPaidDate: undoPaid.previousLastPaidDate,
                    nextDueDate: undoPaid.previousNextDueDate,
                    updatedAt: new Date(now).toISOString(),
                  }
                : e
            ),
          undoPaid.groupId
        );
        const q = compactEnqueueOfflineMutation(uid, {
          id: `mut_${now}_${Math.random().toString(36).slice(2, 7)}`,
          kind: 'markPaid',
          groupId: undoPaid.groupId,
          expenseId: undoPaid.expenseId,
          lastPaidDate: undoPaid.previousLastPaidDate,
          nextDueDate: undoPaid.previousNextDueDate,
          createdAt: now,
          baseRemoteUpdatedAtMs: baseMs,
          expenseName: undoPaid.name,
          notifType: 'unpaid',
        });
        setPendingSyncCount(q.length);
      };

      if (!isOnline || !user) {
        queueUndo();
      } else {
        try {
          lastLocalWriteRef.current = {
            id: undoPaid.expenseId,
            groupId: undoPaid.groupId,
            localMs: Date.now(),
          };
          await markExpensePaid(
            user.uid,
            undoPaid.expenseId,
            undoPaid.previousLastPaidDate,
            undoPaid.previousNextDueDate,
            undoPaid.groupId
          );
        } catch (err) {
          lastLocalWriteRef.current = null;
          if (isLikelyOfflineError(err)) {
            queueUndo();
          } else {
            throw err;
          }
        }
      }
      if (undoTimerRef.current !== null) {
        window.clearTimeout(undoTimerRef.current);
        undoTimerRef.current = null;
      }
      setUndoPaid(null);
    } finally {
      setUndoing(false);
    }
  };

  const handleUnmarkPaid = async (expense: Expense) => {
    if (!sessionUser) return;
    const isCard = isCreditCardExpense(expense);
    const gId = isCard ? null : activeGroup ? activeGroup.id : null;
    const uid = sessionUser.uid;
    const rolledBackDate = previousDueDate(
      expense.nextDueDate,
      expense.frequency,
      expense.customDates
    );

    const queueUnmark = () => {
      const baseMs = getCachedExpenseUpdatedAtMs(uid, gId, expense.id);
      const now = Date.now();
      applyLocalExpenses(
        (prev) =>
          prev.map((e) =>
            e.id === expense.id
              ? {
                  ...e,
                  lastPaidDate: null,
                  nextDueDate: rolledBackDate,
                  updatedAt: new Date(now).toISOString(),
                }
              : e
          ),
        gId
      );
      const q = compactEnqueueOfflineMutation(uid, {
        id: `mut_${now}_${Math.random().toString(36).slice(2, 7)}`,
        kind: 'markPaid',
        groupId: gId,
        expenseId: expense.id,
        lastPaidDate: null,
        nextDueDate: rolledBackDate,
        createdAt: now,
        baseRemoteUpdatedAtMs: baseMs,
        expenseName: expense.name,
        notifType: 'unpaid',
      });
      setPendingSyncCount(q.length);
    };

    if (!isOnline || !user) {
      queueUnmark();
      return;
    }

    try {
      lastLocalWriteRef.current = { id: expense.id, groupId: gId, localMs: Date.now() };
      await markExpensePaid(user.uid, expense.id, null, rolledBackDate, gId);
      if (!isCard) {
        await notifyGroupIfActive(
          'unpaid',
          expense.name,
          `${currentUserDisplayName} ha rimosso il pagato da «${expense.name}».`
        );
      }
    } catch (err) {
      lastLocalWriteRef.current = null;
      if (isLikelyOfflineError(err)) {
        queueUnmark();
        return;
      }
      throw err;
    }
  };

  const handleSeedSamples = async () => {
    if (!sessionUser) return;
    const gId = activeGroup?.id || null;
    const queueSamplesOffline = () => {
      const samples = buildSampleExpenses();
      const now = Date.now();
      const created: Expense[] = [];
      let lastQueue: OfflineMutation[] = [];
      for (const draft of samples) {
        const expenseId = generateClientExpenseId();
        created.push(makeExpenseFromDraft(expenseId, draft, sessionUser.uid));
        lastQueue = compactEnqueueOfflineMutation(sessionUser.uid, {
          id: `mut_${now}_${Math.random().toString(36).slice(2, 7)}`,
          kind: 'create',
          groupId: gId,
          expenseId,
          draft,
          createdAt: now,
          baseRemoteUpdatedAtMs: null,
          expenseName: draft.name,
        });
      }
      applyLocalExpenses((prev) => [...prev, ...created]);
      setPendingSyncCount(lastQueue.length);
    };

    if (!isOnline || !user) {
      queueSamplesOffline();
      return;
    }
    try {
      await seedSampleExpenses(user.uid, gId);
    } catch (err) {
      if (isLikelyOfflineError(err)) {
        queueSamplesOffline();
        return;
      }
      throw err;
    }
  };

  const handleUpdatePreferences = async (prefs: UserPreferences) => {
    setPreferences(prefs);
    if (!sessionUser) return;
    const queuePrefs = () => {
      const now = Date.now();
      const q = compactEnqueueOfflineMutation(sessionUser.uid, {
        id: `mut_${now}_${Math.random().toString(36).slice(2, 7)}`,
        kind: 'prefs',
        prefs,
        createdAt: now,
        baseRemoteUpdatedAtMs: prefsUpdatedAtMsRef.current,
      });
      setPendingSyncCount(q.length);
    };

    if (!isOnline || !user) {
      queuePrefs();
      return;
    }
    try {
      await savePreferences(user.uid, prefs);
    } catch (err) {
      if (isLikelyOfflineError(err)) {
        queuePrefs();
        return;
      }
      throw err;
    }
  };

  const handleToggleHideSalary = async () => {
    await handleUpdatePreferences({
      ...preferences,
      hideSalaryAmounts: !preferences.hideSalaryAmounts,
    });
  };

  const handleSignOut = async () => {
    setOfflineModeOverride(false);
    clearCachedUser();
    setCachedUser(null);
    setExpenses([]);
    setPersonalExpenses([]);
    setExpensesLoaded(false);
    setGroups([]);
    setNotificationsByGroup({});
    try {
      await signOutUser();
    } catch {
      // Ignore network errors while signing out offline
    }
  };

  const offlineCacheSummary: OfflineCacheSummary = useMemo(() => {
    if (!sessionUser) {
      return { totalExpenses: 0, workspacesCount: 0, lastSavedAtMs: null, pendingCount: 0 };
    }
    return getOfflineCacheSummary(sessionUser.uid, groups);
  }, [sessionUser, groups, expenses, pendingSyncCount, cacheVersion]);

  const handleRefreshOfflineCache = async (): Promise<OfflineCacheSummary> => {
    if (!sessionUser) {
      return { totalExpenses: 0, workspacesCount: 0, lastSavedAtMs: null, pendingCount: 0 };
    }
    if (!user || !isOnline) {
      setCacheVersion((v) => v + 1);
      return getOfflineCacheSummary(sessionUser.uid, groups);
    }

    const queue = loadOfflineQueue(user.uid);
    const workspaceIds: (string | null)[] = [null, ...groups.map((g) => g.id)];
    const activeGid = activeGroup ? activeGroup.id : null;

    for (const gid of workspaceIds) {
      try {
        const fresh = await fetchExpensesOnce(user.uid, gid);
        saveCachedExpenses(user.uid, gid, fresh);
        if (gid === activeGid) {
          setExpenses(
            applyOfflineMutationsToExpenses(
              fresh,
              queue,
              gid,
              user.uid,
              clockOffsetRef.current
            )
          );
        }
      } catch {
        // Keep existing cached snapshot if a workspace fails to refresh
      }
    }
    saveCachedPreferences(user.uid, preferences, prefsUpdatedAtMsRef.current);
    saveCachedGroups(user.uid, groups);
    setCacheVersion((v) => v + 1);
    showSyncFeedback('Copia locale aggiornata sul dispositivo');
    return getOfflineCacheSummary(user.uid, groups);
  };

  const handleExportLocalBackup = () => {
    if (!sessionUser) return;
    const payload = buildLocalBackupPayload(sessionUser.uid, groups);
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `ecsy-backup-${todayISO()}.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const detectDeviceLabel = (): string => {
    if (typeof navigator === 'undefined') return 'Dispositivo';
    const ua = navigator.userAgent || '';
    if (/iPhone/i.test(ua)) return 'iPhone';
    if (/iPad/i.test(ua)) return 'iPad';
    if (/Android/i.test(ua)) return 'Android';
    if (/Macintosh|Mac OS/i.test(ua)) return 'Mac';
    if (/Windows/i.test(ua)) return 'Windows';
    if (/Linux/i.test(ua)) return 'Linux';
    return 'Browser web';
  };

  const handleSaveCloudBackup = async (): Promise<CloudBackupSummary> => {
    if (!user || !isOnline) {
      throw new Error('Per salvare la copia in rete devi essere online.');
    }
    // Refresh cache snapshot first so the cloud backup always captures latest server data
    await handleRefreshOfflineCache();
    const payload = buildLocalBackupPayload(user.uid, groups);
    const personalArr = Array.isArray(payload.personalExpenses) ? payload.personalExpenses : [];
    const groupsArr = Array.isArray(payload.groups)
      ? (payload.groups as { expenses?: unknown[] }[])
      : [];
    const groupExpensesCount = groupsArr.reduce(
      (sum, g) => sum + (Array.isArray(g.expenses) ? g.expenses.length : 0),
      0
    );
    const summary = await saveCloudBackup(
      user.uid,
      payload,
      {
        totalExpenses: personalArr.length + groupExpensesCount,
        personalCount: personalArr.length,
        groupsCount: groupsArr.length,
      },
      detectDeviceLabel()
    );
    showSyncFeedback('Copia salvata in rete nel tuo account');
    return summary;
  };

  const handleListCloudBackups = async (): Promise<CloudBackupSummary[]> => {
    if (!user || !isOnline) return [];
    return listCloudBackups(user.uid);
  };

  const handleLoadCloudBackupJson = async (backupId: string): Promise<string> => {
    if (!user || !isOnline) {
      throw new Error('Per recuperare una copia in rete devi essere online.');
    }
    return getCloudBackupJson(user.uid, backupId);
  };

  const handleDeleteCloudBackup = async (backupId: string): Promise<void> => {
    if (!user || !isOnline) {
      throw new Error('Per eliminare una copia in rete devi essere online.');
    }
    await deleteCloudBackup(user.uid, backupId);
  };

  const handleImportLocalBackup = async (
    parsed: ParsedBackupPayload,
    options: BackupImportOptions
  ): Promise<BackupImportResult> => {
    if (!sessionUser) {
      throw new Error('Devi accedere per importare un backup.');
    }

    const uid = sessionUser.uid;

    // Online path: upsert straight into Firestore with per-item error safety
    if (isOnline && user) {
      const result = await importBackupToFirestore(user, parsed, groups, options);

      if (options.importPreferences && parsed.preferences) {
        setPreferences(parsed.preferences);
        saveCachedPreferences(uid, parsed.preferences, Date.now());
      }

      // Refresh local cache snapshot cleanly so offline mode stays up to date
      try {
        const freshPersonal = await fetchExpensesOnce(uid, null);
        saveCachedExpenses(uid, null, freshPersonal);
        setPersonalExpenses(freshPersonal);
        if (!activeGroupId) {
          setExpenses(freshPersonal);
        }
        for (const g of groups) {
          try {
            const freshGroup = await fetchExpensesOnce(uid, g.id);
            saveCachedExpenses(uid, g.id, freshGroup);
            if (activeGroupId === g.id) {
              setExpenses(freshGroup);
            }
          } catch {
            // Skip group cache refresh if unavailable
          }
        }
      } catch {
        // Live snapshot listeners will reconcile state shortly
      }

      setCacheVersion((v) => v + 1);
      const totalSaved =
        result.personalImported + result.groupExpensesImported + (result.preferencesUpdated ? 1 : 0);
      showSyncFeedback(
        result.failedCount > 0
          ? `Backup importato (${totalSaved} voci, ${result.failedCount} non riuscite)`
          : `Backup importato: ${totalSaved} elementi aggiornati`
      );
      return { ...result, offlineQueued: false };
    }

    // Offline path: apply locally to cache & queue mutations for automatic sync
    const now = Date.now();
    let personalImported = 0;
    let groupExpensesImported = 0;
    let preferencesUpdated = false;
    let failedCount = 0;

    if (options.importPreferences && parsed.preferences) {
      setPreferences(parsed.preferences);
      saveCachedPreferences(uid, parsed.preferences, now);
      compactEnqueueOfflineMutation(uid, {
        id: `mut_${now}_prefs`,
        kind: 'prefs',
        prefs: parsed.preferences,
        createdAt: now,
        baseRemoteUpdatedAtMs: prefsUpdatedAtMsRef.current,
      });
      preferencesUpdated = true;
    }

    const queuePersonalIds = new Set((loadCachedExpenses(uid, null) || []).map((e) => e.id));
    for (const item of parsed.personalExpenses) {
      const exists = queuePersonalIds.has(item.id);
      compactEnqueueOfflineMutation(uid, {
        id: `mut_${now}_${item.id}`,
        kind: exists ? 'update' : 'create',
        groupId: null,
        expenseId: item.id,
        draft: item.draft,
        createdAt: now,
        baseRemoteUpdatedAtMs: exists ? getCachedExpenseUpdatedAtMs(uid, null, item.id) : null,
        expenseName: item.draft.name,
      });
      queuePersonalIds.add(item.id);
      personalImported += 1;
    }

    if (options.importGroups && parsed.groups.length > 0) {
      for (const bg of parsed.groups) {
        const matched = groups.find(
          (g) => g.id === bg.id || g.name.trim().toLowerCase() === bg.name.trim().toLowerCase()
        );
        if (!matched) {
          failedCount += bg.expenses.length || 1;
          continue;
        }
        const existingIds = new Set((loadCachedExpenses(uid, matched.id) || []).map((e) => e.id));
        for (const item of bg.expenses) {
          const safeDraft: ExpenseDraft = {
            ...item.draft,
            isCreditCard: false,
            isBusinessCard: false,
            linkedExpenseIds: undefined,
            linkedExpenseRatios: undefined,
          };
          const exists = existingIds.has(item.id);
          compactEnqueueOfflineMutation(uid, {
            id: `mut_${now}_${item.id}`,
            kind: exists ? 'update' : 'create',
            groupId: matched.id,
            expenseId: item.id,
            draft: safeDraft,
            createdAt: now,
            baseRemoteUpdatedAtMs: exists
              ? getCachedExpenseUpdatedAtMs(uid, matched.id, item.id)
              : null,
            expenseName: safeDraft.name,
          });
          existingIds.add(item.id);
          groupExpensesImported += 1;
        }
      }
    }

    const queue = loadOfflineQueue(uid);
    const mergedPersonal = applyOfflineMutationsToExpenses(
      loadCachedExpenses(uid, null) || [],
      queue,
      null,
      uid,
      clockOffsetRef.current
    );
    setPersonalExpenses(mergedPersonal);
    if (!activeGroupId) {
      setExpenses(mergedPersonal);
    } else {
      const mergedActive = applyOfflineMutationsToExpenses(
        loadCachedExpenses(uid, activeGroupId) || [],
        queue,
        activeGroupId,
        uid,
        clockOffsetRef.current
      );
      setExpenses(mergedActive);
    }
    setPendingSyncCount(queue.length);
    setCacheVersion((v) => v + 1);
    showSyncFeedback('Backup salvato in locale: si sincronizzerà appena torni online');

    return {
      personalImported,
      groupsCreated: 0,
      groupExpensesImported,
      preferencesUpdated,
      failedCount,
      offlineQueued: true,
    };
  };

  const handleCreateGroup = async (
    name: string,
    initialMembers: Omit<GroupMember, 'locked' | 'uid'>[]
  ): Promise<string> => {
    if (!user) return '';
    const newId = await createGroup(user, name, initialMembers);
    handleSelectWorkspace(newId);
    return newId;
  };

  const handleUpdateGroup = async (
    groupId: string,
    name: string,
    members: GroupMember[]
  ) => {
    await updateGroup(groupId, name, members);
    const target = groups.find((g) => g.id === groupId);
    if (target) {
      await notifyGroupIfActive(
        'group',
        name,
        `${currentUserDisplayName} ha aggiornato il gruppo «${name}».`,
        target
      );
    }
  };

  const handleDeleteGroup = async (groupId: string) => {
    await deleteGroup(groupId);
    if (activeGroupId === groupId) {
      const remaining = groups.filter((g) => g.id !== groupId);
      if (preferences.hidePersonalWorkspace && remaining.length > 0) {
        handleSelectWorkspace(remaining[0].id);
      } else {
        handleSelectWorkspace(null);
        if (preferences.hidePersonalWorkspace && remaining.length === 0) {
          await handleUpdatePreferences({ ...preferences, hidePersonalWorkspace: false });
        }
      }
    }
  };

  const handleLeaveGroup = async (groupId: string) => {
    if (!user?.email) return;
    await leaveGroup(groupId, user.email, user.uid);
    if (activeGroupId === groupId) {
      const remaining = groups.filter((g) => g.id !== groupId);
      if (preferences.hidePersonalWorkspace && remaining.length > 0) {
        handleSelectWorkspace(remaining[0].id);
      } else {
        handleSelectWorkspace(null);
        if (preferences.hidePersonalWorkspace && remaining.length === 0) {
          await handleUpdatePreferences({ ...preferences, hidePersonalWorkspace: false });
        }
      }
    }
  };

  const handleDeletePersonalWorkspace = async () => {
    if (!user) return { deletedCount: 0, hidden: false };
    const deletedCount = await deleteAllPersonalExpenses(user.uid);
    const shouldHide = groups.length > 0;
    if (shouldHide) {
      await handleUpdatePreferences({ ...preferences, hidePersonalWorkspace: true });
      handleSelectWorkspace(groups[0].id);
    }
    return { deletedCount, hidden: shouldHide };
  };

  const handleRestorePersonalWorkspace = async () => {
    await handleUpdatePreferences({ ...preferences, hidePersonalWorkspace: false });
    handleSelectWorkspace(null);
  };

  const handleCopyPersonalToGroup = async (groupId: string): Promise<number> => {
    if (!user) return 0;
    const count = await copyPersonalExpensesToGroup(user.uid, groupId);
    const target = groups.find((g) => g.id === groupId);
    if (target && count > 0) {
      await notifyGroupIfActive(
        'group',
        target.name,
        `${currentUserDisplayName} ha importato ${count} spese nel gruppo «${target.name}».`,
        target
      );
    }
    return count;
  };

  const handleDismissNotification = async (notification: GroupNotification) => {
    if (!user?.email) return;
    await dismissSingleNotification(notification, user.email);
  };

  const handleDismissAllNotifications = async () => {
    if (user?.email && allNotifications.length > 0) {
      await dismissAllNotifications(allNotifications, user.email);
    }
    if (urgentAlertKeys.length > 0) {
      const next = Array.from(new Set([...dismissedAlertKeys, ...urgentAlertKeys])).slice(-200);
      setDismissedAlertKeys(next);
      try {
        window.localStorage.setItem(DISMISSED_ALERTS_KEY, JSON.stringify(next));
      } catch {
        // Ignore storage errors
      }
    }
  };

  const handleMarkNotificationsRead = async () => {
    if (!user?.email || allNotifications.length === 0) return;
    await markNotificationsRead(allNotifications, user.email);
  };

  const openNewModal = () => {
    setEditingExpense(null);
    setModalOpen(true);
  };

  const openEditModal = (expense: Expense) => {
    setEditingExpense(expense);
    setModalOpen(true);
  };

  if (!authReady && !sessionUser) {
    return (
      <div className="min-h-screen bg-[#F6F7F9] dark:bg-black flex items-center justify-center">
        <EcsyAvatar size="lg" />
      </div>
    );
  }

  if (!sessionUser) {
    const hasOfflineBackup = Boolean(cachedUser);
    return (
      <ErrorBoundary>
        <AuthGate
          hasOfflineCache={hasOfflineBackup}
          cachedEmail={cachedUser?.email || null}
          onOpenOffline={hasOfflineBackup ? () => setOfflineModeOverride(true) : undefined}
        />
      </ErrorBoundary>
    );
  }

  return (
    <ErrorBoundary>
      <div className="ecsy-shell min-h-screen w-full overflow-x-clip bg-[#F6F7F9] dark:bg-black text-[#1F2328] dark:text-[#F1F3F5]">
        <header className="ecsy-header sticky top-0 z-30 bg-[#F6F7F9] dark:bg-black border-b border-[#E8ECF2] dark:border-[#1E242E] pt-safe">
          <div className="max-w-3xl mx-auto px-4 sm:px-6 h-15 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <EcsyAvatar size="sm" />
              <span className="font-display font-bold text-xl tracking-tight shrink-0">
                Ecsy +
              </span>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {groups.length > 0 && (
                <div className="relative flex items-center gap-1.5 shrink-0 max-w-[155px] sm:max-w-[220px]">
                  <Users className="w-3.5 h-3.5 text-[#6E7681] dark:text-[#8E96A4] shrink-0" aria-hidden="true" />
                  <select
                    aria-label="Seleziona spazio spese"
                    value={activeGroup?.id || ''}
                    onChange={(e) => handleSelectWorkspace(e.target.value || null)}
                    className="min-h-[34px] max-w-full truncate pl-2 pr-6 rounded-xl bg-white dark:bg-[#161920] border border-[#E8ECF2] dark:border-[#262C36] text-xs font-semibold text-[#1F2328] dark:text-[#F1F3F5] focus:outline-none"
                  >
                    {!personalHidden && <option value="">Personale</option>}
                    {groups.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {activeTab === 'dashboard' && (
                <button
                  type="button"
                  onClick={() => {
                    playFeedback('tap');
                    setActiveTab('reminders');
                  }}
                  aria-label={alertBadgeCount > 0 ? `Scadenze (${alertBadgeCount})` : 'Scadenze'}
                  title="Scadenze"
                  className="relative w-[34px] h-[34px] rounded-xl bg-white dark:bg-[#161920] border border-[#E8ECF2] dark:border-[#262C36] flex items-center justify-center text-[#1F2328] dark:text-[#F1F3F5] shrink-0 active:scale-[0.95] transition-transform"
                >
                  <Bell className="w-4 h-4" aria-hidden="true" />
                  {alertBadgeCount > 0 && (
                    <span className="absolute -top-1 -right-1 min-w-[16px] h-[16px] px-1 rounded-full bg-[#D65A63] text-white text-[9.5px] font-bold flex items-center justify-center tabular-nums leading-none">
                      {alertBadgeCount}
                    </span>
                  )}
                </button>
              )}
            </div>
          </div>
        </header>

        <main className="max-w-3xl mx-auto px-4 sm:px-6 pt-5 overflow-x-clip">
          {(!isOnline || syncingQueue || pendingSyncCount > 0) && (
            <div className="mb-3 rounded-2xl bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800/60 px-3.5 py-2 flex items-center justify-between gap-2 text-xs font-medium text-amber-800 dark:text-amber-200">
              <div className="flex items-center gap-2 min-w-0">
                {syncingQueue ? (
                  <RefreshCw className="w-3.5 h-3.5 shrink-0 animate-spin" aria-hidden="true" />
                ) : (
                  <WifiOff className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                )}
                <span className="truncate">
                  {syncingQueue
                    ? 'Sincronizzazione modifiche locali in corso…'
                    : !isOnline
                      ? pendingSyncCount > 0
                        ? `Modalità offline · ${pendingSyncCount} ${pendingSyncCount === 1 ? 'modifica da sincronizzare' : 'modifiche da sincronizzare'}`
                        : 'Modalità offline · Dati salvati sul dispositivo'
                      : `${pendingSyncCount} ${pendingSyncCount === 1 ? 'modifica in attesa di sincronizzazione' : 'modifiche in attesa di sincronizzazione'}`}
                </span>
              </div>
              {isOnline && !syncingQueue && pendingSyncCount > 0 && (
                <button
                  type="button"
                  onClick={() => setSyncTrigger((n) => n + 1)}
                  className="shrink-0 px-2.5 py-1 rounded-lg bg-amber-200/70 dark:bg-amber-800/60 hover:bg-amber-300/70 dark:hover:bg-amber-700/60 text-[11px] font-bold transition-colors"
                >
                  Riprova
                </button>
              )}
            </div>
          )}

          {isOnline && !syncingQueue && pendingSyncCount === 0 && syncFeedback && (
            <div className="mb-3 rounded-2xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800/60 px-3.5 py-2 flex items-center gap-2 text-xs font-medium text-emerald-800 dark:text-emerald-200">
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span className="truncate">{syncFeedback}</span>
            </div>
          )}

          {!expensesLoaded ? (
            <div className="space-y-2.5">
              {[0, 1, 2].map((i) => (
                <div
                  key={i}
                  className="h-[68px] rounded-2xl bg-[#E9ECF1] dark:bg-[#161920]"
                />
              ))}
            </div>
          ) : (
            <>
              {activeTab === 'dashboard' && (
                <DashboardView
                  expenses={effectiveExpenses}
                  people={people}
                  preferences={preferences}
                  isGroupWorkspace={Boolean(activeGroup)}
                  lockedPersonId={activeGroupMember?.id || null}
                  lockedPersonName={activeGroupMember?.name || currentUserDisplayName || null}
                  activeGroupName={activeGroup?.name || null}
                  onAddClick={openNewModal}
                  onEditExpense={openEditModal}
                  onMarkPaid={handleMarkPaid}
                  selectedCardPeriod={selectedCardPeriod}
                  onChangeCardPeriod={setSelectedCardPeriod}
                  onQuickUpdateCardAmount={handleQuickUpdateCardAmount}
                  onOpenCreditCards={() => setActiveTab('cards')}
                  onSeedSamples={handleSeedSamples}
                  onToggleHideSalary={handleToggleHideSalary}
                  onOpenPersonalBudget={(openEditor) => {
                    setFocusSalarySection(true);
                    setAutoOpenSalaryEditor(Boolean(openEditor));
                    setActiveTab('charts');
                  }}
                />
              )}
              {activeTab === 'cards' && (
                <CreditCardsView
                  expenses={effectiveExpenses}
                  people={people}
                  activeGroupName={activeGroup?.name || null}
                  defaultReminderDays={preferences.defaultReminderDays}
                  selectedPeriod={selectedCardPeriod}
                  onChangePeriod={setSelectedCardPeriod}
                  onSaveCard={handleSaveExpense}
                  onQuickUpdateCardAmount={handleQuickUpdateCardAmount}
                  onToggleLinkExpense={handleToggleLinkExpense}
                  onDeleteCard={handleDeleteExpense}
                />
              )}
              {activeTab === 'charts' && (
                <ChartsView
                  expenses={effectiveExpenses}
                  people={people}
                  preferences={preferences}
                  isGroupWorkspace={Boolean(activeGroup)}
                  groupName={activeGroup?.name || null}
                  lockedPersonId={activeGroupMember?.id || null}
                  lockedPersonName={activeGroupMember?.name || currentUserDisplayName || null}
                  allBudgetSources={allBudgetSources}
                  onUpdatePreferences={handleUpdatePreferences}
                  onToggleHideSalary={handleToggleHideSalary}
                  focusSalarySection={focusSalarySection}
                  autoOpenSalaryEditor={autoOpenSalaryEditor}
                  onSectionHandled={() => {
                    setFocusSalarySection(false);
                    setAutoOpenSalaryEditor(false);
                  }}
                />
              )}
              {activeTab === 'summary' && (
                <SummaryView expenses={effectiveExpenses} people={people} onEditExpense={openEditModal} />
              )}
              {activeTab === 'reminders' && (
                <RemindersView
                  expenses={effectiveExpenses}
                  notifications={allNotifications}
                  unreadBadgeCount={alertBadgeCount}
                  userEmail={sessionUser.email || ''}
                  onMarkPaid={handleMarkPaid}
                  onDismissNotification={handleDismissNotification}
                  onDismissAllNotifications={handleDismissAllNotifications}
                  onMarkNotificationsRead={handleMarkNotificationsRead}
                  onBack={() => setActiveTab('dashboard')}
                />
              )}
              {activeTab === 'settings' && (
                <SettingsView
                  preferences={preferences}
                  userEmail={sessionUser.email}
                  userId={sessionUser.uid}
                  userDisplayName={currentUserDisplayName}
                  groups={groups}
                  activeGroupId={activeGroup?.id || null}
                  onSelectWorkspace={handleSelectWorkspace}
                  onUpdatePreferences={handleUpdatePreferences}
                  onCreateGroup={handleCreateGroup}
                  onUpdateGroup={handleUpdateGroup}
                  onDeleteGroup={handleDeleteGroup}
                  onLeaveGroup={handleLeaveGroup}
                  onDeletePersonalWorkspace={handleDeletePersonalWorkspace}
                  onRestorePersonalWorkspace={handleRestorePersonalWorkspace}
                  onCopyPersonalToGroup={handleCopyPersonalToGroup}
                  onSignOut={handleSignOut}
                  isOnline={isOnline}
                  offlineCacheSummary={offlineCacheSummary}
                  onRefreshOfflineCache={handleRefreshOfflineCache}
                  onExportLocalBackup={handleExportLocalBackup}
                  onImportLocalBackup={handleImportLocalBackup}
                  onSaveCloudBackup={handleSaveCloudBackup}
                  onListCloudBackups={handleListCloudBackups}
                  onLoadCloudBackupJson={handleLoadCloudBackupJson}
                  onDeleteCloudBackup={handleDeleteCloudBackup}
                />
              )}
            </>
          )}
        </main>

        {/* Bottom bar on portrait mobile & desktop; right-side vertical rail when phone is rotated */}
        <nav
          aria-label="Menu principale"
          className="ecsy-nav bg-white/95 dark:bg-[#0C0E12]/95 backdrop-blur-md border-[#E8ECF2] dark:border-[#1E242E]"
        >
          <div className="ecsy-nav-inner">
            {BASE_NAV_ITEMS.map(({ id, label, Icon }) => {
              const active = activeTab === id || (id === 'dashboard' && activeTab === 'reminders');
              const displayLabel =
                id === 'settings' && currentUserDisplayName
                  ? currentUserDisplayName
                  : label;
              const profileInitial = (
                currentUserDisplayName ||
                sessionUser.email ||
                'U'
              )
                .trim()
                .charAt(0)
                .toUpperCase();
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => {
                    playFeedback('tap');
                    setActiveTab(id);
                  }}
                  className={`relative flex flex-col items-center justify-center gap-1 rounded-xl text-[9.5px] sm:text-[11px] font-semibold transition-colors min-w-0 min-h-[48px] px-0.5 sm:px-1 ${
                    active
                      ? 'text-[#1F2328] dark:text-[#F1F3F5] bg-[#F4F5F8] dark:bg-[#1B1F26]'
                      : 'text-[#878F9A] dark:text-[#7D8590] hover:text-[#1F2328] dark:hover:text-[#F1F3F5]'
                  }`}
                >
                  <div className="relative flex items-center justify-center w-6 h-6">
                    {id === 'settings' ? (
                      sessionUser.photoURL && !profilePhotoError ? (
                        <img
                          src={sessionUser.photoURL}
                          alt={displayLabel}
                          referrerPolicy="no-referrer"
                          onError={() => setProfilePhotoError(true)}
                          className={`w-6 h-6 rounded-full object-cover ${
                            active
                              ? 'ring-2 ring-[#1F2328] dark:ring-[#F1F3F5]'
                              : 'ring-1 ring-[#D0D7E2] dark:ring-[#3A4252]'
                          }`}
                        />
                      ) : (
                        <span
                          aria-hidden="true"
                          className={`w-6 h-6 rounded-full flex items-center justify-center text-[11px] font-display font-bold ${
                            active
                              ? 'bg-[#1F2328] dark:bg-[#F1F3F5] text-white dark:text-[#111317]'
                              : 'bg-[#E8ECF2] dark:bg-[#232833] text-[#1F2328] dark:text-[#F1F3F5]'
                          }`}
                        >
                          {profileInitial}
                        </span>
                      )
                    ) : (
                      <Icon className="w-5 h-5" />
                    )}
                  </div>
                  <span className="truncate max-w-full">{displayLabel}</span>
                </button>
              );
            })}
          </div>
        </nav>

        {undoPaid && (
          <div className="ecsy-toast fixed z-40 flex justify-center pointer-events-none">
            <div className="pointer-events-auto w-full max-w-md bg-[#1F2328] dark:bg-[#F1F3F5] text-white dark:text-[#111317] rounded-2xl px-4 py-3 shadow-lg flex items-center justify-between gap-3">
              <span className="text-xs sm:text-sm font-medium truncate">
                <strong>{undoPaid.name}</strong> segnata pagata
              </span>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  disabled={undoing}
                  onClick={handleUndoMarkPaid}
                  className="min-h-[34px] px-3 rounded-xl bg-white/15 dark:bg-black/10 hover:bg-white/25 dark:hover:bg-black/15 text-xs font-bold inline-flex items-center gap-1.5 transition-colors disabled:opacity-60"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>{undoing ? 'Attendi…' : 'Annulla'}</span>
                </button>
                <button
                  type="button"
                  aria-label="Chiudi avviso"
                  onClick={() => setUndoPaid(null)}
                  className="w-8 h-8 rounded-lg flex items-center justify-center opacity-70 hover:opacity-100"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>
        )}

        <AddExpenseModal
          open={modalOpen}
          editingExpense={editingExpense}
          allExpenses={effectiveExpenses}
          defaultReminderDays={preferences.defaultReminderDays}
          people={people}
          onClose={() => setModalOpen(false)}
          onSave={handleSaveExpense}
          onDelete={handleDeleteExpense}
          onUnmarkPaid={handleUnmarkPaid}
        />
      </div>
    </ErrorBoundary>
  );
}
