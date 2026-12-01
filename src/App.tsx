import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, signOut, User } from 'firebase/auth';
import {
  ArrowLeftRight,
  Calendar,
  Cloud,
  Edit3,
  Eye,
  EyeOff,
  FileBarChart2,
  HardDrive,
  Landmark,
  LayoutDashboard,
  ListChecks,
  LogOut,
  Menu,
  PiggyBank,
  Plus,
  Settings,
  Shield,
  Tags,
  Users,
  X,
} from 'lucide-react';
import { auth } from './lib/firebase';
import { formatAccountIdentifier } from './lib/authIdentifier';
import {
  deleteReceiptPhotoLocal,
  getReceiptPhotosMap,
  saveReceiptPhotoLocal,
} from './lib/receiptPhotoCache';
import {
  BudgetInput,
  PeriodInput,
  TransactionInput,
  createBudget,
  createCategory,
  createPeriod,
  createTag,
  createTransaction,
  deleteBudget,
  deleteCategory,
  deletePeriod,
  deleteTag,
  deleteTransaction,
  ensureUserProfile,
  seedSampleData,
  setActivePeriod,
  subscribeAllUsers,
  subscribeBudgets,
  subscribeCategories,
  subscribePeriods,
  subscribeTags,
  subscribeTransactions,
  subscribeUserProfile,
  toggleTransactionStatus,
  updateBudget,
  updatePeriod,
  updateTag,
  updateTransaction,
  updateUserProfile,
} from './lib/financeService';
import {
  createLocalBudget,
  createLocalCategory,
  createLocalPeriod,
  createLocalTag,
  createLocalTransaction,
  deleteLocalBudget,
  deleteLocalCategory,
  deleteLocalPeriod,
  deleteLocalTag,
  deleteLocalTransaction,
  fetchLocalWorkspaceData,
  LocalUser,
  LocalWorkspaceData,
  logoutLocalAccount,
  seedLocalSampleData,
  setActiveLocalPeriod,
  toggleLocalTransactionStatus,
  updateLocalBudget,
  updateLocalPeriod,
  updateLocalProfile,
  updateLocalTag,
  updateLocalTransaction,
} from './lib/localApi';
import { exportReportToExcel, exportReportToPDF } from './lib/exportReports';
import {
  AccentColor,
  Budget,
  CategoryItem,
  CurrencyCode,
  DEFAULT_CATEGORIES,
  Period,
  TagItem,
  Transaction,
  TransactionStatus,
  TransactionType,
  UserProfile,
  formatPeriodRange,
  getDaysInPeriod,
  getTodayISO,
  isBudgetInPeriod,
  isTxInPeriod,
} from './types/finance';
import { AuthScreen } from './components/AuthScreen';
import { DashboardView } from './components/DashboardView';
import { TransactionsView } from './components/TransactionsView';
import { BudgetsView } from './components/BudgetsView';
import { BudgetBalancesView } from './components/BudgetBalancesView';
import { TagsAndCategoriesView } from './components/TagsAndCategoriesView';
import { ReportsView } from './components/ReportsView';
import { TransactionModal } from './components/TransactionModal';
import { SettingsModal } from './components/SettingsModal';
import { PeriodSetupModal } from './components/PeriodSetupModal';
import { AdminUsersView } from './components/AdminUsersView';
import { FirebaseAdminUsersView } from './components/FirebaseAdminUsersView';
import { PendingApprovalScreen } from './components/PendingApprovalScreen';
import { OfflineIndicator, PWAInstallButton } from './components/PWAInstallButton';
import { TextScaleControl } from './components/TextScaleControl';
import { ThemePaletteControl } from './components/ThemePaletteControl';
import { SavingsView } from './components/SavingsView';

type NavTab =
  | 'dashboard'
  | 'transactions'
  | 'budgets'
  | 'balances'
  | 'savings'
  | 'tags'
  | 'reports'
  | 'users';

const BASE_NAV_ITEMS: { id: NavTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'dashboard', label: 'Resumen', icon: LayoutDashboard },
  { id: 'transactions', label: 'Movimientos', icon: ArrowLeftRight },
  { id: 'savings', label: 'Ahorro', icon: Landmark },
  { id: 'budgets', label: 'Presupuesto', icon: PiggyBank },
  { id: 'balances', label: 'Control de Saldos', icon: ListChecks },
  { id: 'tags', label: 'Etiquetas', icon: Tags },
  { id: 'reports', label: 'Reportes', icon: FileBarChart2 },
];

