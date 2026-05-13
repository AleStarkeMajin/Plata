import React, { useState, useEffect, useMemo } from 'react';
import { 
  Plus, 
  Minus, 
  TrendingUp, 
  TrendingDown, 
  PiggyBank, 
  ArrowUpRight, 
  ArrowDownLeft, 
  BarChart3, 
  CreditCard, 
  Target, 
  RefreshCcw,
  LogOut,
  Wallet,
  Settings,
  Trash2
} from 'lucide-react';
import { 
  BarChart, 
  Bar, 
  XAxis, 
  YAxis, 
  CartesianGrid, 
  Tooltip, 
  ResponsiveContainer, 
  PieChart, 
  Pie, 
  Cell,
  LineChart,
  Line,
} from 'recharts';
import { motion, AnimatePresence } from 'motion/react';
import { format, subMonths, startOfMonth, endOfMonth, isWithinInterval, parseISO } from 'date-fns';
import { Toaster, toast } from 'sonner';
import { auth, db, handleFirestoreError, OperationType } from './lib/firebase';
import { 
  GoogleAuthProvider, 
  signInWithPopup, 
  signOut, 
  onAuthStateChanged,
  User
} from 'firebase/auth';
import { 
  collection, 
  query, 
  where, 
  orderBy, 
  onSnapshot, 
  addDoc, 
  setDoc,
  deleteDoc, 
  doc, 
  updateDoc,
  serverTimestamp,
  Timestamp 
} from 'firebase/firestore';
import { Transaction, Goal, TransactionType, TransactionAllocation, Currency } from './types';
import { USD_EXCHANGE_RATE } from './constants';

