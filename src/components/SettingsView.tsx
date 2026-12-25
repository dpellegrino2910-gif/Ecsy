import React, { useEffect, useMemo, useState } from 'react';
import {
  Bell,
  Check,
  Cloud,
  Copy,
  Download,
  HardDrive,
  Lock,
  LogOut,
  Mail,
  Moon,
  Pencil,
  Plus,
  RefreshCw,
  Sun,
  Trash2,
  Upload,
  UserMinus,
  Users,
  Vibrate,
  Volume2,
  VolumeX,
  Wallet,
  X,
} from 'lucide-react';
import { ExpenseGroup, GroupMember, PersonEntry, UserPreferences } from '../types/expense';
import { getPeopleList, PERSON_PALETTE } from '../utils/calculations';
import {
  FeedbackSettings,
  getFeedbackSettings,
  playFeedback,
  saveFeedbackSettings,
} from '../utils/feedback';
import {
  BackupImportOptions,
  BackupImportResult,
  OfflineCacheSummary,
  ParsedBackupPayload,
  parseLocalBackupJson,
} from '../utils/offlineCache';
import { CloudBackupSummary } from '../services/firebase';
import { PWAInstallButton } from './PWAInstallButton';

interface SettingsViewProps {
  preferences: UserPreferences;
  userEmail: string | null;
  userId: string;
  userDisplayName: string;
  groups: ExpenseGroup[];
  activeGroupId: string | null;
  onSelectWorkspace: (groupId: string | null) => void;
  onUpdatePreferences: (prefs: UserPreferences) => Promise<void>;
  onCreateGroup: (
    name: string,
    initialMembers: Omit<GroupMember, 'locked' | 'uid'>[]
  ) => Promise<string>;
  onUpdateGroup: (groupId: string, name: string, members: GroupMember[]) => Promise<void>;
  onDeleteGroup: (groupId: string) => Promise<void>;
  onLeaveGroup: (groupId: string) => Promise<void>;
  onDeletePersonalWorkspace: () => Promise<{ deletedCount: number; hidden: boolean }>;
  onRestorePersonalWorkspace: () => Promise<void>;
  onCopyPersonalToGroup: (groupId: string) => Promise<number>;
  onSignOut: () => Promise<void>;
  isOnline?: boolean;
  offlineCacheSummary?: OfflineCacheSummary;
  onRefreshOfflineCache?: () => Promise<OfflineCacheSummary>;
  onExportLocalBackup?: () => void;
  onImportLocalBackup?: (
    parsed: ParsedBackupPayload,
    options: BackupImportOptions
  ) => Promise<BackupImportResult>;
  onSaveCloudBackup?: () => Promise<CloudBackupSummary>;
  onListCloudBackups?: () => Promise<CloudBackupSummary[]>;
  onLoadCloudBackupJson?: (backupId: string) => Promise<string>;
  onDeleteCloudBackup?: (backupId: string) => Promise<void>;
}

const MAX_PEOPLE = 8;

function nextColor(list: { color: string }[]): string {
  const used = new Set(list.map((p) => p.color));
  const free = PERSON_PALETTE.find((c) => !used.has(c));
  return free || PERSON_PALETTE[list.length % PERSON_PALETTE.length];
}