export default function App() {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [localUser, setLocalUser] = useState<LocalUser | null>(null);
  const [authReady, setAuthReady] = useState(false);

  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [profileLoaded, setProfileLoaded] = useState(false);
  const [firebaseUsers, setFirebaseUsers] = useState<UserProfile[]>([]);
  const [periods, setPeriods] = useState<Period[]>([]);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [budgets, setBudgets] = useState<Budget[]>([]);
  const [userTags, setUserTags] = useState<TagItem[]>([]);
  const [customCategories, setCustomCategories] = useState<CategoryItem[]>([]);
  const [firebaseReceiptPhotos, setFirebaseReceiptPhotos] = useState<Record<string, string>>({});
  const [dataLoading, setDataLoading] = useState(true);
  const [periodsLoaded, setPeriodsLoaded] = useState(false);
  const [fatalError, setFatalError] = useState<Error | null>(null);

  const [activeTab, setActiveTab] = useState<NavTab>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [selectedPeriodId, setSelectedPeriodId] = useState<string>('');
  const [hideAmounts, setHideAmounts] = useState(false);
  const [inspectTagFilter, setInspectTagFilter] = useState('');

  const [txModalOpen, setTxModalOpen] = useState(false);
  const [txModalDefaultType, setTxModalDefaultType] = useState<TransactionType>('expense');
  const [txModalDefaultBudgetId, setTxModalDefaultBudgetId] = useState<string>('');
  const [editingTx, setEditingTx] = useState<Transaction | null>(null);

  const [periodModalOpen, setPeriodModalOpen] = useState(false);
  const [editingPeriod, setEditingPeriod] = useState<Period | null>(null);

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  if (fatalError) {
    throw fatalError;
  }

  const sessionMode: 'local' | 'firebase' | null = localUser
    ? 'local'
    : firebaseUser
    ? 'firebase'
    : null;

  const showToast = useCallback((msg: string) => {
    setToast(msg);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3200);
    return () => clearTimeout(t);
  }, [toast]);

  const localUserRef = useRef<LocalUser | null>(localUser);
  localUserRef.current = localUser;
  const firebaseUserRef = useRef<User | null>(firebaseUser);
  firebaseUserRef.current = firebaseUser;
  const firebaseUid = firebaseUser?.uid || null;

  // Listen to Firebase Auth state strictly once so session state never resets unexpectedly
  useEffect(() => {
    let settled = false;
    const safetyTimer = setTimeout(() => {
      if (!settled) {
        settled = true;
        setAuthReady(true);
        setDataLoading(false);
      }
    }, 4500);

    let unsub: (() => void) | undefined;
    try {
      unsub = onAuthStateChanged(
        auth,
        (nextUser) => {
          settled = true;
          clearTimeout(safetyTimer);
          setFirebaseUser(nextUser);
          setAuthReady(true);
          if (!nextUser && !localUserRef.current) {
            setProfile(null);
            setProfileLoaded(false);
            setFirebaseUsers([]);
            setPeriods([]);
            setTransactions([]);
            setBudgets([]);
            setUserTags([]);
            setCustomCategories([]);
            setFirebaseReceiptPhotos({});
            setPeriodsLoaded(false);
            setDataLoading(false);
          }
        },
        () => {
          settled = true;
          clearTimeout(safetyTimer);
          setAuthReady(true);
          setDataLoading(false);
        }
      );
    } catch {
      settled = true;
      clearTimeout(safetyTimer);
      setAuthReady(true);
      setDataLoading(false);
    }

    return () => {
      clearTimeout(safetyTimer);
      unsub?.();
    };
  }, []);

  const applyWorkspaceSnapshot = useCallback((data: LocalWorkspaceData) => {
    setProfile(data.profile);
    setLocalUser(data.profile);
    setPeriods(data.periods || []);
    setTransactions(data.transactions || []);
    setBudgets(data.budgets || []);
    setUserTags(data.tags || []);
    setCustomCategories(data.categories || []);
    setPeriodsLoaded(true);
    setDataLoading(false);
  }, []);

  const refreshLocalWorkspace = useCallback(async () => {
    const data = await fetchLocalWorkspaceData();
    applyWorkspaceSnapshot(data);
  }, [applyWorkspaceSnapshot]);

  const handleLocalAuthSuccess = useCallback(
    async (user: LocalUser, initialWorkspace?: LocalWorkspaceData) => {
      // Reset transient UI state completely when switching accounts
      setActiveTab('dashboard');
      setSelectedPeriodId('');
      setInspectTagFilter('');
      setEditingTx(null);
      setEditingPeriod(null);
      setTxModalOpen(false);
      setPeriodModalOpen(false);
      setSettingsOpen(false);
      setLocalUser(user);
      setProfile(user);
      if (initialWorkspace) {
        applyWorkspaceSnapshot(initialWorkspace);
        return;
      }
      setDataLoading(true);
      setPeriodsLoaded(false);
      try {
        await refreshLocalWorkspace();
      } catch (err) {
        setFatalError(err instanceof Error ? err : new Error(String(err)));
      }
    },
    [applyWorkspaceSnapshot, refreshLocalWorkspace]
  );

  const isFirebaseAdmin =
    sessionMode === 'firebase' &&
    Boolean(
      profile?.role === 'admin' ||
        firebaseUser?.email?.trim().toLowerCase() === 'richardcervantes01@gmail.com'
    );

  const isFirebaseApproved =
    sessionMode === 'firebase' &&
    Boolean(profile && (profile.approvalStatus === 'approved' || isFirebaseAdmin));

  // Step 1: Load and subscribe to the Firebase user's own profile (tracks live approval status)
  useEffect(() => {
    const activeUser = firebaseUserRef.current;
    if (!authReady || sessionMode !== 'firebase' || !firebaseUid || !activeUser) return;

    let cancelled = false;
    let unsubProfile: (() => void) | undefined;

    setProfileLoaded(false);
    setDataLoading(true);
    setPeriodsLoaded(false);

    (async () => {
      try {
        const ensured = await ensureUserProfile(activeUser);
        if (cancelled) return;
        setProfile(ensured);
        setProfileLoaded(true);

        const onErr = (err: Error) => {
          if (!cancelled && auth.currentUser?.uid === firebaseUid) {
            setFatalError(err);
          }
        };

        unsubProfile = subscribeUserProfile(
          firebaseUid,
          (p) => {
            if (p) {
              setProfile(p);
              setProfileLoaded(true);
            }
          },
          onErr
        );
      } catch (err) {
        if (!cancelled && auth.currentUser?.uid === firebaseUid) {
          setFatalError(err instanceof Error ? err : new Error(String(err)));
        }
      }
    })();

    return () => {
      cancelled = true;
      unsubProfile?.();
    };
  }, [authReady, sessionMode, firebaseUid]);

  // Step 2: Subscribe to private financial collections ONLY once the user is approved by admin
  useEffect(() => {
    if (!authReady || sessionMode !== 'firebase' || !firebaseUid || !isFirebaseApproved) {
      if (sessionMode === 'firebase') {
        setPeriods([]);
        setTransactions([]);
        setBudgets([]);
        setUserTags([]);
        setCustomCategories([]);
        setPeriodsLoaded(false);
        setDataLoading(false);
      }
      return;
    }

    let cancelled = false;
    let unsubPeriods: (() => void) | undefined;
    let unsubTx: (() => void) | undefined;
    let unsubBudgets: (() => void) | undefined;
    let unsubTags: (() => void) | undefined;
    let unsubCats: (() => void) | undefined;

    setDataLoading(true);
    setPeriodsLoaded(false);

    const onErr = (err: Error) => {
      if (!cancelled && auth.currentUser?.uid === firebaseUid) {
        setFatalError(err);
      }
    };

    getReceiptPhotosMap(firebaseUid)
      .then((cachedPhotos) => {
        if (!cancelled) setFirebaseReceiptPhotos(cachedPhotos);
      })
      .catch(() => {
        // optional local photo cache
      });

    unsubPeriods = subscribePeriods(
      firebaseUid,
      (list) => {
        setPeriods(list);
        setPeriodsLoaded(true);
      },
      onErr
    );
    unsubTx = subscribeTransactions(
      firebaseUid,
      (list) => {
        setTransactions(list);
        setDataLoading(false);
      },
      onErr
    );
    unsubBudgets = subscribeBudgets(firebaseUid, setBudgets, onErr);
    unsubTags = subscribeTags(firebaseUid, setUserTags, onErr);
    unsubCats = subscribeCategories(firebaseUid, setCustomCategories, onErr);

    return () => {
      cancelled = true;
      unsubPeriods?.();
      unsubTx?.();
      unsubBudgets?.();
      unsubTags?.();
      unsubCats?.();
    };
  }, [authReady, sessionMode, firebaseUid, isFirebaseApproved]);

  // Step 3: If logged in as Firebase Admin, subscribe to registered accounts for live authorization
  useEffect(() => {
    if (!authReady || sessionMode !== 'firebase' || !firebaseUid || !isFirebaseAdmin) {
      setFirebaseUsers([]);
      return;
    }
    const unsub = subscribeAllUsers(setFirebaseUsers, () => {
      // Ignore transient listener errors while role settles
    });
    return () => unsub();
  }, [authReady, sessionMode, firebaseUid, isFirebaseAdmin]);

  // Keep selectedPeriodId synced with active period
  useEffect(() => {
    if (selectedPeriodId === 'all') return;
    if (selectedPeriodId && periods.some((p) => p.id === selectedPeriodId)) return;
    const active = periods.find((p) => p.isActive) || periods[0];
    if (active) {
      setSelectedPeriodId(active.id);
    } else {
      setSelectedPeriodId('');
    }
  }, [periods, selectedPeriodId]);

  const activePeriod: Period | null = useMemo(() => {
    if (selectedPeriodId === 'all') return null;
    return periods.find((p) => p.id === selectedPeriodId) || periods.find((p) => p.isActive) || periods[0] || null;
  }, [periods, selectedPeriodId]);

  const handleSignOut = async () => {
    setTxModalOpen(false);
    setPeriodModalOpen(false);
    setSettingsOpen(false);
    setEditingTx(null);
    setEditingPeriod(null);
    setInspectTagFilter('');
    setSelectedPeriodId('');
    setActiveTab('dashboard');

    if (sessionMode === 'local') {
      await logoutLocalAccount();
      setLocalUser(null);
      setProfile(null);
      setProfileLoaded(false);
      setPeriods([]);
      setTransactions([]);
      setBudgets([]);
      setUserTags([]);
      setCustomCategories([]);
      setPeriodsLoaded(false);
    } else {
      await signOut(auth);
    }
  };

  const isAdmin =
    (sessionMode === 'local' && Boolean(localUser?.isAdmin)) || isFirebaseAdmin;

  const pendingUsersCount = useMemo(
    () =>
      sessionMode === 'firebase' && isFirebaseAdmin
        ? firebaseUsers.filter((u) => (u.approvalStatus || 'pending') === 'pending').length
        : 0,
    [sessionMode, isFirebaseAdmin, firebaseUsers]
  );

  const navItems = useMemo(
    () =>
      isAdmin
        ? [...BASE_NAV_ITEMS, { id: 'users' as NavTab, label: 'Usuarios', icon: Users }]
        : BASE_NAV_ITEMS,
    [isAdmin]
  );

  // Guard against non-admin reaching users tab
  useEffect(() => {
    if (activeTab === 'users' && !isAdmin) {
      setActiveTab('dashboard');
    }
  }, [activeTab, isAdmin]);

  const allCategories = useMemo(
    () => [...DEFAULT_CATEGORIES, ...customCategories],
    [customCategories]
  );

  const mergedTransactions = useMemo(() => {
    if (sessionMode !== 'firebase') return transactions;
    return transactions.map((t) => ({
      ...t,
      receiptPhoto: firebaseReceiptPhotos[t.id] || t.receiptPhoto || '',
    }));
  }, [sessionMode, transactions, firebaseReceiptPhotos]);

  const periodTransactions = useMemo(
    () => mergedTransactions.filter((t) => isTxInPeriod(t, activePeriod)),
    [mergedTransactions, activePeriod]
  );

  const periodBudgets = useMemo(
    () => budgets.filter((b) => isBudgetInPeriod(b, activePeriod)),
    [budgets, activePeriod]
  );

  const periodLabel = activePeriod
    ? `${activePeriod.name} (${formatPeriodRange(activePeriod.startDate, activePeriod.endDate)})`
    : 'Todos los períodos';

  const currency: CurrencyCode = profile?.currency || 'PEN';
  const displayName =
    profile?.displayName ||
    localUser?.displayName ||
    firebaseUser?.displayName ||
    firebaseUser?.email?.split('@')[0] ||
    'Usuario';
  const reportTitle =
    profile?.reportName ||
    localUser?.reportName ||
    `Reporte financiero — ${displayName}`;
  const accountLabel =
    sessionMode === 'local'
      ? `@${localUser?.username || 'usuario'}`
      : formatAccountIdentifier(firebaseUser?.email || '');

  const openNewTransaction = (type: TransactionType = 'expense', budgetId = '') => {
    setEditingTx(null);
    setTxModalDefaultType(type);
    setTxModalDefaultBudgetId(budgetId);
    setTxModalOpen(true);
  };

  const openEditTransaction = (tx: Transaction) => {
    setEditingTx(tx);
    setTxModalDefaultType(tx.type);
    setTxModalDefaultBudgetId(tx.budgetId || '');
    setTxModalOpen(true);
  };

  // --- Period Handlers ---
  const handleSavePeriod = async (input: PeriodInput, editingId?: string) => {
    if (sessionMode === 'local') {
      let saved: Period;
      if (editingId) {
        saved = await updateLocalPeriod(editingId, input);
        showToast('Período actualizado.');
      } else {
        saved = await createLocalPeriod(input);
        showToast(`Período «${saved.name}» activado.`);
      }
      await refreshLocalWorkspace();
      setSelectedPeriodId(saved.id);
      return;
    }

    if (!firebaseUser) return;
    if (editingId) {
      await updatePeriod(firebaseUser.uid, editingId, input);
      setSelectedPeriodId(editingId);
      showToast('Período actualizado.');
    } else {
      const newId = await createPeriod(firebaseUser.uid, input);
      setSelectedPeriodId(newId);
      showToast(`Período «${input.name}» activado.`);
    }
  };

  const handleSelectPeriodDropdown = async (nextId: string) => {
    setSelectedPeriodId(nextId);
    if (nextId === 'all') return;
    try {
      if (sessionMode === 'local') {
        await setActiveLocalPeriod(nextId);
        await refreshLocalWorkspace();
      } else if (firebaseUser) {
        await setActivePeriod(firebaseUser.uid, nextId);
      }
    } catch {
      // Selection still updates in UI
    }
  };

  const handleDeletePeriod = async (periodId: string) => {
    if (sessionMode === 'local') {
      await deleteLocalPeriod(periodId);
      await refreshLocalWorkspace();
      showToast('Período eliminado.');
      return;
    }
    if (!firebaseUser) return;
    await deletePeriod(firebaseUser.uid, periodId);
    showToast('Período eliminado.');
  };

  // --- Transaction Handlers ---
  const handleSaveTransaction = async (input: TransactionInput, editingId?: string) => {
    if (sessionMode === 'local') {
      if (editingId) {
        await updateLocalTransaction(editingId, input);
        showToast('Movimiento actualizado.');
      } else {
        await createLocalTransaction(input);
        showToast(
          input.categoryId === 'cat_ahorro'
            ? 'Ahorro registrado como salida y descontado del saldo.'
            : input.budgetName
            ? `Gasto descontado de «${input.budgetName}».`
            : input.type === 'income'
            ? 'Ingreso registrado.'
            : 'Gasto registrado.'
        );
      }
      await refreshLocalWorkspace();
      return;
    }

    if (!firebaseUser) return;
    if (editingId) {
      await updateTransaction(firebaseUser.uid, editingId, input);
      const savedPhoto = await saveReceiptPhotoLocal(firebaseUser.uid, editingId, input.receiptPhoto);
      setFirebaseReceiptPhotos((prev) => {
        const next = { ...prev };
        if (savedPhoto) next[editingId] = savedPhoto;
        else delete next[editingId];
        return next;
      });
      showToast('Movimiento actualizado.');
    } else {
      const newTxId = await createTransaction(firebaseUser.uid, input);
      if (input.receiptPhoto) {
        const savedPhoto = await saveReceiptPhotoLocal(firebaseUser.uid, newTxId, input.receiptPhoto);
        if (savedPhoto) {
          setFirebaseReceiptPhotos((prev) => ({ ...prev, [newTxId]: savedPhoto }));
        }
      }
      showToast(
        input.categoryId === 'cat_ahorro'
          ? 'Ahorro registrado como salida y descontado del saldo.'
          : input.budgetName
          ? `Gasto descontado de «${input.budgetName}».`
          : input.type === 'income'
          ? 'Ingreso registrado.'
          : 'Gasto registrado.'
      );
    }
  };

  const handleDuplicateTransaction = async (tx: Transaction) => {
    const dupInput: TransactionInput = {
      periodId: activePeriod?.id || tx.periodId || '',
      budgetId: tx.budgetId || '',
      budgetName: tx.budgetName || '',
      type: tx.type,
      date: getTodayISO(),
      amount: tx.amount,
      concept: tx.concept,
      categoryId: tx.categoryId,
      categoryName: tx.categoryName,
      paymentMethod: tx.paymentMethod,
      tags: tx.tags,
      notes: tx.notes,
      referenceCode: '',
      status: 'confirmed',
      isRecurring: tx.isRecurring,
      receiptPhoto: '',
    };

    if (sessionMode === 'local') {
      await createLocalTransaction(dupInput);
      await refreshLocalWorkspace();
      showToast('Movimiento duplicado con fecha de hoy.');
      return;
    }
    if (!firebaseUser) return;
    await createTransaction(firebaseUser.uid, dupInput);
    showToast('Movimiento duplicado con fecha de hoy.');
  };

  const handleDeleteTransaction = async (txId: string) => {
    if (sessionMode === 'local') {
      await deleteLocalTransaction(txId);
      await refreshLocalWorkspace();
      showToast('Movimiento eliminado y saldo recalculado.');
      return;
    }
    if (!firebaseUser) return;
    await deleteTransaction(firebaseUser.uid, txId);
    await deleteReceiptPhotoLocal(firebaseUser.uid, txId);
    setFirebaseReceiptPhotos((prev) => {
      if (!(txId in prev)) return prev;
      const next = { ...prev };
      delete next[txId];
      return next;
    });
    showToast('Movimiento eliminado y saldo recalculado.');
  };

  const handleToggleStatus = async (txId: string, nextStatus: TransactionStatus) => {
    if (sessionMode === 'local') {
      await toggleLocalTransactionStatus(txId, nextStatus);
      await refreshLocalWorkspace();
      showToast(
        nextStatus === 'confirmed' ? 'Marcado como confirmado.' : 'Marcado como pendiente.'
      );
      return;
    }
    if (!firebaseUser) return;
    await toggleTransactionStatus(firebaseUser.uid, txId, nextStatus);
    showToast(nextStatus === 'confirmed' ? 'Marcado como confirmado.' : 'Marcado como pendiente.');
  };

  const handleQuickCreateCategory = async (
    name: string,
    type: TransactionType
  ): Promise<CategoryItem> => {
    if (sessionMode === 'local') {
      const created = await createLocalCategory({ name, type, color: 'teal' });
      await refreshLocalWorkspace();
      showToast(`Categoría «${created.name}» creada.`);
      return created;
    }
    if (!firebaseUser) throw new Error('Sesión no iniciada');
    const created = await createCategory(firebaseUser.uid, { name, type, color: 'teal' });
    showToast(`Categoría «${created.name}» creada.`);
    return created;
  };

  const handleCreateCategoryFull = async (input: {
    name: string;
    type: TransactionType;
    color: AccentColor;
  }) => {
    if (sessionMode === 'local') {
      const created = await createLocalCategory(input);
      await refreshLocalWorkspace();
      showToast(`Categoría «${created.name}» creada.`);
      return created;
    }
    if (!firebaseUser) throw new Error('Sesión no iniciada');
    const created = await createCategory(firebaseUser.uid, input);
    showToast(`Categoría «${created.name}» creada.`);
    return created;
  };

  const handleDeleteCategory = async (id: string) => {
    if (sessionMode === 'local') {
      await deleteLocalCategory(id);
      await refreshLocalWorkspace();
      showToast('Categoría eliminada.');
      return;
    }
    if (!firebaseUser) return;
    await deleteCategory(firebaseUser.uid, id);
    showToast('Categoría eliminada.');
  };

  const handleCreateBudget = async (input: BudgetInput) => {
    if (sessionMode === 'local') {
      await createLocalBudget(input);
      await refreshLocalWorkspace();
      showToast(`Etiqueta de presupuesto «${input.categoryName}» creada.`);
      return;
    }
    if (!firebaseUser) return;
    await createBudget(firebaseUser.uid, input);
    showToast(`Etiqueta de presupuesto «${input.categoryName}» creada.`);
  };

  const handleUpdateBudget = async (id: string, input: BudgetInput) => {
    if (sessionMode === 'local') {
      await updateLocalBudget(id, input);
      await refreshLocalWorkspace();
      showToast('Etiqueta de presupuesto actualizada.');
      return;
    }
    if (!firebaseUser) return;
    await updateBudget(firebaseUser.uid, id, input);
    showToast('Etiqueta de presupuesto actualizada.');
  };

  const handleDeleteBudget = async (id: string) => {
    if (sessionMode === 'local') {
      await deleteLocalBudget(id);
      await refreshLocalWorkspace();
      showToast('Etiqueta de presupuesto eliminada.');
      return;
    }
    if (!firebaseUser) return;
    await deleteBudget(firebaseUser.uid, id);
    showToast('Etiqueta de presupuesto eliminada.');
  };

  const handleCreateTag = async (input: {
    name: string;
    color: AccentColor;
    description: string;
  }) => {
    if (sessionMode === 'local') {
      await createLocalTag(input);
      await refreshLocalWorkspace();
      showToast(`Etiqueta #${input.name} creada.`);
      return;
    }
    if (!firebaseUser) return;
    await createTag(firebaseUser.uid, input);
    showToast(`Etiqueta #${input.name} creada.`);
  };

  const handleUpdateTag = async (
    id: string,
    input: { name: string; color: AccentColor; description: string }
  ) => {
    if (sessionMode === 'local') {
      await updateLocalTag(id, input);
      await refreshLocalWorkspace();
      showToast('Etiqueta actualizada.');
      return;
    }
    if (!firebaseUser) return;
    await updateTag(firebaseUser.uid, id, input);
    showToast('Etiqueta actualizada.');
  };

  const handleDeleteTag = async (id: string) => {
    if (sessionMode === 'local') {
      await deleteLocalTag(id);
      await refreshLocalWorkspace();
      showToast('Etiqueta eliminada.');
      return;
    }
    if (!firebaseUser) return;
    await deleteTag(firebaseUser.uid, id);
    showToast('Etiqueta eliminada.');
  };

  const handleSaveProfile = async (updates: {
    displayName: string;
    reportName?: string;
    currency: CurrencyCode;
    monthlyIncomeGoal: number;
  }) => {
    if (sessionMode === 'local') {
      const updated = await updateLocalProfile(updates);
      setProfile(updated);
      setLocalUser(updated);
      showToast('Preferencias actualizadas.');
      return;
    }
    if (!firebaseUser) return;
    await updateUserProfile(firebaseUser.uid, updates);
    showToast('Preferencias actualizadas.');
  };

  const handleSeedSample = async () => {
    setSeeding(true);
    try {
      if (sessionMode === 'local') {
        await seedLocalSampleData();
        await refreshLocalWorkspace();
      } else if (firebaseUser) {
        await seedSampleData(firebaseUser.uid, activePeriod?.id);
      }
      showToast('Se cargaron presupuestos como etiquetas y movimientos de ejemplo.');
    } finally {
      setSeeding(false);
    }
  };

  const handleQuickExportExcel = async (customList?: Transaction[]) => {
    try {
      await exportReportToExcel({
        transactions: customList ?? periodTransactions,
        budgets: periodBudgets,
        period: activePeriod,
        periodLabel,
        currency,
        userName: reportTitle,
      });
      showToast('Reporte Excel (.xlsx) descargado con montos y control de rebajas.');
    } catch {
      showToast('Error al generar el reporte Excel.');
    }
  };

  const handleQuickExportPDF = async (customList?: Transaction[]) => {
    try {
      await exportReportToPDF({
        transactions: customList ?? periodTransactions,
        budgets: periodBudgets,
        period: activePeriod,
        periodLabel,
        currency,
        userName: reportTitle,
      });
      showToast('Reporte PDF (.pdf) descargado.');
    } catch {
      showToast('Error al generar el reporte PDF.');
    }
  };

  const handleInspectTag = (tagName: string) => {
    setInspectTagFilter(tagName);
    setActiveTab('transactions');
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="text-sm text-slate-500">Verificando sesión...</div>
      </div>
    );
  }

  if (!sessionMode) {
    return <AuthScreen onLocalAuthSuccess={handleLocalAuthSuccess} />;
  }

  if (sessionMode === 'firebase' && !profileLoaded) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="text-sm text-slate-500">Verificando autorización de cuenta...</div>
      </div>
    );
  }

  if (sessionMode === 'firebase' && profile && !isFirebaseApproved) {
    return <PendingApprovalScreen profile={profile} onSignOut={handleSignOut} />;
  }

  // Mandatory Period Setup before starting when user has 0 periods configured
  if (periodsLoaded && periods.length === 0) {
    return (
      <PeriodSetupModal
        open
        mode="onboarding"
        onSave={handleSavePeriod}
        onSignOut={handleSignOut}
      />
    );
  }

  const currentNavLabel = navItems.find((i) => i.id === activeTab)?.label || 'Resumen';

  return (
    <div className="min-h-screen bg-slate-50 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col w-60 bg-white border-r border-slate-200 shrink-0 fixed inset-y-0 left-0 z-30">
        <div className="h-16 px-6 flex items-center border-b border-slate-200">
          <span className="font-display text-xl font-bold tracking-tight text-slate-900 whitespace-nowrap">
            Caudal
          </span>
        </div>

        <nav className="flex-1 px-3 py-5 space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="flex-1 text-left">{item.label}</span>
                {item.id === 'users' && pendingUsersCount > 0 && (
                  <span
                    className={`px-1.5 py-0.5 text-[11px] font-mono-num font-semibold rounded ${
                      active ? 'bg-amber-400 text-slate-950' : 'bg-amber-100 text-amber-800'
                    }`}
                  >
                    {pendingUsersCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Account Footer */}
        <div className="p-4 border-t border-slate-200 space-y-3">
          <PWAInstallButton className="w-full" />
          <div className="px-2 space-y-0.5">
            <div className="flex items-center gap-1.5">
              {isAdmin && <Shield className="w-3.5 h-3.5 text-emerald-700 shrink-0" />}
              <p className="text-xs font-semibold text-slate-900 truncate">{displayName}</p>
            </div>
            <p className="text-[11px] text-slate-500 truncate">{accountLabel}</p>
            <p className="text-[11px] text-emerald-700 truncate" title={reportTitle}>
              {reportTitle}
            </p>
            <p className="inline-flex items-center gap-1 text-[11px] text-slate-500 pt-0.5">
              {sessionMode === 'firebase' ? (
                <>
                  <Cloud className="w-3 h-3 text-emerald-600 shrink-0" />
                  <span>Nube Firebase activa</span>
                </>
              ) : (
                <>
                  <HardDrive className="w-3 h-3 text-slate-400 shrink-0" />
                  <span>Almacenamiento local</span>
                </>
              )}
            </p>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              className="inline-flex items-center justify-center gap-1.5 px-2.5 py-2 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer whitespace-nowrap"
            >
              <Settings className="w-3.5 h-3.5" />
              Ajustes
            </button>
            <button
              type="button"
              onClick={handleSignOut}
              className="inline-flex items-center justify-center gap-1.5 px-2.5 py-2 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-rose-50 hover:text-rose-700 hover:border-rose-200 cursor-pointer whitespace-nowrap"
            >
              <LogOut className="w-3.5 h-3.5" />
              Salir
            </button>
          </div>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-40 lg:hidden bg-slate-950/40"
          onClick={() => setMobileMenuOpen(false)}
        >
            <aside
            className="w-72 max-w-[85vw] h-full bg-white border-r border-slate-200 flex flex-col overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="h-14 px-5 flex items-center justify-between border-b border-slate-200 shrink-0">
              <span className="font-display text-lg font-bold tracking-tight text-slate-900">
                Caudal
              </span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Cerrar menú"
                className="p-1.5 text-slate-500 hover:text-slate-900 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <nav className="px-3 py-4 space-y-1">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveTab(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium cursor-pointer ${
                      active
                        ? 'bg-slate-900 text-white'
                        : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="flex-1 text-left">{item.label}</span>
                    {item.id === 'users' && pendingUsersCount > 0 && (
                      <span
                        className={`px-1.5 py-0.5 text-[11px] font-mono-num font-semibold rounded ${
                          active ? 'bg-amber-400 text-slate-950' : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {pendingUsersCount}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>
            <div className="p-4 border-t border-slate-200 space-y-3 mt-auto">
              <TextScaleControl />
              <ThemePaletteControl />
              <PWAInstallButton className="w-full" />
              <div className="px-1 space-y-0.5">
                <p className="text-xs font-semibold text-slate-900 truncate">{displayName}</p>
                <p className="text-[11px] text-slate-500 truncate">{accountLabel}</p>
                <p className="text-[11px] text-emerald-700 truncate">{reportTitle}</p>
                <p className="inline-flex items-center gap-1 text-[11px] text-slate-500 pt-0.5">
                  {sessionMode === 'firebase' ? (
                    <>
                      <Cloud className="w-3 h-3 text-emerald-600 shrink-0" />
                      <span>Nube Firebase activa</span>
                    </>
                  ) : (
                    <>
                      <HardDrive className="w-3 h-3 text-slate-400 shrink-0" />
                      <span>Almacenamiento local</span>
                    </>
                  )}
                </p>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    setSettingsOpen(true);
                  }}
                  className="inline-flex items-center justify-center gap-1.5 px-2.5 py-2 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg cursor-pointer"
                >
                  <Settings className="w-3.5 h-3.5" />
                  Ajustes
                </button>
                <button
                  type="button"
                  onClick={handleSignOut}
                  className="inline-flex items-center justify-center gap-1.5 px-2.5 py-2 text-xs font-medium text-rose-700 border border-rose-200 rounded-lg cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  Salir
                </button>
              </div>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 lg:pl-60 min-w-0 flex flex-col">
        <OfflineIndicator />

        {/* Clean Top Header */}
        <header className="h-14 lg:h-16 bg-white border-b border-slate-200 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-3 sticky top-0 z-20">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Abrir navegación"
              className="relative lg:hidden p-2 -ml-2 rounded-lg text-slate-600 hover:bg-slate-100 cursor-pointer"
            >
              <Menu className="w-5 h-5" />
              {pendingUsersCount > 0 && (
                <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-amber-500 ring-2 ring-white" />
              )}
            </button>
            <div className="flex items-center gap-2 text-sm truncate">
              <span className="text-slate-400 hidden sm:inline truncate max-w-[240px]" title={reportTitle}>
                {reportTitle}
              </span>
              <span className="text-slate-300 hidden sm:inline">/</span>
              <h1 className="font-display font-semibold text-slate-900 truncate">
                {currentNavLabel}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <ThemePaletteControl compact />
            <TextScaleControl compact />
            <PWAInstallButton compact className="lg:hidden" />
            {activeTab !== 'users' && (
              <button
                type="button"
                onClick={() => openNewTransaction('expense')}
                className="inline-flex items-center gap-1.5 px-3 sm:px-4 py-2 text-xs sm:text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <Plus className="w-4 h-4" />
                <span className="hidden xs:inline sm:inline">Nuevo movimiento</span>
                <span className="sm:hidden">Nuevo</span>
              </button>
            )}
          </div>
        </header>

        {/* Main Viewport */}
        <main className="flex-1 w-full max-w-[1360px] mx-auto px-4 sm:px-6 lg:px-8 py-5 sm:py-6 pb-24 lg:pb-8 space-y-6">
          {/* Persistent Period Bar across financial views */}
          {activeTab !== 'users' && (
            <div className="bg-white border border-slate-200 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2.5 min-w-0">
                <Calendar className="w-4 h-4 text-emerald-700 shrink-0" />
                <label htmlFor="period-select" className="text-xs font-medium text-slate-500">
                  Período activo:
                </label>
                <select
                  id="period-select"
                  value={selectedPeriodId || 'all'}
                  onChange={(e) => handleSelectPeriodDropdown(e.target.value)}
                  className="px-3 py-1.5 text-xs font-semibold text-slate-900 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-emerald-600"
                >
                  {periods.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                  <option value="all">Todos los períodos (histórico)</option>
                </select>

                {activePeriod && (
                  <span className="text-xs font-mono-num text-slate-500">
                    {formatPeriodRange(activePeriod.startDate, activePeriod.endDate)} ·{' '}
                    {getDaysInPeriod(activePeriod.startDate, activePeriod.endDate)} días
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {activePeriod && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingPeriod(activePeriod);
                      setPeriodModalOpen(true);
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-600 border border-slate-200 rounded-lg hover:text-slate-900 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    Editar período
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setEditingPeriod(null);
                    setPeriodModalOpen(true);
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Nuevo período
                </button>
                <button
                  type="button"
                  onClick={() => setHideAmounts((v) => !v)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-600 border border-slate-200 rounded-lg hover:text-slate-900 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
                >
                  {hideAmounts ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                  {hideAmounts ? 'Mostrar' : 'Ocultar'}
                </button>
              </div>
            </div>
          )}

          {activeTab === 'dashboard' && (
            <DashboardView
              transactions={periodTransactions}
              allTransactionsCount={transactions.length}
              budgets={periodBudgets}
              activePeriod={activePeriod}
              currency={currency}
              hideAmounts={hideAmounts}
              periodLabel={periodLabel}
              loading={dataLoading}
              onAddTransaction={(t) => openNewTransaction(t)}
              onEditTransaction={openEditTransaction}
              onNavigate={setActiveTab}
              onSeedSample={handleSeedSample}
              seeding={seeding}
              onQuickExportExcel={() => handleQuickExportExcel()}
              onQuickExportPDF={() => handleQuickExportPDF()}
            />
          )}

          {activeTab === 'transactions' && (
            <TransactionsView
              transactions={periodTransactions}
              categories={allCategories}
              currency={currency}
              hideAmounts={hideAmounts}
              initialTagFilter={inspectTagFilter}
              onClearInitialTag={() => setInspectTagFilter('')}
              onAddTransaction={(t) => openNewTransaction(t)}
              onEditTransaction={openEditTransaction}
              onDuplicateTransaction={handleDuplicateTransaction}
              onDeleteTransaction={handleDeleteTransaction}
              onToggleStatus={handleToggleStatus}
              onExportFilteredExcel={(list) => handleQuickExportExcel(list)}
              onExportFilteredPDF={(list) => handleQuickExportPDF(list)}
            />
          )}

          {activeTab === 'budgets' && (
            <BudgetsView
              activePeriod={activePeriod}
              budgets={periodBudgets}
              transactions={periodTransactions}
              categories={allCategories}
              currency={currency}
              hideAmounts={hideAmounts}
              onCreateBudget={handleCreateBudget}
              onUpdateBudget={handleUpdateBudget}
              onDeleteBudget={handleDeleteBudget}
              onAddExpenseForBudget={(bId) => openNewTransaction('expense', bId)}
              onOpenBalancesTab={() => setActiveTab('balances')}
            />
          )}

          {activeTab === 'balances' && (
            <BudgetBalancesView
              activePeriod={activePeriod}
              budgets={periodBudgets}
              transactions={periodTransactions}
              currency={currency}
              hideAmounts={hideAmounts}
              onAddExpenseForBudget={(bId) => openNewTransaction('expense', bId || '')}
              onEditTransaction={openEditTransaction}
              onNavigateBudgets={() => setActiveTab('budgets')}
              onExportExcel={() => handleQuickExportExcel()}
            />
          )}

          {activeTab === 'savings' && (
            <SavingsView
              userScopeKey={firebaseUser?.uid || localUser?.uid || 'default'}
              activePeriod={activePeriod}
              periodTransactions={periodTransactions}
              allTransactions={mergedTransactions}
              currency={currency}
              hideAmounts={hideAmounts}
              onSaveTransaction={handleSaveTransaction}
              onEditTransaction={openEditTransaction}
              onDeleteTransaction={handleDeleteTransaction}
              onExportExcel={(list) => handleQuickExportExcel(list)}
            />
          )}

          {activeTab === 'tags' && (
            <TagsAndCategoriesView
              tags={userTags}
              categories={allCategories}
              transactions={periodTransactions}
              currency={currency}
              hideAmounts={hideAmounts}
              onCreateTag={handleCreateTag}
              onUpdateTag={handleUpdateTag}
              onDeleteTag={handleDeleteTag}
              onCreateCategory={handleCreateCategoryFull}
              onDeleteCategory={handleDeleteCategory}
              onInspectTag={handleInspectTag}
            />
          )}

          {activeTab === 'reports' && (
            <ReportsView
              transactions={mergedTransactions}
              budgets={budgets}
              periods={periods}
              activePeriod={activePeriod}
              categories={allCategories}
              currency={currency}
              hideAmounts={hideAmounts}
              userName={reportTitle}
            />
          )}

          {activeTab === 'users' && isAdmin && sessionMode === 'local' && localUser && (
            <AdminUsersView
              currentAdminUid={localUser.uid}
              onNotify={showToast}
            />
          )}

          {activeTab === 'users' && isAdmin && sessionMode === 'firebase' && firebaseUser && (
            <FirebaseAdminUsersView
              currentAdminUid={firebaseUser.uid}
              users={firebaseUsers}
              onNotify={showToast}
            />
          )}
        </main>
      </div>

      {/* Transaction Slide-Over Modal */}
      <TransactionModal
        open={txModalOpen}
        onClose={() => {
          setTxModalOpen(false);
          setEditingTx(null);
          setTxModalDefaultBudgetId('');
        }}
        onSave={handleSaveTransaction}
        onQuickCreateCategory={handleQuickCreateCategory}
        categories={allCategories}
        userTags={userTags}
        activePeriod={activePeriod}
        periodBudgets={periodBudgets}
        periodTransactions={periodTransactions}
        currency={currency}
        editingTransaction={editingTx}
        defaultType={txModalDefaultType}
        defaultBudgetId={txModalDefaultBudgetId}
      />

      {/* Period Create / Edit Modal */}
      <PeriodSetupModal
        open={periodModalOpen}
        mode="modal"
        editingPeriod={editingPeriod}
        canDelete={periods.length > 1}
        onClose={() => {
          setPeriodModalOpen(false);
          setEditingPeriod(null);
        }}
        onSave={handleSavePeriod}
        onDelete={handleDeletePeriod}
      />

      {/* Settings Modal */}
      <SettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        profile={profile}
        sessionMode={sessionMode}
        accountLabel={accountLabel}
        onSaveProfile={handleSaveProfile}
      />

      {/* Mobile Bottom Navigation Bar */}
      <nav
        aria-label="Navegación móvil"
        className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-white/95 backdrop-blur border-t border-slate-200 pb-[env(safe-area-inset-bottom)]"
      >
        <div className="grid grid-cols-5 h-16">
          {[
            { id: 'dashboard' as NavTab, label: 'Resumen', icon: LayoutDashboard },
            { id: 'transactions' as NavTab, label: 'Movim.', icon: ArrowLeftRight },
            { id: 'savings' as NavTab, label: 'Ahorro', icon: Landmark },
            { id: 'budgets' as NavTab, label: 'Presup.', icon: PiggyBank },
          ].map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`flex flex-col items-center justify-center gap-1 font-medium transition-colors cursor-pointer ${
                  active ? 'text-slate-950' : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                <Icon className={`w-5 h-5 ${active ? 'text-emerald-700' : ''}`} />
                <span className="mobile-nav-label text-xs truncate max-w-[70px]">{item.label}</span>
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            className={`flex flex-col items-center justify-center gap-1 font-medium transition-colors cursor-pointer ${
              activeTab === 'balances' ||
              activeTab === 'tags' ||
              activeTab === 'reports' ||
              activeTab === 'users'
                ? 'text-slate-950'
                : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            <Menu className="w-5 h-5" />
            <span className="mobile-nav-label text-xs">Más</span>
          </button>
        </div>
      </nav>

      {/* Subtle Bottom-Right Toast */}
      {toast && (
        <div className="fixed bottom-20 lg:bottom-5 right-4 lg:right-5 z-50 px-4 py-2.5 rounded-lg bg-slate-900 text-white text-xs font-medium shadow-lg max-w-[calc(100vw-2rem)]">
          {toast}
        </div>
      )}
    </div>
  );
}
