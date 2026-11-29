import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, signOut, User } from 'firebase/auth';
import {
  ArrowLeftRight,
  Eye,
  EyeOff,
  FileBarChart2,
  LayoutDashboard,
  LogOut,
  Menu,
  PiggyBank,
  Plus,
  Settings,
  Tags,
  X,
} from 'lucide-react';
import { auth } from './lib/firebase';
import {
  BudgetInput,
  TransactionInput,
  createBudget,
  createCategory,
  createTag,
  createTransaction,
  deleteBudget,
  deleteCategory,
  deleteTag,
  deleteTransaction,
  ensureUserProfile,
  seedSampleData,
  subscribeBudgets,
  subscribeCategories,
  subscribeTags,
  subscribeTransactions,
  subscribeUserProfile,
  toggleTransactionStatus,
  updateBudget,
  updateTag,
  updateTransaction,
  updateUserProfile,
} from './lib/financeService';
import {
  createLocalBudget,
  createLocalCategory,
  createLocalTag,
  createLocalTransaction,
  deleteLocalBudget,
  deleteLocalCategory,
  deleteLocalTag,
  deleteLocalTransaction,
  fetchLocalWorkspaceData,
  LocalUser,
  LocalWorkspaceData,
  logoutLocalAccount,
  seedLocalSampleData,
  toggleLocalTransactionStatus,
  updateLocalBudget,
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
  TagItem,
  Transaction,
  TransactionStatus,
  TransactionType,
  UserProfile,
  formatMonthLabel,
  getCurrentMonthISO,
  getTodayISO,
} from './types/finance';
import { AuthScreen } from './components/AuthScreen';
import { DashboardView } from './components/DashboardView';
import { TransactionsView } from './components/TransactionsView';
import { BudgetsView } from './components/BudgetsView';
import { TagsAndCategoriesView } from './components/TagsAndCategoriesView';
import { ReportsView } from './components/ReportsView';
import { TransactionModal } from './components/TransactionModal';
import { SettingsModal } from './components/SettingsModal';

type NavTab = 'dashboard' | 'transactions' | 'budgets' | 'tags' | 'reports';

const NAV_ITEMS: { id: NavTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'dashboard', label: 'Resumen', icon: LayoutDashboard },
  { id: 'transactions', label: 'Movimientos', icon: ArrowLeftRight },
  { id: 'budgets', label: 'Presupuesto', icon: PiggyBank },
  { id: 'tags', label: 'Etiquetas', icon: Tags },
  { id: 'reports', label: 'Reportes', icon: FileBarChart2 },
];