function nextId(list: { id: string }[]): string {
  const used = new Set(list.map((p) => p.id));
  let idx = list.length + 1;
  while (used.has(`person${idx}`)) idx += 1;
  return `person${idx}`;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  preferences,
  userEmail,
  userId,
  userDisplayName,
  groups,
  activeGroupId,
  onSelectWorkspace,
  onUpdatePreferences,
  onCreateGroup,
  onUpdateGroup,
  onDeleteGroup,
  onLeaveGroup,
  onDeletePersonalWorkspace,
  onRestorePersonalWorkspace,
  onCopyPersonalToGroup,
  onSignOut,
  isOnline = true,
  offlineCacheSummary,
  onRefreshOfflineCache,
  onExportLocalBackup,
  onImportLocalBackup,
  onSaveCloudBackup,
  onListCloudBackups,
  onLoadCloudBackupJson,
  onDeleteCloudBackup,
}) => {
  const [activeSection, setActiveSection] = useState<'dati' | 'impostazioni'>('dati');
  const [feedbackSettings, setFeedbackSettings] = useState<FeedbackSettings>(() =>
    getFeedbackSettings()
  );
  const [notifFeedback, setNotifFeedback] = useState<string | null>(null);
  const [refreshingCache, setRefreshingCache] = useState(false);
  const [cacheSavedLabel, setCacheSavedLabel] = useState<string | null>(null);
  const backupFileInputRef = React.useRef<HTMLInputElement | null>(null);
  const [backupPreview, setBackupPreview] = useState<ParsedBackupPayload | null>(null);
  const [backupImportPrefs, setBackupImportPrefs] = useState(true);
  const [backupImportGroups, setBackupImportGroups] = useState(true);
  const [importingBackup, setImportingBackup] = useState(false);
  const [backupStatus, setBackupStatus] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);
  const [cloudBackups, setCloudBackups] = useState<CloudBackupSummary[]>([]);
  const [loadingCloudBackups, setLoadingCloudBackups] = useState(false);
  const [savingCloudBackup, setSavingCloudBackup] = useState(false);
  const [busyCloudBackupId, setBusyCloudBackupId] = useState<string | null>(null);

  useEffect(() => {
    if (!onListCloudBackups || !isOnline) return;
    let active = true;
    setLoadingCloudBackups(true);
    onListCloudBackups()
      .then((items) => {
        if (active) setCloudBackups(items);
      })
      .catch(() => {
        // Leave list empty if unavailable
      })
      .finally(() => {
        if (active) setLoadingCloudBackups(false);
      });
    return () => {
      active = false;
    };
  }, [onListCloudBackups, isOnline, userId]);
  const savedPeople = useMemo(() => getPeopleList(preferences), [preferences]);
  const [peopleDraft, setPeopleDraft] = useState<PersonEntry[]>(savedPeople);
  const [savingPeople, setSavingPeople] = useState(false);
  const [peopleSaved, setPeopleSaved] = useState(false);

  // Group creation state
  const [creatingGroup, setCreatingGroup] = useState(false);
  const [newGroupName, setNewGroupName] = useState('');
  const [newGroupMemberName, setNewGroupMemberName] = useState(userDisplayName || 'Io');
  const [newGroupInviteEmail, setNewGroupInviteEmail] = useState('');
  const [newGroupInviteName, setNewGroupInviteName] = useState('');
  const [groupBusy, setGroupBusy] = useState(false);
  const [groupMsg, setGroupMsg] = useState<string | null>(null);

  // Group editing state
  const [editingGroupId, setEditingGroupId] = useState<string | null>(null);
  const [editGroupName, setEditGroupName] = useState('');
  const [editMembers, setEditMembers] = useState<GroupMember[]>([]);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [confirmLeaveId, setConfirmLeaveId] = useState<string | null>(null);
  const [confirmDeletePersonal, setConfirmDeletePersonal] = useState(false);

  // Private salary settings state
  const [salaryInput, setSalaryInput] = useState(
    typeof preferences.monthlySalary === 'number' && preferences.monthlySalary > 0
      ? String(preferences.monthlySalary).replace('.', ',')
      : ''
  );
  const [payDayInput, setPayDayInput] = useState(String(preferences.salaryPayDay ?? 27));
  const [thirteenthInput, setThirteenthInput] = useState(
    typeof preferences.thirteenthAmount === 'number' && preferences.thirteenthAmount > 0
      ? String(preferences.thirteenthAmount).replace('.', ',')
      : ''
  );
  const [thirteenthDateInput, setThirteenthDateInput] = useState(
    preferences.thirteenthDate || ''
  );
  const [fourteenthInput, setFourteenthInput] = useState(
    typeof preferences.fourteenthAmount === 'number' && preferences.fourteenthAmount > 0
      ? String(preferences.fourteenthAmount).replace('.', ',')
      : ''
  );
  const [fourteenthDateInput, setFourteenthDateInput] = useState(
    preferences.fourteenthDate || ''
  );
  const [cycleModeInput, setCycleModeInput] = useState<'payday' | 'calendar'>(
    preferences.salaryCycleMode === 'calendar' ? 'calendar' : 'payday'
  );
  const [savingSalary, setSavingSalary] = useState(false);
  const [salarySaved, setSalarySaved] = useState(false);
  const [salaryError, setSalaryError] = useState<string | null>(null);

  const personalHidden = Boolean(preferences.hidePersonalWorkspace) && groups.length > 0;

  useEffect(() => {
    setPeopleDraft(savedPeople);
  }, [savedPeople]);

  useEffect(() => {
    setSalaryInput(
      typeof preferences.monthlySalary === 'number' && preferences.monthlySalary > 0
        ? String(preferences.monthlySalary).replace('.', ',')
        : ''
    );
    setPayDayInput(String(preferences.salaryPayDay ?? 27));
    setThirteenthInput(
      typeof preferences.thirteenthAmount === 'number' && preferences.thirteenthAmount > 0
        ? String(preferences.thirteenthAmount).replace('.', ',')
        : ''
    );
    setThirteenthDateInput(preferences.thirteenthDate || '');
    setFourteenthInput(
      typeof preferences.fourteenthAmount === 'number' && preferences.fourteenthAmount > 0
        ? String(preferences.fourteenthAmount).replace('.', ',')
        : ''
    );
    setFourteenthDateInput(preferences.fourteenthDate || '');
    setCycleModeInput(preferences.salaryCycleMode === 'calendar' ? 'calendar' : 'payday');
  }, [
    preferences.monthlySalary,
    preferences.salaryPayDay,
    preferences.thirteenthAmount,
    preferences.thirteenthDate,
    preferences.fourteenthAmount,
    preferences.fourteenthDate,
    preferences.salaryCycleMode,
  ]);

  const handleSaveSalary = async (e: React.FormEvent) => {
    e.preventDefault();
    setSalaryError(null);
    const trimmed = salaryInput.trim();
    const cleaned = trimmed.replace(/\./g, '').replace(',', '.');
    const parsedSalary = trimmed === '' ? 0 : Number(cleaned);
    if (!Number.isFinite(parsedSalary) || parsedSalary < 0 || parsedSalary > 1_000_000) {
      setSalaryError('Inserisci uno stipendio netto valido (es. 2000).');
      return;
    }
    const parsedDay = Math.round(Number(payDayInput));
    if (!Number.isFinite(parsedDay) || parsedDay < 1 || parsedDay > 31) {
      setSalaryError('Il giorno di accredito deve essere tra 1 e 31.');
      return;
    }

    const raw13 = thirteenthInput.trim();
    let parsed13: number | undefined;
    let parsed13Date: string | undefined;
    if (raw13 !== '') {
      const num13 = Number(raw13.replace(/\./g, '').replace(',', '.'));
      if (!Number.isFinite(num13) || num13 < 0 || num13 > 1_000_000) {
        setSalaryError('Inserisci un importo valido per la 13ª mensilità.');
        return;
      }
      if (num13 > 0) {
        parsed13 = Number(num13.toFixed(2));
        if (!/^\d{4}-\d{2}-\d{2}$/.test(thirteenthDateInput)) {
          setSalaryError('Seleziona la data di accredito della 13ª mensilità.');
          return;
        }
        parsed13Date = thirteenthDateInput;
      }
    }

    const raw14 = fourteenthInput.trim();
    let parsed14: number | undefined;
    let parsed14Date: string | undefined;
    if (raw14 !== '') {
      const num14 = Number(raw14.replace(/\./g, '').replace(',', '.'));
      if (!Number.isFinite(num14) || num14 < 0 || num14 > 1_000_000) {
        setSalaryError('Inserisci un importo valido per la 14ª mensilità.');
        return;
      }
      if (num14 > 0) {
        parsed14 = Number(num14.toFixed(2));
        if (!/^\d{4}-\d{2}-\d{2}$/.test(fourteenthDateInput)) {
          setSalaryError('Seleziona la data di accredito della 14ª mensilità.');
          return;
        }
        parsed14Date = fourteenthDateInput;
      }
    }

    setSavingSalary(true);
    setSalarySaved(false);
    try {
      await onUpdatePreferences({
        ...preferences,
        monthlySalary: Number(parsedSalary.toFixed(2)),
        salaryPayDay: parsedDay,
        thirteenthAmount: parsed13,
        thirteenthDate: parsed13Date,
        fourteenthAmount: parsed14,
        fourteenthDate: parsed14Date,
        salaryCycleMode: cycleModeInput,
      });
      setSalarySaved(true);
      window.setTimeout(() => setSalarySaved(false), 2500);
    } finally {
      setSavingSalary(false);
    }
  };

  const toggleNotifications = async () => {
    setNotifFeedback(null);
    const nextEnabled = !preferences.notificationsEnabled;

    if (nextEnabled && typeof Notification !== 'undefined') {
      if (Notification.permission === 'default') {
        const perm = await Notification.requestPermission();
        if (perm !== 'granted') {
          setNotifFeedback('Permesso notifiche non concesso dal browser.');
          return;
        }
      } else if (Notification.permission === 'denied') {
        setNotifFeedback('Notifiche bloccate nelle impostazioni del browser.');
        return;
      }
    }

    await onUpdatePreferences({ ...preferences, notificationsEnabled: nextEnabled });
  };

  const toggleTheme = async () => {
    await onUpdatePreferences({
      ...preferences,
      theme: preferences.theme === 'dark' ? 'light' : 'dark',
    });
  };

  const handleAddPerson = () => {
    if (peopleDraft.length >= MAX_PEOPLE) return;
    setPeopleDraft((prev) => [
      ...prev,
      { id: nextId(prev), name: `Persona ${prev.length + 1}`, color: nextColor(prev) },
    ]);
  };

  const handleRemovePerson = (id: string) => {
    if (peopleDraft.length <= 1) return;
    setPeopleDraft((prev) => prev.filter((p) => p.id !== id));
  };

  const handleSavePeople = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned: PersonEntry[] = peopleDraft.map((p, idx) => ({
      id: p.id,
      name: p.name.trim().slice(0, 30) || `Persona ${idx + 1}`,
      color: p.color,
    }));
    setSavingPeople(true);
    setPeopleSaved(false);
    try {
      await onUpdatePreferences({
        ...preferences,
        person1Name: cleaned[0]?.name || 'Persona 1',
        person2Name: cleaned[1]?.name || 'Persona 2',
        people: cleaned,
      });
      setPeopleDraft(cleaned);
      setPeopleSaved(true);
      window.setTimeout(() => setPeopleSaved(false), 2500);
    } finally {
      setSavingPeople(false);
    }
  };

  const flashGroupMsg = (msg: string) => {
    setGroupMsg(msg);
    window.setTimeout(() => setGroupMsg(null), 3500);
  };

  const handleCreateGroupSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = newGroupName.trim();
    if (!cleanName || !userEmail) return;

    const initialMembers: Omit<GroupMember, 'locked' | 'uid'>[] = [
      {
        id: 'person1',
        name: newGroupMemberName.trim().slice(0, 30) || userDisplayName || 'Io',
        color: PERSON_PALETTE[0],
        email: userEmail.toLowerCase(),
      },
    ];

    const invitedEmail = newGroupInviteEmail.trim().toLowerCase();
    if (invitedEmail && invitedEmail.includes('@') && invitedEmail !== userEmail.toLowerCase()) {
      initialMembers.push({
        id: 'person2',
        name: newGroupInviteName.trim().slice(0, 30) || invitedEmail.split('@')[0],
        color: PERSON_PALETTE[1],
        email: invitedEmail,
      });
    }

    setGroupBusy(true);
    try {
      await onCreateGroup(cleanName, initialMembers);
      setCreatingGroup(false);
      setNewGroupName('');
      setNewGroupInviteEmail('');
      setNewGroupInviteName('');
      flashGroupMsg(`Gruppo «${cleanName}» creato.`);
    } finally {
      setGroupBusy(false);
    }
  };

  const startEditGroup = (group: ExpenseGroup) => {
    setEditingGroupId(group.id);
    setEditGroupName(group.name);
    setEditMembers(group.members.map((m) => ({ ...m })));
    setConfirmDeleteId(null);
    setConfirmLeaveId(null);
  };

  const handleAddEditMember = () => {
    if (editMembers.length >= MAX_PEOPLE) return;
    setEditMembers((prev) => [
      ...prev,
      {
        id: nextId(prev),
        name: `Persona ${prev.length + 1}`,
        color: nextColor(prev),
        email: null,
        locked: false,
        uid: null,
      },
    ]);
  };

  const handleSaveEditGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingGroupId || !editGroupName.trim()) return;
    setGroupBusy(true);
    try {
      const cleanedMembers: GroupMember[] = editMembers.map((m, idx) => {
        const cleanEmail = m.email && m.email.trim().includes('@')
          ? m.email.trim().toLowerCase()
          : null;
        return {
          ...m,
          name: m.locked ? m.name : m.name.trim().slice(0, 30) || `Persona ${idx + 1}`,
          email: cleanEmail,
          locked: Boolean(cleanEmail) || m.locked,
        };
      });
      await onUpdateGroup(editingGroupId, editGroupName.trim(), cleanedMembers);
      setEditingGroupId(null);
      flashGroupMsg('Gruppo aggiornato.');
    } finally {
      setGroupBusy(false);
    }
  };

  const handleDeleteGroupConfirm = async (groupId: string) => {
    setGroupBusy(true);
    try {
      await onDeleteGroup(groupId);
      setConfirmDeleteId(null);
      if (editingGroupId === groupId) setEditingGroupId(null);
      flashGroupMsg('Gruppo eliminato.');
    } finally {
      setGroupBusy(false);
    }
  };

  const handleLeaveGroupConfirm = async (groupId: string) => {
    setGroupBusy(true);
    try {
      await onLeaveGroup(groupId);
      setConfirmLeaveId(null);
      flashGroupMsg('Sei uscito dal gruppo.');
    } finally {
      setGroupBusy(false);
    }
  };

  const handleCopyPersonal = async (groupId: string) => {
    setGroupBusy(true);
    try {
      const count = await onCopyPersonalToGroup(groupId);
      flashGroupMsg(
        count > 0
          ? `${count} spese personali copiate nel gruppo.`
          : 'Nessuna spesa personale da copiare.'
      );
    } finally {
      setGroupBusy(false);
    }
  };

  const handleDeletePersonalConfirm = async () => {
    setGroupBusy(true);
    try {
      const res = await onDeletePersonalWorkspace();
      setConfirmDeletePersonal(false);
      if (res.hidden) {
        flashGroupMsg(
          res.deletedCount > 0
            ? `Spazio Personale eliminato (${res.deletedCount} spese rimosse).`
            : 'Spazio Personale eliminato.'
        );
      } else {
        flashGroupMsg(
          res.deletedCount > 0
            ? `Eliminate ${res.deletedCount} spese personali. Crea un gruppo condiviso per nascondere Personale.`
            : 'Nessuna spesa personale da eliminare. Crea un gruppo condiviso per nascondere Personale.'
        );
      }
    } finally {
      setGroupBusy(false);
    }
  };

  const handleRestorePersonal = async () => {
    setGroupBusy(true);
    try {
      await onRestorePersonalWorkspace();
      flashGroupMsg('Spazio Personale ripristinato.');
    } finally {
      setGroupBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* User header & menu between Dati and Impostazioni */}
      <div className="bg-white dark:bg-[#14171D] rounded-3xl p-4 sm:p-5 border border-[#E8ECF2] dark:border-[#222732] space-y-3.5">
        <div className="min-w-0">
          <h2 className="font-display font-bold text-lg text-[#1F2328] dark:text-[#F1F3F5] truncate">
            {userDisplayName || 'Profilo'}
          </h2>
          {userEmail && (
            <p className="text-xs text-[#6E7681] dark:text-[#9AA3AF] truncate mt-0.5">
              {userEmail}
            </p>
          )}
        </div>

        <div className="grid grid-cols-2 gap-1.5 bg-[#F4F5F8] dark:bg-[#1E222B] p-1 rounded-2xl">
          <button
            type="button"
            onClick={() => setActiveSection('dati')}
            className={`min-h-[38px] px-3 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap ${
              activeSection === 'dati'
                ? 'bg-white dark:bg-[#2B313E] text-[#1F2328] dark:text-[#F1F3F5] shadow-xs'
                : 'text-[#6E7681] dark:text-[#9AA3AF] hover:text-[#1F2328] dark:hover:text-[#F1F3F5]'
            }`}
          >
            Dati da inserire
          </button>
          <button
            type="button"
            onClick={() => setActiveSection('impostazioni')}
            className={`min-h-[38px] px-3 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap ${
              activeSection === 'impostazioni'
                ? 'bg-white dark:bg-[#2B313E] text-[#1F2328] dark:text-[#F1F3F5] shadow-xs'
                : 'text-[#6E7681] dark:text-[#9AA3AF] hover:text-[#1F2328] dark:hover:text-[#F1F3F5]'
            }`}
          >
            Impostazioni
          </button>
        </div>
      </div>

      {/* Shared Groups */}
      {activeSection === 'dati' && (
      <div className="bg-white dark:bg-[#14171D] rounded-3xl p-5 border border-[#E8ECF2] dark:border-[#222732] space-y-4">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h3 className="font-display font-bold text-base text-[#1F2328] dark:text-[#F1F3F5] flex items-center gap-2">
              <Users className="w-4 h-4 text-[#3B82C4]" />
              <span>Gruppi condivisi</span>
            </h3>
            <p className="text-xs text-[#6E7681] dark:text-[#9AA3AF] mt-0.5">
              Collega più account Google per vedere, aggiungere o rimuovere le spese insieme.
            </p>
          </div>
          {!creatingGroup && (
            <button
              type="button"
              onClick={() => {
                setNewGroupMemberName(userDisplayName || 'Io');
                setCreatingGroup(true);
              }}
              className="min-h-[34px] px-3 rounded-xl bg-[#1F2328] dark:bg-[#F1F3F5] text-white dark:text-[#111317] text-xs font-semibold inline-flex items-center gap-1 shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Nuovo</span>
            </button>
          )}
        </div>

        {groupMsg && (
          <div className="rounded-xl bg-[#F2F8F4] dark:bg-[#192820] px-3 py-2 text-xs font-medium text-[#3D9A6B] dark:text-[#6EC296]">
            {groupMsg}
          </div>
        )}

        {/* Workspace quick selector */}
        <div className="flex flex-wrap items-center gap-1.5">
          {!personalHidden && (
            <button
              type="button"
              onClick={() => onSelectWorkspace(null)}
              className={`min-h-[34px] px-3 rounded-xl text-xs font-semibold transition-colors ${
                !activeGroupId
                  ? 'bg-[#1F2328] dark:bg-[#F1F3F5] text-white dark:text-[#111317]'
                  : 'bg-[#F4F5F8] dark:bg-[#1E222B] text-[#6E7681] dark:text-[#9AA3AF]'
              }`}
            >
              Personale
            </button>
          )}
          {groups.map((g) => (
            <button
              key={g.id}
              type="button"
              onClick={() => onSelectWorkspace(g.id)}
              className={`min-h-[34px] px-3 rounded-xl text-xs font-semibold transition-colors truncate max-w-[180px] ${
                activeGroupId === g.id
                  ? 'bg-[#3B82C4] text-white'
                  : 'bg-[#F4F5F8] dark:bg-[#1E222B] text-[#6E7681] dark:text-[#9AA3AF]'
              }`}
            >
              {g.name}
            </button>
          ))}
        </div>

        {/* Personal group card with delete option */}
        {!personalHidden ? (
          <div className="rounded-2xl bg-[#F6F7F9] dark:bg-[#1A1E26] p-3.5 border border-[#E8ECF2] dark:border-[#262C38] space-y-2.5">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="font-display font-bold text-sm text-[#1F2328] dark:text-[#F1F3F5]">
                  Personale
                </div>
                <p className="text-[11px] text-[#6E7681] dark:text-[#9AA3AF] mt-0.5">
                  Spazio privato · {savedPeople.length}{' '}
                  {savedPeople.length === 1 ? 'persona' : 'persone'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setConfirmDeletePersonal((prev) => !prev)}
                aria-label="Elimina gruppo Personale"
                className="w-8 h-8 rounded-xl bg-[#FDECEC] dark:bg-[#3A2225] text-[#D65A63] flex items-center justify-center shrink-0"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>

            {confirmDeletePersonal && (
              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#E8ECF2] dark:border-[#262C38]">
                <span className="text-[11px] font-medium text-[#D65A63]">
                  {groups.length > 0
                    ? 'Eliminare Personale e tutte le sue spese?'
                    : 'Eliminare tutte le spese personali? (Per nasconderlo crea prima un gruppo)'}
                </span>
                <div className="flex items-center gap-1.5 shrink-0 ml-auto">
                  <button
                    type="button"
                    onClick={() => setConfirmDeletePersonal(false)}
                    className="min-h-[30px] px-2.5 rounded-lg bg-white dark:bg-[#232833] text-[11px] font-semibold"
                  >
                    Annulla
                  </button>
                  <button
                    type="button"
                    disabled={groupBusy}
                    onClick={handleDeletePersonalConfirm}
                    className="min-h-[30px] px-2.5 rounded-lg bg-[#D65A63] text-white text-[11px] font-semibold disabled:opacity-50"
                  >
                    Elimina
                  </button>
                </div>
              </div>
            )}
          </div>
        ) : (
          <button
            type="button"
            disabled={groupBusy}
            onClick={handleRestorePersonal}
            className="text-xs font-semibold text-[#3B82C4] dark:text-[#74B3E8] inline-flex items-center gap-1 hover:underline disabled:opacity-50"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Ripristina spazio Personale</span>
          </button>
        )}

        {/* Create new group form */}
        {creatingGroup && (
          <form
            onSubmit={handleCreateGroupSubmit}
            className="rounded-2xl bg-[#F6F7F9] dark:bg-[#1A1E26] p-4 space-y-3 border border-[#E8ECF2] dark:border-[#262C38]"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-[#1F2328] dark:text-[#F1F3F5]">
                Crea gruppo condiviso
              </span>
              <button
                type="button"
                aria-label="Chiudi creazione gruppo"
                onClick={() => setCreatingGroup(false)}
                className="w-7 h-7 rounded-lg flex items-center justify-center text-[#6E7681]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <input
              type="text"
              required
              maxLength={60}
              value={newGroupName}
              onChange={(e) => setNewGroupName(e.target.value)}
              placeholder="Nome gruppo (es. Casa, Famiglia)"
              className="w-full min-h-[42px] px-3.5 rounded-xl bg-white dark:bg-[#111419] border border-[#E8ECF2] dark:border-[#2A303D] text-sm text-[#1F2328] dark:text-[#F1F3F5] focus:outline-none"
            />

            <div className="space-y-1">
              <label className="text-[11px] font-medium text-[#6E7681] dark:text-[#9AA3AF]">
                Il tuo nome (verrà bloccato sulla tua mail {userEmail})
              </label>
              <input
                type="text"
                required
                maxLength={30}
                value={newGroupMemberName}
                onChange={(e) => setNewGroupMemberName(e.target.value)}
                placeholder="Il tuo nome"
                className="w-full min-h-[40px] px-3 rounded-xl bg-white dark:bg-[#111419] border border-[#E8ECF2] dark:border-[#2A303D] text-sm text-[#1F2328] dark:text-[#F1F3F5] focus:outline-none"
              />
            </div>

            <div className="pt-2 border-t border-[#E8ECF2] dark:border-[#262C38] space-y-2">
              <span className="text-[11px] font-medium text-[#6E7681] dark:text-[#9AA3AF] block">
                Invita subito un’altra persona (facoltativo)
              </span>
              <input
                type="text"
                maxLength={30}
                value={newGroupInviteName}
                onChange={(e) => setNewGroupInviteName(e.target.value)}
                placeholder="Nome persona (es. Giulia)"
                className="w-full min-h-[40px] px-3 rounded-xl bg-white dark:bg-[#111419] border border-[#E8ECF2] dark:border-[#2A303D] text-sm text-[#1F2328] dark:text-[#F1F3F5] focus:outline-none"
              />
              <input
                type="email"
                maxLength={120}
                value={newGroupInviteEmail}
                onChange={(e) => setNewGroupInviteEmail(e.target.value)}
                placeholder="Email Google (es. nome@gmail.com)"
                className="w-full min-h-[40px] px-3 rounded-xl bg-white dark:bg-[#111419] border border-[#E8ECF2] dark:border-[#2A303D] text-sm text-[#1F2328] dark:text-[#F1F3F5] focus:outline-none"
              />
            </div>

            <p className="text-[11px] text-[#878F9A] dark:text-[#7D8590] flex items-center gap-1.5">
              <Lock className="w-3 h-3 shrink-0" />
              Una volta associato il nome alla mail non sarà più modificabile.
            </p>

            <button
              type="submit"
              disabled={groupBusy || !newGroupName.trim()}
              className="w-full min-h-[42px] rounded-xl bg-[#1F2328] dark:bg-[#F1F3F5] text-white dark:text-[#111317] text-xs font-semibold disabled:opacity-50"
            >
              {groupBusy ? 'Creazione…' : 'Crea gruppo'}
            </button>
          </form>
        )}

        {/* List of existing groups */}
        {groups.length > 0 && (
          <div className="space-y-3 pt-1">
            {groups.map((group) => {
              const isOwner = group.ownerId === userId;
              const isEditing = editingGroupId === group.id;

              if (isEditing) {
                return (
                  <form
                    key={group.id}
                    onSubmit={handleSaveEditGroup}
                    className="rounded-2xl bg-[#F6F7F9] dark:bg-[#1A1E26] p-4 space-y-3 border border-[#3B82C4]/40"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-[#1F2328] dark:text-[#F1F3F5]">
                        Modifica gruppo
                      </span>
                      <button
                        type="button"
                        aria-label="Annulla modifica gruppo"
                        onClick={() => setEditingGroupId(null)}
                        className="w-7 h-7 rounded-lg flex items-center justify-center text-[#6E7681]"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>

                    <input
                      type="text"
                      required
                      maxLength={60}
                      value={editGroupName}
                      onChange={(e) => setEditGroupName(e.target.value)}
                      placeholder="Nome gruppo"
                      className="w-full min-h-[40px] px-3 rounded-xl bg-white dark:bg-[#111419] border border-[#E8ECF2] dark:border-[#2A303D] text-sm font-semibold text-[#1F2328] dark:text-[#F1F3F5] focus:outline-none"
                    />

                    <div className="space-y-2.5">
                      {editMembers.map((member, idx) => {
                        const isLocked = member.locked;
                        const canRemove = editMembers.length > 1 && member.email !== userEmail?.toLowerCase();
                        return (
                          <div
                            key={member.id}
                            className="rounded-xl bg-white dark:bg-[#111419] p-2.5 border border-[#E8ECF2] dark:border-[#262C38] space-y-2"
                          >
                            <div className="flex items-center gap-2">
                              <span
                                style={{ backgroundColor: member.color }}
                                className="w-2.5 h-2.5 rounded-full shrink-0"
                              />
                              <input
                                type="text"
                                maxLength={30}
                                disabled={isLocked}
                                value={member.name}
                                onChange={(e) =>
                                  setEditMembers((prev) =>
                                    prev.map((m) =>
                                      m.id === member.id ? { ...m, name: e.target.value } : m
                                    )
                                  )
                                }
                                placeholder={`Persona ${idx + 1}`}
                                className="flex-1 min-w-0 min-h-[36px] px-2.5 rounded-lg bg-[#F4F5F8] dark:bg-[#1E222B] text-xs font-medium text-[#1F2328] dark:text-[#F1F3F5] disabled:opacity-65 disabled:cursor-not-allowed focus:outline-none"
                              />
                              {isLocked && (
                                <span
                                  title="Nome bloccato: associato alla mail"
                                  className="w-7 h-7 rounded-lg bg-[#ECEFF4] dark:bg-[#232833] text-[#6E7681] flex items-center justify-center shrink-0"
                                >
                                  <Lock className="w-3.5 h-3.5" />
                                </span>
                              )}
                              {canRemove && (
                                <button
                                  type="button"
                                  aria-label={`Rimuovi ${member.name}`}
                                  onClick={() =>
                                    setEditMembers((prev) => prev.filter((m) => m.id !== member.id))
                                  }
                                  className="w-7 h-7 rounded-lg bg-[#FDECEC] dark:bg-[#3A2225] text-[#D65A63] flex items-center justify-center shrink-0"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>

                            <div className="flex items-center gap-2">
                              <Mail className="w-3.5 h-3.5 text-[#878F9A] shrink-0" />
                              {isLocked ? (
                                <span className="text-[11px] text-[#6E7681] dark:text-[#9AA3AF] truncate">
                                  {member.email} · nome bloccato
                                </span>
                              ) : (
                                <input
                                  type="email"
                                  maxLength={120}
                                  value={member.email || ''}
                                  onChange={(e) =>
                                    setEditMembers((prev) =>
                                      prev.map((m) =>
                                        m.id === member.id
                                          ? { ...m, email: e.target.value || null }
                                          : m
                                      )
                                    )
                                  }
                                  placeholder="Associa email Google (bloccherà il nome)"
                                  className="flex-1 min-w-0 min-h-[34px] px-2.5 rounded-lg bg-[#F4F5F8] dark:bg-[#1E222B] text-[12px] text-[#1F2328] dark:text-[#F1F3F5] focus:outline-none"
                                />
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={editMembers.length >= MAX_PEOPLE}
                        onClick={handleAddEditMember}
                        className="min-h-[36px] px-3 rounded-xl bg-white dark:bg-[#232833] text-xs font-semibold text-[#1F2328] dark:text-[#F1F3F5] inline-flex items-center gap-1 disabled:opacity-40"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Persona</span>
                      </button>

                      <button
                        type="submit"
                        disabled={groupBusy}
                        className="min-h-[36px] px-4 rounded-xl bg-[#1F2328] dark:bg-[#F1F3F5] text-white dark:text-[#111317] text-xs font-semibold inline-flex items-center gap-1.5 ml-auto disabled:opacity-50"
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>{groupBusy ? 'Salvo…' : 'Salva gruppo'}</span>
                      </button>
                    </div>
                  </form>
                );
              }

              return (
                <div
                  key={group.id}
                  className="rounded-2xl bg-[#F6F7F9] dark:bg-[#1A1E26] p-3.5 border border-[#E8ECF2] dark:border-[#262C38] space-y-2.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-display font-bold text-sm text-[#1F2328] dark:text-[#F1F3F5] truncate">
                        {group.name}
                      </div>
                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 mt-1">
                        {group.members.map((m) => (
                          <span
                            key={m.id}
                            className="inline-flex items-center gap-1 text-[11px] text-[#6E7681] dark:text-[#9AA3AF]"
                          >
                            <span
                              style={{ backgroundColor: m.color }}
                              className="w-2 h-2 rounded-full shrink-0"
                            />
                            <span className="font-medium text-[#1F2328] dark:text-[#CBD2DC]">
                              {m.name}
                            </span>
                            {m.locked && (
                              <Lock className="w-2.5 h-2.5 opacity-70" aria-label="Nome bloccato" />
                            )}
                          </span>
                        ))}
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => startEditGroup(group)}
                        aria-label={`Modifica gruppo ${group.name}`}
                        className="w-8 h-8 rounded-xl bg-white dark:bg-[#232833] text-[#1F2328] dark:text-[#F1F3F5] flex items-center justify-center"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>

                      {isOwner ? (
                        <button
                          type="button"
                          onClick={() =>
                            setConfirmDeleteId((prev) => (prev === group.id ? null : group.id))
                          }
                          aria-label={`Elimina gruppo ${group.name}`}
                          className="w-8 h-8 rounded-xl bg-[#FDECEC] dark:bg-[#3A2225] text-[#D65A63] flex items-center justify-center"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() =>
                            setConfirmLeaveId((prev) => (prev === group.id ? null : group.id))
                          }
                          aria-label={`Esci dal gruppo ${group.name}`}
                          className="w-8 h-8 rounded-xl bg-[#FDECEC] dark:bg-[#3A2225] text-[#D65A63] flex items-center justify-center"
                        >
                          <UserMinus className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Inline delete confirmation */}
                  {confirmDeleteId === group.id && (
                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#E8ECF2] dark:border-[#262C38]">
                      <span className="text-[11px] font-medium text-[#D65A63]">
                        Eliminare gruppo e tutte le sue spese?
                      </span>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="min-h-[30px] px-2.5 rounded-lg bg-white dark:bg-[#232833] text-[11px] font-semibold"
                        >
                          Annulla
                        </button>
                        <button
                          type="button"
                          disabled={groupBusy}
                          onClick={() => handleDeleteGroupConfirm(group.id)}
                          className="min-h-[30px] px-2.5 rounded-lg bg-[#D65A63] text-white text-[11px] font-semibold"
                        >
                          Elimina
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Inline leave confirmation */}
                  {confirmLeaveId === group.id && (
                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#E8ECF2] dark:border-[#262C38]">
                      <span className="text-[11px] font-medium text-[#D65A63]">
                        Uscire da questo gruppo?
                      </span>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => setConfirmLeaveId(null)}
                          className="min-h-[30px] px-2.5 rounded-lg bg-white dark:bg-[#232833] text-[11px] font-semibold"
                        >
                          Annulla
                        </button>
                        <button
                          type="button"
                          disabled={groupBusy}
                          onClick={() => handleLeaveGroupConfirm(group.id)}
                          className="min-h-[30px] px-2.5 rounded-lg bg-[#D65A63] text-white text-[11px] font-semibold"
                        >
                          Esci
                        </button>
                      </div>
                    </div>
                  )}

                  <button
                    type="button"
                    disabled={groupBusy}
                    onClick={() => handleCopyPersonal(group.id)}
                    className="text-[11px] font-semibold text-[#3B82C4] dark:text-[#74B3E8] inline-flex items-center gap-1.5 hover:underline disabled:opacity-50"
                  >
                    <Copy className="w-3 h-3" />
                    <span>Importa spese personali nel gruppo</span>
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>
      )}

      {/* Private Salary & Payday Configuration */}
      {activeSection === 'dati' && (
      <form
        onSubmit={handleSaveSalary}
        className="bg-white dark:bg-[#14171D] rounded-3xl p-5 border border-[#E8ECF2] dark:border-[#222732] space-y-3.5"
      >
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h3 className="font-display font-bold text-base text-[#1F2328] dark:text-[#F1F3F5] flex items-center gap-2">
              <Wallet className="w-4 h-4 text-[#3D9A6B] dark:text-[#6EC296] shrink-0" />
              <span>Stipendio e budget privato</span>
            </h3>
            <p className="text-xs text-[#6E7681] dark:text-[#9AA3AF] mt-0.5 flex items-center gap-1">
              <Lock className="w-3 h-3 shrink-0" aria-hidden="true" />
              <span>Privato: solo il tuo account può vederlo, mai condiviso nel gruppo.</span>
            </p>
          </div>
          {salarySaved && (
            <span className="text-xs font-semibold text-[#3D9A6B] dark:text-[#6EC296] shrink-0">
              Salvato
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="block space-y-1">
            <span className="text-xs font-medium text-[#6E7681] dark:text-[#9AA3AF]">
              Stipendio netto mensile (€)
            </span>
            <input
              type="text"
              inputMode="decimal"
              value={salaryInput}
              onChange={(e) => setSalaryInput(e.target.value)}
              placeholder="es. 2000"
              className="w-full min-h-[42px] px-3.5 rounded-xl bg-[#F4F5F8] dark:bg-[#1E222B] text-sm font-semibold tabular-nums text-[#1F2328] dark:text-[#F1F3F5] focus:outline-none focus:ring-2 focus:ring-[#3D9A6B]/40"
            />
          </label>

          <label className="block space-y-1">
            <span className="text-xs font-medium text-[#6E7681] dark:text-[#9AA3AF]">
              Giorno di accredito (1–31)
            </span>
            <input
              type="number"
              min={1}
              max={31}
              value={payDayInput}
              onChange={(e) => setPayDayInput(e.target.value)}
              className="w-full min-h-[42px] px-3.5 rounded-xl bg-[#F4F5F8] dark:bg-[#1E222B] text-sm font-semibold tabular-nums text-[#1F2328] dark:text-[#F1F3F5] focus:outline-none focus:ring-2 focus:ring-[#3D9A6B]/40"
            />
          </label>

          <label className="block space-y-1">
            <span className="text-xs font-medium text-[#6E7681] dark:text-[#9AA3AF]">
              13ª mensilità netta (€, facoltativo)
            </span>
            <input
              type="text"
              inputMode="decimal"
              value={thirteenthInput}
              onChange={(e) => setThirteenthInput(e.target.value)}
              placeholder="es. 1890"
              className="w-full min-h-[42px] px-3.5 rounded-xl bg-[#F4F5F8] dark:bg-[#1E222B] text-sm font-semibold tabular-nums text-[#1F2328] dark:text-[#F1F3F5] focus:outline-none focus:ring-2 focus:ring-[#3D9A6B]/40"
            />
          </label>

          <label className="block space-y-1">
            <span className="text-xs font-medium text-[#6E7681] dark:text-[#9AA3AF]">
              Data accredito 13ª (facoltativo)
            </span>
            <input
              type="date"
              value={thirteenthDateInput}
              onChange={(e) => setThirteenthDateInput(e.target.value)}
              className="w-full min-h-[42px] px-3.5 rounded-xl bg-[#F4F5F8] dark:bg-[#1E222B] text-sm font-semibold tabular-nums text-[#1F2328] dark:text-[#F1F3F5] focus:outline-none focus:ring-2 focus:ring-[#3D9A6B]/40"
            />
          </label>

          <label className="block space-y-1">
            <span className="text-xs font-medium text-[#6E7681] dark:text-[#9AA3AF]">
              14ª mensilità netta (€, facoltativo)
            </span>
            <input
              type="text"
              inputMode="decimal"
              value={fourteenthInput}
              onChange={(e) => setFourteenthInput(e.target.value)}
              placeholder="es. 1890"
              className="w-full min-h-[42px] px-3.5 rounded-xl bg-[#F4F5F8] dark:bg-[#1E222B] text-sm font-semibold tabular-nums text-[#1F2328] dark:text-[#F1F3F5] focus:outline-none focus:ring-2 focus:ring-[#3D9A6B]/40"
            />
          </label>

          <label className="block space-y-1">
            <span className="text-xs font-medium text-[#6E7681] dark:text-[#9AA3AF]">
              Data accredito 14ª (facoltativo)
            </span>
            <input
              type="date"
              value={fourteenthDateInput}
              onChange={(e) => setFourteenthDateInput(e.target.value)}
              className="w-full min-h-[42px] px-3.5 rounded-xl bg-[#F4F5F8] dark:bg-[#1E222B] text-sm font-semibold tabular-nums text-[#1F2328] dark:text-[#F1F3F5] focus:outline-none focus:ring-2 focus:ring-[#3D9A6B]/40"
            />
          </label>
          <label className="block space-y-1 sm:col-span-2">
            <span className="text-xs font-medium text-[#6E7681] dark:text-[#9AA3AF]">
              Ciclo di calcolo
            </span>
            <select
              value={cycleModeInput}
              onChange={(e) =>
                setCycleModeInput(e.target.value === 'calendar' ? 'calendar' : 'payday')
              }
              className="w-full min-h-[42px] px-3.5 rounded-xl bg-[#F4F5F8] dark:bg-[#1E222B] text-sm font-semibold text-[#1F2328] dark:text-[#F1F3F5] focus:outline-none focus:ring-2 focus:ring-[#3D9A6B]/40"
            >
              <option value="payday">Da stipendio a stipendio (es. 20 Dic – 26 Gen)</option>
              <option value="calendar">Mensile di calendario (1–31)</option>
            </select>
          </label>
        </div>

        <p className="text-[11px] text-[#6E7681] dark:text-[#9AA3AF]">
          Se il giorno di accredito o della 13ª cade di sabato, domenica o festivo, viene anticipato all’ultimo giorno lavorativo utile (es. dom 27 → ven 25). Se la 13ª è a dicembre, lo stipendio di dicembre coincide con la data della 13ª.
        </p>

        {salaryError && (
          <p className="text-xs font-medium text-[#D65A63]">{salaryError}</p>
        )}

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={savingSalary}
            className="min-h-[40px] px-4 rounded-xl bg-[#1F2328] dark:bg-[#F1F3F5] text-white dark:text-[#111317] text-xs font-semibold disabled:opacity-50"
          >
            {savingSalary ? 'Salvataggio…' : 'Salva stipendio'}
          </button>
        </div>
      </form>
      )}

      {/* App Preferences */}
      {activeSection === 'impostazioni' && (
      <div className="bg-white dark:bg-[#14171D] rounded-3xl p-5 border border-[#E8ECF2] dark:border-[#222732] space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h3 className="font-display font-bold text-base text-[#1F2328] dark:text-[#F1F3F5]">
              Notifiche scadenze e gruppo
            </h3>
            <p className="text-xs text-[#6E7681] dark:text-[#9AA3AF] mt-0.5">
              Avvisi automatici sul dispositivo per scadenze e modifiche condivise.
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={preferences.notificationsEnabled}
            aria-label="Attiva notifiche scadenze"
            onClick={toggleNotifications}
            className={`relative w-12 h-7 rounded-full transition-colors shrink-0 ${
              preferences.notificationsEnabled ? 'bg-[#4E9A74]' : 'bg-[#CBD2DC] dark:bg-[#404958]'
            }`}
          >
            <span
              className={`absolute top-1 left-1 w-5 h-5 rounded-full bg-white shadow transition-transform ${
                preferences.notificationsEnabled ? 'translate-x-5' : 'translate-x-0'
              }`}
            />
          </button>
        </div>

        {notifFeedback && (
          <p className="text-xs text-[#D65A63] font-medium">{notifFeedback}</p>
        )}

        <div className="flex items-center justify-between gap-3 pt-3 border-t border-[#ECEFF4] dark:border-[#222732]">
          <span className="text-sm text-[#1F2328] dark:text-[#F1F3F5] font-medium">
            Preavviso predefinito
          </span>
          <select
            value={preferences.defaultReminderDays}
            onChange={(e) =>
              onUpdatePreferences({
                ...preferences,
                defaultReminderDays: Number(e.target.value),
              })
            }
            className="min-h-[40px] px-3 rounded-xl bg-[#F4F5F8] dark:bg-[#1E222B] text-sm font-medium text-[#1F2328] dark:text-[#F1F3F5]"
          >
            <option value={1}>1 giorno prima</option>
            <option value={3}>3 giorni prima</option>
            <option value={5}>5 giorni prima</option>
            <option value={7}>7 giorni prima</option>
            <option value={14}>14 giorni prima</option>
          </select>
        </div>

        <div className="flex items-center justify-between gap-3 pt-3 border-t border-[#ECEFF4] dark:border-[#222732]">
          <span className="text-sm text-[#1F2328] dark:text-[#F1F3F5] font-medium">
            Aspetto app
          </span>
          <button
            type="button"
            onClick={toggleTheme}
            className="min-h-[40px] px-3.5 rounded-xl bg-[#F4F5F8] dark:bg-[#1E222B] text-sm font-medium text-[#1F2328] dark:text-[#F1F3F5] inline-flex items-center gap-2"
          >
            {preferences.theme === 'dark' ? (
              <>
                <Sun className="w-4 h-4 text-[#E58A54]" />
                <span>Chiaro</span>
              </>
            ) : (
              <>
                <Moon className="w-4 h-4 text-[#5A98C4]" />
                <span>Scuro</span>
              </>
            )}
          </button>
        </div>

        <div className="pt-3 border-t border-[#ECEFF4] dark:border-[#222732] space-y-3.5">
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0 flex items-center gap-2.5">
              {feedbackSettings.soundEnabled ? (
                <Volume2 className="w-4 h-4 text-[#4E9A74] shrink-0" aria-hidden="true" />
              ) : (
                <VolumeX className="w-4 h-4 text-[#878F9A] shrink-0" aria-hidden="true" />
              )}
              <div className="min-w-0">
                <div className="text-sm text-[#1F2328] dark:text-[#F1F3F5] font-medium">
                  Suoni tasti e pagamenti
                </div>
                <div className="text-[11px] text-[#6E7681] dark:text-[#9AA3AF]">
                  Tono leggero al tocco e conferma quando segni una spesa pagata.
                </div>
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={feedbackSettings.soundEnabled}
              aria-label="Attiva suoni tasti e pagamenti"
              onClick={() => {
                const next: FeedbackSettings = {
                  ...feedbackSettings,
                  soundEnabled: !feedbackSettings.soundEnabled,
                };
                setFeedbackSettings(next);
                saveFeedbackSettings(next);
                if (next.soundEnabled) {
                  playFeedback('tap', next);
                }
              }}
              className={`relative w-12 h-7 rounded-full transition-colors shrink-0 ${
                feedbackSettings.soundEnabled ? 'bg-[#4E9A74]' : 'bg-[#CBD2DC] dark:bg-[#404958]'
              }`}
            >
              <span
                className={`absolute top-1 left-1 w-5 h-5 rounded-full bg-white shadow transition-transform ${
                  feedbackSettings.soundEnabled ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </button>
          </div>

          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0 flex items-center gap-2.5">
              <Vibrate
                className={`w-4 h-4 shrink-0 ${
                  feedbackSettings.hapticsEnabled ? 'text-[#4E9A74]' : 'text-[#878F9A]'
                }`}
                aria-hidden="true"
              />
              <div className="min-w-0">
                <div className="text-sm text-[#1F2328] dark:text-[#F1F3F5] font-medium">
                  Vibrazioni
                </div>
                <div className="text-[11px] text-[#6E7681] dark:text-[#9AA3AF]">
                  Feedback tattile alla conferma del pagamento e dei tasti.
                </div>
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={feedbackSettings.hapticsEnabled}
              aria-label="Attiva vibrazioni"
              onClick={() => {
                const next: FeedbackSettings = {
                  ...feedbackSettings,
                  hapticsEnabled: !feedbackSettings.hapticsEnabled,
                };
                setFeedbackSettings(next);
                saveFeedbackSettings(next);
                if (next.hapticsEnabled) {
                  playFeedback('save', next);
                }
              }}
              className={`relative w-12 h-7 rounded-full transition-colors shrink-0 ${
                feedbackSettings.hapticsEnabled ? 'bg-[#4E9A74]' : 'bg-[#CBD2DC] dark:bg-[#404958]'
              }`}
            >
              <span
                className={`absolute top-1 left-1 w-5 h-5 rounded-full bg-white shadow transition-transform ${
                  feedbackSettings.hapticsEnabled ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
            <span className="text-[10.5px] text-[#6E7681] dark:text-[#9AA3AF]">
              Su iPhone il suono usa la suoneria attiva; la vibrazione dipende dal browser.
            </span>
            <button
              type="button"
              onClick={() => playFeedback('pay')}
              disabled={!feedbackSettings.soundEnabled && !feedbackSettings.hapticsEnabled}
              className="min-h-[32px] px-3 rounded-xl bg-[#F4F5F8] dark:bg-[#1E222B] text-xs font-semibold text-[#1F2328] dark:text-[#F1F3F5] inline-flex items-center gap-1.5 whitespace-nowrap disabled:opacity-45 active:scale-[0.97] transition-transform"
            >
              <Volume2 className="w-3.5 h-3.5 text-[#4E9A74]" aria-hidden="true" />
              <span>Prova paga</span>
            </button>
          </div>
        </div>

        <div className="pt-3 border-t border-[#ECEFF4] dark:border-[#222732]">
          <PWAInstallButton />
        </div>
      </div>
      )}

      {/* Personal People list (hidden when Personal workspace is deleted) */}
      {activeSection === 'dati' && !personalHidden && (
        <form
          onSubmit={handleSavePeople}
          className="bg-white dark:bg-[#14171D] rounded-3xl p-5 border border-[#E8ECF2] dark:border-[#222732] space-y-3.5"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <h3 className="font-display font-bold text-base text-[#1F2328] dark:text-[#F1F3F5] flex items-center gap-2">
                <Users className="w-4 h-4 text-[#6E7681]" />
                <span>Persone (uso personale)</span>
              </h3>
              <p className="text-xs text-[#6E7681] dark:text-[#9AA3AF] mt-0.5">
                Aggiungi o rimuovi le persone per dividere le spese nello spazio personale.
              </p>
            </div>
            {peopleSaved && (
              <span className="text-xs font-semibold text-[#3D9A6B] dark:text-[#6EC296] shrink-0">
                Salvato
              </span>
            )}
          </div>

          <div className="space-y-2.5">
            {peopleDraft.map((person, idx) => (
              <div key={person.id} className="flex items-center gap-2">
                <span
                  style={{ backgroundColor: person.color }}
                  className="w-3 h-3 rounded-full shrink-0"
                  aria-hidden="true"
                />
                <input
                  type="text"
                  maxLength={30}
                  value={person.name}
                  onChange={(e) =>
                    setPeopleDraft((prev) =>
                      prev.map((p) => (p.id === person.id ? { ...p, name: e.target.value } : p))
                    )
                  }
                  placeholder={`Persona ${idx + 1}`}
                  aria-label={`Nome persona ${idx + 1}`}
                  className="flex-1 min-w-0 min-h-[42px] px-3.5 rounded-xl bg-[#F4F5F8] dark:bg-[#1E222B] text-sm text-[#1F2328] dark:text-[#F1F3F5] focus:outline-none focus:ring-2 focus:ring-[#1F2328]/15 dark:focus:ring-white/20"
                />
                <button
                  type="button"
                  disabled={peopleDraft.length <= 1}
                  onClick={() => handleRemovePerson(person.id)}
                  aria-label={`Rimuovi ${person.name}`}
                  className="w-10 h-10 rounded-xl bg-[#FDECEC] dark:bg-[#3A2225] text-[#D65A63] flex items-center justify-center shrink-0 transition-opacity disabled:opacity-30 disabled:cursor-not-allowed active:scale-[0.96]"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button
              type="button"
              disabled={peopleDraft.length >= MAX_PEOPLE}
              onClick={handleAddPerson}
              className="min-h-[40px] px-3.5 rounded-xl bg-[#F4F5F8] dark:bg-[#1E222B] text-[#1F2328] dark:text-[#F1F3F5] text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-45 disabled:cursor-not-allowed active:scale-[0.98] transition-transform"
            >
              <Plus className="w-4 h-4" />
              <span>Aggiungi persona</span>
            </button>

            <button
              type="submit"
              disabled={savingPeople}
              className="min-h-[40px] px-4 rounded-xl bg-[#1F2328] dark:bg-[#F1F3F5] text-white dark:text-[#111317] text-xs font-semibold disabled:opacity-60 active:scale-[0.98] transition-transform ml-auto"
            >
              {savingPeople ? 'Salvataggio…' : 'Salva persone'}
            </button>
          </div>
        </form>
      )}

      {/* Local Device / Offline Backup */}
      {activeSection === 'impostazioni' && offlineCacheSummary && (
        <div className="bg-white dark:bg-[#14171D] rounded-3xl p-5 border border-[#E8ECF2] dark:border-[#222732] space-y-3">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <h3 className="font-display font-bold text-base text-[#1F2328] dark:text-[#F1F3F5] flex items-center gap-2">
                <HardDrive className="w-4 h-4 text-[#4E9A74] shrink-0" aria-hidden="true" />
                <span>Dati sul dispositivo (offline)</span>
              </h3>
              <p className="text-xs text-[#6E7681] dark:text-[#9AA3AF] mt-0.5 tabular-nums">
                {offlineCacheSummary.totalExpenses}{' '}
                {offlineCacheSummary.totalExpenses === 1 ? 'spesa salvata' : 'spese salvate'} in locale
                {offlineCacheSummary.workspacesCount > 1
                  ? ` (${offlineCacheSummary.workspacesCount} spazi)`
                  : ''}
                {offlineCacheSummary.lastSavedAtMs
                  ? ` · Aggiornato ${new Date(offlineCacheSummary.lastSavedAtMs).toLocaleString('it-IT', {
                      day: 'numeric',
                      month: 'short',
                      hour: '2-digit',
                      minute: '2-digit',
                    })}`
                  : ''}
              </p>
              {offlineCacheSummary.pendingCount > 0 && (
                <p className="text-[11px] font-medium text-amber-700 dark:text-amber-300 mt-1">
                  {offlineCacheSummary.pendingCount}{' '}
                  {offlineCacheSummary.pendingCount === 1
                    ? 'modifica locale in attesa di sincronizzazione'
                    : 'modifiche locali in attesa di sincronizzazione'}
                </p>
              )}
            </div>
            {cacheSavedLabel && (
              <span className="text-xs font-semibold text-[#3D9A6B] dark:text-[#6EC296] shrink-0">
                {cacheSavedLabel}
              </span>
            )}
          </div>

          <p className="text-[11px] text-[#6E7681] dark:text-[#9AA3AF]">
            Le tue spese si salvano automaticamente su questo dispositivo: puoi aprirle, aggiungerle o modificarle anche senza internet e verranno risincronizzate al ritorno online.
          </p>

          <div className="flex flex-wrap items-center gap-2">
            {onRefreshOfflineCache && (
              <button
                type="button"
                disabled={refreshingCache || !isOnline}
                onClick={async () => {
                  setRefreshingCache(true);
                  setCacheSavedLabel(null);
                  try {
                    await onRefreshOfflineCache();
                    setCacheSavedLabel('Salvato');
                    window.setTimeout(() => setCacheSavedLabel(null), 2500);
                  } finally {
                    setRefreshingCache(false);
                  }
                }}
                className="min-h-[40px] px-3.5 rounded-xl bg-[#F4F5F8] dark:bg-[#1E222B] text-[#1F2328] dark:text-[#F1F3F5] text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${refreshingCache ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
                <span>
                  {refreshingCache
                    ? 'Salvataggio…'
                    : isOnline
                      ? 'Salva copia locale ora'
                      : 'Offline (copia attiva)'}
                </span>
              </button>
            )}
            {onSaveCloudBackup && (
              <button
                type="button"
                disabled={savingCloudBackup || !isOnline}
                onClick={async () => {
                  setSavingCloudBackup(true);
                  setBackupStatus(null);
                  try {
                    const saved = await onSaveCloudBackup();
                    setCloudBackups((prev) =>
                      [saved, ...prev.filter((b) => b.id !== saved.id)].slice(0, 5)
                    );
                    setBackupStatus({
                      kind: 'success',
                      text: `Copia salvata in rete (${saved.totalExpenses} spese · ${Math.max(1, Math.round(saved.sizeBytes / 1024))} KB). Accessibile solo dal tuo account.`,
                    });
                  } catch (err) {
                    setBackupStatus({
                      kind: 'error',
                      text:
                        err instanceof Error
                          ? err.message
                          : 'Impossibile salvare la copia in rete.',
                    });
                  } finally {
                    setSavingCloudBackup(false);
                  }
                }}
                className="min-h-[40px] px-3.5 rounded-xl bg-[#4E9A74] text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
              >
                <Cloud className="w-3.5 h-3.5" aria-hidden="true" />
                <span>
                  {savingCloudBackup
                    ? 'Salvataggio in rete…'
                    : isOnline
                      ? 'Salva copia in rete'
                      : 'Rete non disponibile'}
                </span>
              </button>
            )}
            {onExportLocalBackup && (
              <button
                type="button"
                onClick={onExportLocalBackup}
                className="min-h-[40px] px-3.5 rounded-xl bg-[#F4F5F8] dark:bg-[#1E222B] text-[#1F2328] dark:text-[#F1F3F5] text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Scarica backup (.json)</span>
              </button>
            )}
            {onImportLocalBackup && (
              <>
                <input
                  ref={backupFileInputRef}
                  type="file"
                  accept=".json,application/json"
                  className="hidden"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    if (!file) return;
                    setBackupStatus(null);
                    if (file.size > 5 * 1024 * 1024) {
                      setBackupPreview(null);
                      setBackupStatus({
                        kind: 'error',
                        text: 'File troppo grande (massimo 5 MB).',
                      });
                      return;
                    }
                    try {
                      const rawText = await file.text();
                      const parsed = parseLocalBackupJson(rawText);
                      setBackupPreview(parsed);
                      setBackupImportPrefs(Boolean(parsed.preferences));
                      setBackupImportGroups(parsed.groups.length > 0);
                    } catch (err) {
                      setBackupPreview(null);
                      setBackupStatus({
                        kind: 'error',
                        text:
                          err instanceof Error
                            ? err.message
                            : 'Impossibile leggere il file di backup.',
                      });
                    }
                  }}
                />
                <button
                  type="button"
                  disabled={importingBackup}
                  onClick={() => backupFileInputRef.current?.click()}
                  className="min-h-[40px] px-3.5 rounded-xl bg-[#1F2328] dark:bg-[#F1F3F5] text-white dark:text-[#111317] text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
                >
                  <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Importa backup (.json)</span>
                </button>
              </>
            )}
          </div>

          {backupStatus && (
            <div
              className={`rounded-2xl px-3.5 py-2.5 text-xs font-medium leading-snug ${
                backupStatus.kind === 'error'
                  ? 'bg-[#FDECEC] dark:bg-[#3A2225] text-[#B83B44] dark:text-[#F29BA2]'
                  : 'bg-[#E9F7EF] dark:bg-[#192F24] text-[#28724B] dark:text-[#7CD3A2]'
              }`}
            >
              {backupStatus.text}
            </div>
          )}

          {backupPreview && onImportLocalBackup && (
            <div className="rounded-2xl bg-[#F4F5F8] dark:bg-[#1E222B] border border-[#E3E7EE] dark:border-[#343C4A] p-3.5 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-[#1F2328] dark:text-[#F1F3F5]">
                    Anteprima backup da importare
                  </div>
                  <div className="text-[11px] text-[#6E7681] dark:text-[#9AA3AF] mt-0.5 tabular-nums">
                    {backupPreview.exportedAt
                      ? `Esportato il ${new Date(backupPreview.exportedAt).toLocaleDateString('it-IT')}`
                      : 'Data esportazione non indicata'}
                  </div>
                </div>
                <button
                  type="button"
                  aria-label="Annulla anteprima backup"
                  disabled={importingBackup}
                  onClick={() => setBackupPreview(null)}
                  className="w-7 h-7 rounded-lg flex items-center justify-center text-[#6E7681] hover:bg-black/5 dark:hover:bg-white/10 shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="text-[11px] text-[#1F2328] dark:text-[#E5E7EB] space-y-1">
                <div>
                  Spese e carte personali: <strong>{backupPreview.personalExpenses.length}</strong>
                  {backupPreview.rescuedCardsCount > 0 && (
                    <span className="text-[#6E7681] dark:text-[#9AA3AF]">
                      {' '}
                      ({backupPreview.rescuedCardsCount} carte spostate nella tua area privata)
                    </span>
                  )}
                </div>
                <div>
                  Gruppi: <strong>{backupPreview.groups.length}</strong> (
                  {backupPreview.groups.reduce((acc, g) => acc + g.expenses.length, 0)} spese)
                </div>
                {backupPreview.skippedCount > 0 && (
                  <div className="text-[#6E7681] dark:text-[#9AA3AF]">
                    Voci danneggiate saltate automaticamente: {backupPreview.skippedCount}
                  </div>
                )}
              </div>

              <div className="space-y-1.5">
                {backupPreview.preferences && (
                  <label className="flex items-center gap-2 text-xs text-[#1F2328] dark:text-[#E5E7EB] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={backupImportPrefs}
                      onChange={(e) => setBackupImportPrefs(e.target.checked)}
                      className="rounded border-[#CBD2DC]"
                    />
                    <span>Importa preferenze, persone e stipendio</span>
                  </label>
                )}
                {backupPreview.groups.length > 0 && (
                  <label className="flex items-center gap-2 text-xs text-[#1F2328] dark:text-[#E5E7EB] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={backupImportGroups}
                      onChange={(e) => setBackupImportGroups(e.target.checked)}
                      className="rounded border-[#CBD2DC]"
                    />
                    <span>Importa gruppi e relative spese</span>
                  </label>
                )}
              </div>

              <p className="text-[11px] text-[#6E7681] dark:text-[#9AA3AF] leading-snug">
                Le voci esistenti non vengono eliminate: il backup aggiunge quelle nuove e aggiorna quelle con lo stesso ID.
              </p>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={importingBackup}
                  onClick={() => setBackupPreview(null)}
                  className="min-h-[38px] px-3 rounded-xl bg-white dark:bg-[#14171D] border border-[#E3E7EE] dark:border-[#343C4A] text-xs font-semibold text-[#6E7681] dark:text-[#9AA3AF]"
                >
                  Annulla
                </button>
                <button
                  type="button"
                  disabled={importingBackup}
                  onClick={async () => {
                    setImportingBackup(true);
                    setBackupStatus(null);
                    try {
                      const res = await onImportLocalBackup(backupPreview, {
                        importPreferences: backupImportPrefs,
                        importGroups: backupImportGroups,
                      });
                      const parts: string[] = [];
                      if (res.personalImported > 0) {
                        parts.push(`${res.personalImported} voci personali`);
                      }
                      if (res.groupExpensesImported > 0) {
                        parts.push(`${res.groupExpensesImported} spese di gruppo`);
                      }
                      if (res.groupsCreated > 0) {
                        parts.push(`${res.groupsCreated} nuovi gruppi`);
                      }
                      if (res.preferencesUpdated) {
                        parts.push('preferenze');
                      }
                      const summaryText =
                        parts.length > 0 ? parts.join(', ') : 'nessuna nuova voce';
                      setBackupPreview(null);
                      setBackupStatus({
                        kind: res.failedCount > 0 ? 'error' : 'success',
                        text: res.offlineQueued
                          ? `Backup salvato sul dispositivo (${summaryText}). Verrà sincronizzato appena torni online.${
                              res.failedCount > 0
                                ? ` Alcuni nuovi gruppi (${res.failedCount}) richiedono connessione.`
                                : ''
                            }`
                          : `Importazione completata: ${summaryText}.${
                              res.failedCount > 0
                                ? ` (${res.failedCount} elementi saltati per errore)`
                                : ''
                            }`,
                      });
                    } catch (err) {
                      setBackupStatus({
                        kind: 'error',
                        text:
                          err instanceof Error
                            ? err.message
                            : 'Impossibile completare l’importazione del backup.',
                      });
                    } finally {
                      setImportingBackup(false);
                    }
                  }}
                  className="flex-1 min-h-[38px] px-3 rounded-xl bg-[#4E9A74] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 disabled:opacity-60"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>
                    {importingBackup ? 'Importazione in corso…' : 'Conferma importazione'}
                  </span>
                </button>
              </div>
            </div>
          )}

          {onListCloudBackups && (
            <div className="pt-2.5 border-t border-[#ECEFF4] dark:border-[#222732] space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="text-[11px] font-semibold text-[#1F2328] dark:text-[#F1F3F5] flex items-center gap-1.5">
                  <Lock className="w-3 h-3 text-[#4E9A74]" aria-hidden="true" />
                  <span>Copie in rete salvate ({cloudBackups.length}/5)</span>
                </div>
                {loadingCloudBackups && (
                  <span className="text-[10.5px] text-[#878F9A]">Caricamento…</span>
                )}
              </div>

              {!isOnline ? (
                <p className="text-[11px] text-[#6E7681] dark:text-[#9AA3AF]">
                  Connettiti a internet per salvare o recuperare le tue copie in rete.
                </p>
              ) : cloudBackups.length === 0 && !loadingCloudBackups ? (
                <p className="text-[11px] text-[#6E7681] dark:text-[#9AA3AF]">
                  Nessuna copia in rete salvata. Usa «Salva copia in rete» per creare uno snapshot privato recuperabile da qualsiasi dispositivo.
                </p>
              ) : (
                <div className="space-y-1.5">
                  {cloudBackups.map((bk) => {
                    const isBusy = busyCloudBackupId === bk.id;
                    return (
                      <div
                        key={bk.id}
                        className="rounded-xl bg-[#F4F5F8] dark:bg-[#1E222B] px-3 py-2 flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-[#1F2328] dark:text-[#F1F3F5] tabular-nums truncate">
                            {new Date(bk.createdAt).toLocaleString('it-IT', {
                              day: 'numeric',
                              month: 'short',
                              year: 'numeric',
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </div>
                          <div className="text-[10.5px] text-[#6E7681] dark:text-[#9AA3AF] tabular-nums truncate">
                            {bk.totalExpenses} spese · {bk.groupsCount} gruppi ·{' '}
                            {Math.max(1, Math.round(bk.sizeBytes / 1024))} KB · {bk.deviceLabel}
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          {onLoadCloudBackupJson && onImportLocalBackup && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={async () => {
                                setBusyCloudBackupId(bk.id);
                                setBackupStatus(null);
                                try {
                                  const json = await onLoadCloudBackupJson(bk.id);
                                  const parsed = parseLocalBackupJson(json);
                                  setBackupPreview(parsed);
                                  setBackupImportPrefs(Boolean(parsed.preferences));
                                  setBackupImportGroups(parsed.groups.length > 0);
                                } catch (err) {
                                  setBackupStatus({
                                    kind: 'error',
                                    text:
                                      err instanceof Error
                                        ? err.message
                                        : 'Impossibile recuperare la copia in rete.',
                                  });
                                } finally {
                                  setBusyCloudBackupId(null);
                                }
                              }}
                              className="min-h-[30px] px-2.5 rounded-lg bg-white dark:bg-[#14171D] border border-[#E3E7EE] dark:border-[#343C4A] text-[11px] font-semibold text-[#1F2328] dark:text-[#F1F3F5] disabled:opacity-50"
                            >
                              {isBusy ? '…' : 'Ripristina'}
                            </button>
                          )}
                          {onDeleteCloudBackup && (
                            <button
                              type="button"
                              disabled={isBusy}
                              aria-label="Elimina copia in rete"
                              title="Elimina copia in rete"
                              onClick={async () => {
                                setBusyCloudBackupId(bk.id);
                                try {
                                  await onDeleteCloudBackup(bk.id);
                                  setCloudBackups((prev) => prev.filter((item) => item.id !== bk.id));
                                } catch (err) {
                                  setBackupStatus({
                                    kind: 'error',
                                    text:
                                      err instanceof Error
                                        ? err.message
                                        : 'Impossibile eliminare la copia in rete.',
                                  });
                                } finally {
                                  setBusyCloudBackupId(null);
                                }
                              }}
                              className="w-[30px] h-[30px] rounded-lg bg-[#FDECEC] dark:bg-[#3A2225] text-[#D65A63] flex items-center justify-center disabled:opacity-50"
                            >
                              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Account & Sign Out */}
      {activeSection === 'impostazioni' && (
      <div className="bg-white dark:bg-[#14171D] rounded-3xl p-4 border border-[#E8ECF2] dark:border-[#222732] flex items-center justify-between gap-3">
        <div className="min-w-0 flex items-center gap-2.5">
          <Bell className="w-4 h-4 text-[#6E7681] shrink-0" />
          <span className="text-xs text-[#6E7681] dark:text-[#9AA3AF] truncate">
            {userEmail || 'Account connesso'}
          </span>
        </div>
        <button
          type="button"
          onClick={onSignOut}
          className="min-h-[40px] px-3.5 rounded-xl bg-[#FDECEC] dark:bg-[#3A2225] text-[#D65A63] text-xs font-semibold inline-flex items-center gap-1.5 shrink-0"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span>Esci</span>
        </button>
      </div>
      )}
    </div>
  );
};