const COLORS = ['#6366f1', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6', '#ec4899', '#06b6d4'];

const CATEGORIES = {
  income: ['Sueldo', 'Venta', 'Intereses', 'Regalo', 'Laboral', 'Otro'],
  expense: ['Comida', 'Renta', 'Transporte', 'Entretenimiento', 'Salud', 'Educación', 'Servicios', 'Ingredientes', 'Laboral', 'Otro']
};

const formatVES = (amt: number) => `Bs. ${amt.toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const formatUSD = (amt: number) => `$ ${ (amt / USD_EXCHANGE_RATE).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) }`;

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [goals, setGoals] = useState<Goal[]>([]);
  const [exchangeRate, setExchangeRate] = useState(USD_EXCHANGE_RATE);

  const savingsGoals = useMemo(() => goals.filter(g => !g.isRecurring), [goals]);
  const recurringPayments = useMemo(() => goals.filter(g => g.isRecurring), [goals]);

  // Form states
  const [showAddForm, setShowAddForm] = useState(false);
  const [showGoalForm, setShowGoalForm] = useState(false);
  const [showRecurringForm, setShowRecurringForm] = useState(false);
  const [showRateForm, setShowRateForm] = useState(false);
  const [showAllTransactions, setShowAllTransactions] = useState(false);
  const [selectedGoal, setSelectedGoal] = useState<Goal | null>(null);

  const formatVES = (amt: number) => `Bs. ${amt.toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const formatUSD = (amt: number) => `$ ${ amt.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) }`;
  const convertToUSD = (vesAmt: number) => `$ ${ (vesAmt / exchangeRate).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) }`;
  const convertToVES = (usdAmt: number) => `Bs. ${ (usdAmt * exchangeRate).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) }`;

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (u) => {
      setUser(u);
      setLoading(false);
    });
    return unsubscribe;
  }, []);

  useEffect(() => {
    if (!user) {
      setTransactions([]);
      setGoals([]);
      return;
    }

    const tQuery = query(
      collection(db, `users/${user.uid}/transactions`),
      orderBy('date', 'desc')
    );
    const stopTransactions = onSnapshot(tQuery, (snapshot) => {
      const data = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Transaction));
      setTransactions(data);
    }, (err) => handleFirestoreError(err, OperationType.LIST, `users/${user.uid}/transactions`));

    const gQuery = query(
      collection(db, `users/${user.uid}/goals`),
      orderBy('createdAt', 'desc')
    );
    const stopGoals = onSnapshot(gQuery, (snapshot) => {
      const data = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Goal));
      setGoals(data);
    }, (err) => handleFirestoreError(err, OperationType.LIST, `users/${user.uid}/goals`));

    // Listen for exchange rate setting
    const stopRate = onSnapshot(doc(db, `users/${user.uid}/settings`, 'exchangeRate'), (snap) => {
      if (snap.exists()) {
        setExchangeRate(snap.data().value);
      }
    });

    return () => {
      stopTransactions();
      stopGoals();
      stopRate();
    };
  }, [user]);

  const login = async () => {
    try {
      const provider = new GoogleAuthProvider();
      await signInWithPopup(auth, provider);
      toast.success('¡Bienvenido de nuevo!');
    } catch (err) {
      console.error(err);
      toast.error('Error al iniciar sesión');
    }
  };

  const logout = () => signOut(auth);

  const stats = useMemo(() => {
    let personalBalanceVES = 0;
    let personalBalanceUSD = 0;
    let laboralBalanceVES = 0;
    let laboralBalanceUSD = 0;

    let totalIncomeVES = 0;
    let totalIncomeUSD = 0;
    let totalExpensesVES = 0;
    let totalExpensesUSD = 0;

    const now = new Date();
    const startOfCurrentMonth = startOfMonth(now);
    const endOfCurrentMonth = endOfMonth(now);

    let monthlyIncomeVES = 0;
    let monthlyIncomeUSD = 0;
    let monthlyExpensesVES = 0;
    let monthlyExpensesUSD = 0;

    transactions.forEach(t => {
      const isCurrentMonth = isWithinInterval(parseISO(t.date), { start: startOfCurrentMonth, end: endOfCurrentMonth });
      const amount = t.amount;
      const currency = t.currency || Currency.VES;

      if (t.type === TransactionType.INCOME) {
        if (currency === Currency.VES) {
          totalIncomeVES += amount;
          if (isCurrentMonth) monthlyIncomeVES += amount;
          
          if (t.allocation === TransactionAllocation.PERSONAL) personalBalanceVES += amount;
          else if (t.allocation === TransactionAllocation.LABORAL) laboralBalanceVES += amount;
          else if (t.allocation === TransactionAllocation.SPLIT) {
            personalBalanceVES += amount / 2;
            laboralBalanceVES += amount / 2;
          }
        } else {
          totalIncomeUSD += amount;
          if (isCurrentMonth) monthlyIncomeUSD += amount;

          if (t.allocation === TransactionAllocation.PERSONAL) personalBalanceUSD += amount;
          else if (t.allocation === TransactionAllocation.LABORAL) laboralBalanceUSD += amount;
          else if (t.allocation === TransactionAllocation.SPLIT) {
            personalBalanceUSD += amount / 2;
            laboralBalanceUSD += amount / 2;
          }
        }
      } else {
        if (currency === Currency.VES) {
          totalExpensesVES += amount;
          if (isCurrentMonth) monthlyExpensesVES += amount;

          if (t.allocation === TransactionAllocation.PERSONAL) personalBalanceVES -= amount;
          else if (t.allocation === TransactionAllocation.LABORAL) laboralBalanceVES -= amount;
          else if (t.allocation === TransactionAllocation.SPLIT) {
            personalBalanceVES -= amount / 2;
            laboralBalanceVES -= amount / 2;
          }
        } else {
          totalExpensesUSD += amount;
          if (isCurrentMonth) monthlyExpensesUSD += amount;

          if (t.allocation === TransactionAllocation.PERSONAL) personalBalanceUSD -= amount;
          else if (t.allocation === TransactionAllocation.LABORAL) laboralBalanceUSD -= amount;
          else if (t.allocation === TransactionAllocation.SPLIT) {
            personalBalanceUSD -= amount / 2;
            laboralBalanceUSD -= amount / 2;
          }
        }
      }
    });

    const totalBalanceVES = personalBalanceVES + laboralBalanceVES;
    const totalBalanceUSD = personalBalanceUSD + laboralBalanceUSD;

    return {
      balanceVES: totalBalanceVES,
      balanceUSD: totalBalanceUSD,
      personalBalanceVES,
      personalBalanceUSD,
      laboralBalanceVES,
      laboralBalanceUSD,
      totalIncomeVES,
      totalIncomeUSD,
      totalExpensesVES,
      totalExpensesUSD,
      monthlyIncomeVES,
      monthlyIncomeUSD,
      monthlyExpensesVES,
      monthlyExpensesUSD,
    };
  }, [transactions, exchangeRate]);

  const chartData = useMemo(() => {
    const categoryData: Record<string, number> = {};
    transactions
      .filter(t => t.type === TransactionType.EXPENSE)
      .forEach(t => {
        const amount = t.currency === Currency.USD ? t.amount * exchangeRate : t.amount;
        categoryData[t.category] = (categoryData[t.category] || 0) + amount;
      });

    const pieChart = Object.entries(categoryData).map(([name, value]) => ({ name, value }));

    const trendData: Record<string, { income: number, expense: number }> = {};
    [...Array(6)].forEach((_, i) => {
      const d = subMonths(new Date(), 5 - i);
      const key = format(d, 'MMM');
      trendData[key] = { income: 0, expense: 0 };
    });

    transactions.forEach(t => {
      const date = parseISO(t.date);
      const key = format(date, 'MMM');
      const amount = t.currency === Currency.USD ? t.amount * exchangeRate : t.amount;
      if (trendData[key]) {
        if (t.type === TransactionType.INCOME) trendData[key].income += amount;
        else trendData[key].expense += amount;
      }
    });

    const barChart = Object.entries(trendData).map(([name, data]) => ({ name, ...data }));

    return { pieChart, barChart };
  }, [transactions, exchangeRate]);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-indigo-600"></div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-screen grid lg:grid-cols-2">
        <div className="hidden lg:flex bg-indigo-600 items-center justify-center p-12 text-white">
          <motion.div 
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            className="max-w-md space-y-6"
          >
            <div className="bg-white/10 p-3 rounded-2xl w-fit">
              <TrendingUp className="w-8 h-8" />
            </div>
            <h1 className="text-5xl font-bold tracking-tight">Finanzas Master</h1>
            <p className="text-xl text-indigo-100">
              Toma el control total de tu dinero. Ingresos, gastos, metas de ahorro y sincronización inteligente en un solo lugar.
            </p>
            <div className="flex gap-4">
              <div className="bg-white/10 p-4 rounded-3xl backdrop-blur-sm border border-white/10">
                <p className="text-sm opacity-80 uppercase tracking-widest font-semibold mb-1">Balance</p>
                <p className="text-2xl font-bold font-mono">$15,420.00</p>
              </div>
              <div className="bg-white/10 p-4 rounded-3xl backdrop-blur-sm border border-white/10">
                <p className="text-sm opacity-80 uppercase tracking-widest font-semibold mb-1">Ahorro</p>
                <p className="text-2xl font-bold font-mono">+$2,400.00</p>
              </div>
            </div>
          </motion.div>
        </div>
        <div className="flex flex-col items-center justify-center p-8 bg-white">
          <div className="w-full max-w-sm space-y-8">
            <div className="text-center">
              <h2 className="text-3xl font-bold">Bienvenido</h2>
              <p className="text-slate-500 mt-2">Inicia sesión para comenzar a gestionar tu capital.</p>
            </div>
            <button 
              onClick={login}
              className="w-full flex items-center justify-center gap-3 bg-white border border-slate-200 p-4 rounded-2xl hover:bg-slate-50 transition-all font-medium text-slate-700 shadow-sm"
            >
              <img src="https://www.google.com/favicon.ico" alt="Google" className="w-5 h-5" />
              Continuar con Google
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#f8fafc] pb-20">
      <header className="h-20 bg-white border-b border-slate-200 px-8 flex items-center justify-between sticky top-0 z-30">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 bg-indigo-600 rounded-xl flex items-center justify-center text-white shadow-lg shadow-indigo-200">
            <Wallet className="w-6 h-6" />
          </div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 hidden sm:block">Finanzas Pro</h1>
        </div>
        <div className="flex gap-6 items-center">
          <div className="text-right hidden sm:flex items-center gap-4">
            <div>
              <p className="text-[10px] text-slate-500 uppercase font-bold tracking-widest leading-none mb-1">Saldo Total</p>
              <div className="flex flex-col items-end">
                <p className="text-xl font-bold text-indigo-600 font-mono tracking-tighter">{formatVES(stats.balanceVES)}</p>
                <p className="text-xl font-bold text-slate-400 font-mono tracking-tighter">{formatUSD(stats.balanceUSD)}</p>
              </div>
            </div>
          </div>
          <div className="h-8 w-[1px] bg-slate-200 mx-2 hidden sm:block"></div>
          <div className="flex items-center gap-1 sm:gap-3">
            <button 
              onClick={() => setShowAddForm(true)}
              className="bg-indigo-600 hover:bg-indigo-700 text-white px-3 sm:px-5 py-2.5 rounded-xl font-semibold text-sm shadow-md shadow-indigo-100 transition-all hover:scale-[1.02] active:scale-[0.98]"
            >
              <span className="hidden sm:inline">+ Nuevo Movimiento</span>
              <span className="sm:hidden">+ Movimiento</span>
            </button>
            <button 
              onClick={() => setShowRateForm(true)}
              className="p-2 hover:bg-slate-100 text-slate-400 hover:text-slate-600 rounded-xl transition-all"
              title="Cambiar tasa del dólar"
            >
              <Settings className="w-5 h-5" />
            </button>
            <button 
              onClick={logout}
              className="p-2 hover:bg-slate-100 text-slate-400 hover:text-slate-600 rounded-xl transition-all"
            >
              <LogOut className="w-5 h-5" />
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto p-4 lg:p-8 grid grid-cols-12 gap-8">
        {/* Main Column */}
        <div className="col-span-12 lg:col-span-8 flex flex-col gap-8">
          {/* Dual Balance Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
            <motion.div 
              whileHover={{ y: -4 }}
              className="p-8 sleek-card bg-indigo-50/40 border-indigo-100 shadow-xl shadow-indigo-100/20"
            >
              <div className="flex items-center gap-3 mb-4">
                <div className="p-2 bg-indigo-600 rounded-lg shadow-md shadow-indigo-200">
                  <Wallet className="w-5 h-5 text-white" />
                </div>
                <p className="text-[10px] uppercase font-bold tracking-widest text-indigo-400">Saldo Personal</p>
              </div>
              <div className="space-y-1">
                <h3 className="text-3xl font-bold font-mono tracking-tighter text-indigo-950">{formatVES(stats.personalBalanceVES)}</h3>
                <h3 className="text-3xl font-bold font-mono tracking-tighter text-indigo-600">{formatUSD(stats.personalBalanceUSD)}</h3>
              </div>
              <p className="mt-4 text-[11px] text-indigo-400 font-medium tracking-tight">Balance destinado a gastos privados</p>
            </motion.div>

            <motion.div 
              whileHover={{ y: -4 }}
              className="p-8 sleek-card bg-slate-100/50 border-slate-200 shadow-xl shadow-slate-200/20"
            >
              <div className="flex items-center gap-3 mb-4">
                <div className="p-2 bg-slate-900 rounded-lg shadow-md shadow-slate-300">
                  <CreditCard className="w-5 h-5 text-white" />
                </div>
                <p className="text-[10px] uppercase font-bold tracking-widest text-slate-500">Saldo Laboral</p>
              </div>
              <div className="space-y-1">
                <h3 className="text-3xl font-bold font-mono tracking-tighter text-slate-950">{formatVES(stats.laboralBalanceVES)}</h3>
                <h3 className="text-3xl font-bold font-mono tracking-tighter text-slate-700">{formatUSD(stats.laboralBalanceUSD)}</h3>
              </div>
              <p className="mt-4 text-[11px] text-slate-500 font-medium tracking-tight">Presupuesto asignado para operaciones laborales</p>
            </motion.div>
          </div>

          {/* Summary Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
            <div className="bg-white p-6 rounded-2xl shadow-sm border border-slate-100">
              <p className="text-[10px] text-slate-400 font-bold mb-1 uppercase tracking-widest">Ingresos Mes</p>
              <p className="text-xl font-bold text-emerald-600 font-mono tracking-tighter">{formatVES(stats.monthlyIncomeVES)}</p>
              <p className="text-xl font-bold text-emerald-500/70 font-mono tracking-tighter">{formatUSD(stats.monthlyIncomeUSD)}</p>
            </div>
            <div className="bg-white p-6 rounded-2xl shadow-sm border border-slate-100">
              <p className="text-[10px] text-slate-400 font-bold mb-1 uppercase tracking-widest">Gastos Mes</p>
              <p className="text-xl font-bold text-rose-500 font-mono tracking-tighter">{formatVES(stats.monthlyExpensesVES)}</p>
              <p className="text-xl font-bold text-rose-400/70 font-mono tracking-tighter">{formatUSD(stats.monthlyExpensesUSD)}</p>
            </div>
          </div>

          {/* Historical Trend Chart */}
          <section className="sleek-card p-6 flex flex-col">
            <div className="flex justify-between items-center mb-8">
              <div>
                <h2 className="font-bold text-slate-800">Tendencia de Capital</h2>
                <p className="text-xs text-slate-400 font-medium">Histórico de últimos 6 meses</p>
              </div>
            </div>
            <div className="h-[300px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData.barChart} margin={{ top: 0, right: 0, left: -20, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                  <XAxis 
                    dataKey="name" 
                    axisLine={false} 
                    tickLine={false} 
                    tick={{ fill: '#94a3b8', fontSize: 10, fontWeight: 600 }} 
                    dy={10}
                  />
                  <YAxis 
                    axisLine={false} 
                    tickLine={false} 
                    tick={{ fill: '#94a3b8', fontSize: 10, fontWeight: 600 }} 
                  />
                  <Tooltip 
                    cursor={{ fill: '#f8fafc' }}
                    contentStyle={{ borderRadius: '12px', border: 'none', boxShadow: '0 10px 15px -3px rgb(0 0 0 / 0.1)' }}
                  />
                  <Bar dataKey="income" fill="#6366f1" radius={[4, 4, 0, 0]} barSize={20} />
                  <Bar dataKey="expense" fill="#e2e8f0" radius={[4, 4, 0, 0]} barSize={20} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </section>

          {/* Savings Goals */}
          <div className="sleek-card p-6">
            <div className="flex justify-between items-center mb-8">
              <h2 className="font-bold text-slate-800">Objetivos de Ahorro</h2>
              <button 
                onClick={() => setShowGoalForm(true)}
                className="text-xs font-bold text-indigo-600 hover:text-indigo-700 transition-colors"
              >
                + Nueva Meta
              </button>
            </div>
            <div className="space-y-8">
              {savingsGoals.map(goal => (
                <div key={goal.id} className="space-y-3">
                  <div className="flex justify-between text-sm items-center">
                    <div className="flex flex-col">
                      <span className="font-semibold text-slate-700">{goal.name}</span>
                      <span className="text-[9px] text-slate-400 font-bold uppercase tracking-wider">
                        Moneda: {goal.currency || Currency.VES}
                      </span>
                    </div>
                    <div className="text-right">
                      <span className="text-slate-400 font-mono text-[10px] block">
                        {goal.currency === Currency.USD 
                          ? `$ ${goal.currentAmount.toLocaleString()} / $ ${goal.targetAmount.toLocaleString()}`
                          : `${formatVES(goal.currentAmount)} / ${formatVES(goal.targetAmount)}`}
                      </span>
                      <span className="text-indigo-400 font-mono text-[9px] font-bold">
                        ({Math.round((goal.currentAmount / goal.targetAmount) * 100)}%)
                      </span>
                    </div>
                  </div>
                  <div className="h-2.5 w-full bg-slate-100 rounded-full overflow-hidden">
                    <motion.div 
                      initial={{ width: 0 }}
                      animate={{ width: `${Math.min(100, (goal.currentAmount / goal.targetAmount) * 100)}%` }}
                      className={`h-full ${goal.currentAmount >= goal.targetAmount ? 'bg-emerald-500' : 'bg-indigo-500'} rounded-full`}
                    />
                  </div>
                  {goal.currency === Currency.USD && (
                    <p className="text-[9px] text-slate-400 font-medium italic">
                      Equivalente actual: {formatVES(goal.currentAmount * exchangeRate)} / {formatVES(goal.targetAmount * exchangeRate)}
                    </p>
                  )}
                  <div className="flex justify-end gap-2">
                    <button 
                      onClick={async () => {
                        if (!user) return;
                        if (window.confirm(`¿Estás seguro de eliminar el objetivo "${goal.name}"?`)) {
                          try {
                            await deleteDoc(doc(db, `users/${user.uid}/goals/${goal.id}`));
                            toast.success('Objetivo eliminado');
                          } catch (err) {
                            handleFirestoreError(err, OperationType.DELETE, `users/${user.uid}/goals/${goal.id}`);
                          }
                        }
                      }}
                      className="text-[10px] font-bold bg-rose-50 hover:bg-rose-100 text-rose-500 hover:text-rose-600 px-3 py-1.5 rounded-lg transition-all flex items-center gap-1"
                    >
                      <Trash2 className="w-3 h-3" />
                      Eliminar
                    </button>
                    <button 
                      onClick={() => setSelectedGoal(goal)}
                      className="text-[10px] font-bold bg-slate-800 hover:bg-slate-700 text-white px-3 py-1.5 rounded-lg transition-all"
                    >
                      Asignar Capital
                    </button>
                  </div>
                </div>
              ))}
              {savingsGoals.length === 0 && (
                <div className="text-center py-12 text-slate-300 italic text-sm">No hay metas definidas</div>
              )}
            </div>
          </div>

          {/* Recurring Payments */}
          <div className="sleek-card p-6">
            <div className="flex justify-between items-center mb-8">
              <h2 className="font-bold text-slate-800">Pagos Recurrentes</h2>
              <button 
                onClick={() => setShowRecurringForm(true)}
                className="text-xs font-bold text-indigo-600 hover:text-indigo-700 transition-colors"
              >
                + Nuevo Pago
              </button>
            </div>
            <div className="space-y-8">
              {recurringPayments.map(goal => (
                <div key={goal.id} className="space-y-3">
                  <div className="flex justify-between text-sm items-center">
                    <div className="flex flex-col">
                      <span className="font-semibold text-slate-700">{goal.name}</span>
                      <span className="text-[9px] text-slate-400 font-bold uppercase tracking-wider">
                        Moneda: {goal.currency || Currency.VES}
                      </span>
                    </div>
                    <div className="text-right">
                      <span className="text-slate-400 font-mono text-[10px] block">
                        {goal.currency === Currency.USD 
                          ? `$ ${goal.currentAmount.toLocaleString()} / $ ${goal.targetAmount.toLocaleString()}`
                          : `${formatVES(goal.currentAmount)} / ${formatVES(goal.targetAmount)}`}
                      </span>
                      <span className="text-indigo-400 font-mono text-[9px] font-bold">
                        ({Math.round((goal.currentAmount / goal.targetAmount) * 100)}%)
                      </span>
                    </div>
                  </div>
                  <div className="h-2.5 w-full bg-slate-100 rounded-full overflow-hidden">
                    <motion.div 
                      initial={{ width: 0 }}
                      animate={{ width: `${Math.min(100, (goal.currentAmount / goal.targetAmount) * 100)}%` }}
                      className={`h-full ${goal.currentAmount >= goal.targetAmount ? 'bg-emerald-500' : 'bg-indigo-500'} rounded-full`}
                    />
                  </div>
                  {goal.currency === Currency.USD && (
                    <p className="text-[9px] text-slate-400 font-medium italic">
                      Equivalente actual: {formatVES(goal.currentAmount * exchangeRate)} / {formatVES(goal.targetAmount * exchangeRate)}
                    </p>
                  )}
                  <div className="flex justify-end gap-2">
                    <button 
                      onClick={async () => {
                        if (!user) return;
                        if (window.confirm(`¿Estás seguro de eliminar el pago "${goal.name}"?`)) {
                          try {
                            await deleteDoc(doc(db, `users/${user.uid}/goals/${goal.id}`));
                            toast.success('Pago eliminado');
                          } catch (err) {
                            handleFirestoreError(err, OperationType.DELETE, `users/${user.uid}/goals/${goal.id}`);
                          }
                        }
                      }}
                      className="text-[10px] font-bold bg-rose-50 hover:bg-rose-100 text-rose-500 hover:text-rose-600 px-3 py-1.5 rounded-lg transition-all flex items-center gap-1"
                    >
                      <Trash2 className="w-3 h-3" />
                      Eliminar
                    </button>
                    <button 
                      onClick={async () => {
                        if (!user) return;
                        if (window.confirm(`¿Ya realizaste el pago de "${goal.name}" y quieres resetearlo a cero?`)) {
                          try {
                            await updateDoc(doc(db, `users/${user.uid}/goals/${goal.id}`), { currentAmount: 0 });
                            toast.success('Pago reseteado con éxito');
                          } catch (err) {
                            handleFirestoreError(err, OperationType.UPDATE, `users/${user.uid}/goals/${goal.id}`);
                          }
                        }
                      }}
                      className="text-[10px] font-bold bg-emerald-50 hover:bg-emerald-100 text-emerald-600 hover:text-emerald-700 px-3 py-1.5 rounded-lg transition-all flex items-center gap-1"
                    >
                      <RefreshCcw className="w-3 h-3" />
                      Resetear
                    </button>
                    <button 
                      onClick={() => setSelectedGoal(goal)}
                      className="text-[10px] font-bold bg-slate-800 hover:bg-slate-700 text-white px-3 py-1.5 rounded-lg transition-all"
                    >
                      Asignar Capital
                    </button>
                  </div>
                </div>
              ))}
              {recurringPayments.length === 0 && (
                <div className="text-center py-12 text-slate-300 italic text-sm">No hay pagos recurrentes definidos</div>
              )}
            </div>
          </div>
        </div>

        {/* Sidebar Column */}
        <div className="col-span-12 lg:col-span-4 flex flex-col gap-6">
          {/* Expenses by Category List */}
          <div className="sleek-card p-6 flex flex-col">
            <h2 className="font-bold text-slate-800 mb-6">Gastos por Categoría</h2>
            <div className="space-y-6 flex-1">
              {chartData.pieChart.map((item, index) => (
                <div key={item.name} className="flex items-center gap-4">
                  <div className="w-3 h-3 rounded-full shrink-0" style={{ backgroundColor: COLORS[index % COLORS.length] }}></div>
                  <div className="flex-1">
                    <div className="flex justify-between text-[11px] mb-1">
                      <span className="font-bold uppercase text-slate-500 tracking-wider whitespace-nowrap overflow-hidden text-ellipsis max-w-[120px]">{item.name}</span>
                      <span className="font-bold text-slate-900">{formatVES(item.value)}</span>
                    </div>
                    <div className="w-full bg-slate-100 h-2 rounded-full overflow-hidden">
                      <motion.div 
                        initial={{ width: 0 }}
                        animate={{ width: `${Math.min(100, (item.value / stats.totalExpenses) * 100)}%` }}
                        className="h-full" 
                        style={{ backgroundColor: COLORS[index % COLORS.length] }}
                      />
                    </div>
                  </div>
                </div>
              ))}
              {chartData.pieChart.length === 0 && (
                <div className="text-center py-8 text-slate-300 text-xs italic">Sin datos de gastos</div>
              )}
            </div>

            <div className="mt-12">
              <div className="h-16 w-full flex items-end justify-between gap-1 px-1">
                  {[30, 45, 60, 50, 80, 95].map((h, i) => (
                    <motion.div 
                      key={i}
                      initial={{ height: 0 }}
                      animate={{ height: `${h}%` }}
                      className={`w-full bg-indigo-${(i + 1) * 100} rounded-t transition-all active:bg-indigo-600`}
                      style={{ backgroundColor: `rgba(99, 102, 241, ${0.1 + (i * 0.15)})` }}
                    />
                  ))}
              </div>
              <p className="text-[10px] text-center text-slate-400 mt-3 font-bold uppercase tracking-widest">Tendencia Semanal</p>
            </div>
          </div>

          {/* Recent List within Sidebar or bottom of main? - Let's put a simplified version in sidebar */}
          <div className="sleek-card p-6">
            <h2 className="font-bold text-slate-800 mb-4">Actividad</h2>
            <div className="space-y-4">
              {transactions.slice(0, 3).map(t => (
                <div key={t.id} className="flex items-center gap-3">
                  <div className={`p-2 rounded-lg ${t.type === TransactionType.INCOME ? 'bg-emerald-50 text-emerald-600' : 'bg-slate-50 text-slate-400'}`}>
                    {t.type === TransactionType.INCOME ? <Plus className="w-3.5 h-3.5" /> : <Minus className="w-3.5 h-3.5" />}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-xs font-bold text-slate-700 truncate">{t.description || t.category}</p>
                    <p className="text-[10px] text-slate-400">{format(parseISO(t.date), 'dd MMM')}</p>
                  </div>
                  <div className="text-right">
                    <p className="text-xs font-mono font-bold text-slate-900">{t.currency === Currency.USD ? formatUSD(t.amount) : formatVES(t.amount)}</p>
                    <p className="text-[9px] font-mono text-slate-400">{t.currency === Currency.USD ? convertToVES(t.amount) : convertToUSD(t.amount)}</p>
                  </div>
                </div>
              ))}
              <button 
                onClick={() => setShowAllTransactions(true)}
                className="w-full py-2 bg-slate-50 hover:bg-slate-100 rounded-xl text-[10px] font-bold text-slate-400 uppercase tracking-widest transition-colors mt-2"
              >
                Ver Todos
              </button>
            </div>
          </div>
        </div>
      </main>

      {/* Modals */}
      <AnimatePresence>
        {showAddForm && (
          <TransactionModal 
            onClose={() => setShowAddForm(false)} 
            user={user}
            formatVES={formatVES}
            formatUSD={formatUSD}
            convertToUSD={convertToUSD}
            convertToVES={convertToVES}
          />
        )}
        {showGoalForm && (
          <GoalModal 
            onClose={() => setShowGoalForm(false)} 
            user={user} 
          />
        )}
        {showRecurringForm && (
          <GoalModal 
            onClose={() => setShowRecurringForm(false)} 
            user={user} 
            isRecurring
          />
        )}
        {showRateForm && (
          <RateModal 
            onClose={() => setShowRateForm(false)} 
            user={user} 
            currentRate={exchangeRate}
          />
        )}
        {selectedGoal && (
          <ContributionModal 
            goal={selectedGoal}
            user={user}
            exchangeRate={exchangeRate}
            onClose={() => setSelectedGoal(null)}
          />
        )}
        {showAllTransactions && (
          <AllTransactionsModal 
            transactions={transactions}
            onClose={() => setShowAllTransactions(false)}
            formatVES={formatVES}
            formatUSD={formatUSD}
            convertToVES={convertToVES}
            convertToUSD={convertToUSD}
          />
        )}
      </AnimatePresence>

      <Toaster position="bottom-right" richColors />
    </div>
  );
}