export default function App() {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [localUser, setLocalUser] = useState<LocalUser | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [emailVerifiedFlag, setEmailVerifiedFlag] = useState(false);

  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [budgets, setBudgets] = useState<Budget[]>([]);
  const [userTags, setUserTags] = useState<TagItem[]>([]);
  const [customCategories, setCustomCategories] = useState<CategoryItem[]>([]);
  const [dataLoading, setDataLoading] = useState(true);
  const [fatalError, setFatalError] = useState<Error | null>(null);

  const [activeTab, setActiveTab] = useState<NavTab>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [selectedMonth, setSelectedMonth] = useState<string>(getCurrentMonthISO());
  const [hideAmounts, setHideAmounts] = useState(false);
  const [inspectTagFilter, setInspectTagFilter] = useState('');

  const [txModalOpen, setTxModalOpen] = useState(false);
  const [txModalDefaultType, setTxModalDefaultType] = useState<TransactionType>('expense');
  const [editingTx, setEditingTx] = useState<Transaction | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  if (fatalError) {
    throw fatalError;
  }

  const sessionMode: 'local' | 'firebase' | null = localUser
    ? 'local'
    : firebaseUser && emailVerifiedFlag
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

  // Listen to Firebase Auth state
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (nextUser) => {
      setFirebaseUser(nextUser);
      setEmailVerifiedFlag(Boolean(nextUser?.emailVerified));
      setAuthReady(true);
      if (!nextUser && !localUser) {
        setProfile(null);
        setTransactions([]);
        setBudgets([]);
        setUserTags([]);
        setCustomCategories([]);
        setDataLoading(false);
      }
    });
    return () => unsub();
  }, [localUser]);

  const handleVerifiedRefresh = useCallback(async () => {
    if (!auth.currentUser) return;
    await auth.currentUser.reload();
    await auth.currentUser.getIdToken(true);
    setEmailVerifiedFlag(Boolean(auth.currentUser.emailVerified));
  }, []);

  const refreshLocalWorkspace = useCallback(async () => {
    const data = await fetchLocalWorkspaceData();
    setProfile(data.profile);
    setLocalUser(data.profile);
    setTransactions(data.transactions);
    setBudgets(data.budgets);
    setUserTags(data.tags);
    setCustomCategories(data.categories);
    setDataLoading(false);
  }, []);

  const handleLocalAuthSuccess = useCallback(
    async (user: LocalUser, initialWorkspace?: LocalWorkspaceData) => {
      setLocalUser(user);
      setProfile(user);
      if (initialWorkspace) {
        setProfile(initialWorkspace.profile);
        setLocalUser(initialWorkspace.profile);
        setTransactions(initialWorkspace.transactions);
        setBudgets(initialWorkspace.budgets);
        setUserTags(initialWorkspace.tags);
        setCustomCategories(initialWorkspace.categories);
        setDataLoading(false);
        return;
      }
      setDataLoading(true);
      try {
        await refreshLocalWorkspace();
      } catch (err) {
        setFatalError(err instanceof Error ? err : new Error(String(err)));
      }
    },
    [refreshLocalWorkspace]
  );

  // Firebase real-time sync when signed in with Firebase
  useEffect(() => {
    if (!authReady || sessionMode !== 'firebase' || !firebaseUser) return;

    let cancelled = false;
    let unsubProfile: (() => void) | undefined;
    let unsubTx: (() => void) | undefined;
    let unsubBudgets: (() => void) | undefined;
    let unsubTags: (() => void) | undefined;
    let unsubCats: (() => void) | undefined;

    setDataLoading(true);

    (async () => {
      try {
        const ensured = await ensureUserProfile(firebaseUser);
        if (cancelled) return;
        setProfile(ensured);

        const onErr = (err: Error) => {
          if (!cancelled) setFatalError(err);
        };

        unsubProfile = subscribeUserProfile(
          firebaseUser.uid,
          (p) => {
            if (p) setProfile(p);
          },
          onErr
        );
        unsubTx = subscribeTransactions(
          firebaseUser.uid,
          (list) => {
            setTransactions(list);
            setDataLoading(false);
          },
          onErr
        );
        unsubBudgets = subscribeBudgets(firebaseUser.uid, setBudgets, onErr);
        unsubTags = subscribeTags(firebaseUser.uid, setUserTags, onErr);
        unsubCats = subscribeCategories(firebaseUser.uid, setCustomCategories, onErr);
      } catch (err) {
        if (!cancelled) {
          setFatalError(err instanceof Error ? err : new Error(String(err)));
        }
      }
    })();

    return () => {
      cancelled = true;
      unsubProfile?.();
      unsubTx?.();
      unsubBudgets?.();
      unsubTags?.();
      unsubCats?.();
    };
  }, [authReady, sessionMode, firebaseUser]);

  const handleSignOut = async () => {
    if (sessionMode === 'local') {
      await logoutLocalAccount();
      setLocalUser(null);
      setProfile(null);
      setTransactions([]);
      setBudgets([]);
      setUserTags([]);
      setCustomCategories([]);
      setActiveTab('dashboard');
    } else {
      await signOut(auth);
    }
  };

  const allCategories = useMemo(
    () => [...DEFAULT_CATEGORIES, ...customCategories],
    [customCategories]
  );

  const availableMonths = useMemo(() => {
    const set = new Set<string>();
    const current = getCurrentMonthISO();
    set.add(current);

    const now = new Date();
    const prev = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const prevStr = `${prev.getFullYear()}-${String(prev.getMonth() + 1).padStart(2, '0')}`;
    set.add(prevStr);

    transactions.forEach((t) => {
      if (t.date.length >= 7) set.add(t.date.slice(0, 7));
    });

    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [transactions]);

  const periodTransactions = useMemo(() => {
    if (selectedMonth === 'all') return transactions;
    return transactions.filter((t) => t.date.startsWith(selectedMonth));
  }, [transactions, selectedMonth]);

  const periodLabel =
    selectedMonth === 'all' ? 'Todo el histórico' : formatMonthLabel(selectedMonth);

  const currency: CurrencyCode = profile?.currency || 'PEN';
  const displayName =
    profile?.displayName ||
    localUser?.displayName ||
    firebaseUser?.displayName ||
    firebaseUser?.email?.split('@')[0] ||
    'Usuario';
  const accountLabel =
    sessionMode === 'local'
      ? `@${localUser?.username || 'usuario'}`
      : firebaseUser?.email || '';

  const openNewTransaction = (type: TransactionType = 'expense') => {
    setEditingTx(null);
    setTxModalDefaultType(type);
    setTxModalOpen(true);
  };

  const openEditTransaction = (tx: Transaction) => {
    setEditingTx(tx);
    setTxModalDefaultType(tx.type);
    setTxModalOpen(true);
  };

  const handleSaveTransaction = async (input: TransactionInput, editingId?: string) => {
    if (sessionMode === 'local') {
      if (editingId) {
        await updateLocalTransaction(editingId, input);
        showToast('Movimiento actualizado.');
      } else {
        await createLocalTransaction(input);
        showToast(input.type === 'income' ? 'Ingreso registrado.' : 'Gasto registrado.');
      }
      await refreshLocalWorkspace();
      return;
    }

    if (!firebaseUser) return;
    if (editingId) {
      await updateTransaction(firebaseUser.uid, editingId, input);
      showToast('Movimiento actualizado.');
    } else {
      await createTransaction(firebaseUser.uid, input);
      showToast(input.type === 'income' ? 'Ingreso registrado.' : 'Gasto registrado.');
    }
  };

  const handleDuplicateTransaction = async (tx: Transaction) => {
    const dupInput: TransactionInput = {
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
      showToast('Movimiento eliminado.');
      return;
    }
    if (!firebaseUser) return;
    await deleteTransaction(firebaseUser.uid, txId);
    showToast('Movimiento eliminado.');
  };

  const handleToggleStatus = async (txId: string, nextStatus: TransactionStatus) => {
    if (sessionMode === 'local') {
      await toggleLocalTransactionStatus(txId, nextStatus);
      await refreshLocalWorkspace();
      showToast(nextStatus === 'confirmed' ? 'Marcado como confirmado.' : 'Marcado como pendiente.');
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
      showToast('Presupuesto creado.');
      return;
    }
    if (!firebaseUser) return;
    await createBudget(firebaseUser.uid, input);
    showToast('Presupuesto creado.');
  };

  const handleUpdateBudget = async (id: string, input: BudgetInput) => {
    if (sessionMode === 'local') {
      await updateLocalBudget(id, input);
      await refreshLocalWorkspace();
      showToast('Presupuesto actualizado.');
      return;
    }
    if (!firebaseUser) return;
    await updateBudget(firebaseUser.uid, id, input);
    showToast('Presupuesto actualizado.');
  };

  const handleDeleteBudget = async (id: string) => {
    if (sessionMode === 'local') {
      await deleteLocalBudget(id);
      await refreshLocalWorkspace();
      showToast('Presupuesto eliminado.');
      return;
    }
    if (!firebaseUser) return;
    await deleteBudget(firebaseUser.uid, id);
    showToast('Presupuesto eliminado.');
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
        await seedSampleData(firebaseUser.uid);
      }
      setSelectedMonth(getCurrentMonthISO());
      showToast('Se cargaron movimientos, presupuestos y etiquetas de ejemplo.');
    } finally {
      setSeeding(false);
    }
  };

  const handleQuickExportExcel = (customList?: Transaction[]) => {
    exportReportToExcel({
      transactions: customList ?? periodTransactions,
      budgets,
      periodLabel,
      currency,
      userName: displayName,
    });
    showToast('Reporte Excel (.xlsx) descargado.');
  };

  const handleQuickExportPDF = (customList?: Transaction[]) => {
    exportReportToPDF({
      transactions: customList ?? periodTransactions,
      budgets,
      periodLabel,
      currency,
      userName: displayName,
    });
    showToast('Reporte PDF (.pdf) descargado.');
  };

  const handleInspectTag = (tagName: string) => {
    setInspectTagFilter(tagName);
    setSelectedMonth('all');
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
    if (firebaseUser && !emailVerifiedFlag) {
      return (
        <AuthScreen
          unverifiedUser={firebaseUser}
          onVerifiedRefresh={handleVerifiedRefresh}
          onLocalAuthSuccess={handleLocalAuthSuccess}
        />
      );
    }
    return <AuthScreen onLocalAuthSuccess={handleLocalAuthSuccess} />;
  }

  const currentNavLabel = NAV_ITEMS.find((i) => i.id === activeTab)?.label || 'Resumen';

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
          {NAV_ITEMS.map((item) => {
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
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Account Footer */}
        <div className="p-4 border-t border-slate-200 space-y-3">
          <div className="px-2">
            <p className="text-xs font-semibold text-slate-900 truncate">{displayName}</p>
            <p className="text-[11px] text-slate-500 truncate">{accountLabel}</p>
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
            className="w-64 h-full bg-white border-r border-slate-200 flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="h-14 px-5 flex items-center justify-between border-b border-slate-200">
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
            <nav className="flex-1 px-3 py-4 space-y-1">
              {NAV_ITEMS.map((item) => {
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
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
            <div className="p-4 border-t border-slate-200 space-y-2.5">
              <div className="px-1">
                <p className="text-xs font-semibold text-slate-900 truncate">{displayName}</p>
                <p className="text-[11px] text-slate-500 truncate">{accountLabel}</p>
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
        {/* Clean Top Header */}
        <header className="h-14 lg:h-16 bg-white border-b border-slate-200 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4 sticky top-0 z-20">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Abrir navegación"
              className="lg:hidden p-2 -ml-2 rounded-lg text-slate-600 hover:bg-slate-100 cursor-pointer"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm truncate">
              <span className="text-slate-400 hidden sm:inline">Finanzas</span>
              <span className="text-slate-300 hidden sm:inline">/</span>
              <h1 className="font-display font-semibold text-slate-900 truncate">
                {currentNavLabel}
              </h1>
            </div>
          </div>

          <button
            type="button"
            onClick={() => openNewTransaction('expense')}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            Nuevo movimiento
          </button>
        </header>

        {/* Main Viewport */}
        <main className="flex-1 w-full max-w-[1360px] mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
          {/* Workspace Toolbar (Period & Privacy Toggle) */}
          {activeTab !== 'reports' && (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <label htmlFor="period-select" className="text-xs font-medium text-slate-500">
                  Periodo:
                </label>
                <select
                  id="period-select"
                  value={selectedMonth}
                  onChange={(e) => setSelectedMonth(e.target.value)}
                  className="px-3 py-1.5 text-xs font-medium text-slate-900 bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-emerald-600"
                >
                  {availableMonths.map((m) => (
                    <option key={m} value={m}>
                      {formatMonthLabel(m)}
                    </option>
                  ))}
                  <option value="all">Todo el histórico</option>
                </select>
              </div>

              <button
                type="button"
                onClick={() => setHideAmounts((v) => !v)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-600 bg-white border border-slate-200 rounded-lg hover:text-slate-900 hover:bg-slate-50 transition-colors cursor-pointer whitespace-nowrap"
              >
                {hideAmounts ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                {hideAmounts ? 'Mostrar montos' : 'Ocultar montos'}
              </button>
            </div>
          )}

          {activeTab === 'dashboard' && (
            <DashboardView
              transactions={periodTransactions}
              allTransactionsCount={transactions.length}
              budgets={budgets}
              currency={currency}
              hideAmounts={hideAmounts}
              periodLabel={periodLabel}
              selectedMonth={selectedMonth}
              loading={dataLoading}
              onAddTransaction={openNewTransaction}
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
              onAddTransaction={openNewTransaction}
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
              budgets={budgets}
              transactions={transactions}
              categories={allCategories}
              currency={currency}
              hideAmounts={hideAmounts}
              selectedMonth={selectedMonth}
              onCreateBudget={handleCreateBudget}
              onUpdateBudget={handleUpdateBudget}
              onDeleteBudget={handleDeleteBudget}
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
              transactions={transactions}
              budgets={budgets}
              categories={allCategories}
              currency={currency}
              hideAmounts={hideAmounts}
              userName={displayName}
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
        }}
        onSave={handleSaveTransaction}
        onQuickCreateCategory={handleQuickCreateCategory}
        categories={allCategories}
        userTags={userTags}
        currency={currency}
        editingTransaction={editingTx}
        defaultType={txModalDefaultType}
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

      {/* Subtle Bottom-Right Toast */}
      {toast && (
        <div className="fixed bottom-5 right-5 z-50 px-4 py-2.5 rounded-lg bg-slate-900 text-white text-xs font-medium shadow-lg">
          {toast}
        </div>
      )}
    </div>
  );
}