function ContributionModal({ goal, user, exchangeRate, onClose }: { goal: Goal, user: User, exchangeRate: number, onClose: () => void }) {
  const [amount, setAmount] = useState('');
  const [allocation, setAllocation] = useState<TransactionAllocation>(TransactionAllocation.PERSONAL);
  const [currency, setCurrency] = useState<Currency>(Currency.VES);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!amount || isNaN(parseFloat(amount)) || parseFloat(amount) <= 0) return;

    setIsSubmitting(true);
    try {
      const inputAmount = parseFloat(amount);
      const isGoalUSD = goal.currency === Currency.USD;
      
      let amountInGoalCurrency = 0;
      if (currency === goal.currency) {
        amountInGoalCurrency = inputAmount;
      } else if (currency === Currency.VES && isGoalUSD) {
        amountInGoalCurrency = inputAmount / exchangeRate;
      } else if (currency === Currency.USD && !isGoalUSD) {
        amountInGoalCurrency = inputAmount * exchangeRate;
      }

      const newTotal = (goal.currentAmount || 0) + amountInGoalCurrency;

      // Register the contribution as an expense to deduct from the selected balance
      await addDoc(collection(db, `users/${user.uid}/transactions`), {
        userId: user.uid,
        amount: inputAmount,
        currency,
        type: TransactionType.EXPENSE,
        allocation,
        category: 'Ahorro',
        description: `Aporte a objetivo: ${goal.name}`,
        date: new Date().toISOString(),
        createdAt: serverTimestamp()
      });

      // Update the goal's current amount
      await updateDoc(doc(db, `users/${user.uid}/goals/${goal.id}`), {
        currentAmount: Number(newTotal.toFixed(2))
      });

      const formattedAdded = goal.currency === Currency.USD 
        ? `$${amountInGoalCurrency.toFixed(2)}` 
        : `Bs. ${amountInGoalCurrency.toLocaleString()}`;
        
      toast.success(`¡Ahorro registrado! (+ ${formattedAdded})`);
      onClose();
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${user.uid}/goals/${goal.id}`);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-sm">
      <motion.div 
        initial={{ opacity: 0, scale: 0.9, y: 20 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.9, y: 20 }}
        className="w-full max-w-sm bg-white rounded-3xl shadow-2xl overflow-hidden"
      >
        <div className="p-6 border-b border-slate-100 flex items-center justify-between">
          <div>
            <h3 className="text-lg font-bold text-slate-800">Asignar Capital</h3>
            <p className="text-[10px] text-slate-400 font-bold uppercase tracking-widest">{goal.name}</p>
          </div>
          <button onClick={onClose} className="p-2 hover:bg-slate-50 rounded-xl transition-colors">
            <XSign className="w-5 h-5 text-slate-400" />
          </button>
        </div>
        <form onSubmit={handleSubmit} className="p-6 space-y-5">
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="text-[10px] uppercase tracking-widest font-bold text-slate-400 block mb-1.5 ml-2">Moneda</label>
                <div className="flex p-1 bg-slate-100 rounded-xl">
                  <button
                    type="button"
                    onClick={() => setCurrency(Currency.VES)}
                    className={`flex-1 py-2 rounded-lg text-[10px] font-bold transition-all ${currency === Currency.VES ? 'bg-white text-indigo-600 shadow-sm' : 'text-slate-400'}`}
                  >
                    VES
                  </button>
                  <button
                    type="button"
                    onClick={() => setCurrency(Currency.USD)}
                    className={`flex-1 py-2 rounded-lg text-[10px] font-bold transition-all ${currency === Currency.USD ? 'bg-white text-indigo-600 shadow-sm' : 'text-slate-400'}`}
                  >
                    USD
                  </button>
                </div>
              </div>

              <div>
                <label className="text-[10px] uppercase tracking-widest font-bold text-slate-400 block mb-1.5 ml-2">Cuenta origen</label>
                <div className="grid grid-cols-2 gap-1">
                  {[
                    { id: TransactionAllocation.PERSONAL, label: 'Pers.' },
                    { id: TransactionAllocation.LABORAL, label: 'Lab.' }
                  ].map(opt => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setAllocation(opt.id)}
                      className={`py-2 rounded-lg border text-[10px] font-bold transition-all ${allocation === opt.id ? 'bg-indigo-600 border-indigo-600 text-white' : 'bg-white border-slate-100 text-slate-400 hover:bg-slate-50'}`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div>
              <label className="text-[10px] uppercase tracking-widest font-bold text-slate-400 block mb-1.5 ml-2">Monto a destinar ({currency === Currency.VES ? 'Bs.' : '$'})</label>
              <div className="relative">
                <span className="absolute left-4 top-1/2 -translate-y-1/2 font-bold text-slate-400 font-mono text-lg">{currency === Currency.VES ? 'Bs.' : '$'}</span>
                <input 
                  type="number" 
                  step="0.01"
                  autoFocus
                  required
                  value={amount}
                  onChange={e => setAmount(e.target.value)}
                  placeholder="0.00"
                  className="w-full pl-12 pr-4 py-4 bg-slate-50 rounded-2xl border border-slate-100 focus:ring-2 focus:ring-indigo-100 outline-none font-mono font-bold text-xl"
                />
              </div>
              {amount && !isNaN(parseFloat(amount)) && (
                <p className="mt-2 text-[10px] font-bold text-indigo-500 font-mono ml-2">
                  {currency === goal.currency ? (
                    <span>Aporte directo en {currency}</span>
                  ) : (
                    <span>
                      ≈ {currency === Currency.VES 
                        ? `$ ${(parseFloat(amount) / exchangeRate).toFixed(2)} USD` 
                        : `Bs. ${(parseFloat(amount) * exchangeRate).toLocaleString()} VES`}
                    </span>
                  )}
                </p>
              )}
            </div>
          </div>

          <button 
            type="submit"
            disabled={isSubmitting}
            className="w-full py-4 bg-slate-900 hover:bg-indigo-700 text-white font-bold rounded-2xl transition-all shadow-lg shadow-slate-100 disabled:opacity-50"
          >
            {isSubmitting ? 'Registrando...' : 'Confirmar Ahorro'}
          </button>
        </form>
      </motion.div>
    </div>
  );
}

function RateModal({ onClose, user, currentRate }: { onClose: () => void, user: User, currentRate: number }) {
  const [rate, setRate] = useState(currentRate.toString());

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rate || isNaN(parseFloat(rate))) return;

    try {
      await setDoc(doc(db, `users/${user.uid}/settings`, 'exchangeRate'), {
        value: parseFloat(rate),
        userId: user.uid,
        updatedAt: serverTimestamp()
      }, { merge: true });
      toast.success(`Tasa actualizada a Bs. ${rate}`);
      onClose();
    } catch (err) {
      console.error(err);
      toast.error('Error al actualizar la tasa');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-sm">
      <motion.div 
        initial={{ opacity: 0, scale: 0.9, y: 20 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.9, y: 20 }}
        className="w-full max-w-sm bg-white rounded-3xl shadow-2xl overflow-hidden"
      >
        <div className="p-6 border-b border-slate-100 flex items-center justify-between">
          <h3 className="text-lg font-bold text-slate-800">Tasa de Cambio</h3>
          <button onClick={onClose} className="p-2 hover:bg-slate-50 rounded-xl transition-colors"><XSign className="w-5 h-5 text-slate-400" /></button>
        </div>
        <form onSubmit={handleSubmit} className="p-6 space-y-5">
          <div className="space-y-4">
            <div>
              <label className="text-[10px] uppercase tracking-widest font-bold text-slate-400 block mb-1.5 ml-2">Bolívares por 1 USD</label>
              <div className="relative">
                <span className="absolute left-4 top-1/2 -translate-y-1/2 font-bold text-slate-400 font-mono">Bs.</span>
                <input 
                  type="number" 
                  step="0.01"
                  autoFocus
                  required
                  value={rate}
                  onChange={e => setRate(e.target.value)}
                  placeholder="50.00"
                  className="w-full pl-12 pr-4 py-4 bg-slate-50 rounded-2xl border border-slate-100 focus:ring-2 focus:ring-indigo-100 outline-none font-mono font-bold text-xl"
                />
              </div>
            </div>
          </div>

          <button 
            type="submit"
            className="w-full py-4 bg-slate-900 hover:bg-indigo-700 text-white font-bold rounded-2xl transition-all shadow-lg shadow-slate-100"
          >
            Actualizar Tasa
          </button>
        </form>
      </motion.div>
    </div>
  );
}

function StatCard({ title, value, icon, color }: { title: string, value: number, icon: React.ReactNode, color: string }) {
  const colorMap: Record<string, string> = {
    indigo: 'bg-indigo-50 text-indigo-600',
    emerald: 'bg-emerald-50 text-emerald-600',
    rose: 'bg-rose-50 text-rose-600',
  };

  return (
    <motion.div 
      whileHover={{ y: -4 }}
      className="p-6 glass-card flex items-start gap-4"
    >
      <div className={`p-3 rounded-2xl ${colorMap[color]}`}>
        {icon}
      </div>
      <div>
        <p className="text-slate-500 text-xs font-medium uppercase tracking-wider">{title}</p>
        <h3 className="text-2xl font-bold font-mono tracking-tight mt-1">${value.toLocaleString()}</h3>
      </div>
    </motion.div>
  );
}

function TransactionModal({ onClose, user, formatVES, formatUSD, convertToUSD, convertToVES }: { 
  onClose: () => void, 
  user: User,
  formatVES: (amt: number) => string,
  formatUSD: (amt: number) => string,
  convertToUSD: (amt: number) => string,
  convertToVES: (amt: number) => string
}) {
  const [type, setType] = useState<TransactionType>(TransactionType.EXPENSE);
  const [allocation, setAllocation] = useState<TransactionAllocation>(TransactionAllocation.PERSONAL);
  const [currency, setCurrency] = useState<Currency>(Currency.VES);
  const [amount, setAmount] = useState('');
  const [category, setCategory] = useState(CATEGORIES.expense[0]);
  const [description, setDescription] = useState('');
  const [date, setDate] = useState(format(new Date(), 'yyyy-MM-dd'));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!amount || isNaN(parseFloat(amount))) return;

    try {
      await addDoc(collection(db, `users/${user.uid}/transactions`), {
        userId: user.uid,
        amount: parseFloat(amount),
        currency,
        type,
        allocation,
        category,
        description,
        date: new Date(date).toISOString(),
        createdAt: serverTimestamp()
      });
      toast.success('Movimiento registrado con éxito');
      onClose();
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `users/${user.uid}/transactions`);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-sm">
      <motion.div 
        initial={{ opacity: 0, scale: 0.9, y: 20 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.9, y: 20 }}
        className="w-full max-w-md bg-white rounded-3xl shadow-2xl overflow-hidden"
      >
        <div className="p-6 border-b border-slate-100 flex items-center justify-between bg-slate-50/50">
          <h3 className="text-xl font-bold">Nuevo Movimiento</h3>
          <button onClick={onClose} className="p-2 hover:bg-white rounded-xl transition-colors"><XSign className="w-5 h-5 text-slate-400" /></button>
        </div>
        <form onSubmit={handleSubmit} className="p-6 space-y-6">
          <div className="flex p-1 bg-slate-100 rounded-2xl">
            <button 
              type="button"
              onClick={() => { setType(TransactionType.EXPENSE); setCategory(CATEGORIES.expense[0]); }}
              className={`flex-1 flex items-center justify-center gap-2 py-3 rounded-xl transition-all font-bold text-sm ${type === TransactionType.EXPENSE ? 'bg-white shadow-sm text-rose-600' : 'text-slate-500 hover:text-slate-700'}`}
            >
              <Minus className="w-4 h-4" />
              Gasto
            </button>
            <button 
              type="button"
              onClick={() => { setType(TransactionType.INCOME); setCategory(CATEGORIES.income[0]); }}
              className={`flex-1 flex items-center justify-center gap-2 py-3 rounded-xl transition-all font-bold text-sm ${type === TransactionType.INCOME ? 'bg-white shadow-sm text-indigo-600' : 'text-slate-500 hover:text-slate-700'}`}
            >
              <Plus className="w-4 h-4" />
              Ingreso
            </button>
          </div>

          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="text-[10px] uppercase tracking-widest font-bold text-slate-400 block mb-1.5 ml-2">Moneda</label>
                <div className="flex p-1 bg-slate-100 rounded-xl">
                  <button
                    type="button"
                    onClick={() => setCurrency(Currency.VES)}
                    className={`flex-1 py-1.5 rounded-lg text-[10px] font-bold transition-all ${currency === Currency.VES ? 'bg-white text-indigo-600 shadow-sm' : 'text-slate-400'}`}
                  >
                    VES
                  </button>
                  <button
                    type="button"
                    onClick={() => setCurrency(Currency.USD)}
                    className={`flex-1 py-1.5 rounded-lg text-[10px] font-bold transition-all ${currency === Currency.USD ? 'bg-white text-indigo-600 shadow-sm' : 'text-slate-400'}`}
                  >
                    USD
                  </button>
                </div>
              </div>
              <div>
                <label className="text-[10px] uppercase tracking-widest font-bold text-slate-400 block mb-1.5 ml-2">Asignación</label>
                <div className="grid grid-cols-3 gap-1">
                  {[
                    { id: TransactionAllocation.PERSONAL, label: 'Pers.' },
                    { id: TransactionAllocation.LABORAL, label: 'Lab.' },
                    { id: TransactionAllocation.SPLIT, label: '50/50' }
                  ].map(opt => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setAllocation(opt.id)}
                      className={`py-1.5 rounded-lg border text-[10px] font-bold transition-all ${allocation === opt.id ? 'bg-indigo-50 border-indigo-200 text-indigo-600' : 'bg-white border-slate-100 text-slate-400 hover:bg-slate-50'}`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div>
              <label className="text-[10px] uppercase tracking-widest font-bold text-slate-400 block mb-1.5 ml-2">Monto ({currency})</label>
              <div className="relative">
                <span className="absolute left-4 top-1/2 -translate-y-1/2 font-bold text-slate-300 font-mono text-xl">{currency === Currency.VES ? 'Bs.' : '$'}</span>
                <input 
                  type="number" 
                  step="0.01" 
                  autoFocus
                  required
                  value={amount}
                  onChange={e => setAmount(e.target.value)}
                  placeholder="0.00"
                  className="w-full text-4xl font-mono font-bold bg-slate-50 border-none rounded-2xl pl-12 p-4 focus:ring-2 focus:ring-indigo-100 outline-none"
                />
              </div>
              {amount && !isNaN(parseFloat(amount)) && (
                <p className="mt-2 text-xs font-bold text-indigo-400 font-mono ml-2">
                  ≈ {currency === Currency.VES ? convertToUSD(parseFloat(amount)) : convertToVES(parseFloat(amount))}
                </p>
              )}
            </div>
            
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="text-[10px] uppercase tracking-widest font-bold text-slate-400 block mb-1.5 ml-2">Categoría</label>
                <select 
                  value={category}
                  onChange={e => setCategory(e.target.value)}
                  className="w-full p-3 bg-slate-50 rounded-xl border border-slate-100 text-sm font-medium focus:ring-2 focus:ring-indigo-100 outline-none"
                >
                  {(type === TransactionType.INCOME ? CATEGORIES.income : CATEGORIES.expense).map(c => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-[10px] uppercase tracking-widest font-bold text-slate-400 block mb-1.5 ml-2">Fecha</label>
                <input 
                  type="date"
                  value={date}
                  onChange={e => setDate(e.target.value)}
                  className="w-full p-3 bg-slate-50 rounded-xl border border-slate-100 text-sm font-medium focus:ring-2 focus:ring-indigo-100 outline-none"
                />
              </div>
            </div>

            <div>
              <label className="text-[10px] uppercase tracking-widest font-bold text-slate-400 block mb-1.5 ml-2">Descripción</label>
              <input 
                type="text"
                value={description}
                onChange={e => setDescription(e.target.value)}
                placeholder="Ej. Almuerzo con amigos"
                className="w-full p-3 bg-slate-50 rounded-xl border border-slate-100 text-sm font-medium focus:ring-2 focus:ring-indigo-100 outline-none"
              />
            </div>
          </div>

          <button 
            type="submit"
            className={`w-full py-4 rounded-2xl text-white font-bold transition-all shadow-lg shadow-indigo-100 hover:scale-[1.02] active:scale-[0.98] ${type === TransactionType.INCOME ? 'bg-indigo-600 hover:bg-indigo-700' : 'bg-slate-900 hover:bg-slate-800'}`}
          >
            Guardar Movimiento
          </button>
        </form>
      </motion.div>
    </div>
  );
}

function GoalModal({ onClose, user, isRecurring }: { onClose: () => void, user: User, isRecurring?: boolean }) {
  const [name, setName] = useState('');
  const [target, setTarget] = useState('');
  const [current, setCurrent] = useState('0');
  const [currency, setCurrency] = useState<Currency>(Currency.USD);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name || isNaN(parseFloat(target))) return;

    try {
      await addDoc(collection(db, `users/${user.uid}/goals`), {
        userId: user.uid,
        name,
        targetAmount: parseFloat(target),
        currentAmount: parseFloat(current) || 0,
        currency,
        createdAt: serverTimestamp(),
        isRecurring: !!isRecurring
      });
      toast.success(isRecurring ? 'Pago recurrente creado' : 'Objetivo creado, ¡tú puedes!');
      onClose();
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `users/${user.uid}/goals`);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-sm">
      <motion.div 
        initial={{ opacity: 0, scale: 0.9, y: 20 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.9, y: 20 }}
        className="w-full max-w-md bg-white rounded-3xl shadow-2xl overflow-hidden"
      >
        <div className="p-6 border-b border-slate-100 flex items-center justify-between">
          <h3 className="text-xl font-bold">{isRecurring ? 'Nuevo Pago Recurrente' : 'Nuevo Objetivo de Ahorro'}</h3>
          <button onClick={onClose} className="p-2 hover:bg-slate-50 rounded-xl transition-colors"><XSign className="w-5 h-5 text-slate-400" /></button>
        </div>
        <form onSubmit={handleSubmit} className="p-6 space-y-5">
          <div className="space-y-4">
            <div>
              <label className="text-[10px] uppercase tracking-widest font-bold text-slate-400 block mb-1.5 ml-2">{isRecurring ? 'Moneda del Pago' : 'Moneda del Objetivo'}</label>
              <div className="grid grid-cols-2 gap-2">
                {[
                  { id: Currency.USD, label: 'Dólares (USD)' },
                  { id: Currency.VES, label: 'Bolívares (VES)' }
                ].map(opt => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setCurrency(opt.id)}
                    className={`p-2.5 rounded-xl border text-[10px] font-bold transition-all ${currency === opt.id ? 'bg-indigo-600 border-indigo-600 text-white' : 'bg-slate-50 border-slate-100 text-slate-400 hover:bg-slate-100'}`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="text-[10px] uppercase tracking-widest font-bold text-slate-400 block mb-1.5 ml-2">{isRecurring ? '¿Qué pago deseas registrar?' : '¿Para qué quieres ahorrar?'}</label>
              <input 
                type="text" 
                autoFocus
                required
                value={name}
                onChange={e => setName(e.target.value)}
                placeholder="Ej. Viaje a Japón, Auto nuevo..."
                className="w-full p-4 bg-slate-50 rounded-2xl border border-slate-100 focus:ring-2 focus:ring-indigo-100 outline-none font-medium"
              />
            </div>
            
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="text-[10px] uppercase tracking-widest font-bold text-slate-400 block mb-1.5 ml-2">Meta Final ({currency})</label>
                <input 
                  type="number" 
                  required
                  value={target}
                  onChange={e => setTarget(e.target.value)}
                  placeholder="2000"
                  className="w-full p-3 bg-slate-50 rounded-xl border border-slate-100 font-mono focus:ring-2 focus:ring-indigo-100 outline-none"
                />
              </div>
              <div>
                <label className="text-[10px] uppercase tracking-widest font-bold text-slate-400 block mb-1.5 ml-2">Ahorro Inicial ({currency})</label>
                <input 
                  type="number" 
                  value={current}
                  onChange={e => setCurrent(e.target.value)}
                  placeholder="0"
                  className="w-full p-3 bg-slate-50 rounded-xl border border-slate-100 font-mono focus:ring-2 focus:ring-indigo-100 outline-none"
                />
              </div>
            </div>
          </div>

          <button 
            type="submit"
            className="w-full py-4 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-2xl transition-all shadow-lg shadow-indigo-100 mb-2"
          >
            Crear Objetivo
          </button>
        </form>
      </motion.div>
    </div>
  );
}

function AllTransactionsModal({ transactions, onClose, formatVES, formatUSD, convertToVES, convertToUSD }: { 
  transactions: Transaction[], 
  onClose: () => void,
  formatVES: (amt: number) => string,
  formatUSD: (amt: number) => string,
  convertToVES: (amt: number) => string,
  convertToUSD: (amt: number) => string
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-sm">
      <motion.div 
        initial={{ opacity: 0, scale: 0.9, y: 20 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.9, y: 20 }}
        className="w-full max-w-2xl bg-white rounded-3xl shadow-2xl overflow-hidden max-h-[80vh] flex flex-col"
      >
        <div className="p-6 border-b border-slate-100 flex items-center justify-between">
          <h3 className="text-xl font-bold">Actividad Completa</h3>
          <button onClick={onClose} className="p-2 hover:bg-slate-50 rounded-xl transition-colors">
            <XSign className="w-5 h-5 text-slate-400" />
          </button>
        </div>
        <div className="p-6 overflow-y-auto space-y-4">
          {transactions.map(t => (
            <div key={t.id} className="flex items-center gap-4 p-3 hover:bg-slate-50 rounded-2xl transition-colors">
              <div className={`p-3 rounded-xl ${t.type === TransactionType.INCOME ? 'bg-emerald-50 text-emerald-600' : 'bg-slate-50 text-slate-400'}`}>
                {t.type === TransactionType.INCOME ? <Plus className="w-4 h-4" /> : <Minus className="w-4 h-4" />}
              </div>
              <div className="flex-1">
                <p className="text-sm font-bold text-slate-800">{t.description || t.category}</p>
                <div className="flex gap-2 items-center mt-0.5">
                   <span className="text-[10px] bg-slate-100 text-slate-500 px-1.5 py-0.5 rounded font-bold uppercase tracking-wider">{t.category}</span>
                   <span className="text-[10px] text-slate-400 font-medium">{format(parseISO(t.date), 'dd MMM yyyy')}</span>
                   <span className="text-[10px] text-indigo-400 font-bold uppercase tracking-widest">{t.allocation}</span>
                </div>
              </div>
              <div className="text-right">
                <p className={`text-sm font-mono font-bold ${t.type === TransactionType.INCOME ? 'text-emerald-600' : 'text-slate-900'}`}>
                  {t.type === TransactionType.INCOME ? '+' : '-'} {t.currency === Currency.USD ? formatUSD(t.amount) : formatVES(t.amount)}
                </p>
                <p className="text-[10px] font-mono text-slate-400">{t.currency === Currency.USD ? convertToVES(t.amount) : convertToUSD(t.amount)}</p>
              </div>
            </div>
          ))}
          {transactions.length === 0 && (
            <div className="text-center py-20 text-slate-300 italic">No hay movimientos registrados</div>
          )}
        </div>
      </motion.div>
    </div>
  );
}

function XSign({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M18 6 6 18" />
      <path d="m6 6 12 12" />
    </svg>
  );
}
